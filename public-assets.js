// Cache compressed representations of public, text-only assets. URLs are
// selected from this directory, never constructed from an untrusted path.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const express = require('express');
const gzip = promisify(zlib.gzip);
const brotli = promisify(zlib.brotliCompress);
const root = path.join(__dirname, 'public');
const files = new Map(fs.readdirSync(root)
  .filter(file => /\.(css|js|svg|html)$/.test(file))
  .map(file => ['/' + file, { path: path.join(root, file) }]));

function caching(res, file) {
  // Keep private documents, API responses and unversioned code revalidatable.
  if (file.endsWith('.html') && !res.get('Cache-Control')) {
    res.set('Cache-Control', 'no-cache');
  } else if (/\.(svg|png|webp|jpe?g|gif|avif)$/i.test(file)) {
    res.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
  } else if (/\.(js|css|mp3)$/.test(file) && res.req.query.v) {
    res.set('Cache-Control', 'public, max-age=604800, immutable');
  }
}
async function serve(req, res, next, page = null) {
  if (!['GET','HEAD'].includes(req.method) || (!page && req.headers.range)) return next();
  const file = files.get(page || (req.path === '/' ? '/index.html' : req.path));
  if (!file) return next();
  try {
    const {mtimeMs,size} = await fs.promises.stat(file.path);
    const revision = mtimeMs + '/' + size;
    if (file.revision !== revision) {
      file.revision = revision;
      file.cache = new Map();
    }
    const cache = file.cache;
    const encoding = req.acceptsEncodings('br','gzip','identity');
    res.vary('Accept-Encoding');
    if (!encoding) return res.sendStatus(406);
    if (!cache.has(encoding)) {
      const request = fs.promises.readFile(file.path).then(body => {
        if (encoding === 'br') return brotli(body, {params:{[zlib.constants.BROTLI_PARAM_QUALITY]:4}});
        if (encoding === 'gzip') return gzip(body);
        return body;
      });
      cache.set(encoding, request);
      request.catch(() => cache.delete(encoding));
    }
    const data = await cache.get(encoding);
    if (encoding !== 'identity') res.set('Content-Encoding',encoding);
    caching(res,file.path);
    res.type(path.extname(file.path)).send(data);
  } catch (error) {
    next(error);
  }
}

// An open tab can still have an older, immutable script or stylesheet. Fall
// through only on a static miss and share the new URL's browser cache.
function legacyImage(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const match = /^\/images\/((?:props\/|rc\/)?[\w-]+)\.(?:png|jpg)$/.exec(req.path);
  if (!match) return next();
  const target = '/images/' + match[1] + '.webp';
  fs.stat(path.join(root, target), (error, file) => {
    if (error || !file.isFile()) return next();
    res.redirect(302, target);
  });
}

module.exports = {
  middleware: [serve, express.static(root, {setHeaders:caching}), legacyImage],
  page: filename => (req, res, next) => serve(req, res, next, '/' + filename),
};
