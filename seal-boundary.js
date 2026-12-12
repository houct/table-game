const TYPE = 'seal-boundary';
const COLS = 'ABCDEF';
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

const toCell = (coord, size) => (Number(coord[1]) - 1) * size + COLS.indexOf(coord[0]);

function inspectBoard(floor, walls, stamps) {
  const { size } = floor;
  const blocked = new Set([...floor.fixed, ...walls].map((edge) => edge.split('-').map((coord) => toCell(coord, size)).join(':')));
  const anchors = floor.anchors.map((coord) => toCell(coord, size));
  const visited = Array(size * size).fill(-1);
  const regions = [];
  for (let start = 0; start < visited.length; start++) {
    if (visited[start] !== -1) continue;
    const region = [];
    const queue = [start];
    visited[start] = regions.length;
    for (const cell of queue) {
      region.push(cell);
      for (const next of [
        cell % size > 0 ? cell - 1 : -1,
        cell % size < size - 1 ? cell + 1 : -1,
        cell - size,
        cell + size,
      ]) {
        if (visited[next] !== -1 || blocked.has(`${Math.min(cell, next)}:${Math.max(cell, next)}`)) continue;
        visited[next] = regions.length;
        queue.push(next);
      }
    }
    regions.push({ area: region.length, anchors: region.map((cell) => anchors.indexOf(cell)).filter((i) => i >= 0), sun: 0, moon: 0 });
  }
  for (const { kind, coord } of stamps) {
    if (coord) regions[visited[toCell(coord, size)]][kind] += 1;
  }
  return { regions, visited };
}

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

  if (action === 'etch' || action === 'clearWalls') {
    if (role !== 'A') return { error: '只有刻界師可以修改分界。' };
    const edges = action === 'clearWalls' ? state.walls : payload.edges;
    const draw = action === 'clearWalls' ? false : payload.draw;
    if (typeof draw !== 'boolean' || !Array.isArray(edges) || edges.length > floor.movable.length ||
      !edges.every((edge) => floor.movable.includes(edge))) return { error: '此處沒有可操作的刻槽。' };
    const next = new Set(state.walls);
    for (const edge of edges) {
      if (draw) next.add(edge);
      else next.delete(edge);
    }
    if (next.size > floor.limit) return { error: '刻線已達上限，請先磨去部分刻線。' };
    if (next.size === state.walls.length && state.walls.every((wall) => next.has(wall))) return { solved: false };
    state.walls = [...next];
  } else if (action === 'placeStamp' || action === 'clearStamps') {
    if (role !== 'B') return { error: '只有掌印師可以配置印章。' };
    if (action === 'clearStamps') {
      if (!state.stamps.some(({ coord }) => coord)) return { solved: false };
      state.stamps.forEach((stamp) => { stamp.coord = null; });
    } else {
      const { id, coord } = payload;
      const stamp = state.stamps.find((item) => item.id === id);
      if (!stamp) return { error: '找不到這枚印章。' };
      if (coord !== null) {
        if (typeof coord !== 'string') return { error: '無效的印章凹槽。' };
        const socket = Object.hasOwn(floor.sockets, coord) && floor.sockets[coord];
        if (socket !== 'both' && socket !== stamp.kind) return { error: '這枚印章與凹槽形狀不符。' };
        if (state.stamps.some((item) => item !== stamp && item.coord === coord)) return { error: '該凹槽已有印章。' };
      }
      if (stamp.coord === coord) return { solved: false };
      stamp.coord = coord;
    }
  } else {
    return { error: '未知的封界操作。' };
  }
  state.confirmed = [];
  state.revision += 1;
  state.lastFailure = '';
  return { solved: false };
}

module.exports = { TYPE, FLOORS, createState, clientState, answerSummary, handleAction };
