// Public stage data only. Never serialize the underlying mission or progress records.
function partyRound(room, missions) {
  const groups = new Map();
  for (const m of missions) {
    const key = m.linkedGroup || m.missionCode;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  const progress = m => room.cardProgress[m.missionCode] || {};
  const completed = [], pending = [];
  for (const group of groups.values()) {
    (group.every(m => progress(m).solved) ? completed : pending).push(group);
  }
  const total = groups.size;
  const solved = completed.length;
  const clear = room.status === 'finished' && total > 0 && solved === total;
  const result = {
    total, solved, clear,
    opensIn: room.status === 'playing' ? Math.max(0, room.startedAt - Date.now()) : 0,
    quarter: total ? Math.min(3, Math.floor(4 * solved / total)) : 0,
  };
  const title = group => group[0].title.split('・')[0];
  if (room.status === 'playing' && pending.length <= 3 && solved > 0) {
    result.last = pending.map(group => ({
      title: title(group),
      codes: group.filter(m => !progress(m).solved).map(m => m.missionCode),
    }));
  }
  if (!clear) return result;

  const players = room.players.filter(p => p.role !== 'gm');
  const names = new Map(players.map(p => [p.id, p.name]));
  const roles = new Map(room.deck.cards.map(c => [c.code, room.cardRoles?.[c.code]?.name || c.character || '']));
  // Include helpers with no mission. A player holding several cards appears with each role.
  result.cast = players.flatMap(p => (p.hand.length ? p.hand : [null]).map(code => ({
    name: p.name, role: code ? roles.get(code) || code : '應援團',
  })));
  result.players = players.length;
  const awards = result.awards = [];
  // Attribution is frozen at solve time, even when the GM transfers the card later.
  const earned = completed.filter(group => group.every(m => !progress(m).forceSolved &&
    names.has(progress(m).creditedId))).map(group => ({
      title: title(group),
      at: Math.max(...group.map(m => progress(m).solvedAt)),
      ids: [...new Set(group.map(m => progress(m).creditedId))],
    })).sort((a,b) => a.at - b.at);
  if (!earned.length) return result;
  function award(label, entry) {
    awards.push({ label, names: entry.ids.map(id => names.get(id)), detail: entry.title });
  }
  const first = earned[0], last = earned.at(-1);
  award('破冰先鋒', first);
  const duo = earned.find(g => g.ids.length === 2 && g !== first && g !== last);
  if (duo) award('神同步拍檔', duo);
  const counts = new Map();
  for (const g of earned) for (const id of g.ids) counts.set(id, (counts.get(id) || 0) + 1);
  const high = Math.max(...counts.values());
  const top = [...counts.keys()].filter(id => counts.get(id) === high);
  if (!duo && high > 1 && top.length <= 2) {
    award('解謎連發', { ids: top, title: '完成 ' + high + ' 關' });
  }
  if (last !== first && last.at === room.finishedAt) award('壓軸英雄', last);
  if (awards.length < 3 && earned.length === total && !room.hintsUsed) {
    awards.push({ label: '默契天團', names: ['全體玩家'], detail: '全程未使用主持人提示' });
  }
  return result;
}

module.exports = { partyRound };
