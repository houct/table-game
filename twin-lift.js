// The two cars share a cable: A's stop determines B's. Only departures
// consume travel. A checkpoint is the load just before the last departure.
const mission = require('./duo-mission');

const floors = [
  {
    title:'分段配重', limit:6, base:[2,0],
    freight:{
      test:['檢測箱',0,'A2','A4'],
      supply:['運輸箱',2,'B4','B1'],
    },
    answer:'B 起步 3 kg。A 在 L2 裝 1 kg，B 在 L4 裝 2 kg。中央加掛 A 2、B 1 kg。檢測箱在 A-L4 卸下後，再走一站。',
  },
  {
    title:'逆向貨運', limit:8, base:[1,2],
    freight:{
      gold:['黃箱',1,'A2','A5'], green:['綠箱',2,'B4','B1'],
      red:['紅箱',3,'A3','A2'], blue:['藍箱',1,'B3','B4'],
    },
    answer:'第一次經過黃、綠箱先不停。中央各取紅、藍箱，折返交貨後再裝黃、綠箱。A 走 1→2→3→2→3→4→5。',
  },
  {
    title:'中央交換站', limit:12, base:[0,0], capacity:{A:4,B:5},
    freight:{
      gold:['黃金核心',3,'A','B2'], blue:['藍色晶礦',3,'B','A2'],
      red:['紅色燃料',2,'B','A2'], green:['綠色零件',1,'A2','A4'],
      purple:['紫色電池',3,'A4','B1'], orange:['橙色晶片',1,'B2','A5'],
    },
    answer:[
      'A 走 1→2→3→2→3→4→3→2→3→4→5。四次離開中央站時，平台依序為黃、紅、紫、空。',
      '① A 暫存黃，B 交藍給 A。交藍後 A 裝綠。',
      '② B 取黃再暫存紅。黃綠同交，A 裝紫、B 裝橙。',
      '③ B 取紅，A 暫存紫，B 交紅給 A。A 折返交紅。',
      '④ B 交橙給 A，再取紫，直達兩端。',
    ].join('\n'),
  },
];

const sides = ['A','B'];
const peer = role => role === 'A' ? 'B' : 'A';
const station = (p,role) => role + (role === 'A' ? p.stop : 6-p.stop);

function init(floor) {
  const boxes = {};
  for (const [id,[name,kg,from,to]] of Object.entries(floor.freight)) {
    const paired = !!floor.capacity && ['gold','green'].includes(id);
    const fixed = !!floor.capacity && id === 'green';
    const requires = fixed ? 'blue' : ['purple','orange'].includes(id) ? 'pair' : null;
    const loc = requires ? 'locked' : from.length === 1 ? from : 'dock';
    boxes[id] = {name, kg, from, to, loc, paired, fixed, requires};
  }
  return {
    position:{stop:1, base:{A:floor.base[0],B:floor.base[1]}, trim:{A:0,B:0}, boxes},
    steps:0, limit:floor.limit, capacity:floor.capacity || null,
    confirmed:{A:false,B:false}, prior:null, undoBy:null, event:null,
  };
}

function onboard(p,role) {
  return Object.values(p.boxes).filter(box => box.loc === role);
}
function weight(p,role) {
  return p.base[role] + p.trim[role] + onboard(p,role).reduce((n,box)=>n+box.kg,0);
}
function fits(st,role,box) {
  if (!st.capacity || role === 'P') return true;
  const p = st.position;
  return onboard(p,role).length < 2 && weight(p,role)+box.kg <= st.capacity[role];
}

// These are physical controls at this stop. No future moves or solution
// conditions are consulted to decide which buttons are available.
function options(st,role) {
  const p = st.position, here = station(p,role);
  const list = [];
  function dial(kind,label,values,current) {
    for (const kg of values) list.push({id:kind+kg,kind,label,kg,selected:current===kg,to:role});
  }
  if (st.floorIdx === 0) {
    if (here === 'B5') dial('base','起步配重',[3,4],p.base.B);
    if (here === 'A2') dial('test','檢測箱',[1,2],p.boxes.test.kg);
    if (p.stop === 3) dial('trim','加掛配重',[1,2],p.trim[role]);
  }
  const center = st.capacity && p.stop === 3;
  const full = Object.values(p.boxes).some(box=>box.loc==='P');
  for (const [key,box] of Object.entries(p.boxes)) {
    function move(to,label) {
      const blocked = to === 'P' ? full : !fits(st,to,box);
      list.push({id:key+'-'+box.loc+'-'+to,kind:'box',key,to,label,
        blocked:blocked ? (to==='P'?'平台已滿':to+' 梯容量不足') : ''});
    }
    if (key==='test') continue;
    if (box.from===here) {
      if (box.loc==='dock') move(role,'裝車');
      if (box.loc===role && !box.fixed) move('dock','放回');
    }
    if (!center || box.fixed) continue;
    if (box.loc==='P') move(role,'取回');
    if (box.loc===role) {
      move('P','暫存');
      move(peer(role),'交給 '+peer(role));
    }
  }
  return list;
}

function departure(st) {
  const p = st.position;
  const A = weight(p,'A'), B = weight(p,'B'), diff = B-A;
  let reason = '';
  if (st.steps >= st.limit) reason = '步數用盡，請重置本層';
  else if (st.floorIdx===0) {
    if (!p.base.B) reason = 'B 梯先選起步配重';
    else if (p.stop===2 && !p.boxes.test.kg) reason = 'A 梯請選檢測箱';
    else if (p.stop===2 && p.boxes.supply.loc==='dock') reason = 'B 梯請裝運輸箱';
    else if (p.stop===3 && (!p.trim.A || !p.trim.B)) reason = '雙梯各選一個配重';
  }
  if (!reason) {
    if (!diff) reason = '兩梯等重，無法移動';
    else if (Math.abs(diff)>2) reason = '相差超過 2 kg，安全鎖定';
    else if ((p.stop===1 && diff<0) || (p.stop===5 && diff>0)) reason = '已到軌道盡頭，貨物尚未送齊';
  }
  return {A,B,diff,reason};
}

function arrive(p) {
  const b = p.boxes, delivered = [];
  const atGoal = box => sides.includes(box.loc) && box.to === station(p,box.loc);
  const paired = b.gold?.paired && atGoal(b.gold) && atGoal(b.green);
  for (const [id,box] of Object.entries(b)) {
    if (atGoal(box) && (!box.paired || paired)) {
      box.loc = 'done';
      delivered.push(id);
    }
  }
  for (const box of Object.values(b)) {
    if (box.loc==='locked' && (box.requires==='pair' ? paired : b[box.requires].loc==='done')) box.loc='dock';
  }
  return delivered;
}

function cancelVotes(st) {
  st.undoBy = null;
  st.confirmed = {A:false,B:false};
}

function action(st,op,{role,revision,id,ready}) {
  const p = st.position, other = peer(role);
  // Accept two confirmations from the same snapshot, and independent edits
  // from opposite cars. A load change always invalidates pending confirmations.
  const simultaneous = revision === st.revision-1 && st.event?.revision===st.revision &&
    st.event.role===other && st.event.op===op &&
    (op==='confirm' || (op==='set' && !(st.capacity && p.stop===3)));
  if (revision!==st.revision && !simultaneous) return {error:'盤面已更新，請再確認。'};
  const event = {op,role,revision:st.revision+1};
  if (op==='set') {
    const item = options(st,role).find(item=>item.id===id);
    if (!item || item.selected || item.blocked) return {error:item?.blocked || '此處無法操作這件貨物。'};
    if (item.kind==='box') p.boxes[item.key].loc = item.to;
    else if (item.kind==='test') Object.assign(p.boxes.test,{kg:item.kg,loc:'A'});
    else p[item.kind][role] = item.kg;
    event.key = item.key || item.kind;
  } else if (op==='undo') {
    if (!st.prior) return {error:'目前沒有可以退回的升降。'};
    if (st.undoBy!==other) {
      st.undoBy = st.undoBy ? null : role;
      st.event = event;
      st.confirmed = {A:false,B:false};
      return {};
    }
    st.position = st.prior;
    st.prior = null; // Undo never refunds travel or exposes an older checkpoint.
    event.op = 'back';
  } else if (op==='confirm') {
    if (typeof ready!=='boolean' || ready===st.confirmed[role]) return {error:'請重新確認目前狀態。'};
    const {reason,diff} = departure(st);
    if (ready && reason) return {error:reason};
    st.undoBy = null;
    st.confirmed[role] = ready;
    st.event = event;
    if (!ready || !st.confirmed[other]) return {};
    st.prior = structuredClone(p);
    st.steps++;
    p.stop += Math.sign(diff);
    event.op = 'drive';
    event.delivered = arrive(p);
  } else return {error:'未知操作。'};
  st.event = event;
  cancelVotes(st);
  return {cleared:st.position.stop===5 && Object.values(st.position.boxes).every(box=>box.loc==='done')};
}

function project(st) {
  const {prior,...view} = st;
  return {...view,canUndo:!!prior, gauge:departure(st),
    controls:{A:options(st,'A'),B:options(st,'B')}};
}

module.exports = mission({type:'twin-lift',floors,init,action,project,onResetVote:cancelVotes,summary:floor=>floor.answer});
