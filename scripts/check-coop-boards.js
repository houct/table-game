const assert = require('node:assert/strict');
const engine = require('../minigames');
const {moves} = require('./check-expeditions');
const dive = require('../deep-dive');

// Uppercase is A, lowercase is B. X performs the role's special action.
// Gear Vault uses A/B/C for clockwise, a/b/c for counterclockwise, udlr for B.
const routes = {
  'shadow-maze': ['UURRRDRRDdrrrdrruu', 'UULLDdlLLLullDll', 'UURRRdrrdurDRRrrDu'],
  'prism-relay': ['AABBb', 'AABBCCaabb', 'AABBCCDaabb'],
  'gear-vault': ['rAAdbdBruuudddlBBll','dadBuAArarudlAAdd','drabcuaurraddarauur'],
  'gravity-astrolabe': ['lUrDl','UrDrUl','UrDlUlDrD'],
  'magnet-twins': ['xXXxXuulxXuxXRRUd','LLdxXRRDDllDDDLLLLXLld','UrUUUURRRRrdrrXrDDluxXXxXRUdr'],
  'portal-box': ['DLDRRxxRllulurrlddrruu','xUuullurdlddrXXXuUURDLDRRuuurdldrrR','RxxxRXXRRRrldrdLuuUluurrddDDuuldldrrrrurddD'],
  'phase-bridge': ['UURRuRurUUuuURuRrrr','DLDdDDdlddDRULUULUuuLLuUuLlll','DlRUdLdDdrlUuRuRuRrDrRrdddDDDDdrRdr']
};
function* steps(type, floor) {
  if (type === 'deep-dive') return yield* moves(type, dive.FLOORS[floor]);
  for (const ch of routes[type][floor]) {
    const key = ch.toUpperCase(), role = key === ch ? 'A' : 'B';
    const dir = {U:'up',D:'down',L:'left',R:'right'}[key];
    if (type === 'prism-relay') {
      yield [role, 'toggleMirror', {mirrorIdx:'ABCD'.indexOf(key)}];
    } else if (type === 'gear-vault' && !dir) {
      yield ['A', 'rotate', {gearIdx:'ABC'.indexOf(key), dir:ch===key?'cw':'ccw'}];
    } else if (type === 'gravity-astrolabe') yield [role, 'tilt', {dir}];
    else if (dir) yield [role, 'move', {dir}];
    else yield [role, type === 'portal-box' ? 'rotate' : role === 'A' ? 'pulse' : 'togglePolarity'];
  }
}
function check(type) {
  const st = engine.createMinigameState(type, null, {variantIndex:0});
  const act = (role, action, data) => {
    const r = engine.handleMinigameAction(st, action, {
      floorIdx:st.floorIdx, revision:st.revision || 0, version:st.versions?.[role], role, ...data
    });
    assert.ok(!r.error, type + ' ' + action + ' ' + r.error);
    return r;
  };
  if (type === 'magnet-twins' || type === 'portal-box') {
    const reject = (op,data) => assert.ok(engine.handleMinigameAction(st,op,data).error);
    if (type === 'magnet-twins') {
      reject('pulse',{role:'B'});
      reject('togglePolarity',{role:'A'});
    }
    reject('move',{role:'C',dir:'up'});
    reject('move',{role:'A',dir:'up',floorIdx:1});
    const [r, op, args] = steps(type,0).next().value;
    const original = JSON.stringify([st.posA, st.posB, st.polarityB, st.boxes]);
    act('B','restart');
    assert.equal(st.resetBy,'B');
    act('B','restart');
    assert.equal(st.resetBy,null);
    act('A','restart');
    act(r,op,args);
    assert.equal(st.resetBy,null);
    assert.notEqual(JSON.stringify([st.posA, st.posB, st.polarityB, st.boxes]), original);
    act('B','restart');
    reject('reset',{role:'A', revision:st.revision-1});
    assert.equal(st.resetBy,'B');
    act('A','restart');
    assert.equal(st.resetBy,null);
    assert.equal(JSON.stringify([st.posA, st.posB, st.polarityB, st.boxes]), original);
  }
  for (let i=0; i<3; i++) {
    assert.equal(st.floorIdx,i);
    if (type === 'gear-vault') {
      assert.ok(engine.handleMinigameAction(st,'rotate',{role:'B',gearIdx:0,dir:'cw'}).error);
      assert.ok(engine.handleMinigameAction(st,'move',{role:'A',dir:'up'}).error);
    }
    if (type === 'gravity-astrolabe') {
      assert.ok(engine.handleMinigameAction(st,'tilt',{role:'A',dir:'right'}).error);
      assert.ok(engine.handleMinigameAction(st,'tilt',{role:'B',dir:'down'}).error);
    }
    let result;
    for (const step of steps(type,i)) {
      result = act(...step);
      if (type === 'shadow-maze') assert.equal(st.safetyLeft, 3);
      if (type === 'prism-relay') {
        for (const [room, other] of [[st.segsA, st.segsB], [st.segsB, st.segsA]]) {
          for (const beam of room) {
            assert.ok(Number.isFinite(beam.distance));
            if (beam.x2 !== -.5 && beam.x2 !== st.gridSize - .5) continue;
            const inlet = beam.x2 === -.5 ? st.gridSize - .5 : -.5;
            assert.ok(other.some(s => s.x1 === inlet && s.y1 === beam.y2 &&
              s.color === beam.color && s.distance === beam.distance + .5));
          }
        }
      }
      if (type === 'gear-vault' && step[1] === 'rotate') {
        assert.equal(st.lastRotated.length,st.clutchActive || !st.meshes.length ? 1 : st.gears.length);
        const turn = new Map(st.lastRotated.map(r=>[r.idx,r.dir]));
        assert.equal(turn.get(step[2].gearIdx),step[2].dir === 'cw' ? 1 : -1);
        if (!st.clutchActive) for (const [a,b] of st.meshes) assert.equal(turn.get(a),-turn.get(b));
      }
      assert.ok(!st.lastEvent?.blocked, st.lastEvent?.reason);
      if (type === 'deep-dive' && step[1] === 'confirm' && step[0] === 'A' && !st.stageClear && !result.solved) {
        assert.equal(st.plans.A.deep,st.deep);
        assert.equal(dive.cost(st.plans.B),1);
      }
    }
    if (['gear-vault','gravity-astrolabe','phase-bridge'].includes(type)) {
      assert.equal(st.steps,routes[type][i].length);
    }
    if (i===2) {
      assert.equal(result.solved,true);
      if (['magnet-twins','portal-box','deep-dive'].includes(type)) assert.equal(st.completed,true);
    } else {
      assert.ok(st.stageClear,type);
      act('A','readyNext');
      assert.equal(st.floorIdx,i);
      assert.ok(st.stageClear.readyA && !st.stageClear.readyB);
      act('B','readyNext');
      assert.ok(!st.stageClear);
    }
  }
  console.log(type,'3/3');
}
const types = [...Object.keys(routes), 'deep-dive'];
if (require.main === module) types.forEach(check);
module.exports = {types,steps};
