// MG67 摺疊秘境. Road glyphs describe the paper on a light table:
// both faces use the same coordinates before any folds.
const TYPE = 'folded-realm';
const GLYPHS = '·╵╶└╷│┌├╴┘─┴┐┤┬┼'; // N, E, S, W = 1, 2, 4, 8
const EDGES = { L:'左', R:'右', T:'上', B:'下' };
const FLOORS = [
  {
    title:'霧橋初現', limit:1,
    front:['·╷····','·└──┐·','····╵·','··┌─┐·','╶─┘·│·','····└╴'],
    back: ['·┌─┐··','·│·╵·┌','─┘···│','·╶┐··└','··└─┐·','····╵·'],
    marks:{ '40':'flag', '01':'gate', '22':'seal' },
    reverse:{ '25':'bridge','02':'moon' },
    trail:['bridge'], solution:['R1'],
  },
  {
    title:'日映雙溪', limit:2,
    front:['······','·┌───╴','·│····','·└┐·┌╴','··└─┘·','······'],
    back: ['···╷··','─┐·└─╴','·│····','·│·┌─┐','─┘·╵·│','··┌─┐╵'],
    marks:{ '15':'flag','24':'seal','35':'gate' },
    reverse:{ '11':'sun','53':'bridge','40':'moon' },
    trail:['sun','bridge'], solution:['L2','B1'],
  },
  {
    title:'月落四隅', limit:4,
    front:['··┌─┐·','┌┐│·│·','│└╴·└╴','│┌╴···','╵└┐·┌╴','··└─┘·'],
    back: ['·└──┘·','┐····┌','┘····│','┐····│','┘····└','·┌──┐·'],
    marks:{ '22':'flag','32':'gate','33':'seal' },
    reverse:{ '10':'moon','15':'bridge','54':'sun','01':'sun','04':'moon','45':'bridge','51':'moon' },
    trail:['moon','bridge','sun'], solution:['T1','R1','B1','L1'],
  },
];

function createState(floorIdx=0, revision=0) {
  return { type:TYPE, floorIdx, revision, folds:[], result:null, stageClear:null, completed:false };
}

function paper(floor) {
  return floor.front.map((row,y) => [...row].map((glyph,x) => {
    const key = String(y)+x;
    return {
      top:{ road:GLYPHS.indexOf(glyph), mark:floor.marks[key] || '', back:false },
      bottom:{ road:GLYPHS.indexOf(floor.back[y][x]), mark:floor.reverse[key] || '', back:true },
      layers:1,
    };
  }));
}

// Fold the entire edge stack onto the stationary paper. Only the underside
// of the moving stack and the underside of the target remain exposed.
function fold(grid, edge, depth) {
  const across = edge==='L' || edge==='R';
  const near = edge==='L' || edge==='T';
  const height = grid.length, width = grid[0].length;
  const span = across ? width : height;
  if (!Object.hasOwn(EDGES,edge) || !Number.isInteger(depth) || depth<1 ||
      depth*2>span || span-depth<3) return null;
  const crease = near ? depth : span-depth;
  return Array.from({length:height-(across?0:depth)}, (_,row) =>
    Array.from({length:width-(across?depth:0)}, (_,col) => {
      const x = col + (near && across ? depth : 0);
      const y = row + (near && !across ? depth : 0);
      const target = grid[y][x];
      const src = 2*crease-1-(across?x:y);
      if (src<0 || src>=span) return target;
      const source = across ? grid[y][src] : grid[src][x];
      const mask = source.bottom.road;
      const road = across
        ? (mask&5) | ((mask&2)<<2) | ((mask&8)>>2)
        : (mask&10) | ((mask&1)<<2) | ((mask&4)>>2);
      return {top:{...source.bottom,road}, bottom:target.bottom, layers:target.layers+source.layers};
    }));
}

function mapFor(st) {
  return st.folds.reduce((grid,[edge,d])=>fold(grid,edge,Number(d)),paper(FLOORS[st.floorIdx]));
}

function inspect(grid, floor) {
  const tiles = grid.flat().map(cell=>cell.top);
  const width = grid[0].length;
  const start = tiles.findIndex(t=>t.mark==='flag');
  const end = tiles.findIndex(t=>t.mark==='gate');
  if (start<0 || end<0) return {path:[], message:'旗子或鳥居被蓋住了，請攤回上一摺。'};
  // Each printed path has at most two exits. Follow matching edges only.
  const path = [start], trail = [];
  while (path.at(-1)!==end) {
    const p = path.at(-1);
    const next = [-width,1,width,-1].findIndex((delta,i)=>{
      const q = p+delta;
      return tiles[q] && !path.includes(q) && Math.abs(p%width-q%width)<=1 &&
        (tiles[p].road & (1<<i)) && (tiles[q].road & (1<<((i+2)%4)));
    });
    if (next<0) return { path, message:'墨路在亮點處中斷，試試另一條摺線。' };
    const q = p+[-width,1,width,-1][next];
    path.push(q);
    if (q!==end && tiles[q].mark) trail.push(tiles[q].mark);
  }
  if (!tiles.some(t=>t.mark==='seal') || trail.join()!==floor.trail.join())
    return {path, message:'路已接通，請和隊友核對地標順序與紅印。'};
  return {path, passed:true, message:'山徑接通，旅人穿過了鳥居！'};
}

function clientState(st) {
  const floor = FLOORS[st.floorIdx];
  return {...structuredClone(st), floorTitle:floor.title, limit:floor.limit, grid:mapFor(st)};
}

function answerSummary(st) {
  return FLOORS[st.floorIdx].solution.map(([edge,d])=>EDGES[edge]+'邊向內摺 '+d+' 格').join(' → ')+' → 探路';
}

function handleAction(st,action,payload) {
  const {floorIdx,revision,edge,depth} = payload || {};
  if (floorIdx!==st.floorIdx || revision!==st.revision || st.completed)
    return {error:'地圖已更新，請按目前的摺痕操作。'};
  if (st.stageClear) {
    if (action!=='nextFloor') return {error:'本卷已完成，請展開下一卷。'};
    Object.assign(st,createState(floorIdx+1,revision+1));
    return {solved:false, floorCleared:true};
  }
  const floor = FLOORS[floorIdx];
  switch (action) {
    case 'fold':
      if (st.folds.length>=floor.limit) return {error:'已達摺數上限，請先攤回一摺。'};
      if (typeof edge!=='string' || !fold(mapFor(st),edge,depth)) return {error:'這一側不能這樣摺。'};
      st.folds.push(edge+depth);
      break;
    case 'undo':
      if (!st.folds.length) return {error:'地圖已完全攤開。'};
      st.folds.pop();
      break;
    case 'reset':
      st.folds=[];
      break;
    case 'explore': {
      st.result=inspect(mapFor(st),floor);
      st.revision++;
      if (!st.result.passed) return {solved:false,message:st.result.message};
      if (floorIdx===FLOORS.length-1) {
        st.completed=true;
        return {solved:true,message:'三卷古圖合一，霧中的秘境終於現身！'};
      }
      st.stageClear={nextFloorTitle:FLOORS[floorIdx+1].title};
      return {solved:false,stageCleared:true,message:st.result.message};
    }
    default: return {error:'無效的地圖操作。'};
  }
  st.revision++;
  st.result=null;
  return {solved:false};
}

module.exports = {TYPE,FLOORS,createState,clientState,answerSummary,handleAction};
