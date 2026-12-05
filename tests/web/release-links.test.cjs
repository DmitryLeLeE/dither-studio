'use strict';

/*
 * Публичные ссылки на скачивание не должны расходиться с реальными релизами.
 *
 * История бага: после публикации веб-релиза 2.0.0 тег latest стал указывать на
 * релиз без прикреплённых файлов, а кнопка «Скачать ZIP» вела именно на latest.
 * Windows-сборка живёт на конкретном теге v1.1.0 — это и проверяем.
 *
 *   node tests/web/release-links.test.cjs
 *   node tools/check_release_links.cjs --live   # плюс проверка URL в сети
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..', '..');
const links = require(path.join(ROOT, 'tools', 'release_links.cjs'));

let failures = 0;
let passes = 0;
function check(name, fn) {
  try {
    fn();
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

function read(relative) {
  return fs.readFileSync(path.join(ROOT, relative), 'utf8');
}

const landing = read('docs/index.html');
const readme = read('README.md');
const packaging = read('PACKAGING.md');
const appHtml = read('docs/app/index.html');

check('реестр ссылок описывает реальные файлы релиза v1.1.0', () => {
  assert.equal(links.WINDOWS.tag, 'v1.1.0');
  assert.equal(links.WINDOWS.version, '1.1.0');
  assert.equal(links.WEB.version, '2.6.0');
  assert.deepEqual(links.assetNames().sort(), [
    'DitherStudio-1.1.0-setup.exe',
    'DitherStudio-1.1.0-win64.zip',
    'SHA256SUMS.txt'
  ]);
  assert.equal(
    links.windowsAssetUrl('zip'),
    'https://github.com/DmitryLeLeE/dither-studio/releases/download/v1.1.0/DitherStudio-1.1.0-win64.zip'
  );
});

check('ни один публичный документ не ведёт скачивание на releases/latest', () => {
  for (const [name, text] of [['docs/index.html', landing], ['README.md', readme], ['PACKAGING.md', packaging]]) {
    assert.ok(!text.includes('/releases/latest'), `${name}: остался releases/latest`);
  }
});

check('аудит ссылок не находит проблем в лендинге, README и PACKAGING', () => {
  for (const [name, text] of [['docs/index.html', landing], ['README.md', readme], ['PACKAGING.md', packaging]]) {
    assert.deepEqual(links.auditDocument(name, text), [], name);
  }
});

check('кнопка Windows в первом экране ведёт прямо на ZIP 1.1.0', () => {
  const hero = landing.slice(landing.indexOf('<section class="hero">'), landing.indexOf('<section class="stats"'));
  assert.ok(
    hero.includes('href="' + links.windowsAssetUrl('zip') + '"'),
    'в hero нет прямой ссылки на ZIP 1.1.0'
  );
  assert.ok(hero.includes('Скачать для Windows'), 'кнопка должна называть платформу');
});

check('кнопка веб-версии ведёт на опубликованное приложение', () => {
  const hero = landing.slice(landing.indexOf('<section class="hero">'), landing.indexOf('<section class="stats"'));
  assert.match(hero, /href="app\/"/, 'в hero нет ссылки на app/');
  assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'app', 'index.html')), 'docs/app/index.html отсутствует');
  assert.equal(links.WEB.app, 'https://dmitrylelee.github.io/dither-studio/app/');
});

check('JSON-LD разделяет Windows-сборку и веб-версию', () => {
  const blocks = [...landing.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((match) => JSON.parse(match[1]));
  const windows = blocks.find((block) => block.name === 'Dither Studio for Windows');
  const web = blocks.find((block) => block.name === 'Dither Studio Web');
  assert.ok(windows, 'нет JSON-LD для Windows-сборки');
  assert.ok(web, 'нет JSON-LD для веб-версии');
  assert.equal(windows.downloadUrl, links.windowsAssetUrl('zip'));
  assert.equal(windows.softwareVersion, '1.1.0');
  assert.equal(windows.operatingSystem, 'Windows 10, Windows 11');
  assert.equal(web.downloadUrl, links.WEB.app);
  assert.equal(web.softwareVersion, '2.6.0');
  assert.match(web.operatingSystem, /Browser/);
});

check('в разделе загрузки есть ZIP, установщик и список всех релизов', () => {
  const run = landing.slice(landing.indexOf('id="run"'), landing.indexOf('id="docs"'));
  assert.ok(run.includes(links.windowsAssetUrl('zip')), 'нет ZIP 1.1.0');
  assert.ok(run.includes(links.windowsAssetUrl('setup')), 'нет установщика 1.1.0');
  assert.ok(run.includes(links.ALL_RELEASES), 'нет ссылки на список релизов');
  assert.ok(!links.downloadLinks(run).some((href) => !href.includes(links.WINDOWS.tag)), 'чужой тег в загрузках');
});

check('README: таблица загрузок и отдельный тег для Windows', () => {
  assert.ok(readme.includes(links.windowsAssetUrl('zip')), 'README без прямой ссылки на ZIP');
  assert.ok(readme.includes(links.windowsAssetUrl('setup')), 'README без прямой ссылки на установщик');
  assert.ok(readme.includes(links.WINDOWS.releasePage), 'README без страницы релиза v1.1.0');
  assert.ok(readme.includes(links.WEB.app), 'README без ссылки на веб-версию');
  assert.ok(readme.includes(links.ALL_RELEASES), 'README без ссылки на все релизы');
});

check('версии в публичных материалах не перепутаны', () => {
  assert.ok(landing.includes('Веб-версия 2.6.0'), 'лендинг не называет версию веб-приложения');
  assert.ok(/Windows[^\n]{0,40}1\.1\.0/.test(landing), 'лендинг не называет версию Windows-сборки');
  assert.ok(appHtml.includes('Dither Studio'), 'страница приложения не собрана');
});

check('веб-приложение не ссылается на Windows-установщик', () => {
  assert.ok(!appHtml.includes('/releases/download/'), 'в приложении не должно быть ссылок на релизные файлы');
});

if (failures) {
  console.error(`\nrelease links: ${failures} failed, ${passes} passed`);
  process.exit(1);
}
console.log(`\nrelease links: ${passes} passed`);
