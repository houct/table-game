const HOUR = 60 * 60 * 1000;

// All cards of a preview share one idle clock. A busy game should not lose
// the cards the GM hasn't looked at recently.
class PreviewStore {
  constructor({ maxSessions = 64, maxCards = 64, ttl = 4 * HOUR } = {}) {
    this.sessions = new Map();
    this.maxSessions = maxSessions;
    this.maxCards = maxCards;
    this.ttl = ttl;
  }

  sweep(now = Date.now()) {
    for (const [id, session] of this.sessions) {
      if (now - session.touched < this.ttl) break;
      this.sessions.delete(id);
    }
  }

  open(id, create, now = Date.now()) {
    this.sweep(now);
    let session = this.sessions.get(id);
    if (!session && !create) return null;
    if (!session) session = { cards: new Map() };
    session.touched = now;
    this.sessions.delete(id);
    this.sessions.set(id, session);
    if (this.sessions.size > this.maxSessions) this.sessions.delete(this.sessions.keys().next().value);
    return session.cards;
  }

  release(id) {
    this.sessions.delete(id);
  }
}

// Only reclaim rooms after a full day without players, GM or scoreboard.
function sweepEmptyRooms(rooms, connectedRooms, now = Date.now()) {
  for (const [id, room] of rooms) {
    if (connectedRooms.get(id)?.size) {
      delete room.emptySince;
      continue;
    }
    room.emptySince ??= now;
    if (now - room.emptySince >= 24 * HOUR) rooms.delete(id);
  }
}

module.exports = { PreviewStore, sweepEmptyRooms };
