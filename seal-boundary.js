const TYPE = 'seal-boundary';
const FLOORS = [
  {
    title: '1F・初刻石板',
    size: 4,
    anchors: ['A1', 'D4'],
    areas: [8, 8],
    fixed: [],
    movable: ['B1-C1', 'B2-C2', 'B3-C3', 'B4-C4', 'A2-A3', 'B2-B3', 'C2-C3', 'D2-D3'],
    limit: 4,
    sockets: { A2: 'sun', B3: 'sun', D2: 'moon', D3: 'moon' },
    solution: { walls: ['A2-A3', 'B2-B3', 'C2-C3', 'D2-D3'], sun: ['A2', 'B3'], moon: ['D2', 'D3'] },
  },
  {
    title: '2F・交錯印槽',
    size: 5,
    anchors: ['A1', 'C3', 'E5'],
    areas: [8, 9, 8],
    fixed: ['B1-C1', 'D1-D2', 'B2-B3', 'C3-D3', 'A4-B4', 'B4-B5', 'C4-D4', 'D4-D5', 'B5-C5', 'D5-E5'],
    movable: ['B1-B2', 'C1-D1', 'D1-E1', 'A2-B2', 'B2-C2', 'C2-D2', 'D2-E2', 'D2-D3', 'A3-B3', 'B3-C3', 'B3-B4'],
    limit: 6,
    sockets: { A3: 'moon', B2: 'both', C5: 'both', D1: 'sun', D2: 'moon', E2: 'both', E4: 'moon' },
    solution: { walls: ['C1-D1', 'B2-C2', 'D2-E2', 'D2-D3', 'A3-B3'], sun: ['B2', 'C5', 'D1'], moon: ['A3', 'D2', 'E4'] },
  },
  {
    title: '3F・隔界共鳴',
    size: 6,
    anchors: ['A1', 'C4', 'F6'],
    areas: [12, 12, 12],
    fixed: ['B1-C1', 'D1-E1', 'B2-B3', 'D2-D3', 'B4-C4', 'D4-E4', 'B5-C5', 'C5-C6', 'D5-E5', 'E5-E6', 'C6-D6', 'E6-F6'],
    movable: ['B1-B2', 'D1-D2', 'A2-B2', 'B2-C2', 'C2-D2', 'D2-E2', 'A3-B3', 'B3-C3', 'B3-B4', 'C3-D3', 'D3-E3', 'D3-D4'],
    limit: 6,
    sockets: { B1: 'both', B3: 'moon', B5: 'moon', C2: 'sun', C3: 'sun', D2: 'both', E1: 'sun', F4: 'moon' },
    pair: [1, 2],
    solution: {
      walls: ['D1-D2', 'B2-C2', 'C2-D2', 'A3-B3', 'B3-B4', 'D3-E3'],
      sun: ['B1', 'C2', 'D2'],
      moon: ['B5', 'B3', 'F4'],
    },
  },
];

const { toCell, inspectBoard, editSeal } = require('./public/board-edits');
function validateBoard(floor, walls, stamps) {
  const { regions, visited } = inspectBoard(floor, walls, stamps);
  if (regions.some((r) => r.anchors.length !== 1)) return '每個封區須有一座界碑。';
  if (walls.some((edge) => {
    const [a, b] = edge.split('-').map((coord) => toCell(coord, floor.size));
    return visited[a] === visited[b];
  })) return '有刻線兩側仍相通，請整理封區邊界。';
  if (regions.some((r) => floor.areas[r.anchors[0]] !== r.area)) return '請核對各封區的格數。';
  if (regions.some((r) => r.sun !== 1 || r.moon !== 1)) return '每個封區須各有一枚日印和月印。';
  if (floor.pair) {
    const [a, b] = floor.pair.map((i) => {
      const region = visited[toCell(floor.anchors[i], floor.size)];
      const stamp = stamps.find(({ kind, coord }) => kind === 'sun' && coord && visited[toCell(coord, floor.size)] === region);
      return toCell(stamp.coord, floor.size);
    });
    const distance = Math.abs(a % floor.size - b % floor.size) + Math.abs(Math.floor(a / floor.size) - Math.floor(b / floor.size));
    if (distance !== 1) return '指定封區的兩枚日印須隔著分界共邊。';
  }
  return '';
}

function createState(floorIdx = 0, revision = 0) {
  const floor = FLOORS[floorIdx];
  return {
    type: TYPE,
    variantId: `seal-${floorIdx + 1}`,
    floorIdx,
    floorTitle: floor.title,
    totalFloors: FLOORS.length,
    revision,
    walls: [],
    stamps: ['sun', 'moon'].flatMap((kind) => floor.anchors.map((_, i) => ({ id: `${kind}-${i}`, kind, coord: null }))),
    confirmed: [],
    stageClear: null,
    lastFailure: '',
  };
}

function clientState(state) {
  const { solution, ...floor } = FLOORS[state.floorIdx];
  return { ...state, floor, ...inspectBoard(floor, state.walls, state.stamps) };
}

function answerSummary(state) {
  const { walls, sun, moon } = FLOORS[state.floorIdx].solution;
  return `刻線 ${walls.join('、')}｜日印 ${sun.join('、')}｜月印 ${moon.join('、')}`;
}

function handleAction(state, action, payload) {
  const { role, floorIdx, revision } = payload || {};
  if (role !== 'A' && role !== 'B') return { error: '無效的雙印角色。' };
  if (floorIdx !== state.floorIdx) return { error: '石板已換層，請確認目前盤面。' };
  const floor = FLOORS[state.floorIdx];
  if (action === 'readyNext') {
    if (!state.stageClear) return { error: '請先完成封印。' };
    state.stageClear[`ready${role}`] = true;
    if (!state.stageClear.readyA || !state.stageClear.readyB) return { solved: false, message: '已擊掌，等待隊友。' };
    Object.assign(state, createState(state.stageClear.nextFloorIdx, state.revision + 1));
    return { solved: false, floorCleared: true, message: `雙人擊掌，開啟「${state.floorTitle}」！` };
  }
  if (state.stageClear) return { error: '本層已封印，請與隊友擊掌。' };

  if (action === 'confirmSeal') {
    if (revision !== state.revision) return { error: '盤面已更新，請重新核對後確認。' };
    if (!state.confirmed.includes(role)) state.confirmed.push(role);
    if (state.confirmed.length < 2) return { solved: false, message: '已確認盤面，等待隊友。' };
    const issue = validateBoard(floor, state.walls, state.stamps);
    if (issue) {
      state.confirmed = [];
      state.revision += 1;
      state.lastFailure = issue;
      return { solved: false, wrongSubmit: true, message: issue };
    }
    const nextFloorIdx = state.floorIdx + 1;
    if (nextFloorIdx === FLOORS.length) return { solved: true, message: '日月雙印共鳴，三層石板全數封印！' };
    state.stageClear = {
      nextFloorIdx,
      nextFloorTitle: FLOORS[nextFloorIdx].title,
      praise: '日月雙印封界完成！',
      at: Date.now(),
      readyA: false,
      readyB: false,
    };
    return { solved: false, stageCleared: true, message: '本層封印完成，與隊友擊掌開啟下一層。' };
  }

  return editSeal(state, floor, action, payload);
}
module.exports = { TYPE, FLOORS, createState, clientState, answerSummary, handleAction };
