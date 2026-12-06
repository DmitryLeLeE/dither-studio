/* Dither Studio Web — minimal ZIP reader/writer for .dstudio projects.
 *
 * No DOM, no npm, no network: CRC32, local headers, the central directory and
 * the EOCD record are assembled by hand, so the same file runs in the page and
 * in Node tests.  Compression uses CompressionStream('deflate-raw') when the
 * platform has it; without it entries are stored uncompressed instead of
 * failing.  ZIP64 is deliberately unsupported: archives over 4 GB or with more
 * than 65535 entries raise a readable error.
 *
 * Format notes: both headers set the UTF-8 flag (bit 11), sizes are written in
 * the headers (no data descriptor), DOS date/time is local time, and a reader
 * still accepts an archive whose entries carry a data descriptor because the
 * central directory is authoritative.
 */
(function (root) {
  'use strict';

  var LOCAL_SIG = 0x04034b50;
  var CENTRAL_SIG = 0x02014b50;
  var EOCD_SIG = 0x06054b50;
  var FLAG_UTF8 = 0x0800;
  var METHOD_STORE = 0;
  var METHOD_DEFLATE = 8;
  var VERSION_NEEDED = 20;
  var MAX32 = 0xffffffff;
  var MAX_ENTRIES = 0xffff;
  var MAX_COMMENT = 0xffff;

  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n += 1) {
      var value = n;
      for (var bit = 0; bit < 8; bit += 1) {
        value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
      }
      table[n] = value >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var crc = 0xffffffff;
    for (var index = 0; index < bytes.length; index += 1) {
      crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[index]) & 0xff];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  /* ------------------------------------------------------------- UTF-8 text */

  var textEncoder = null;
  var textDecoder = null;

  function encodeText(text) {
    var value = String(text == null ? '' : text);
    if (typeof TextEncoder === 'function') {
      textEncoder = textEncoder || new TextEncoder();
      return textEncoder.encode(value);
    }
    var out = [];
    for (var index = 0; index < value.length; index += 1) {
      var code = value.charCodeAt(index);
      if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length) {
        var next = value.charCodeAt(index + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
          index += 1;
        }
      }
      if (code < 0x80) {
        out.push(code);
      } else if (code < 0x800) {
        out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code < 0x10000) {
        out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      } else {
        out.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f)
        );
      }
    }
    return new Uint8Array(out);
  }

  function decodeText(bytes) {
    if (typeof TextDecoder === 'function') {
      textDecoder = textDecoder || new TextDecoder('utf-8');
      return textDecoder.decode(bytes);
    }
    var parts = '';
    var index = 0;
    while (index < bytes.length) {
      var byte = bytes[index];
      var code;
      var extra;
      if (byte < 0x80) {
        code = byte;
        extra = 0;
      } else if ((byte & 0xe0) === 0xc0) {
        code = byte & 0x1f;
        extra = 1;
      } else if ((byte & 0xf0) === 0xe0) {
        code = byte & 0x0f;
        extra = 2;
      } else if ((byte & 0xf8) === 0xf0) {
        code = byte & 0x07;
        extra = 3;
      } else {
        code = 0xfffd;
        extra = 0;
      }
      index += 1;
      for (var step = 0; step < extra; step += 1) {
        if (index >= bytes.length) break;
        code = (code << 6) | (bytes[index] & 0x3f);
        index += 1;
      }
      if (code > 0xffff) {
        code -= 0x10000;
        parts += String.fromCharCode(0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff));
      } else {
        parts += String.fromCharCode(code);
      }
    }
    return parts;
  }

  /* -------------------------------------------------------------- byte utils */

  function toBytes(input) {
    if (input == null) return new Uint8Array(0);
    if (typeof input === 'string') return encodeText(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    if (typeof input.byteLength === 'number') return new Uint8Array(input);
    throw new Error('ZIP: ожидались байты (Uint8Array, ArrayBuffer или строка)');
  }

  function copyBytes(view) {
    var out = new Uint8Array(view.length);
    out.set(view);
    return out;
  }

  /* --------------------------------------------------------------- streaming */

  /* limit — потолок размера результата в байтах (null — без потолка). Нужен
   * при распаковке: central directory может заявлять маленький размер, а поток
   * deflate — раздуваться до гигабайтов (zip-bomb). Поэтому поток обрывается
   * сразу, как только данных стало больше заявленного, а не после сборки. */
  function collect(readable, limit) {
    var reader = readable.getReader();
    var chunks = [];
    var total = 0;
    function pump() {
      return reader.read().then(function (result) {
        if (!result.done && limit != null && total + result.value.length > limit) {
          var overflow = new Error('ZIP: распакованные данные больше заявленного размера');
          overflow.code = 'ZIP_SIZE_EXCEEDED';
          return reader.cancel(overflow).then(function () { throw overflow; }, function () { throw overflow; });
        }
        if (result.done) {
          var out = new Uint8Array(total);
          var offset = 0;
          for (var index = 0; index < chunks.length; index += 1) {
            out.set(chunks[index], offset);
            offset += chunks[index].length;
          }
          return out;
        }
        var chunk = result.value;
        chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk.buffer || chunk));
        total += chunks[chunks.length - 1].length;
        return pump();
      });
    }
    return pump();
  }

  function transform(data, stream, limit) {
    var writer = stream.writable.getWriter();
    var reading = collect(stream.readable, limit);
    var writing = writer.write(data).then(function () { return writer.close(); });
    /* При обрыве по лимиту запись в поток падает вторым, но причина — в чтении. */
    writing.catch(function () {});
    return Promise.all([reading, writing]).then(function (results) { return results[0]; });
  }

  function deflateRaw(data) {
    if (typeof CompressionStream !== 'function') {
      return Promise.resolve(copyBytes(data));
    }
    var stream;
    try {
      stream = new CompressionStream('deflate-raw');
    } catch (error) {
      return Promise.resolve(copyBytes(data));
    }
    return transform(data, stream);
  }

  function inflateRaw(data, limit) {
    if (typeof DecompressionStream !== 'function') {
      return Promise.reject(new Error(
        'ZIP: среда не поддерживает DecompressionStream — сжатые записи прочитать нельзя'
      ));
    }
    var stream;
    try {
      stream = new DecompressionStream('deflate-raw');
    } catch (error) {
      return Promise.reject(new Error('ZIP: среда не поддерживает deflate-raw: ' + error.message));
    }
    return transform(data, stream, limit);
  }

  /* ------------------------------------------------------------------- dates */

  function dosStamp(date) {
    var year = date.getFullYear();
    if (year < 1980) year = 1980;
    if (year > 2107) year = 2107;
    var time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
    var day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    return { time: time & 0xffff, date: day & 0xffff };
  }

  /* ------------------------------------------------------------------- write */

  async function write(entries) {
    if (!Array.isArray(entries)) throw new Error('ZIP: entries должен быть массивом');
    if (entries.length > MAX_ENTRIES) {
      throw new Error('ZIP64 не поддерживается: файлов больше 65535');
    }
    var stamp = dosStamp(new Date());
    var locals = [];
    var centrals = [];
    var offset = 0;

    for (var index = 0; index < entries.length; index += 1) {
      var entry = entries[index] || {};
      var name = String(entry.name == null ? '' : entry.name);
      if (!name) throw new Error('ZIP: у записи нет имени');
      var nameBytes = encodeText(name);
      if (nameBytes.length > 0xffff) throw new Error('ZIP: слишком длинное имя записи: ' + name);
      // No defensive copy here: a 200 MB source would be duplicated.  The final
      // archive is assembled into a fresh buffer at the end anyway.
      var data = toBytes(entry.data);
      var compress = entry.compress === undefined ? true : Boolean(entry.compress);
      var method = METHOD_STORE;
      var payload = data;
      if (compress && data.length > 0) {
        var packed = await deflateRaw(data);
        if (packed.length < data.length) {
          method = METHOD_DEFLATE;
          payload = packed;
        }
      }
      if (offset + 30 + nameBytes.length + payload.length > MAX32) {
        throw new Error('ZIP64 не поддерживается: архив больше 4 ГБ');
      }
      var crc = crc32(data);

      var local = new Uint8Array(30 + nameBytes.length);
      var localView = new DataView(local.buffer);
      localView.setUint32(0, LOCAL_SIG, true);
      localView.setUint16(4, VERSION_NEEDED, true);
      localView.setUint16(6, FLAG_UTF8, true);
      localView.setUint16(8, method, true);
      localView.setUint16(10, stamp.time, true);
      localView.setUint16(12, stamp.date, true);
      localView.setUint32(14, crc, true);
      localView.setUint32(18, payload.length, true);
      localView.setUint32(22, data.length, true);
      localView.setUint16(26, nameBytes.length, true);
      localView.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      locals.push(local, payload);

      var central = new Uint8Array(46 + nameBytes.length);
      var centralView = new DataView(central.buffer);
      centralView.setUint32(0, CENTRAL_SIG, true);
      centralView.setUint16(4, VERSION_NEEDED, true);
      centralView.setUint16(6, VERSION_NEEDED, true);
      centralView.setUint16(8, FLAG_UTF8, true);
      centralView.setUint16(10, method, true);
      centralView.setUint16(12, stamp.time, true);
      centralView.setUint16(14, stamp.date, true);
      centralView.setUint32(16, crc, true);
      centralView.setUint32(20, payload.length, true);
      centralView.setUint32(24, data.length, true);
      centralView.setUint16(28, nameBytes.length, true);
      centralView.setUint16(30, 0, true);
      centralView.setUint16(32, 0, true);
      centralView.setUint16(34, 0, true);
      centralView.setUint16(36, 0, true);
      centralView.setUint32(38, 0, true);
      centralView.setUint32(42, offset, true);
      central.set(nameBytes, 46);
      centrals.push(central);

      offset += local.length + payload.length;
    }

    var directorySize = 0;
    for (var cIndex = 0; cIndex < centrals.length; cIndex += 1) directorySize += centrals[cIndex].length;
    if (offset + directorySize + 22 > MAX32) {
      throw new Error('ZIP64 не поддерживается: архив больше 4 ГБ');
    }

    var eocd = new Uint8Array(22);
    var eocdView = new DataView(eocd.buffer);
    eocdView.setUint32(0, EOCD_SIG, true);
    eocdView.setUint16(4, 0, true);
    eocdView.setUint16(6, 0, true);
    eocdView.setUint16(8, entries.length, true);
    eocdView.setUint16(10, entries.length, true);
    eocdView.setUint32(12, directorySize, true);
    eocdView.setUint32(16, offset, true);
    eocdView.setUint16(20, 0, true);

    var total = offset + directorySize + 22;
    var out = new Uint8Array(total);
    var cursor = 0;
    var parts = locals.concat(centrals, [eocd]);
    for (var part = 0; part < parts.length; part += 1) {
      out.set(parts[part], cursor);
      cursor += parts[part].length;
    }
    return out;
  }

  /* -------------------------------------------------------------------- read */

  function findEocd(bytes, view) {
    var start = Math.max(0, bytes.length - 22 - MAX_COMMENT);
    for (var pos = bytes.length - 22; pos >= start; pos -= 1) {
      if (view.getUint32(pos, true) !== EOCD_SIG) continue;
      var commentLength = view.getUint16(pos + 20, true);
      if (pos + 22 + commentLength <= bytes.length) return pos;
    }
    return -1;
  }

  async function read(input) {
    var bytes = toBytes(input);
    if (!bytes || bytes.length < 22) throw new Error('ZIP: файл слишком короткий для архива');
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    function u16(pos) { return view.getUint16(pos, true); }
    function u32(pos) { return view.getUint32(pos, true); }

    var eocd = findEocd(bytes, view);
    if (eocd < 0) throw new Error('ZIP: не найден конец центрального каталога');
    var total = u16(eocd + 10);
    var directorySize = u32(eocd + 12);
    var directoryOffset = u32(eocd + 16);
    if (directoryOffset === MAX32 || directorySize === MAX32) {
      throw new Error('ZIP64 не поддерживается');
    }
    if (total === MAX_ENTRIES && u16(eocd + 8) === MAX_ENTRIES) {
      throw new Error('ZIP64 не поддерживается: в архиве больше 65535 файлов');
    }
    if (directoryOffset + directorySize > bytes.length) {
      throw new Error('ZIP: повреждён центральный каталог');
    }
    // Archives with prepended data (self-extracting stubs) keep offsets relative
    // to their original start; shift them as zipfile does.
    var shift = eocd > directoryOffset + directorySize ? eocd - (directoryOffset + directorySize) : 0;
    var directoryStart = directoryOffset + shift;
    if (directoryStart + directorySize > bytes.length) {
      throw new Error('ZIP: повреждён центральный каталог');
    }

    var entries = [];
    var byName = Object.create(null);
    var pos = directoryStart;
    for (var index = 0; index < total; index += 1) {
      if (pos + 46 > bytes.length) throw new Error('ZIP: повреждён центральный каталог');
      if (u32(pos) !== CENTRAL_SIG) throw new Error('ZIP: повреждён центральный каталог');
      var flags = u16(pos + 8);
      var method = u16(pos + 10);
      var crc = u32(pos + 16);
      var compressedSize = u32(pos + 20);
      var size = u32(pos + 24);
      var nameLength = u16(pos + 28);
      var extraLength = u16(pos + 30);
      var commentLength = u16(pos + 32);
      var localOffset = u32(pos + 42);
      if (compressedSize === MAX32 || size === MAX32 || localOffset === MAX32) {
        throw new Error('ZIP64 не поддерживается');
      }
      var end = pos + 46 + nameLength + extraLength + commentLength;
      if (end > bytes.length) throw new Error('ZIP: повреждён центральный каталог');
      var name = decodeText(bytes.subarray(pos + 46, pos + 46 + nameLength));
      var entry = {
        name: name,
        method: method,
        flags: flags,
        crc: crc,
        compressedSize: compressedSize,
        size: size,
        offset: localOffset + shift
      };
      entries.push(entry);
      if (!(name in byName)) byName[name] = entry;
      pos = end;
    }

    function info(name) {
      var entry = byName[name];
      if (!entry) return null;
      return {
        size: entry.size,
        compressedSize: entry.compressedSize,
        method: entry.method,
        crc: entry.crc,
        flags: entry.flags
      };
    }

    async function get(name) {
      var entry = byName[name];
      if (!entry) return null;
      if (entry.offset + 30 > bytes.length) throw new Error('ZIP: повреждён локальный заголовок: ' + name);
      if (u32(entry.offset) !== LOCAL_SIG) throw new Error('ZIP: повреждён локальный заголовок: ' + name);
      var nameLength = u16(entry.offset + 26);
      var extraLength = u16(entry.offset + 28);
      var start = entry.offset + 30 + nameLength + extraLength;
      var end = start + entry.compressedSize;
      if (end > bytes.length) throw new Error('ZIP: запись выходит за пределы архива: ' + name);
      var raw = copyBytes(bytes.subarray(start, end));
      if (entry.method === METHOD_STORE) {
        if (entry.compressedSize !== entry.size) {
          throw new Error('ZIP: неверный размер записи: ' + name);
        }
        return raw;
      }
      if (entry.method === METHOD_DEFLATE) {
        var unpacked = await inflateRaw(raw, entry.size);
        if (unpacked.length !== entry.size) {
          throw new Error('ZIP: неверный размер распакованных данных: ' + name);
        }
        return unpacked;
      }
      throw new Error('ZIP: метод сжатия ' + entry.method + ' не поддерживается (' + name + ')');
    }

    async function readText(name) {
      var data = await get(name);
      return data === null ? null : decodeText(data);
    }

    return {
      names: entries.map(function (item) { return item.name; }),
      has: function (name) { return name in byName; },
      get: get,
      info: info,
      readText: readText,
      entryCount: entries.length
    };
  }

  root.DSZIP = {
    write: write,
    read: read,
    isZip: function (input) {
      try {
        var bytes = toBytes(input);
        if (!bytes || bytes.length < 22) return false;
        if (bytes[0] === 0x50 && bytes[1] === 0x4b) return true;
        var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
        return findEocd(bytes, view) >= 0;
      } catch (error) {
        return false;
      }
    },
    crc32: crc32,
    encode: encodeText,
    decode: decodeText
  };
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
