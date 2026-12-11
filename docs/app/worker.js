/* Dither Studio Web — background render worker.
 *
 * Считает pipeline в фоне и кэширует промежуточные кадры (cache.js): при правке
 * последнего параметра пересчитывается только последний шаг, а не весь
 * конвейер. Кэш живёт в worker'е и сбрасывается сменой источника.
 *
 * Очередь: главный поток держит не больше одного рендера в полёте и присылает
 * только последнее состояние (см. app.js, renderPreviewNow). Поэтому worker
 * никогда не выполняет устаревшие задания подряд; на всякий случай он ещё и
 * игнорирует запросы со старым id.
 */
/* global DSA, DSA_CACHE, DSA_COLOR, DS_TINT */
importScripts('color-core.js', 'blue-noise.js', 'algorithms.js', 'cache.js', 'tint.js');

const pipelineCache = DSA_CACHE.createPipelineCache({
  entries: 12,
  maxPixels: 12000000,
  // Суммарный бюджет кадров в worker'е: 12 × 1,9 Мп превью — это ~92 МБ,
  // поэтому ограничиваем не только число записей, но и общий объём.
  maxTotalPixels: 32000000
});
let lastSource = null;
let latestId = -1;
let currentId = -1;

function describeCache() {
  const stats = pipelineCache.stats();
  return { type: 'cache', id: currentId, ...stats };
}

self.onmessage = function (event) {
  const message = event.data || {};
  if (message.type === 'clear-cache') {
    pipelineCache.clear();
    if (typeof DSA !== 'undefined' && typeof DSA.clearAlgorithmCaches === 'function') {
      DSA.clearAlgorithmCaches();
    }
    self.postMessage(describeCache());
    return;
  }
  if (message.type === 'cancel') {
    // Вычисления синхронные: прервать уже начатый проход нельзя, но новый
    // запрос с большим id отменит все ещё не начатые.
    latestId = Math.max(latestId, Number(message.id) || latestId);
    return;
  }
  if (message.type === 'render-frame') {
    const id = Number(message.id);
    if (Number.isFinite(id)) {
      const newer = latestId;
      latestId = Math.max(latestId, id);
      if (id < newer) {
        self.postMessage({ type: 'dropped', id });
        return;
      }
      currentId = id;
    }
    const { width, height, buffer, steps, scale, globalMask, tint, colorPolicy } = message;
    const started = performance.now();
    try {
      const image = { width, height, data: new Uint8ClampedArray(buffer) };
      let result = (steps && steps.length)
        ? DSA.applyPipeline(image, steps, {
          scale: Number(scale) || 1,
          globalMask: globalMask || null,
          colorPolicy: colorPolicy || 'legacy-srgb'
        })
        : image;
      if (tint && tint.enabled && tint.opacity > 0 && typeof DS_TINT !== 'undefined') {
        result = DS_TINT.apply(result, tint);
      }
      const elapsed = performance.now() - started;
      self.postMessage({
        type: 'frame-result',
        id,
        width: result.width,
        height: result.height,
        elapsed,
        buffer: result.data.buffer
      }, [result.data.buffer]);
    } catch (error) {
      self.postMessage({
        type: 'error',
        id,
        message: error && error.message ? error.message : String(error)
      });
    }
    return;
  }
  if (message.type !== 'render') return;
  const id = Number(message.id);
  if (Number.isFinite(id)) {
    const newer = latestId;
    latestId = Math.max(latestId, id);
    if (id < newer) {
      self.postMessage({ type: 'dropped', id });
      return;
    }
    currentId = id;
  }
  const { width, height, buffer, steps, scale, globalMask, sourceSignature, colorPolicy } = message;
  const started = performance.now();
  try {
    const image = {
      width,
      height,
      data: new Uint8ClampedArray(buffer)
    };
    const allSteps = steps || [];
    const activePolicy = colorPolicy || 'legacy-srgb';
    const baseSource = `${sourceSignature || 'source'}:${activePolicy}`;
    if (lastSource !== baseSource) {
      pipelineCache.clear();
      lastSource = baseSource;
    }
    // Включаем фактический размер кадра, чтобы fast- и full-превью не
    // конфликтовали и не сбрасывали кэш друг друга при переключении.
    const frameKey = `${baseSource}@${width}x${height}`;
    const keys = DSA_CACHE.prefixKeys(frameKey, allSteps, {
      scale: Number(scale) || 1,
      globalMask: globalMask || null
    });
    // Глобальная маска входит в ключ префикса; для композита в конце передаём
    // истинный исходник (originalImage), чтобы за маской не утекали префиксные шаги.
    const plan = allSteps.length
      ? pipelineCache.plan(keys)
      : { startIndex: 0, image: null };
    let resultStored = false;
    const result = DSA.applyPipeline(plan.image || image, allSteps, {
      scale: Number(scale) || 1,
      globalMask: globalMask || null,
      originalImage: image,
      colorPolicy: activePolicy,
      startIndex: plan.startIndex,
      onStep: (index, frame) => {
        const saved = pipelineCache.store(keys, index, frame);
        if (index === allSteps.length - 1) resultStored = saved;
      },
      onProgress: (done, total) => {
        self.postMessage({ type: 'progress', id, done, total });
      }
    });
    const elapsed = performance.now() - started;
    // Если буфер принадлежит записи кэша (свежесохранённой или возвращённой
    // из plan.image при полном попадании), передавать его напрямую нельзя —
    // transfer сделает его detached и сломает следующий рендер.
    const sharesCachedBuffer = Boolean(
      resultStored || (plan.image && result.data.buffer === plan.image.data.buffer)
    );
    const outgoing = sharesCachedBuffer ? new Uint8ClampedArray(result.data) : result.data;
    self.postMessage({
      type: 'result',
      id,
      width: result.width,
      height: result.height,
      elapsed,
      skipped: plan.startIndex,
      total: allSteps.length,
      cached: Boolean(plan.cached),
      fast: Boolean(message.fast),
      cache: pipelineCache.stats(),
      buffer: outgoing.buffer
    }, [outgoing.buffer]);
  } catch (error) {
    self.postMessage({
      type: 'error',
      id,
      message: error && error.message ? error.message : String(error)
    });
  }
};
