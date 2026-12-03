'use strict';

/*
 * Паки пресетов: сборка, разбор, слияние и защита от мусора.
 *
 *   node tests/web/packs.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'packs.js'), 'utf8'), context, {
  filename: 'packs.js'
});
const P = context.DSA_PACKS;

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

const preset = (label, effect) => ({
  label,
  raw: [{ effect: effect || 'dither.ordered', params: { matrix: 4 }, opacity: 1, blend: 'normal' }],
  global_mask: null
});

check('модуль экспортирует API', () => {
  assert.ok(P);
  for (const name of ['buildPack', 'packToText', 'parsePack', 'mergePacks', 'describePack']) {
    assert.equal(typeof P[name], 'function', name);
  }
  assert.equal(P.PACK_FORMAT, 'dither-studio-presets');
});

check('сборка пака: марка, версия и отсев пустых пресетов', () => {
  const pack = P.buildPack({
    u1: preset('Newsprint'),
    u2: { label: 'Пусто', raw: [] },
    u3: { label: '', raw: [{ effect: 'retro.vhs', params: {} }] },
    u4: preset('VHS 1987', 'retro.vhs')
  }, { created: '2026-11-30T13:00:00' });
  assert.equal(pack.format, P.PACK_FORMAT);
  assert.equal(pack.version, 1);
  assert.equal(pack.created, '2026-11-30T13:00:00');
  assert.deepEqual(Object.keys(pack.presets).sort(), ['u1', 'u4']);
  assert.equal(P.describePack(pack), '2 пресетов');
});

check('сборка пустого списка — понятная ошибка', () => {
  assert.throws(() => P.buildPack({}), /Нет своих пресетов/);
  assert.throws(() => P.buildPack({ u1: { label: '', raw: [] } }), /Нет своих пресетов/);
});

check('текст пака разбирается обратно без потерь', () => {
  const source = { u1: preset('Newsprint'), u2: preset('VHS', 'retro.vhs') };
  const text = P.packToText(source, { created: '2026-11-30T13:00:00' });
  assert.ok(text.trim().startsWith('{'));
  const parsed = P.parsePack(text);
  assert.equal(parsed.skipped, 0);
  assert.deepEqual(Object.keys(parsed.presets).sort(), ['u1', 'u2']);
  assert.equal(parsed.presets.u2.raw[0].effect, 'retro.vhs');
  assert.equal(parsed.presets.u1.label, 'Newsprint');
});

check('мусор вместо пака отвергается', () => {
  assert.throws(() => P.parsePack('не json'), /не JSON/);
  assert.throws(() => P.parsePack('{"format":"что-то"}'), /меткой формата|паком Dither Studio/);
  assert.throws(() => P.parsePack(JSON.stringify({ format: P.PACK_FORMAT, version: 99, presets: {} })), /новее/);
  assert.throws(
    () => P.parsePack(JSON.stringify({ format: P.PACK_FORMAT, version: 1, presets: { a: { label: 'x', raw: [] } } })),
    /ни одного корректного/
  );
});

check('битые записи пропускаются, счётчик skipped', () => {
  const text = JSON.stringify({
    format: P.PACK_FORMAT,
    version: 1,
    presets: {
      ok1: { label: 'Хороший', raw: [{ effect: 'dither.ordered', params: {} }] },
      bad1: { label: '', raw: [{ effect: 'dither.ordered' }] },
      bad2: { label: 'Без шагов', raw: [] },
      bad3: 'строка вместо объекта'
    }
  });
  const parsed = P.parsePack(text);
  assert.deepEqual(Object.keys(parsed.presets), ['ok1']);
  assert.equal(parsed.skipped, 3);
});

check('слияние не затирает существующие и разводит имена', () => {
  const existing = { u1: { label: 'Newsprint', raw: [{ effect: 'dither.ordered', params: {} }] } };
  const incoming = {
    u1: { label: 'Newsprint', raw: [{ effect: 'retro.vhs', params: {} }] },
    u2: { label: 'VHS', raw: [{ effect: 'retro.vhs', params: {} }] }
  };
  const merged = P.mergePacks(existing, incoming, { stamp: 'zzz' });
  assert.equal(merged.added, 2);
  assert.equal(merged.renamed, 1);
  assert.equal(merged.presets.u1.label, 'Newsprint');
  assert.equal(merged.presets.u1.raw[0].effect, 'dither.ordered', 'старый пресет не должен меняться');
  const labels = Object.values(merged.presets).map((item) => item.label);
  assert.ok(labels.includes('Newsprint (2)'), labels.join(', '));
  assert.ok(labels.includes('VHS'), labels.join(', '));
  const ids = Object.keys(merged.presets);
  assert.equal(new Set(ids).size, ids.length, 'id должны быть уникальны');
});

check('слияние в пустой список работает как импорт', () => {
  const merged = P.mergePacks({}, { a: preset('Один') });
  assert.equal(merged.added, 1);
  assert.equal(merged.renamed, 0);
  assert.equal(merged.presets.a.label, 'Один');
});

check('длинные имена обрезаются, пробелы нормализуются', () => {
  const long = 'Очень   длинное   имя   пресета, которое точно не поместится в шестьдесят символов целиком';
  const pack = P.buildPack({ u1: { label: long, raw: [{ effect: 'retro.vhs', params: {} }] } });
  const label = pack.presets.u1.label;
  assert.ok(label.length <= 60, String(label.length));
  assert.equal(label.includes('  '), false);
});

check('импорт с проверкой эффектов отбрасывает неизвестные шаги', () => {
  const text = JSON.stringify({
    format: P.PACK_FORMAT,
    version: 1,
    presets: {
      known: { label: 'Known', raw: [{ effect: 'dither.ordered', params: {} }] },
      alien: { label: 'Alien', raw: [{ effect: 'no.such.effect', params: {} }] }
    }
  });
  const parsed = P.parsePack(text, { effects: ['dither.ordered'] });
  assert.deepEqual(Object.keys(parsed.presets), ['known']);
  assert.equal(parsed.skipped, 1);
  assert.throws(() => P.parsePack('x'.repeat(2 * 1024 * 1024 + 1)), /слишком большой/);
});

check('категория пресета переживает пак и слияние', () => {
  const text = JSON.stringify({
    format: P.PACK_FORMAT,
    version: 1,
    presets: { one: { label: 'One', category: 'Печать', raw: [{ effect: 'dither.ordered', params: {} }] } }
  });
  const parsed = P.parsePack(text);
  assert.equal(parsed.presets.one.category, 'Печать');
  const merged = P.mergePacks({}, parsed.presets);
  assert.equal(merged.presets.one.category, 'Печать');
});

if (failures) {
  console.error(`packs tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('packs tests: PASS');
