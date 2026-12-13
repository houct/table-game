const assert = require('node:assert/strict');
const { createMinigameState, getClientMinigameState, handleMinigameAction } = require('../minigames');
const { FLOORS, TYPE } = require('../parallel-mosaic');
const st = createMinigameState(TYPE);
const act = (role, action, data = {}) =>
  handleMinigameAction(st, action, {role, floorIdx:st.floorIdx, revision:st.revision, ...data});

assert.ok(act('A','confirmMosaic').error);
assert.ok(act('A','placePiece',{id:'A',turn:0,x:0,y:0}).error);
assert.ok(act('A','placePiece',{id:'A',turn:4,x:1,y:0}).error);
assert.ok(!act('A','placePiece',{id:'A',turn:0,x:1,y:0}).error);
assert.ok(act('B','placePiece',{id:'A',turn:0,x:0,y:2}).error);
assert.ok(act('B','returnPiece',{id:'A'}).error);
assert.ok(act('A','placePiece',{id:'C',turn:0,x:1,y:0}).error);
assert.ok(!act('A','returnPiece',{id:'A'}).error);
for (const [index,floor] of FLOORS.entries()) {
  assert.equal(st.floorIdx,index);
  assert.ok(act('A','placePiece',{floorIdx:index-1,id:'A',turn:0,x:1,y:0}).error);
  const { boards,pieces } = getClientMinigameState(st);
  for (const role of ['A','B']) {
    assert.match(boards[role],/^[.#]{25}$/);
    const target = floor[role].join('');
    for (const id of new Set(target.replaceAll('#',''))) {
      const cells = [...target].flatMap((v,i) => v===id ? [i] : []);
      const x = Math.min(...cells.map(i=>i%5)), y = Math.floor(cells[0]/5);
      const turn = pieces.find(p=>p.id===id).turns.findIndex(shape =>
        shape.length===cells.length && shape.every(([dx,dy]) => target[(y+dy)*5+x+dx]===id));
      assert.ok(turn>=0);
      assert.equal(act(role,'placePiece',{id,turn,x,y}).error,undefined);
    }
    assert.equal(st.boards[role],target);
  }
  assert.ok(act('A','confirmMosaic',{revision:0}).error);
  assert.equal(act('A','confirmMosaic').solved,false);
  assert.equal(act('A','confirmMosaic').solved,false);
  const result = act('B','confirmMosaic');
  if (index+1 === FLOORS.length) assert.equal(result.solved,true);
  else {
    assert.ok(result.stageCleared);
    assert.ok(act('A','returnPiece',{id:'A'}).error);
    act('B','readyNext');
    assert.equal(st.floorIdx,index);
    assert.ok(act('A','readyNext').floorCleared);
  }
}
assert.ok(st.completed);
console.log('Parallel mosaic: shared inventory, permissions, all floors and handshakes passed.');
