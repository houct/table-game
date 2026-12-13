const assert = require('node:assert/strict');
const {TYPE,FLOORS,judge,moment} = require('../moon-circus');
const {createMinigameState,getClientMinigameState,getMinigameVariantCount,handleMinigameAction} = require('../minigames');
const {preparePokemonCards,getDevelopmentSelection} = require('../pokemon-deck');
const decks=preparePokemonCards(require('../puzzles/minigame-lab.json').cards);
const card=decks.development.find(c=>c.minigame===TYPE);
assert.equal(getDevelopmentSelection(decks.development,{cardCodes:[card.code]}).length,3);
const st=createMinigameState(TYPE);
const act=(action,data={})=>handleMinigameAction(st,action,{revision:st.revision,floorIdx:st.floorIdx,...data});
const place=(actor,seat)=>act('place',{actor,seat});
function arrange(ids) {
  ids.forEach((id,i)=>{
    if (st.seats[i]!==id) assert.equal(place(id,i).error,undefined);
  });
  assert.deepEqual(st.seats,ids);
}

function permutations(list) {
  return !list.length ? [[]] : list.flatMap(id=>permutations(list.filter(x=>x!==id)).map(row=>[id,...row]));
}
const view=getClientMinigameState(st);
assert.equal(getMinigameVariantCount(TYPE),3);
assert.ok(!view.solution && !view.blocking);
assert.ok(act('perform').error);
assert.ok(act('finishShow').error);
assert.ok(place('bear',6).error);
assert.ok(place('hare',1.2).error);
assert.ok(place('wolf',3).error);
assert.ok(place('cat',-1).error);
place('bear',0);
place('hare',1);
place('hare',0);
assert.deepEqual(st.seats.slice(0,2),['hare','bear']);
place('elephant',0);
assert.ok(!st.seats.includes('hare'));
place('elephant',-1);
assert.equal(st.seats[0],null);
assert.ok(act('reset',{revision:0}).error);
act('reset');
const all=permutations(view.cast.map(a=>a.id));
assert.equal(all.length,720);
const now=Date.now;
let ms=100000;
Date.now=()=>ms;
try {
  for(const [i,floor] of FLOORS.entries()) {
    const valid=all.filter(row=>judge(row,floor).passed);
    const level=all.filter(row=>judge(row,{...floor,blocking:()=>true}).passed);
    assert.deepEqual(valid,[floor.solution]);
    assert.equal(level.length,[34,12,2][i]);
    console.log(floor.title,level.length,'balanced, 1 valid');
    assert.equal(st.floorIdx,i);
    assert.ok(act('nextFloor').error);
    for (const time of [view.duration,...floor.events.map(e=>e.at)]) {
      const wrong=all.find(row=>!moment(row)&&!judge(row,floor).passed&&judge(row,floor).at===time);
      assert.ok(wrong);
      arrange(wrong);
      assert.ok(!act('perform').error);
      ms+=view.duration+view.settle;
      assert.equal(act('finishShow').solved,false);
      assert.equal(st.result.at,time);
      assert.deepEqual(st.seats,wrong);
    }
    arrange(floor.solution);
    assert.equal(st.result,null);
    assert.equal(act('perform').solved,false);
    assert.ok(act('reset').error);
    assert.ok(place(st.seats[0],1).error);
    ms+=view.duration+view.settle-1;
    assert.ok(act('finishShow').error);
    assert.equal(getClientMinigameState(st).elapsed,view.duration+view.settle-1);
    ms++;
    const result=act('finishShow');
    assert.ok(st.result.passed);
    assert.ok(act('reset').error);
    if (i<2) {
      assert.ok(result.stageCleared);
      assert.ok(act('nextFloor').floorCleared);
    } else assert.ok(result.solved);
  }
} finally { Date.now=now; }
assert.ok(st.completed);
console.log('Moon circus: all tests passed');
