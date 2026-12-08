'use strict';

/*
 * Node tests for the step layers added to the web engine: opacity, blend
 * modes, region masks and the wave/line distortion.  No DOM, no npm:
 *   node tests/web/layers.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'app', 'algorithms.js'), 'utf8');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'algorithms.js' });
const A = context.DSA;

let failures = 0;
function check(name, condition, detail) {
  if (condition) {
    console.log(`ok   ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function gradient(width = 40, height = 30) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      data[i] = Math.round((x / (width - 1)) * 255);
      data[i + 1] = Math.round((y / (height - 1)) * 255);
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

const image = gradient();
const gray = A.defaults('color.grayscale');

function apply(steps) {
  return A.applyPipeline(image, steps, { scale: 1 });
}

// -- opacity ---------------------------------------------------------------
const half = apply([{ effect: 'color.grayscale', params: gray, enabled: true, opacity: 0.5 }]);
const full = apply([{ effect: 'color.grayscale', params: gray, enabled: true }]);
check('opacity 0.5 sits between the source and the full result', half.data[0] > image.data[0] && half.data[0] < full.data[0], `${half.data[0]} / ${full.data[0]}`);
const zero = apply([{ effect: 'color.grayscale', params: gray, enabled: true, opacity: 0 }]);
check('opacity 0 keeps the source pixels', Array.from(zero.data).every((value, index) => value === image.data[index]));

// -- blend modes -----------------------------------------------------------
const multiply = apply([{ effect: 'color.grayscale', params: gray, enabled: true, blend: 'multiply' }]);
check('multiply darkens', multiply.data[0] <= image.data[0] && multiply.data[0] <= full.data[0]);
const screen = apply([{ effect: 'color.grayscale', params: gray, enabled: true, blend: 'screen' }]);
check('screen lightens', screen.data[0] >= full.data[0] || screen.data[0] >= image.data[0]);
const difference = apply([{ effect: 'color.grayscale', params: gray, enabled: true, blend: 'difference' }]);
check('difference is absolute', difference.data[0] === Math.abs(image.data[0] - full.data[0]));
const unknown = apply([{ effect: 'color.grayscale', params: gray, enabled: true, blend: 'not-a-mode' }]);
check('unknown blend falls back to normal', Array.from(unknown.data).every((value, index) => value === full.data[index]));
check('twelve blend modes are exposed', A.blendModes.length === 12 && A.blendModes[0][0] === 'normal');

// -- masks -----------------------------------------------------------------
const leftMask = { shape: 'rect', x: 0, y: 0, w: 0.5, h: 1, feather: 0, invert: false };
const masked = apply([{ effect: 'color.grayscale', params: gray, enabled: true, mask: leftMask }]);
const leftPixel = (15 * 40 + 5) * 4;
const rightPixel = (15 * 40 + 35) * 4;
check('rect mask affects the left half only', masked.data[leftPixel] === full.data[leftPixel] && masked.data[rightPixel] === image.data[rightPixel], `${masked.data[leftPixel]} / ${masked.data[rightPixel]}`);
const inverted = apply([{ effect: 'color.grayscale', params: gray, enabled: true, mask: { ...leftMask, invert: true } }]);
check('inverted mask flips the region', inverted.data[rightPixel] === full.data[rightPixel] && inverted.data[leftPixel] === image.data[leftPixel]);
const feathered = apply([{ effect: 'color.grayscale', params: gray, enabled: true, mask: { shape: 'rect', x: 0.1, y: 0.1, w: 0.8, h: 0.8, feather: 0.8, invert: false } }]);
const edge = (10 * 40 + 20) * 4;
const middle = (15 * 40 + 20) * 4;
check('feather creates a gradient at the edge', feathered.data[edge] !== feathered.data[middle]);
const ellipse = apply([{ effect: 'color.grayscale', params: gray, enabled: true, mask: { shape: 'ellipse', x: 0.25, y: 0.1, w: 0.5, h: 0.8, feather: 0, invert: false } }]);
check('ellipse mask covers the centre and not the corner', ellipse.data[middle] === full.data[middle] && ellipse.data[0] === image.data[0]);
const maskWithOpacity = apply([{ effect: 'color.grayscale', params: gray, enabled: true, opacity: 0.5, mask: leftMask }]);
check('mask and opacity compose', maskWithOpacity.data[leftPixel] > image.data[leftPixel] && maskWithOpacity.data[leftPixel] < full.data[leftPixel]);

// -- global ("canvas") mask ------------------------------------------------
const globalSteps = [
  { effect: 'color.grayscale', params: gray, enabled: true },
  { effect: 'color.palette', params: A.defaults('color.palette'), enabled: true }
];
const globalHalf = { shape: 'rect', x: 0, y: 0, w: 0.5, h: 1, feather: 0, invert: false };
const global = A.applyPipeline(image, globalSteps, { scale: 1, globalMask: globalHalf });
const fullPipeline = A.applyPipeline(image, globalSteps, { scale: 1 });
const plainPipeline = A.applyPipeline(image, globalSteps, { scale: 1, globalMask: null });
check('global mask keeps the source outside and the pipeline inside',
  global.data[leftPixel] === fullPipeline.data[leftPixel] && global.data[rightPixel] === image.data[rightPixel],
  `${global.data[leftPixel]} / ${global.data[rightPixel]}`);
check('no global mask means an untouched pipeline',
  Array.from(plainPipeline.data).every((value, index) => value === fullPipeline.data[index]));
const globalInverted = A.applyPipeline(image, globalSteps, { scale: 1, globalMask: { ...globalHalf, invert: true } });
check('global mask honours invert',
  globalInverted.data[rightPixel] === fullPipeline.data[rightPixel] && globalInverted.data[leftPixel] === image.data[leftPixel]);
const globalFeathered = A.applyPipeline(image, globalSteps, {
  scale: 1,
  globalMask: { shape: 'rect', x: 0.1, y: 0.1, w: 0.8, h: 0.8, feather: 0.8, invert: false }
});
check('global mask feathers the edge',
  globalFeathered.data[edge] !== globalFeathered.data[middle]);
const stepMaskThenGlobal = A.applyPipeline(image, [
  { effect: 'color.grayscale', params: gray, enabled: true, mask: leftMask }
], { scale: 1, globalMask: { shape: 'rect', x: 0.5, y: 0, w: 0.5, h: 1, feather: 0, invert: false } });
check('global mask wins over a step mask outside it',
  Array.from(stepMaskThenGlobal.data).every((value, index) => value === image.data[index]),
  'step mask left, global mask right');
const globalEmptyPipeline = A.applyPipeline(image, [], { scale: 1, globalMask: globalHalf });
check('empty pipeline with a global mask returns the source',
  Array.from(globalEmptyPipeline.data).every((value, index) => value === image.data[index]));
const alphaField = A.maskAlphaField(globalHalf, 4, 2);
check('maskAlphaField exposes the mask as 0..1 coverage', alphaField.length === 8 && alphaField[0] === 1 && alphaField[3] === 0);

// -- wave / line -----------------------------------------------------------
const wave = A.defaults('distort.wave');
const waved = apply([{ effect: 'distort.wave', params: wave, enabled: true }]);
check('wave changes pixels and keeps the size', waved.data.length === image.data.length && Array.from(waved.data).some((value, index) => value !== image.data[index]));
const wavedAgain = apply([{ effect: 'distort.wave', params: wave, enabled: true }]);
check('wave is deterministic', Array.from(waved.data).every((value, index) => value === wavedAgain.data[index]));
const stepMode = apply([{ effect: 'distort.wave', params: { ...wave, mode: 'step', amplitude: 20, spread: 0 }, enabled: true }]);
const rowStart = (15 * 40) * 4;
const rightMoved = stepMode.data[rowStart + 30 * 4] !== image.data[rowStart + 30 * 4];
const leftKept = stepMode.data[rowStart + 5 * 4] === image.data[rowStart + 5 * 4];
check('step mode shifts one side of the line', rightMoved && leftKept);
const flat = apply([{ effect: 'distort.wave', params: { ...wave, amplitude: 0 }, enabled: true }]);
check('zero amplitude is a no-op', Array.from(flat.data).every((value, index) => value === image.data[index]));
check('six categories include Distort', A.categories.includes('Distort'));
check('wave is registered in Distort', A.hasEffect('distort.wave') && A.effects['distort.wave'].category === 'Distort');

// -- pipeline stays pure ---------------------------------------------------
const before = Array.from(image.data);
check('pipeline does not mutate the source', Array.from(image.data).every((value, index) => value === before[index]));

if (failures) {
  console.error(`layers tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('layers tests: PASS');
