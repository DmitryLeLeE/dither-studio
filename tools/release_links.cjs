'use strict';

/*
 * Один источник правды для публичных ссылок Dither Studio.
 *
 * Здесь лежат только те адреса и имена файлов, которые реально существуют на
 * GitHub. Проверка `tools/check_release_links.cjs` сверяет их с публичными
 * страницами (офлайн) и с GitHub API (режим `--live`), а
 * `tests/web/release-links.test.cjs` — с лендингом и README в CI.
 *
 * Почему не `releases/latest`: с 03.12.2026 latest — веб-релиз 2.0.0 без
 * прикреплённых файлов. Кнопка Windows, ведущая на latest, отдаёт страницу
 * релиза без ZIP и установщика. Настольная сборка живёт на конкретном теге.
 */

const REPO = 'DmitryLeLeE/dither-studio';
const REPO_URL = 'https://github.com/' + REPO;
const WEB_SITE = 'https://dmitrylelee.github.io/dither-studio/';
const WEB_APP = WEB_SITE + 'app/';
const ALL_RELEASES = REPO_URL + '/releases';

const WINDOWS = {
  product: 'Windows Desktop',
  version: '1.1.0',
  tag: 'v1.1.0',
  releasePage: REPO_URL + '/releases/tag/v1.1.0',
  assets: {
    zip: { name: 'DitherStudio-1.1.0-win64.zip', bytes: 123844080 },
    setup: { name: 'DitherStudio-1.1.0-setup.exe', bytes: 86942366 },
    sums: { name: 'SHA256SUMS.txt', bytes: 192 }
  }
};

const WEB = {
  product: 'Web Application',
  // Версия веб-приложения идёт своим циклом: 2.6.0 — Look Lab, палитры, маски
  // и командная палитра, 05.12.2026. releasePage остаётся тегом последнего
  // опубликованного веб-релиза: новый тег появится только после публикации,
  // а ссылку на несуществующий тег ставить нельзя.
  version: '2.6.0',
  app: WEB_APP,
  site: WEB_SITE,
  releasePage: REPO_URL + '/releases/tag/web-v2.6.0'
};

function assetUrl(name, tag) {
  const resolved = tag || WINDOWS.tag;
  return REPO_URL + '/releases/download/' + resolved + '/' + name;
}

function windowsAssetUrl(kind) {
  const asset = WINDOWS.assets[kind];
  if (!asset) throw new Error('unknown Windows asset: ' + kind);
  return assetUrl(asset.name, WINDOWS.tag);
}

function assetNames() {
  return Object.keys(WINDOWS.assets).map((key) => WINDOWS.assets[key].name);
}

/* ------------------------------------------------------------------ разбор */

const DOWNLOAD_HOST = 'github.com/' + REPO + '/releases/download/';

function hrefs(html) {
  const found = [];
  const regex = /href="([^"]+)"/g;
  let match = regex.exec(html);
  while (match) {
    found.push(match[1]);
    match = regex.exec(html);
  }
  return found;
}

function downloadLinks(html) {
  return hrefs(html).filter((href) => href.startsWith('https://' + DOWNLOAD_HOST));
}

/**
 * Проверяет один публичный документ.
 *
 * @param {string} name  путь для сообщений
 * @param {string} text  содержимое
 * @returns {string[]}   список проблем, пустой массив — всё в порядке
 */
function auditDocument(name, text) {
  const problems = [];

  // 1. releases/latest не должен быть целью скачивания: у latest может не быть файлов.
  const latest = /https:\/\/github\.com\/[^\s"')]*\/releases\/latest/g;
  let match = latest.exec(text);
  while (match) {
    problems.push(name + ': releases/latest нельзя использовать как ссылку — укажите тег или файл');
    match = latest.exec(text);
  }

  // 2. Любая ссылка releases/download должна вести на существующий файл тега 1.1.0.
  downloadLinks(text).forEach((href) => {
    const parts = href.slice(('https://' + DOWNLOAD_HOST).length).split('/');
    const tag = parts[0];
    const file = parts[1];
    if (tag !== WINDOWS.tag) {
      problems.push(name + ': скачивание с тега ' + tag + ' — настольная сборка только ' + WINDOWS.tag);
      return;
    }
    if (assetNames().indexOf(file) < 0) {
      problems.push(name + ': файла ' + file + ' нет среди assets релиза ' + WINDOWS.tag);
    }
  });

  // 3. Если документ говорит о Windows-сборке именем файла, рядом должен быть точный URL.
  assetNames().forEach((file) => {
    if (text.indexOf(file) < 0) return;
    const exact = assetUrl(file);
    if (text.indexOf(exact) < 0) {
      problems.push(name + ': ' + file + ' упомянут без точного URL ' + exact);
    }
  });

  return problems;
}

module.exports = {
  REPO,
  REPO_URL,
  WEB,
  WINDOWS,
  ALL_RELEASES,
  assetUrl,
  windowsAssetUrl,
  assetNames,
  auditDocument,
  downloadLinks,
  hrefs
};
