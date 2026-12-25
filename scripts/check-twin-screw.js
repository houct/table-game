const assert = require('node:assert/strict');
const {createMinigameState,getClientMinigameState,handleMinigameAction,getMinigameVariantCount} = require('../minigames');
const start = variantIndex => createMinigameState('twin-screw',null,{variantIndex});
const view = st => getClientMinigameState(st,'A');
const act = (st,role,op,args={}) => handleMinigameAction(st,op,{floorIdx:st.floorIdx,revision:st.revision,role,...args});
function ok(st,role,op,args) {
  const result=act(st,role,op,args);
  assert(!result.error,result.error);
  return result;
}
function reject(st,role,op,args) {
  const before=structuredClone(st);
  const res=act(st,role,op,args);
  assert(res.error,JSON.stringify(args));
  assert.deepEqual(st,before);
  return res.error;
}

// One witness per floor, also replayed by check-stability in a real room.
const routes=[
  'A1#1:a B1#1:S B1#2:p A2#1:b A2#2:c B2#1:q',
  'A1Q:a B1#1:p B1#2:q B2Q:S A2#1:b A2#2:c B2P:r A1P:d',
  'A1Q:a B2#1:p B2#2:q B1Q:S a:A1@5 A1P:a p:B1@3 B1P:p A2#1:b A2#2:c B3#1:r A1@5:d A3#1:e B1@3:t',
].map(row=>row.split(' ').map(pair=>{
  const [from,to]=pair.split(':');
  return {role:(from.length>1?from:to)[0],from,to};
}));
const play=(st,move)=>ok(st,move.role,'move',move);
const solved=st=>!!(st.completed||st.stageClear);

// Ignore prior path and cost only when constructing the unbounded graph.
// Then count first finishes at each length, keeping all distinct click paths.
function enumerate(floor) {
  const initial=start(floor);
  const nodes=[],byKey=new Map();
  function add(st) {
    const key=JSON.stringify(st.position);
    if (!byKey.has(key)) {
      byKey.set(key,nodes.length);
      nodes.push({st,edges:[],win:solved(st)});
    }
    return byKey.get(key);
  }
  add(initial);
  let jams=0;
  for (const node of nodes) {
    const {st,edges}=node;
    const {board}=view(st);
    for (const side of ['A','B']) {
      const heads=board.plates.filter(p=>p.id[0]===side).flatMap(p=>p.bolts);
      const stored=board.slots.filter(h=>h.owner===side);
      assert.equal(heads.length+stored.length,board.slots.length/2);
      assert(stored.every(h=>h.open&&h.side.includes(side)));
    }
    if (node.win) continue;
    for (const pin of board.sources) {
      for (const dst of [...board.slots,...board.eyes]) {
        if (!dst.side.includes(pin.side) || dst.owner || dst.open===false || (pin.plate&&dst.plate)) continue;
        const next={...st,steps:0,history:[]};
        const res=act(next,pin.side,'move',{from:pin.id,to:dst.id});
        if (res.error) {
          assert.match(res.error,/撞到|超出軌道/);
          assert.equal(next.steps,0);
          jams++;
          continue;
        }
        const {kind,plate,pivot,angle}=next.event;
        const ev=kind==='drop'?plate+'落':kind==='swing'?plate+(angle===90?'↓':'×'):
          kind==='flip'?pivot.id:'';
        edges.push({to:add(next),ev,flip:kind==='flip'?pin.side:''});
      }
    }
  }
  const counts=[];
  let ways=[1n];
  for (let step=0;step<=view(initial).limit;step++) {
    let total=0n;
    const next=nodes.map(()=>0n);
    ways.forEach((n,i)=>{
      if (nodes[i].win) total+=n;
      for (const e of nodes[i].edges) next[e.to]+=n;
    });
    counts.push(Number(total));
    ways=next;
  }
  // A repeated position may have distinct pivot histories. Include those
  // histories in the visited key, even beyond the playable move budget.
  function audit(banned) {
    const queue=[[0,'',0,0]],seen=new Set(),wins=new Set(),attempted=new Set();
    for (const [i,trace,a,b] of queue) {
      const key=[i,trace,a,b].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      if (nodes[i].win) wins.add(trace.trim());
      for (const {to,ev,flip} of nodes[i].edges) {
        if (banned && flip===banned) continue;
        if (flip) attempted.add(flip+((flip==='A'?a:b)+1));
        queue.push([to,ev?trace+' '+ev:trace,a+(flip==='A'),b+(flip==='B')]);
      }
    }
    return {wins:[...wins],attempted};
  }
  const {wins,attempted}=audit();
  const expected=[
    ['A1落 B1落 A2落 B2落',46,[24,192,944,3760]],
    ['A1↓ B1落 B2↓ A2落 B2落 A1落',80,[24,312,2448,15096,80784]],
    ['A1↓ B2落 B1↓ A1@5 B1@3 A2落 B3落 A1落 A3落 B1落',308,[144,4176,70368,898752,9650112,91931424]],
  ][floor];
  assert.deepEqual(wins,[expected[0]]);
  assert.equal(nodes.length,expected[1]);
  const min=counts.findIndex(n=>n>0);
  assert.equal(min,routes[floor].length);
  assert.deepEqual(counts.slice(min),expected[2]);
  if (floor===2) for (const side of ['A','B']) {
    assert(attempted.has(side+'2'),'second pivot transfer must be explorable');
    assert.deepEqual(audit(side).wins,[]);
  }
  console.log(`${floor+1}F: ${nodes.length} states, ${jams} jams, ${min} steps, ${counts[min]} shortest paths. ${wins[0]}`);
}

function checkProtocol() {
  assert.equal(getMinigameVariantCount('twin-screw'),3);
  const st=start(0);
  for (const [i,route] of routes.entries()) {
    assert.equal(st.floorIdx,i);
    assert(!('history' in view(st)));
    const first=route[0];
    reject(st,'B','move',{from:first.from,to:first.to});
    reject(st,'A','move',{from:first.from,to:first.to,revision:st.revision+1});
    reject(st,'A','move',{from:first.from,to:'bogus'});
    for (const move of route) play(st,move);
    assert(solved(st));
    reject(st,'A','move',first);
    if (i<2) {
      ok(st,'A','readyNext');
      ok(st,'A','readyNext');
      assert.equal(st.floorIdx,i);
      assert(ok(st,'B','readyNext').floorCleared);
    }
  }
  assert(st.completed);
  const s=start(2);
  for (const move of routes[2].slice(0,3)) play(s,move);
  reject(s,'A','move',{from:'A2#1',to:'b'});
  reject(s,'A','move',{from:'a',to:'A1@4'});
  ok(s,'A','move',{from:'A2#2',to:'b'});
  assert.match(reject(s,'B','move',{from:'B1Q',to:'S'}),/撞到 b/);
  ok(s,'A','undo');
  ok(s,'A','undo');
  assert.equal(s.undoBy,null);
  ok(s,'A','undo');
  ok(s,'B','undo');
  assert.equal(s.steps,4);
  assert(view(s).board.slots.find(h=>h.id==='b').owner===null);
  play(s,routes[2][3]);
  reject(s,'A','move',{from:'A2#2',to:'A1@4'});
  const before=structuredClone(s.position);
  for (const move of routes[2].slice(4,6)) play(s,move);
  for(let n=0;n<2;n++){ok(s,'A','undo');ok(s,'B','undo');}
  assert.deepEqual(s.position,before);
  assert.equal(s.steps,7);
  ok(s,'A','restart');
  ok(s,'B','restart');
  assert.equal(s.floorIdx,2);
  assert.deepEqual(s.position,start(2).position);
  assert.equal(s.steps,0);
  const capped=start(0);
  play(capped,routes[0][0]);
  for (let n=0;n<8;n++) ok(capped,'A','move',n%2?{from:'S',to:'a'}:{from:'a',to:'S'});
  reject(capped,'B','move',routes[0][1]);
  reject(capped,'B','undo');
  ok(capped,'A','restart');
  ok(capped,'B','restart');
  assert.equal(capped.steps,0);
}
if (require.main===module) {
  checkProtocol();
  for (let f=0;f<3;f++) enumerate(f);
}
module.exports=routes;
