// Offline only. From the repository root:
// npm install --prefix scripts --no-save --package-lock=false sharp@0.34.5
// node scripts/optimize-images.js
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const sources = path.resolve(__dirname, '../assets/images');
const publicDir = path.resolve(__dirname, '../public/images');

async function encode(file) {
  const source = path.join(sources, file);
  const output = path.join(publicDir, file.replace(/\.(jpg|png)$/, '.webp'));
  const input = sharp(source);
  const {width, height} = await input.metadata();
  const lossless = file.endsWith('.png');
  // Only decorative images with a bounded display size are downsampled.
  // Every zoomable puzzle keeps the original coordinates and resolution.
  const maxWidth = file.startsWith('rc/') ? 512 : file === 'curtain-stage.jpg' ? 1296 : width;
  const quality = ['bear-bg.jpg','curtain-stage.jpg'].includes(file) ? 90 : 94;
  if (width > maxWidth) input.resize(maxWidth);
  const data = await input.webp(lossless
    ? {lossless:true, quality:100, effort:6}
    : {quality, smartSubsample:true, effort:6}).toBuffer();

  const decoded = sharp(data);
  const result = await decoded.metadata();
  assert.equal(result.width, Math.min(width, maxWidth), file);
  assert.equal(result.height, Math.round(height * result.width / width), file);
  if (lossless) {
    const original = await sharp(source).ensureAlpha().raw().toBuffer();
    const pixels = await decoded.ensureAlpha().raw().toBuffer();
    assert(pixels.equals(original), 'Check RGBA values for ' + file);
  }
  await fs.mkdir(path.dirname(output), {recursive:true});
  await fs.writeFile(output, data);
  console.log(file, (await fs.stat(source)).size, '->', data.length);
}

async function main() {
  const files = await fs.readdir(sources, {recursive:true});
  for (const name of files.sort()) {
    const file = name.split(path.sep).join('/');
    // P12 has an older JPG sketch as well as the high-resolution PNG.
    if (file === 'props/p12-fib-hint.jpg' || !/\.(jpg|png)$/.test(file)) continue;
    await encode(file);
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
