// A site-side estimate, not a query to the Render billing account. Store
// aggregate byte counts only. No paths, messages, player or device identifiers.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const GB = 1e9;
const monthOf = time => new Date(time).toISOString().slice(0, 7);
const botKey = crypto.randomUUID();

function createMeter({ file, now = Date.now, limitGB = 5 } = {}) {
  const limit = Math.round((limitGB > 0 && Number.isFinite(limitGB) ? limitGB : 5) * GB);
  let row, dirty = false, timer, error = false;
  if (file && fs.existsSync(file)) {
    try { row = JSON.parse(fs.readFileSync(file,'utf8')); }
    catch { error = true; }
  }

  function flush() {
    clearTimeout(timer);
    timer = null;
    if (!file || !dirty) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive:true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(row), { mode:0o600 });
      fs.renameSync(file + '.tmp',file);
      dirty = error = false;
    } catch {
      // A read-only or ephemeral filesystem must never stop a game.
      error = true;
    }
  }
  function checkpoint() {
    dirty = true;
    if (file && !timer) timer = setTimeout(flush, 15000).unref();
  }
  function current() {
    const time = now();
    const month = monthOf(time);
    if (row?.month !== month) {
      row = { month, id:crypto.randomUUID(), since:time, http:0, socket:0, offset:0, calibratedAt:null };
      checkpoint();
    }
    return row;
  }
  function add(kind, n) {
    if (n > 0) {
      current()[kind] += n;
      checkpoint();
    }
  }
  function read() {
    const data = current();
    const used = data.http + data.socket + data.offset;
    const percent = used * 100 / limit;
    const level = [100,95,85,70].find(n => percent >= n) || 0;
    return { month:data.month, id:data.id, since:data.since, calibratedAt:data.calibratedAt,
      http:data.http, socket:data.socket, used, limit, level, storageError:error };
  }
  function calibrate({ month, id, usedGB } = {}) {
    const data = current();
    if (month !== data.month || id !== data.id || !Number.isFinite(usedGB) || usedGB < 0 || usedGB > 100000) return null;
    data.offset = Math.round(usedGB * GB) - data.http - data.socket;
    data.calibratedAt = now();
    checkpoint();
    flush();
    return read();
  }
  return { add, read, calibrate, flush };
}

function install(server, io, port) {
  const file = process.env.BANDWIDTH_FILE ||
    path.join(__dirname,'.runtime','traffic-' + Number(port) + '.json');
  const meter = createMeter({ file, limitGB:Number(process.env.MONTHLY_BANDWIDTH_GB) });
  process.on('exit', meter.flush);
  // Socket.IO serves its own browser bundle outside Express. Count it here
  // too, but never count a polling response twice as both HTTP and a packet.
  server.prependListener('request', (req,res) => {
    if (req.method === 'HEAD' || req.url.split('?')[0] === '/socket.io/') return;
    let sent = 0;
    for (const name of ['write','end']) {
      const original = res[name];
      res[name] = function (chunk, encoding, ...args) {
        if (typeof chunk === 'string') sent += Buffer.byteLength(chunk, typeof encoding === 'string' ? encoding : 'utf8');
        else if (chunk?.byteLength) sent += chunk.byteLength;
        return original.call(this, chunk, encoding, ...args);
      };
    }
    res.once('finish', () => {
      if (res.statusCode !== 304 && res.statusCode !== 204) meter.add('http', sent);
    });
  });
  io.engine.on('connection', conn => {
    if (conn.request.headers['x-local-simulation'] === botKey) return;
    conn.on('packetCreate', packet => {
      meter.add('socket', 1 + (packet.data ? Buffer.byteLength(packet.data) : 0));
    });
  });
  return meter;
}
module.exports = { install, createMeter, botKey };
