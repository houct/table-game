// Run against a fresh loopback server. No active games or browser sessions are used.
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {setTimeout:delay} = require('node:timers/promises');
const net = require('node:net');
const {io} = require('socket.io-client');
const RoomSync = require('../public/room-sync');
const exchange = require('../clue-exchange');

async function waitFor(check) {
  for (let i=0;i<250;i++) {
    if (check()) return;
    await delay(20);
  }
  throw Error('Timed out waiting for '+check);
}
async function ok(client,event,data={}) {
  const result = await client.timeout(4000).emitWithAck(event,data);
  assert(!result.error,event+': '+result.error);
  return result;
}
async function reject(client,event,data={}) {
  const result = await client.timeout(4000).emitWithAck(event,data);
  assert(result.error,event+' should have been rejected');
}

async function timers() {
  const room = {status:'playing',startedAt:Date.now()};
  let ended = 0;
  exchange.schedule(room,room.startedAt+5,()=>ended++);
  exchange.schedule(room,room.startedAt+40,()=>ended++);
  assert.equal(exchange.stage(room,room.startedAt+20).remainingMs,20);
  assert.equal(exchange.stage(room,room.startedAt+40),null);
  await delay(90);
  assert.equal(ended,1);
  assert.equal(room.exchangeUntil,0);
  const a = {hand:['a'],online:true}, b = {hand:['b','c'],online:true};
  Object.assign(room,{players:[a,b],clueCalls:new Map(),cardProgress:{},runtimeClues:{
    a:[{id:'self',targetCode:'a'}], b:[{id:'x',targetCode:'a'}], c:[{id:'y',targetCode:'a'}],
  }});
  let count = 0;
  function notify(holder,payload) {
    assert.equal(holder,b);
    assert.deepEqual(payload.ids,['x','y']);
    count++;
  }
  assert.ok(exchange.request(room,a,'a',notify,0).ok);
  assert.equal(exchange.request(room,a,'a',notify,29999).wait,1);
  assert.ok(exchange.request(room,a,'a',notify,30000).ok);
  assert.equal(count,2);
}

async function main() {
  await timers();
  const probe = net.createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const port = probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const app = spawn(process.execPath,['server.js'],{
    env:{...process.env,PORT:String(port)},cwd:require('node:path').join(__dirname,'..'),
    windowsHide:true,stdio:['ignore','pipe','inherit'],
  });
  const clients = [];
  function client() {
    const c = io('http://127.0.0.1:'+port,{transports:['websocket'],forceNew:true,auth:{syncVersion:RoomSync.version}});
    clients.push(c);
    c.calls = [];
    RoomSync.bind(c,'room',s=>c.state=s);
    RoomSync.bind(c,'board',s=>c.board=s);
    c.on('room:clueCall',m=>c.calls.push(m));
    return c;
  }
  try {
    await once(app.stdout,'data');
    const gm=client(), a=client(), b=client(), observer=client(), screen=client();
    const {roomId} = await ok(gm,'room:create',{playerName:'GM',gmMode:true,deckId:'minigame-lab'});
    const {playerToken} = await ok(a,'room:join',{roomId,playerName:'A'});
    await ok(b,'room:join',{roomId,playerName:'B'});
    await ok(observer,'room:join',{roomId,playerName:'C'});
    await ok(screen,'board:join',{roomId});
    await ok(gm,'room:selectCards',{cardCodes:['MG39','MG40']});
    await waitFor(()=>a.state && b.state);
    const deal = {dealMode:'manual',manualAssignments:{MG39:a.state.me.id,MG40:b.state.me.id}};
    await reject(gm,'room:setDealConfig',{exchangeSeconds:-1});
    await reject(b,'room:setDealConfig',{exchangeSeconds:0});
    await ok(gm,'game:start',{...deal,countdown:true});
    await waitFor(()=>a.state.party.exchange && screen.board?.party.exchange);
    const {startedAt} = a.state;
    assert.equal(a.state.party.exchange.durationMs,60000);
    assert.equal(a.state.myCards[0].minigameState,null);
    assert.equal(screen.board.party.exchange.durationMs,60000);
    assert(!JSON.stringify(screen.board).includes('clue_MG'));
    const payload={cardCode:'MG39'};
    const action={cardCode:'MG40',action:'togglePolarity',payload:{}};
    await reject(a,'game:requestClue',payload);
    await delay(3750);
    await reject(b,'game:minigameAction',action);
    await reject(a,'game:submitAnswer',payload);
    await reject(gm,'gm:forceSolve',payload);
    await reject(gm,'gm:live',{action:'show',code:'MG39'});
    await reject(a,'room:exchange',{startedAt,action:'end'});
    await reject(gm,'room:exchange',{startedAt:startedAt-1,action:'end'});
    await ok(gm,'room:exchange',{startedAt,action:'extend'});
    await waitFor(()=>screen.board.party.exchange.durationMs===90000);
    await reject(observer,'game:requestClue',payload);
    await reject(gm,'game:requestClue',payload);
    assert.deepEqual(await ok(a,'game:requestClue',payload),{ok:true,wait:30000});
    await waitFor(()=>b.calls.length);
    assert.deepEqual(b.calls[0].ids,['clue_MG39_0']);
    assert.deepEqual(Object.keys(b.calls[0]).sort(),['dealRevision','ids','startedAt','wait']);
    await reject(a,'game:requestClue',payload);
    assert.equal(b.calls.length,1);
    for (const c of [a,observer,gm,screen]) assert.equal(c.calls.length,0);
    a.disconnect();
    const back=client();
    await ok(back,'room:join',{roomId,playerToken,playerName:'A',resumeOnly:true});
    await waitFor(()=>back.state?.party.exchange);
    assert(back.state.party.exchange.remainingMs<90000);
    assert(back.state.myCards[0].callMs>0);
    assert.equal(back.state.myCards[0].receivedClues.length,0);
    await reject(back,'game:requestClue',payload);
    await ok(gm,'room:exchange',{startedAt,action:'end'});
    await waitFor(()=>!back.state.party.exchange && !screen.board.party.exchange);
    assert.ok(back.state.myCards[0].minigameState);
    await ok(b,'game:minigameAction',action);
    await reject(gm,'room:exchange',{startedAt,action:'extend'});
    await ok(gm,'room:redistributeAll');
    await waitFor(()=>back.state.dealRevision===1);
    assert([back,b,observer].every(c=>c.state.myCards.every(card=>!card.callMs)));
    await ok(gm,'game:returnLobby');
    await ok(gm,'room:setDealConfig',{exchangeSeconds:0});
    await ok(gm,'game:start',deal);
    await waitFor(()=>back.state.startedAt && back.state.startedAt!==startedAt);
    assert(!back.state.party.exchange);
    await ok(back,'game:requestClue',payload);
    await ok(gm,'gm:forceSolve',payload);
    await reject(back,'game:requestClue',payload);
    console.log('Exchange deadlines, lobby controls, private calls, cooldown, reconnect, skip and redeal OK');
  } finally {
    for (const c of clients) c.disconnect();
    app.kill();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
