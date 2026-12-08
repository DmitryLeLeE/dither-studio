/* Dither Studio Web — C6 WebM (EBML/Matroska) Muxer.
 *
 * Лёгкий timestamp-driven муксер без внешних зависимостей для объединения
 * EncodedVideoChunk (VP9 / VP8) и EncodedAudioChunk (Opus) в единый .webm файл.
 * TimecodeScale = 1_000_000 нс (1 тик = 1 мс).
 */
(function (root) {
  'use strict';

  function ebmlVintLength(value) {
    if (value < 0x7f) return 1;
    if (value < 0x3fff) return 2;
    if (value < 0x1fffff) return 3;
    if (value < 0x0fffffff) return 4;
    if (value < 0x07ffffffff) return 5;
    if (value < 0x03ffffffffff) return 6;
    if (value < 0x01ffffffffffff) return 7;
    return 8;
  }

  function writeVint(buf, offset, value, len) {
    const length = len || ebmlVintLength(value);
    let v = value;
    for (let i = length - 1; i >= 0; i -= 1) {
      buf[offset + i] = v & 0xff;
      v = Math.floor(v / 256);
    }
    buf[offset] |= 1 << (8 - length);
    return offset + length;
  }

  function concatChunks(parts) {
    let total = 0;
    for (let i = 0; i < parts.length; i += 1) total += parts[i].byteLength;
    const out = new Uint8Array(total);
    let pos = 0;
    for (let i = 0; i < parts.length; i += 1) {
      out.set(parts[i], pos);
      pos += parts[i].byteLength;
    }
    return out;
  }

  function uBytes(num) {
    if (num === 0) return new Uint8Array([0]);
    const arr = [];
    let v = Math.floor(num);
    while (v > 0) {
      arr.unshift(v & 0xff);
      v = Math.floor(v / 256);
    }
    return new Uint8Array(arr);
  }

  function f64Bytes(num) {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setFloat64(0, num, false);
    return b;
  }

  function asciiBytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i += 1) out[i] = str.charCodeAt(i) & 0x7f;
    return out;
  }

  function elem(idBytes, data) {
    const payload = data instanceof Uint8Array ? data : concatChunks(data);
    const sizeLen = ebmlVintLength(payload.byteLength);
    const header = new Uint8Array(idBytes.length + sizeLen);
    header.set(idBytes, 0);
    writeVint(header, idBytes.length, payload.byteLength, sizeLen);
    return concatChunks([header, payload]);
  }

  function elemUint(idBytes, val) {
    return elem(idBytes, uBytes(val));
  }

  function u64Bytes(num) {
    const b = new Uint8Array(8);
    let v = Math.floor(num);
    for (let i = 7; i >= 0; i -= 1) {
      b[i] = v & 0xff;
      v = Math.floor(v / 256);
    }
    return b;
  }

  function elemUint64(idBytes, val) {
    return elem(idBytes, u64Bytes(val));
  }

  function elemStr(idBytes, str) {
    return elem(idBytes, asciiBytes(str));
  }

  function elemFloat(idBytes, val) {
    return elem(idBytes, f64Bytes(val));
  }

  /* 19-байтовый заголовок OpusHead (RFC 7845) для CodecPrivate в WebM. */
  function buildOpusHead(channels, sampleRate) {
    const head = new Uint8Array(19);
    head.set(asciiBytes('OpusHead'), 0);
    head[8] = 1; // Version
    head[9] = Math.max(1, Math.min(8, Number(channels) || 2));
    const dv = new DataView(head.buffer);
    dv.setUint16(10, 312, true); // Pre-skip (6.5 ms at 48kHz)
    dv.setUint32(12, Number(sampleRate) || 48000, true);
    dv.setInt16(16, 0, true); // Output gain
    head[18] = 0; // Channel mapping family 0
    return head;
  }

  function createWebMMuxer(options) {
    const opts = options || {};
    const width = Math.max(2, Math.round(Number(opts.width) || 640));
    const height = Math.max(2, Math.round(Number(opts.height) || 480));
    const videoCodec = opts.videoCodec === 'V_VP8' ? 'V_VP8' : 'V_VP9';
    const hasAudio = Boolean(opts.audio);
    const audioChannels = hasAudio ? Math.max(1, Math.min(8, Number(opts.audio.channels) || 2)) : 0;
    const audioSampleRate = hasAudio ? (Number(opts.audio.sampleRate) || 48000) : 0;
    const audioInputRate = hasAudio ? (Number(opts.audio.inputSampleRate) || audioSampleRate) : 0;
    let customAudioCodecPrivate = null;

    const pendingBlocks = [];
    let maxTimestampMs = 0;

    function addBlock(trackNumber, dataBytes, timestampUs, isKey) {
      const tsMs = Math.max(0, Math.round(Number(timestampUs) / 1000));
      if (tsMs > maxTimestampMs) maxTimestampMs = tsMs;
      pendingBlocks.push({
        trackNumber,
        dataBytes,
        tsMs,
        isKey: Boolean(isKey),
        seq: pendingBlocks.length
      });
    }

    function setAudioCodecPrivate(bytes) {
      if (bytes && bytes.byteLength >= 19) {
        customAudioCodecPrivate = new Uint8Array(bytes);
      }
    }

    function addVideoChunk(chunk) {
      const buf = new Uint8Array(chunk.byteLength);
      if (typeof chunk.copyTo === 'function') chunk.copyTo(buf);
      else if (chunk.data) buf.set(new Uint8Array(chunk.data));
      addBlock(1, buf, chunk.timestamp, chunk.type === 'key');
    }

    function addAudioChunk(chunk, metadata) {
      if (!hasAudio) return;
      if (metadata && metadata.decoderConfig && metadata.decoderConfig.description && !customAudioCodecPrivate) {
        setAudioCodecPrivate(new Uint8Array(metadata.decoderConfig.description));
      }
      const buf = new Uint8Array(chunk.byteLength);
      if (typeof chunk.copyTo === 'function') chunk.copyTo(buf);
      else if (chunk.data) buf.set(new Uint8Array(chunk.data));
      addBlock(2, buf, chunk.timestamp, true);
    }

    function buildClusters() {
      // Строго монотонный интерливинг видео и аудио по времени (для корректного seek и длинных роликов).
      pendingBlocks.sort((a, b) => (a.tsMs - b.tsMs) || (a.trackNumber - b.trackNumber) || (a.seq - b.seq));
      const clusters = [];
      let clusterStart = null;
      let blocks = [];
      let hasVideoKey = false;
      let firstKeyTsMs = null;
      const flush = () => {
        if (clusterStart == null || !blocks.length) return;
        const tcElem = elemUint([0xe7], clusterStart);
        clusters.push({
          bytes: elem([0x1f, 0x43, 0xb6, 0x75], [tcElem, ...blocks]),
          hasVideoKey,
          cueTimeMs: firstKeyTsMs != null ? firstKeyTsMs : clusterStart
        });
        clusterStart = null;
        blocks = [];
        hasVideoKey = false;
        firstKeyTsMs = null;
      };
      for (let i = 0; i < pendingBlocks.length; i += 1) {
        const item = pendingBlocks[i];
        const mustSplit =
          clusterStart == null ||
          (item.trackNumber === 1 && item.isKey && item.tsMs - clusterStart >= 1000) ||
          item.tsMs - clusterStart >= 5000;
        if (mustSplit) {
          flush();
          clusterStart = item.tsMs;
        }
        let relMs = item.tsMs - clusterStart;
        if (relMs < -32768 || relMs > 32767) {
          flush();
          clusterStart = item.tsMs;
          relMs = 0;
        }
        if (item.trackNumber === 1 && item.isKey) {
          hasVideoKey = true;
          if (firstKeyTsMs == null) firstKeyTsMs = item.tsMs;
        }
        const block = new Uint8Array(4 + item.dataBytes.byteLength);
        block[0] = 0x80 | (item.trackNumber & 0x7f);
        block[1] = (relMs >> 8) & 0xff;
        block[2] = relMs & 0xff;
        block[3] = item.isKey ? 0x80 : 0x00;
        block.set(item.dataBytes, 4);
        blocks.push(elem([0xa3], block));
      }
      flush();
      return clusters;
    }

    function buildSeekHead(posInfo, posTracks, posCues) {
      const mkSeek = (idBytes, pos) => elem([0x4d, 0xbb], [
        elem([0x53, 0xab], new Uint8Array(idBytes)),
        elemUint64([0x53, 0xac], pos)
      ]);
      return elem([0x11, 0x4d, 0x9b, 0x74], [
        mkSeek([0x15, 0x49, 0xa9, 0x66], posInfo),
        mkSeek([0x16, 0x54, 0xae, 0x6b], posTracks),
        mkSeek([0x1c, 0x53, 0xbb, 0x6b], posCues)
      ]);
    }

    function finalize(extraDurationMs) {
      const clusters = buildClusters();
      const durationMs = Math.max(maxTimestampMs + 1, Number(extraDurationMs) || 0);

      // EBML Header
      const ebml = elem([0x1a, 0x45, 0xdf, 0xa3], [
        elemUint([0x42, 0x86], 1), // EBMLVersion
        elemUint([0x42, 0xf7], 1), // EBMLReadVersion
        elemUint([0x42, 0xf2], 4), // EBMLMaxIDLength
        elemUint([0x42, 0xf3], 8), // EBMLMaxSizeLength
        elemStr([0x42, 0x82], 'webm'), // DocType
        elemUint([0x42, 0x87], 4), // DocTypeVersion
        elemUint([0x42, 0x85], 2)  // DocTypeReadVersion
      ]);

      // Info
      const info = elem([0x15, 0x49, 0xa9, 0x66], [
        elemUint([0x2a, 0xd7, 0xb1], 1000000), // TimecodeScale: 1 ms
        elemStr([0x4d, 0x80], 'Dither Studio Web'), // MuxingApp
        elemStr([0x57, 0x41], 'Dither Studio C6'),  // WritingApp
        elemFloat([0x44, 0x89], durationMs)         // Duration
      ]);

      // Tracks
      const videoDetails = [
        elemUint([0xb0], width),
        elemUint([0xba], height)
      ];
      if (opts.color && typeof opts.color === 'object') {
        const colourChildren = [];
        if (opts.color.matrix != null) colourChildren.push(elemUint([0x55, 0xb1], opts.color.matrix));
        if (opts.color.range != null) colourChildren.push(elemUint([0x55, 0xb9], opts.color.range));
        if (opts.color.transfer != null) colourChildren.push(elemUint([0x55, 0xba], opts.color.transfer));
        if (opts.color.primaries != null) colourChildren.push(elemUint([0x55, 0xbb], opts.color.primaries));
        if (colourChildren.length) videoDetails.push(elem([0x55, 0xb0], colourChildren));
      }
      const videoTrack = elem([0xae], [
        elemUint([0xd7], 1), // TrackNumber
        elemUint([0x73, 0xc5], 1), // TrackUID
        elemUint([0x9c], 0), // FlagLacing = 0
        elemStr([0x86], videoCodec), // CodecID
        elemUint([0x83], 1), // TrackType = video
        elem([0xe0], videoDetails)
      ]);

      const trackEntries = [videoTrack];
      if (hasAudio) {
        const opusHead = customAudioCodecPrivate || buildOpusHead(audioChannels, audioInputRate);
        const preSkip = opusHead.byteLength >= 12 ? new DataView(opusHead.buffer, opusHead.byteOffset, opusHead.byteLength).getUint16(10, true) : 312;
        const codecDelayNs = Math.round((preSkip * 1e9) / 48000);
        const audioTrack = elem([0xae], [
          elemUint([0xd7], 2), // TrackNumber
          elemUint([0x73, 0xc5], 2), // TrackUID
          elemUint([0x9c], 0), // FlagLacing = 0
          elemStr([0x86], 'A_OPUS'), // CodecID
          elemUint([0x83], 2), // TrackType = audio
          elemUint([0x56, 0xaa], codecDelayNs), // CodecDelay (ns)
          elemUint([0x56, 0xbb], 80000000), // SeekPreRoll = 80 ms (ns)
          elem([0x63, 0xa2], opusHead), // CodecPrivate
          elem([0xe1], [
            elemFloat([0xb5], audioSampleRate),
            elemUint([0x9f], audioChannels)
          ])
        ]);
        trackEntries.push(audioTrack);
      }

      const tracks = elem([0x16, 0x54, 0xae, 0x6b], trackEntries);
      // Фиксированный размер SeekHead за счёт 8-байтовых SeekPosition
      const placeholderSeek = buildSeekHead(0, 0, 0);
      const posInfo = placeholderSeek.byteLength;
      const posTracks = posInfo + info.byteLength;
      let curPos = posTracks + tracks.byteLength;

      const cuePoints = [];
      const clusterBytesList = [];
      for (let i = 0; i < clusters.length; i += 1) {
        const cl = clusters[i];
        if (cl.hasVideoKey) {
          cuePoints.push(elem([0xbb], [
            elemUint([0xb3], cl.cueTimeMs),
            elem([0xb7], [
              elemUint([0xf7], 1),
              elemUint([0xf1], curPos)
            ])
          ]));
        }
        clusterBytesList.push(cl.bytes);
        curPos += cl.bytes.byteLength;
      }

      const cues = cuePoints.length ? elem([0x1c, 0x53, 0xbb, 0x6b], cuePoints) : new Uint8Array(0);
      const posCues = curPos;
      const seekHead = buildSeekHead(posInfo, posTracks, cues.byteLength ? posCues : posInfo);
      const segmentPayload = concatChunks([seekHead, info, tracks, ...clusterBytesList, cues]);

      // Segment with explicit 8-byte EBML unknown/known size
      const segSizeLen = 8;
      const segHeader = new Uint8Array(4 + segSizeLen);
      segHeader.set([0x18, 0x53, 0x80, 0x67], 0);
      writeVint(segHeader, 4, segmentPayload.byteLength, segSizeLen);

      return concatChunks([ebml, segHeader, segmentPayload]);
    }

    return {
      addVideoChunk,
      addAudioChunk,
      setAudioCodecPrivate,
      finalize
    };
  }

  root.DSA_WEBM_MUXER = {
    createWebMMuxer,
    buildOpusHead
  };
})(typeof self !== 'undefined' ? self : this);
