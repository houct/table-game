'use strict';

const assert = require('node:assert/strict');
const {
  createMinigameState: create, getClientMinigameState: client,
  getMinigameVariantCount: count, handleMinigameAction: act,
} = require('../minigames');

function checkChange(previous, result) {
  assert(result.rerolled);
  const { nextState, variantIndex } = result;
  assert.notEqual(nextState.variantId, previous.variantId);
  assert.deepEqual(nextState.clues, create(previous.type, null, { variantIndex }).clues);
}

// Enumerate all complete walks first. A forced bend must never count as one
// of the two clues, even if there is exactly one winning walk.
function checkBridges(st) {
  const cell = ([r, c]) => r * 6 + c;
  const visited = new Set(st.obs.map(cell));
  const stack = [], walks = [];
  function crossing(pos) {
    const id = cell(pos), i = stack.indexOf(id);
    const compass = { '-6':'N', 6:'S', '-1':'W', 1:'E' };
    return [stack[i-1], stack[i+1]].map(n => compass[n-id]).sort().join('');
  }
  function visit(id) {
    if (visited.has(id)) return;
    visited.add(id);
    stack.push(id);
    if (id === cell(st.end)) {
      if (visited.size === 36) {
        const path = stack.map(n => [Math.floor(n/6), n%6]);
        const solved = act(structuredClone(st), 'submit', { path }).solved;
        walks.push({ path, solved, directions:[crossing(st.b1Pos), crossing(st.b2Pos)] });
      }
    } else {
      if (id >= 6) visit(id-6);
      if (id < 30) visit(id+6);
      if (id%6) visit(id-1);
      if (id%6 < 5) visit(id+1);
    }
    stack.pop();
    visited.delete(id);
  }
  visit(cell(st.start));
  const wins = walks.filter(w => w.solved);
  assert.equal(wins.length, 1, st.variantId);
  const [win] = wins;
  const counts = win.directions.map((dir,i) => walks.filter(w => w.directions[i] === dir).length);
  assert(counts.every(n => n > 1 && n < walks.length), 'Both bridge clues must narrow the search');
  assert(!client(st).verifiedPath);
  const wrong = walks.find(w => !w.solved);
  const retry = structuredClone(st);
  assert(act(retry, 'submit', wrong).wrongSubmit);
  checkChange(retry, act(retry, 'submit', wrong));
  assert(act(st, 'submit', win).solved);
  assert.deepEqual(client(st).verifiedPath, win.path);
  console.log(st.variantId, walks.length, 'walks, single-clue counts', counts, 'one solution');
}

function checkFerry(st) {
  const start = structuredClone(st);
  function cross(state, crew) {
    const before = state.tripsLeft;
    for (const spiritId of crew) assert(!act(state, 'board', { spiritId }).error);
    const result = act(state, 'sail');
    assert(!result.error);
    assert.deepEqual([...state.left, ...state.right, ...state.boat].sort(), ['E','F','G','W']);
    if (!result.hitTrap) {
      assert.equal(state.tripsLeft, before-1);
      assert(!state.boat.length);
    }
    return result;
  }
  let solutions = 0;
  function explore(state) {
    const shore = state.boatSide === 'L' ? state.left : state.right;
    for (let i=0; i<shore.length; i++) {
      for (let j=i; j<shore.length; j++) {
        const next = structuredClone(state);
        const result = cross(next, [...new Set([shore[i],shore[j]])]);
        if (result.solved) {
          assert.equal(next.tripsLeft, 0);
          solutions++;
        } else if (!result.hitTrap) explore(next);
      }
    }
  }
  explore(st);
  assert.equal(solutions, 2);
  const violation = cross(st, [st.left[0]]);
  assert(violation.hitTrap && st.tripsLeft === 7 && st.safetyLeft === 1);
  act(st, 'reset');
  assert.equal(st.safetyLeft, 1);
  assert.deepEqual(st.left, start.left);
  assert(cross(st, [st.left[0]]).hitTrap);
  checkChange(st, act(st, 'reset'));
  console.log(st.variantId, 'two seven-trip itineraries');
}

// Translate the four spoken clues for each room plan into independent
// predicates, then compare the single arrangement they imply with the server.
const vertical = (a,b) => Math.abs(a-b) === 4;
const floor = (a,b) => (a<4) === (b<4);
const right = (a,b) => floor(a,b) && a === b+1;
const adjacent = (a,b) => right(a,b) || right(b,a);
const apart = (a,b) => floor(a,b) && !adjacent(a,b);
const upperEdge = a => a===0 || a===3;
const lowerEdge = a => a===4 || a===7;
const middle = a => a===5 || a===6;
const ids = ['pika','char','squi','bulb','eeve','jigg','psyd','snor'];
const conditions = [
  (p,c,s,b,e,j,d,n) => [
    middle(n) && e===n-4, vertical(c,s) && lowerEdge(s),
    upperEdge(p) && vertical(p,b) && adjacent(p,e), apart(j,p) && right(d,n),
  ],
  (p,c,s,b,e,j,d,n) => [
    lowerEdge(c) && j===c-4, middle(n) && vertical(p,n) && !adjacent(p,j),
    vertical(b,s) && right(b,j), !floor(e,d) && upperEdge(e) && floor(d,c),
  ],
  (p,c,s,b,e,j,d,n) => [
    lowerEdge(n) && e===n-4, vertical(s,b) && upperEdge(b),
    middle(d) && p===d-4 && right(p,e), vertical(c,j) && apart(c,e),
  ],
  (p,c,s,b,e,j,d,n) => [
    middle(c) && j===c-4, vertical(s,d) && right(j,s),
    upperEdge(p) && n>=4 && apart(n,c), vertical(e,b) && (e===1 || e===2) && e%4!==n%4,
  ],
  (p,c,s,b,e,j,d,n) => [
    upperEdge(b) && vertical(e,b), vertical(c,n) && middle(n) && right(n,e),
    !floor(c,s) && apart(s,e), upperEdge(j) && vertical(p,j) && d!==7,
  ],
  (p,c,s,b,e,j,d,n) => [
    vertical(p,c) && upperEdge(c), vertical(e,j) && right(j,p),
    middle(n) && s===n-4 && !adjacent(s,c), !floor(b,d) && lowerEdge(b) && adjacent(b,n),
  ],
];

function checkInn(st,i) {
  const plans = [], omitted = [0,0,0,0];
  function assign(plan, free) {
    if (free.length) {
      for (const room of free) assign([...plan,room],free.filter(n => n!==room));
      return;
    }
    const results = conditions[i](...plan);
    if (results.every(Boolean)) plans.push(plan);
    for (let j=0; j<4; j++) if (results.every((ok,k) => ok || k===j)) omitted[j]++;
  }
  assign([],ids.map((_,i) => i));
  assert.equal(plans.length, 1);
  assert(omitted.every(n => n>1));
  const [plan] = plans;
  plan.forEach((roomIdx,k) => act(st, 'place', { roomIdx, pokeId:ids[k] }));
  const correct = client(st).rooms.slice();
  act(st, 'place', { roomIdx:plan[1], pokeId:ids[0] });
  assert.equal(st.rooms[plan[0]], ids[1]);
  assert(act(st, 'submit').wrongSubmit);
  checkChange(st, act(structuredClone(st), 'submit'));
  act(st, 'place', { roomIdx:plan[0], pokeId:ids[0] });
  assert.deepEqual(st.rooms, correct);
  assert(act(st, 'submit').solved);
  console.log(st.variantId, 'one assignment, counts with one clue omitted', omitted);
}

for (const [type, check] of Object.entries({
  'bridge-path':checkBridges, 'river-crossing':checkFerry, 'dorm-assign':checkInn,
})) {
  for (let i=0; i<count(type); i++) check(create(type,null,{variantIndex:i}),i);
}
