const assert = require('node:assert/strict');
const { createMinigameState, getMinigameVariantCount, handleMinigameAction } = require('../minigames');

// Count physical beam paths only. Turning an unused mirror doesn't change the path.
function enumerate(state, visibleOnly = false) {
  const paths = new Set();
  const settings = new Set();
  for (let n = 0; n < 3 ** state.mirrors.length; n++) {
    state.mirrors.forEach((mirror, i) => { mirror.state = Math.floor(n / 3 ** i) % 3; });
    state.energyLeft = state.maxEnergy;
    const result = handleMinigameAction(state, 'fire');
    const { gemMixed, segments } = state.lastTrace;
    const hitBoth = Object.keys(gemMixed).length === 2;
    if (visibleOnly ? hitBoth : result.solved) {
      paths.add(JSON.stringify(segments));
      settings.add(n);
    }
  }
  return { paths, settings };
}

assert.equal(getMinigameVariantCount('laser-array'), 4);
for (let variantIndex = 0; variantIndex < 4; variantIndex++) {
  const state = createMinigameState('laser-array', null, { variantIndex });
  const visible = enumerate({ ...state, walls: [], filters: [], splitters: [] }, true);
  const actual = enumerate(state);
  assert.ok(visible.paths.size > 1);
  assert.equal(actual.paths.size, 1);
  for (const n of actual.settings) assert.ok(!visible.settings.has(n));
  assert.ok(enumerate({ ...state, walls: [] }).paths.size > 1);
  assert.ok(enumerate({ ...state, filters: [] }).paths.size > 1);
  assert.equal(enumerate({ ...state, splitters: [] }).paths.size, 0);
  console.log(state.variantId, visible.paths.size, 'apparent paths, 1 distinct solution');
}
