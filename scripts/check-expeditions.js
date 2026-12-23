const assert=require('node:assert/strict');
const engine=require('../minigames');
const {preparePokemonCards,getDevelopmentMissions,getDevelopmentSelection}=require('../pokemon-deck');
const decks=preparePokemonCards(require('../puzzles/minigame-lab.json').cards);
const missions=getDevelopmentMissions(decks.development);
const keys=['twin-cube','deep-dive','twin-water','clockwork','crystal-mine','lost-gallery',
  'forbidden-alchemy','energy-cores','silent-symphony'];
function* moves(type,f){
  function* plans(A,B){
    yield ['A','plan',{plan:A}];yield ['B','plan',{plan:B}];
    yield ['B','confirm'];yield ['A','confirm'];
  }
  switch(type){
    case 'twin-cube':
      for(const dir of f.solution)yield ['LR'.includes(dir)?'A':'B','turn',{dir}];
      break;
    case 'deep-dive':
      for(const [dir,deep,keys] of f.solution)yield* plans({dir,deep:!!deep},
        Object.fromEntries(['boost','sonar','light','float'].map(k=>[k,keys.includes(k[0])])));
      break;
    case 'twin-water':
      for(const [gate,turbine,fields,returnFlow] of f.solution)yield* plans({gate,turbine},{fields,returnFlow});
      break;
    case 'clockwork':{
      const [main,sub,loop]=f.solution;
      yield ['A','write',{main,sub,loop}];
      for(const cmd of main.replaceAll('P',sub).repeat(loop))yield ['A','step'];
      break;
    }
    case 'crystal-mine':
      for(const index of f.mines)yield ['A','mark',{index,mark:1}];
      yield ['A','extract'];break;
    case 'lost-gallery':
      for(const [slot,tile] of f.solution.entries()){
        if(f.near.includes(tile))yield ['A','zoom',{tile}];
        yield ['A','place',{tile,slot}];
      }
      yield ['A','shine'];break;
    case 'forbidden-alchemy':
      yield* plans({tape:f.solution[0]},{tape:f.solution[1]});break;
    case 'energy-cores':
      for(const [i,n] of f.solution.entries())yield [i%2?'B':'A','tune',{n}];break;
    case 'silent-symphony':
      yield* plans({line:f.pitch},{line:f.beat});break;
    case 'moon-circus':
      for(const [seat,actor] of f.solution.entries())yield ['A','place',{actor,seat}];
      yield ['A','perform'];yield ['A','finishShow'];break;
  }
}

// The challenge counter must match a shortest path. Neither role alone
// should be able to solve a cube even with unlimited flips.
function cubeDistance(f,dirs){
  const {home,turn}=require('../public/cube-geometry');
  const q=[{axes:home,cells:f.start,d:0}],seen=new Set();
  for(const {axes,cells,d} of q){
    const key=[...axes,...cells].join(',');
    if(seen.has(key))continue;
    seen.add(key);
    if(cells.every((c,i)=>c===f.goals[i]))return d;
    for(const dir of dirs){
      const next=turn({axes,cells,walls:f.walls},dir);
      assert.ok(next.cells[0]!==next.cells[1]);
      assert.ok(next.cells.every(n=>n>=0&&n<96&&!f.walls.includes(n)));
      q.push({cells:next.cells,axes:next.axes,d:d+1});
    }
  }
  return Infinity;
}

// Solve only from public neighboring digits and the two survey notes.
// Stop after a second solution since all that matters is uniqueness.
function mineCount(cells,f,lines){
  const indices=cells.flatMap((c,i)=>c.neighbors?[]:[i]);
  const checks=cells.filter(c=>c.neighbors).map(c=>[c.neighbors,c.value]);
  checks.push([indices,f.mines.length]);
  for(const axis of lines){
    const totals=axis==='r'?f.rows:f.cols;
    for(const [k,target] of totals.entries()){
      const ids=indices.filter(i=>cells[i][axis]===k);
      assert.equal(ids.filter(i=>f.mines.includes(i)).length,target);
      checks.push([ids,target]);
    }
  }
  const relevant=indices.map(i=>checks.filter(([ids])=>ids.includes(i)));
  const bound=new Map(checks.map(c=>[c,c[0].filter(i=>indices.includes(i)).length]));
  let count=0;
  function visit(k){
    if(k===indices.length){count++;return;}
    const active=relevant[k];
    for(const v of [0,1]){
      for(const c of active){bound.set(c,bound.get(c)-1);c[1]-=v;}
      if(active.every(c=>c[1]>=0&&c[1]<=bound.get(c)))visit(k+1);
      for(const c of active){bound.set(c,bound.get(c)+1);c[1]+=v;}
      if(count>1)return;
    }
  }
  visit(0);
  return count;
}

function check(type){
  const g=require('../'+type);
  const card=decks.development.find(c=>c.minigame===type);
  const linked=!!card.linkedGroup;
  const draft=missions.find(m=>m.code===card.code);
  const released=decks.official.filter(c=>c.minigame===type);
  if(type==='deep-dive'){
    assert.deepEqual(released.map(c=>c.twinRole),['A','B']);
    assert(!draft);
  }else{
    assert.equal(released.length,0);
    assert.equal(getDevelopmentSelection(decks.development,draft).length,linked?2:3);
  }
  const st=engine.createMinigameState(type);
  assert.equal(engine.getMinigameVariantCount(type),3);
  const act=(role,op,data={})=>engine.handleMinigameAction(st,op,{role,floorIdx:st.floorIdx,revision:st.revision,
    version:st.versions?.[role],...data});
  function reject(...args){
    const old=structuredClone(st);
    assert.ok(act(...args).error,type+' should reject '+args);
    assert.deepEqual(st,old);
  }
  reject('A','nextFloor');
  if(linked){
    reject('C','restart');reject('A','restart',{revision:-1});
    act('A','restart');act('B','restart');
    assert.equal(st.resetBy,null);
    if(st.versions){
      reject('B','plan',{plan:{}});reject('A','confirm',{version:0});
      const v=st.versions.B;
      act('A','confirm');reject('A','plan',{plan:st.plans.A});
      assert.ok(!act('B','plan',{version:v,plan:st.plans.B}).error);
      act('A','confirm');
    }
  }
  if(type==='twin-cube'){
    reject('A','turn',{dir:'U'});reject('B','turn',{dir:'R'});
    const original=st.cells.slice();act('A','turn',{dir:'R'});reject('B','undo');act('A','undo');
    assert.deepEqual(st.cells,original);
  }
  if(type==='clockwork'){
    reject('A','write',{main:'FFFFFFFFF',sub:'',loop:1});reject('A','write',{main:'P',sub:'P',loop:2});
    reject('A','step');
  }
  if(type==='crystal-mine'){
    reject('A','extract');reject('A','mark',{index:g.FLOORS[0].digits[0],mark:1});
  }
  if(type==='lost-gallery')reject('A','shine');
  if(type==='energy-cores'){
    reject('B','tune',{n:1});reject('A','tune',{n:0});
    act('A','tune',{n:1});act('A','undo');assert.ok(st.dials.flat().every(n=>n===0));
  }
  if(type==='forbidden-alchemy'){
    reject('A','plan',{plan:{tape:'SSSSSSS'}});
    assert.match(g.simulate(g.FLOORS[0],['SX','SX']).message,/相撞/);
    assert.match(g.simulate(g.FLOORS[0],['SX','-T']).message,/空/);
  }
  if(type==='deep-dive'){
    reject('B','plan',{plan:{boost:true,sonar:true,light:true,float:true}});
    act('A','plan',{plan:{dir:'D',deep:false}});act('A','confirm');act('B','confirm');
    assert.equal(st.turn,0);
  }
  if(type==='twin-water'){
    for(const step of [...moves(type,g.FLOORS[0])].slice(0,4))act(...step);
    assert.equal(st.day,1);act('A','undo');act('B','undo');assert.equal(st.day,0);
    assert.deepEqual([st.pond,st.power,st.lake],[0,0,5]);
  }
  for(const [index,floor] of g.FLOORS.entries()){
    assert.equal(st.floorIdx,index);
    assert.ok(engine.getMinigameAnswerSummary(st));
    const view=engine.getClientMinigameState(st,'A');
    assert.ok(!view.solution&&!view.mines&&!view.history);
    if(type==='twin-cube'){
      assert.equal(cubeDistance(floor,'LRUD'),floor.solution.length);
      assert.equal(cubeDistance(floor,'LR'),Infinity);
      assert.equal(cubeDistance(floor,'UD'),Infinity);
    }
    if(type==='crystal-mine'){
      assert.equal(mineCount(view.cells,floor,'rq'),1);
      for(const axis of 'rq')assert.equal(mineCount(view.cells,floor,axis),2);
      for(const [i,totals] of [floor.rows,floor.cols].entries()){
        assert.ok(card.requiredClues[i].includes(totals.join('、')));
      }
    }
    if(view.manuals){
      assert.deepEqual(Object.keys(view.manuals),['A']);
      assert.deepEqual(Object.keys(engine.getClientMinigameState(st,'B').manuals),['B']);
      assert.deepEqual(engine.getClientMinigameState(st,'spectator').manuals,{});
    }
    for(const step of moves(type,floor)){
      const res=act(...step);
      assert.ok(!res.error,type+': '+res.error);
      if(st.stageClear||st.completed)break;
    }
    assert.ok(st.stageClear||st.completed,type+' '+index+': '+JSON.stringify(st));
    if(index===2){assert.ok(st.completed);reject('A','reset');break;}
    if(linked){
      act('A','readyNext');act('A','readyNext');assert.equal(st.floorIdx,index);act('B','readyNext');
    }else act('A','nextFloor');
  }
  console.log(type,'3/3');
}

if(require.main===module)keys.forEach(check);
module.exports={keys,moves};
