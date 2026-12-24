// Deal time stays the round identifier, even when the host changes the deadline.
const durations = [0, 30, 60, 90, 120];
const cooldown = 30000;

function active(room, now = Date.now()) {
  return room?.status === 'playing' && room.exchangeUntil > now;
}

function schedule(room, until, broadcast) {
  clearTimeout(room.exchangeTimer);
  room.exchangeUntil = until;
  room.exchangeTimer = null;
  if (until) {
    const finish = () => {
      if (room.exchangeUntil !== until || room.status !== 'playing') return;
      if (active(room)) return schedule(room, until, broadcast);
      schedule(room, 0);
      broadcast(room);
    };
    room.exchangeTimer = setTimeout(finish, Math.max(0, until - Date.now())).unref();
  }
}

function stage(room, now = Date.now()) {
  if (!active(room, now)) return null;
  return {
    remainingMs: room.exchangeUntil - now,
    durationMs: room.exchangeUntil - room.startedAt,
  };
}

// Notify each holder once, even if they carry several clues across different cards.
// A call never delivers the clue or discloses the holders to the caller.
function request(room, player, code, notify, now = Date.now()) {
  if (room?.status !== 'playing' || player?.role === 'gm' || !player?.hand.includes(code)) {
    return {error:'只能呼叫自己手牌的情報。'};
  }
  if (room.cardProgress[code]?.solved) return {error:'這張牌已通關。'};
  const wait = (room.clueCalls.get(code) || 0) - now;
  if (wait > 0) return {error:'已呼叫，請稍候。', wait};
  const recipients = [];
  for (const holder of room.players) {
    if (holder === player || holder.role === 'gm') continue;
    const clues = holder.hand.flatMap(key => room.runtimeClues[key] || [])
      .filter(cl => cl.targetCode === code);
    if (clues.length) recipients.push({ holder, clues });
  }
  if (!recipients.length) return {error:'這張牌沒有需要向隊友詢問的情報。'};
  if (!recipients.some(r => r.holder.online)) return {error:'隊友暫時離線，請稍後再試。'};
  room.clueCalls.set(code, now + cooldown);
  for (const { holder, clues } of recipients) {
    if (holder.online) notify(holder, {
      startedAt: room.startedAt, dealRevision: room.dealRevision || 0,
      ids: clues.map(c => c.id), wait: cooldown,
    });
  }
  return {ok:true, wait:cooldown};
}

module.exports = { active, schedule, stage, request, durations };
