'use strict';

/*
 * Генератор справочника эффектов `docs/EFFECTS.md` из реестра алгоритмов.
 *
 *   node tools/gen_effects_doc.cjs           — перезаписать docs/EFFECTS.md
 *   node tools/gen_effects_doc.cjs --check   — сравнить, не меняя файл
 *
 * Источник правды — docs/app/algorithms.js: имя, категория, описание, параметры
 * (тип, диапазон, значения по умолчанию) и пометка webOnly. Справочник,
 * написанный руками, разъезжается с кодом; сгенерированный — нет: тест
 * tests/web/effects-doc.test.cjs падает, если файл устарел.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const TARGET = path.join(ROOT, 'docs', 'EFFECTS.md');

function loadAlgorithms() {
  const context = { console, TextEncoder, TextDecoder };
  context.self = context;
  vm.createContext(context);
  const source = fs.readFileSync(path.join(ROOT, 'docs', 'app', 'algorithms.js'), 'utf8');
  vm.runInContext(source, context, { filename: 'algorithms.js' });
  return context.DSA;
}

function describeParam(param) {
  const parts = [];
  const type = param.type || 'range';
  const names = {
    range: 'число',
    int: 'целое',
    choice: 'выбор',
    bool: 'переключатель',
    palette: 'палитра',
    color: 'цвет',
    text: 'текст',
    gradient: 'градиент',
    curve: 'кривые'
  };
  parts.push(names[type] || type);
  if (type === 'range' || type === 'int') {
    const min = param.min == null ? 0 : param.min;
    const max = param.max == null ? 1 : param.max;
    const unit = param.unit ? ` ${param.unit}` : '';
    parts.push(`${min}…${max}${unit}`);
  }
  if (type === 'choice' && Array.isArray(param.options)) {
    parts.push(`${param.options.length} вариантов`);
  }
  if (type === 'palette') parts.push(`${paletteCount()} встроенных + своя`);
  if (type === 'text') parts.push('строка');
  if (type === 'gradient') parts.push('2…12 точек, редактор на полосе');
  if (type === 'curve') parts.push('4 канала, монотонная интерполяция');
  return parts.join(', ');
}

/* Число встроенных палитр берём из реестра, а не из константы: иначе после
 * расширения каталога справочник врал бы «13 встроенных». */
function paletteCount() {
  const A = loadAlgorithms();
  return Object.keys(A.palettes || {}).length;
}

function defaultValue(param) {
  const value = param.default;
  if (value === undefined || value === null) return '—';
  if (typeof value === 'boolean') return value ? 'да' : 'нет';
  if (param.type === 'gradient' && Array.isArray(value)) {
    const first = value[0] && value[0].color ? value[0].color : '—';
    const last = value[value.length - 1] && value[value.length - 1].color
      ? value[value.length - 1].color
      : '—';
    return `\`${first} → ${last}\``;
  }
  if (param.type === 'curve' && value && typeof value === 'object') {
    const identity = ['rgb', 'r', 'g', 'b'].every((channel) => {
      const points = value[channel];
      if (!Array.isArray(points) || points.length !== 2) return false;
      return Math.abs(Number(points[0][1])) < 1e-6 && Math.abs(Number(points[1][1]) - 1) < 1e-6;
    });
    return identity ? 'тождественная' : 'настроена';
  }
  if (typeof value === 'string') {
    const match = Array.isArray(param.options)
      ? param.options.find(([option]) => String(option) === String(value))
      : null;
    return match ? `«${match[1]}»` : `\`${value}\``;
  }
  if (typeof value === 'number' && Array.isArray(param.options)) {
    const match = param.options.find(([option]) => String(option) === String(value));
    if (match) return `«${match[1]}»`;
  }
  return `\`${value}\``;
}

function shortDescription(description) {
  return String(description || '').replace(/\s+/g, ' ').trim() || '—';
}

function collect() {
  const A = loadAlgorithms();
  const categories = A.categories.slice();
  const byCategory = new Map();
  for (const id of A.effectIds) {
    const effect = A.effects[id];
    if (!effect) continue;
    const category = effect.category || 'Прочее';
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category).push({
      id,
      name: effect.name || id,
      description: shortDescription(effect.description),
      webOnly: effect.webOnly === true,
      params: Array.isArray(effect.params) ? effect.params : []
    });
  }
  const ordered = categories
    .filter((category) => byCategory.has(category))
    .map((category) => [category, byCategory.get(category)]);
  for (const [category, items] of byCategory) {
    if (!categories.includes(category)) ordered.push([category, items]);
  }
  return { A, ordered };
}

function buildMarkdown() {
  const { A, ordered } = collect();
  const total = A.effectIds.length;
  const webOnly = ordered
    .flatMap(([, items]) => items)
    .filter((item) => item.webOnly).length;
  const lines = [];
  lines.push('# Эффекты Dither Studio (веб-версия)');
  lines.push('');
  lines.push('> Файл сгенерирован из `docs/app/algorithms.js` скриптом `tools/gen_effects_doc.cjs`.');
  lines.push('> Руками не править: изменения вносятся в реестр, затем `node tools/gen_effects_doc.cjs`.');
  lines.push('');
  lines.push(`Всего эффектов: **${total}**, категорий: **${ordered.length}**` +
    (webOnly ? `, только в вебе: **${webOnly}**` : '') + '.');
  lines.push('');
  lines.push('Категории: ' + ordered.map(([category, items]) => `${category} (${items.length})`).join(', ') + '.');
  lines.push('');
  for (const [category, items] of ordered) {
    lines.push(`## ${category}`);
    lines.push('');
    for (const item of items) {
      const mark = item.webOnly ? ' · _только веб_' : '';
      lines.push(`### ${item.name}${mark}`);
      lines.push('');
      lines.push(`\`${item.id}\` — ${item.description}`);
      lines.push('');
      if (!item.params.length) {
        lines.push('Параметров нет.');
        lines.push('');
        continue;
      }
      lines.push('| Параметр | Ключ | Тип | По умолчанию |');
      lines.push('|---|---|---|---|');
      for (const param of item.params) {
        lines.push(`| ${param.label || param.key} | \`${param.key}\` | ${describeParam(param)} | ${defaultValue(param)} |`);
      }
      lines.push('');
    }
  }
  lines.push('## Совместимость с Windows-сборкой');
  lines.push('');
  lines.push('Все эффекты без пометки «только веб» совпадают с desktop по математике');
  lines.push('(проверяется `tests/web/parity.test.cjs` на эталонных кадрах). Эффекты');
  lines.push('с пометкой появились в вебе раньше; в Windows-сборке их пока нет.');
  lines.push('');
  return lines.join('\n');
}

function main() {
  const check = process.argv.includes('--check');
  const markdown = buildMarkdown();
  if (check) {
    const current = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8').replace(/\r\n/g, '\n') : '';
    if (current !== markdown) {
      console.error('docs/EFFECTS.md устарел: запустите node tools/gen_effects_doc.cjs');
      process.exit(1);
    }
    console.log('docs/EFFECTS.md в порядке');
    return 0;
  }
  fs.writeFileSync(TARGET, markdown, 'utf8');
  console.log(`docs/EFFECTS.md обновлён (${markdown.length} байт)`);
  return 0;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = { buildMarkdown, collect, describeParam, defaultValue };
