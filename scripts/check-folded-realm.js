const assert = require('node:assert/strict');
const { TYPE, FLOORS } = require('../folded-realm');
const { createMinigameState, handleMinigameAction, getClientMinigameState, getMinigameVariantCount } = require('../minigames');

function apply(st,action,code) {
  return handleMinigameAction(st,action,{
    floorIdx:st.floorIdx, revision:st.revision, edge:code?.[0], depth:Number(code?.[1]),
  });
}

function checkPaper(st) {
  const view = getClientMinigameState(st);
  assert.ok(!view.solution && !view.trail);
  assert.equal(view.grid.flat().reduce((n,c)=>n+c.layers,0),36);
  for (const {top,bottom} of view.grid.flat()) {
    for (const tile of [top,bottom]) {
      assert.ok(tile.road >= 0 && tile.road <= 15);
      assert.ok(tile.road.toString(2).replaceAll('0','').length <= 2);
    }
  }
  return view.grid;
}

// Enumerate every legal prefix, including paths that connect the endpoints
// but pass the wrong landmarks. Never rely on matching a stored move list.
function search(st,results) {
  checkPaper(st);
  const explored = structuredClone(st);
  apply(explored,'explore');
  results.count++;
  if (explored.result.passed) results.solutions.push(st.folds);
  else if (explored.result.path.length && getClientMinigameState(st).grid.flat()[explored.result.path.at(-1)].top.mark==='gate') results.decoys++;
  if (st.folds.length>=FLOORS[st.floorIdx].limit) return;
  for (const edge of 'LRTB') {
    for (let depth=1;depth<=3;depth++) {
      const next = structuredClone(st);
      if (!apply(next,'fold',edge+depth).error) search(next,results);
    }
  }
}

assert.equal(getMinigameVariantCount(TYPE),3);
const st = createMinigameState(TYPE);
const initial = checkPaper(st);
for (const code of ['L0','R4','X1']) assert.ok(apply(st,'fold',code).error);
assert.ok(handleMinigameAction(st,'fold',{floorIdx:0,revision:0,edge:'T',depth:1.5}).error);
assert.ok(apply(st,'undo').error);
assert.equal(st.revision,0);
apply(st,'fold','R1');
const folded = checkPaper(st);
assert.equal(folded[1][4].top.road,12); // SE becomes SW on a horizontal flip
assert.equal(folded[2][4].top.mark,'bridge');
assert.ok(apply(st,'fold','L1').error);
assert.ok(handleMinigameAction(st,'explore',{floorIdx:0,revision:0}).error);
apply(st,'undo');
assert.deepEqual(checkPaper(st),initial);
for (const [i,floor] of FLOORS.entries()) {
  const results = {count:0,solutions:[],decoys:0};
  search(createMinigameState(TYPE,null,{variantIndex:i}),results);
  assert.deepEqual(results.solutions,[floor.solution]);
  if (i) assert.ok(results.decoys>0);
  console.log(floor.title,results);
  assert.equal(st.floorIdx,i);
  assert.ok(apply(st,'nextFloor').error);
  apply(st,'fold','T1');
  apply(st,'explore');
  assert.ok(!st.result.passed);
  apply(st,'reset');
  assert.equal(st.result,null);
  for (const code of floor.solution) assert.equal(apply(st,'fold',code).error,undefined);
  const result=apply(st,'explore');
  assert.ok(st.result.passed);
  assert.ok(apply(st,'undo').error);
  if (i<FLOORS.length-1) {
    assert.ok(result.stageCleared);
    assert.ok(apply(st,'nextFloor').floorCleared);
  } else assert.ok(result.solved);
}
assert.ok(st.completed);
