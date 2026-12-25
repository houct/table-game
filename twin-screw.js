const mission = require('./duo-mission');

function design(floor){
  // 一律使用正面實體座標。矩形包含邊界。
  const rails = (id,rect,pins,under=[])=>({id,rect,pins,under});
  const lever = (id,x,y,L,under=[],target=0)=>({id,x,y,L,under,target});
  const hole = (id,x,y,gate='')=>({id,x,y,gate});
  if(floor===1) return {floor,title:'有限孔位',W:12,H:9,cap:9,plates:[
    rails('A1',[2,2,6,4],[[3,3]]),rails('A2',[5,3,11,8],[[5,3],[10,7]],['A1']),
    rails('B1',[2,5,6,8],[[3,6],[6,7]]),rails('B2',[8,2,10,4],[[9,3]])
  ],slots:[hole('a',1,1),hole('S',12,9),hole('b',4,6),hole('c',3,7),hole('p',4,3),hole('q',8,6)]};
  if(floor===2) return {floor,title:'重力擺臂',W:22,H:11,cap:12,plates:[
    lever('A1',4,3,5),rails('A2',[9,2,20,4],[[10,3],[13,3]]),
    rails('B1',[14,2,22,6],[[14,5],[22,3]]),lever('B2',15,3,5,['B1'])
  ],slots:[hole('a',2,2),hole('p',2,10),hole('q',10,9,'A1↓'),hole('b',17,5),hole('S',21,5),hole('c',14,10,'B2↓'),hole('d',15,4),hole('r',19,3)]};
  return {floor,title:'連環換軸',W:28,H:16,cap:19,plates:[
    lever('A1',5,4,7,[],5),rails('A2',[4,5,19,15],[[5,5],[13,8]],['A1']),
    rails('A3',[4,11,14,15],[[5,12]],['A2','A1']),
    lever('B1',18,4,7,['B2'],3),rails('B2',[16,3,27,7],[[16,4],[26,6]]),
    rails('B3',[6,9,15,14],[[14,10]])
  ],slots:[hole('a',2,2),hole('p',27,15),hole('q',24,14,'A1↓'),hole('b',20,6),hole('S',27,4),
    hole('c',21,14,'B1★'),hole('r',18,11),hole('d',7,10),hole('e',8,10),hole('t',12,15)],
  eyes:[3,4,5],locks:{A1:'B1↓',B1:'A1★'}};
}

const floors = [1,2,3].map(design);
const answers = [
  'A1→a，B1→S、p，A2→b、c，B2→q。',
  'A1 拆 Q→a，B1→p、q，B2 拆 Q→S。A2→b、c，B2 的 P→r，A1 的 P→d。',
  'A1 拆 Q→a，B2→p、q，B1 拆 Q→S。a 回鎖 A 第 5 格，A1 的 P→a。p 回鎖 B 第 3 格，B1 的 P→p。A2→b、c，B3→r，A1→d，A3→e，B1→t。',
];

// The first pin of a vertical arm bears its weight. A second pin braces it
// until one is removed. Parking holes and recessed fasteners are separate.
function init(floor) {
  const plates = floor.plates.map(p => {
    const pins = p.L ? [[p.x,p.y],[p.x+p.L,p.y]] : p.pins;
    const bolts = pins.map(([x,y],i)=>({x,y,id:p.id+(p.L?'PQ'[i]:'#'+(i+1))}));
    const pose = p.L ? {P:pins[0],Q:pins[1]} : {};
    return {id:p.id,bolts,...pose};
  });
  return {position:{plates,park:floor.slots.map(()=>null),hits:[]},steps:0,
    history:[],undoBy:null,event:null};
}

function covers(p,x,y) {
  const [left,top,right,bottom] = p.rect || [...p.P,...p.Q];
  return x>=Math.min(left,right) && x<=Math.max(left,right) &&
    y>=Math.min(top,bottom) && y<=Math.max(top,bottom);
}

// Build the same set of physical targets for validation and rendering.
// A visible hole can still cause a collision during the subsequent swing.
function inspect(floor,position) {
  const {hits,park}=position;
  const plates = position.plates.map(p=>({...floor.plates.find(f=>f.id===p.id),...p}));
  const slots = floor.slots.map((h,i)=>({
    ...h,owner:park[i],side:h.id==='S'?'AB':'abcde'.includes(h.id)?'A':'B',
    open:(!h.gate || hits.includes(h.gate)) && !plates.some(p=>covers(p,h.x,h.y)),
  }));
  const sources=[], eyes=[];
  for (const p of plates) {
    const side=p.id[0];
    const exposed=(x,y)=>!plates.some(q=>p.under.includes(q.id)&&covers(q,x,y));
    for (const bolt of p.bolts) {
      if (exposed(bolt.x,bolt.y)) sources.push({...bolt,side,plate:p.id});
    }
    if (!p.target || p.P[0]!==p.x || p.Q[0]!==p.x || p.bolts.length!==1 ||
        !hits.includes(floor.locks[p.id])) continue;
    const direction=Math.sign(p.Q[1]-p.P[1]);
    for (const offset of floor.eyes) {
      const y=p.y+offset;
      if (y!==p.bolts[0].y && floor.eyes.includes((y-p.P[1])*direction) && exposed(p.x,y)) {
        eyes.push({id:p.id+'@'+offset,plate:p.id,side,x:p.x,y});
      }
    }
  }
  for (const h of slots) if (h.owner) sources.push({id:h.id,side:h.owner,x:h.x,y:h.y});
  return {slots,plates,sources,eyes,hits,width:floor.W,height:floor.H};
}

// Grid screw centres have 0.6 cells of combined head/arm clearance. A
// half turn sweeps two half-discs of different radii about the new pivot.
function obstruction(floor,pos,arm,pivot,angle) {
  return floor.slots.find((h,i)=>{
    if (!pos.park[i]) return false;
    const x=h.x-pivot.x,y=h.y-pivot.y;
    const length=Math.abs(arm.P[0]-arm.Q[0]);
    if (length) return y>=0 && x*angle>=0 && Math.hypot(x,y)<=length+0.6;
    const upper=pivot.y-Math.min(arm.P[1],arm.Q[1]);
    const lower=Math.max(arm.P[1],arm.Q[1])-pivot.y;
    return Math.hypot(x,y)<=(x>0?upper:x<0?lower:Math.max(upper,lower))+0.6;
  });
}

function remove(floor,pos,source,event) {
  const arm=pos.plates.find(p=>p.id===source.plate);
  const index=arm.bolts.findIndex(pin=>pin.id===source.id);
  arm.bolts.splice(index,1);
  if (!arm.bolts.length) {
    pos.plates=pos.plates.filter(p=>p!==arm);
    event.kind='drop';
    return;
  }
  if (!arm.P) return;
  const pivot=arm.bolts[0];
  const horizontal=arm.P[0]!==arm.Q[0];
  if (!horizontal && index===1) {
    event.kind='unbrace';
    return;
  }
  const frame=floor.plates.find(p=>p.id===arm.id);
  const angle=horizontal ? (index===1?90:-90) : 180;
  const jam=obstruction(floor,pos,arm,pivot,angle);
  if (jam) return `擺臂撞到 ${jam.id} 孔的螺絲，這一步未移動。`;
  const rotate=([x,y])=>horizontal ? [pivot.x,pivot.y+Math.abs(x-pivot.x)] :
    [pivot.x,2*pivot.y-y];
  arm.P=rotate(arm.P);
  arm.Q=rotate(arm.Q);
  if ([arm.P,arm.Q].some(([,y])=>y<1||y>floor.H)) return '擺臂會超出軌道。';
  Object.assign(event,{kind:horizontal?'swing':'flip',pivot,angle});
  // Only the keyed endpoint at its stop can latch a pedal.
  const end=horizontal?arm.Q:arm.P;
  if (end[0]===frame.x && end[1]===frame.y+(horizontal?frame.L:2*frame.target) &&
      arm.P[1]!==arm.Q[1] && (horizontal||arm.P[1]>arm.Q[1])) {
    const hit=arm.id+(horizontal?'↓':'★');
    if (!pos.hits.includes(hit)) pos.hits.push(hit);
  }
}

function action(st,op,{role,revision,from,to},floor) {
  if (revision!==st.revision) return {error:'盤面已變動，請重新選取。'};
  if (st.steps>=floor.cap) return {error:'步數已用完，請雙方重置本層。'};
  if (op==='undo') {
    if (!st.history.length) return {error:'目前沒有可退回的操作。'};
    if (!st.undoBy || st.undoBy===role) {
      st.undoBy=st.undoBy?null:role;
    } else {
      st.position=st.history.pop();
      st.undoBy=null;
      st.event={kind:'undo',revision:revision+1};
    }
    return {};
  }
  if (op!=='move') return {error:'不支援此操作。'};
  const {sources,slots,eyes}=inspect(floor,st.position);
  const source=sources.find(p=>p.id===from&&p.side===role);
  if (!source) return {error:'只能取下自己這面露出的螺絲。'};
  const eye=eyes.find(p=>p.id===to&&p.side===role);
  const slot=slots.findIndex(p=>p.id===to&&p.open&&!p.owner&&p.side.includes(role));
  if (eye && source.plate) return {error:'請從停放孔取螺絲回鎖。'};
  if (!eye && slot<0) return {error:'請選擇相容的空孔。'};
  // Work on a fresh position. A collision rolls back the entire transfer.
  const pos=structuredClone(st.position);
  const event={revision:revision+1,kind:'move',from,to,role,plate:source.plate};
  if (!source.plate) pos.park[slots.findIndex(p=>p.id===from)]=null;
  if (eye) {
    pos.plates.find(p=>p.id===eye.plate).bolts.push({id:eye.id,x:eye.x,y:eye.y});
    event.kind='brace';
  } else {
    pos.park[slot]=role;
    if (source.plate) {
      const error=remove(floor,pos,source,event);
      if (error) return {error};
    }
  }
  st.history.push(st.position);
  st.position=pos;
  st.undoBy=null;
  st.steps++;
  st.event=event;
  const cleared=!pos.plates.length && pos.park.every(Boolean);
  return {cleared,message:cleared?'雙面板件全數卸下，螺絲已歸位！':undefined};
}

function project(st) {
  const {history,position,...view}=st;
  const floor=floors[st.floorIdx];
  const board=inspect(floor,position);
  board.pedals=floor.plates.filter(p=>p.L).flatMap(p=>{
    const first={id:p.id+'↓',x:p.x,y:p.y+p.L,key:'Q'};
    return p.target?[first,{id:p.id+'★',x:p.x,y:p.y+2*p.target,key:'P'}]:[first];
  });
  board.plates=board.plates.map(({target,under,...p})=>p);
  return {...view,limit:floor.cap,canUndo:!!history.length,board};
}

module.exports=mission({
  type:'twin-screw',floors,init,action,project,
  onResetVote(st){st.undoBy=null;},
  summary:floor=>`從正面標示孔位，背面左右鏡像。${answers[floor.floor-1]}`,
});
