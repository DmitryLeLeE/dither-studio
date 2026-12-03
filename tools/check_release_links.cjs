#!/usr/bin/env node
'use strict';

/*
 * Проверка публичных ссылок Dither Studio.
 *
 *   node tools/check_release_links.cjs          # офлайн: документы против реестра
 *   node tools/check_release_links.cjs --live   # плюс GitHub API и реальные URL
 *
 * Офлайн-часть доказывает, что настольная сборка не уехала на releases/latest,
 * а live-часть — что файлы и страницы действительно существуют.
 */

const fs = require('node:fs');
const path = require('node:path');
const links = require(path.join(__dirname, 'release_links.cjs'));

const ROOT = path.join(__dirname, '..');
const DOCUMENTS = ['README.md', 'PACKAGING.md', 'docs/index.html'];
const LIVE = process.argv.includes('--live');

const problems = [];
const notes = [];

function fail(message) {
  problems.push(message);
}

function read(relative) {
  return fs.readFileSync(path.join(ROOT, relative), 'utf8');
}

/* ------------------------------------------------------------- офлайн-часть */

DOCUMENTS.forEach((name) => {
  const text = read(name);
  links.auditDocument(name, text).forEach(fail);
});

const landing = read('docs/index.html');

if (landing.indexOf('href="' + links.WEB.app.slice(links.WEB.site.length)) < 0
  && landing.indexOf('href="' + links.WEB.app + '"') < 0) {
  fail('docs/index.html: нет кнопки на опубликованное веб-приложение ' + links.WEB.app);
}

if (!fs.existsSync(path.join(ROOT, 'docs', 'app', 'index.html'))) {
  fail('docs/app/index.html отсутствует — веб-приложению некуда вести');
}

const jsonLd = /"downloadUrl"\s*:\s*"([^"]+)"/.exec(landing);
if (!jsonLd) {
  fail('docs/index.html: в JSON-LD нет downloadUrl');
} else if (jsonLd[1] !== links.windowsAssetUrl('zip')) {
  fail(
    'docs/index.html: downloadUrl = ' + jsonLd[1]
    + ', ожидается файл Windows ' + links.windowsAssetUrl('zip')
  );
}

const version = /"softwareVersion"\s*:\s*"([^"]+)"/.exec(landing);
if (!version) {
  fail('docs/index.html: в JSON-LD нет softwareVersion');
} else if (version[1] !== links.WINDOWS.version) {
  fail(
    'docs/index.html: softwareVersion = ' + version[1]
    + ' — для скачиваемого приложения ожидается ' + links.WINDOWS.version
  );
}

const zipLinks = links.downloadLinks(landing).filter((href) => href.endsWith('.zip'));
if (zipLinks.length === 0) {
  fail('docs/index.html: нет прямой ссылки на Windows ZIP');
}
const setupLinks = links.downloadLinks(landing).filter((href) => href.endsWith('.exe'));
if (setupLinks.length === 0) {
  fail('docs/index.html: нет прямой ссылки на установщик Windows');
}

if (landing.indexOf(links.ALL_RELEASES + '"') < 0 && landing.indexOf(links.ALL_RELEASES + '/') < 0) {
  fail('docs/index.html: нет отдельной ссылки на список релизов ' + links.ALL_RELEASES);
}

/* --------------------------------------------------------------- live-часть */

const apiHeaders = { 'user-agent': 'dither-studio-release-check' };
if (process.env.GITHUB_TOKEN) apiHeaders.authorization = 'Bearer ' + process.env.GITHUB_TOKEN;

async function head(url) {
  const response = await fetch(url, { method: 'HEAD', redirect: 'follow' });
  return {
    status: response.status,
    length: Number(response.headers.get('content-length') || 0),
    final: response.url
  };
}

async function live() {
  const releaseUrl = 'https://api.github.com/repos/' + links.REPO + '/releases/tags/' + links.WINDOWS.tag;
  const releaseResponse = await fetch(releaseUrl, { headers: apiHeaders });
  if (releaseResponse.status !== 200) {
    fail('GitHub API: релиз ' + links.WINDOWS.tag + ' недоступен (HTTP ' + releaseResponse.status + ')');
    return;
  }
  const release = await releaseResponse.json();
  const assets = new Map((release.assets || []).map((asset) => [asset.name, asset.size]));

  Object.keys(links.WINDOWS.assets).forEach((key) => {
    const asset = links.WINDOWS.assets[key];
    if (!assets.has(asset.name)) {
      fail('GitHub release ' + links.WINDOWS.tag + ': нет asset ' + asset.name);
      return;
    }
    const size = assets.get(asset.name);
    if (size !== asset.bytes) {
      fail(
        'GitHub release ' + links.WINDOWS.tag + ': ' + asset.name
        + ' весит ' + size + ' байт, в реестре ' + asset.bytes
      );
      return;
    }
    notes.push('asset ' + asset.name + ' — ' + size + ' байт');
  });

  for (const [label, url] of [
    ['Windows ZIP', links.windowsAssetUrl('zip')],
    ['установщик', links.windowsAssetUrl('setup')],
    ['веб-приложение', links.WEB.app],
    ['страница проекта', links.WEB.site]
  ]) {
    try {
      const result = await head(url);
      if (result.status !== 200) fail(label + ': HTTP ' + result.status + ' — ' + url);
      else notes.push(label + ': HTTP 200 — ' + url);
    } catch (error) {
      fail(label + ': запрос не удался (' + error.message + ') — ' + url);
    }
  }

  try {
    const latest = await fetch('https://api.github.com/repos/' + links.REPO + '/releases/latest', {
      headers: apiHeaders
    }).then((response) => response.json());
    notes.push('latest сейчас = ' + latest.tag_name + ' (ссылки на скачивание на него не опираются)');
  } catch (error) {
    notes.push('latest не проверен: ' + error.message);
  }
}

(async () => {
  if (LIVE) {
    try {
      await live();
    } catch (error) {
      fail('live-проверка упала: ' + error.message);
    }
  }

  notes.forEach((note) => console.log('ok   ' + note));
  problems.forEach((problem) => console.error('FAIL ' + problem));

  if (problems.length) {
    console.error('\n' + problems.length + ' problem(s) in public download links.');
    process.exit(1);
  }
  console.log('\nRelease links: ' + (LIVE ? 'offline + live checks passed.' : 'offline checks passed.'));
})();
