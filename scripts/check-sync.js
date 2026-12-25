// Run with node scripts/check-sync.js. No existing rooms or remote URLs are used.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once, EventEmitter } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { io } = require('socket.io-client');
const RoomSync = require('../public/room-sync');
const { diff } = require('../room-stream');
const { preparePokemonCards } = require('../pokemon-deck');
const deck = preparePokemonCards(require('../puzzles/minigame-lab.json').cards);
const key = 'sync-test-loopback';
const count = 38;

function verifyCodec() {
  const chat = Array.from({ length: 150 }, (_, id) => ({ id, text: '消息' + id }));
  const source = { chat, list: [{ start: true, old: 1 }], sharedNotes: '甲💡乙', gmPlayerInks: [] };
  const target = { chat: [...chat.slice(1), {id:150}], list: [{ start:false, nested:[null] }],
    sharedNotes:'甲乙', gmPlayerInks:[{strokes:[]}] };
  const changes = [];
  diff(source, target, [], changes);
  assert(JSON.stringify(changes).length < 400);
  assert.deepEqual(RoomSync.apply(source, changes), target);
  assert.equal(source.chat[0].id, 0);
  assert.equal(source.list[0].start, true);
  const mock = new EventEmitter();
  let seen = 0, requested = 0;
  RoomSync.bind(mock, 'room', () => seen++);
  mock.on('sync:resync', () => requested++);
  mock.emit('room:state', source, 1);
  for (const from of [2,3]) mock.emit('room:delta', { from, to: from + 1, changes });
  assert.deepEqual([seen, requested], [1, 1]);
  mock.emit('room:state', source, 5);
  mock.emit('room:delta', { from: 5, to: 6, changes });
  assert.equal(seen, 3);
}

async function until(test) {
  for (let i = 0; i < 800; i++) {
    if (test()) return;
    await delay(10);
  }
  throw Error('Timeout: ' + test);
}
async function request(sock, event, data = {}) {
  const ack = await sock.timeout(12000).emitWithAck(event, data);
  assert(ack?.ok, event + ' ' + ack?.error);
  return ack;
}
async function measure(url, modern, full) {
  const clients = [];
  let bytes = 0;
  function connect(board = false) {
    const socket = io(url, { forceNew:true, transports:['websocket'], reconnection:false,
      auth:modern ? { syncVersion:RoomSync.version, syncAck:true } : {} });
    clients.push(socket);
    socket.io.engine.on('packet', packet => {
      if (packet.type === 'message') bytes += 1 + Buffer.byteLength(packet.data);
    });
    socket.frames = 0;
    const channel = board ? 'board' : 'room';
    const link = {
      on: (event, listener) => socket.on(event, (...args) => {
        if (socket.skip && event === channel + ':delta') { socket.skip = false; return; }
        listener(...args);
      }),
      emit: (...args) => socket.emit(...args),
    };
    socket.resolve = RoomSync.bind(link, channel, state => {
      socket.st = state;
      socket.frames++;
    });
    return socket;
  }
  const gm = connect();
  const {roomId} = await request(gm, 'room:create', {
    playerName:'主持人', gmMode:true, deckId:full ? 'minigame-lab-dev' : 'minigame-lab',
    studioKey:key, developmentCardCode:'MG66',
  });
  const stats = async () => {
    const data = await (await fetch(url + '/api/sim/status?traffic=' + roomId, {headers:{'x-sim-key':key}})).json();
    return data.usage.selected;
  };
  try {
    if (full) {
      // Teacher-only room. Fill any remaining seats with real solo drafts.
      const extra = deck.development.filter(c => !c.linkedGroup && c.minigame && c.releaseStatus === 'draft');
      const cardCodes = [...deck.official,...extra].slice(0,count).map(c => c.code);
      assert.equal(cardCodes.length, count);
      await request(gm,'room:selectCards',{cardCodes});
    }
    const {screenKey} = await request(gm,'gm:live',{action:'project'});
    const board = connect(true);
    const display = await request(board,'board:join',{roomId, screenKey});
    const players = Array.from({length:count}, () => connect());
    const tokens = await Promise.all(players.map((s,i) => request(s,'room:join',{roomId,playerName:'學生'+(i+1)})));
    await until(() => players.every(p => p.st?.players.length === count + 1));
    await request(gm,'game:start');
    await until(() => clients.every(c => c.st?.status === 'playing'));
    assert.equal(players.flatMap(c => c.st.myCards).length, full ? count : deck.official.length);
    if (full) assert(players.every(c => c.st.myCards.length === 1));
    assert(players.every(c => !c.st.gmCards?.length && !c.st.gmPin && !c.st.gmPlayerInks));
    assert(!board.st.myCards && board.st.authorized);
    const owns = (type, role) => players.find(p => p.st.myCards.some(c =>
      c.minigame === type && (!role || c.twinRole === role)));
    const single = owns('laser-array'), a = owns('moving-day','A'), b = owns('moving-day','B');
    const card = player => player.st.myCards[0];
    const state = player => card(player).minigameState;
    const lag = [];
    async function move(p, action, payload) {
      const start = performance.now();
      const cardCode = card(p).code;
      const ack = await request(p,'game:minigameAction',{cardCode, action, payload});
      lag.push(performance.now() - start);
      if (modern) {
        assert.equal(ack.clientState, undefined);
        assert.deepEqual(p.resolve(cardCode,ack.revision),state(p));
      } else assert.deepEqual(ack.clientState, state(p));
    }
    const laser = () => {
      const { r, c } = state(single).mirrors[0];
      return move(single,'toggleMirror',{r,c});
    };
    let index = 0;
    const sofa = () => move(a,'move',{dir:index++ % 2 ? 'right' : 'left', floorIdx:0, revision:state(a).revision});
    await laser();
    await delay(100);
    const setup = bytes;
    const before = await stats();
    const frames = players.map(p => p.frames);
    const initial = state(b).revision;
    lag.length = 0;
    for (let i = 0; i < 30; i++) await Promise.all([laser(),sofa()]);
    await until(() => state(b).revision === initial + 30);
    await delay(100);
    const mixed = bytes - setup;
    const after = await stats();
    assert.equal(after.sent - before.sent, mixed, 'teacher counter matches all receiving sockets');
    assert.equal(after.sent, after.player + after.host + after.screen);
    assert.equal(after.missions.reduce((sum,m) => sum + m.moves,0),61);
    if (modern) {
      assert.equal(after.snapshots,before.snapshots);
      players.forEach((p,i) => {
        if (![a,b,single].includes(p)) assert.equal(p.frames, frames[i], 'unrelated recipient');
      });
    }
    const sorted = lag.slice().sort((x,y) => x-y);
    await request(gm,'gm:live',{action:'show',code:card(a).code});
    await until(() => board.st.live?.length === 2);
    await delay(80);
    const start = bytes;
    for (let i = 0; i < 10; i++) await sofa();
    await until(() => board.st.live.every(v => v.minigameState.revision === state(a).revision));
    await delay(80);
    const onAir = bytes - start;
    const startChat = bytes;
    for (const [i,p] of players.entries()) p.emit('chat:send',{text:'全班報到'+i});
    await until(() => players.every(c => c.st.chat.filter(m => m.text.startsWith('全班報到')).length === count));
    await delay(100);
    const chat = bytes - startChat;
    if (modern) {
      await request(gm,'gm:live',{action:'revoke',number:display.screenNumber});
      await until(() => !board.st.live && !board.st.authorized);
      assert((await board.emitWithAck('sync:resync',{channel:'room'})).error);
      await request(board,'sync:resync',{channel:'board'});
      assert(!board.st.authorized && !board.st.live && !board.st.gmCards);
      await request(single,'game:toggleShare',{cardCode:card(single).code});
      await until(() => players.every(p => p.st.sharedCards.length === 1));
      const watch = (s, code) => request(s,'sync:watchShared',{cardCode:code, startedAt:s.st.startedAt});
      const shared = s => s.st.sharedCards[0]?.minigameState;
      assert(players.every(p => !shared(p)));
      assert((await b.emitWithAck('sync:watchShared',{cardCode:card(a).code,startedAt:b.st.startedAt})).error);
      assert((await b.emitWithAck('sync:watchShared',{cardCode:card(single).code,startedAt:0})).error);
      await watch(b,card(single).code);
      assert.deepEqual(shared(b),state(single));
      await laser();
      await until(() => JSON.stringify(shared(b)) === JSON.stringify(state(single)));
      assert(players.every(p => p === b || !shared(p)));
      await watch(b,null);
      assert(!shared(b));
      await laser();
      await watch(b,card(single).code);
      assert.deepEqual(shared(b),state(single));
      await request(single,'game:toggleShare',{cardCode:card(single).code});
      await until(() => players.every(p => !p.st.sharedCards.length));
      const readers = players.filter(p=>p!==a && p!==b).slice(0,3);
      const sharedRuns = {};
      for (const n of [0,3,36]) {
        await request(a,'game:toggleShare',{cardCode:card(a).code});
        await until(()=>players.every(p=>p.st.sharedCards.length === 1));
        const viewers = n === 36 ? players.filter(p=>p!==a && p!==b) : readers.slice(0,n);
        await Promise.all(viewers.map(p=>watch(p,card(a).code)));
        await delay(50);
        const start = bytes;
        const seen = players.map(p=>p.frames);
        for(let i=0;i<60;i++) await sofa();
        await until(()=>viewers.every(p=>shared(p)?.revision === state(a).revision));
        await delay(50);
        sharedRuns[n] = bytes - start;
        for (const [i,p] of players.entries()) {
          if (![a,b,...viewers].includes(p)) assert.equal(p.frames,seen[i]);
        }
        await request(a,'game:toggleShare',{cardCode:card(a).code});
        await until(()=>players.every(p=>!p.st.sharedCards.length));
      }
      console.log('Shared board (60 moves), bytes by reader count',sharedRuns);
      assert(sharedRuns[3] < sharedRuns[36] * 0.25);
      for (const content of ['觀測位置 A3', '觀測位置 B3', '']) {
        b.emit('notes:update',{content});
        await until(() => players.every(p => p.st.sharedNotes === content));
      }
      const line = { color:'gold', pts:[[1,2],[3,4]] };
      const ink = data => request(a,'player:syncInk',{inkKey:'pad', ...data});
      await ink({strokes:[line]});
      await ink({base:1,keep:1,strokes:[line]});
      await until(() => gm.st.gmPlayerInks[0]?.strokes.length === 2);
      assert((await a.emitWithAck('player:syncInk',{inkKey:'pad',base:1,keep:1,strokes:[]})).reset);
      await ink({base:2,keep:1,strokes:[]});
      await until(() => gm.st.gmPlayerInks[0].strokes.length === 1);
      await ink({base:1,keep:0,strokes:[]});
      await until(() => gm.st.gmPlayerInks.length === 0);
      // One stroke per device, then a second stroke. Clear a pad in the
      // middle without retransmitting all later pads to the host.
      const drawing = (client, i, data) => request(client,'player:syncInk',{inkKey:'sheet', ...data,
        strokes:[{pts:Array.from({length:25},(_,j)=>[i,j])}]});
      await Promise.all(players.map((p,i)=>drawing(p,i)));
      await until(() => gm.st.gmPlayerInks.length === count);
      await Promise.all(players.map((p,i)=>drawing(p,i,{base:1,keep:1})));
      await until(() => gm.st.gmPlayerInks.every(p => p.strokes.length === 2));
      const erased = gm.st.gmPlayerInks[15].playerId;
      const eraseStart = bytes;
      await request(players.find(p=>p.st.me.id===erased),'player:syncInk',{inkKey:'sheet',strokes:[]});
      await until(() => gm.st.gmPlayerInks.length === count - 1);
      assert(bytes - eraseStart < 500);
      assert(!gm.st.gmPlayerInks.some(p => p.playerId === erased));
      // Simulate one lost delta. The subsequent one must trigger exactly one
      // fresh, authorized snapshot without affecting the sender or spectators.
      b.skip = true;
      await sofa();
      await sofa();
      await until(() => state(b).revision === state(a).revision);
      assert.equal((await stats()).repairs,2);
      const idx = players.indexOf(b);
      const playerToken = tokens[idx].playerToken;
      const held = card(b).code;
      b.disconnect();
      await sofa();
      const back = connect();
      await request(back,'room:join',{roomId,playerToken,resumeOnly:true});
      await until(() => back.st && state(back).revision === state(a).revision);
      assert.equal(card(back).code,held);
      const old = state(back);
      await request(back,'sync:resync',{channel:'room'});
      assert.deepEqual(state(back),old);
      const group = players.filter(p=>![a,b,single].includes(p)).slice(0,5);
      for (const p of group) p.disconnect();
      await until(() => gm.st.players.filter(p=>!p.online).length === 5);
      await Promise.all(group.map(async p => {
        const fresh = connect();
        await request(fresh,'room:join',{roomId,playerToken:tokens[players.indexOf(p)].playerToken,resumeOnly:true});
        await until(() => fresh.st);
        assert.deepEqual(fresh.st.myCards.map(c=>c.code),p.st.myCards.map(c=>c.code));
        assert(!fresh.st.gmPlayerInks);
      }));
      const m = await stats();
      assert.equal(m.resumes,6);
      assert.equal(m.repairs,3);
      assert.equal(m.players,38);
      assert(!JSON.stringify(m).includes(playerToken));
    }
    return {setup,mixed,onAir,chat,p50:+sorted[29].toFixed(2),p95:+sorted[56].toFixed(2)};
  } finally {
    for (const sock of clients) sock.disconnect();
    await delay(300);
  }
}

async function main() {
  verifyCodec();
  const probe = require('node:net').createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const meterFile = require('node:path').join(require('node:os').tmpdir(), 'traffic-' + require('node:crypto').randomUUID() + '.json');
  const child = spawn(process.execPath,['server.js'],{cwd:require('node:path').join(__dirname,'..'),
    env:{...process.env,PORT:String(port),SIM_KEY:key,MONTHLY_BANDWIDTH_GB:'5',BANDWIDTH_FILE:meterFile},
    windowsHide:true,stdio:['ignore','pipe','inherit']});
  try {
    await once(child.stdout,'data');
    const url = 'http://127.0.0.1:' + port;
    for (const path of ['/','/gm','/sim','/sim/play']) {
      const page = await fetch(url + path,{headers:{'accept-encoding':'br'}});
      assert.equal(page.status,200);
      assert.equal(page.headers.get('content-encoding'),'br');
      assert.equal(page.headers.get('cache-control'),path==='/gm' ? 'no-store' : 'no-cache');
      assert.equal(page.headers.has('set-cookie'),path==='/gm');
      if (path==='/sim/play') assert.equal(page.headers.get('content-security-policy'),"frame-ancestors 'self'");
      assert.match(await page.text(), /<!doctype html>/i);
    }
    assert.equal((await fetch(url + '/api/sim/status?traffic=auto')).status,401);
    const calibrate = (body, headers) => fetch(url + '/api/sim/bandwidth', {
      method:'POST', headers:{'content-type':'application/json', ...headers}, body:JSON.stringify(body),
    });
    assert.equal((await calibrate({})).status,401);
    const headers = {'x-sim-key':key};
    const {monthly} = await (await fetch(url + '/api/sim/status?compact=1', {headers})).json();
    const {month,id} = monthly;
    assert.equal((await calibrate({month,id,usedGB:-1},headers)).status,400);
    assert.equal((await (await calibrate({month,id,usedGB:4.25},headers)).json()).level,85);
    for (const full of [false,true]) {
      const legacy = await measure(url,false,full);
      const delta = await measure(url,true,full);
      console.log(full ? '38 hands' : 'official', '38 players + host + projector, bytes and ACK ms', {legacy,delta});
      assert(delta.mixed < legacy.mixed * 0.05);
      assert(delta.onAir < legacy.onAir * 0.05);
      assert(delta.chat < legacy.chat * 0.1);
    }
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const ended = once(child,'exit');
      child.kill();
      await ended;
    }
    require('node:fs').rmSync(meterFile,{force:true});
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
