// Smoke-test a separate local process. Never join an existing user's room.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { io } = require('socket.io-client');
const RoomSync = require('../public/room-sync');
const { PreviewStore, sweepEmptyRooms } = require('../runtime-store');
const { DEVELOPMENT_DECK_ID } = require('../pokemon-deck');

function checkCleanup() {
  const store = new PreviewStore({ maxSessions: 2, ttl: 100 });
  const first = store.open('first', true, 0);
  store.open('second', true, 10);
  assert.equal(store.open('first', false, 40), first);
  store.open('third', true, 60);
  assert.equal(store.open('second', false, 80), null);
  store.sweep(140);
  assert.deepEqual([...store.sessions.keys()], ['third']);
  store.release('third');
  assert.equal(store.sessions.size, 0);

  const rooms = new Map([['empty', {}], ['back', {}], ['watching', {}]]);
  const connections = new Map([['watching', new Set(['board'])]]);
  const day = 86400000;
  sweepEmptyRooms(rooms, connections, 0);
  connections.set('back', new Set(['player']));
  sweepEmptyRooms(rooms, connections, day);
  assert.deepEqual([...rooms.keys()], ['back', 'watching']);
  connections.clear();
  sweepEmptyRooms(rooms, connections, day + 1);
  assert.equal(rooms.size, 2);
  sweepEmptyRooms(rooms, connections, 2 * day + 1);
  assert.equal(rooms.size, 0);
}

async function until(test, label) {
  const end = Date.now() + 15000;
  while (!test()) {
    if (Date.now() > end) throw new Error('Timeout: ' + label);
    await delay(20);
  }
}

async function previews(url, key) {
  const headers = { 'x-sim-key': key };
  for (const endpoint of ['deck/minigame-lab', 'deck/' + DEVELOPMENT_DECK_ID + '?all=1', 'development-cards', 'preview-minigame']) {
    const method = endpoint === 'preview-minigame' ? 'POST' : 'GET';
    for (const supplied of [{}, { 'x-sim-key': 'wrong' }]) {
      const res = await fetch(url + '/api/gm/' + endpoint, {method, headers:supplied});
      assert.equal(res.status, 401);
    }
  }
  console.log('Studio: private catalog and preview actions require teacher access');
  const seed = 'a'.repeat(32);
  const get = async path => {
    const res = await fetch(url + '/api/gm/' + path, { headers, signal: AbortSignal.timeout(10000) });
    assert.ok(res.ok, path);
    return res.json();
  };
  const post = async data => {
    const res = await fetch(url + '/api/gm/preview-minigame', {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(data), signal: AbortSignal.timeout(10000),
    });
    return res.json();
  };
  const deck = await get('deck/minigame-lab');
  const traits = new Map(deck.candidateRoles.map(role => [role.name, role.trait]));
  assert.equal(traits.size, deck.candidateRoles.length);
  for (const [name, trait] of traits) {
    assert.ok(trait?.trim() && [...trait].length <= 16, `Missing or long role caption: ${name}`);
  }
  assert.equal(deck.cards.length, 30);
  assert.equal(deck.missionCount, 21);
  assert.equal(deck.cards.filter(c => !c.linkedGroup).length, 12);
  assert(deck.cards.every((c,i) => c.type !== 'clue-only' && c.releaseStatus === 'released' &&
    c.cardNumber === String(i + 1).padStart(2, '0')));
  assert.deepEqual(deck.cards.slice(9,12).map(c=>c.code), ['MG57','MG68','MG86']);
  assert.deepEqual(deck.cards.slice(-6).map(c=>c.code), ['MG54','MG55','MG71','MG72','MG84','MG85']);
  for (let i=12; i<deck.cards.length; i+=2) {
    const [a,b] = deck.cards.slice(i,i+2);
    assert(a.linkedGroup && a.linkedGroup === b.linkedGroup);
    assert.deepEqual([a.twinRole,b.twinRole], ['A','B']);
  }
  const cards = deck.cards.filter(c => c.minigame);
  const dev = await get('development-cards');
  assert.ok(dev.enabled);
  assert.equal(dev.missions.length, 27);
  for (const i of [93,95,97]) assert.deepEqual(dev.missions.find(m=>m.code==='MG'+i)?.cardCodes,['MG'+i,'MG'+(i+1)]);
  assert.deepEqual(dev.missions.find(m=>m.code==='MG89')?.cardCodes,['MG89','MG90']);
  assert.deepEqual(dev.missions.find(m=>m.code==='MG91')?.cardCodes,['MG91','MG92']);
  assert.deepEqual(dev.missions.find(m=>m.code==='MG99')?.cardCodes,['MG99','MG100']);
  assert.equal(dev.deckId, DEVELOPMENT_DECK_ID);
  const publicDecks = await (await fetch(url + '/api/decks')).json();
  assert.ok(!publicDecks.some(d => d.deckId === dev.deckId));
  assert.equal(publicDecks.find(d => d.deckId === deck.deckId).cardCount, deck.cards.length);
  assert.equal(publicDecks.find(d => d.deckId === deck.deckId).missionCount, 21);
  const hand = await get('deck/' + dev.deckId + '?all=1');
  assert.deepEqual(hand.candidateRoles, deck.candidateRoles);
  assert.deepEqual(hand.cards.map(c => c.code), dev.missions.flatMap(m => m.cardCodes));
  const released = new Set(deck.cards.map(c => c.code));
  assert.ok(hand.cards.every(c => c.releaseStatus === 'draft' && !released.has(c.code)));
  console.log('Default server:', dev.missions.length, 'teacher-only missions,', released.size, 'official cards');
  for (const m of dev.missions) {
    const test = await get('deck/' + dev.deckId + '?cardCode=' + m.code);
    cards.push(...test.cards.filter(c => c.minigame));
  }
  assert.ok(cards.length);
  // The released and development decks are separate sessions in the studio.
  // Together they would exhaust the 64-card limit before the paired trials.
  const draftSeed = 'b'.repeat(32);
  for (const card of cards) {
    const group = released.has(card.code) ? seed : draftSeed;
    const base = { sessionKey: group + '_' + card.code, type: card.minigame };
    for (const mode of ['init', 'switch', 'resume', 'reset']) {
      const data = await post({ ...base, mode, variantIndex: mode === 'switch' ? 1 : 0 });
      assert.ok(data.ok, [mode, card.code, card.minigame, data.error].join(' '));
      assert.equal(data.clientState.type, card.minigame);
      if (['balance-scale', 'hanoi-tower', 'water-jugs'].includes(card.minigame)) assert.equal(data.clues.length, 1);
      assert.equal(data.restored, mode === 'resume');
      if (mode === 'init' && card.minigame === 'water-jugs') {
        assert.ok(Number.isInteger(data.variantIndex) && data.variantIndex >= 0 && data.variantIndex < data.variantCount);
      } else {
        assert.equal(data.variantIndex, ['switch', 'resume'].includes(mode) ? 1 % data.variantCount : 0);
      }
    }
  }
  console.log('Preview init/switch/resume/reset:', cards.length, 'cards,',
    new Set(cards.map(c => c.minigame)).size, 'types');

  const paired = {sessionKey: seed + '_pair', type: 'magnet-twins', paired: true};
  const initial = await post({...paired, mode:'init'});
  const move = role => post({...paired, mode:'action', action:'move', payload:{role, dir:'up'}});
  const left = await move('A');
  const right = await move('B');
  for (const side of ['A','B']) {
    assert.notDeepEqual(left.sides[side].posA, initial.sides[side].posA);
    assert.deepEqual(left.sides[side].posB, initial.sides[side].posB);
    assert.deepEqual(right.sides[side].posA, left.sides[side].posA);
    assert.notDeepEqual(right.sides[side].posB, left.sides[side].posB);
  }
  assert.deepEqual((await post({...paired, mode:'reset'})).sides, initial.sides);
  console.log('Paired preview: shared moves and reset OK');

  const screws={sessionKey:draftSeed+'_screws',type:'twin-screw',paired:true};
  const fresh=await post({...screws,mode:'switch',variantIndex:2});
  const moved=await post({...screws,mode:'action',action:'move',payload:{
    from:'A1Q',to:'a',role:'A',floorIdx:2,revision:fresh.sides.A.revision,
  }});
  assert.equal(moved.sides.B.steps,1);
  assert.deepEqual((await post({...screws,mode:'reset',variantIndex:2})).sides,fresh.sides);
  assert.equal((await post({...screws,mode:'reset',variantIndex:0})).sides.A.floorIdx,0);
  const ducks={sessionKey:draftSeed+'_ducks',type:'duck-home',paired:true};
  const meadow=await post({...ducks,mode:'switch',variantIndex:2});
  assert.equal(meadow.sides.B.stuck,true);
  const flock=await post({...ducks,mode:'action',action:'move',payload:{
    role:'B',command:'a↓',floorIdx:2,revision:meadow.sides.B.revision,
  }});
  assert.equal(flock.sides.A.steps,1);
  assert.deepEqual((await post({...ducks,mode:'reset',variantIndex:2})).sides,meadow.sides);
  assert.equal((await post({...ducks,mode:'reset',variantIndex:0})).sides.B.floorIdx,0);
  await post({mode:'release',sessionKey:draftSeed});

  const movePreview={sessionKey:seed+'_plans',type:'moving-day',paired:true};
  const order=await post({...movePreview,mode:'init',variantIndex:0});
  assert.deepEqual(order.clues.map(c=>c.forRole),['A','B']);
  for(const variantIndex of [1,2]){
    for(const mode of ['switch','reset','resume']){
      const result=await post({...movePreview,mode,variantIndex});
      assert.deepEqual(result.clues,order.clues);
      for(const side of Object.values(result.sides)){
        assert.equal(side.floorIdx,variantIndex);
        assert(!('goal' in side || 'plans' in side || 'clues' in side));
      }
    }
  }

  // Reconstruct each position from the public readings and the two manuals.
  const quake = { sessionKey:seed + '_' + cards.find(c => c.minigame === 'seismic-locator').code,
    type:'seismic-locator' };
  const velocity = { 'GEO-A':5, 'GEO-S':6, 'GEO-R':8 };
  const multiplier = { 'GEO-A':10, 'GEO-S':2, 'GEO-R':1 };
  for (let variantIndex = 0; variantIndex < 6; variantIndex++) {
    const {clientState:st} = await post({...quake, mode:'switch', variantIndex});
    assert.ok(!('epicenter' in st) && !('magnitude' in st));
    const radii = st.stations.map(s => Math.sqrt((velocity[s.geo] * s.dt) ** 2 - st.depth ** 2));
    assert.ok(radii.every(d => d % 8 === 0 && d <= 56));
    const matches = [];
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
      if (st.stations.every((s,i) => Math.hypot(x-s.c, y-s.r)*8 === radii[i])) matches.push('ABCDEFGH'[x]+(y+1));
    }
    assert.equal(matches.length, 1);
    const amplitudes = st.stations.map(s => s.amp / multiplier[s.geo]);
    const idx = amplitudes.findIndex(v => [1,10,100].includes(v));
    assert.ok(idx >= 0);
    const magnitude = ({16:1.9, 24:2.2, 32:2.5, 40:2.8}[radii[idx]] + Math.log10(amplitudes[idx])).toFixed(1);
    const win = await post({...quake, mode:'action', action:'submit', payload:{epicenter:matches[0], magnitude}});
    assert.ok(win.solved, st.variantId);
  }
  console.log('Seismograph: six unique intersections and manual readings OK');

  const laser = (mode, args = {}) => post({ sessionKey: seed + '_MG07', type: 'laser-array', mode, ...args });
  for (let shotId = 1; shotId <= 10; shotId++) {
    const start = await laser('switch', { variantIndex: 1 });
    assert.equal(start.solved, false);
    for (const [r, c] of [[1, 2], [1, 0], [4, 5]]) {
      for (let n = 0; n < 2; n++) {
        assert.ok((await laser('action', { action: 'toggleMirror', payload: { r, c } })).ok);
      }
    }
    const restored = await laser('resume');
    assert.equal(restored.variantIndex, 1);
    assert.equal(restored.clientState.mirrors.filter(m => m.state === 2).length, 3);
    const win = await laser('action', { action: 'fire', shotId });
    assert.ok(win.solved);
    assert.deepEqual(await laser('recover-shot', { shotId }), win);
    assert.ok((await laser('resume')).solved);
    assert.ok(!(await laser('recover-shot', { shotId: shotId + 1 })).ok);
  }
  await post({ mode: 'release', sessionKey: seed });
  assert.ok(!(await laser('action', { action: 'fire' })).ok);
  assert.equal((await laser('resume')).restored, false);
  console.log('Laser #2: 10 wins, recovery, release and expiration OK');
  return traits;
}

async function hostRecovery(url, clients) {
  const page = await fetch(url+'/gm');
  const cookie = page.headers.get('set-cookie');
  assert.match(cookie,/HttpOnly/i);
  assert.match(cookie,/SameSite=Lax/i);
  assert.match(page.headers.get('cache-control'),/no-store/);
  const handle = cookie.split(';')[0];
  function open(Cookie=handle, hostPortal=true) {
    const socket=io(url,{forceNew:true,reconnection:false,transports:['websocket'],
      extraHeaders:{ Cookie, Origin:url },auth:{hostPortal,syncVersion:RoomSync.version}});
    clients.push(socket);
    RoomSync.bind(socket,'room',state=>{socket.state=state;});
    return socket;
  }
  const request=(s,event,data)=>s.timeout(5000).emitWithAck(event,data);
  const recover=(s,action,roomId)=>request(s,'gm:recovery',{action,roomId});
  const first=open();
  const {roomId}=await request(first,'room:create',{playerName:'主持',deckId:'minigame-lab'});
  await until(()=>first.state?.me?.isGM,'original GM');
  const pin=first.state.gmPin;
  first.disconnect();
  for (const other of [open(''),open(handle,false),open(handle.slice(0,-1)+'x')]) {
    assert.equal((await recover(other,'info')).roomId,undefined);
    assert.ok((await recover(other,'resume',roomId)).error);
    other.disconnect();
  }
  const board=open();
  await request(board,'board:join',{roomId});
  assert.ok((await recover(board,'resume',roomId)).error);
  assert.ok((await recover(board,'clear',roomId)).error);
  const again=open();
  assert.deepEqual(await recover(again,'info'),{ok:true,roomId,status:'lobby'});
  assert.equal(again.state,undefined);
  assert.ok((await recover(again,'resume','0000')).error);
  assert.ok((await recover(again,'resume',roomId)).ok);
  await until(()=>again.state?.me?.isGM && again.state.roomId===roomId,'recover host');
  const fresh=open();
  await recover(again,'clear',roomId);
  assert.equal((await recover(fresh,'info')).roomId,undefined);
  assert.ok((await recover(fresh,'resume',roomId)).expired);
  assert.ok((await request(fresh,'gm:syncJoin',{roomId,gmPin:pin})).ok);
  const other=open();
  assert.equal((await recover(other,'info')).roomId,roomId);
  const latest=await request(other,'room:create',{playerName:'新主持',deckId:'minigame-lab'});
  await recover(again,'clear',roomId);
  const last=open();
  assert.equal((await recover(last,'info')).roomId,latest.roomId);
  assert.ok((await recover(last,'resume',roomId)).expired);
  for (const s of [again,board,fresh,other,last]) s.disconnect();
  console.log('GM recovery: device isolation, active lobby, board, clear, PIN, latest room OK');
}

async function multiplayer(url, clients, key, traits) {
  function client(options={}) {
    const socket = io(url, { forceNew: true, reconnection: false, transports: ['websocket'], ...options,
      auth: { ...options.auth, syncVersion: RoomSync.version } });
    clients.push(socket);
    RoomSync.bind(socket, 'room', state => { socket.state = state; });
    RoomSync.bind(socket, 'board', state => { socket.board = state; });
    return socket;
  }
  async function request(socket, event, data = {}) {
    const ack = await socket.timeout(15000).emitWithAck(event, data);
    assert.ok(ack?.ok, event + ' ' + ack?.error);
    return ack;
  }
  const gm = client();
  const { roomId } = await request(gm, 'room:create', { playerName: 'GM', gmMode: true, deckId: 'minigame-lab' });
  await until(()=>gm.state?.status==='lobby','GM lobby');
  assert.equal(gm.state.gmCards,null);
  assert.ok(gm.state.deckCards.length && gm.state.deckCards.every(c=>!('puzzle' in c) && !('answers' in c)));
  assert.ok(gm.state.deckCards.every(c => c.releaseStatus === 'released'));
  assert.ok((await gm.timeout(5000).emitWithAck('room:selectDeck', {deckId: DEVELOPMENT_DECK_ID})).error);
  const board = client();
  await request(board, 'board:join', { roomId });
  // The popout must be authorized on the very first frame in the lobby.
  // An ordinary board and a second use of its launch key both stay read-only.
  const reservation = await request(gm,'gm:live',{action:'project'});
  const projector = client();
  const paired = await request(projector,'board:join',{roomId,screenKey:reservation.screenKey});
  assert.equal(paired.screenNumber,reservation.screenNumber);
  assert(paired.screenKey && paired.screenKey !== reservation.screenKey);
  await until(()=>projector.board?.authorized && gm.state.liveDesk.screens.some(s=>
    s.number===paired.screenNumber && s.automatic && s.authorized),'automatic projector authorization');
  assert(!projector.board.director && !projector.state);
  assert(!JSON.stringify(gm.state.liveDesk).includes(reservation.screenKey));
  assert(!board.board.authorized);
  projector.disconnect();
  await until(()=>gm.state.liveDesk.screens.some(s=>s.number===paired.screenNumber && !s.online),'offline popout');
  const replay = client();
  await request(replay,'board:join',{roomId,screenKey:reservation.screenKey});
  await until(()=>replay.board,'replayed launch key');
  assert(!replay.board.authorized);
  replay.disconnect();
  const restored = client();
  await request(restored,'board:join',{roomId,screenKey:paired.screenKey});
  await until(()=>restored.board?.authorized,'projector resumes with its own key');
  await request(gm,'gm:live',{action:'revoke',number:paired.screenNumber});
  await until(()=>!restored.board.authorized,'revoke an automatically paired display');
  restored.disconnect();
  console.log('GM projector: automatic grant, one-use launch, reconnect and revoke OK');
  // A new tab has no sessionStorage. It joins by room number and the browser
  // cookie only, with no room login or projector key in the join payload.
  const portal = await fetch(url+'/gm?board='+roomId);
  const cookie = portal.headers.get('set-cookie').split(';')[0];
  const returned = await fetch(url+'/gm',{headers:{Cookie:cookie}});
  assert.equal(returned.headers.get('set-cookie').split(';')[0],cookie);
  const laptop = () => client({auth:{boardPortal:true},extraHeaders:{Cookie:cookie,Origin:url}});
  const laptopA=laptop();
  const entry=await request(laptopA,'board:join',{roomId});
  assert(!entry.screenKey && !entry.restored);
  const grantDisplay = action=>request(gm,'gm:live',{action,number:entry.screenNumber});
  const device = ()=>gm.state.liveDesk.screens.find(s=>s.number===entry.screenNumber);
  await grantDisplay('grant');
  await until(()=>laptopA.board?.authorized && device()?.resumeUntil,'remember granted display');
  const deadline=device().resumeUntil;
  assert(Math.abs(deadline-Date.now()-10800000)<10000);
  laptopA.disconnect();
  await until(()=>device()?.online===false,'browser closed');
  const laptopB=laptop(), laptopC=laptop();
  for (const tab of [laptopB,laptopC]) {
    const res = await request(tab,'board:join',{roomId});
    assert.equal(res.screenNumber,entry.screenNumber);
    assert(res.restored && !res.screenKey);
    await until(()=>tab.board?.authorized,'new tab automatically restored');
    assert(!tab.state && !tab.board.director && !board.board.authorized);
  }
  assert.equal(device().resumeUntil,deadline);
  await grantDisplay('revoke');
  await until(()=>[laptopB,laptopC].every(tab=>!tab.board.authorized),'revoke all tabs');
  await grantDisplay('grant');
  await until(()=>[laptopB,laptopC].every(tab=>tab.board.authorized),'regrant shared display');
  laptopB.disconnect();
  laptopC.disconnect();
  await until(()=>device()?.online===false,'no remaining tabs');
  await grantDisplay('revoke');
  const afterRevoke=laptop();
  assert(!(await request(afterRevoke,'board:join',{roomId})).restored);
  await until(()=>afterRevoke.board,'reopen after offline revoke');
  assert(!afterRevoke.board.authorized && !device());
  afterRevoke.disconnect();
  console.log('Display memory: signed browser, new tabs, fixed deadline and online/offline revoke OK');
  const players = Array.from({ length: 30 }, () => client());
  const credentials = await Promise.all(players.map((socket, i) =>
    request(socket, 'room:join', { roomId, playerName: 'Player' + i })));
  await request(gm, 'game:start');
  await until(() => gm.state?.status === 'playing' && board.board?.status === 'playing' &&
    players.every(s => s.state?.status === 'playing'), 'game start');
  assert.ok(gm.state.gmPin && gm.state.gmCards.length);
  assert.equal(board.board.party.total, 21);
  assert.deepEqual(board.board.party, gm.state.party);
  assert(!board.board.party.cast);
  for (const { state } of players) {
    assert.equal(state.myCards.length, 1);
    const { character, trait } = state.myCards[0];
    assert.ok(traits.has(character), `Missing role: ${character}`);
    assert.equal(trait, traits.get(character), character);
    assert.notEqual(state.myCards[0].type, 'clue-only');
    assert.equal(state.gmPin, null);
    assert.equal(state.gmCards, null);
    assert.ok(state.players.every(p => !p.handCodes));
    assert.ok(state.deckCards.every(c => !('puzzle' in c)));
    assert.deepEqual(state.myCards.map(c => c.code).sort(),
      gm.state.players.find(p => p.id === state.me.id).handCodes.slice().sort());
  }
  const music = [];
  board.on('music:source', on => music.push(on));
  assert.equal((await request(board, 'music:source', {mode:'join'})).active,true);
  assert.ok((await players[0].timeout(5000).emitWithAck('music:source',{mode:'take'})).error);
  await request(gm, 'music:source', {mode:'take'});
  await until(()=>music.at(-1)===false,'host takes audio');
  await request(gm, 'music:source', {mode:'leave'});
  await until(()=>music.at(-1)===true,'board resumes audio');
  assert.deepEqual(music,[true,false,true]);
  const hands = () => players.flatMap(socket => socket.state.myCards);
  assert.equal(new Set(hands().map(c=>c.code)).size, players.length);
  assert.equal(new Set(hands().map(c=>c.character)).size, players.length);
  assert.deepEqual(hands().map(c=>c.cardNumber).sort(),
    Array.from({length:players.length}, (_,i)=>String(i+1).padStart(2,'0')));
  assert.equal(hands().filter(c=>c.twinRole).length,18);
  assert(hands().every(c=>!('partnerCode' in c)));
  const wall = board.board.overview;
  assert.equal(wall.length,players.length);
  assert.equal(new Set(wall.map(c=>c.code)).size,players.length);
  assert(wall.every(c=>!c.title && !c.partner && !c.mgFloor && c.code.startsWith('slot-')));
  assert(players.every(p=>p.state.overview.every(c=>!c.title && !c.partner)));
  for (const c of hands()) {
    if (!c.twinRole) continue;
    const peer = hands().find(p=>p.minigame===c.minigame && p.code!==c.code);
    for (const field of ['puzzle','story','detailRule']) assert(!c[field]?.includes(peer.character));
    assert.notEqual(peer.twinRole,c.twinRole);
  }
  for (const type of ['deep-dive','moon-circus','moving-day','sandwich-flip']) {
    const cards = hands().filter(c=>c.minigame===type);
    assert(cards.length && cards.every(c=>c.minigameState?.type===type));
    if (cards.length === 2) assert.deepEqual(cards.map(c=>c.twinRole).sort(), ['A','B']);
    else assert.equal(hands().filter(c=>c.clues.some(cl=>cl.targetCode===cards[0].code)).length, 2);
  }
  const movingPlans=cards=>cards.flatMap(c=>c.clues
    .filter(cl=>['MG84','MG85'].includes(cl.targetCode))
    .map(cl=>({carrier:c.code,...cl}))).sort((a,b)=>a.targetCode.localeCompare(b.targetCode));
  const drawings=movingPlans(hands());
  assert.deepEqual(drawings.map(c=>c.targetCode),['MG84','MG85']);
  assert.equal(new Set(drawings.map(c=>c.carrier)).size,2);
  assert(drawings.every(c=>!['MG84','MG85'].includes(c.carrier)&&c.imageUrl.startsWith('data:image/svg+xml;base64,')));
  for(const c of hands().filter(c=>c.minigame==='moving-day')){
    assert(c.canRequestClue && c.requiredClueCount===1);
    assert(!c.minigameState.plans&&!c.minigameState.clues);
  }
  console.log('Official deck: 30 players, 30 unique roles, 12 solos and 9 pairs OK');
  const reader = players.find(p => p.state.myCards[0].code === 'MG02');
  const featured = reader.state.myCards[0];
  const cardCode = featured.code;
  const direction = (action, args={}) => request(gm,'gm:live',{action,...args});
  const screenA = client();
  const {screenKey,screenNumber:number} = await request(screenA,'board:join',{roomId});
  assert(number && screenKey);
  const round = {roomId,startedAt:board.board.startedAt};
  const slotFor = card => wall.find(entry=>entry.character===card.character).code;
  const castFromBoard = (screen,action,code) => request(screen,'board:live',{...round,action,code});
  async function denyCast(screen, payload) {
    const res=await screen.timeout(5000).emitWithAck('board:live',{...round,...payload});
    assert.ok(res.error,'Unexpected display access for '+payload.action);
  }
  for (const spectator of [board, reader, screenA]) {
    await denyCast(spectator,{action:'show',code:slotFor(featured)});
    await denyCast(spectator,{action:'stop'});
    for (const action of ['project','show','grant','stop','revoke','page']) {
      const denied = await spectator.timeout(5000).emitWithAck('gm:live',{action,number,code:cardCode});
      assert(denied.error);
    }
  }
  assert((await gm.timeout(5000).emitWithAck('gm:live',{action:'show',code:'unknown'})).error);
  const phone = client();
  await request(phone,'gm:syncJoin',{roomId,gmPin:gm.state.gmPin});
  assert((await phone.timeout(5000).emitWithAck('gm:live',{action:'page',page:'invalid'})).error);
  for (const page of ['rank','feed','wall','wall']) {
    const revision = screenA.board.pageRevision;
    await request(phone,'gm:live',{action:'page',page});
    await until(()=>[screenA,board].every(s=>s.board.page===page && s.board.pageRevision>revision),'remote public pages');
    assert(!screenA.board.authorized);
    assert.deepEqual(screenA.board.overview,wall);
  }
  await request(gm,'board:join',{roomId});
  await until(()=>phone.state?.liveDesk?.hostDisplays===1,'laptop scoreboard on phone remote');
  await request(phone,'gm:live',{action:'show',code:cardCode});
  await until(()=>gm.board?.live?.[0]?.code===cardCode,'phone to mirrored laptop');
  assert(!phone.board && !board.board.live);
  await request(phone,'gm:live',{action:'stop'});
  gm.emit('board:leave');
  await until(()=>phone.state.liveDesk.hostDisplays===0,'laptop returned to console');
  await direction('grant',{number});
  await until(()=>screenA.board?.authorized,'grant scoreboard channel controls');
  assert.deepEqual(screenA.board.overview,wall,'grant does not expose private mission codes or partners');
  assert(!screenA.state && !screenA.board.director);
  for (const action of ['grant','revoke','project','page']) {
    await denyCast(screenA,{action,number,page:'rank'});
  }
  assert((await screenA.timeout(5000).emitWithAck('gm:live',{action:'show',code:cardCode})).error);
  await denyCast(screenA,{action:'show',code:cardCode});
  await denyCast(screenA,{action:'show',code:'slot-'+wall.length});
  await denyCast(screenA,{action:'show',code:slotFor(featured),startedAt:round.startedAt-1});
  await denyCast(screenA,{action:'show',code:slotFor(featured),roomId:'0000'});
  assert(!screenA.board.live);
  await castFromBoard(screenA,'show',slotFor(featured));
  await until(()=>phone.state.liveDesk.codes.includes(cardCode) && screenA.board.live?.[0]?.code===cardCode,
    'projector selects a shuffled card and updates the phone');
  const twin=hands().find(c=>c.twinRole==='B');
  await request(phone,'gm:live',{action:'show',code:twin.code});
  await until(()=>screenA.board.live?.[1]?.code===twin.code,'phone takes over selection');
  await castFromBoard(screenA,'stop');
  await until(()=>!phone.state.liveDesk.codes.length && !screenA.board.live,'projector stops the phone program');
  phone.disconnect();
  for (const player of players) player.on('live:focus',focus=>{player.onAir = focus;});
  for (const card of hands().filter(c=>c.twinRole==='B')) {
    await castFromBoard(screenA,'show',slotFor(card));
    await until(()=>screenA.board?.live?.[1]?.code===card.code, 'A and B on the same screen');
    const views = screenA.board.live;
    assert.deepEqual(views.map(v=>v.twinRole),['A','B']);
    assert.equal(views[0].code,hands().find(c=>c.minigame===card.minigame && c.twinRole==='A').code);
    assert(views.every(v=>!v.ownerName && !v.character && !v.title.includes('・')));
    await until(()=>players.every(p=>{
      const code = p.state.myCards[0].code;
      return views.some(v=>v.code===code) ? p.onAir?.code===code && !p.onAir.id : !p.onAir;
    }), 'only both holders see the on-air lamp');
    assert(views.every(v=>v.minigameState.type===card.minigame && !v.answers && !v.clues));
    assert(!screenA.board.director);
  }
  assert(!board.board.authorized && !board.board.live);
  assert(!board.board.overview.some(o=>o.minigameState || o.propImages || o.desc));
  assert(!JSON.stringify(gm.state.liveDesk).includes(screenKey));
  assert(!reader.state.liveDesk);
  await direction('page',{page:'rank'});
  await until(()=>screenA.board.live===null && screenA.board.page==='rank','remote returns to standings');
  screenA.disconnect();
  await direction('revoke',{number});

  // Short tables still get both drawings. A re-deal moves the clues, not
  // the furniture or the destination the crew has already discussed.
  for(const count of [2,3]){
    const host=client();
    const {roomId}=await request(host,'room:create',{playerName:'Host',gmMode:true,deckId:'minigame-lab'});
    const party=Array.from({length:count},()=>client());
    await Promise.all(party.map((p,i)=>request(p,'room:join',{roomId,playerName:'Mover'+i})));
    await request(host,'room:selectCards',{cardCodes:['MG84','MG85','MG03'].slice(0,count)});
    await request(host,'room:setDealConfig',{exchangeSeconds:0});
    await request(host,'game:start');
    await until(()=>party.every(p=>p.state?.status==='playing'),'small moving crew');
    const plans=()=>movingPlans(party.flatMap(p=>p.state.myCards));
    const original=plans();
    assert.deepEqual(original.map(c=>c.carrier),count===2?['MG85','MG84']:['MG03','MG03']);
    const mover=party.find(p=>p.state.myCards[0].code==='MG84');
    await request(mover,'game:minigameAction',{cardCode:'MG84',action:'move',payload:{floorIdx:0,revision:0,dir:'left'}});
    await request(host,'room:redistributeAll');
    await until(()=>party.every(p=>p.state.dealRevision===1),'plans re-dealt');
    assert.deepEqual(plans(),original);
    for(const p of party)if(p.state.myCards[0].twinRole)assert.equal(p.state.myCards[0].minigameState.revision,1);
    for(const p of [...party,host])p.disconnect();
  }
  console.log('Moving day: plans on two, three and full tables, re-deal and privacy OK');

  async function startDraft(code, count) {
    const gm = client();
    const { roomId } = await request(gm, 'room:create', {
      playerName:'Teacher', studioKey:key, deckId:DEVELOPMENT_DECK_ID, developmentCardCode:code,
    });
    const players = Array.from({length:count}, () => client());
    const credentials = await Promise.all(players.map((socket, i) =>
      request(socket, 'room:join', { roomId, playerName:'Tester'+i })));
    await request(gm, 'game:start');
    await until(() => gm.state?.status==='playing' && players.every(p=>p.state?.status==='playing'), code);
    return {gm, roomId, players, credentials};
  }

  async function checkStele() {
    const {gm, roomId, players, credentials} = await startDraft('MG09', 3);
    const board = client();
    await request(board, 'board:join', {roomId});
    const isStele = card => card.propImages?.some(image => image.code === 'P_STELE');
    const steleIndex = players.findIndex(s => s.state.myCards.some(isStele));
    const reader = players[steleIndex];
    const witness = players.find(s => s !== reader);
    const stele = () => reader.state.myCards.find(isStele);
    const sharedStele = () => witness.state.sharedCards.find(isStele);
    const {code:cardCode, answers} = gm.state.gmCards.find(isStele);
    const direction = (action, args={}) => request(gm,'gm:live',{action,...args});
    const screenA = client();
    const {screenKey,screenNumber:number} = await request(screenA,'board:join',{roomId});
    assert(number && screenKey);
    await direction('grant',{number});
    await until(()=>screenA.board?.authorized && board.board?.overview, 'development projector');
    const wall = board.board.overview;
    const round = {roomId,startedAt:board.board.startedAt};
    const slotFor = card => wall.find(entry=>entry.character===card.character).code;
    const castFromBoard = (screen,action,code) => request(screen,'board:live',{...round,action,code});
    async function denyCast(screen, payload) {
      const res=await screen.timeout(5000).emitWithAck('board:live',{...round,...payload});
      assert.ok(res.error,'Unexpected display access for '+payload.action);
    }
    let camera;
    const updates = [], unauthorized = [];
    reader.on('live:focus',focus=>{ camera=focus; });
    screenA.on('live:motion',frame=>updates.push(frame));
    board.on('live:motion',frame=>unauthorized.push(frame));
    await direction('show',{code:cardCode});
    await until(()=>screenA.board.live?.[0]?.image,'inscription on screen');
    await until(()=>camera?.code===cardCode,'camera follows holder');
    const values = [90,120,0,12];
    const frame = {id:camera.id,values};
    witness.emit('live:motion',{...frame,values:[0,100,0,0]});
    reader.emit('live:motion',{...frame,values:['unsubmitted text']});
    reader.emit('live:motion',{...frame,answer:'private'});
    await until(()=>updates.length>0,'orientation on the authorized screen');
    assert.deepEqual(updates,[{code:cardCode,values}]);
    assert.deepEqual(unauthorized,[]);
    assert(!JSON.stringify(screenA.board.live).includes(answers[0]));
    screenA.disconnect();
    await until(()=>gm.state.liveDesk.screens.some(s=>s.number===number && !s.online),'projector dropped');
    const screenB = client();
    await request(screenB,'board:join',{roomId,screenKey});
    await until(()=>screenB.board?.live?.[0]?.code===cardCode,'signed-in projector reconnected');
    assert.deepEqual(screenB.board.live[0].motion,values);
    await castFromBoard(screenB,'show',slotFor(stele()));
    await direction('revoke',{number});
    await until(()=>!screenB.board.authorized && !screenB.board.live,'screen permission removed');
    await denyCast(screenB,{action:'show',code:slotFor(stele())});
    await denyCast(screenB,{action:'stop'});
    assert.deepEqual(gm.state.liveDesk.codes,[cardCode]);
    await direction('grant',{number});
    await until(()=>screenB.board.live?.length===1,'screen authorized again');
    const reading = {cardCode, answer:answers.at(-1)};
    await request(reader, 'game:toggleShare', {cardCode});
    await until(sharedStele, 'shared rubbing');
    for (const card of [stele(), sharedStele()]) {
      assert(!('answers' in card || 'steleText' in card));
    }
    assert((await witness.timeout(5000).emitWithAck('game:submitAnswer', reading)).error);
    const wrong = await request(reader, 'game:submitAnswer', {cardCode, answer:'?'});
    assert.equal(wrong.correct, false);
    assert(!('steleText' in wrong));
    await delay(2050); // Existing cooldown after an incorrect answer.
    assert(!stele().solved && !sharedStele().steleText);
    const solved = await request(reader, 'game:submitAnswer', reading);
    assert.equal(solved.steleText, answers[0]);
    await until(() => stele().solved && sharedStele()?.solved, 'reading on both hands');
    await until(()=>!screenB.board.live && !gm.state.liveDesk.codes.length,'automatic return to scores');
    await until(()=>camera===null,'camera stopped after completion');
    assert((await gm.timeout(5000).emitWithAck('gm:live',{action:'show',code:cardCode})).error);
    await denyCast(screenB,{action:'show',code:slotFor(stele())});
    screenB.disconnect();
    await direction('revoke',{number});
    console.log('Live relay: projector and phone handoff, nine dual views, reconnect, revoke, stele and return OK');
    for (const card of [stele(), sharedStele()]) {
      assert.equal(card.steleText, answers[0]);
      assert(!('answers' in card));
    }
    await until(() => reader.state.status === 'finished', 'single draft completed');
    reader.disconnect();
    const returningReader = players[steleIndex] = client();
    await request(returningReader, 'room:join', {roomId, playerToken:credentials[steleIndex].playerToken, resumeOnly:true});
    await until(() => returningReader.state?.myCards.some(isStele), 'restoring the inscription');
    assert.equal(returningReader.state.myCards.find(isStele).steleText, answers[0]);
    console.log('Stele: private answer, owner-only submission, shared reveal and reconnect OK');
  }
  await checkStele();
  const lockOwner = players.find(p=>p.state.myCards.some(c=>c.minigame==='symbol-lock'));
  const guessLock = () => lockOwner.timeout(5000).emitWithAck('game:minigameAction',
    {cardCode:'MG06',action:'submit',payload:{code:'000'}});
  for (const cooldown of [3000,5000,10000]) {
    const miss = await guessLock();
    assert(miss.wrongSubmit && !miss.rerolled);
    assert.equal(miss.cooldownMs,cooldown);
    assert((await guessLock()).error);
    if (cooldown < 10000) await delay(cooldown+40);
  }
  const scaleOwner = players.find(s => s.state.myCards.some(c => c.minigame === 'balance-scale'));
  const scale = () => scaleOwner.state.myCards.find(c => c.minigame === 'balance-scale').minigameState;
  const weigh = (action,payload={}) => scaleOwner.timeout(5000).emitWithAck('game:minigameAction',{
    cardCode:'MG02', action, payload,
  });
  const firstStart = (await weigh('start')).clientState;
  assert(firstStart.answerWaitMs > 55000 && firstStart.answerWaitMs <= 60000);
  assert((await weigh('weigh',{left:[1],right:[2,3]})).error);
  assert((await weigh('weigh',{left:[1],right:[2]})).ok);
  assert((await weigh('submit',{coin:1})).error);
  assert((await weigh('weigh',{left:[3],right:[4]})).ok);
  assert((await weigh('submit',{coin:1})).error);
  await until(() => scale().weighsUsed === 2, 'both readings');
  assert.equal(scale().answerAvailableAt,firstStart.answerAvailableAt);
  assert.equal(scale().history.length,2);
  console.log('Scale: server held the identification gate in the multiplayer room');
  assert(!hands().some(c => c.clues.some(cl => cl.emblemRole)));
  const draft = await startDraft('MG10', 5);
  const draftHands = draft.players.flatMap(p => p.state.myCards);
  const verses = draftHands.flatMap(c => c.clues.filter(cl => cl.emblemRole));
  assert.equal(verses.length, 4);
  assert.equal(new Set(verses.map(cl => cl.emblemRole)).size, 4);
  assert(verses.every(cl => cl.hideTarget));
  const poets = draftHands.filter(c => c.clues.some(cl => cl.emblemRole));
  assert.deepEqual(poets.map(c=>c.character).sort(), ['伊布','太陽伊布','月亮伊布','仙子伊布'].sort());
  assert(poets.every(c => c.clues.some(cl => cl.emblemRole === c.character)));
  const draftRooms = new Map();
  for (const [code, clueCount] of [['MG08',2], ['MG13',2], ['MG53',4], ['MG56',3], ['MG67',2]]) {
    const room = await startDraft(code, clueCount + 1);
    const cards = room.players.flatMap(p => p.state.myCards);
    assert(cards.find(c => c.code === code)?.minigameState);
    const carriers = cards.filter(c => c.clues.some(cl => cl.targetCode === code));
    assert.equal(carriers.length, clueCount, code);
    if (code === 'MG13') {
      assert.deepEqual(carriers.flatMap(c => c.clues.map(cl => cl.imageUrl)).sort(),
        ['/images/quake-manual-a.svg', '/images/quake-manual-b.svg']);
    }
    draftRooms.set(code, room);
  }
  for (const type of ['chemistry-lab', 'water-jugs', 'river-crossing', 'rune-fifteen', 'blind-maze']) {
    const participants = type === 'chemistry-lab' ? draftRooms.get('MG08').players : players;
    const roomHands = () => participants.flatMap(p => p.state.myCards);
    const owner = participants.find(s => s.state.myCards.some(c => c.minigame === type));
    const {code, minigameState} = owner.state.myCards.find(c => c.minigame === type);
    const carried = () => roomHands().flatMap(card => card.clues
      .filter(cl => cl.targetCode === code).map(cl => ({...cl, carrier:card.code})));
    const previous = carried();
    assert.equal(previous.length, type === 'water-jugs' ? 1 : 2);
    const last = previous.find(cl => cl.id.endsWith('_' + (previous.length - 1)));
    const holder = participants.find(s => s.state.myCards.some(c => c.code === last.carrier));
    await request(holder, 'game:deliverClue', {fromCardCode:last.carrier, clueId:last.id});
    const move = (action, payload = {}) => request(owner, 'game:minigameAction', {cardCode:code, action, payload});
    const {createMinigameState} = require('../minigames');
    if (type === 'chemistry-lab') {
      const reagentId = 'DBAC'[Number(minigameState.variantId.slice(-1)) - 1];
      for (let i = 0; i < 3; i++) assert((await move('pourReagent', {reagentId, vesselId:'beakerA'})).hitTrap);
    }
    if (type === 'river-crossing') {
      await move('board', {spiritId:'E'});
      for (let i=1; i>=0; i--) {
        const blocked = await move('sail');
        assert(blocked.hitTrap);
        assert.equal(blocked.clientState.safetyLeft, i);
        assert.equal(blocked.clientState.tripsLeft, 7);
      }
    }
    if (type === 'rune-fifteen') {
      const hole = minigameState.board.flat().indexOf(null);
      const r = Math.floor(hole / 4), c = hole % 4;
      const slides = await Promise.all([3-c, c, 3-c, c].map(col => move('slide', {r, c:col})));
      assert.deepEqual(slides.map(s => s.clientState.moves), [1, 2, 3, 4]);
      assert.deepEqual(slides[3].clientState.board, minigameState.board);
    }
    let result;
    if (type === 'blind-maze') {
      assert(!('traps' in minigameState || 'keyPos' in minigameState));
      const initial = createMinigameState(type, null, {variantIndex:Number(minigameState.variantId.slice(1)) - 1});
      const steps = (initial.maxConsecutiveDir + 1) * (initial.maxRetries + 1);
      for (let n = 0; n < steps && !result?.rerolled; n++) result = await move('move', {dir:initial.forbiddenDir});
    } else {
      result = await move('reset');
    }
    assert(!result.rerolled);
    assert.equal(result.clientState.variantId,minigameState.variantId);
    const ownerCard = () => roomHands().find(c=>c.code===code);
    await until(()=>ownerCard().receivedClues.length===1,'delivery kept');
    assert.equal(ownerCard().clueRevision,0);
    assert.equal(ownerCard().receivedClues[0].text,last.text);
    assert.deepEqual(carried().map(({id,carrier,text,revision})=>({id,carrier,text,revision})),
      previous.map(({id,carrier,text,revision})=>({id,carrier,text,revision})));
  }
  const packer = draftRooms.get('MG56').players.find(s => s.state.myCards.some(c => c.minigame === 'backpack-pack'));
  const bag = () => packer.state.myCards.find(c => c.minigame === 'backpack-pack');
  const place = { id:'bottle', r:1, c:1, turn:1 };
  await request(packer, 'game:minigameAction', {cardCode:bag().code, action:'place', payload:place});
  await until(() => bag().minigameState.placements.bottle?.turn === 1, 'rotated gear');
  await request(packer, 'game:minigameAction', {cardCode:bag().code, action:'clear', payload:{}});
  await until(() => !bag().minigameState.placements.bottle, 'unpacked gear');
  console.log('Verse stamps, rapid slides, rotated gear and stable clues OK');
  const liftRoom = await startDraft('MG89',2);
  const liftCard = p => p.state.myCards.find(c=>c.minigame==='twin-lift');
  const drivers = ['A','B'].map(role=>liftRoom.players.find(p=>liftCard(p)?.twinRole===role));
  assert(drivers.every(Boolean) && drivers[0]!==drivers[1]);
  const lift = (i,action,payload)=>drivers[i].timeout(5000).emitWithAck('game:minigameAction',{
    cardCode:liftCard(drivers[i]).code,action,payload:{floorIdx:0,role:i?'A':'B',...payload},
  });
  assert((await lift(0,'set',{id:'base3',revision:0})).error);
  const solveLift = require('./check-twin-lift');
  for (let floorIdx=0; floorIdx<3; floorIdx++) {
    let revision=liftCard(drivers[0]).minigameState.revision;
    for (const leg of solveLift(floorIdx)) {
      for (const [side,id] of leg.actions) {
        const res=await lift(side==='A'?0:1,'set',{floorIdx,id,revision});
        assert(res.ok,res.error);
        revision=res.clientState.revision;
      }
      const votes=await Promise.all([0,1].map(i=>lift(i,'confirm',{floorIdx,revision,ready:true})));
      assert(votes.every(v=>v.ok));
      revision+=2;
      await until(()=>drivers.every(p=>liftCard(p).minigameState.revision===revision),'paired lift movement');
      for (const p of drivers) assert.deepEqual(liftCard(p).minigameState.position,JSON.parse(leg.to));
    }
    if (floorIdx<2) {
      await Promise.all([0,1].map(i=>lift(i,'readyNext',{floorIdx,revision})));
      await until(()=>drivers.every(p=>liftCard(p).minigameState.floorIdx===floorIdx+1),'twin lift high five');
    }
  }
  assert(drivers.every(p=>liftCard(p).solved));
  await until(()=>liftRoom.gm.state.status==='finished','joint lift completion');
  console.log('Twin lift: enforced roles, 20 synchronized moves, two high fives and joint completion OK');
  const screwRoom=await startDraft('MG91',2);
  const screwCard=p=>p.state.myCards.find(c=>c.minigame==='twin-screw');
  const team=['A','B'].map(side=>screwRoom.players.find(p=>screwCard(p)?.twinRole===side));
  assert(team.every(Boolean)&&team[0]!==team[1]);
  const screwAction=(side,action,payload)=>{
    const player=team[side==='A'?0:1];
    return player.timeout(5000).emitWithAck('game:minigameAction',{
      cardCode:screwCard(player).code,action,payload:{...payload,role:side==='A'?'B':'A'},
    });
  };
  const screwRoutes=require('./check-twin-screw');
  assert((await screwAction('B','move',{...screwRoutes[0][0],floorIdx:0,revision:0})).error);
  for(const [floorIdx,route] of screwRoutes.entries()){
    for(const move of route){
      const revision=screwCard(team[0]).minigameState.revision;
      const result=await screwAction(move.role,'move',{...move,floorIdx,revision});
      assert(result.ok,result.error);
      await until(()=>team.every(p=>screwCard(p).minigameState.revision===revision+1),'synchronized screws');
      assert.deepEqual(screwCard(team[0]).minigameState.board,screwCard(team[1]).minigameState.board);
    }
    if(floorIdx<2){
      const revision=screwCard(team[0]).minigameState.revision;
      await Promise.all(['A','B'].map(side=>screwAction(side,'readyNext',{floorIdx,revision})));
      await until(()=>team.every(p=>screwCard(p).minigameState.floorIdx===floorIdx+1),'paired screw high five');
    }
  }
  await until(()=>screwRoom.gm.state.status==='finished'&&team.every(p=>screwCard(p).solved),'joint screw completion');
  console.log('Twin screw: enforced roles, 28 synchronized moves and joint completion OK');
  const duckRoom=await startDraft('MG99',2);
  const duckCard=p=>p.state.myCards.find(c=>c.minigame==='duck-home');
  const flock=['A','B'].map(role=>duckRoom.players.find(p=>duckCard(p)?.twinRole===role));
  assert(flock.every(Boolean));
  const duckAction=(role,action,command)=>{
    const p=flock[role==='A'?0:1];
    const {floorIdx,revision}=duckCard(p).minigameState;
    return p.timeout(5000).emitWithAck('game:minigameAction',{
      cardCode:duckCard(p).code,action,payload:{floorIdx,revision,command,role:role==='A'?'B':'A'},
    });
  };
  assert((await duckAction('A','move','e↑')).error);
  for (const [level,route] of require('./check-duck-home').entries()) {
    for (const {role,op,command} of route) {
      const revision=duckCard(flock[0]).minigameState.revision;
      const result=await duckAction(role,op,command);
      assert(!result.error,result.error);
      await until(()=>flock.every(p=>duckCard(p).minigameState.revision===revision+1),'paired ducks');
      assert.deepEqual(duckCard(flock[0]).minigameState,duckCard(flock[1]).minigameState);
    }
    if (level<2) {
      await Promise.all(['A','B'].map(role=>duckAction(role,'readyNext')));
      await until(()=>flock.every(p=>duckCard(p).minigameState.floorIdx===level+1),'duck high five');
    }
  }
  await until(()=>duckRoom.gm.state.status==='finished'&&flock.every(p=>duckCard(p).solved),'duck completion');
  console.log('Duck Home: shared board, enforced roles, 59 steps, joint rescue and completion OK');
  const routes=require('./check-workshops');
  for (const [i,game] of require('../workshop-missions').entries()) {
    const room=await startDraft('MG'+(93+i*2),2);
    const card=p=>p.state.myCards.find(c=>c.minigame===game.TYPE);
    const pair=['A','B'].map(role=>room.players.find(p=>card(p)?.twinRole===role));
    assert(pair.every(Boolean)&&pair[0]!==pair[1]);
    const drawings=pair.flatMap(p=>{
      const c=card(p);
      assert.equal(c.clues.length,1);
      assert(c.clues[0].targetCode!==c.code && c.requiredClueCount===1);
      return c.clues.map(cl=>cl.imageUrl);
    });
    const state=()=>card(pair[0]).minigameState;
    const act=({role,op,...data})=>{
      const p=pair[role==='A'?0:1];
      const {revision,floorIdx}=state();
      return p.timeout(5000).emitWithAck('game:minigameAction',{
        cardCode:card(p).code,action:op,payload:{...data,floorIdx,revision,role:role==='A'?'B':'A'},
      });
    };
    for (const [level,f] of game.FLOORS.entries()) {
      const opt=level?f.options.find(o=>drawings.includes(o.clue.imageUrl)):f.options[0];
      assert(opt && (!level || !('goal' in state())));
      assert(!state().plans&&!state().clues);
      for (const cmd of routes[game.TYPE](level,opt.goal)) {
        const revision=state().revision;
        const result=await act(cmd);
        assert(result.ok,result.error);
        await until(()=>pair.every(p=>card(p).minigameState.revision===revision+1),game.TYPE);
        assert.deepEqual(state(),card(pair[1]).minigameState);
      }
      if (level<2) {
        await Promise.all(['A','B'].map(role=>act({role,op:'readyNext'})));
        await until(()=>pair.every(p=>card(p).minigameState.floorIdx===level+1),'workshop high five');
      }
    }
    await until(()=>room.gm.state.status==='finished'&&pair.every(p=>card(p).solved),game.TYPE+' shared victory');
    for (const p of [...pair,room.gm]) p.disconnect();
  }
  console.log('Workshop pairs: distributed plans, role checks, sync and shared victories OK');
  const starRoom = await startDraft('MG60', 2);
  const starBoard = client();
  await request(starBoard, 'board:join', {roomId:starRoom.roomId});
  await until(() => starBoard.board?.status === 'playing', 'star chart display');
  const chart = player => player.state.myCards.find(c => c.minigame === 'star-chart');
  const observers = ['A','B'].map(role => starRoom.players.find(p => chart(p)?.twinRole === role));
  assert(observers.every(Boolean) && observers[0] !== observers[1]);
  const observe = (i, action, extra) => request(observers[i], 'game:minigameAction', {
    cardCode:chart(observers[i]).code, action,
    // Specify the opposite role to check the server uses the actual hand.
    payload:{role:i ? 'A' : 'B', floorIdx:0, ...extra},
  });
  const align = (i, index) => observe(i, 'shiftBand', {index, direction:-1});
  await Promise.all([align(0,0),align(1,1)]);
  await Promise.all([align(0,2),align(1,3)]);
  await until(() => observers.every(p => chart(p).minigameState.stageClear), 'star chart alignment');
  const revision = chart(observers[0]).minigameState.revision;
  await observe(0,'readyNext',{revision});
  await observe(0,'readyNext',{revision});
  assert.equal(chart(observers[0]).minigameState.floorIdx,0);
  assert((await observe(1,'readyNext',{revision})).floorCleared);
  await until(() => observers.every(p => chart(p).minigameState.floorIdx === 1), 'two high fives');
  await observe(1,'shiftBand',{floorIdx:1,index:2,direction:-3});
  await until(() => chart(observers[0]).minigameState.columnShifts[2] === 2,'long star drag');
  const beforeStars = starBoard.board.party.solved;
  const floors = require('../star-chart').FLOORS;
  for (const floorIdx of [1,2]) {
    const floor = floors[floorIdx];
    for (const [side,indices] of [floor.movableRows,floor.movableColumns].entries()) {
      for (const [k,index] of indices.entries()) {
        const direction = floor.answer['AB'[side]][k];
        if (!direction || (floorIdx===1 && side===1 && index===2)) continue;
        await observe(side,'shiftBand',{floorIdx,index,direction});
      }
    }
    await until(()=>observers.every(p=>chart(p).minigameState.stageClear),'pair ready');
    const revision = chart(observers[0]).minigameState.revision;
    for (const side of [0,1]) await observe(side,'readyNext',{revision,floorIdx});
    if (floorIdx===1) await until(()=>observers.every(p=>chart(p).minigameState.floorIdx===2),'last floor');
  }
  await until(()=>starBoard.board.party.solved===beforeStars+1,'two cards count once');
  const stars = starBoard.board.overview.filter(c=>c.title==='雙層星圖');
  assert.equal(stars.length,2);
  assert(stars.every(s=>s.solved && stars.some(p=>p.code===s.partner && p!==s)));
  const places = starBoard.board.leaderboard.filter(p=>stars.some(s=>s.ownerName===p.name));
  assert.equal(places.length,2);
  assert(places[0].place && places[0].place===places[1].place);
  console.log('Star chart: simultaneous roles, high fives and long drag OK');
  // Pointing is private to the two cards and must not move either pawn.
  const shadow = s => s.state?.myCards.find(c => c.minigame === 'shadow-maze');
  const day = players.find(s => shadow(s)?.twinRole === 'A');
  const night = players.find(s => shadow(s)?.twinRole === 'B');
  assert.ok(day && night && day !== night);
  const dayCard = shadow(day), nightCard = shadow(night);
  const pointers = [];
  for (const s of clients) s.on('game:shadowPing', point => pointers.push([s.id, point]));
  const point = {cardCode:dayCard.code, floor:dayCard.minigameState.floorIdx,
    attempts:dayCard.minigameState.attempts, x:2, y:1};
  night.emit('game:shadowPing', point);
  day.emit('game:shadowPing', {...point, x:6});
  day.emit('game:shadowPing', {...point, floor:point.floor+1});
  day.emit('game:shadowPing', point);
  await until(() => pointers.length, 'pointer from day to night');
  const moved = await request(day, 'game:minigameAction', {
    cardCode:dayCard.code, action:'move', payload:{role:'B', dir:'up'},
  });
  assert.deepEqual(moved.clientState.posB, dayCard.minigameState.posB);
  assert.deepEqual(moved.clientState.posA, [dayCard.minigameState.posA[0],dayCard.minigameState.posA[1]-1]);
  await until(() => shadow(night).minigameState.posA[1] === moved.clientState.posA[1], 'teammate movement');
  assert.deepEqual(pointers, [[night.id, {...point, cardCode:nightCard.code}]]);
  console.log('Shadow maze: private pointer, coordinates and role enforcement OK');

  const laser = s => s.state?.myCards.find(c => c.minigame === 'laser-array');
  const owner = players.findIndex(laser);
  assert.ok(owner >= 0);
  const card = laser(players[owner]);
  const { r, c } = card.minigameState.mirrors[0];
  const move = { cardCode: card.code, action: 'toggleMirror', payload: { r, c } };
  for (let i = 0; i < 10; i++) await request(players[owner], 'game:minigameAction', move);
  const expected = (card.minigameState.mirrors[0].state + 10) % 3;
  players[owner].disconnect();
  const back = client();
  const rejoin = await request(back, 'room:join', { roomId, playerToken: credentials[owner].playerToken, resumeOnly: true });
  assert.ok(rejoin.reconnected);
  await until(() => laser(back), 'restoring hand');
  assert.equal(laser(back).minigameState.mirrors[0].state, expected);
  assert.ok((await back.timeout(5000).emitWithAck('game:minigameAction', null)).error);
  await request(back, 'game:minigameAction', move);
  board.disconnect();
  const restoredBoard = client();
  await request(restoredBoard, 'board:join', { roomId });
  await until(() => restoredBoard.board?.status === 'playing', 'restoring scoreboard');
  const solvedBefore = restoredBoard.board.party.solved;
  await request(gm,'gm:forceSolve',{cardCode:'MG39'});
  await until(()=>restoredBoard.board.party.solved===solvedBefore+1,'paired clear counts once');
  const clearedPair = restoredBoard.board.overview.filter(c=>c.title==='磁極雙子');
  assert.equal(clearedPair.length,2);
  assert(clearedPair.every(c=>c.solved && c.partner===clearedPair.find(p=>p!==c).code));
  assert.deepEqual(restoredBoard.board.overview.map(c=>c.character),wall.map(c=>c.character));
  await request(gm, 'room:redistributeAll');
  await until(() => back.state.dealRevision === 1, 'refresh the hand after redistributing');
  assert.equal(back.state.myCards.length,1);
  await request(gm, 'game:returnLobby');
  await until(() => back.state.status === 'lobby' && restoredBoard.board.status === 'lobby', 'return lobby');
  // Keep the original 40-client stress case.
  players[owner] = back;
  for (let i=players.length; i<40; i++) {
    const extra = client();
    await request(extra, 'room:join', { roomId, playerName:'Player'+i });
    players.push(extra);
  }
  await request(gm, 'game:start', {countdown:true});
  await until(() => players.every(p=>p.state?.status==='playing'), '40 connected');
  assert.ok(players[0].state.party.opensIn > 0);
  assert.ok((await gm.timeout(5000).emitWithAck('gm:forceSolve',{cardCode:'MG02'})).error);
  assert.equal(players.filter(p=>!p.state.myCards.length).length, 40-wall.length);
  await request(gm, 'game:returnLobby');
  await until(() => players.every(p=>p.state.status==='lobby'), '40 in lobby');
  const selection = await request(gm, 'room:selectCards', {cardCodes:['MG08','MG09','MG10','MG13','MG53','MG56','MG60','MG61','MG62','MG63','MG67','MG02','MG03','MG05','MG06','MG14']});
  assert.equal(selection.count, 4);
  await request(gm, 'game:start');
  await until(() => players.every(p=>p.state.status==='playing'), 'small selection');
  assert.deepEqual(hands().map(c=>c.code).sort(), ['MG02','MG03','MG05','MG06']);
  await request(gm,'gm:finishGame',{enterDebrief:false});
  await until(()=>restoredBoard.board.status==='finished','early stop');
  assert(!restoredBoard.board.party.clear && !restoredBoard.board.party.awards);
  await request(gm, 'game:returnLobby');
  // Four text challenges let us check all the music thresholds and the final roster.
  const conductor=client(), screen=client(), cast=[client(),client()];
  const show=await request(conductor,'room:create',{playerName:'Host',gmMode:true,deckId:'demo-20'});
  const demoDisplay=await request(screen,'board:join',{roomId:show.roomId});
  await request(conductor,'gm:live',{action:'grant',number:demoDisplay.screenNumber});
  for(const [i,s] of cast.entries())await request(s,'room:join',{roomId:show.roomId,playerName:'Crew'+i});
  const challenges=require('../puzzles/demo-20.json').cards.slice(0,4);
  await request(conductor,'room:selectCards',{cardCodes:challenges.map(c=>c.code)});
  await request(conductor,'game:start');
  await until(()=>cast.every(s=>s.state?.status==='playing'),'four missions');
  await until(()=>screen.board?.status==='playing','public demo scoreboard');
  await request(screen,'board:live',{roomId:show.roomId, startedAt:screen.board.startedAt,
    action:'show',code:screen.board.overview[0].code});
  await until(()=>screen.board.live?.[0]?.code===challenges[0].code,'non-shuffled demo selection');
  for(const [i,c] of challenges.entries()){
    const owner=cast.find(s=>s.state.myCards.some(m=>m.code===c.code));
    await request(owner,'game:submitAnswer',{cardCode:c.code,answer:c.answers[0]});
    await until(()=>screen.board.party.solved===i+1,'stage progress');
    assert.equal(screen.board.party.quarter,Math.min(3,i+1));
    assert.equal(screen.board.party.last?.length||0,3-i);
    assert(!screen.board.party.last?.some(g=>g.codes || g.title));
  }
  await until(()=>cast.every(s=>s.state.party.clear),'awards');
  const result=screen.board.party;
  assert.deepEqual(result,cast[0].state.party);
  assert.equal(result.cast.length,4);
  assert.equal(result.players,2);
  assert.ok(result.awards.some(a=>a.label==='壓軸英雄'));
  await request(client(),'room:join',{roomId:show.roomId,playerName:'Late'});
  await until(()=>screen.board.leaderboard.length===3,'late viewer');
  assert.deepEqual(screen.board.party,result);
  console.log('Opening gate, progress cues, awards and final photo roster OK');
  // Physical props can be submitted only by their current owner. Repeated taps
  // preserve the first request time, and approval removes the pending marker.
  const teacher=client(), students=[client(),client()];
  const oz=await request(teacher,'room:create',{playerName:'Host',gmMode:true,deckId:'oz-fairytale'});
  for(const [i,s] of students.entries())await request(s,'room:join',{roomId:oz.roomId,playerName:'Student'+i});
  await request(teacher,'game:start');
  await until(()=>teacher.state?.status==='playing' && students.every(s=>s.state?.status==='playing'),'Oz opening');
  const projection=client();
  await request(projection,'board:join',{roomId:oz.roomId});
  const celebrated=[];
  projection.on('board:celebrate',event=>celebrated.push(event.cardCode));
  const textCard=teacher.state.gmCards.find(c=>c.verifyType==='text' && c.answers?.length);
  const author=students.find(s=>s.state.me.id===textCard.ownerId);
  assert.ok((await request(author,'game:submitAnswer',{cardCode:textCard.code,answer:textCard.answers[0]})).correct);
  const blocks=teacher.state.gmCards.find(c=>c.code==='B5');
  const builder=students.find(s=>s.state.me.id===blocks.ownerId);
  // Reference construction used by the debrief's projection demo.
  const placements=[
    {id:'black', cells:[[0,0,0],[0,1,0],[0,2,0],[0,3,0],[1,3,0],[2,3,0]]},
    {id:'yellow',cells:[[0,0,3],[0,1,3],[1,0,3],[2,0,3],[3,0,3]]},
    {id:'white', cells:[[0,0,1],[0,0,2],[1,0,0],[1,0,1],[2,0,0]]},
    {id:'brown', cells:[[3,2,2],[3,3,0],[3,3,1],[3,3,2],[3,3,3]]},
    {id:'green', cells:[[2,2,0],[3,0,0],[3,1,0],[3,2,0]]},
    {id:'blue',  cells:[[3,1,3],[3,2,3]]},
  ];
  assert.ok((await request(builder,'game:submitShadowBlocks',{cardCode:blocks.code,placements})).correct);
  await until(()=>projection.board?.solvedCount===2 && teacher.state.solvedCount===2,'scoreboard updates');
  assert.deepEqual(celebrated,[textCard.code,blocks.code]);
  console.log('Text and 3D submissions: player confirmation, GM and scoreboard OK');
  const mission=teacher.state.gmCards.find(c=>c.verifyType==='gm-approve' && !c.solved);
  assert.ok(mission);
  const holder=students.find(s=>s.state.me.id===mission.ownerId);
  const other=students.find(s=>s!==holder);
  const payload={cardCode:mission.code};
  const reviewed=()=>teacher.state.gmCards.find(c=>c.code===mission.code);
  assert.ok((await other.timeout(5000).emitWithAck('game:review',payload)).error);
  await request(holder,'game:review',payload);
  await until(()=>reviewed().reviewAt && holder.state.myCards.some(c=>c.mission?.reviewPending),'review request');
  const first=reviewed().reviewAt;
  await request(holder,'game:review',payload);
  assert.equal(reviewed().reviewAt,first);
  await request(teacher,'gm:forceSolve',payload);
  await until(()=>reviewed().solved && !reviewed().reviewAt,'review approval');
  console.log('Physical mission: request, ownership and approval OK');
  const dev = await (await fetch(url + '/api/gm/development-cards', {headers:{'x-sim-key':key}})).json();
  const solo = dev.missions.find(m => !m.linked);
  const soloHost = client();
  await request(soloHost, 'room:create', {playerName:'Teacher', studioKey:key, deckId:dev.deckId,
    developmentCardCode:solo.code});
  await until(() => soloHost.state?.status === 'lobby', 'solo development room');
  const selected = soloHost.state.deckCards.filter(c=>c.selected);
  assert.deepEqual(selected.filter(c=>c.type!=='clue-only').map(c=>c.code), [solo.code]);
  assert.equal(selected.filter(c=>c.type==='clue-only' && !c.cardNumber).length, 2);
  assert((await client().timeout(5000).emitWithAck('room:create', {playerName:'Teacher', studioKey:key,
    deckId:dev.deckId, developmentCardCode:'MG68'})).error);
  const pair = dev.missions.find(m => m.cardCodes.includes('MG62'));
  assert.deepEqual(pair.cardCodes, ['MG62', 'MG63']);
  {
    const host = client();
    assert.ok((await host.timeout(5000).emitWithAck('room:create', {playerName:'Teacher',deckId:dev.deckId,
      developmentCardCode:pair.cardCodes[0]})).error);
    const testRoom = await request(host, 'room:create', { playerName: 'Dev GM', gmMode: true, studioKey:key,
      deckId: dev.deckId, developmentCardCode: pair.cardCodes[1] });
    await until(() => host.state?.status === 'lobby', 'development room');
    assert.deepEqual(host.state.deckCards.filter(c => c.selected && c.type === 'minigame')
      .map(c => c.code).sort(), [...pair.cardCodes].sort());
    const testers = [client(), client()];
    for (const [i, tester] of testers.entries()) {
      await request(tester, 'room:join', {roomId: testRoom.roomId, playerName: 'Tester' + i});
      if (i === 0) assert.ok((await host.timeout(5000).emitWithAck('game:start', {})).error);
    }
    await request(host, 'game:start');
    await until(() => testers.every(t => t.state?.status === 'playing'), 'development deal');
    const dealt = testers.map(t => t.state.myCards.find(c => pair.cardCodes.includes(c.code))?.code);
    assert.deepEqual(dealt.sort(), [...pair.cardCodes].sort());
    console.log('Development room: teacher access, two players and distinct roles OK');
  }
  console.log('40 players + GM + board: deal, private fields, moves, reconnect, lobby OK');
}

async function simulator(url, key) {
  async function api(route, data) {
    const res = await fetch(url + '/api/sim/' + route, {
      method: data ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', 'x-sim-key': key },
      body: JSON.stringify(data), signal: AbortSignal.timeout(15000),
    });
    assert.ok(res.ok, route);
    return res.json();
  }
  for (let i = 0; i < 2; i++) {
    const sim = await api('start', { botCount: 8, behaviorMode: 'stress', deckId: 'oz-fairytale' });
    assert.ok(sim.ok);
    const live = (await api('status')).selected;
    assert.equal(live.simId, sim.simId);
    assert.equal(live.connectedBots, 8);
    assert.equal(live.roomStatus, 'playing');
    assert.equal((await api('stop', { simId: sim.simId })).activeCount, 0);
    const stopped = (await api('status')).sessions.find(s => s.simId === sim.simId);
    assert.equal(stopped.connectedBots, 0);
    assert.equal(stopped.hasVirtualGm, false);
  }
  console.log('Simulator: two create/start/stop cycles OK');
  const trial = await api('start', {rehearsal:true});
  const simId = trial.simId;
  const drill = action => api('action', {simId, action});
  try {
    const live = (await api('status')).selected;
    assert.equal(live.roomStatus, 'playing');
    assert.equal(live.connectedBots, live.totalCount);
    assert.ok((await drill('offline')).absent);
    assert.equal((await api('status')).selected.connectedBots, live.connectedBots - 1);
    assert.equal((await drill('rejoin')).absent, null);
    assert.equal((await api('status')).selected.connectedBots, live.connectedBots);
    await drill('one');
    await drill('lastThree');
    assert.equal((await api('status')).selected.roomStatus, 'playing');
    await drill('finish');
    assert.equal((await api('status')).selected.roomStatus, 'finished');
  } finally {
    assert.equal((await api('stop', {simId})).activeCount, 0);
  }
  console.log('Host rehearsal: join, replace, finish and stop OK');
}

async function main() {
  checkCleanup();
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const key = require('node:crypto').randomUUID();
  // Use the same startup command as Render so a local-only feature gate cannot hide regressions.
  const app = spawn(process.execPath, ['server.js'], {
    cwd: require('node:path').join(__dirname, '..'), windowsHide: true,
    env: { ...process.env, PORT: String(port), SIM_KEY: key }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  const clients = [];
  let ready = false;
  app.stdout.on('data', chunk => { if (chunk.toString().includes('localhost:' + port)) ready = true; });
  try {
    await until(() => ready || app.exitCode !== null, 'server startup');
    assert.ok(ready, 'server stopped before startup');
    const url = 'http://127.0.0.1:' + port;
    await hostRecovery(url, clients);
    const traits = await previews(url, key);
    await multiplayer(url, clients, key, traits);
    await simulator(url, key);
    assert.equal(app.exitCode, null);
  } finally {
    clients.forEach(socket => socket.disconnect());
    app.kill();
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
