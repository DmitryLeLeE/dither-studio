/* Dither Studio Web — модель пакетной обработки.
 *
 * Очередь, лимиты и отчёт пачки жили прямо в обработчике диалога: повторный
 * выбор файлов заменял предыдущие, кириллица в именах превращалась в дефисы,
 * лимит 200 срабатывал молча, а отмена выбрасывала уже готовые файлы. Здесь
 * чистые функции, которые можно проверить в node, а UI только вызывает их.
 */
(function (root) {
  'use strict';

  const MAX_BATCH = 200;
  const MAX_TOTAL_BYTES = 512 * 1024 * 1024;
  const MAX_FILE_BYTES = 200 * 1024 * 1024;
  const MAX_PIXELS = 50000000;
  const IMAGE_EXT = /\.(tif|tiff|bmp|png|jpe?g|webp)$/i;

  function isImageFile(file) {
    if (!file) return false;
    const type = String(file.type || '');
    const name = String(file.name || '');
    if (type.startsWith('image/')) return true;
    return IMAGE_EXT.test(name);
  }

  /* Добавляет файлы к очереди, не затирая уже выбранные. Возвращает причины,
   * по которым часть файлов не попала, — их показывает интерфейс. */
  function appendFiles(existing, incoming, options) {
    const opts = options || {};
    const limit = Math.max(1, Math.min(MAX_BATCH, Number(opts.max) || MAX_BATCH));
    const files = Array.from(existing || []);
    const seen = new Set(files.map((file) => `${file.name}|${file.size}|${file.lastModified || 0}`));
    const rejected = [];
    let added = 0;
    let duplicates = 0;
    Array.from(incoming || []).forEach((file) => {
      if (!isImageFile(file)) {
        rejected.push(String(file && file.name || 'файл'));
        return;
      }
      if (files.length >= limit) {
        rejected.push(String(file.name));
        return;
      }
      const key = `${file.name}|${file.size}|${file.lastModified || 0}`;
      if (seen.has(key)) {
        duplicates += 1;
        return;
      }
      seen.add(key);
      files.push(file);
      added += 1;
    });
    return {
      files,
      added,
      duplicates,
      rejected,
      limit,
      truncated: rejected.length > 0 && files.length >= limit
    };
  }

  function removeFile(files, index) {
    const list = Array.from(files || []);
    const position = Number(index);
    if (!Number.isInteger(position) || position < 0 || position >= list.length) return list;
    list.splice(position, 1);
    return list;
  }

  function fileProblem(file) {
    if (!file) return 'пустой файл';
    if (Number(file.size) > MAX_FILE_BYTES) {
      return `файл больше ${Math.round(MAX_FILE_BYTES / (1024 * 1024))} МБ`;
    }
    return null;
  }

  /* Имя результата: буквы (включая кириллицу), цифры, дефис и подчёркивание.
   * Слэши, двоеточия и служебные символы заменяются, а не вырезаются. */
  function sanitizeBase(name) {
    const text = String(name == null ? '' : name)
      .replace(/\.[^.\\/]+$/, '')
      .normalize('NFC')
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    return /^[.\-_ ]*$/.test(text) ? 'image' : (text || 'image');
  }

  function uniqueEntryName(name, ext, used) {
    const extension = String(ext || 'png').replace(/^\./, '').toLowerCase();
    const base = `${sanitizeBase(name)}.${extension}`;
    const taken = used && typeof used.has === 'function' && typeof used.add === 'function'
      ? used : new Set(used || []);
    if (!taken.has(base)) {
      taken.add(base);
      return base;
    }
    const stem = base.slice(0, base.length - extension.length - 1);
    let index = 2;
    let candidate = `${stem}-${index}.${extension}`;
    while (taken.has(candidate)) {
      index += 1;
      candidate = `${stem}-${index}.${extension}`;
    }
    taken.add(candidate);
    return candidate;
  }

  function summarize(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const summary = { ok: 0, failed: 0, cancelled: 0, bytes: 0, ms: 0, total: list.length };
    list.forEach((row) => {
      if (!row) return;
      if (row.status === 'ok') summary.ok += 1;
      else if (row.status === 'cancel') summary.cancelled += 1;
      else summary.failed += 1;
      summary.bytes += Number(row.bytes) || 0;
      summary.ms += Number(row.ms) || 0;
    });
    return summary;
  }

  function failedNames(rows) {
    return (Array.isArray(rows) ? rows : [])
      .filter((row) => row && row.status === 'error')
      .map((row) => String(row.name));
  }

  function csvCell(value) {
    return String(value == null ? '' : value)
      .replace(/[\r\n]+/g, ' ')
      .replace(/;/g, ',');
  }

  /* CSV с BOM: Excel открывает кириллицу без «кракозябр». */
  function reportCsv(rows) {
    const header = ['name', 'width', 'height', 'status', 'bytes', 'ms', 'error'];
    const lines = [header.join(';')];
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      if (!row) return;
      lines.push([
        csvCell(row.name),
        csvCell(row.width),
        csvCell(row.height),
        csvCell(row.status),
        csvCell(row.bytes),
        csvCell(row.ms),
        csvCell(row.error)
      ].join(';'));
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  /* Бюджет памяти пачки: файлы копятся в ZIP, поэтому суммарный размер
   * закодированных данных ограничен до сборки архива. */
  function createBudget(limitBytes) {
    const limit = Math.max(1, Number(limitBytes) || MAX_TOTAL_BYTES);
    let used = 0;
    return {
      limit,
      used() {
        return used;
      },
      add(bytes) {
        const size = Math.max(0, Number(bytes) || 0);
        if (used + size > limit) return false;
        used += size;
        return true;
      },
      remaining() {
        return Math.max(0, limit - used);
      }
    };
  }

  function reportText(summary, options) {
    const opts = options || {};
    const seconds = Math.max(0, Number(summary.ms) || 0) / 1000;
    const parts = [`готово ${summary.ok}`, `ошибок ${summary.failed}`];
    if (summary.cancelled) parts.push('остановлено пользователем');
    return `${opts.prefix || 'Пачка'}: ${parts.join(', ')} · ${seconds.toFixed(1)} с`;
  }

  root.DSA_BATCH_MODEL = {
    MAX_BATCH,
    MAX_TOTAL_BYTES,
    MAX_FILE_BYTES,
    MAX_PIXELS,
    isImageFile,
    appendFiles,
    removeFile,
    fileProblem,
    sanitizeBase,
    uniqueEntryName,
    summarize,
    failedNames,
    reportCsv,
    createBudget,
    reportText
  };
})(typeof self !== 'undefined' ? self : this);
