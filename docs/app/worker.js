/* Dither Studio Web — background render worker. */
/* global DSA, BLUE_NOISE */
importScripts('blue-noise.js', 'algorithms.js');

self.onmessage = function (event) {
  const message = event.data || {};
  if (message.type !== 'render') return;
  const { id, width, height, buffer, steps, scale, globalMask } = message;
  const started = performance.now();
  try {
    const image = {
      width,
      height,
      data: new Uint8ClampedArray(buffer)
    };
    const result = DSA.applyPipeline(image, steps || [], {
      scale: Number(scale) || 1,
      globalMask: globalMask || null,
      onProgress: (done, total) => {
        self.postMessage({ type: 'progress', id, done, total });
      }
    });
    const elapsed = performance.now() - started;
    self.postMessage({
      type: 'result',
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
};
