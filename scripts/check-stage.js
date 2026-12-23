'use strict';

const assert = require('node:assert/strict');
const { createMinigameState: create, handleMinigameAction: act, getClientMinigameState: client,
  getMinigameVariantCount: count } = require('../minigames');
const { FLOORS, createState } = require('../star-chart');

function checkStars(floor, floorIdx) {
  const state = createState(floorIdx);
  const n = floor.horizontal.length;
  const lanes = [
    ...floor.movableRows.map((index,i) => ({role:'A', index, direction:floor.answer.A[i]})),
    ...floor.movableColumns.map((index,i) => ({role:'B', index, direction:floor.answer.B[i]})),
  ];
  const solve = (role,revision=state.revision) => act(state,'readyNext',{role,floorIdx,revision});
  const shift = (input, s=state) => act(s,'shiftBand',{floorIdx,...input});
  assert(solve('A').error);
  for (const direction of [-n,n,0,0.5,'1',null]) assert(shift({...lanes[0],direction}).error);
  const fixed = state.rowShifts.findIndex((_,i) => !floor.movableRows.includes(i));
  assert(shift({role:'A',index:fixed,direction:1}).error);
  assert.equal(state.revision,0);

  // Verify the entire search space independently of the stored solution.
  const probe = createState(floorIdx);
  let hits = 0;
  for (let combination=0; combination<n**lanes.length; combination++) {
    let digits = combination;
    for (const {role,index} of lanes) {
      (role === 'A' ? probe.rowShifts : probe.columnShifts)[index] = digits % n;
      digits = Math.floor(digits/n);
    }
    const {rowMatches,columnMatches} = client(probe);
    if (rowMatches.every(Boolean) && columnMatches.every(Boolean)) hits++;
  }
  assert.equal(hits,1);
  const path = lanes.filter(l => l.direction);
  for (const lane of path.slice(0,-1)) {
    assert(!shift(lane).error);
    assert(!state.stageClear);
  }
  const final = path.at(-1);
  // Jump over a winning intermediate offset. Only the landing counts.
  const jump = {...final, direction:final.direction === n-1 ? -2 : final.direction+1};
  assert(!shift(jump).error);
  assert(!state.stageClear);
  assert(!shift({...final,direction:-jump.direction}).error);
  assert(!state.stageClear);
  assert(shift(final).stageCleared);
  assert(shift(final).error);
  assert(solve('A',state.revision-1).error);
  assert(!solve('A').solved);
  assert(!solve('A').solved);
  assert.equal(state.floorIdx,floorIdx);
  assert(!state.completed && !state.stageClear.readyB);
  const result = solve('B');
  if (floorIdx === FLOORS.length-1) assert(result.solved && state.completed);
  else assert(result.floorCleared && state.floorIdx === floorIdx+1);
  assert(!state.stageClear && solve('B').error);
}

function checkDrama(st) {
  const [director,costume,props] = st.clues;
  const [second,third] = props.split('，第三幕');
  const totals = [0,0,0,0];
  const side = i => i < 2 ? '左' : '右';
  for (let i=0;i<64;i++) {
    const spots = [i>>4, (i>>2)%4, i%4];
    const people = spots.map((p,act) => st.scenes[act][p]);
    const rules = [
      director.includes(`在${side(spots[0])}半邊，第三幕在${side(spots[2])}半邊`),
      costume.includes(`是${people[0].badge}徽章，第二幕是${people[1].badge}徽章`),
      second.includes(people[1].prop) && third.includes(people[2].prop),
    ];
    for (let j=0;j<4;j++) if (rules.every((hit,k) => hit || k+1===j)) totals[j]++;
    const route = people.map(person => person.actor);
    const copy = structuredClone(st);
    const result = act(copy,'submit',{route});
    if (rules.every(Boolean)) {
      assert(result.solved);
      assert.deepEqual(client(copy).verifiedRoute,route);
    } else assert(result.wrongSubmit && !client(copy).verifiedRoute);
  }
  assert.deepEqual(totals,[1,4,4,4]);
}

function checkLock(st) {
  assert(!client(st).verifiedCode && !client(st).answer);
  assert(act(st,'submit',{code:'12'}).error);
  assert.equal(st.retriesUsed,0);
  const code = st.answer === '000' ? '001' : '000';
  assert(act(st,'submit',{code}).wrongSubmit);
  assert(!client(st).verifiedCode);
  const reroll = act(structuredClone(st),'submit',{code});
  assert(reroll.rerolled && reroll.nextState.variantId !== st.variantId);
  assert.equal(create(st.type,null,{variantIndex:reroll.variantIndex}).variantId,reroll.nextState.variantId);
  assert(act(st,'submit',{code:st.answer}).solved);
  assert.equal(client(st).verifiedCode,st.answer);
}

FLOORS.forEach(checkStars);
for (const [type,check] of [['curtain-call',checkDrama],['symbol-lock',checkLock]]) {
  for (let variantIndex=0; variantIndex<count(type); variantIndex++) check(create(type,null,{variantIndex}));
  console.log(type,count(type),'variants OK');
}
console.log('Star chart: all arrangements, multi-cell shifts, floor locks and high fives OK');
