// One channel per room. Screen numbers are labels, never credentials.
// A browser can rejoin for three hours from the grant, without a rolling renewal.
const crypto = require('node:crypto');
const { getClientMinigameState } = require('./minigames');
const memoryLifetime = 3 * 60 * 60 * 1000;

function newScreen(room) {
  const screens = room.projectors ??= new Map();
  // Never reuse a number: a delayed grant must not attach to a new window.
  room.nextScreen ??= crypto.randomInt(1000,9000);
  const number = String(room.nextScreen++);
  const screen = {number, authorized:false, sids:new Set(), key:crypto.randomUUID()};
  screens.set(number,screen);
  return screen;
}

// Existing tabs can finish a live projection after the rejoin window closes.
function sweep(room, now = Date.now()) {
  let deskChanged = false;
  for (const [number,s] of room.projectors || []) {
    if (s.pendingUntil <= now) room.projectors.delete(number);
    if (s.resumeUntil <= now) {
      delete s.resumeUntil;
      if (!s.sids.size) room.projectors.delete(number);
      deskChanged = true;
    }
  }
  return deskChanged;
}

function grant(room, screen, automatic, now) {
  // A new GM popout or a fresh grant after expiry replaces the old entry
  // for this browser. One revoke must always reach every connected tab.
  if (screen.device) {
    for (const other of room.projectors.values()) {
      if (other === screen || other.device !== screen.device) continue;
      for (const sid of other.sids) screen.sids.add(sid);
      room.projectors.delete(other.number);
    }
  }
  screen.authorized = true;
  screen.automatic = automatic;
  screen.resumeUntil = now + memoryLifetime;
}

// Only a host can reserve a display. The single-use key is never a GM
// credential and the display is not listed until it actually joins.
function reserve(room, sid) {
  for (const [number,s] of room.projectors || []) {
    if (s.pendingUntil && (s.pendingUntil <= Date.now() || s.reservedBy === sid)) {
      room.projectors.delete(number);
    }
  }
  const screen = newScreen(room);
  screen.reservedBy = sid;
  screen.pendingUntil = Date.now() + 60000;
  return {screenNumber:screen.number, screenKey:screen.key};
}

function attach(room, socket, director, resumeKey, now = Date.now()) {
  if (director || !room.gmMode) return {};
  sweep(room,now);
  const screens = room.projectors ??= new Map();
  const device = socket.boardDevice;
  const all = [...screens.values()];
  let screen = projector(room,socket);
  const launch = !screen && typeof resumeKey === 'string' &&
    all.find(s=>s.pendingUntil > now && s.key === resumeKey);
  if (launch) {
    screen = launch;
    delete screen.pendingUntil;
    delete screen.reservedBy;
    screen.key = crypto.randomUUID();
    screen.device = device;
    grant(room,screen,true,now);
  } else if (!screen) {
    // Cookie-backed screens never accept a key copied from session storage.
    // Keep the tab-only reconnect path for browsers that block cookies.
    screen = device
      ? all.find(s=>s.device === device && (!s.authorized || s.resumeUntil > now))
      : all.find(s=>!s.device && !s.sids.size && s.authorized && s.resumeUntil > now && s.key === resumeKey);
  }
  screen ??= newScreen(room);
  const restored = !launch && !!device && screen.authorized && !screen.sids.has(socket.id);
  screen.device = device;
  screen.sids.add(socket.id);
  return {screenNumber:screen.number, screenKey:device ? undefined : screen.key, restored};
}

function detach(room, socket, disconnected) {
  for (const screen of room?.projectors?.values() || []) {
    if (!screen.sids.delete(socket.id) || screen.sids.size) continue;
    if (screen.authorized && (screen.device || disconnected) && screen.resumeUntil > Date.now()) continue;
    room.projectors.delete(screen.number);
  }
}

function desk(room) {
  sweep(room);
  return {
    ...pageState(room),
    codes: room.onAir || [],
    screens: Array.from(room.projectors?.values() || []).filter(s=>!s.pendingUntil).map(s => ({
      number:s.number, online:s.sids.size>0, authorized:s.authorized, automatic:!!s.automatic,
      resumeUntil:s.device && s.authorized ? s.resumeUntil : undefined,
    })),
  };
}

function pageState(room) {
  return {page:room.boardPage || 'wall', pageRevision:room.pageRevision || 0};
}

function control(room, missions, {action, code, number, page}, now = Date.now()) {
  if (action === 'page') {
    if (room.status === 'lobby' || !['wall','rank','feed'].includes(page)) return '無法切換到這個畫面';
    // Repeating a command also brings back screens changed locally.
    room.boardPage = page;
    room.pageRevision = (room.pageRevision || 0) + 1;
    room.onAir = null;
    return;
  }
  if (action === 'grant' || action === 'revoke') {
    const screen = room.projectors?.get(number);
    if (!screen || screen.pendingUntil || (action === 'grant' && !screen.sids.size)) return '這台投影已離線';
    if (action === 'grant') {
      if (!screen.authorized) grant(room,screen,false,now);
    } else {
      screen.authorized = screen.automatic = false;
      delete screen.resumeUntil;
      if (!screen.sids.size) room.projectors.delete(number);
    }
    return;
  }
  if (action === 'stop') {
    room.onAir = null;
    return;
  }
  if (action !== 'show' || room.status !== 'playing') return '請在遊戲進行中選擇任務';
  const selected = missions.find(m => m.missionCode === code);
  if (!selected) return '本局沒有這項任務';
  const codes = missions.filter(m => m === selected ||
    (selected.linkedGroup && m.linkedGroup === selected.linkedGroup)).map(m=>m.missionCode);
  if (codes.some(id=>room.cardProgress[id]?.solved)) return '這項任務已完成';
  room.onAir = codes;
}

// A small subset of boards keep visible pieces on the phone until submission.
// Mirror only numeric drawing parameters, never arbitrary HTML, notes or inputs.
const localViews = new Set(['balance-scale','bridge-path','seismic-locator','curtain-call','stele']);
function settle(room) {
  if (room.status === 'lobby') {
    room.boardPage = 'wall';
    room.pageRevision = 0;
  }
  if (room.status !== 'playing' || room.onAir?.some(code=>room.cardProgress[code]?.solved)) {
    room.onAir = null;
  }
  const code = room.onAir?.length === 1 && room.onAir[0];
  const st = code && room.minigameStates?.[code];
  const type = st?.type || (code && room.deck.cards.find(c=>c.code===code)?.propImages?.some(p=>p.code==='P_STELE') && 'stele');
  const owner = localViews.has(type) && room.players.find(p=>p.hand.includes(code));
  if (!owner) {
    room.camera = null;
    return;
  }
  const revision = [room.dealRevision,st?.variantId,st?.roundId,st?.attempts].join('/');
  const prev = room.camera;
  if (prev?.code !== code || prev.owner !== owner.id || prev.revision !== revision) {
    room.camera = {code,type,owner:owner.id,revision,id:crypto.randomUUID()};
  }
}

function notify(room, player, socket) {
  // Both members of a pair see the on-air lamp. Only boards with local
  // pieces need an id for sending motion, and only their holder receives it.
  const focus = room.camera?.owner === player.id ? room.camera : null;
  const code = focus?.code || room.onAir?.find(id=>player.hand.includes(id));
  const key = focus?.id || code;
  if (socket.data.camera === key) return;
  socket.data.camera = key;
  socket.emit('live:focus', code ? {code,id:focus?.id,type:focus?.type} : null);
}

function motion(room, player, {id, values}) {
  const focus = room.camera;
  if (!focus || focus.owner !== player.id || focus.id !== id ||
      !player.hand.includes(focus.code) || !Array.isArray(values) || values.length > 36 ||
      !values.every(Number.isInteger)) return;
  const now = Date.now();
  if (now - (focus.last || 0) < 65) return;
  const between = (v,max) => v>=0 && v<=max;
  const valid = {
    'balance-scale': () => values.length === 9 && values.every(v=>between(v,2)),
    'bridge-path': () => values.length && values.every(v=>between(v,35)) && new Set(values).size===values.length,
    'seismic-locator': () => values.length === 4 && between(values[3],2) &&
      values.slice(0,3).every(v=>between(v,56) && v%8===0),
    'curtain-call': () => values.length === 1 && between(values[0],2),
    stele: () => values.length === 4 && between(values[0],359) && between(values[1],500) &&
      values[1]>=10 && values.slice(2).every(v=>Math.abs(v)<=500),
  };
  if (!valid[focus.type]()) return;
  focus.last = now;
  focus.values = values;
  return {code:focus.code,values};
}

function program(room, overview, batch) {
  const cards = batch.byCode ??= new Map(room.deck.cards.map(c=>[c.code,c]));
  const views = overview.filter(o => room.onAir.includes(o.code)).map(o => {
    const card = cards.get(o.cardCode);
    const raw = room.minigameStates?.[o.cardCode];
    // Always use the spectator projection, even for a specific camera. Role
    // changes the layout but never grants a player's private manual or clues.
    const state = raw && getClientMinigameState(raw,'spectator');
    const stele = card?.propImages?.find(p => p.code === 'P_STELE');
    return {
      code:o.code, character:card.linkedGroup ? '' : o.character,
      ownerName:card.linkedGroup ? '' : o.ownerName,
      title:card.linkedGroup ? o.title.split('・')[0] : o.title,
      twinRole:card?.twinRole || null, minigame:card?.minigame || null,
      minigameState:state || null, mgFloor:o.mgFloor, finalFloor:o.finalFloor,
      image:stele?.url || null,
      motion:room.camera?.code === o.code ? room.camera.values : undefined,
      desc:raw ? '' : card?.mission?.puzzle || card?.puzzle || '',
    };
  });
  return views.sort((a,b)=>(a.twinRole || '').localeCompare(b.twinRole || ''));
}

function projector(room,socket) {
  return [...(room.projectors?.values() || [])].find(s=>s.sids.has(socket.id));
}

function forScreen(room, socket, director, board, batch) {
  const screen = projector(room,socket);
  const allowed = director || !!screen?.authorized;
  const live = allowed && room.onAir ? (batch.program ??= program(room,batch.cameras,batch)) : null;
  const overview = director ? batch.directorWall : board.overview;
  return {...board, ...pageState(room), overview, live, director, screenNumber:screen?.number || null, authorized:allowed};
}

module.exports = {reserve, attach, detach, desk, control, settle, forScreen, projector, notify, motion, sweep};
