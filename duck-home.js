const mission = require('./duo-mission');

// v is a blue duck on X. M is a yellow duck stuck in mud until rescued.
// Keep duck indices stable across moves so both clients can animate the same queue.
function meadow(title, limit, rows, answer) {
  const ducks = [], initial = [], size = rows.length;
  const terrain = [...rows.join('')].map((tile, i) => {
    if (!'ybMv'.includes(tile)) return tile;
    ducks.push('yM'.includes(tile) ? 'Y' : 'B');
    initial.push(i);
    return tile === 'v' ? 'X' : '.';
  });
  const moves = new Map();
  for (let i = 0; i < size; i++) {
    for (const [arrow, delta, role] of [['←', -1, 'A'], ['→', 1, 'A'], ['↑', -size, 'B'], ['↓', size, 'B']]) {
      const lane = role === 'A' ? i + 1 : 'abcdefg'[i];
      moves.set(lane + arrow, {role, line:i, delta});
    }
  }
  return {title, limit, answer, size, terrain, ducks, initial, moves,
    trapped:initial.indexOf(rows.join('').indexOf('M')),
    plates:terrain.flatMap((tile,i) => tile === 'X' || tile === 'Z' ? [i] : [])};
}

const floors = [
  meadow('岸邊集合', 11, [
    'Y...#',
    '...y#',
    '#....',
    '#y...',
    '#..#y',
  ], 'e↑ 4← d↑ 3← 3← b↑ b↑ 1← b↑ 1← 1←'),
  meadow('交錯分流', 20, [
    '.Y##B.',
    'b.....',
    '#...##',
    '##..##',
    '...b.#',
    '.y##.y',
  ], 'b↑ 6← e↑ 5→ c↑ 5← c↑ 5← c↑ 2← c↑ 3← b↑ b↑ 2→ 2→ e↑ 2→ 2→ e↑'),
  meadow('受困的夥伴', 28, [
    '.######',
    'v######',
    'MG....#',
    'b#..#.#',
    'y#....#',
    '.###..#',
    'Z##B..Y',
  ], 'a↓ a↓ 救 3→ a↓ 3→ a↑ a↑ a↑ 3→ a↑ 3→ 3→ f↓ 3→ f↓ 3→ f↓ 3→ f↓ 7→ f↓ 7← f↓ 7← 7← f↓ 7→'),
];

function init(floor) {
  return {
    position:{cells:[...floor.initial], stuck:floor.trapped >= 0, latched:false},
    history:[], vote:null, event:null,
  };
}

function gateOpen(floor, pos) {
  return pos.latched || (floor.plates.length === 2 && floor.plates.every(i => pos.cells.includes(i)));
}

// The step budget, role and two-person votes belong to the protocol below.
// This pure transition is also used by the exhaustive board test.
function advance(floor, pos, command) {
  if (command === '救') return pos.stuck ? {position:{...pos, stuck:false}} : null;
  const move = floor.moves.get(command);
  if (!move) return null;
  const {size, terrain, ducks, trapped} = floor;
  const {role, line, delta} = move;
  const inLane = i => (role === 'A' ? Math.floor(i / size) : i % size) === line;
  const order = [];
  const cells = [...pos.cells];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] >= 0 && inLane(cells[i]) && !(pos.stuck && i === trapped)) order.push(i);
  }
  // Resolve leaders first, allowing followers into freshly vacated cells.
  order.sort((i,j) => (cells[j] - cells[i]) * delta);
  const open = gateOpen(floor, pos);
  let latched = pos.latched, moved = false, bumper = false;
  for (const i of order) {
    const next = cells[i] + delta;
    const tile = terrain[next];
    if (!tile || !inLane(next) || tile === '#' || (tile === 'G' && !open)) continue;
    if (pos.stuck && next === cells[trapped]) bumper = true;
    if (cells.includes(next)) continue;
    if (tile === 'Y' || tile === 'B') {
      if (tile !== ducks[i]) continue;
      cells[i] = -1;
    } else {
      cells[i] = next;
      if (tile === 'G') latched = true;
    }
    moved = true;
  }
  return moved ? {position:{cells, stuck:pos.stuck, latched}, bumper} : null;
}

function action(st, op, {role, revision, command}, floor) {
  if (revision !== st.revision) return {error:'隊伍已移動，請確認目前的位置。'};
  if (op === 'move') {
    if (floor.moves.get(command)?.role !== role) return {error:'鴨媽媽只能橫移，牧羊犬只能直移。'};
  } else if (op === 'rescue') {
    if (!st.position.stuck) return {error:'沒有受困的小鴨。'};
  } else if (op === 'undo') {
    if (!st.history.length) return {error:'這一層還沒走過。'};
  } else return {error:'沒有這個操作。'};

  if (op !== 'undo' && st.history.length >= floor.limit) return {error:'步數用完了，可退一步或重置本層。'};
  if (op !== 'move') {
    const pending = st.vote?.op === op;
    if (!pending || st.vote.role === role) {
      st.vote = pending ? null : {op, role};
      return {};
    }
  }
  const step = op === 'rescue' ? '救' : command;
  if (op === 'undo') {
    st.position = st.history.pop();
  } else {
    const result = advance(floor, st.position, step);
    if (!result) return {error:'沒有小鴨能往這邊走，未扣步數。'};
    st.history.push(st.position);
    st.position = result.position;
  }
  st.vote = null;
  st.event = {revision:revision+1, op, role, command:op === 'move' ? step : null};
  const cleared = st.position.cells.every(i => i < 0);
  return {cleared, message:cleared ? '小鴨全都回家了！' : undefined};
}

function project(st) {
  const {history, position, ...view} = st;
  const floor = floors[st.floorIdx];
  const {size, terrain, ducks, trapped, limit} = floor;
  return {...view, size, terrain, ducks, trapped, limit, steps:history.length,
    ...position, open:gateOpen(floor,position)};
}

module.exports = mission({
  type:'duck-home', floors, init, action, project,
  onResetVote(st) { st.vote = null; },
  summary:floor => '數字為排，字母為欄，箭頭指小鴨走的方向。' +
    (floor.plates.length ? '「救」需兩人確認。' : '') + '\n' + floor.answer,
});
module.exports.advance = advance;
