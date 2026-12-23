'use strict';
const assert = require('node:assert/strict');
const {
  createMinigameState: create, getClientMinigameState: client,
  getMinigameVariantCount: count, handleMinigameAction: act,
} = require('../minigames');

function verifyReroll(st, result) {
  assert(result.rerolled);
  assert.notEqual(result.nextState.variantId, st.variantId);
  assert.equal(create(st.type, null, { variantIndex:result.variantIndex }).variantId, result.nextState.variantId);
}

function checkRunes(st) {
  const colors = { 紅:'R', 藍:'B', 綠:'G', 黃:'Y' };
  const symbols = { 電:'bolt', 火:'flame', 水:'drop', 草:'leaf' };
  const rows = st.clues[0].match(/[紅藍綠黃]/g);
  const cols = st.clues[1].match(/[電火水草]/g);
  const goal = rows.map(r => cols.map(c => colors[r] + '_' + symbols[c]));
  assert.deepEqual([...st.board.flat().filter(Boolean), st.missingTile].sort(), goal.flat().sort());
  assert(!('clues' in client(st)) && !('initialBoard' in client(st)));
  const hole = st.board.flat().indexOf(null);
  const r = Math.floor(hole / 4), c = hole % 4;
  assert(act(st, 'slide', {r:3-r,c:3-c}).blocked);
  assert.equal(st.moves, 0);
  for (const target of [{r,c:3-c}, {r:3-r,c}]) {
    assert(act(st, 'slide', target).moved);
    assert.equal(st.board[target.r][target.c], null);
    assert(act(st, 'slide', {r,c}).moved);
    assert.deepEqual(st.board, st.initialBoard);
  }
  act(st,'reset');
  assert.equal(st.moves, 0);
  st.board = goal.map(line => line.map(tile => tile === st.missingTile ? null : tile));
  const corner = st.board.flat().indexOf(null);
  const end = { r:Math.floor(corner/4), c:corner%4 };
  act(st,'slide',{ r:end.r, c:3-end.c });
  assert(act(st,'insert').wrongSubmit);
  act(st,'slide',end);
  assert(act(st,'insert').solved);
  assert.deepEqual(st.board, goal);
  verifyReroll(st, act(st,'reroll'));
}

function checkMaze(st) {
  for (const field of ['traps','keyPos','forbiddenDir','clues']) assert(!(field in client(st)));
  const move = (state, dir) => act(state, 'move', {dir});
  assert(move(st,'left').hitWall);
  assert.equal(st.retriesUsed, 0);
  const queue = [st], seen = new Set();
  let won, trapped;
  for (const state of queue) {
    const id = [state.pos,state.hasKey,state.consecutiveDir].join(':');
    if (seen.has(id)) continue;
    seen.add(id);
    for (const dir of ['up','right','down','left']) {
      const next = structuredClone(state);
      const result = move(next,dir);
      if (result.hitWall) continue;
      if (result.hitTrap) {
        trapped = next;
        assert.deepEqual(next.pos, st.start);
        assert(!next.hasKey && !next.lastKeyAt);
        assert.equal(next.retriesUsed,1);
        assert(next.lastTrapEvent.at);
      } else if (result.solved) won = next;
      else queue.push(next);
    }
  }
  assert(won?.hasKey && won.lastKeyAt && trapped);
  assert.deepEqual(won.pos, st.exit);
  for (const state of [won,trapped]) {
    act(state,'reset');
    assert.deepEqual(state.pos,st.start);
    assert(!state.hasKey && !state.lastTrapEvent && !state.lastKeyAt);
  }
  for (let i=0; i<=st.maxRetries; i++) {
    const dir = st.forbiddenDir;
    const first = move(st,dir);
    const result = first.hitTrap ? first : move(st,dir);
    assert(result.hitTrap);
    if (i === st.maxRetries) verifyReroll(st, result);
  }
}

// Enumerate exact covers of the 25 cells, ignoring rotations that occupy identical cells.
function packLayouts(items) {
  const choices = items.map(({id,turns}) => {
    const options = new Map();
    turns.forEach((shape, turn) => {
      for (let r=0; r<5; r++) for (let c=0; c<5; c++) {
        if (shape.some(([y,x]) => y+r >= 5 || x+c >= 5)) continue;
        const cells = shape.map(([y,x]) => (r+y)*5+c+x);
        const mask = cells.reduce((bits,i) => bits | (1 << i),0);
        options.set(mask, { mask, cells, place:{id,r,c,turn} });
      }
    });
    return [...options.values()];
  });
  const layouts = [];
  function search(mask, layout) {
    if (layout.length === items.length) return layouts.push(layout);
    for (const option of choices[layout.length]) {
      if (!(option.mask & mask)) search(mask | option.mask, [...layout,option]);
    }
  }
  search(0,[]);
  return layouts;
}

const layouts = packLayouts(client(create('backpack-pack')).items);
function checkPack(st) {
  const edges = { 左:i=>i%5===0, 右:i=>i%5===4, 上:i=>i<5, 下:i=>i>=20 };
  const opposite = { 左:'右', 右:'左', 上:'下', 下:'上' };
  const edge = st.clues[0].match(/[左右上下]邊/)[0][0];
  const adjacent = (a,b) => a.cells.some(i => b.cells.some(j =>
    Math.abs(i%5-j%5) + Math.abs(Math.floor(i/5)-Math.floor(j/5)) === 1));
  const matches = layouts.filter(([bottle,stove,tent,mat]) =>
    bottle.cells.some(edges[edge]) && mat.cells.some(edges[opposite[edge]]) &&
    adjacent(stove,bottle) && !adjacent(stove,tent) && adjacent(tent,mat) === !st.clues[2].includes('不能'));
  assert.equal(matches.length,1,st.variantId);
  assert(act(st,'submit').error);
  const fill = layout => layout.forEach(({place}) => assert(!act(st,'place',place).error));
  fill(layouts.find(l=>l !== matches[0]));
  assert(act(st,'submit').wrongSubmit);
  const changed = act(structuredClone(st),'submit');
  assert(changed.rerolled && changed.replacedState.variantId !== st.variantId);
  act(st,'clear');
  fill(matches[0]);
  assert(act(st,'submit').solved);
}

for (const [type, check] of Object.entries({
  'rune-fifteen': checkRunes, 'blind-maze': checkMaze, 'backpack-pack': checkPack,
})) {
  for (let variantIndex=0; variantIndex<count(type); variantIndex++) check(create(type,null,{variantIndex}));
  console.log(type, count(type), 'variants OK');
}
