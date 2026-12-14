// Smoke-test a separate local process. Never join an existing user's room.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { io } = require('socket.io-client');
const { PreviewStore, sweepEmptyRooms } = require('../runtime-store');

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

async function previews(url) {
  const seed = 'a'.repeat(32);
  const get = async path => {
    const res = await fetch(url + '/api/gm/' + path, { signal: AbortSignal.timeout(10000) });
    assert.ok(res.ok, path);
    return res.json();
  };
  const post = async data => {
    const res = await fetch(url + '/api/gm/preview-minigame', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data), signal: AbortSignal.timeout(10000),
    });
    return res.json();
  };
  const deck = await get('deck/minigame-lab');
  const cards = deck.cards.filter(c => c.minigame);
  const dev = await get('development-cards');
  assert.ok(dev.enabled);
  const hand = await get('deck/' + dev.deckId + '?all=1');
  assert.deepEqual(hand.cards.map(c => c.code), dev.missions.flatMap(m => m.cardCodes));
  for (const m of dev.missions) {
    const test = await get('deck/' + dev.deckId + '?cardCode=' + m.code);
    cards.push(...test.cards.filter(c => c.minigame));
  }
  assert.ok(cards.length);
  for (const card of cards) {
    const base = { sessionKey: seed + '_' + card.code, type: card.minigame };
    for (const mode of ['init', 'switch', 'resume', 'reset']) {
      const data = await post({ ...base, mode, variantIndex: mode === 'switch' ? 1 : 0 });
      assert.ok(data.ok, [mode, card.code, card.minigame, data.error].join(' '));
      assert.equal(data.clientState.type, card.minigame);
      assert.equal(data.restored, mode === 'resume');
      assert.equal(data.variantIndex, ['switch', 'resume'].includes(mode) ? 1 % data.variantCount : 0);
    }
  }
  console.log('Preview init/switch/resume/reset:', cards.length, 'cards,',
    new Set(cards.map(c => c.minigame)).size, 'types');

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
}

async function multiplayer(url, clients) {
  function client() {
    const socket = io(url, { forceNew: true, reconnection: false, transports: ['websocket'] });
    clients.push(socket);
    socket.on('room:state', state => { socket.state = state; });
    socket.on('board:state', state => { socket.board = state; });
    return socket;
  }
  async function request(socket, event, data = {}) {
    const ack = await socket.timeout(15000).emitWithAck(event, data);
    assert.ok(ack?.ok, event + ' ' + ack?.error);
    return ack;
  }
  const gm = client();
  const { roomId } = await request(gm, 'room:create', { playerName: 'GM', gmMode: true, deckId: 'minigame-lab' });
  const board = client();
  await request(board, 'board:join', { roomId });
  const players = Array.from({ length: 40 }, () => client());
  const credentials = await Promise.all(players.map((socket, i) =>
    request(socket, 'room:join', { roomId, playerName: 'Player' + i })));
  await request(gm, 'game:start');
  await until(() => gm.state?.status === 'playing' && board.board?.status === 'playing' &&
    players.every(s => s.state?.status === 'playing'), 'game start');
  assert.ok(gm.state.gmPin && gm.state.gmCards.length);
  for (const { state } of players) {
    assert.equal(state.gmPin, null);
    assert.equal(state.gmCards, null);
    assert.ok(state.players.every(p => !p.handCodes));
    assert.ok(state.deckCards.every(c => !('puzzle' in c)));
    assert.deepEqual(state.myCards.map(c => c.code).sort(),
      gm.state.players.find(p => p.id === state.me.id).handCodes.slice().sort());
  }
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
  await request(gm, 'game:returnLobby');
  await until(() => back.state.status === 'lobby' && restoredBoard.board.status === 'lobby', 'return lobby');
  const dev = await (await fetch(url + '/api/gm/development-cards')).json();
  const pair = dev.missions.find(m => m.linked);
  if (pair) {
    const host = client();
    await request(host, 'room:create', { playerName: 'Dev GM', gmMode: true,
      deckId: dev.deckId, developmentCardCode: pair.cardCodes[1] });
    await until(() => host.state?.status === 'lobby', 'development room');
    assert.deepEqual(host.state.deckCards.filter(c => c.selected && c.type === 'minigame')
      .map(c => c.code).sort(), [...pair.cardCodes].sort());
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
}

async function main() {
  checkCleanup();
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const key = require('node:crypto').randomUUID();
  const app = spawn(process.execPath, ['server.js', '--dev-cards'], {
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
    await previews(url);
    await multiplayer(url, clients);
    await simulator(url, key);
    assert.equal(app.exitCode, null);
  } finally {
    clients.forEach(socket => socket.disconnect());
    app.kill();
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
