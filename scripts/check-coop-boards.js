const assert = require('node:assert/strict');
const engine = require('../minigames');
const {moves} = require('./check-expeditions');
const dive = require('../deep-dive');

// Uppercase is A, lowercase is B. X performs the role's special action.
const routes = {
  'magnet-twins': ['xXXxXuulxXuxXRRUd','LLdxXRRDDllDDDLLLLXLld','UrUUUURRRRrdrrXrDDluxXXxXRUdr'],
  'portal-box': ['DLDRRxxRllulurrlddrruu','xUuullurdlddrXXXuUURDLDRRuuurdldrrR','RxxxRXXRRRrldrdLuuUluurrddDDuuldldrrrrurddD'],
  'phase-bridge': ['UURRuRurUUuuURuRrrr','DLDdDDdlddDRULUULUuuLLuUuLlll','DlRUdLdDdrlUuRuRuRrDrRrdddDDDDdrRdr']
};
function* steps(type, floor) {
  if (type === 'deep-dive') return yield* moves(type, dive.FLOORS[floor]);
  for (const ch of routes[type][floor]) {
    const key = ch.toUpperCase(), role = key === ch ? 'A' : 'B';
    const dir = {U:'up',D:'down',L:'left',R:'right'}[key];
    if (dir) yield [role, 'move', {dir}];
    else yield [role, type === 'portal-box' ? 'rotate' : role === 'A' ? 'pulse' : 'togglePolarity'];
  }
}
function check(type) {
  const st = engine.createMinigameState(type, null, {variantIndex:0});
  const act = (role, action, data) => {
    const r = engine.handleMinigameAction(st, action, {
      floorIdx:st.floorIdx, revision:st.revision || 0, version:st.versions?.[role], role, ...data
    });
    assert.ok(!r.error, type + ' ' + action + ' ' + r.error);
    return r;
  };
  if (type === 'magnet-twins' || type === 'portal-box') {
    const reject = (op,data) => assert.ok(engine.handleMinigameAction(st,op,data).error);
    if (type === 'magnet-twins') {
      reject('pulse',{role:'B'});
      reject('togglePolarity',{role:'A'});
    }
    reject('move',{role:'C',dir:'up'});
    reject('move',{role:'A',dir:'up',floorIdx:1});
    const [r, op, args] = steps(type,0).next().value;
    const original = JSON.stringify([st.posA, st.posB, st.polarityB, st.boxes]);
    act('B','restart');
    assert.equal(st.resetBy,'B');
    act('B','restart');
    assert.equal(st.resetBy,null);
    act('A','restart');
    act(r,op,args);
    assert.equal(st.resetBy,null);
    assert.notEqual(JSON.stringify([st.posA, st.posB, st.polarityB, st.boxes]), original);
    act('B','restart');
    reject('reset',{role:'A', revision:st.revision-1});
    assert.equal(st.resetBy,'B');
    act('A','restart');
    assert.equal(st.resetBy,null);
    assert.equal(JSON.stringify([st.posA, st.posB, st.polarityB, st.boxes]), original);
  }
  for (let i=0; i<3; i++) {
    assert.equal(st.floorIdx,i);
    let result;
    for (const step of steps(type,i)) {
      result = act(...step);
      assert.ok(!st.lastEvent?.blocked, st.lastEvent?.reason);
      if (type === 'deep-dive' && step[1] === 'confirm' && step[0] === 'A' && !st.stageClear && !result.solved) {
        assert.equal(st.plans.A.deep,st.deep);
        assert.equal(dive.cost(st.plans.B),1);
      }
    }
    if (i===2) {
      assert.equal(result.solved,true);
      if (type !== 'phase-bridge') assert.equal(st.completed,true);
    } else {
      assert.ok(st.stageClear,type);
      act('A','readyNext');
      assert.equal(st.floorIdx,i);
      assert.ok(st.stageClear.readyA && !st.stageClear.readyB);
      act('B','readyNext');
      assert.ok(!st.stageClear);
    }
  }
  console.log(type,'3/3');
}
const types = [...Object.keys(routes), 'deep-dive'];
if (require.main === module) types.forEach(check);
module.exports = {types,steps};
