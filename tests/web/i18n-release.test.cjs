'use strict';

/*
 * Регрессионные проверки EN-локализации (C1–C3 эффекты + D1 Color Management)
 * и отсутствия пустых/непереведённых строк в словарях.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..', '..');
const HAS_RU = /[А-Яа-яЁё]/;

function loadI18n() {
  const dict = new Map();
  const rules = [];
  const sandbox = {
    window: {
      DS_I18N: {
        add(map, r) {
          if (map) {
            for (const [k, v] of Object.entries(map)) {
              assert.equal(typeof v, 'string', `Перевод для "${k}" должен быть строкой`);
              assert.ok(v.trim().length > 0, `Пустой перевод для "${k}"`);
              dict.set(k, v);
            }
          }
          if (Array.isArray(r)) rules.push(...r);
        }
      }
    }
  };
  sandbox.window.window = sandbox.window;

  const baseCode = fs.readFileSync(path.join(ROOT, 'docs', 'i18n.js'), 'utf8');
  const m = baseCode.match(/const EN = Object\.freeze\((\{[\s\S]*?\})\);/);
  assert.ok(m, 'EN dictionary must exist in docs/i18n.js');
  const baseObj = vm.runInNewContext('(' + m[1] + ')');
  for (const [k, v] of Object.entries(baseObj)) {
    assert.ok(String(v).trim().length > 0, `Пустой базовый перевод для "${k}"`);
    dict.set(k, v);
  }

  for (const rel of ['docs/app/i18n-app.js', 'docs/app/i18n-modules.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox);
  }

  const translate = (s) => {
    if (typeof s !== 'string' || !s) return s;
    if (dict.has(s)) return dict.get(s);
    for (const [re, fn] of rules) {
      const match = s.match(re);
      if (match) return fn(match);
    }
    return s;
  };
  return { dict, rules, translate };
}

test('all 63 effects, categories and params have EN translations without Cyrillic', () => {
  const { translate } = loadI18n();
  const algSb = {
    console,
    Uint8Array,
    Uint8ClampedArray,
    Int32Array,
    Float32Array,
    Math,
    Object,
    Array,
    Number,
    String,
    Boolean,
    Error,
    Map,
    Set
  };
  algSb.self = algSb;
  algSb.globalThis = algSb;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', 'color-core.js'), 'utf8'), algSb);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', 'algorithms.js'), 'utf8'), algSb);
  const DSA = algSb.DSA;

  const missing = [];
  for (const [id, eff] of Object.entries(DSA.effects)) {
    for (const field of [eff.name, eff.category, eff.description, eff.hint]) {
      if (typeof field === 'string' && HAS_RU.test(field) && HAS_RU.test(translate(field))) {
        missing.push(`${id}: ${field}`);
      }
    }
    for (const p of eff.params || []) {
      for (const field of [p.label, p.group, p.hint]) {
        if (typeof field === 'string' && HAS_RU.test(field) && HAS_RU.test(translate(field))) {
          missing.push(`${id}.${p.key}: ${field}`);
        }
      }
      if (Array.isArray(p.options)) {
        for (const opt of p.options) {
          const label = typeof opt === 'string' ? opt : (opt && (opt.label || opt.name));
          if (typeof label === 'string' && HAS_RU.test(label) && HAS_RU.test(translate(label))) {
            missing.push(`${id}.${p.key}.opt: ${label}`);
          }
        }
      }
    }
  }
  assert.deepEqual(missing, []);
});

test('Color Management UI strings and dynamic ICC/P3 status translate cleanly to EN', () => {
  const { translate } = loadI18n();
  const samples = [
    'Управление цветом',
    'Рабочее',
    'Рабочее цветовое пространство',
    'Вывод',
    'Выходное цветовое пространство',
    'Режим',
    'Политика обработки цвета',
    'Профиль источника: sRGB (без ICC)',
    'Display P3 (fallback в sRGB)',
    'Источник: sRGB · без ICC',
    'Источник: Display P3 · ICC: Display P3',
    'Источник: sRGB · неподдерживаемый ICC (AdobeRGB)',
    'Источник: sRGB · ICC недоступен (потерян)',
    'Профиль источника не является sRGB/Display P3: исходный ICC сохранён в метаданных без подмены.',
    'Исходный ICC-профиль недоступен (по SHA-256 хешу профиль не восстанавливается). Перепривяжите исходный файл.',
    'Браузер не поддерживает P3 Canvas 2D: предпросмотр выполняется с преобразованием в sRGB.',
    'Создать группу слоёв',
    'Добавить корректирующий слой (Tone / Levels / HSL / Curves)',
    'Двойной щелчок — переименовать',
    'Выключить',
    'Dither Studio Web — дизеринг, печать и глитч в браузере'
  ];
  for (const ru of samples) {
    const en = translate(ru);
    assert.ok(en && en !== ru, `Отсутствует перевод для "${ru}"`);
    assert.equal(HAS_RU.test(en), false, `В EN-переводе осталась кириллица: "${en}"`);
  }
});
