'use strict';

/*
 * Защита zip.js от «заниженного размера» в заголовке: распаковка обязана
 * обрываться, как только данных стало больше заявленного, а не после того,
 * как весь поток собран в память.
 *   node --test tests/web/zip-bomb.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const APP = path.join(__dirname, '..', '..', 'docs', 'app');

function loadZip() {
  const context = {
    console, Uint8Array, Uint32Array, ArrayBuffer, DataView, Blob,
    TextEncoder, TextDecoder, CompressionStream, DecompressionStream,
    crypto: globalThis.crypto
  };
  context.self = context;
  vm.createContext(context);
  const full = path.join(APP, 'zip.js');
  vm.runInContext(fs.readFileSync(full, 'utf8'), context, { filename: full });
  return context.DSZIP;
}

const Z = loadZip();

/* Подменяет заявленный несжатый размер и в локальном, и в центральном заголовке. */
function lieAboutSize(bytes, declared) {
  const copy = new Uint8Array(bytes);
  const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  for (let i = 0; i + 4 <= copy.length; i += 1) {
    const sig = view.getUint32(i, true);
    if (sig === 0x04034b50) view.setUint32(i + 22, declared, true);
    if (sig === 0x02014b50) view.setUint32(i + 24, declared, true);
  }
  return copy;
}

test('честный архив читается как раньше', async () => {
  const payload = new Uint8Array(512 * 1024).fill(7);
  const built = await Z.write([{ name: 'a.bin', data: payload }]);
  const archive = await Z.read(built);
  assert.equal(archive.info('a.bin').method, 8, 'запись должна быть сжатой');
  const out = await archive.get('a.bin');
  assert.equal(out.length, payload.length);
  assert.equal(out[1000], 7);
});

test('сжатая запись с заниженным размером отвергается', async () => {
  const payload = new Uint8Array(8 * 1024 * 1024).fill(0);
  const built = await Z.write([{ name: 'bomb.bin', data: payload }]);
  const lying = lieAboutSize(built, 1024);
  const archive = await Z.read(lying);
  assert.equal(archive.info('bomb.bin').size, 1024);
  await assert.rejects(
    () => archive.get('bomb.bin'),
    (error) => error.code === 'ZIP_SIZE_EXCEEDED' && /больше заявленного/.test(error.message)
  );
});

test('завышенный размер по-прежнему ловится по несовпадению', async () => {
  const payload = new Uint8Array(64 * 1024).fill(3);
  const built = await Z.write([{ name: 'a.bin', data: payload }]);
  const lying = lieAboutSize(built, payload.length + 100);
  const archive = await Z.read(lying);
  await assert.rejects(() => archive.get('a.bin'), /неверный размер распакованных данных/);
});
