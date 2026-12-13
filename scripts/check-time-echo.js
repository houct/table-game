const assert = require('node:assert/strict');
const engine = require('../minigames');
const { FLOORS, TYPE } = require('../time-echo');
const st = engine.createMinigameState(TYPE);
const act = (role, action, data={}) => engine.handleMinigameAction(st, action, { role, floorIdx:st.floorIdx, ...data });
assert.equal(engine.getMinigameVariantCount(TYPE),3);
assert.ok(!('route' in engine.getClientMinigameState(st)));
assert.ok(act('B','walk',{target:2}).error);
assert.ok(act('A','walk',{target:1,floorIdx:1}).error);
assert.ok(act('A','walk',{target:5}).solved === false);
assert.ok(act('A','walk',{target:10}).error);
assert.ok(act('B','requestBridge',{channel:1}).solved === false);
assert.equal(st.requests.B,1);
act('A','walk',{target:0});
act('A','walk',{target:1});
assert.equal(st.requests.B,0);
act('B','walk',{target:1});
act('B','walk',{target:2});
assert.equal(st.B.pos,2);
act('A','rewind');
assert.equal(st.B.pos,2);
act('B','rewind');
assert.equal(st.B.pos,0);
assert.equal(st.A.steps,0);

for (const [i,floor] of FLOORS.entries()) {
  assert.equal(st.floorIdx,i);
  assert.ok(act('A','readyNext').error);
  let res;
  for (const [role,dir] of floor.route.split(' ')) {
    const target = st[role].pos + {u:-5,d:5,l:-1,r:1}[dir];
    res = act(role,'walk',{target});
    assert.equal(res.error,undefined);
  }
  assert.equal(st.A.steps + st.B.steps,st.par);
  console.log(st.floorTitle,st.par);
  if (i < 2) {
    assert.ok(res.stageCleared);
    act('A','readyNext');
    act('A','readyNext');
    assert.equal(st.floorIdx,i);
    assert.ok(act('B','readyNext').floorCleared);
  } else assert.ok(res.solved);
}
assert.ok(st.completed);
assert.ok(act('B','rewind').error);
const safety = engine.createMinigameState(TYPE);
safety.A.channel = 1;
safety.B.pos = 2;
safety.A.pos = 8;
assert.ok(engine.handleMinigameAction(safety,'walk',{role:'A',floorIdx:0,target:13}).error);
assert.equal(safety.A.channel,1);
console.log('Time echo checks passed');
