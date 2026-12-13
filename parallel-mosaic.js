const TYPE = 'parallel-mosaic';

// Lettered templates are one solution. Clients only receive the window outline.
const patterns = ["111","11/1","1111","11/11","111/01","1/1/11","011/11","11/01/01","101/111","1/1/111","010/111/010","11/011/001"];
const turns = patterns.map(pattern => {
  const result = [];
  let cells = pattern.split('/').flatMap((row, y) =>
    [...row].flatMap((c, x) => c === '1' ? [[x, y]] : []));
  for (let i = 0; i < 4; i++) {
    result.push(cells.sort(([x,y],[u,v]) => y-v || x-u));
    const bottom = Math.max(...cells.map(([,y]) => y));
    cells = cells.map(([x,y]) => [bottom-y, x]);
  }
  return result;
});

const FLOORS = [
  { title: '雲海初光', A: ["#AAA#","DDHHH","DDHF#","#FFF#","#####"], B: ["##BG#","#BBGG","CCCCG","#EEE#","##E##"] },
  { title: '潮汐拱廊', A: ["FCCCC","F##DD","FFJDD","##JBB","JJJ#B"], B: ["AAA##","IIGG#","IGG#E","IIHEE","HHH#E"] },
  { title: '極夜玫瑰窗', A: ["CCCCF","BBFFF","EB#K#","EEKKK","E##K#"], B: ["LL#DD","#LLDD","AGLH#","AGGH#","A#GHH"] },
];

function createState(floorIdx = 0, revision = 0) {
  const floor = FLOORS[floorIdx];
  const ids = [...new Set([...floor.A,...floor.B].join('').replaceAll('#',''))].sort();
  return { type: TYPE, floorIdx, floorTitle: floor.title, revision,
    boards: Object.fromEntries(['A','B'].map(r => [r, floor[r].join('').replace(/[A-Z]/g,'.')])),
    pieces: ids.map(id => ({id, turns: turns[id.charCodeAt(0)-65]})),
    confirmed: [], stageClear: null, completed: false };
}

function answerSummary(state) {
  const floor = FLOORS[state.floorIdx];
  return '一組拼法（# 為窗框） 天空城 ' + floor.A.join(' / ') + '　海底城 ' + floor.B.join(' / ');
}

function handleAction(st, action, payload) {
  const { role, floorIdx, id, x, y, turn, revision } = payload || {};
  if (!['A','B'].includes(role) || floorIdx !== st.floorIdx || st.completed)
    return { error: '請確認目前層數與角色。' };
  if (st.stageClear) {
    if (action !== 'readyNext') return { error: '本層已完成。' };
    st.stageClear['ready'+role] = true;
    if (!st.stageClear.readyA || !st.stageClear.readyB) return { solved:false, message:'等待另一座城擊掌。' };
    Object.assign(st, createState(floorIdx + 1, st.revision + 1));
    return { solved:false, floorCleared:true, message:'下一扇彩窗已開啟！' };
  }
  const board = [...st.boards[role]];
  if (action === 'confirmMosaic') {
    if (revision !== st.revision || Object.values(st.boards).some(b => b.includes('.')))
      return { error:'請先確認兩扇彩窗都已拼滿。' };
    if (!st.confirmed.includes(role)) st.confirmed.push(role);
    if (st.confirmed.length < 2) return { solved:false, message:'等待隊友確認。' };
    if (floorIdx === FLOORS.length - 1) {
      st.completed = true;
      return { solved:true, message:'三層彩窗重現光芒，兩座城再次相連！' };
    }
    st.stageClear = { readyA:false, readyB:false, nextFloorTitle:FLOORS[floorIdx+1].title };
    return { solved:false, stageCleared:true, message:'彩窗修復成功！' };
  }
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

module.exports = { TYPE, FLOORS, createState, answerSummary, handleAction };
