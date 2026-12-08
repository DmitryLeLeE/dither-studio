'use strict';

/*
 * Node tests for the browser .dstudio project module (zip.js + project.js).
 * No npm, no DOM, no network:
 *   node tests/web/project.test.cjs
 *
 * The desktop fixture in test 2 was produced by ditherstudio/core/project.py
 * (Project.save) and is embedded as base64 on purpose: it must stay a real
 * desktop archive, not a copy of what zip.js would write.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const test = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..', '..');
const APP = path.join(ROOT, 'docs', 'app');

// The modules run in their own V8 context, so their objects carry that realm's
// prototypes.  Node's strict deepEqual compares prototypes: plain() normalises
// values back into this realm before comparing.
function plain(value) {
  return value === undefined || value === null ? value : JSON.parse(JSON.stringify(value));
}

function loadModules() {
  // One shared context, like the page: zip.js publishes window.DSZIP and
  // project.js reads it from the same global object.
  const context = {
    console,
    Uint8Array,
    Uint32Array,
    ArrayBuffer,
    DataView,
    Blob,
    TextEncoder,
    TextDecoder,
    CompressionStream,
    DecompressionStream,
    crypto: globalThis.crypto
  };
  context.self = context;
  vm.createContext(context);
  for (const file of ['zip.js', 'project.js']) {
    const full = path.join(APP, file);
    vm.runInContext(fs.readFileSync(full, 'utf8'), context, { filename: full });
  }
  return context;
}

const MODULES = loadModules();
const Z = MODULES.DSZIP;
const P = MODULES.DSPROJECT;

function bytesFromBase64(text) {
  return new Uint8Array(Buffer.from(text, 'base64'));
}

function equalBytes(actual, expected) {
  assert.ok(actual instanceof Uint8Array || ArrayBuffer.isView(actual), 'expected bytes');
  assert.deepEqual(Array.from(actual), Array.from(expected));
}

async function sha256Hex(bytes) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Buffer.from(digest).toString('hex');
}

function randomBytes(length) {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

/* Desktop fixture: Project.save() with two steps, an ellipse mask and a tint. */
const FIXTURE_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAAAAADhZOFXAAAAU0lEQVR42gFIALf/AICHjpWc' +
  'o6qxAIuSmaCnrrW8AJadpKuyucDHAKGor7a9xMvSAKyzusHIz9bdALe+xczT2uHoAMLJ0Nfe' +
  '5ezzAM3U2+Lp8Pf+LIIvwTEEiFoAAAAASUVORK5CYII=';
const FIXTURE_PNG_SHA = 'a6da8387b87f574039b37c5ddaba5c74432cf01b96203b507a2ef6653c283b51';
const DESKTOP_ZIP_B64 =
  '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';

test('build -> parse roundtrip keeps pipeline, tint, source and manifest fields', async () => {
  const sourceBytes = randomBytes(1000);
  const thumbnailPng = bytesFromBase64(FIXTURE_PNG_B64);
  const pipeline = [
    {
      effect: 'dither.ordered',
      params: { matrix: 8, palette: 'gameboy', strength: 1 },
      enabled: true
    },
    {
      effect: 'retro.duotone',
      params: { contrast: 1.1, gamma: 1 },
      enabled: false,
      opacity: 0.5,
      blend: 'multiply',
      mask: { shape: 'ellipse', x: 0.2, y: 0.25, w: 0.5, h: 0.4, feather: 0.2, invert: false }
    },
    { effect: 'color.grayscale', params: { amount: 1 }, enabled: true, uid: 'step-three' }
  ];
  const tint = { enabled: true, color: '#ff8800', mode: 'soft', opacity: 0.35 };
  const globalMask = {
    enabled: true,
    mask: { shape: 'rect', x: 0.1, y: 0.2, w: 0.6, h: 0.5, feather: 0.3, invert: false }
  };

  const built = await P.build({
    pipeline,
    tint,
    globalMask,
    sourceBytes,
    sourceName: 'C:\\temp\\photo?.png',
    thumbnailPng,
    imagePath: 'C:\\Photos\\photo?.png',
    notes: 'Проект из web-версии',
    previewMax: 2048,
    appName: 'Dither Studio Web',
    appVersion: '1.0.0'
  });

  assert.ok(built.bytes instanceof Uint8Array, 'bytes are returned');
  assert.ok(built.blob instanceof Blob, 'Blob is returned when available');
  assert.equal(built.blob.size, built.bytes.length);

  const manifest = plain(built.manifest);
  assert.equal(manifest.format, 'ditherstudio.project');
  assert.equal(manifest.version, 2);
  assert.match(manifest.created, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  assert.equal(manifest.image_path, 'C:\\Photos\\photo?.png');
  assert.equal(manifest.preview_max, 2048);
  assert.equal(manifest.notes, 'Проект из web-версии');
  assert.equal(manifest.pipeline.format, 'ditherstudio.pipeline');
  assert.equal(manifest.pipeline.version, 2);
  assert.equal(manifest.pipeline.steps.length, 3);
  // desktop needs a non-empty uid string for every step
  for (const step of manifest.pipeline.steps) {
    assert.equal(typeof step.uid, 'string');
    assert.ok(step.uid.length > 0);
    assert.deepEqual(Array.from(Object.keys(step).sort()),
      ['blend', 'effect', 'enabled', 'mask', 'opacity', 'params', 'uid']);
  }
  assert.equal(manifest.pipeline.steps[1].opacity, 0.5);
  assert.equal(manifest.pipeline.steps[1].blend, 'multiply');
  assert.deepEqual(manifest.pipeline.steps[1].mask, {
    shape: 'ellipse', x: 0.2, y: 0.25, w: 0.5, h: 0.4, feather: 0.2, invert: false
  });
  assert.deepEqual(manifest.tint, { enabled: true, color: '#FF8800', mode: 'soft', opacity: 0.35 });
  assert.deepEqual(manifest.global_mask, {
    enabled: true,
    mask: { shape: 'rect', x: 0.1, y: 0.2, w: 0.6, h: 0.5, feather: 0.3, invert: false }
  });
  assert.equal(manifest.source.entry, 'source/photo.png');
  assert.equal(manifest.source.name, 'photo.png');
  assert.equal(manifest.source.original_path, 'C:\\Photos\\photo?.png');
  assert.equal(manifest.source.bytes, 1000);
  assert.equal(manifest.thumbnail, 'previews/thumbnail.png');
  assert.deepEqual(manifest.app, { name: 'Dither Studio Web', version: '1.0.0' });

  const expectedSha = await sha256Hex(sourceBytes);
  assert.equal(manifest.source.sha256, expectedSha);
  assert.equal(plain(built.metadata).format, 'ditherstudio.source');
  assert.equal(plain(built.metadata).version, 1);
  assert.equal(plain(built.metadata).sha256, expectedSha);
  assert.equal(plain(built.metadata).bytes, 1000);
  assert.equal(plain(built.metadata).saved, manifest.created);

  // Archive layout must be exactly the desktop one.
  const archive = await Z.read(built.bytes);
  assert.deepEqual(plain(archive.names), [
    'manifest.json', 'source/photo.png', 'previews/thumbnail.png', 'metadata/source.json'
  ]);
  assert.equal(archive.info('source/photo.png').method, 0, 'source is stored, not deflated');
  assert.equal(archive.info('previews/thumbnail.png').method, 0, 'thumbnail is stored');
  equalBytes(await archive.get('source/photo.png'), sourceBytes);
  equalBytes(await archive.get('previews/thumbnail.png'), thumbnailPng);
  assert.deepEqual(plain(JSON.parse(await archive.readText('manifest.json'))), manifest);
  assert.deepEqual(plain(JSON.parse(await archive.readText('metadata/source.json'))), plain(built.metadata));

  const parsed = await P.parse(built.bytes);
  assert.equal(parsed.legacy, false);
  assert.equal(parsed.formatVersion, 2);
  assert.equal(parsed.imagePath, 'C:\\Photos\\photo?.png');
  assert.equal(parsed.notes, 'Проект из web-версии');
  assert.equal(parsed.previewMax, 2048);
  assert.equal(parsed.created, manifest.created);
  assert.equal(parsed.sourceName, 'photo.png');
  equalBytes(parsed.sourceBytes, sourceBytes);
  equalBytes(parsed.thumbnailPng, thumbnailPng);
  assert.deepEqual(plain(parsed.tint), manifest.tint);
  assert.deepEqual(plain(parsed.globalMask), manifest.global_mask);
  // app.js/pro.js consume parse().pipeline as a step array; the desktop-shaped
  // document stays available as pipelineObject.
  assert.ok(Array.isArray(parsed.pipeline), 'parse().pipeline is a step array');
  assert.deepEqual(plain(parsed.pipelineObject), manifest.pipeline);
  assert.deepEqual(plain(parsed.pipeline), manifest.pipeline.steps);
  assert.deepEqual(plain(parsed.steps), manifest.pipeline.steps);
  assert.deepEqual(plain(parsed.skipped), []);
  assert.equal(plain(parsed.metadata).sha256, expectedSha);

  // Blob path: parsing the Blob must give the same project.
  const fromBlob = await P.parse(built.blob);
  equalBytes(fromBlob.sourceBytes, sourceBytes);
  assert.deepEqual(plain(fromBlob.pipeline), manifest.pipeline.steps);

  // Prepended bytes (self-extracting style) do not hide the archive.
  const prefixed = new Uint8Array(built.bytes.length + 7);
  prefixed.set([0x4d, 0x5a, 0, 0, 0, 0, 0], 0);
  prefixed.set(built.bytes, 7);
  const prefixedParsed = await P.parse(prefixed);
  equalBytes(prefixedParsed.sourceBytes, sourceBytes);
  assert.deepEqual(plain(prefixedParsed.pipeline), manifest.pipeline.steps);
});

test('desktop archive (Project.save) opens with pixels, steps and tint', async () => {
  const archiveBytes = bytesFromBase64(DESKTOP_ZIP_B64);
  const png = bytesFromBase64(FIXTURE_PNG_B64);
  const parsed = await P.parse(archiveBytes);

  assert.equal(parsed.legacy, false);
  assert.equal(parsed.formatVersion, 2);
  assert.match(parsed.created, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  assert.deepEqual(plain(parsed.pipeline.map((step) => step.effect)),
    ['dither.ordered', 'retro.duotone']);
  assert.equal(parsed.pipeline[0].uid, 'e7ab21578952');
  assert.equal(parsed.pipeline[1].uid, '3690f546b55b');
  assert.equal(parsed.pipeline[1].opacity, 0.6);
  assert.equal(parsed.pipeline[1].blend, 'screen');
  assert.deepEqual(plain(parsed.pipeline[1].mask), {
    shape: 'ellipse', x: 0.2, y: 0.15, w: 0.5, h: 0.4, feather: 0.25, invert: true
  });
  assert.equal(parsed.pipeline[0].params.palette, 'gameboy');
  assert.deepEqual(plain(parsed.tint), { enabled: true, color: '#FF8800', mode: 'overlay', opacity: 0.4 });
  assert.equal(parsed.sourceName, 'sample scan.png');
  assert.equal(parsed.imagePath, 'C:\\photos\\sample scan.png');
  assert.equal(parsed.previewMax, 2048);
  assert.equal(parsed.notes, 'Тестовый проект из desktop');
  assert.equal(parsed.sourceBytes.length, png.length);
  equalBytes(parsed.sourceBytes, png);
  equalBytes(parsed.thumbnailPng, png);
  assert.equal(await sha256Hex(parsed.sourceBytes), FIXTURE_PNG_SHA);
  assert.equal(plain(parsed.metadata).sha256, FIXTURE_PNG_SHA);
});

test('desktop v1 plain JSON opens as legacy', async () => {
  const json = {
    format: 'ditherstudio.project',
    version: 1,
    created: '2025-01-02T03:04:05',
    image_path: 'C:/pics/a.png',
    preview_max: 1200,
    notes: 'v1 project',
    pipeline: {
      format: 'ditherstudio.pipeline',
      version: 1,
      steps: [
        {
          uid: 'old-uid', effect: 'dither.ordered', enabled: true,
          params: { matrix: 8 }, opacity: 1, blend: 'normal', mask: null
        }
      ]
    },
    tint: { enabled: false, color: '#112233', mode: 'multiply', opacity: 0.2 }
  };
  const parsed = await P.parse(JSON.stringify(json));
  assert.equal(parsed.legacy, true);
  assert.equal(parsed.formatVersion, 1);
  assert.equal(parsed.sourceBytes, null);
  assert.equal(parsed.sourceName, null);
  assert.equal(parsed.imagePath, 'C:/pics/a.png');
  assert.equal(parsed.previewMax, 1200);
  assert.equal(parsed.notes, 'v1 project');
  assert.equal(parsed.created, '2025-01-02T03:04:05');
  assert.deepEqual(plain(parsed.pipeline.map((step) => step.effect)), ['dither.ordered']);
  assert.equal(parsed.pipeline[0].uid, 'old-uid');
  assert.deepEqual(plain(parsed.tint), { enabled: false, color: '#112233', mode: 'multiply', opacity: 0.2 });

  // Same file as bytes (the web path decodes UTF-8) must parse identically.
  const asBytes = await P.parse(new TextEncoder().encode(JSON.stringify(json)));
  assert.deepEqual(plain(asBytes.pipeline), plain(parsed.pipeline));
});

test('old browser JSON (dither-studio-web) still opens', async () => {
  const json = {
    app: 'dither-studio-web',
    version: 1,
    image: 'Old photo.png',
    pipeline: [
      { effect: 'retro.posterize', params: { levels: 4 }, enabled: true },
      { effect: 'color.grayscale', params: { amount: 0.5 }, enabled: false }
    ],
    tint: { enabled: true, color: '#00d5ff', mode: 'color', opacity: 0.5 }
  };
  const parsed = await P.parse(JSON.stringify(json));
  assert.equal(parsed.legacy, true);
  assert.equal(parsed.formatVersion, 1);
  assert.deepEqual(plain(parsed.pipeline.map((step) => step.effect)),
    ['retro.posterize', 'color.grayscale']);
  assert.equal(parsed.pipeline[0].enabled, true);
  assert.equal(parsed.pipeline[1].enabled, false);
  assert.equal(parsed.sourceName, 'Old photo.png');
  assert.deepEqual(plain(parsed.tint), { enabled: true, color: '#00D5FF', mode: 'color', opacity: 0.5 });
  assert.equal(parsed.previewMax, 1600);
});

test('path traversal inside an archive is rejected', async () => {
  const manifest = JSON.stringify({
    format: 'ditherstudio.project',
    version: 2,
    pipeline: { format: 'ditherstudio.pipeline', version: 2, steps: [] },
    tint: {}
  });
  for (const evil of ['../evil', 'source/../../evil', '/etc/passwd', 'source\\..\\evil', 'other/evil.txt']) {
    const archive = await Z.write([
      { name: 'manifest.json', data: manifest },
      { name: evil, data: 'boom' }
    ]);
    await assert.rejects(() => P.parse(archive), /Недопустимый путь внутри проекта/, 'accepted ' + evil);
  }

  const missing = await Z.write([{ name: 'source/a.png', data: 'x' }]);
  await assert.rejects(() => P.parse(missing), /нет manifest\.json/);

  const badFormat = await Z.write([{
    name: 'manifest.json',
    data: JSON.stringify({ format: 'something.else', version: 2 })
  }]);
  await assert.rejects(() => P.parse(badFormat), /не проект Dither Studio/);

  const badVersion = await Z.write([{
    name: 'manifest.json',
    data: JSON.stringify({ format: 'ditherstudio.project', version: 3 })
  }]);
  await assert.rejects(() => P.parse(badVersion), /Версия проекта 3 не поддерживается/);

  const hugeManifest = await Z.write([{
    name: 'manifest.json',
    data: '{"format":"ditherstudio.project","version":2,"notes":"' + 'x'.repeat(2 * 1024 * 1024) + '"}'
  }]);
  await assert.rejects(() => P.parse(hugeManifest), /manifest\.json слишком большой/);
});

test('pipeline v2 roundtrip clamps opacity, blend, mask and uids', () => {
  const object = plain(P.pipelineToObject([
    {
      effect: 'a.one',
      params: { n: 1, s: 'x', b: true, list: [1, 2], skip: undefined },
      opacity: 2,
      blend: 'bogus',
      mask: { shape: 'circle', x: -1, y: 5, w: 9, h: 0, feather: 3, invert: 1, junk: 'x' },
      uid: ''
    },
    { effect: 'a.two', opacity: -1 },
    { effect: 'a.three', uid: 'keep-me' },
    { effect: 'a.four', uid: 'keep-me' }
  ]));

  assert.equal(object.format, 'ditherstudio.pipeline');
  assert.equal(object.version, 2);
  assert.equal(object.steps[0].uid, 's0');
  assert.equal(object.steps[0].opacity, 1);
  assert.equal(object.steps[0].blend, 'normal');
  assert.deepEqual(object.steps[0].mask, {
    shape: 'rect', x: 0, y: 0.999, w: 1, h: 0.001, feather: 1, invert: true
  });
  assert.deepEqual(object.steps[0].params, { n: 1, s: 'x', b: true, list: [1, 2] });
  assert.equal(object.steps[1].opacity, 0, 'negative opacity clamps to 0');
  assert.equal(object.steps[2].uid, 'keep-me');
  assert.equal(object.steps[3].uid, 'keep-me-1', 'duplicate uid becomes unique');
  for (const step of object.steps) assert.ok(step.uid.length > 0);
  assert.equal(new Set(object.steps.map((step) => step.uid)).size, object.steps.length);

  const back = plain(P.pipelineFromObject(object));
  assert.deepEqual(back.steps, object.steps);
  assert.deepEqual(back.skipped, []);
  assert.equal(back.formatVersion, 2);

  // Version 1 and bare arrays are accepted; unknown step fields are ignored.
  assert.equal(plain(P.pipelineFromObject({ format: 'ditherstudio.pipeline', version: 1, steps: [] })).formatVersion, 1);
  assert.equal(plain(P.pipelineFromObject([{ effect: 'a.one', junk: 1 }])).formatVersion, 1);
  const tolerant = plain(P.pipelineFromObject([{ effect: 'a.one', junk: 1, mask: 'nope', blend: 'weird' }]));
  assert.equal(tolerant.steps[0].mask, null);
  assert.equal(tolerant.steps[0].blend, 'normal');

  const broken = plain(P.pipelineFromObject([{ effect: 'a.one', params: [] }, { nope: 1 }, 'text']));
  assert.deepEqual(broken.steps, []);
  assert.deepEqual(broken.skipped, ['a.one', '(без effect)', '(без effect)']);

  assert.throws(() => P.pipelineFromObject({ format: 'other', steps: [] }), /не файл pipeline/);
  assert.throws(
    () => P.pipelineFromObject({ format: 'ditherstudio.pipeline', version: 7, steps: [] }),
    /не поддерживается/
  );
  assert.throws(
    () => P.pipelineFromObject({ format: 'ditherstudio.pipeline', version: 2 }),
    /steps должно быть массивом/
  );
});

test('zip read/write handles store, deflate, UTF-8 names and data descriptors', async () => {
  const text = new TextEncoder().encode('hello');
  assert.equal(Z.crc32(text), 0x3610a686);

  const compressible = new Uint8Array(8192);
  for (let index = 0; index < compressible.length; index += 1) compressible[index] = index % 13;
  const archive = await Z.write([
    { name: 'deflate.bin', data: compressible, compress: true },
    { name: 'store.txt', data: 'hello', compress: false },
    { name: 'папка/файл.txt', data: 'кириллица', compress: false }
  ]);

  const reader = await Z.read(archive);
  assert.deepEqual(plain(reader.names), ['deflate.bin', 'store.txt', 'папка/файл.txt']);
  assert.equal(reader.has('папка/файл.txt'), true);
  assert.equal(reader.has('missing.txt'), false);
  assert.equal(reader.info('deflate.bin').method, 8);
  assert.equal(reader.info('store.txt').method, 0);
  assert.ok(reader.info('deflate.bin').compressedSize < compressible.length);
  assert.equal(await reader.readText('store.txt'), 'hello');
  assert.equal(await reader.readText('папка/файл.txt'), 'кириллица');
  equalBytes(await reader.get('deflate.bin'), compressible);
  assert.equal(await reader.get('missing.txt'), null);

  // A reader must tolerate entries that claim a data descriptor (flag bit 3):
  // sizes still come from the central directory, as zipfile does.
  const patched = new Uint8Array(archive);
  const patchView = new DataView(patched.buffer);
  const eocd = patched.length - 22;
  const directoryOffset = patchView.getUint32(eocd + 16, true);
  patchView.setUint16(6, 0x0800 | 0x0008, true); // first local header
  patchView.setUint16(directoryOffset + 8, 0x0800 | 0x0008, true); // first central header
  const patchedReader = await Z.read(patched);
  equalBytes(await patchedReader.get('deflate.bin'), compressible);

  // ZIP64 is refused with a readable error instead of misreading sizes.
  const zip64 = new Uint8Array(archive);
  const zip64View = new DataView(zip64.buffer);
  zip64View.setUint16(zip64.length - 22 + 8, 0xffff, true);
  zip64View.setUint16(zip64.length - 22 + 10, 0xffff, true);
  await assert.rejects(() => Z.read(zip64), /ZIP64 не поддерживается/);

  // Prepended data shifts every recorded offset; the reader must follow.
  const prefixed = new Uint8Array(archive.length + 5);
  prefixed.set([1, 2, 3, 4, 5], 0);
  prefixed.set(archive, 5);
  const prefixedReader = await Z.read(prefixed);
  assert.deepEqual(plain(prefixedReader.names), ['deflate.bin', 'store.txt', 'папка/файл.txt']);
  equalBytes(await prefixedReader.get('deflate.bin'), compressible);
  assert.equal(await prefixedReader.readText('store.txt'), 'hello');
});

const python = process.env.DITHER_STUDIO_PYTHON || path.join(ROOT, '.venv', 'Scripts', 'python.exe');
const hasDesktop = fs.existsSync(python);
test('desktop Project.load opens a project written by the web build', { skip: !hasDesktop && 'desktop venv is not available (CI web job)' }, async () => {
  const png = bytesFromBase64(FIXTURE_PNG_B64);
  const built = await P.build({
    pipeline: [
      {
        effect: 'dither.ordered',
        params: { matrix: 4, palette: 'gameboy' },
        enabled: true,
        opacity: 1,
        blend: 'normal',
        uid: 'web-step-1'
      },
      {
        effect: 'retro.duotone',
        params: { contrast: 1.2 },
        enabled: true,
        opacity: 0.6,
        blend: 'screen',
        uid: 'web-step-2',
        mask: { shape: 'ellipse', x: 0.2, y: 0.15, w: 0.5, h: 0.4, feather: 0.25, invert: true }
      },
      {
        effect: 'color.palette',
        params: { palette: 'gameboy' },
        enabled: false,
        uid: 'web-step-3'
      }
    ],
    tint: { enabled: true, color: '#ff8800', mode: 'overlay', opacity: 0.4 },
    sourceBytes: png,
    sourceName: 'web scan.png',
    thumbnailPng: png,
    imagePath: 'C:/web/scan.png',
    previewMax: 2048,
    notes: 'Проект из web-версии'
  });

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dstudio-web-'));
  const projectPath = path.join(folder, 'web.dstudio');
  fs.writeFileSync(projectPath, built.bytes);

  const script = [
    'import hashlib, json',
    'from pathlib import Path',
    'from ditherstudio.core.project import Project',
    'project = Project.load(Path(' + JSON.stringify(projectPath) + '))',
    'payload = {',
    '  "embedded": project.embedded,',
    '  "effects": [step.effect for step in project.pipeline.steps],',
    '  "uids": [step.uid for step in project.pipeline.steps],',
    '  "opacity": [step.opacity for step in project.pipeline.steps],',
    '  "blend": [step.blend for step in project.pipeline.steps],',
    '  "enabled": [step.enabled for step in project.pipeline.steps],',
    '  "masks": [None if step.mask is None else step.mask.to_dict() for step in project.pipeline.steps],',
    '  "tint": project.tint.to_dict(),',
    '  "source_len": len(project.source_bytes or b""),',
    '  "source_sha": hashlib.sha256(project.source_bytes).hexdigest() if project.source_bytes else None,',
    '  "source_name": project.source_name,',
    '  "image_path": project.image_path,',
    '  "preview_max": project.preview_max,',
    '  "notes": project.notes,',
    '  "created": project.created,',
    '}',
    'print(json.dumps(payload, ensure_ascii=False))'
  ].join('\n');

  const output = execFileSync(python, ['-c', script], {
    cwd: ROOT,
    encoding: 'utf8',
    env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const desktop = JSON.parse(output.trim());
  const manifest = plain(built.manifest);

  assert.equal(desktop.embedded, true);
  assert.deepEqual(desktop.effects, ['dither.ordered', 'retro.duotone', 'color.palette']);
  assert.deepEqual(desktop.uids, ['web-step-1', 'web-step-2', 'web-step-3']);
  assert.deepEqual(desktop.opacity, [1.0, 0.6, 1.0]);
  assert.deepEqual(desktop.blend, ['normal', 'screen', 'normal']);
  assert.deepEqual(desktop.enabled, [true, true, false]);
  assert.equal(desktop.masks[0], null);
  assert.deepEqual(desktop.masks[1], {
    shape: 'ellipse', x: 0.2, y: 0.15, w: 0.5, h: 0.4, feather: 0.25, invert: true
  });
  assert.equal(desktop.masks[2], null);
  assert.deepEqual(desktop.tint, { enabled: true, color: '#FF8800', mode: 'overlay', opacity: 0.4 });
  assert.equal(desktop.source_len, png.length);
  assert.equal(desktop.source_sha, manifest.source.sha256);
  assert.equal(desktop.source_name, 'web scan.png');
  assert.equal(desktop.image_path, 'C:/web/scan.png');
  assert.equal(desktop.preview_max, 2048);
  assert.equal(desktop.notes, 'Проект из web-версии');
  assert.equal(desktop.created, manifest.created);

  fs.rmSync(folder, { recursive: true, force: true });
});

test('build without a source image still writes a valid project', async () => {
  const built = await P.build({ pipeline: [], tint: {} });
  const manifest = plain(built.manifest);
  assert.equal(manifest.source.entry, null);
  assert.equal(manifest.source.name, null);
  assert.equal(manifest.source.bytes, 0);
  assert.equal(manifest.source.sha256, null);
  assert.equal(manifest.thumbnail, null);
  assert.equal(manifest.preview_max, 1600);
  assert.equal(manifest.notes, '');
  assert.equal(manifest.pipeline.steps.length, 0);
  const archive = await Z.read(built.bytes);
  assert.deepEqual(plain(archive.names), ['manifest.json', 'metadata/source.json']);
  const parsed = await P.parse(built.bytes);
  assert.equal(parsed.sourceBytes, null);
  assert.equal(parsed.sourceName, null);
  assert.deepEqual(plain(parsed.pipeline), []);
  assert.equal(parsed.legacy, false);
});

test('merged (group) mask survives pipeline v2 roundtrip', () => {
  const group = {
    shape: 'group',
    x: 0.1,
    y: 0.2,
    w: 0.8,
    h: 0.6,
    feather: 0,
    invert: false,
    parts: [
      { shape: 'rect', x: 0.1, y: 0.2, w: 0.3, h: 0.3, feather: 0, invert: false },
      { shape: 'ellipse', x: 0.5, y: 0.35, w: 0.3, h: 0.3, feather: 0.1, invert: false }
    ]
  };
  const asObject = plain(P.pipelineToObject([{ effect: 'color.grayscale', params: {}, mask: group }]));
  const mask = asObject.steps[0].mask;
  assert.equal(mask.shape, 'group');
  assert.equal(mask.parts.length, 2);
  assert.equal(mask.parts[1].shape, 'ellipse');
  assert.equal(mask.x, 0.1);
  assert.equal(mask.w, 0.7);

  const restored = plain(P.pipelineFromObject(asObject));
  const back = restored.steps ? restored.steps[0].mask : restored[0].mask;
  assert.equal(back.shape, 'group');
  assert.equal(back.parts.length, 2);
  assert.equal(back.parts[0].shape, 'rect');
});

test('empty merged mask degrades to a box instead of failing', () => {
  const asObject = plain(P.pipelineToObject([{ effect: 'color.grayscale', params: {}, mask: { shape: 'group', parts: [] } }]));
  const mask = asObject.steps[0].mask;
  assert.equal(mask.shape, 'rect');
});

test('phase 3: step label survives save/load and stays out of desktop keys', () => {
  const manifest = plain(P.pipelineToObject([
    { effect: 'retro.vhs', params: {}, label: '  Мой скан  ' },
    { effect: 'color.grayscale', params: {} }
  ]));
  assert.equal(manifest.steps[0].label, 'Мой скан');
  assert.equal(manifest.steps[1].label, undefined);
  const back = plain(P.pipelineFromObject(manifest));
  assert.equal(back.steps[0].label, 'Мой скан');
  const long = plain(P.pipelineToObject([{ effect: 'retro.vhs', params: {}, label: 'x'.repeat(90) }]));
  assert.equal(long.steps[0].label.length, 60);
});

test('phase 4: project name, canvas settings and source DPI survive roundtrip', async () => {
  const built = await P.build({
    pipeline: [{ effect: 'color.grayscale', params: {} }],
    sourceBytes: randomBytes(200),
    sourceName: 'scan.png',
    name: '  Мой   проект  ',
    workspace: { mat: 'dark' },
    dpi: 300
  });
  const parsed = await P.parse(built.bytes);
  assert.equal(parsed.name, 'Мой проект');
  assert.deepEqual(plain(parsed.workspace), { mat: 'dark' });
  assert.equal(parsed.sourceDpi, 300);
  assert.equal(built.manifest.name, 'Мой проект');
  assert.equal(built.metadata.dpi, 300);
});

test('phase 4: unknown canvas mat falls back to null, not a broken value', async () => {
  const built = await P.build({
    pipeline: [{ effect: 'color.grayscale', params: {} }],
    sourceBytes: randomBytes(50),
    workspace: { mat: 'neon' }
  });
  const parsed = await P.parse(built.bytes);
  assert.deepEqual(plain(parsed.workspace), { mat: null });
});

test('phase 4: damaged embedded image keeps the pipeline and reports sourceError', async () => {
  const built = await P.build({
    pipeline: [
      { effect: 'color.grayscale', params: {} },
      { effect: 'color.tone', params: { contrast: 0.2 } }
    ],
    sourceBytes: randomBytes(300),
    sourceName: 'photo.png',
    name: 'Повреждённый'
  });
  const archive = await Z.read(built.bytes);
  const entries = [];
  for (const name of archive.names) {
    if (name.startsWith('source/')) {
      entries.push({ name, data: new Uint8Array([1, 2, 3]), compress: false });
    } else {
      entries.push({ name, data: await archive.get(name), compress: false });
    }
  }
  const damaged = await Z.write(entries);
  const parsed = await P.parse(damaged);
  assert.equal(parsed.sourceBytes, null);
  assert.ok(parsed.sourceError, 'sourceError is reported');
  assert.equal(parsed.steps.length, 2);
  assert.equal(parsed.name, 'Повреждённый');
});
