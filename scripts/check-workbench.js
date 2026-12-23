'use strict';

const assert = require('node:assert/strict');
const {
  createMinigameState: create, getClientMinigameState: client, handleMinigameAction: act,
  getMinigameVariantCount: count, getMinigameAnswerSummary: answer,
} = require('../minigames');

const lab = 'chemistry-lab';
for (let i = 0; i < count(lab); i++) {
  const st = create(lab, null, { variantIndex: i });
  const add = (vesselId, reagentId) => act(st, 'pourReagent', { vesselId, reagentId });
  const test = vesselId => act(st, 'testPh', { vesselId });
  const transfer = fromId => act(st, 'pourBeaker', { fromId, toId: 'finalFlask' });
  assert(!('targetReqDesc' in client(st)));
  assert(test('beakerA').error);
  assert(act(st, 'reset').error);
  const first = ['A', 'A', 'B', 'A'][i];
  add('beakerA', first);
  assert.equal(st.vessels.beakerA.label, '無色單液');
  test('beakerA');
  add('beakerA', 'E');
  assert.equal(client(st).lastPhTest, null);
  test('beakerA');
  act(st, 'clearVessel', { vesselId: 'beakerA' });
  assert.equal(client(st).lastPhTest, null);
  assert.equal(st.safetyLeft, 3);

  // Follow the teacher's answer using the shuffled labels visible on the bottles.
  const pairs = [...answer(st).matchAll(/（(.) → (.)）/gu)];
  assert.equal(pairs.length, 2);
  for (const [idx, vesselId] of ['beakerA', 'beakerB'].entries()) {
    for (const label of pairs[idx].slice(1)) {
      const { id } = st.reagents.find(r => r.label === label);
      assert(!add(vesselId, id).hitTrap);
    }
    const vessel = client(st).vessels[vesselId];
    assert(!('ph' in vessel));
    assert.doesNotMatch(vessel.label, /酸性|鹼性/);
    test(vesselId);
    assert.equal(client(st).lastPhTest.ph, (idx === 0) === (i < 2) ? 'ACID' : 'BASE');
    assert.equal(transfer(vesselId).solved, idx === 1);
    assert.equal(client(st).lastPhTest, null);
  }
  assert.equal(st.safetyLeft, 3);
  const retry = create(lab, null, { variantIndex: i });
  for (let n = 2; n >= 0; n--) {
    assert(act(retry, 'pourReagent', { vesselId: 'beakerB', reagentId: 'DBAC'[i] }).hitTrap);
    assert.equal(retry.safetyLeft, n);
    assert.deepEqual(retry.vessels.beakerB.items, []);
  }
  const { nextState: next, variantIndex } = act(retry, 'reset');
  assert.equal(next.safetyLeft, 3);
  assert.notEqual(next.variantId, retry.variantId);
  assert.equal(create(lab, null, { variantIndex }).variantId, next.variantId);
}

const water = 'water-jugs';
for (let i = 0; i < count(water); i++) {
  const st = create(water, null, { variantIndex: i });
  assert(!('targetAmt' in client(st)));
  assert(act(st, 'pour', { from: 1, to: 0 }).error);
  assert.equal(st.poursUsed, 0);
  const steps = answer(st).split('解：')[1].split('、');
  for (const step of steps) {
    const [from, to] = step.split('→').map(s => '大中小'.indexOf(s));
    const moved = Math.min(st.amounts[from], st.caps[to] - st.amounts[to]);
    assert.deepEqual(act(st, 'pour', { from, to }).poured, { from, to, moved });
    assert.deepEqual(client(st).lastPour, { from, to, moved });
    assert.equal(st.amounts.reduce((a, b) => a + b), st.caps[0]);
  }
  assert.equal(st.poursUsed, steps.length);
  assert(act(st, 'submit').solved);
  act(st, 'reset');
  assert.deepEqual(st.amounts, [st.caps[0], 0, 0]);
  assert.equal(st.poursUsed, 0);
  assert.equal(st.lastPour, null);
  assert(act(st, 'submit').wrongSubmit);
  const { nextState, variantIndex } = act(st, 'reroll');
  assert.notEqual(nextState.variantId, st.variantId);
  assert.equal(create(water, null, { variantIndex }).variantId, nextState.variantId);
}

const dial = create('dial-lock', null, { digits: 4, answers: ['0123'] });
assert(!('answers' in client(dial)));
assert(act(dial, 'submit', { code: '123' }).error);
const near = act(dial, 'submit', { code: '0124' });
assert(near.wrongSubmit);
assert.deepEqual(near, act(dial, 'submit', { code: '9999' }));
assert(act(dial, 'submit', { code: '0123' }).solved);
console.log(`Workbench OK: ${count(lab)} recipes, ${count(water)} jug puzzles and combination lock`);
