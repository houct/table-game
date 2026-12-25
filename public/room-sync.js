// Client shared by the browser, teacher bots and integration tests.
// A snapshot is a new baseline. Delta packets are ordered, reliable and specific
// to one socket and channel. Never apply a partial update across a gap.
(function (root) {
  'use strict';
  const version = 1;
  const clone = data => JSON.parse(JSON.stringify(data));

  // Operations: [path, value], [path] (delete), [path, index, count, items].
  // Copy only the branches touched by a packet. The UI keeps the previous
  // frame for animations and can still compare it with the new frame.
  function apply(state, changes) {
    const next = { ...state };
    const owned = new WeakSet([next]);
    for (const op of changes) {
      const [path, value, count, items] = op;
      if (!path.length) throw Error('Empty sync path');
      let parent = next;
      for (let i = 0; i < path.length; i++) {
        const key = path[i];
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw Error('Invalid sync key');
        if (i === path.length - 1 && op.length === 4 && typeof items === 'string') {
          const old = parent[key];
          parent[key] = old.slice(0, value) + items + old.slice(value + count);
          break;
        }
        if (i === path.length - 1 && op.length !== 4) {
          if (op.length === 1) delete parent[key];
          else parent[key] = value;
          break;
        }
        if (!Object.hasOwn(parent, key) || !parent[key] || typeof parent[key] !== 'object') throw Error('Missing sync base');
        if (!owned.has(parent[key])) {
          parent[key] = Array.isArray(parent[key]) ? parent[key].slice() : { ...parent[key] };
          owned.add(parent[key]);
        }
        parent = parent[key];
      }
      if (op.length === 4 && Array.isArray(items)) parent.splice(value, count, ...items);
    }
    return next;
  }

  // Some renderers predict local actions or assign ACK state to a card.
  // Keep these writes out of the reference used to interpret the next delta.
  function display(state) {
    const view = { ...state };
    for (const key of ['myCards', 'sharedCards', 'live']) {
      if (Array.isArray(state[key])) view[key] = state[key].map(card => ({
        ...card, ...(card.minigameState ? { minigameState: clone(card.minigameState) } : {}),
      }));
    }
    return view;
  }

  function bind(socket, channel, render) {
    let base, revision, waiting = false;
    function recover() {
      if (waiting) return;
      waiting = true;
      socket.emit('sync:resync', { channel });
    }
    socket.on('disconnect', () => { base = revision = undefined; waiting = false; });
    socket.on(channel + ':state', (state, rev) => {
      base = state;
      revision = rev;
      waiting = false;
      render(display(state));
    });
    socket.on(channel + ':delta', ({ from, to, changes, author }) => {
      if (waiting) return;
      try {
        if (!base || from !== revision || to !== from + 1) throw Error('Sync gap');
        base = apply(base, changes);
      } catch {
        return recover();
      }
      revision = to;
      render(display(base), changes, author);
    });
    // Deltas precede their ACK on this connection. A gap never confirms a
    // predicted position. The requested snapshot will restore the view.
    return (code, rev) => {
      if (rev > revision) recover();
      if (waiting || rev !== revision) return null;
      const state = base?.myCards?.find(c => c.code === code)?.minigameState;
      return state && clone(state);
    };
  }

  const api = { version, bind, apply };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RoomSync = api;
})(globalThis);
