// Shared public move rules only. Goals, validation of answers and stage transitions stay on the server.
(function () {
'use strict';
const COLS = 'ABCDEF';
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

function editSeal(state, floor, action, payload) {
  const {role} = payload;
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

function editMosaic(st, action, payload) {
  const {role,id,x,y,turn} = payload;
  const board = [...st.boards[role]];
  const piece = st.pieces.find(p => p.id === id);
  if (!piece) return { error:'未知的碎片。' };
  if (action === 'returnPiece') {
    if (!board.includes(id)) return { error:'只能歸還自己放置的碎片。' };
    st.boards[role] = board.join('').replaceAll(id,'.');
  } else if (action === 'placePiece') {
    // Independent placements can arrive together. Check ownership at commit time.
    if (Object.values(st.boards).some(b => b.includes(id))) return { error:'這塊碎片已被取用。' };
    if (![x,y,turn].every(Number.isInteger) || turn < 0 || turn > 3) return { error:'位置或方向無效。' };
    for (const [dx,dy] of piece.turns[turn]) {
      const col = x + dx, row = y + dy;
      if (col < 0 || col >= 5 || row < 0 || row >= 5 || board[row*5+col] !== '.')
        return { error:'碎片超出窗格或與其他碎片重疊。' };
      board[row*5+col] = id;
    }
    st.boards[role] = board.join('');
  } else return { error:'未知的拼圖操作。' };
  st.revision++;
  st.confirmed = [];
  return { solved:false };
}

const rules = { toCell, inspectBoard, editSeal, editMosaic };
if (typeof module !== 'undefined') module.exports = rules;
else window.BoardEdits = rules;
})();
