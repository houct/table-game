const TYPE = 'star-chart';
const COLUMNS = 'ABCDE';
const FLOORS = [
  {
    title: '1F・星點初合',
    horizontal: ['1100', '0111', '0011', '1011'],
    vertical: ['0011', '0011', '1101', '1101'],
    movableRows: [0, 2],
    movableColumns: [1, 3],
    rowClues: [[1], [2], [1], [1, 2]],
    columnClues: [[1], [2], [1, 1], [1, 1]],
    answer: { A: [3, 3], B: [3, 3] },
  },
  {
    title: '2F・斷續星河',
    horizontal: ['10111', '00111', '01100', '10101', '10101'],
    vertical: ['10110', '11101', '10101', '11110', '11110'],
    movableRows: [0, 2, 4],
    movableColumns: [0, 2, 4],
    rowClues: [[1, 1], [3], [1, 1], [1, 1], [1, 1]],
    columnClues: [[2], [1], [1, 1], [2], [4]],
    answer: { A: [4, 3, 0], B: [0, 2, 1] },
  },
  {
    title: '3F・星圖共鳴',
    horizontal: ['11100', '10101', '11110', '10010', '00011'],
    vertical: ['01100', '11000', '00111', '11011', '11101'],
    movableRows: [0, 1, 3],
    movableColumns: [1, 3, 4],
    rowClues: [[1], [1, 1], [1, 2], [1], [1]],
    columnClues: [[2], [1], [1], [1, 1], [2]],
    answer: { A: [4, 0, 3], B: [3, 1, 1] },
  },
];

function rotate(band, shift) {
  const split = band.length - shift;
  return band.slice(split) + band.slice(0, split);
}

function observe(state) {
  const floor = FLOORS[state.floorIdx];
  const horizontal = floor.horizontal.map((band, row) => rotate(band, state.rowShifts[row]));
  const vertical = floor.vertical.map((band, column) => rotate(band, state.columnShifts[column]));
  const stars = horizontal.map((band, row) => Array.from(band, (cell, column) => cell === '1' && vertical[column][row] === '1'));
  const matches = (line, clue) => {
    const groups = line.map((lit) => lit ? '1' : '0').join('').match(/1+/g) || [];
    return groups.length === clue.length && groups.every((group, i) => group.length === clue[i]);
  };
  return {
    horizontal, vertical, stars,
    rowMatches: stars.map((row, i) => matches(row, floor.rowClues[i])),
    columnMatches: floor.columnClues.map((clue, i) => matches(stars.map((row) => row[i]), clue)),
  };
}

function createState(floorIdx = 0, revision = 0) {
  const floor = FLOORS[floorIdx];
  const size = floor.horizontal.length;
  return {
    type: TYPE, floorIdx, floorTitle: floor.title, totalFloors: FLOORS.length,
    revision, rowShifts: Array(size).fill(0), columnShifts: Array(size).fill(0),
    confirmed: [], stageClear: null, completed: false,
  };
}

function clientState(state) {
  const { movableRows, movableColumns, rowClues, columnClues } = FLOORS[state.floorIdx];
  return { ...state, movableRows, movableColumns, rowClues, columnClues, ...observe(state) };
}

function answerSummary(state) {
  const { movableRows, movableColumns, horizontal, answer } = FLOORS[state.floorIdx];
  const size = horizontal.length;
  const format = (shift, negative, positive) => {
    if (!shift) return '原位';
    return shift > size / 2 ? `${negative}${size - shift}格` : `${positive}${shift}格`;
  };
  const rows = movableRows.map((i, p) => `第 ${i + 1} 列 ${format(answer.A[p], '左', '右')}`);
  const columns = movableColumns.map((i, p) => `${COLUMNS[i]} 欄 ${format(answer.B[p], '上', '下')}`);
  return `從初始位置起｜${[...rows, ...columns].join('、')}`;
}

function handleAction(state, action, payload) {
  const { role, floorIdx, revision, index, direction } = payload || {};
  if (role !== 'A' && role !== 'B') return { error: '無效的觀星角色。' };
  if (floorIdx !== state.floorIdx) return { error: '星圖已換層，請確認目前盤面。' };
  if (state.completed) return { error: '三層星圖已校準。' };

  if (state.stageClear) {
    if (action !== 'readyNext') return { error: '本層已校準，請與隊友擊掌。' };
    state.stageClear[`ready${role}`] = true;
    if (!state.stageClear.readyA || !state.stageClear.readyB) return { solved: false, message: '已擊掌，等待隊友。' };
    Object.assign(state, createState(state.floorIdx + 1, state.revision + 1));
    return { solved: false, floorCleared: true, message: `雙人擊掌，開啟「${state.floorTitle}」！` };
  }

  const floor = FLOORS[state.floorIdx];
  if (action === 'shiftBand') {
    const movable = role === 'A' ? floor.movableRows : floor.movableColumns;
    const shifts = role === 'A' ? state.rowShifts : state.columnShifts;
    if (!movable.includes(index)) return { error: '這條星帶已鎖定。' };
    if (direction !== -1 && direction !== 1) return { error: '每次只能平移一格。' };
    shifts[index] = (shifts[index] + direction + shifts.length) % shifts.length;
    state.revision += 1;
    state.confirmed = [];
    return { solved: false };
  }
  if (action !== 'confirmChart') return { error: '未知的星圖操作。' };
  if (revision !== state.revision) return { error: '星圖已更新，請重新檢查後確認。' };

  const { rowMatches, columnMatches } = observe(state);
  if (![...rowMatches, ...columnMatches].every(Boolean)) return { error: '請先讓所有橫列與直欄都符合線索。' };
  if (!state.confirmed.includes(role)) state.confirmed.push(role);
  if (state.confirmed.length < 2) return { solved: false, message: '已確認星圖，等待隊友。' };
  const nextFloorIdx = state.floorIdx + 1;
  if (nextFloorIdx === FLOORS.length) {
    state.completed = true;
    return { solved: true, message: '雙層星圖共鳴，三層星帶校準完成！' };
  }
  state.stageClear = {
    nextFloorIdx,
    nextFloorTitle: FLOORS[nextFloorIdx].title,
    praise: '橫列與直欄同時校準！',
    at: Date.now(),
    readyA: false,
    readyB: false,
  };
  return { solved: false, stageCleared: true, message: '本層校準完成，與隊友擊掌開啟下一層。' };
}

module.exports = { TYPE, FLOORS, createState, clientState, answerSummary, handleAction };
