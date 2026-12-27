// Run with node scripts/check-bandwidth.js. No Render API or real billing data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const http = require('node:http');
const express = require('express');
const { Server } = require('socket.io');
const { io } = require('socket.io-client');
const { createMeter, install, botKey } = require('../monthly-traffic');

async function test() {
  const temp = fs.mkdtempSync(path.join(tmpdir(),'game-usage-'));
  const file = path.join(temp, 'meter.json');
  let instant = Date.parse('2026-12-31T23:59:55Z');
  const now = () => instant;
  let meter = createMeter({now,file});
  assert.equal(meter.read().limit,5e9);
  for (const level of [70,85,95,100]) {
    meter.add('http', level * 5e7 - meter.read().used - 1);
    assert(meter.read().level < level);
    meter.add('socket',1);
    assert.equal(meter.read().level,level);
  }
  const {month,id} = meter.read();
  for (const usedGB of [NaN,Infinity,-1,'4.25',null]) assert.equal(meter.calibrate({month,id,usedGB}),null);
  assert.equal(meter.calibrate({month,id,usedGB:4.25}).level,85);
  meter.add('http',125);
  meter.flush();
  meter = createMeter({now,file});
  assert.equal(meter.read().used,4250000125);
  instant += 5000;
  const fresh = meter.read();
  assert.equal(fresh.month,'2027-01');
  assert.equal(fresh.used,0);
  assert.equal(fresh.level,0);
  assert.notEqual(fresh.id,id);
  assert.equal(meter.calibrate({month,id,usedGB:4}),null);
  meter.flush();

  const app = express();
  const server = http.createServer(app);
  const sockets = new Server(server);
  process.env.BANDWIDTH_FILE = file;
  const usage = install(server,sockets,0);
  app.use(require('../public-assets').middleware);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const clients = [];
  try {
    const html = await (await fetch(url)).text();
    const visible = html.replace(/<template[\s\S]*?<\/template>/g,'');
    assert(!visible.includes('minigames-ui.js'));
    assert(!visible.includes('hanoi-scene.js'));
    assert(visible.includes('mission-assets.js'));
    const appUrl = visible.match(/src="(\/app\.js\?v=[^"]+)"/)[1];
    const images = new Set();
    for (const file of ['public/riverside.js','public/minigames-ui.js','public/style.css','public/stage.css',
                         'puzzles/minigame-lab.json','puzzles/oz-fairytale.json']) {
      const source = fs.readFileSync(path.join(__dirname,'..',file),'utf8');
      for (const name of source.match(/\/images\/[\w/-]+\.(?:webp|png|jpe?g)/g) || []) {
        assert(name.endsWith('.webp'), 'Stale image URL in ' + file + ' ' + name);
        images.add(name);
      }
    }
    const ferry = [...images].filter(name => name.startsWith('/images/rc/'));
    assert.equal(ferry.length,5);
    let ferryBytes = 0;
    for (const name of [...images,'/compass.svg','/expedition.mp3?v=1',appUrl]) {
      const before = usage.read().http;
      const res = await fetch(url+name, {headers:{'accept-encoding':'gzip'}, redirect:'error'});
      assert.equal(res.status,200,name);
      const body = Buffer.from(await res.arrayBuffer());
      if (images.has(name)) {
        assert.equal(res.headers.get('content-type'),'image/webp',name);
        assert.equal(body.toString('ascii',0,4),'RIFF',name);
        assert.equal(body.toString('ascii',8,12),'WEBP',name);
        if (ferry.includes(name)) ferryBytes += body.length;
      }
      assert.match(res.headers.get('cache-control'),/max-age=[1-9]/);
      if (name.includes('.js')) assert.equal(res.headers.get('content-encoding'),'gzip');
      const actual = Number(res.headers.get('content-length'));
      assert.equal(usage.read().http - before,actual);
      // Browser revalidation should carry no image or code payload.
      const status = await new Promise((resolve,reject) => {
        http.get(url+name,{headers:{'accept-encoding':'gzip','if-none-match':res.headers.get('etag')}},
          reply => { reply.resume(); resolve(reply.statusCode); }).on('error',reject);
      });
      assert.equal(status,304);
      assert.equal(usage.read().http - before,actual);
    }
    assert(ferryBytes < 300000, 'Check ferry image sizes');
    console.log(images.size, 'WebP assets OK, ferry bytes',ferryBytes);
    for (const old of ['/images/rc/grass.jpg','/images/props/whale-stele.png']) {
      const res = await fetch(url+old,{redirect:'manual'});
      assert.equal(res.status,302);
      assert.equal(res.headers.get('location'),old.replace(/\.[^.]+$/,'.webp'));
    }
    assert.equal((await fetch(url+'/images/missing.jpg')).status,404);
    assert.equal((await fetch(url+'/assets/images/rc/grass.jpg')).status,404);
    const make = async internal => {
      const sock = io(url,{transports:['websocket'],forceNew:true,
        extraHeaders:internal ? {'x-local-simulation':botKey} : {}});
      clients.push(sock);
      await once(sock,'connect');
      return sock;
    };
    const bot = await make(true);
    const probe = async client => {
      const result = once(client,'probe');
      sockets.to(client.id).emit('probe','流量');
      await result;
    };
    await probe(bot);
    assert.equal(usage.read().socket,0);
    const player = await make(false);
    const start = usage.read().socket;
    await probe(player);
    assert.equal(usage.read().socket-start,Buffer.byteLength('42["probe","流量"]'));
    console.log('Monthly thresholds, calibration, rollover, persistence, initial page, caching, 304 and bot exclusion OK');
  } finally {
    for (const client of clients) client.disconnect();
    sockets.close();
    usage.flush();
    fs.unlinkSync(file);
    fs.rmdirSync(temp);
  }
}
test().catch(error=>{console.error(error);process.exitCode=1;});
