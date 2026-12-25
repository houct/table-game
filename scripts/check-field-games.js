const assert = require('node:assert/strict');
const moving = require('../moving-day');
const trail = require('../suntrail');
const kitchen = require('../sandwich-flip');
const {adjacent,sandwich}=require('../public/field-rules');
const deck = require('../puzzles/minigame-lab.json');
const {preparePokemonCards,getDevelopmentMissions,getDevelopmentSelection} = require('../pokemon-deck');

const {official,development} = preparePokemonCards(deck.cards);
const drafts = getDevelopmentMissions(development);
const movers=official.filter(c=>c.minigame===moving.TYPE);
assert.deepEqual(movers.map(c=>[c.code,c.twinRole,c.fixedCharacter]),[
  ['MG84','A','風速狗'],['MG85','B','急凍鳥'],
]);
assert(movers.every(c=>c.linkedGroup==='moving-day-1'&&c.releaseStatus==='released'));
assert(!drafts.some(m=>m.cardCodes.some(code=>movers.some(c=>c.code===code))));
const cook=official.find(c=>c.minigame===kitchen.TYPE);
assert.deepEqual([cook.code,cook.cardNumber,cook.fixedCharacter,cook.releaseStatus],['MG86','12','閃電鳥','released']);
assert(!drafts.some(m=>m.code===cook.code));
assert(!official.some(c=>c.minigame===trail.TYPE));
const entry=drafts.find(m=>m.code==='MG87');
assert.deepEqual(entry.cardCodes,['MG87','MG88']);
assert.deepEqual(getDevelopmentSelection(development,entry),entry.cardCodes);
assert(development.filter(c=>entry.cardCodes.includes(c.code)).every(c=>c.minigame===trail.TYPE));
function act(game,state,op,data={}){
  return game.handleAction(state,op,{floorIdx:state.floorIdx,revision:state.revision,...data});
}
function reject(game,state,op,data){
  const before=structuredClone(state);
  assert(act(game,state,op,data).error,op);
  assert.deepEqual(state,before);
}
function solve(game,initial,allowed=()=>true){
  const options=[];
  for(const dir of ['up','left','right','down']){
    options.push([game===moving?'move':'walk',{role:'A',dir}]);
    if(game===trail)for(const low of [false,true])options.push(['sun',{role:'B',dir,low}]);
  }
  if(game===moving)for(const end of [0,1])for(const turn of [-1,1])options.push(['turn',{role:'B',end,turn}]);
  const seen=new Set();
  const queue=[[initial,[]]];
  for(const [st,path] of queue){
    for(const [op,p] of options){
      const next={...st};
      if(st.pillars)next.pillars=[...st.pillars];
      const result=act(game,next,op,p);
      if(result.error||!allowed(st,next,op,p))continue;
      const key=JSON.stringify(next.seats||[next.pos,next.pillars,next.sun,next.low]);
      if(seen.has(key))continue;
      seen.add(key);
      const plan=[...path,[op,p]];
      if(result.solved||result.stageCleared)return plan;
      queue.push([next,plan]);
    }
  }
  return null;
}

const deals=moving.FLOORS[1].options.flatMap((_,i)=>moving.FLOORS[2].options.map((_,j)=>[0,i,j]));
assert.equal(deals.length,9);
for(const f of moving.FLOORS.slice(1)){
  assert.equal(new Set(f.options.map(o=>JSON.stringify(o.goal))).size,3);
  assert.equal(new Set(f.options.map(o=>o.clue.imageUrl)).size,3);
}
const headings=f=>new Set(f.options.map(({goal})=>goal.at(-1).map((x,i)=>x-goal.at(-3)[i]).join()));
assert.equal(headings(moving.FLOORS[1]).size,1);
assert(headings(moving.FLOORS[2]).size>1);
for(const plans of [...deals,null]){
  const game=plans?moving:trail;
  const state=game.createState(0,0,plans?{plans}:undefined);
  const opening=state.clues;
  const lengths=[];
  for(let n=0;n<3;n++){
    assert.equal(state.floorIdx,n);
    assert(!game.clientState(state,'A').solution);
    const plan=solve(game,state);
    assert(plan,game.TYPE+' '+n);
    lengths.push(plan.length);
    for(const role of ['A','B']){
      assert.equal(solve(game,state,(_a,_b,_op,p)=>p.role===role),null,'one role alone');
    }
    if(game===moving){
      assert.equal(state.seats.length,n+3);
      assert.equal(state.map.length,n===2?7:6);
      assert(plan.length>=[7,13,15][n]&&plan.length<=[7,13,18][n]);
      assert.deepEqual(state.plans,plans);
      assert.deepEqual(state.clues,opening);
      for(const role of ['A','B','spectator']){
        const view=moving.clientState(state,role);
        assert.equal('goal' in view,n===0);
        assert(!('plans' in view || 'clues' in view || 'solution' in view));
        if(n)assert.deepEqual(view,moving.clientState(moving.createState(n,state.revision,{plans:[0,0,0]}),role));
      }
      if(n){
        const clue=opening[n-1];
        assert.equal(clue.forRole,n===1?'A':'B');
        const svg=Buffer.from(clue.imageUrl.split(',')[1],'base64').toString();
        for(const [id,[x,y]] of [state.goal[0],state.goal.at(-1)].entries()){
          assert(svg.includes(`href="#pin${id}" x="${64*x+32}" y="${64*y+32}"`));
        }
      }
      const demo=moving.createState(n,0,state);
      const directions={'←':'left','→':'right','↑':'up','↓':'down'};
      const steps=moving.answerSummary(demo).split('從起點走 ')[1].split(' ');
      assert.equal(steps.length,plan.length,'teacher route is shortest');
      for(const step of steps){
        const result=directions[step]
          ?act(moving,demo,'move',{role:'A',dir:directions[step]})
          :act(moving,demo,'turn',{role:'B',end:step[0]==='●'?0:1,turn:step[1]==='順'?1:-1});
        assert(!result.error,result.error);
      }
      assert(demo.stageClear||demo.completed);
      assert.deepEqual(demo.seats,state.goal);
      if(n>0)for(const end of [0,1]){
        assert.equal(solve(game,state,(_a,_b,op,p)=>op!=='turn'||p.end===end),null,'must switch grip');
        assert.equal(solve(game,state,(_a,_b,op,p)=>op!=='turn'||p.turn===2*end-1),null,'must change turn direction');
      }
    }
    if(game===trail&&n>0){
      assert.equal(solve(game,state,(a,b)=>String(a.pillars)===String(b.pillars)),null,'must push');
      assert.equal(solve(game,state,(_a,b)=>!b.low),null,'must change altitude');
    }
    const [op,p]=plan[0];
    reject(game,state,op,{...p,revision:state.revision-1});
    reject(game,state,op,{...p,role:p.role==='A'?'B':'A'});
    const before=structuredClone(state);
    act(game,state,op,p);
    act(game,state,'restart',{role:'A'});
    assert.equal(state.resetBy,'A');
    act(game,state,'restart',{role:'B'});
    assert.deepEqual(state,{...before,revision:before.revision+3});
    for(const [name,args] of plan){
      reject(game,state,name,{...args,role:args.role==='A'?'B':'A'});
      const r=act(game,state,name,args);
      assert(!r.error,r.error);
    }
    if(n<2){
      for(const role of ['A','A','B'])act(game,state,'readyNext',{role});
      assert.equal(state.floorIdx,n+1);
    }
  }
  assert(state.completed);
  console.log(game.TYPE,'both roles required, shortest routes',lengths);
}

const sofa=moving.createState();
reject(moving,sofa,'move',{role:'A',dir:['up']});
reject(moving,sofa,'turn',{role:'B',end:1,turn:0});
reject(moving,sofa,'turn',{role:'B',end:2,turn:1});
// A corner of the long return sweeps OUTSIDE the square between its
// start and finish. The first wall touches it only during the rotation.
const geometry=require('../public/sofa-geometry');
const blank=Array(8).fill('........');
const long=geometry.layout(3,3,2,0);
const testWall=(x,y)=>{
  const map=[...blank];
  map[y]='.'.repeat(x)+'#'+'.'.repeat(7-x);
  return map;
};
const hitMap=testWall(2,2);
const finish=geometry.swing(blank,long,0,-1).seats;
for(const [x,y] of [...long,...finish])assert.equal(hitMap[y][x],'.');
const hit=geometry.swing(hitMap,long,0,-1);
assert.deepEqual(hit.wall,[2,2]);
assert(hit.angle<0&&hit.angle>-Math.PI/2);
const atWall={...sofa,seats:long,map:hitMap};
reject(moving,atWall,'turn',{role:'B',end:0,turn:-1});
// A pillar in the empty notch does not block turning away from it.
const notch=testWall(4,4);
assert.deepEqual(geometry.swing(notch,long,0,-1).seats,finish);
assert.deepEqual(geometry.swing(notch,long,0,1).wall,[4,4]);
assert.deepEqual(geometry.slide(notch,long,[1,0]).wall,[4,4]);
assert.deepEqual(geometry.swing(testWall(3,2),long,0,-1).wall,[3,2]);
assert(geometry.swing(blank,geometry.layout(0,0,1,0),1,1).wall);
for(let arm=0;arm<=2;arm++)for(let angle=0;angle<4;angle++){
  const start=geometry.layout(5,5,arm,angle);
  const room=Array(11).fill('.'.repeat(11));
  for(const end of [0,1])for(const dir of [-1,1]){
    const next=geometry.swing(room,start,end,dir).seats;
    assert.deepEqual(geometry.grip(next,end),geometry.grip(start,end));
    assert.deepEqual(geometry.swing(room,next,end,-dir).seats,start);
    assert(!geometry.fits(next,start));
  }
}
console.log('Sofa sweep, boundary, notch, slide and reversible grips OK');
const fox=trail.createState();
act(trail,fox,'sun',{role:'B',dir:'up',low:false});
for(const dir of ['up','right','right'])act(trail,fox,'walk',{role:'A',dir});
assert(fox.shade.includes(fox.pos));
reject(trail,fox,'sun',{role:'B',dir:'right',low:false});

// Enumerate all legal merges, keeping distinct opening moves as well as
// sequences. Each masked ticket must still allow BOTH orders without its clue.
function checkTicket(floor,clue,openings,count){
  const initial=kitchen.createState(floor);
  const {order,ticket}=kitchen.FLOORS[floor];
  const first=new Set(),matches=new Set();
  let wins=0;
  function visit({stacks,cols},opening){
    for(const [from,source] of stacks.entries())for(const [to,target] of stacks.entries()){
      if(!source||!target||!adjacent(from,to,cols))continue;
      const next={stacks:[...stacks],cols,history:[],ticket};
      const r=sandwich(next,'flip',{from,to});
      const start=opening||String(from)+to;
      if(!r.finished){
        if(!r.message)visit(next,start);
        continue;
      }
      const dish=next.stacks[to];
      if([...ticket].every((c,i)=>c==='?'||dish[i]===c))matches.add(dish);
      if(dish===order){wins++;first.add(start);}
    }
  }
  visit(initial);
  assert.deepEqual(first,new Set(openings));
  assert.equal(wins,count);
  assert.equal(matches.size,2);
  assert.deepEqual([...matches].filter(s=>s.includes(clue)),[order]);
  console.log(initial.floorTitle,first.size,'openings,',wins,'solutions, clue required');
}
checkTicket(1,'ct',['01','10'],2);
checkTicket(2,'em',['03','30','25'],8);
const s=kitchen.createState();
reject(kitchen,s,'flip',{from:1,to:2});
reject(kitchen,s,'flip',{from:0,to:3});
reject(kitchen,s,'flip',{from:0,to:1,revision:-1});
for(const [n,solution] of ['01 13 32','01 14 34 45 25','30 01 14 25 54 47 67'].entries()){
  assert.equal(s.floorIdx,n);
  const initial=kitchen.clientState(s);
  assert(!('order' in initial));
  if(n)assert.equal(initial.ticket.slice(2,4),'??');
  const moves=solution.split(' ').map(step=>({from:+step[0],to:+step[1]}));
  for(const p of moves){
    const old=[...s.stacks];
    assert(!act(kitchen,s,'flip',p).error);
    assert.equal(s.stacks[p.to],[...old[p.from]].reverse().join('')+old[p.to]);
    if(!s.completed&&!s.stageClear){
      reject(kitchen,s,'flip',p);
      act(kitchen,s,'undo');
      assert.deepEqual(s.stacks,old);
      act(kitchen,s,'flip',p);
    }
  }
  if(n<2)assert(act(kitchen,s,'nextFloor').floorCleared);
}
assert(s.completed);
const wrong=kitchen.createState();
for(const [from,to] of [[1,0],[0,2],[2,3]])act(kitchen,wrong,'flip',{from,to});
assert(wrong.notice&&!wrong.stageClear);
act(kitchen,wrong,'undo');
assert.equal(wrong.stacks.filter(Boolean).length,2);
act(kitchen,wrong,'reset');
assert.deepEqual(wrong.stacks,kitchen.createState().stacks);
console.log('Moving day and sandwich releases, suntrail draft, order, undo and hidden fillings OK');
