const assert = require('node:assert/strict');
const { TYPE,FLOORS } = require('../time-corridor');
const { createMinigameState,handleMinigameAction,getClientMinigameState,getMinigameVariantCount } = require('../minigames');
const state = createMinigameState(TYPE);
const act = (action,dir) => handleMinigameAction(state,action,{floorIdx:state.floorIdx,revision:state.revision,dir});
const run = route => {
  let result;
  for (const dir of route) {
    result = act('step',dir);
    assert.equal(result.error,undefined);
  }
  return result;
};
assert.equal(getMinigameVariantCount(TYPE),3);
assert.ok(act('record').error);
assert.ok(act('step','l').error);
assert.ok(act('step','rr').error);
run('r');
assert.ok(act('step','r').error);
assert.equal(state.run,'r');
assert.ok(handleMinigameAction(state,'step',{floorIdx:0,revision:0,dir:'w'}).error);
act('retry');
run('wwwwwwww');
assert.ok(act('step','w').error);
act('undo');
assert.equal(state.run.length,7);
act('record');
run('r');
assert.ok(act('record').error);
act('retry');
act('editTrack');
assert.equal(state.run.length,7);
act('reset');
for (const [idx,floor] of FLOORS.entries()) {
  assert.equal(state.floorIdx,idx);
  assert.equal(state.run,'');
  const view = getClientMinigameState(state);
  assert.ok(!view.solution && !view.gates);
  for (const path of floor.solution.slice(0,-1)) {
    run(path);
    assert.equal(act('record').error,undefined);
    assert.equal(state.run,'');
  }
  const result = run(floor.solution.at(-1));
  assert.ok(getClientMinigameState(state).hasKey);
  if (idx<2) {
    assert.ok(result.stageCleared);
    assert.ok(act('reset').error);
    assert.ok(act('nextFloor').floorCleared);
  } else assert.ok(result.solved);
}
assert.ok(state.completed);
console.log('Corridor: movement, tracks, rollback, synchronised gates and three floors passed.');
