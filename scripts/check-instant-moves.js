// Deterministic slow-network check: one broadcast precedes each delayed ack.
const assert = require('node:assert/strict');
const moves = require('../public/instant-moves');
const games = require('../minigames');

function session(type) {
  const raw=games.createMinigameState(type,null,{variantIndex:0});
  const read=()=>structuredClone(games.getClientMinigameState(raw,'A'));
  const control={classList:{toggle(){}}};
  const slot={
    setAttribute(){},removeAttribute(){},
    querySelector(){return null;},
    querySelectorAll:selector=>selector.includes('[data-confirm]')?[control]:[],
  };
  const requests=[];
  const request=(op,p,ack)=>requests.push({op,p,ack});
  const paint=(view,send)=>Object.assign(slot,{view,send});
  const broadcast=state=>moves.render(slot,state,request,null,paint);
  const initial=read();
  broadcast(initial);
  const send=(op,p={})=>slot.send(op,{floorIdx:slot.view.floorIdx,revision:slot.view.revision,...p});
  const act=(op,p)=>games.handleMinigameAction(raw,op,p);
  function accept() {
    const {op,p,ack}=requests.shift();
    const result=act(op,p);
    assert(!result.error,type+' '+op+' '+result.error);
    const clientState=read();
    broadcast(clientState);
    ack({clientState});
    broadcast(clientState);
  }
  return {raw,slot,control,requests,initial,read,send,accept,act,broadcast};
}

const cases={
  'borrow-floor':[
    ['place',{role:'B',index:0,at:22,turn:1}],['move',{role:'A',dir:'right'}],
    ['place',{role:'B',index:1,at:24,turn:1}],
  ],
  'sleepy-dog':[
    ['toss',{role:'B',dir:'right'}],['move',{role:'A',dir:'right'}],['move',{role:'A',dir:'right'}],
  ],
  'spray-studio':[
    ['spray',{role:'B',index:1}],['mask',{role:'A',index:0}],['spray',{role:'B',index:2}],
  ],
  'moving-day':[
    ['move',{role:'A',dir:'left'}],['move',{role:'A',dir:'left'}],
    ['turn',{role:'B',end:1,turn:1}],
  ],
  'suntrail':[
    ['walk',{role:'A',dir:'up'}],['walk',{role:'A',dir:'right'}],
    ['sun',{role:'B',dir:'up',low:false}],
  ],
  'sandwich-flip':[
    ['flip',{from:0,to:1}],['flip',{from:1,to:3}],['undo',{}],
  ],
  'dorm-assign':[
    ['place',{pokeId:'pika',roomIdx:0}],['place',{pokeId:'char',roomIdx:1}],
    ['place',{pokeId:'pika',roomIdx:1}],['remove',{roomIdx:1}],['clear'],
  ],
  'moon-circus':[
    ['place',{actor:'hare',seat:0}],['place',{actor:'cat',seat:1}],
    ['place',{actor:'cat',seat:0}],['place',{actor:'cat',seat:-1}],['reset'],
  ],
  'lost-gallery':[
    ['place',{tile:0,slot:0}],['place',{tile:1,slot:1}],['place',{tile:1,slot:0}],
    ['zoom',{tile:0}],['place',{tile:0,slot:-1}],['reset'],
  ],
  'river-crossing':[['board',{spiritId:'E'}],['board',{spiritId:'F'}],['board',{spiritId:'E'}]],
  'water-jugs':[['pour',{from:0,to:1}],['pour',{from:1,to:2}],['pour',{from:2,to:0}]],
  'parallel-mosaic':[
    ['placePiece',{role:'A',id:'A',x:1,y:0,turn:0}],
    ['placePiece',{role:'A',id:'B',x:0,y:1,turn:0}],['returnPiece',{role:'A',id:'A'}],
  ],
  'seal-boundary':[
    ['placeStamp',{role:'B',id:'sun-0',coord:'A2'}],['placeStamp',{role:'B',id:'moon-0',coord:'D2'}],
    ['etch',{role:'A',edges:['B1-C1','B2-C2'],draw:true}],
    ['placeStamp',{role:'B',id:'sun-0',coord:null}],['clearStamps',{role:'B'}],['clearWalls',{role:'A'}],
  ],
};
for (const [type,commands] of Object.entries(cases)) {
  const s=session(type);
  const reference=session(type);
  for (const [op,p] of commands) {
    s.send(op,p);
    const res=reference.act(op,s.requests.at(-1).p);
    assert(!res.error,res.error);
    assert.deepEqual(s.slot.view,reference.read(),type+' '+op+' immediate');
    assert.deepEqual(s.initial,s.read(),type+' source mutated');
  }
  const count=s.requests.length;
  assert.equal(count,commands.length);
  assert(s.control.inert);
  s.send('submit');
  assert.equal(s.requests.length,count,'no early judgement');
  while (s.requests.length) {
    s.accept();
    assert.deepEqual(s.slot.view,reference.read(),type+' late ack');
  }
  assert(!s.control.inert);
  const failed=session(type);
  failed.send(...commands[0]);
  failed.requests.shift().ack({error:'操作逾時'});
  assert.deepEqual(failed.slot.view,failed.initial,type+' rollback');
  assert(!failed.control.inert);
  failed.send(...commands[0]);
  moves.dispose(failed.slot);
  failed.broadcast(failed.read());
  failed.requests.shift().ack({clientState:s.read()});
  assert.deepEqual(failed.slot.view,failed.initial,type+' reopened slot');
  console.log(type,'rapid edits, rollback, reopen OK');
}

// A competing claim may land while the local fragment is still translucent.
const mosaic=session('parallel-mosaic');
mosaic.send(...cases['parallel-mosaic'][0]);
const rival=mosaic.act('placePiece',{floorIdx:0,role:'B',id:'A',x:1,y:1,turn:0});
assert(!rival.error,rival.error);
mosaic.broadcast(mosaic.read());
assert.deepEqual(mosaic.slot.view,mosaic.read());
const claim=mosaic.requests.shift();
const conflict=mosaic.act(claim.op,claim.p);
assert.match(conflict.error,/已被取用/);
claim.ack(conflict);
assert.deepEqual(mosaic.slot.view,mosaic.read());
assert(!mosaic.control.inert);
assert.equal(moves.supports('chemistry-lab'),false);
assert.equal(moves.project({type:'chemistry-lab'},'pourReagent',{}),null);
console.log('Shared piece conflict and private chemistry results OK');
