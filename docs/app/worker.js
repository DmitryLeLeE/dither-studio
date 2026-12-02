/* Dither Studio Web — background render worker.
 *
 * Считает pipeline в фоне и кэширует промежуточные кадры (cache.js): при правке
 * последнего параметра пересчитывается только последний шаг, а не весь
 * конвейер. Кэш живёт в worker'е и сбрасывается сменой источника.
 */
/* global DSA, DSA_CACHE */
importScripts('blue-noise.js', 'algorithms.js', 'cache.js');

const pipelineCache = DSA_CACHE.createPipelineCache({ entries: 12, maxPixels: 12000000 });
let lastSource = null;

function describeCache() {
  const stats = pipelineCache.stats();
  return { type: 'cache', ...stats };
}

self.onmessage = function (event) {
  const message = event.data || {};
  if (message.type === 'clear-cache') {
    pipelineCache.clear();
    self.postMessage(describeCache());
    return;
  }
  if (message.type !== 'render') return;
  const { id, width, height, buffer, steps, scale, globalMask, sourceSignature } = message;
  const started = performance.now();
  try {
    const image = {
      width,
      height,
      data: new Uint8ClampedArray(buffer)
    };
    const allSteps = steps || [];
    const signature = sourceSignature || `${width}x${height}`;
    if (lastSource !== signature) {
      pipelineCache.clear();
      lastSource = signature;
    }
    const keys = DSA_CACHE.prefixKeys(signature, allSteps, {
      scale: Number(scale) || 1,
      globalMask: globalMask || null
    });
    // Глобальная маска композитится с настоящим источником, а не с префиксом,
    // поэтому с ней кэш не используем.
    const plan = allSteps.length && !globalMask
      ? pipelineCache.plan(keys)
      : { startIndex: 0, image: null };
    const result = DSA.applyPipeline(plan.image || image, allSteps, {
      scale: Number(scale) || 1,
      globalMask: globalMask || null,
      startIndex: plan.startIndex,
      onStep: (index, frame) => {
        // С глобальной маской кэш не читается (маска композитится с настоящим
        // источником), поэтому и писать кадры не стоит: они только вытесняют
        // полезные префиксы из LRU.
        if (!globalMask) pipelineCache.store(keys, index, frame);
      },
      onProgress: (done, total) => {
        self.postMessage({ type: 'progress', id, done, total });
      }
    });
    const elapsed = performance.now() - started;
    // Кадр лежит в кэше: передавать его буфер нельзя — он станет detached и
    // сломает следующий рендер, который возьмёт этот же кадр как префикс.
    const outgoing = pipelineCache.stats().stored > 0
      ? new Uint8ClampedArray(result.data)
      : result.data;
    self.postMessage({
      type: 'result',
      id,
      width: result.width,
      height: result.height,
      elapsed,
      skipped: plan.startIndex,
      total: allSteps.length,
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
