// Enumerate the real server actions. Two strategies differ if the committed
// loads differ at any departure, not if the same boxes were handled in a
// different order. Restart and voluntary undo are retries, not new routes.
const assert = require('node:assert/strict');
const {createMinigameState, getClientMinigameState, handleMinigameAction,
  getMinigameVariantCount, getMinigameAnswerSummary} = require('../minigames');
const type = 'twin-lift';
const start = variantIndex => createMinigameState(type,null,{variantIndex});
const key = st => JSON.stringify(st.position);
const view = st => getClientMinigameState(st,'A');
function act(st,role,op,args={}) {
  return handleMinigameAction(st,op,{role,floorIdx:st.floorIdx,revision:st.revision,...args});
}
function ok(st,role,op,args) {
  const result=act(st,role,op,args);
  assert(!result.error,result.error);
  return result;
}
function reject(st,role,op,args) {
  const before=structuredClone(st);
  assert(act(st,role,op,args).error,op);
  assert.deepEqual(st,before);
}
const drive = st => {
  const args={ready:true,revision:st.revision};
  ok(st,'A','confirm',args);
  return ok(st,'B','confirm',args);
};

function search(floor) {
  const initial=start(floor);
  const arrivals=new Map([[key(initial),initial]]), transitions=new Map(), finals=new Set();
  for (const [arrival,st] of arrivals) {
    const edges=[];
    transitions.set(arrival,edges);
    if (st.stageClear || st.completed) {
      finals.add(arrival);
      continue;
    }
    const local=new Map([[arrival,{at:st,actions:[]}]]);
    for (const {at,actions} of local.values()) {
      const {controls,gauge}=view(at);
      for (const side of ['A','B']) for (const item of controls[side]) {
        if (item.selected || item.blocked) continue;
        const next=structuredClone(at);
        ok(next,side,'set',{id:item.id});
        if (!local.has(key(next))) local.set(key(next),{at:next,actions:[...actions,[side,item.id]]});
      }
      if (gauge.reason) {
        reject(at,'A','confirm',{ready:true});
        continue;
      }
      const next=structuredClone(at);
      drive(next);
      const platform=Object.keys(at.position.boxes).find(id=>at.position.boxes[id].loc==='P');
      edges.push({to:key(next),actions,stop:at.position.stop,platform:platform||'empty'});
      // Ignore the budget only for graph discovery, then replay with the real budget.
      next.steps=0;
      if (!arrivals.has(key(next))) arrivals.set(key(next),next);
    }
  }
  const useful=new Set(finals);
  for (const to of useful) for (const [from,edges] of transitions) {
    if (edges.some(e=>e.to===to)) useful.add(from);
  }
  const route=[];
  const seen=new Set();
  let at=key(initial);
  while(!finals.has(at)) {
    assert(!seen.has(at),'cycle on a winning path');
    seen.add(at);
    const ways=transitions.get(at).filter(e=>useful.has(e.to));
    assert.equal(ways.length,1,'unique continuation from '+at);
    route.push(ways[0]);
    at=ways[0].to;
  }
  const stops=route.map(e=>e.stop).join('')+'5';
  assert.equal(stops,['12345','1232345','12323432345'][floor]);
  const central=route.filter(e=>e.stop===3).map(e=>e.platform);
  if(floor===2) assert.deepEqual(central,['gold','red','purple','empty']);
  console.log(`${floor+1}F: ${arrivals.size} arrivals, one strategy, ${route.length} moves, A ${stops}`,central);
  return route;
}

module.exports = search;
if (require.main !== module) return;

assert.equal(getMinigameVariantCount(type),3);
const st=start(0);
for (let floor=0;floor<3;floor++) {
  assert.equal(st.floorIdx,floor);
  assert.equal(st.limit,[6,8,12][floor]);
  assert.equal(st.steps,0);
  assert(!('prior' in view(st)));
  assert(getMinigameAnswerSummary(st));
  for (const leg of search(floor)) {
    for (const [side,id] of leg.actions) ok(st,side,'set',{id});
    drive(st);
    assert.equal(key(st),leg.to);
  }
  assert.equal(st.steps,[4,6,10][floor]);
  if (floor!==2) {
    assert(st.stageClear);
    reject(st,'B','confirm',{ready:true});
    ok(st,'B','readyNext');
    ok(st,'B','readyNext');
    assert.equal(st.floorIdx,floor);
    assert(ok(st,'A','readyNext').floorCleared);
  }
}
assert(st.completed);
reject(st,'A','restart');

const one=start(0);
reject(one,'A','set',{id:'base3'});
reject(one,'B','set',{id:'base5'});
ok(one,'B','set',{id:'base3'});
drive(one);
const rev=one.revision;
ok(one,'A','set',{id:'test1'});
ok(one,'B','set',{id:'supply-dock-B',revision:rev});
drive(one);
ok(one,'A','set',{id:'trim1'});
ok(one,'B','set',{id:'trim1'});
const before=structuredClone(one.position);
drive(one);
assert.equal(one.position.boxes.test.loc,'done');
assert.equal(view(one).gauge.diff,3);
reject(one,'B','set',{id:'trim2'});
ok(one,'B','undo');
ok(one,'A','undo');
assert.deepEqual(one.position,before);
assert.equal(one.steps,3);
reject(one,'B','undo');
ok(one,'A','set',{id:'trim2'});
drive(one);
assert(drive(one).stageCleared);

const three=start(2);
ok(three,'A','confirm',{ready:true});
ok(three,'A','restart');
assert.deepEqual(three.confirmed,{A:false,B:false});
ok(three,'A','restart');
drive(three);
ok(three,'B','undo');
ok(three,'A','restart');
assert.equal(three.undoBy,null);
ok(three,'A','restart');
drive(three);
const confirmRev=three.revision;
ok(three,'A','confirm',{ready:true});
reject(three,'B','set',{id:'gold-A-P'});
reject(three,'B','set',{id:'red-B-A'}); // exceeds 4 kg
ok(three,'A','set',{id:'gold-A-P'});
assert.deepEqual(three.confirmed,{A:false,B:false});
reject(three,'B','confirm',{ready:true,revision:confirmRev});
reject(three,'B','set',{id:'red-B-P'});
ok(three,'B','set',{id:'blue-B-A'}); // platform occupied
drive(three);
assert.equal(three.position.boxes.green.loc,'dock');
ok(three,'A','set',{id:'green-dock-A'});
drive(three);
reject(three,'A','set',{id:'green-A-B'});
reject(three,'A','set',{id:'green-A-P'});
ok(three,'A','restart');
assert.equal(three.resetBy,'A');
ok(three,'B','restart');
assert.deepEqual(three.position,start(2).position);
assert(!three.prior && !three.steps && !three.undoBy);
three.steps=three.limit;
reject(three,'B','confirm',{ready:true});
console.log('Twin lift: paired confirmation, role checks, stale actions, capacity, undo, reset and high fives OK');
