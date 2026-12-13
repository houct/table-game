const TYPE = 'time-echo';
// 1–3 power the other era's a–c crossings. S start, E portal, * memory, # water.
const FLOORS = [
  {
    title: '渡口的第一棵樹',
    A: ["S1#*#",".##.#","a..2#","###b#","###E#"].join(''),
    B: ["S.a.1","####.","*2b..",".####","E####"].join(''),
    route: 'Ar Al Ad Br Br Br Br Ad Ar Ar Ar Au Au Ad Ad Bd Bd Bl Bl Bl Ad Ad Bl Bd Bd',
  },
  {
    title: '失落的水閘',
    A: ["31#E.",".*Sb#","#2.##","c...#",".a..."].join(''),
    B: [".a.3S",".#..#","*#.##","b.#2.",".c1E."].join(''),
    route: 'Al Au Ad Bl Bl Bl Bl Ad Au Al Bd Bd Bd Bd Au Ad Ar Ar Br Br Br Bu Ar Au Bd',
  },
  {
    title: '極光下的歸途',
    A: ["#E.c*","b.S##","3#a#1","..2*.","#...."].join(''),
    B: ["c##S2",".E#a#","*....","..*.b",".#1#3"].join(''),
    route: 'Al Br Al Ad Ad Ar Ar Ar Ar Au Ad Al Bl Bd Bd Al Bd Bl Bd Au Au Au Bu Br Br Bd Ar Ar Al Al Al Bu Bu Bl Bl Bl Bl Bu Br',
  },
];

function createState(floorIdx = 0, revision = 0) {
  const floor = FLOORS[floorIdx];
  const traveler = map => ({ pos:map.indexOf('S'), channel:0, memories:[], steps:0 });
  return {
    type:TYPE, floorIdx, floorTitle:floor.title, revision, par:floor.route.split(' ').length,
    maps:{ A:floor.A, B:floor.B }, A:traveler(floor.A), B:traveler(floor.B),
    requests:{ A:0, B:0 }, restart:[], stageClear:null, completed:false,
  };
}

function answerSummary(st) {
  const dirs = {u:'↑',d:'↓',l:'←',r:'→'};
  let last = '';
  return FLOORS[st.floorIdx].route.split(' ').map(([role,dir]) => {
    const prefix = role === last ? '' : role === 'A' ? ' 昨日' : ' 明日';
    last = role;
    return prefix + dirs[dir];
  }).join('').trim();
}

function arrived(st,role) {
  return st.maps[role][st[role].pos] === 'E' &&
    st[role].memories.length === st.maps[role].split('*').length-1;
}

function handleAction(st,action,data) {
  const { role, floorIdx, target, channel } = data || {};
  if (!['A','B'].includes(role) || floorIdx !== st.floorIdx || st.completed)
    return { error:'時代或關卡已變更，請重新確認。' };
  const other = role === 'A' ? 'B' : 'A';
  const me = st[role], peer = st[other], map = st.maps[role];
  if (st.stageClear) {
    if (action !== 'readyNext') return {error:'已會合，請擊掌進入下一層。'};
    st.stageClear['ready'+role] = true;
    if (!st.stageClear.readyA || !st.stageClear.readyB) return {solved:false,message:'等待另一個時代擊掌。'};
    Object.assign(st, createState(floorIdx+1,st.revision+1));
    return {solved:false,floorCleared:true,message:'時間之門再次開啟！'};
  }
  if (action === 'rewind') {
    if (st.restart.includes(role)) st.restart = [];
    else if (!st.restart.length) st.restart.push(role);
    else {
      Object.assign(st,createState(floorIdx,st.revision+1));
      return {solved:false,message:'時間回溯，兩人已回到本層起點。'};
    }
    return {solved:false};
  }
  if (action === 'requestBridge') {
    if (![1,2,3].includes(channel) || !map.includes('abc'[channel-1]) || peer.channel === channel)
      return {error:'請選尚未開通的橋。'};
    st.requests[role] = st.requests[role] === channel ? 0 : channel;
    return {solved:false};
  }
  if (action !== 'walk' || !Number.isInteger(target) || target < 0 || target >= 25 ||
      Math.abs(target%5-me.pos%5) + Math.abs(Math.floor(target/5)-Math.floor(me.pos/5)) !== 1)
    return {error:'請往上下左右走一格。'};
  const tile = map[target];
  if (tile === '#') return {error:'這裡是深水，無法通行。'};
  const bridge = 'abc'.indexOf(tile)+1;
  if (bridge && peer.channel !== bridge) return {error:'橋尚未接通。'};
  const next = Number(tile);
  if (next && next !== me.channel) {
    if ('abc'.includes(st.maps[other][peer.pos])) return {error:'隊友還在橋上，等對方離開再切換。'};
    me.channel = next;
    if (st.requests[other] === next) st.requests[other] = 0;
  }
  me.pos = target;
  me.steps++;
  st.revision++;
  st.restart = [];
  if (tile === '*' && !me.memories.includes(target)) me.memories.push(target);
  if (!arrived(st,'A') || !arrived(st,'B')) return {solved:false};
  if (floorIdx+1 === FLOORS.length) {
    st.completed = true;
    return {solved:true,message:'散落百年的記憶終於重合，兩人走出時間之門！'};
  }
  st.stageClear = {readyA:false,readyB:false,nextFloorTitle:FLOORS[floorIdx+1].title};
  return {solved:false,stageCleared:true,message:'兩個時代在門前會合了！'};
}

module.exports = { TYPE,FLOORS,createState,answerSummary,handleAction };
