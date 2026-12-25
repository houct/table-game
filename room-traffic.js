// Engine.IO application packets (including ACKs), before TLS/transport framing.
// No message bodies, credentials, player ids or names are retained.
const totals = new WeakMap();
function stats(room) {
  if (!totals.has(room)) totals.set(room, {
    sent: 0, received: 0, packets: 0, snapshots: 0, deltas: 0, resumes: 0, repairs: 0,
    player: 0, host: 0, screen: 0, seconds: new Array(60), missions: new Map(),
  });
  return totals.get(room);
}

function observe(socket, rooms) {
  function record(packet, outgoing) {
    if (packet.type !== 'message' || !packet.data) return;
    const body = packet.data;
    const screen = typeof body === 'string' &&
      (body.startsWith('2["board:state"') || body.startsWith('2["board:delta"') || body.startsWith('2["live:motion"'));
    const id = screen ? socket.data.boardRoomId : socket.data.roomId || socket.data.boardRoomId;
    const room = rooms.get(id);
    if (!room) return;
    const meter = stats(room);
    const bytes = 1 + Buffer.byteLength(body);
    if (!outgoing) {
      meter.received += bytes;
      return;
    }
    meter.sent += bytes;
    meter.packets++;
    if (screen || !socket.data.roomId) meter.screen += bytes;
    else if (room.gmMode && socket.data.playerToken === room.players.find(p => p.role === 'gm')?.token) meter.host += bytes;
    else meter.player += bytes;
    if (typeof body === 'string') {
      if (/^2\["(room|board):state"/.test(body)) meter.snapshots++;
      if (/^2\["(room|board):delta"/.test(body)) meter.deltas++;
    }
    const second = Math.floor(Date.now() / 1000);
    const index = second % 60;
    if (meter.seconds[index]?.second !== second) meter.seconds[index] = { second, bytes: 0 };
    meter.seconds[index].bytes += bytes;
    if (meter.current) meter.current.sent += bytes;
  }
  socket.conn.on('packetCreate', packet => record(packet, true));
  socket.conn.on('packet', packet => record(packet, false));
}

// Mission handlers, their emissions and ACKs run synchronously. Only attribute
// commands already checked against the sender's hand by the game server.
function action(room, card) {
  const meter = stats(room);
  const key = card.linkedGroup || card.code;
  if (!meter.missions.has(key)) {
    meter.missions.set(key, { title: (card.title || card.code).split('・')[0], moves: 0, sent: 0 });
  }
  meter.current = meter.missions.get(key);
  meter.current.moves++;
}
function endAction(room) {
  if (room) stats(room).current = null;
}

function report(room) {
  const m = stats(room);
  const now = Math.floor(Date.now() / 1000);
  const recent = m.seconds.reduce((sum, s) => sum + (now - s.second < 60 ? s.bytes : 0), 0);
  return {
    roomId: room.id, status: room.status,
    players: room.players.filter(p => p.online && p.role !== 'gm').length,
    sent: m.sent, recent, received: m.received, packets: m.packets,
    player: m.player, host: m.host, screen: m.screen,
    snapshots: m.snapshots, deltas: m.deltas, resumes: m.resumes, repairs: m.repairs,
    missions: [...m.missions.values()].sort((a, b) => b.sent - a.sent).slice(0, 5),
  };
}
module.exports = { observe, action, endAction, stats, report };
