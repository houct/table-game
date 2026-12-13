const TYPE = 'time-corridor';
const BEATS = 8;
const DELTA = { u:-6, d:6, l:-1, r:1, w:0 };
const FLOORS = [
  {
    title:'鐘樓初響', limit:1,
    rows:['######','#A##E#','#.##.#','#.#.K#','#S.a.#','######'],
    gates:{ a:'A' }, solution:['uuu','rwrruuu'],
  },
  {
    title:'雙重鎖芯', limit:2,
    rows:['##E###','##K###','#Ab###','#..###','#.Sa.B','######'],
    gates:{ a:'A', b:'AB' }, solution:['luu','wwrrr','uwwwuuu'],
  },
  {
    title:'午夜的交錯', limit:2,
    rows:['######','##KbE#','B#a###','.#.#.C','A#.#.#','..S..#'],
    gates:{ a:'AC', b:'BC' }, solution:['lluwwuu','rruur','uuwwuurr'],
  },
];

function createState(floorIdx=0, revision=0) {
  return { type:TYPE, floorIdx, revision, tracks:[], run:'', stageClear:null, completed:false };
}

// Earlier recordings never depend on a later one. Removing only the newest
// recording keeps every remaining path valid.
function position(start, track, beat) {
  let pos = start;
  for (const dir of track.slice(0,beat)) pos += DELTA[dir];
  return pos;
}

function observe(st) {
  const floor = FLOORS[st.floorIdx], map = floor.rows.join('');
  const start = map.indexOf('S'), beat = st.run.length;
  const ghostsAt = t => st.tracks.map(path => position(start,path,t));
  const gatesAt = t => {
    const pressed = ghostsAt(t).map(i=>map[i]);
    return Object.keys(floor.gates).filter(key => [...floor.gates[key]].every(p=>pressed.includes(p)));
  };
  const pos = position(start,st.run,beat);
  const hasKey = [...st.run].some((_,i)=>map[position(start,st.run,i+1)]==='K');
  return { map, pos, hasKey, ghosts:ghostsAt(beat), open:gatesAt(beat), nextOpen:gatesAt(beat+1) };
}

function clientState(st) {
  const { title,limit } = FLOORS[st.floorIdx];
  return { ...structuredClone(st), ...observe(st), floorTitle:title, limit, beats:BEATS };
}

function answerSummary(st) {
  const icons = {u:'↑',d:'↓',l:'←',r:'→',w:'等'};
  const routes = FLOORS[st.floorIdx].solution;
  return routes.map((path,i) => (i===routes.length-1?'本體':'殘影'+(i+1))+' '+[...path].map(c=>icons[c]).join('')).join(' ／ ');
}

function handleAction(st,action,payload) {
  const { floorIdx, revision, dir } = payload || {};
  if (st.completed || floorIdx !== st.floorIdx || revision !== st.revision)
    return {error:'時間軸已變動，請依目前盤面操作。'};
  const floor = FLOORS[floorIdx];
  if (st.stageClear) {
    if (action !== 'nextFloor') return {error:'本層已完成，請進入下一層。'};
    Object.assign(st,createState(floorIdx+1,revision+1));
    return {solved:false,floorCleared:true};
  }
  switch (action) {
    case 'step': {
      if (typeof dir !== 'string' || !Object.hasOwn(DELTA,dir) || st.run.length>=BEATS)
        return {error:'請選擇有效方向，或回溯時間。'};
      const {map,pos,nextOpen} = observe(st);
      const target = pos + DELTA[dir], tile = map[target];
      if (!tile || tile==='#' || Math.abs(pos%6-target%6)>1)
        return {error:'這裡是牆，時間沒有前進。'};
      if (floor.gates[tile] && !nextOpen.includes(tile))
        return {error:'下一拍門會關著。請核對殘影踩住踏板的時機。'};
      st.run += dir;
      if (tile==='E' && observe(st).hasKey) {
        st.revision++;
        if (floorIdx === FLOORS.length-1) {
          st.completed = true;
          return {solved:true,message:'午夜鐘聲響起，時間再度流動！'};
        }
        st.stageClear = {nextFloorTitle:FLOORS[floorIdx+1].title};
        return {solved:false,stageCleared:true,message:'帶著時光核心穿過了門！'};
      }
      break;
    }
    case 'record':
      if (!st.run.length || st.tracks.length>=floor.limit) return {error:'無法再錄製殘影。'};
      st.tracks.push(st.run);
      st.run = '';
      break;
    case 'retry': st.run=''; break;
    case 'undo': st.run=st.run.slice(0,-1); break;
    case 'editTrack':
      if (!st.tracks.length || st.run) return {error:'請先重走本輪，再取回最後一道殘影。'};
      st.run = st.tracks.pop();
      break;
    case 'reset': st.tracks=[]; st.run=''; break;
    default: return {error:'未知的時間操作。'};
  }
  st.revision++;
  return {solved:false};
}

module.exports = {TYPE,FLOORS,createState,clientState,handleAction,answerSummary};
