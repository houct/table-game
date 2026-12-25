// Replay each deal with both owners through the same actions used by the room.
const assert=require('node:assert/strict');
const games=require('../workshop-missions');
const R=require('../public/workshop-rules');
const move=(dir,role='A')=>({role,op:'move',dir});
const slides=code=>Array.from(code,key=>move(R.directions['URDL'.indexOf(key)]));
const plank=(index,at,turn=1)=>({role:'B',op:'place',index,at,turn});
function delivery(i,goal){
  if(i===0)return [plank(0,22),plank(1,24),...slides('RRR'),plank(0,26,0),...slides('RRR')];
  if(i===1){
    const up=goal[0]===13;
    return [plank(0,23),plank(1,25),...slides('RRRRR'),plank(0,up?32:18),...slides(up?'DRUU':'URDD')];
  }
  const route=[];
  for(const [j,dock] of goal.entries()){
    const y=j?5:2,up=dock<8*y;
    route.push(plank(0,8*y+2),plank(1,8*y+6,up?2:3),...slides('RRRRRR'),...slides(up?'DRU':'URD'));
    if(!j)route.push(...slides('LLLLLLLDDD'));
  }
  return route;
}
function raid(i,goal){
  const route=['R→RRRRRLLLLLL',
    'ddd↑RRddd→RRRR'+(goal===13?'UUDD':'DDUU')+'L→Luuu↑LLLL',
    'rr→dlldddddd→uuuuuuurr↓RRRRRRR'+(goal===39?'DU→':'DDD→UUU')+'LLdlldd↑dddd→LLLLL'][i];
  return Array.from(route,key=>{
    const toss='↑→↓←'.indexOf(key);
    if(toss>=0)return {role:'B',op:'toss',dir:R.directions[toss]};
    return move(R.directions['URDL'.indexOf(key.toUpperCase())],key===key.toUpperCase()?'A':'B');
  });
}
function spray(i,goal){
  const f=games[2].FLOORS[i];
  const order=f.recipes[f.options.findIndex(opt=>String(opt.goal)===String(goal))];
  return Array.from(order,k=>{
    if('LR'.includes(k))return {op:'turn',role:'A',turn:k==='L'?-1:1};
    if('HCO-'.includes(k))return {op:'mask',role:'A',index:'HCO'.indexOf(k)};
    return {op:'spray',role:'B',index:Number(k)};
  });
}
const routes={'borrow-floor':delivery,'sleepy-dog':raid,'spray-studio':spray};
module.exports=routes;
function run(game,s,{op,...p}){
  return game.handleAction(s,op,{revision:s.revision,floorIdx:s.floorIdx,...p});
}
function reject(game,s,p){
  const before=structuredClone(s);
  assert(run(game,s,p).error,JSON.stringify(p));
  assert.deepEqual(s,before);
}
function check(){
  let deals=0;
  for(const g of games){
    for(const [i,f] of g.FLOORS.entries()){
      assert.equal(new Set(f.options.map(o=>String(o.goal))).size,f.options.length);
      for(const [j,opt] of f.options.entries()){
        const plans=[0,0,0];
        plans[i]=j;
        const s=g.createState(i,0,{plans});
        assert.deepEqual(s.goal,opt.goal);
        const clues=structuredClone(s.clues);
        assert.deepEqual(clues.map(c=>c.forRole),['A','B']);
        if(i)assert.deepEqual(clues[i-1],opt.clue);
        for(const viewer of [{role:'A'},{role:'B'},{}]){
          const board=g.clientState(s,viewer);
          for(const key of ['clues','plans','history','solution'])assert(!(key in board));
          assert.equal('goal'in board,!i);
        }
        for(const role of ['A','B'])run(g,s,{role,op:'restart'});
        assert.deepEqual(s.clues,clues);
        assert.deepEqual(s.goal,opt.goal);
        const route=routes[g.TYPE](i,opt.goal);
        reject(g,s,{...route[0],revision:s.revision-1});
        let result;
        for(const cmd of route){
          assert(!s.stageClear&&!s.completed);
          if(g.TYPE==='borrow-floor'||cmd.op!=='move')reject(g,s,{...cmd,role:cmd.role==='A'?'B':'A'});
          result=run(g,s,cmd);
          assert(!result.error,JSON.stringify([g.TYPE,i,j,cmd,result]));
          assert(s.caught==null);
        }
        if(i<2){
          assert(result.stageCleared);
          for(const role of ['A','B'])run(g,s,{role,op:'readyNext'});
          assert.equal(s.floorIdx,i+1);
          assert.deepEqual(s.clues,clues);
        }else assert(result.solved);
        deals++;
      }
    }
  }
  const [floor,dog,paint]=games,s=floor.createState(1);
  reject(floor,s,plank(0,22));
  reject(floor,s,plank(0,26));
  reject(floor,s,plank(1,NaN));
  run(floor,s,plank(0,23));
  reject(floor,s,plank(1,24));
  run(floor,s,move('right'));
  reject(floor,s,plank(0,2));
  run(floor,s,move('right'));
  reject(floor,s,plank(0,2));
  reject(floor,s,{role:'B',op:'undo'});
  run(floor,s,{role:'A',op:'undo'});
  assert.equal(s.walker,22);
  for(let i=0;i<3;i++){
    const t=dog.createState(i);
    const seen=new Set([t.home]);
    for(const id of seen)for(const dir of R.directions){
      const u={...t,mouse:id};
      const result=run(dog,u,move(dir));
      if(!result.error)seen.add(u.mouse);
    }
    assert(t.cabinets.every(c=>!seen.has(c)),'mouse alone can loot');
  }
  const d=dog.createState();
  for(const cmd of slides('RR'))run(dog,d,cmd);
  assert(d.caught!==null&&d.mouse===d.home&&!d.cheese);
  const p=paint.createState();
  reject(paint,p,{role:'A',op:'mask',index:2});
  reject(paint,p,{role:'B',op:'spray',index:3});
  console.log('Workshop games OK:',deals,'verified deals across 9 floors, permissions, private clues, retries and both high fives');
}
if(require.main===module)check();
