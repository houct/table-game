// Only diff projections that have already passed the room's visibility rules.
// Keep a detached wire image per connection, never the mutable game objects.
const { version } = require('./public/room-sync');
const connections = new WeakMap();
const copy = value => JSON.parse(JSON.stringify(value));

function open(socket) {
  const requested = socket.handshake.auth?.syncVersion;
  if (requested === version || requested === 1) connections.set(socket, {});
}
function modern(socket) { return connections.has(socket); }
function reset(socket, channel) {
  const streams = connections.get(socket);
  if (streams) {
    delete streams[channel];
    if (channel === 'room') delete streams.watch;
  }
}
// v1 tabs expect every shared board. v2 follows a single open board per
// socket, including when the host has multiple tabs in the same room.
function watched(socket, room) {
  if (socket.handshake.auth?.syncVersion !== version) return undefined;
  const streams = connections.get(socket);
  const watch = streams.watch;
  if (watch && watch.roomId === room.id && watch.start === room.startedAt &&
      watch.revision === room.dealRevision && room.sharedSlots.includes(watch.code)) return watch.code;
  delete streams.watch;
  return null;
}
function watch(socket, room, code) {
  connections.get(socket).watch = code
    ? { roomId: room.id, start: room.startedAt, revision: room.dealRevision, code } : null;
}

function revision(socket) { return connections.get(socket)?.room?.rev; }

// Traverse unchanged arrays by position. Chat is an append-only bounded log,
// so dropping its oldest entry must not resend the other 149 entries.
function diff(a, b, path, out) {
  if (a === b) return;
  if (path[0] === 'sharedNotes' && typeof a === 'string' && typeof b === 'string') {
    let front = 0, back = 0;
    const max = Math.min(a.length, b.length);
    while (front < max && a[front] === b[front]) front++;
    while (front + back < max && a.at(-1 - back) === b.at(-1 - back)) back++;
    out.push([path, front, a.length - front - back, b.slice(front, b.length - back)]);
    return;
  }
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' ||
      Array.isArray(a) !== Array.isArray(b)) {
    out.push([path, b]);
    return;
  }
  const start = out.length;
  if (Array.isArray(b)) {
    if (path.length === 1 && path[0] === 'chat' && a.length && b.length) {
      const offset = a.findIndex(msg => msg.id === b[0].id);
      if (offset >= 0 && a.length - offset <= b.length &&
          a.slice(offset).every((msg, i) => msg.id === b[i].id)) {
        if (offset) out.push([path, 0, offset, []]);
        const kept = a.length - offset;
        if (kept < b.length) out.push([path, kept, 0, b.slice(kept)]);
        return;
      }
    }
    if (path[0] === 'gmPlayerInks' && path.length === 1 && a.length === b.length + 1) {
      const removed = a.findIndex((entry, i) =>
        entry.playerId !== b[i]?.playerId || entry.inkKey !== b[i]?.inkKey);
      if (removed !== -1) {
        out.push([path, removed, 1, []]);
        a = a.slice(0, removed).concat(a.slice(removed + 1));
      }
    }
    if (path.at(-1) === 'strokes' && a.length === 250 && b.length === 250 &&
        b[0] === a[1] && b.slice(0, -1).every((stroke, i) => stroke === a[i+1])) {
      out.push([path, 0, 1, []], [path, 249, 0, [b[249]]]);
      return;
    }
    const shared = Math.min(a.length, b.length);
    for (let i = 0; i < shared; i++) diff(a[i], b[i], [...path, i], out);
    if (a.length !== b.length) out.push([path, shared, a.length - shared, b.slice(shared)]);
  } else {
    for (const k of Object.keys(a)) if (!Object.hasOwn(b, k)) out.push([[...path, k]]);
    for (const k of Object.keys(b)) diff(a[k], b[k], [...path, k], out);
  }
  // Large board changes such as a new floor can be cheaper as one subtree.
  if (out.length - start > 5 && path.length) {
    const replacement = [path, b];
    if (JSON.stringify(replacement).length < JSON.stringify(out.slice(start)).length) {
      out.splice(start, out.length - start, replacement);
    }
  }
}

function publish(socket, channel, state, full = false) {
  const streams = connections.get(socket);
  if (!streams) return socket.emit(channel + ':state', state);
  // Keep large completed strokes out of JSON cloning and traversal.
  // Each pen update replaces its record and the server never mutates a line.
  const next = state.gmPlayerInks
    ? { ...copy({ ...state, gmPlayerInks: null }), gmPlayerInks: state.gmPlayerInks.slice() }
    : copy(state);
  const previous = streams[channel]?.state;
  if (full || !previous || previous.roomId !== next.roomId ||
      previous.me?.id !== next.me?.id || previous.me?.role !== next.me?.role ||
      previous.startedAt !== next.startedAt || previous.dealRevision !== next.dealRevision ||
      previous.authorized !== next.authorized || previous.director !== next.director) {
    const rev = (streams[channel]?.rev || 0) + 1;
    streams[channel] = { state: next, rev };
    socket.emit(channel + ':state', next, rev);
    return;
  }
  update(socket, channel, next);
}

// A targeted update can reuse all fields known to be untouched by the
// action (including clue images, chat and drawings) without serializing them.
function update(socket, channel, fields, author) {
  const stream = connections.get(socket)[channel];
  const changes = [];
  for (const [key, value] of Object.entries(fields)) {
    diff(stream.state[key], value, [key], changes);
    stream.state[key] = value;
  }
  if (changes.length) {
    const from = stream.rev++;
    socket.emit(channel + ':delta', { from, to: stream.rev, changes, author });
  }
}

function move(socket, codes, room, project) {
  const state = connections.get(socket)?.room?.state;
  if (!state || state.roomId !== room.id || state.startedAt !== room.startedAt ||
      state.dealRevision !== (room.dealRevision || 0) || state.party.exchange || state.party.opensIn) return false;
  const fields = {};
  for (const key of ['myCards', 'sharedCards']) {
    const affected = c => codes.has(c.code) && (key === 'myCards' || c.minigameState != null);
    if (!state[key].some(affected)) continue;
    fields[key] = state[key].map(c => affected(c)
      ? { ...c, minigameState: copy(project(room.minigameStates[c.code], c.twinRole)) } : c);
  }
  if (state.me.isGM) {
    fields.gmCards = state.gmCards.map(c => codes.has(c.code)
      ? { ...c, lastActivity: room.cardProgress[c.code].lastActivity } : c);
  }
  update(socket, 'room', fields);
  return true;
}

function roomField(socket, room, key, value, author) {
  const base = connections.get(socket)?.room?.state;
  if (base?.roomId !== room.id || (key === 'gmPlayerInks' && !base.me.isGM)) return false;
  // Log entries and completed drawings are immutable. Detach the list itself
  // from the room, sharing its unchanged entries with other recipients.
  update(socket, 'room', { [key]: Array.isArray(value) ? value.slice() : value }, author);
  return true;
}

module.exports = { watch, watched, roomField, open, modern, reset, publish, move, revision, diff };
