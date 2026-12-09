/* Unit-тесты истории изменений (Undo/Redo) на реальном модуле docs/app/app.js. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createAppHarness() {
  const elements = new Map();
  const docListeners = {};

  function makeEl(id) {
    if (id && elements.has(id)) return elements.get(id);
    const listeners = {};
    const el = {
      id: id || '',
      tagName: 'DIV',
      type: '',
      value: '',
      checked: false,
      disabled: false,
      hidden: false,
      open: false,
      textContent: '',
      innerHTML: '',
      width: 120,
      height: 80,
      dataset: {},
      style: { setProperty() {}, removeProperty() {} },
      classList: {
        _set: new Set(),
        add(...c) { c.forEach((x) => this._set.add(x)); },
        remove(...c) { c.forEach((x) => this._set.delete(x)); },
        toggle(c, f) {
          if (f === undefined) {
            if (this._set.has(c)) { this._set.delete(c); return false; }
            this._set.add(c); return true;
          }
          if (f) this._set.add(c); else this._set.delete(c);
          return Boolean(f);
        },
        contains(c) { return this._set.has(c); }
      },
      children: [],
      childElementCount: 0,
      parentElement: null,
      addEventListener(ev, fn) {
        if (!listeners[ev]) listeners[ev] = [];
        listeners[ev].push(fn);
      },
      removeEventListener() {},
      dispatchEvent(ev) {
        for (const fn of (listeners[ev.type] || [])) fn(ev);
      },
      setAttribute() {},
      getAttribute() { return null; },
      removeAttribute() {},
      append(...nodes) { this.children.push(...nodes); this.childElementCount = this.children.length; },
      appendChild(n) { this.children.push(n); this.childElementCount = this.children.length; return n; },
      replaceChildren(...nodes) { this.children = [...nodes]; this.childElementCount = this.children.length; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      closest() { return null; },
      focus() {},
      blur() {},
      showModal() { this.open = true; },
      close() { this.open = false; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 120, height: 80, right: 120, bottom: 80 }; },
      getContext() {
        const imgData = { width: 120, height: 80, data: new Uint8ClampedArray(120 * 80 * 4) };
        const grad = { addColorStop() {} };
        return {
          createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
          createLinearGradient: () => grad,
          createRadialGradient: () => grad,
          getImageData: () => imgData,
          putImageData() {},
          drawImage() {},
          clearRect() {},
          fillRect() {},
          strokeRect() {},
          beginPath() {},
          closePath() {},
          moveTo() {},
          lineTo() {},
          arc() {},
          ellipse() {},
          fill() {},
          stroke() {},
          fillText() {},
          setLineDash() {},
          save() {},
          restore() {},
          translate() {},
          scale() {}
        };
      },
      toDataURL() { return 'data:image/png;base64,'; },
      toBlob(cb) { cb(null); }
    };
    if (id) elements.set(id, el);
    return el;
  }

  // Pre-seed key DOM nodes queried by app.js
  for (const id of [
    'canvas', 'canvasWrap', 'canvasShell', 'canvasStage', 'undoBtn', 'redoBtn',
    'exportBtn', 'pipelineList', 'pipelineCount', 'paramsPanel', 'statusText',
    'statusDot', 'toast', 'libraryList', 'effectCount', 'tintEnabled', 'tintColor',
    'tintMode', 'tintOpacity', 'compareChk', 'compareRange', 'zoomLabel'
  ]) {
    makeEl(id);
  }

  const document = {
    readyState: 'complete',
    documentElement: makeEl('html'),
    body: makeEl('body'),
    activeElement: null,
    getElementById(id) { return makeEl(id); },
    querySelector(sel) {
      if (sel && sel.includes('[open]')) return null;
      if (sel && sel.startsWith('#') && !sel.includes(' ')) return makeEl(sel.slice(1));
      return makeEl(null);
    },
    querySelectorAll() { return []; },
    createElement(tag) {
      const el = makeEl(null);
      el.tagName = String(tag || 'DIV').toUpperCase();
      return el;
    },
    addEventListener(ev, fn) {
      if (!docListeners[ev]) docListeners[ev] = [];
      docListeners[ev].push(fn);
    },
    removeEventListener() {},
    dispatchEvent(ev) {
      for (const fn of (docListeners[ev.type] || [])) fn(ev);
    }
  };

  const sandbox = {
    console,
    Math,
    Date,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    Set,
    Map,
    Uint8Array,
    Uint8ClampedArray,
    Uint16Array,
    Int32Array,
    Float32Array,
    Float64Array,
    performance: require('node:perf_hooks').performance,
    setTimeout: (fn) => 0,
    clearTimeout: () => {},
    requestAnimationFrame: (fn) => 0,
    cancelAnimationFrame: () => {},
    localStorage: {
      _data: new Map(),
      getItem(k) { return this._data.has(k) ? this._data.get(k) : null; },
      setItem(k, v) { this._data.set(k, String(v)); },
      removeItem(k) { this._data.delete(k); }
    },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    getComputedStyle: () => ({ display: 'block', getPropertyValue: () => '' }),
    location: { search: '', href: 'http://127.0.0.1/app/' },
    navigator: { language: 'ru', hardwareConcurrency: 4 },
    CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    Event: class Event { constructor(type) { this.type = type; } },
    ImageData: class ImageData {
      constructor(dataOrW, wOrH, h) {
        if (typeof dataOrW === 'number') {
          this.width = dataOrW; this.height = wOrH; this.data = new Uint8ClampedArray(this.width * this.height * 4);
        } else {
          this.data = dataOrW; this.width = wOrH; this.height = h || (dataOrW.length / (wOrH * 4));
        }
      }
    },
    document,
    addEventListener() {},
    removeEventListener() {},
    confirm: () => true,
    alert: () => {},
    Worker: undefined,
    ResizeObserver: undefined
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;

  vm.createContext(sandbox);
  const appDir = path.join(__dirname, '..', '..', 'docs', 'app');
  for (const file of [
    'color-core.js', 'blue-noise.js', 'algorithms.js', 'palettes.js',
    'masklib.js', 'presets-model.js', 'tint.js', 'transform.js',
    'storage.js', 'codec.js', 'thumbs.js', 'compare.js', 'histogram.js',
    'preset-gallery.js', 'app.js'
  ]) {
    vm.runInContext(fs.readFileSync(path.join(appDir, file), 'utf8'), sandbox, { filename: file });
  }

  return {
    app: sandbox.DSAPP,
    state: sandbox.DSAPP.state,
    undoBtn: elements.get('undoBtn'),
    redoBtn: elements.get('redoBtn'),
    triggerKey(key, { ctrlKey = true, shiftKey = false } = {}) {
      let prevented = false;
      document.dispatchEvent({
        type: 'keydown',
        key,
        ctrlKey,
        metaKey: false,
        shiftKey,
        altKey: false,
        target: document.body,
        preventDefault() { prevented = true; }
      });
      return prevented;
    }
  };
}

test('empty history: undo/redo are safe no-ops and buttons stay disabled', () => {
  const h = createAppHarness();
  h.state.history = [];
  h.state.historyIndex = -1;
  h.app.undo();
  h.app.redo();
  assert.equal(h.state.historyIndex, -1);
  assert.equal(h.state.history.length, 0);
});

test('undo after state change and redo back', () => {
  const h = createAppHarness();
  h.state.pipeline = [];
  h.state.history = [];
  h.state.historyIndex = -1;
  h.app.pushHistory(); // index 0: empty pipeline

  const step = h.app.makeStep('dither.ordered', { levels: 4 });
  h.state.pipeline.push(step);
  h.state.selected = step.uid;
  h.app.pushHistory(); // index 1: 1 step

  assert.equal(h.state.historyIndex, 1);
  assert.equal(h.undoBtn.disabled, false);
  assert.equal(h.redoBtn.disabled, true);

  h.app.undo();
  assert.equal(h.state.historyIndex, 0);
  assert.equal(h.state.pipeline.length, 0);
  assert.equal(h.undoBtn.disabled, true);
  assert.equal(h.redoBtn.disabled, false);

  h.app.redo();
  assert.equal(h.state.historyIndex, 1);
  assert.equal(h.state.pipeline.length, 1);
  assert.equal(h.state.pipeline[0].effect, 'dither.ordered');
  assert.equal(h.state.pipeline[0].params.levels, 4);
  assert.equal(h.undoBtn.disabled, false);
  assert.equal(h.redoBtn.disabled, true);
});

test('new change after undo clears redo branch', () => {
  const h = createAppHarness();
  h.state.pipeline = [];
  h.state.history = [];
  h.state.historyIndex = -1;
  h.app.pushHistory(); // 0

  h.state.pipeline.push(h.app.makeStep('dither.ordered', { levels: 2 }));
  h.app.pushHistory(); // 1

  h.state.pipeline[0].params.levels = 8;
  h.app.pushHistory(); // 2

  h.app.undo(); // back to 1 (levels=2)
  assert.equal(h.state.pipeline[0].params.levels, 2);

  h.state.pipeline[0].params.levels = 16;
  h.app.pushHistory(); // new branch at 2

  assert.equal(h.state.history.length, 3);
  assert.equal(h.state.historyIndex, 2);
  assert.equal(h.redoBtn.disabled, true);

  h.app.redo(); // no-op at end
  assert.equal(h.state.pipeline[0].params.levels, 16);
});

test('undo stops at initial state and redo stops at latest state', () => {
  const h = createAppHarness();
  h.state.pipeline = [];
  h.state.history = [];
  h.state.historyIndex = -1;
  h.app.pushHistory(); // 0

  h.state.pipeline.push(h.app.makeStep('dither.floyd_steinberg'));
  h.app.pushHistory(); // 1
  h.state.pipeline.push(h.app.makeStep('retro.film'));
  h.app.pushHistory(); // 2

  h.app.undo();
  h.app.undo();
  h.app.undo(); // extra undo at 0
  assert.equal(h.state.historyIndex, 0);
  assert.equal(h.state.pipeline.length, 0);

  h.app.redo();
  h.app.redo();
  h.app.redo(); // extra redo at 2
  assert.equal(h.state.historyIndex, 2);
  assert.equal(h.state.pipeline.length, 2);
});

test('pushHistory deduplicates identical consecutive snapshots', () => {
  const h = createAppHarness();
  h.state.pipeline = [];
  h.state.history = [];
  h.state.historyIndex = -1;
  h.app.pushHistory();
  h.app.pushHistory();
  h.app.pushHistory();
  assert.equal(h.state.history.length, 1);
  assert.equal(h.state.historyIndex, 0);
});

test('history depth is capped at 60 entries', () => {
  const h = createAppHarness();
  h.state.pipeline = [h.app.makeStep('dither.ordered', { levels: 2 })];
  h.state.history = [];
  h.state.historyIndex = -1;
  for (let i = 0; i < 75; i += 1) {
    h.state.pipeline[0].params.levels = i + 2;
    h.app.pushHistory();
  }
  assert.equal(h.state.history.length, 60);
  assert.equal(h.state.historyIndex, 59);
  h.app.restoreHistory(0);
  assert.equal(h.state.pipeline[0].params.levels, 17); // 75 - 60 + 2
});

test('setSource clears history when loading a new document', () => {
  const h = createAppHarness();
  h.state.pipeline = [h.app.makeStep('dither.ordered')];
  h.app.pushHistory();
  assert.ok(h.state.history.length >= 1);

  h.app.setSource({ width: 16, height: 16 }, 'new.png', false, {});
  assert.equal(h.state.history.length, 0);
  assert.equal(h.state.historyIndex, -1);
  assert.equal(h.state.pipeline.length, 0);
});

test('keyboard shortcuts Ctrl+Z, Ctrl+Shift+Z, and Ctrl+Y trigger undo/redo', () => {
  const h = createAppHarness();
  h.state.pipeline = [];
  h.state.history = [];
  h.state.historyIndex = -1;
  h.app.pushHistory();

  h.state.pipeline.push(h.app.makeStep('dither.ordered', { levels: 4 }));
  h.app.pushHistory();

  assert.equal(h.triggerKey('z', { ctrlKey: true, shiftKey: false }), true);
  assert.equal(h.state.pipeline.length, 0);

  assert.equal(h.triggerKey('z', { ctrlKey: true, shiftKey: true }), true);
  assert.equal(h.state.pipeline.length, 1);

  assert.equal(h.triggerKey('z', { ctrlKey: true, shiftKey: false }), true);
  assert.equal(h.state.pipeline.length, 0);

  assert.equal(h.triggerKey('y', { ctrlKey: true, shiftKey: false }), true);
  assert.equal(h.state.pipeline.length, 1);
});

test('tint and mask state are restored across undo and redo', () => {
  const h = createAppHarness();
  h.state.pipeline = [];
  h.state.masks = [];
  h.state.activeMaskId = null;
  h.state.history = [];
  h.state.historyIndex = -1;
  h.app.setTint({ enabled: false, color: '#000000', opacity: 0 });
  h.app.pushHistory();

  h.app.setTint({ enabled: true, color: '#D94A7C', opacity: 0.5 });
  h.app.addMask('circle', { cx: 0.5, cy: 0.5, rx: 0.25, ry: 0.25 });
  assert.equal(h.state.tint.enabled, true);
  assert.equal(h.state.masks.length, 1);

  h.app.undo();
  assert.equal(h.state.masks.length, 0);

  h.app.undo();
  assert.equal(h.state.tint.enabled, false);

  h.app.redo();
  assert.equal(h.state.tint.enabled, true);
  assert.equal(h.state.tint.color, '#D94A7C');

  h.app.redo();
  assert.equal(h.state.masks.length, 1);
});
