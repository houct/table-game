// MG68 月光馬戲團. A single body weight at each signed distance from the pivot.
const TYPE = 'moon-circus';
const ARMS = [-3, -2, -1, 1, 2, 3];
const CAST = [
  { id:'hare', name:'星兔', weight:1 },
  { id:'cat', name:'白貓', weight:2 },
  { id:'fox', name:'紅狐', weight:3 },
  { id:'monkey', name:'小猴', weight:4 },
  { id:'bear', name:'棕熊', weight:5 },
  { id:'elephant', name:'灰象', weight:6 },
];
const DURATION = 3000;
const SETTLE = 650;

function pair(seats, left, right) {
  const i = seats.indexOf(left);
  return i !== 2 && seats[i+1] === right;
}

const FLOORS = [
  {
    title:'月牙初登場', events:[],
    blocking: seats => seats.indexOf('elephant')<3 && Math.abs(ARMS[seats.indexOf('cat')])===3 &&
      pair(seats,'hare','monkey'),
    solution:['hare','monkey','elephant','bear','fox','cat'],
  },
  {
    title:'雙星接力', events:[{ at:1000, balls:{ hare:1, monkey:1 } }],
    blocking: seats => seats.indexOf('fox')<3 && pair(seats,'monkey','bear'),
    solution:['fox','monkey','bear','cat','hare','elephant'],
  },
  {
    title:'滿月壓軸',
    events:[{ at:1000, balls:{ fox:1, monkey:1 } }, { at:2000, balls:{ hare:1, elephant:2 } }],
    blocking: seats => seats.indexOf('elephant')>=3,
    solution:['monkey','hare','bear','elephant','cat','fox'],
  },
];

function createState(floorIdx=0, revision=0) {
  return { type:TYPE, floorIdx, revision, seats:ARMS.map(()=>null), startedAt:null,
    result:null, stageClear:null, completed:false };
}

function moment(seats, props={}) {
  return seats.reduce((sum,id,i) => {
    if (!id) return sum;
    return sum + ARMS[i]*(CAST.find(c=>c.id===id).weight+(props[id]||0));
  },0);
}

// The first loss of balance ends a run even if later props would compensate.
function judge(seats, floor) {
  if (!seats.every(Boolean) || moment(seats)!==0) return {error:'請讓六位演員都上台，先調整到水平。'};
  const props = {};
  for (const event of floor.events) {
    Object.assign(props,event.balls);
    const tilt = moment(seats,props);
    if (tilt) return {passed:false, at:event.at, message:'第 '+(event.at/1000+1)+' 秒接球後，'+(tilt>0?'右':'左')+'側下沉。調整站位再試！'};
  }
  if (!floor.blocking(seats)) return {passed:false, at:DURATION, message:'平衡滿三秒！請再核對隊友手上的站位要求。'};
  return {passed:true, at:DURATION, message:'三秒平衡，六位演員完美謝幕！'};
}

function clientState(st) {
  const floor=FLOORS[st.floorIdx];
  // The order of the cast and weights are public. The director's rules stay on clue cards.
  return { ...structuredClone(st), floorTitle:floor.title, arms:[...ARMS], cast:structuredClone(CAST),
    events:structuredClone(floor.events), duration:DURATION, settle:SETTLE,
    elapsed:st.startedAt===null ? null : Math.max(0, Date.now()-st.startedAt) };
}

function answerSummary(st) {
  return '從左到右：'+FLOORS[st.floorIdx].solution.map(id=>CAST.find(c=>c.id===id).name).join('、');
}

function handleAction(st, action, payload) {
  const {floorIdx,revision,actor,seat} = payload || {};
  if (floorIdx!==st.floorIdx || revision!==st.revision || st.completed)
    return {error:'舞台已更新，請依目前站位操作。'};
  if (st.stageClear) {
    if (action!=='nextFloor') return {error:'本幕已完成。'};
    Object.assign(st,createState(st.floorIdx+1,revision+1));
    return {solved:false,floorCleared:true};
  }
  if (st.startedAt!==null) {
    if (action!=='finishShow') return {error:'演出中，請等本輪結束。'};
    if (Date.now()-st.startedAt<SETTLE+DURATION) return {error:'演出尚未結束。'};
    st.result=judge(st.seats,FLOORS[floorIdx]);
    st.startedAt=null;
    st.revision++;
    const message=st.result.message;
    if (!st.result.passed) return {solved:false,message};
    if (floorIdx===FLOORS.length-1) {
      st.completed=true;
      return {solved:true,message:'月光馬戲團三幕演出圓滿成功！'};
    }
    st.stageClear={nextFloorTitle:FLOORS[floorIdx+1].title};
    return {solved:false,stageCleared:true,message};
  }
  switch(action) {
    case 'place': {
      if (!CAST.some(c=>c.id===actor) || !Number.isInteger(seat) || seat< -1 || seat>=ARMS.length)
        return {error:'演員或站位無效。'};
      const from=st.seats.indexOf(actor);
      if (from===seat) return {error:'演員已在這個位置。'};
      // -1 is backstage. A seated actor swaps with the target, a newcomer replaces it.
      if (from!==-1) st.seats[from]=seat===-1 ? null : st.seats[seat];
      if (seat!==-1) st.seats[seat]=actor;
      break;
    }
    case 'reset':
      st.seats.fill(null);
      break;
    case 'perform':
      if (!st.seats.every(Boolean) || moment(st.seats)!==0)
        return {error:'請先安排六位演員，讓舞台水平。'};
      st.startedAt=Date.now();
      break;
    default: return {error:'未知的舞台操作。'};
  }
  st.result=null;
  st.revision++;
  return {solved:false};
}

module.exports={TYPE,FLOORS,createState,clientState,answerSummary,handleAction,moment,judge};
