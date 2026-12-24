'use strict';

const assert = require('node:assert/strict');
const { createMinigameState:create, getClientMinigameState:client,
  handleMinigameAction:act, getMinigameAnswerSummary:summary } = require('../minigames');

function checkScale() {
  const now = Date.now;
  let time = now();
  Date.now = () => time;
  try {
    const st = create('balance-scale');
    const submit = (s=st,coin=s.fakeCoin) => act(s,'submit',{coin});
    assert(submit().error);
    act(st,'start');
    const start = time;
    assert.equal(client(st).answerWaitMs,60000);
    time += 60000;
    act(st,'start');
    assert.equal(client(st).answerWaitMs,0);
    assert(submit().error);
    for (const [left,right] of [[[],[]],[[1],[]],[[1,2],[3]],[[2],[2]],[[1,1],[2,3]],
      [[1],[0]],[[1.5],[3]],[[10],[2]]]) {
      assert(act(st,'weigh',{left,right}).error);
    }
    assert.equal(st.weighsUsed,0);
    assert(!act(st,'weigh',{left:[1],right:[2]}).error);
    assert(submit().error);
    assert.equal(st.history.length,1);
    const reset = act(st,'reset').nextState;
    assert.equal(reset.answerAvailableAt,start+120000);
    assert.equal(reset.weighsUsed,0);

    // Exercise all 18 arrangements and both independent admission checks.
    for (const fakeDir of ['heavier','lighter']) for (let fakeCoin=1;fakeCoin<=9;fakeCoin++) {
      const round = {...create('balance-scale'),fakeCoin,fakeDir};
      assert(summary(round).includes(fakeDir==='heavier'?'較重':'較輕'));
      act(round,'start');
      function weigh(left,right,unused) {
        const {result} = act(round,'weigh',{left,right});
        if (result==='balanced') return unused;
        return (result==='left-heavy')===(fakeDir==='heavier') ? left : right;
      }
      const [a,b,c] = weigh([1,2,3],[4,5,6],[7,8,9]);
      const [guess] = weigh([a],[b],[c]);
      assert.equal(guess,fakeCoin);
      assert(act(round,'weigh',{left:[4],right:[5]}).error);
      time += 59999;
      assert(submit(round).error);
      assert(!client(round).verifiedCoin);
      time++;
      const wrong = submit(structuredClone(round),fakeCoin%9+1);
      assert(wrong.rerolled && wrong.wrongSubmit);
      assert.equal(client(wrong.nextState).answerWaitMs,60000);
      assert.deepEqual(wrong.nextState.history,[]);
      assert.notEqual(wrong.nextState.fakeCoin,fakeCoin);
      assert.equal(wrong.nextState.fakeDir,fakeDir);
      assert.deepEqual(reset.clues,st.clues);
      assert(submit(round,guess).solved);
      assert.equal(client(round).verifiedCoin,guess);
    }
  } finally {
    Date.now = now;
  }
  console.log('Scale: 18 placements, equal pans, 60 s AND two weighings, retry and reset OK');
}

function checkTower() {
  for (let start=0;start<3;start++) for (let target=0;target<3;target++) {
    if (start===target) continue;
    const st = {...create('hanoi-tower'),startIdx:start,targetIdx:target};
    act(st,'reset');
    for (let i=0;i<31;i++) {
      const result = act(st,'move',i%2 ? {from:target,to:start} : {from:start,to:target});
      assert.equal(!!result.hitTrap,i===30);
    }
    assert(client(st).exhausted);
    assert(act(st,'move',{from:target,to:start}).error);
    act(st,'reset');
    assert(!client(st).exhausted);
    function solve(n,from,to,spare) {
      if (n>1) solve(n-1,from,spare,to);
      const result = act(st,'move',{from,to});
      assert.equal(result.solved,st.moves===31);
      if (n>1) solve(n-1,spare,to,from);
    }
    solve(5,start,target,3-start-target);
    assert.equal(st.moves,31);
    assert(!client(st).exhausted);
  }
  console.log('Tower: all six routes, 31-step limit and reset OK');
}

function checkReplay() {
  for (let variantIndex=0;variantIndex<4;variantIndex++) {
    const st = create('laser-array',null,{variantIndex});
    const {r,c} = st.mirrors[0];
    act(st,'toggleMirror',{r,c});
    const snapshot = st.mirrors.map(m=>m.state);
    assert(act(st,'fire').hitTrap);
    act(st,'clearMirrors');
    const seen = client(st);
    assert(seen.traceStale);
    assert.deepEqual(seen.lastTrace.mirrorStates,snapshot);
    assert.equal(seen.energyLeft,2);
    assert(!seen.splitters && !seen.filters && !seen.walls);
    assert(seen.gems.every(g=>!g.required));
    assert(!act(st,'reset').rerolled);
    assert.equal(st.energyLeft,3);
    assert.deepEqual(client(st).lastTrace,seen.lastTrace);
  }
  console.log('Laser: previous shot retains mirror settings independently of edits OK');
}

checkScale();
checkTower();
checkReplay();
