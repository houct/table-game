const assert = require('node:assert/strict');
const {createMinigameState, handleMinigameAction, getClientMinigameState,
  getMinigameAnswerSummary, getMinigameVariantCount} = require('../minigames');
const {FLOORS, advance} = require('../duck-home');

const start = variantIndex => createMinigameState('duck-home', null, {variantIndex});
const view = st => getClientMinigameState(st, 'A');
const call = (st,role,op,data={}) => handleMinigameAction(st,op,{
  role, revision:st.revision, floorIdx:st.floorIdx, ...data,
});
function ok(st, role, op, data) {
  const result = call(st,role,op,data);
  assert(!result.error, result.error);
  return result;
}
function reject(st,role,op,data) {
  const before = structuredClone(st);
  assert(call(st,role,op,data).error);
  assert.deepEqual(st,before);
}
function inputs(command) {
  if (command === '救') return ['A','B'].map(role => ({role,op:'rescue'}));
  return [{role:/[←→]/.test(command)?'A':'B',op:'move',command}];
}

// Enumerate all reachable positions with no step cap. Collapse same-colour
// permutations, but count every shortest instruction sequence to each position.
function enumerate(level, maxHits=Infinity, rescueFirst=false) {
  const floor = FLOORS[level];
  const initial = start(level).position;
  if (rescueFirst) initial.stuck = false;
  const commands = [...floor.moves.keys(),'救'];
  const yellow = [], blue = [];
  floor.ducks.forEach((color,i) => (color==='Y'?yellow:blue).push(i));
  const sort = (a,b) => a-b;
  const key = (p,hits) => {
    let id = (Number.isFinite(maxHits) ? hits*4 : 0) + Number(p.stuck) + 2*Number(p.latched);
    for (const group of [yellow,blue]) {
      for (const i of group.map(k=>p.cells[k]).sort(sort)) id=id*64+i+1;
    }
    return id;
  };
  const queue = [{pos:initial,hits:0,d:rescueFirst?1:0,count:1}];
  const seen = new Map([[key(initial,0),queue[0]]]);
  let win;
  for (const current of queue) {
    const {pos,hits,d,count} = current;
    if (pos.cells.every(i=>i<0)) {
      if (!win) win=current;
      else if (win.d===d) win.count+=count;
      continue;
    }
    for (const command of commands) {
      const step = advance(floor,pos,command);
      if (!step) continue;
      const h = hits+Number(!!step.bumper);
      if (h>maxHits) continue;
      const id = key(step.position,h);
      const prior = seen.get(id);
      if (prior) {
        if (prior.d===d+1) prior.count+=count;
      } else {
        const next={pos:step.position,hits:h,d:d+1,count,prev:current,command};
        seen.set(id,next);
        queue.push(next);
      }
    }
  }
  const route=[];
  for (let cur=win;cur?.prev;cur=cur.prev) route.push(cur.command);
  return {states:seen.size, min:win?.d, ways:win?.count || 0, route:route.reverse().join(' ')};
}

function checkBoards() {
  for (const [level,floor] of FLOORS.entries()) {
    const z=enumerate(level);
    console.log(level+1+'F',z);
    assert.equal(z.states,[988,54093,60954][level]);
    assert.equal(z.min,[11,20,28][level]);
    assert.equal(z.min,floor.limit);
    assert.equal(z.ways,1);
    assert.equal(z.route,floor.answer);
  }
  assert.equal(enumerate(2,0).ways,0);
  assert.equal(enumerate(2,1).ways,0);
  assert.equal(enumerate(2,2).min,28);
  assert.equal(enumerate(2,Infinity,true).ways,0);
  console.log('3F requires two effective collisions, even without the step cap.');
}

function checkPlay() {
  const st=start(0);
  assert.equal(getMinigameVariantCount('duck-home'),3);
  for (const [level,floor] of FLOORS.entries()) {
    assert.equal(st.floorIdx,level);
    assert(getMinigameAnswerSummary(st).includes(floor.answer));
    assert(!('history' in view(st)) && !('answer' in view(st)));
    for (const [i,command] of floor.answer.split(' ').entries()) {
      for (const {role,op} of inputs(command)) {
        if (op==='move') reject(st,role==='A'?'B':'A',op,{command});
        const r=ok(st,role,op,{command});
        if (op==='rescue' && role==='A') {
          assert(view(st).stuck);
          assert.equal(view(st).steps,i);
        } else assert.equal(view(st).steps,i+1);
        assert.equal(r.solved,level===2 && i===27);
      }
      const v=view(st);
      if (level===1 && i===8) assert.deepEqual(v.cells,[6,14,8,20]);
      if (level===2) {
        assert.equal(v.open,i>=1);
        assert.equal(v.latched,i>=3);
        assert.equal(v.stuck,i<2);
      }
    }
    assert(view(st).cells.every(i=>i===-1));
    reject(st,'A','undo');
    if (level<2) {
      ok(st,'A','readyNext'); ok(st,'A','readyNext');
      assert.equal(st.floorIdx,level);
      assert(ok(st,'B','readyNext').floorCleared);
      assert.equal(view(st).steps,0);
    }
  }
  assert(st.completed);
  const s=start(2);
  const move = () => ok(s,'B','move',{command:'a↓'});
  for (const command of ['a←','z↓','a↓x','救',null,{},1]) reject(s,'B','move',{command});
  reject(s,'A','move',{command:'3→'});
  reject(s,'B','move',{command:'a↓',revision:1});
  reject(s,'B','move',{command:'a↓',floorIdx:0});
  ok(s,'A','rescue'); ok(s,'A','rescue');
  assert.equal(s.vote,null);
  ok(s,'A','rescue'); move();
  assert.equal(s.vote,null);
  move();
  ok(s,'A','rescue'); ok(s,'B','rescue');
  assert(!view(s).stuck && view(s).open);
  ok(s,'B','move',{command:'a↑'});
  assert(!view(s).open);
  for(let i=0;i<2;i++){ok(s,'A','undo');ok(s,'B','undo');}
  assert.equal(view(s).steps,2);
  assert(view(s).open && view(s).stuck);
  ok(s,'B','undo'); ok(s,'A','restart');
  assert.equal(s.vote,null);
  ok(s,'B','restart');
  assert.equal(s.floorIdx,2);
  assert.deepEqual(s.position,start(2).position);
  assert.equal(view(s).steps,0);
  const capped=start(0);
  reject(capped,'A','rescue');
  for(let i=0;i<11;i++)ok(capped,'B','move',{command:i%2?'e↓':'e↑'});
  reject(capped,'B','move',{command:'e↓'});
  ok(capped,'B','undo'); ok(capped,'A','undo');
  assert.equal(view(capped).steps,10);
  ok(capped,'B','move',{command:'e↑'});
  console.log('Duck Home: roles, step refunds, votes, collision, gate, restart and high fives OK.');
}
if (require.main===module) {
  checkPlay();
  checkBoards();
}
module.exports = FLOORS.map(f=>f.answer.split(' ').flatMap(inputs));
