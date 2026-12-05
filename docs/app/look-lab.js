/* Dither Studio Web — Look Lab (2.6).
 *
 * Пространство исследования: девять вариантов одного кадра, собранных из
 * существующего реестра эффектов (без псевдоэффектов). Модель (RNG, рецепты,
 * remix, план контактного листа) не трогает DOM и проверяется в node; UI
 * работает только в браузере.
 *
 * Правила, которые модель соблюдает:
 *  - Seed детерминирован: один и тот же seed + профиль дают тот же набор;
 *  - параметры берутся из реестра DSA.effects и зажимаются в min/max;
 *  - варианты различаются подписью шагов, дубликаты отбрасываются;
 *  - исходник не меняется: результат живёт в карточке до «Применить».
 */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------ модель */
  function hashSeed(value) {
    const text = String(value == null ? '' : value);
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function mulberry32(seed) {
    let state = seed >>> 0;
    return function next() {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rand(rng, min, max) {
    return min + rng() * (max - min);
  }

  function randInt(rng, min, max) {
    return Math.floor(rand(rng, min, max + 1));
  }

  function pick(rng, list) {
    return list[Math.floor(rng() * list.length) % list.length];
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function round(value, digits) {
    const factor = Math.pow(10, digits || 0);
    return Math.round(value * factor) / factor;
  }

  const PROFILES = {
    subtle: { id: 'subtle', title: 'Subtle', spread: 0.55, extras: 0 },
    balanced: { id: 'balanced', title: 'Balanced', spread: 1, extras: 1 },
    experimental: { id: 'experimental', title: 'Experimental', spread: 1.55, extras: 2 },
    extreme: { id: 'extreme', title: 'Extreme', spread: 2.1, extras: 3 }
  };

  const QUALITY = {
    fast: { id: 'fast', title: 'Быстро', side: 300 },
    balanced: { id: 'balanced', title: 'Баланс', side: 460 },
    high: { id: 'high', title: 'Высоко', side: 720 }
  };

  const PALETTES = {
    oneBit: '1bit', gameboy: 'gameboy', c64: 'c64', cga: 'cga', pico8: 'pico8', zx: 'zx',
    nes: 'nes', teletext: 'teletext', amber: 'amber', green: 'green', gray4: 'gray4',
    riso: 'riso_muted', risoFluo: 'riso_fluo', paper: 'mono_warm', cool: 'mono_cool', acid: 'acid'
  };

  /* Нормализация под кадр: тёмный исходник получает небольшой подъём, светлый —
   * лёгкое затемнение. Это первый шаг большинства рецептов; без него Algorithms
   * «1-Bit» на тёмном кадре дал бы почти чёрный лист. */
  function normalizeStep(stats) {
    const mean = stats && Number.isFinite(stats.mean) ? stats.mean : 128;
    const exposure = clamp((128 - mean) / 255 * 0.75, -0.35, 0.45);
    const contrast = stats && Number.isFinite(stats.contrast)
      ? clamp(0.1 + (0.55 - stats.contrast) * 0.25, 0.02, 0.24)
      : 0.1;
    return { effect: 'color.tone', params: { exposure: round(exposure, 2), contrast: round(contrast, 2) } };
  }

  /* Рецепты. «extras» добавляются только на высоких профилях: сложность растёт
   * вместе с профилем, а не случайно. */
  const RECIPES = [
    {
      id: 'newsprint', title: 'Newsprint', note: 'Газетный растр 45°',
      steps: [
        { effect: 'color.grayscale', params: {} },
        { effect: 'halftone.am', params: { cell: 8, angle: 45, shape: 'round', dot_gain: 0.14, ink: '#141414', paper: '#F3EEE2' } }
      ],
      extras: [
        { effect: 'pattern.crosshatch', params: { spacing: 14, level: 2, thickness: 0.3, ink: '#202020', paper: '#F5EFE3' } },
        { effect: 'print.paper', params: { strength: 0.4, grain: 0.3, stains: 0.2 } }
      ]
    },
    {
      id: 'riso', title: 'Risograph', note: 'Две краски, сдвиг приводки',
      steps: [
        { effect: 'color.tone', params: { saturation: 0.35, contrast: 0.12 } },
        { effect: 'halftone.riso', params: { cell: 9, angle1: 15, angle2: 75, dot_gain: 0.12, second_density: 0.45, misregistration: 2, grain: 0.18, ink1: '#E2452F', ink2: '#1F4E8C', paper: '#F3EDE1' } }
      ],
      extras: [
        { effect: 'print.ink_bleed', params: { spread: 2, amount: 0.35, threshold: 0.5 } },
        { effect: 'print.paper', params: { strength: 0.35, fiber_scale: 2.4 } }
      ]
    },
    {
      id: 'engraving', title: 'Vintage Engraving', note: 'Гравировка, штрих по форме',
      steps: [
        { effect: 'color.grayscale', params: {} },
        { effect: 'print.engraving', params: { line_density: 12, angle_primary: 35, angle_secondary: 125, crosshatch: 0.5, stroke_width: 1.6, contrast: 0.15 } }
      ],
      extras: [
        { effect: 'print.paper', params: { strength: 0.5, grain: 0.4, stains: 0.25, color: '#F4ECD8' } },
        { effect: 'color.levels', params: { black: 0.03, white: 0.95, gamma: 1.05 } }
      ]
    },
    {
      id: 'gameboy', title: 'Game Boy', note: 'Четыре зелёных тона',
      steps: [
        { effect: 'color.palette', params: { palette: PALETTES.gameboy } },
        { effect: 'dither.ordered', params: { matrix: 4, palette: PALETTES.gameboy, strength: 0.8, pixel: 2 } }
      ],
      extras: [
        { effect: 'retro.lcd', params: { block: 4, grid: 0.35, ghost: 0.15 } },
        { effect: 'retro.scanlines', params: { spacing: 3, thickness: 0.4, opacity: 0.18 } }
      ]
    },
    {
      id: 'console', title: 'Retro Console', note: 'Палитра эпохи 8/16 бит',
      steps: [
        { effect: 'color.palette', params: { palette: 'c64' } },
        { effect: 'dither.error_diffusion', params: { algorithm: 'atkinson', palette: 'c64', pixel: 2, space: 'oklab' } }
      ],
      extras: [
        { effect: 'retro.crt', params: { curvature: 0.2, bloom: 0.15, vignette: 0.2 } },
        { effect: 'retro.crt_mask', params: { kind: 'aperture', scale: 2, strength: 0.2 } }
      ]
    },
    {
      id: 'stipple', title: 'Stipple', note: 'Точки по тону',
      steps: [
        { effect: 'color.grayscale', params: {} },
        { effect: 'print.stipple', params: { dot_size: 3, density: 0.55, spacing: 5, threshold: 0.2, distribution: 'poisson' } }
      ],
      extras: [
        { effect: 'print.paper', params: { strength: 0.4, grain: 0.35 } },
        { effect: 'color.tone', params: { contrast: 0.18 } }
      ]
    },
    {
      id: 'mono', title: 'Monochrome', note: 'Ч/б через blue-noise',
      steps: [
        { effect: 'color.grayscale', params: { method: 'luminance' } },
        { effect: 'dither.blue_noise', params: { palette: PALETTES.oneBit, strength: 1, pixel: 2 } }
      ],
      extras: [
        { effect: 'color.levels', params: { black: 0.05, white: 0.92, gamma: 1.1 } },
        { effect: 'glitch.noise', params: { amount: 0.01, monochrome: true } }
      ]
    },
    {
      id: 'film', title: 'Analog Film', note: 'Плёнка: зерно и ореол',
      steps: [
        { effect: 'color.tone', params: { saturation: 0.9, contrast: 0.08 } },
        { effect: 'retro.film', params: { grain: 0.16, halation: 0.4, weave: 0.8, dust: 0.2, fade: 0.12, warmth: 0.2 } }
      ],
      extras: [
        { effect: 'retro.vignette', params: { strength: 0.2, radius: 0.62, softness: 0.6 } },
        { effect: 'color.gradient_map', params: { blend: 0.25, contrast: 0.05 } }
      ]
    },
    {
      id: 'glitch', title: 'Glitch Art', note: 'Сдвиги и повреждения',
      steps: [
        { effect: 'glitch.channel_shift', params: { offset: 3, angle: 0 } },
        { effect: 'glitch.slice', params: { count: 12, thickness: 30, offset: 18 } }
      ],
      extras: [
        { effect: 'glitch.datamosh', params: { block: 40, intensity: 0.7, smear: 0.6 } },
        { effect: 'glitch.pixel_sort', params: { direction: 'horizontal', key: 'luminance', low: 0.3, high: 0.7 } },
        { effect: 'glitch.jpeg', params: { quality: 40, corruption: 0.03 } }
      ]
    },
    {
      id: 'experimental', title: 'Experimental', note: 'Смешанная техника',
      steps: [
        { effect: 'color.grayscale', params: {} },
        { effect: 'dither.error_diffusion', params: { algorithm: 'riemersma', palette: PALETTES.oneBit, pixel: 3 } }
      ],
      extras: [
        { effect: 'print.ink_bleed', params: { spread: 3, amount: 0.6, threshold: 0.45 } },
        { effect: 'pattern.moire', params: { frequency_a: 24, frequency_b: 27, contrast: 0.25, amplitude: 0.4 } },
        { effect: 'distort.displacement', params: { horizontal_scale: 20, vertical_scale: 10, strength: 0.5 } }
      ]
    },
    {
      id: 'halftone', title: 'Halftone', note: 'Классический растр',
      steps: [
        { effect: 'halftone.cmyk', params: { cell: 10, black: 0.7, ink_limit: 300, paper: '#FBFAF5' } }
      ],
      extras: [
        { effect: 'halftone.fm', params: { dot_gain: 0.2 } },
        { effect: 'print.paper', params: { strength: 0.3 } }
      ]
    },
    {
      id: 'pixel', title: 'Pixel Art', note: 'Крупный пиксель и палитра',
      steps: [
        { effect: 'retro.pixelate', params: { block: 8, mode: 'average' } },
        { effect: 'color.palette', params: { palette: 'pico8' } }
      ],
      extras: [
        { effect: 'dither.ordered', params: { matrix: 2, palette: 'pico8', strength: 0.5 } },
        { effect: 'retro.posterize', params: { levels: 8 } }
      ]
    }
  ];

  const RECIPE_BY_ID = {};
  RECIPES.forEach((recipe) => { RECIPE_BY_ID[recipe.id] = recipe; });

  /* Зажим числовых параметров по реестру: рецепт может попросить что угодно,
   * движок получит только валидное. */
  function clampParams(steps, registry) {
    const out = [];
    (steps || []).forEach((step) => {
      if (!step || !registry || !registry[step.effect]) return;
      const def = registry[step.effect];
      const params = {};
      def.params.forEach((param) => {
        const value = step.params && Object.prototype.hasOwnProperty.call(step.params, param.key)
          ? step.params[param.key]
          : param.default;
        if (value == null) return;
        if (param.type === 'range' || param.type === 'int') {
          const numeric = Number(value);
          if (!Number.isFinite(numeric)) return;
          const min = param.min == null ? -Infinity : param.min;
          const max = param.max == null ? Infinity : param.max;
          params[param.key] = param.type === 'int' ? Math.round(clamp(numeric, min, max)) : clamp(numeric, min, max);
        } else {
          params[param.key] = value;
        }
      });
      out.push({ effect: step.effect, params, enabled: true, opacity: 1, blend: 'normal' });
    });
    return out;
  }

  /* Разброс параметров: только числа, и только в пределах min/max из реестра. */
  function jitterSteps(steps, rng, spread, registry) {
    return steps.map((step) => {
      const def = registry && registry[step.effect];
      if (!def) return step;
      const params = Object.assign({}, step.params);
      def.params.forEach((param) => {
        if (param.type !== 'range' && param.type !== 'int') return;
        if (param.key === 'seed') return;
        const value = Number(params[param.key]);
        if (!Number.isFinite(value)) return;
        const min = param.min == null ? 0 : param.min;
        const max = param.max == null ? 1 : param.max;
        const span = max - min;
        if (!(span > 0)) return;
        // Чувствительные к пересвету параметры двигаем мягче.
        const sensitive = ['black', 'white', 'threshold', 'exposure'].includes(param.key) ? 0.35 : 1;
        const delta = (rng() - 0.5) * 2 * span * 0.09 * spread * sensitive;
        const next = clamp(value + delta, min, max);
        params[param.key] = param.type === 'int' ? Math.round(next) : round(next, 3);
      });
      params.seed = hashSeed(step.effect + ':' + Math.floor(rng() * 1e9)) % 2147483647;
      return { effect: step.effect, params, enabled: true, opacity: 1, blend: 'normal' };
    });
  }

  function signature(steps) {
    return (steps || []).map((step) => {
      if (!step) return '';
      const keys = Object.keys(step.params || {}).sort();
      return step.effect + '(' + keys.map((key) => key + '=' + JSON.stringify(step.params[key])).join(',') + ')';
    }).join('|');
  }

  function recipeTitle(recipe, index) {
    const suffix = 'ABCDEFGHI'[index % 9] || String(index + 1);
    return recipe.title + ' ' + suffix;
  }

  function effectLabels(steps, registry) {
    const names = [];
    (steps || []).forEach((step) => {
      const def = registry && registry[step.effect];
      if (def && !names.includes(def.name)) names.push(def.name);
    });
    return names;
  }

  /* План варианта: рецепт + seed + профиль. Чистая функция — тот же вход даёт
   * тот же выход, поэтому Seed воспроизводим и его можно скопировать. */
  function buildVariant(options) {
    const opts = options || {};
    const registry = opts.registry || {};
    const recipe = typeof opts.recipe === 'string' ? RECIPE_BY_ID[opts.recipe] : opts.recipe;
    if (!recipe) return null;
    const profile = PROFILES[opts.profile] || PROFILES.balanced;
    const quality = QUALITY[opts.quality] || QUALITY.balanced;
    const strength = clamp(Number(opts.strength == null ? 1 : opts.strength), 0, 1.5);
    const complexity = clamp(Number(opts.complexity == null ? 0.5 : opts.complexity), 0, 1);
    const seed = (opts.seed == null ? 1 : opts.seed) >>> 0;
    const rng = mulberry32(seed);
    const extrasLimit = Math.min(recipe.extras.length, Math.round(profile.extras * complexity * 2));
    const extras = (recipe.extras || []).slice(0, extrasLimit);
    const baseSteps = [normalizeStep(opts.stats || {})].concat(recipe.steps, extras);
    const jittered = jitterSteps(baseSteps, rng, profile.spread * strength, registry);
    const steps = clampParams(jittered, registry);
    if (!steps.length) return null;
    const labels = effectLabels(steps, registry);
    return {
      recipeId: recipe.id,
      title: recipe.title,
      note: recipe.note,
      seed,
      profile: profile.id,
      quality: quality.id,
      steps,
      signature: signature(steps),
      meta: labels.join(' · '),
      complexity: steps.length
    };
  }

  function shuffle(rng, list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  /* Набор из N вариантов без повторов рецептов (пока рецептов хватает). */
  function generatePlan(options) {
    const opts = options || {};
    const count = Math.max(1, Math.min(12, Number(opts.count) || 9));
    const seed = (opts.seed == null ? Date.now() : opts.seed) >>> 0;
    const exclude = new Set(opts.exclude || []);
    const rng = mulberry32(hashSeed('plan:' + seed + ':' + (opts.profile || 'balanced')));
    const available = RECIPES.filter((recipe) => !exclude.has(recipe.id));
    const pool = (available.length >= count ? available : RECIPES);
    let order = shuffle(rng, pool).slice(0, count);
    while (order.length < count) order = order.concat(shuffle(rng, RECIPES));
    const used = new Set();
    const seen = new Set();
    const variants = [];
    for (let index = 0; index < count; index += 1) {
      const recipe = order[index];
      let variant = null;
      for (let attempt = 0; attempt < 6 && !variant; attempt += 1) {
        const variantSeed = hashSeed(seed + ':' + recipe.id + ':' + index + ':' + attempt) >>> 0;
        const candidate = buildVariant({
          recipe,
          seed: variantSeed,
          registry: opts.registry,
          profile: opts.profile,
          strength: opts.strength,
          complexity: opts.complexity,
          quality: opts.quality,
          stats: opts.stats
        });
        if (!candidate) continue;
        if (seen.has(candidate.signature) && attempt < 5) continue;
        candidate.title = recipeTitle(recipe, index);
        candidate.slot = index;
        variant = candidate;
      }
      if (variant) {
        seen.add(variant.signature);
        used.add(recipe.id);
        variants.push(variant);
      }
    }
    return variants;
  }

  /* Один слот: «обновить карточку» — новый рецепт там, где это возможно. */
  function regenerateSlot(options) {
    const opts = options || {};
    const registry = opts.registry || {};
    const exclude = new Set(opts.exclude || []);
    const seed = (opts.seed == null ? 1 : opts.seed) >>> 0;
    const rng = mulberry32(hashSeed('slot:' + seed + ':' + (opts.slot || 0)));
    const available = RECIPES.filter((recipe) => !exclude.has(recipe.id));
    const pool = available.length ? available : RECIPES;
    const recipe = pick(rng, pool);
    let variant = null;
    for (let attempt = 0; attempt < 5 && !variant; attempt += 1) {
      variant = buildVariant({
        recipe,
        seed: hashSeed(seed + ':' + recipe.id + ':' + (opts.slot || 0) + ':' + attempt) >>> 0,
        registry,
        profile: opts.profile,
        strength: opts.strength,
        complexity: opts.complexity,
        quality: opts.quality,
        stats: opts.stats
      });
    }
    if (variant) {
      variant.title = recipeTitle(recipe, Number(opts.slot) || 0);
      variant.slot = Number(opts.slot) || 0;
    }
    return variant;
  }

  /* Remix двух вариантов: шаг с тем же эффектом интерполируется по числам;
   * шаги разных эффектов чередуются, а не смешиваются математически. Цвета и
   * варианты выбора переносятся от одного из родителей целиком. */
  function remix(stepsA, stepsB, options) {
    const opts = options || {};
    const registry = opts.registry || {};
    const seed = (opts.seed == null ? 1 : opts.seed) >>> 0;
    const rng = mulberry32(hashSeed('remix:' + seed));
    const a = clampParams(stepsA, registry);
    const b = clampParams(stepsB, registry);
    if (!a.length || !b.length) return null;
    const t = Number.isFinite(opts.mix) ? clamp(opts.mix, 0, 1) : rand(rng, 0.35, 0.65);
    const byEffect = new Map();
    b.forEach((step) => {
      if (!byEffect.has(step.effect)) byEffect.set(step.effect, step);
    });
    const merged = [];
    const used = new Set();
    a.forEach((step) => {
      const twin = byEffect.get(step.effect);
      if (!twin) {
        merged.push(step);
        return;
      }
      used.add(step.effect);
      const def = registry[step.effect];
      const params = {};
      (def ? def.params : []).forEach((param) => {
        const left = step.params[param.key];
        const right = twin.params[param.key];
        if (param.type === 'range' || param.type === 'int') {
          const ln = Number(left);
          const rn = Number(right);
          if (Number.isFinite(ln) && Number.isFinite(rn)) {
            const mixed = ln + (rn - ln) * t;
            params[param.key] = param.type === 'int' ? Math.round(mixed) : round(mixed, 3);
            return;
          }
        }
        // Не числовой параметр: выбираем сторону, иначе получилась бы ерунда
        // вроде интерполяции цвета и угла.
        params[param.key] = rng() < 0.5 ? left : right;
      });
      merged.push({ effect: step.effect, params, enabled: true, opacity: 1, blend: 'normal' });
    });
    b.forEach((step) => {
      if (!used.has(step.effect) && !merged.some((entry) => entry.effect === step.effect)) {
        merged.push(step);
      }
    });
    const capped = merged.slice(0, 8);
    const steps = clampParams(capped, registry);
    if (!steps.length) return null;
    return {
      title: 'Remix',
      note: 'Смешение двух вариантов',
      steps,
      signature: signature(steps),
      meta: effectLabels(steps, registry).join(' · '),
      seed,
      mix: round(t, 2)
    };
  }

  /* Годен ли результат: полностью чёрный/белый кадр или «нет контраста» —
   * брак генерации, его пересчитывают с другим seed. */
  function degenerate(stats) {
    if (!stats || !Number.isFinite(stats.mean)) return false;
    return stats.mean < 10 || stats.mean > 245 || Number(stats.contrast) < 0.012;
  }

  /* Сколько раз спасают вариант-брак, прежде чем оставить как есть. */
  const MAX_RESCUE = 5;

  /* План спасения брака: сначала другой seed (брак от джиттера), затем другой
   * рецепт (структурный брак — например, растр по очень тёмному кадру — seed не
   * лечит, сколько его ни меняй). Чистая функция: UI только исполняет решение. */
  function rescuePlan(options) {
    const opts = options || {};
    const attempt = Math.max(0, Math.round(Number(opts.attempt) || 0));
    if (!degenerate(opts.stats) || attempt >= MAX_RESCUE) return { mode: 'stop', attempt };
    const seed = hashSeed(String(opts.seed == null ? 1 : opts.seed) + ':rescue' + (attempt + 1)) >>> 0;
    if (attempt < 2) return { mode: 'seed', attempt: attempt + 1, seed };
    const used = Array.isArray(opts.exclude) ? opts.exclude.slice() : [];
    if (opts.recipeId && used.indexOf(opts.recipeId) === -1) used.push(opts.recipeId);
    // На очень тёмном кадре палитровые рецепты (Game Boy, CRT) загоняют пиксели
    // в самый тёмный цвет палитры — сколько seed ни меняй. Исключаем их, чтобы
    // спасение уходило в тональные рецепты, а не крутилось по кругу.
    if (opts.stats && Number(opts.stats.mean) < 25) {
      RECIPES.forEach((recipe) => {
        const paletteBased = Array.isArray(recipe.steps)
          && recipe.steps.some((step) => step.effect === 'color.palette');
        if (paletteBased && used.indexOf(recipe.id) === -1) used.push(recipe.id);
      });
    }
    return { mode: 'recipe', attempt: attempt + 1, seed, exclude: used };
  }

  /* План контактного листа: только геометрия, без DOM. */
  function contactSheetPlan(options) {
    const opts = options || {};
    const count = Math.max(1, Number(opts.count) || 9);
    const cols = clamp(Math.round(Number(opts.columns) || 3), 1, 6);
    const tileW = Math.max(80, Number(opts.tileW) || 360);
    const tileH = Math.max(60, Number(opts.tileH) || 270);
    const gap = Math.max(0, Number(opts.gap) || 16);
    const headerH = Math.max(0, Number(opts.headerH) || 46);
    const margin = Math.max(0, Number(opts.margin) || 28);
    const rows = Math.ceil(count / cols);
    const width = margin * 2 + cols * tileW + (cols - 1) * gap;
    const height = margin * 2 + rows * (tileH + headerH) + (rows - 1) * gap;
    const cells = [];
    for (let index = 0; index < count; index += 1) {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const x = margin + col * (tileW + gap);
      const y = margin + row * (tileH + headerH + gap);
      cells.push({ index, x, y, w: tileW, h: tileH, headerY: y + headerH - 8, imageY: y + headerH });
    }
    return { width, height, cols, rows, cells, margin, gap, tileW, tileH, headerH };
  }

  const api = {
    hashSeed,
    mulberry32,
    PROFILES,
    QUALITY,
    RECIPES,
    buildVariant,
    generatePlan,
    regenerateSlot,
    remix,
    signature,
    degenerate,
    rescuePlan,
    MAX_RESCUE,
    normalizeStep,
    contactSheetPlan,
    effectLabels,
    recipeTitle
  };

  /* --------------------------------------------------------------- браузер UI */
  if (typeof root.document === 'undefined' || !root.document) {
    root.DSA_LOOKLAB = api;
    return;
  }

  const doc = root.document;
  const el = (root.DSSTUDIO && root.DSSTUDIO.el) || null;
  const SLOTS = 9;

  function studio() {
    return root.DSSTUDIO;
  }

  function app() {
    return root.DSAPP;
  }

  function registry() {
    return root.DSA ? root.DSA.effects : null;
  }

  function effectsName() {
    return registry() || {};
  }

  function ui() {
    const S = studio();
    const state = {
      view: null,
      variants: new Array(SLOTS).fill(null),
      plan: [],
      seed: 0,
      profile: 'balanced',
      quality: 'balanced',
      strength: 1,
      complexity: 0.5,
      columns: 3,
      compare: false,
      image: null,
      imageStats: null,
      token: 0,
      queue: [],
      busy: false,
      cache: new Map(),
      selected: null,
      favorites: new Set()
    };

    function currentSource() {
      const apps = app();
      if (!apps || !apps.state.sourceCanvas) return null;
      const side = (QUALITY[state.quality] || QUALITY.balanced).side;
      const image = S.sourceImage(side);
      if (!image) return null;
      state.imageStats = S.imageStats(image);
      return image;
    }

    function canvasOf(variant) {
      return variant && variant.canvas ? variant.canvas : null;
    }

    function drawInto(canvas, image) {
      if (!canvas || !image) return;
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      const data = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
      ctx.putImageData(data, 0, 0);
    }

    /* Строка карточки собирается заново при каждом завершении рендера — в том
     * числе на кэше и на ошибке. Иначе карточка навсегда оставалась с
     * «считаю…», как только срабатывал кэш или падал один эффект. */
    function displayMeta(variant, ms) {
      const translate = (text) => (root.DS_I18N && typeof root.DS_I18N.t === 'function' ? root.DS_I18N.t(text) : text);
      const names = effectLabels(variant.steps, effectsName()).map(translate).join(' · ');
      const count = variant.steps.length;
      const english = root.DS_I18N && root.DS_I18N.language === 'en';
      const stepsText = english
        ? count + (count === 1 ? ' step' : ' steps')
        : count + ' ' + (count % 10 === 1 && count % 100 !== 11 ? 'шаг'
          : (count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 10 || count % 100 >= 20) ? 'шага' : 'шагов'));
      return names + ' · ' + stepsText + ' · ' + ms + (english ? ' ms' : ' мс');
    }

    function writeMeta(slot, variant, ms) {
      const cardNode = state.view ? state.view.body.querySelector('[data-slot="' + slot + '"]') : null;
      const meta = cardNode ? cardNode.querySelector('.s26-card-meta') : null;
      if (meta && variant) meta.textContent = displayMeta(variant, ms);
    }

    /* После «спасательного» пересчёта вариант снова ставится в очередь: так
     * устаревший результат не может перезаписать новый, а прогресс очереди
     * не теряется. */
    function scheduleRescue(slot, variant) {
      const job = { slot, variant, token: state.token, rescue: true };
      state.queue.unshift(job);
      state.busy = true;
      if (state.view) state.view.setStatus('Пересчитываю вариант ' + (slot + 1) + '…');
      return { variant, rescued: true };
    }

    function renderVariant(slot, variant, image) {
      const cacheKey = variant.signature + '@' + state.quality;
      const cached = state.cache.get(cacheKey);
      if (cached) {
        variant.thumb = cached;
        const cardCached = state.view ? state.view.body.querySelector('[data-slot="' + slot + '"]') : null;
        const canvasCached = cardCached ? cardCached.querySelector('canvas') : null;
        if (canvasCached) {
          canvasCached.width = cached.width;
          canvasCached.height = cached.height;
          canvasCached.getContext('2d').drawImage(cached, 0, 0);
        }
        variant.canvas = canvasCached || null;
        variant.ms = 0;
        writeMeta(slot, variant, 0);
        return { variant };
      }
      const t0 = (root.performance || Date).now();
      let result;
      try {
        result = root.DSA.applyPipeline(image, variant.steps, { scale: 1 });
      } catch (error) {
        return { error: error };
      }
      let stats = S.imageStats(result);
      // Последний предохранитель: на очень тёмном/светлом кадре все рецепты и
      // seed'ы могут дать почти чёрный результат. Тогда добавляем настоящий шаг
      // tone с подобранной экспозицией — это реальный эффект реестра, а не
      // подмена картинки, и вариант перестаёт быть пустышкой.
      if (degenerate(stats) && !variant.lifted) {
        const early = rescuePlan({
          attempt: variant.retryAttempt || 0,
          stats,
          seed: variant.seed,
          recipeId: variant.recipeId,
          exclude: state.variants.map((item) => (item ? item.recipeId : null)).filter(Boolean)
        });
        if (early.mode === 'stop') {
          const target = stats.mean > 128 ? 120 : 22;
          const exposure = Math.max(-2.5, Math.min(2.5, Math.log2(target / Math.max(1, stats.mean))));
          const liftStep = {
            effect: 'color.tone',
            params: { exposure: Math.round(exposure * 20) / 20, contrast: 0.08, gamma: 1 },
            enabled: true,
            opacity: 1,
            blend: 'normal'
          };
          try {
            const lifted = root.DSA.applyPipeline(image, variant.steps.concat([liftStep]), { scale: 1 });
            const liftedStats = S.imageStats(lifted);
            if (!degenerate(liftedStats)) {
              result = lifted;
              stats = liftedStats;
              variant.steps = variant.steps.concat([liftStep]);
              variant.lifted = true;
            }
          } catch (error) {
            // Экспозиция не помогла — оставляем исходный результат и честно
            // показываем его как есть.
          }
        }
      }
      const ms = Math.round((root.performance || Date).now() - t0);
      const card = state.view ? state.view.body.querySelector('[data-slot="' + slot + '"]') : null;
      const canvas = card ? card.querySelector('canvas') : null;
      if (canvas) drawInto(canvas, result);
      // Копия результата живёт отдельно от DOM-холста: карточку можно переключить
      // в «До», а потом вернуть «После», не пересчитывая пайплайн.
      const thumb = doc.createElement('canvas');
      drawInto(thumb, result);
      variant.thumb = thumb;
      variant.canvas = canvas || null;
      variant.ms = ms;
      variant.stats = stats;
      // Результат-пустышка (всё чёрное/белое) — брак генерации. Сначала меняем
      // seed (брак от джиттера), затем рецепт (структурный брак): на очень
      // тёмном кадре «Растр» или «Console» остаются чёрными при любом seed.
      const rescue = rescuePlan({
        attempt: variant.retryAttempt || 0,
        stats: variant.stats,
        seed: variant.seed,
        recipeId: variant.recipeId,
        exclude: state.variants.map((item) => (item ? item.recipeId : null)).filter(Boolean)
      });
      if (rescue.mode === 'seed') {
        const plan = buildVariant({
          recipe: variant.recipeId,
          seed: rescue.seed,
          registry: effectsName(),
          profile: state.profile,
          strength: state.strength,
          complexity: state.complexity,
          quality: state.quality,
          stats: state.imageStats
        });
        if (plan) {
          plan.title = variant.title;
          plan.slot = slot;
          plan.locked = variant.locked;
          plan.retryAttempt = rescue.attempt;
          plan.retried = true;
          state.variants[slot] = plan;
          return scheduleRescue(slot, plan);
        }
      } else if (rescue.mode === 'recipe') {
        const alt = regenerateSlot({
          slot,
          seed: rescue.seed,
          registry: effectsName(),
          profile: state.profile,
          strength: state.strength,
          complexity: state.complexity,
          quality: state.quality,
          stats: state.imageStats,
          exclude: rescue.exclude
        });
        if (alt) {
          alt.title = variant.title;
          alt.slot = slot;
          alt.locked = variant.locked;
          alt.retryAttempt = rescue.attempt;
          alt.retried = true;
          state.variants[slot] = alt;
          return scheduleRescue(slot, alt);
        }
      }
      // В кэш попадают только принятые результаты: иначе повторная генерация
      // того же Seed вернула бы со «своего» кэша карточку-брак.
      if (state.cache.size > 40) state.cache.delete(state.cache.keys().next().value);
      state.cache.set(cacheKey, thumb);
      if (card) {
        const meta = card.querySelector('.s26-card-meta');
        if (meta) meta.textContent = displayMeta(variant, ms);
      }
      return { variant, ms };
    }

    function step() {
      if (!state.queue.length) {
        state.busy = false;
        setStatus(state.variants.filter(Boolean).length + ' из ' + SLOTS + ' вариантов готовы');
        return;
      }
      const job = state.queue.shift();
      if (job.token !== state.token) {
        step();
        return;
      }
      if (!state.image) {
        state.busy = false;
        return;
      }
      const result = renderVariant(job.slot, job.variant, state.image);
      if (result && result.error) {
        setStatus('Ошибка рендера варианта: ' + result.error.message, true);
        // Карточка обязана выйти из «считаю…»: иначе пользователь ждёт вечно.
        writeMeta(job.slot, job.variant, 0);
        const cardNode = state.view ? state.view.body.querySelector('[data-slot="' + job.slot + '"]') : null;
        const meta = cardNode ? cardNode.querySelector('.s26-card-meta') : null;
        if (meta) {
          const english = root.DS_I18N && root.DS_I18N.language === 'en';
          meta.textContent = english ? 'render failed' : 'ошибка рендера';
        }
      }
      updateProgress();
      root.setTimeout(step, 0);
    }

    function updateProgress() {
      const done = state.variants.filter((variant) => variant && variant.canvas).length;
      if (state.busy) setStatus('Считаю варианты… ' + done + '/' + SLOTS);
    }

    function setStatus(text, isError) {
      if (state.view) state.view.setStatus(text, isError ? 'err' : undefined);
    }

    function invalidate() {
      state.token += 1;
      state.queue = [];
      state.busy = false;
    }

    function explore(mode) {
      const image = state.image || currentSource();
      if (!image) return;
      state.image = image;
      const only = mode && Number.isInteger(mode.slot) ? mode.slot : null;
      const keepLocks = mode && mode.keepLocks !== false;
      invalidate();
      const token = state.token;
      state.busy = true;
      const exclude = state.variants
        .map((variant, index) => (variant && index !== only ? variant.recipeId : null))
        .filter(Boolean);
      if (only != null) {
        // «Обновить эту карточку» должно дать другой кадр: исключаем рецепт,
        // который уже стоит в слоте, и сдвигаем seed, иначе regenerateSlot
        // детерминированно собирает тот же вариант и попадает в кэш (0 мс).
        const currentRecipe = state.variants[only] ? state.variants[only].recipeId : null;
        if (currentRecipe) exclude.push(currentRecipe);
        state.refreshTick = (state.refreshTick || 0) + 1;
        const variant = regenerateSlot({
          slot: only,
          seed: hashSeed('refresh:' + state.seed + ':' + only + ':' + state.refreshTick),
          registry: effectsName(),
          profile: state.profile,
          strength: state.strength,
          complexity: state.complexity,
          quality: state.quality,
          stats: state.imageStats,
          exclude
        });
        if (!variant) {
          setStatus('Не удалось собрать вариант', true);
          state.busy = false;
          return;
        }
        const card = state.view.body.querySelector('[data-slot="' + only + '"]');
        if (card) {
          const title = card.querySelector('.s26-card-title');
          if (title) title.textContent = variant.title;
          const meta = card.querySelector('.s26-card-meta');
          if (meta) meta.textContent = variant.meta;
        }
        state.variants[only] = variant;
        state.queue = [{ slot: only, variant, token }];
        root.setTimeout(step, 0);
        return;
      }
      const plan = generatePlan({
        seed: state.seed,
        count: SLOTS,
        registry: effectsName(),
        profile: state.profile,
        strength: state.strength,
        complexity: state.complexity,
        quality: state.quality,
        stats: state.imageStats
      });
      state.plan = plan;
      state.queue = [];
      for (let slot = 0; slot < SLOTS; slot += 1) {
        const current = state.variants[slot];
        if (keepLocks && current && current.locked) continue;
        const variant = plan[slot] || plan[plan.length - 1];
        if (!variant) continue;
        const copy = Object.assign({}, variant, { canvas: null, slot });
        state.variants[slot] = copy;
        state.queue.push({ slot, variant: copy, token });
        const card = state.view.body.querySelector('[data-slot="' + slot + '"]');
        if (card) {
          const canvas = card.querySelector('canvas');
          if (canvas) {
            canvas.width = 1;
            canvas.height = 1;
          }
          const title = card.querySelector('.s26-card-title');
          if (title) title.textContent = copy.title;
          const meta = card.querySelector('.s26-card-meta');
          if (meta) meta.textContent = 'считаю…';
          card.classList.remove('is-selected');
        }
      }
      step();
    }

    function card(slot) {
      const variant = state.variants[slot];
      const S = studio();
      const canvas = doc.createElement('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', variant ? variant.title : 'Вариант ' + (slot + 1));
      const media = el ? S.el('div', { class: 's26-card-media' }, [canvas]) : doc.createElement('div');
      const title = (el ? S.el('h3', { class: 's26-card-title', text: variant ? variant.title : 'Вариант ' + (slot + 1) }) : doc.createElement('h3'));
      const meta = el ? S.el('p', { class: 's26-card-meta', text: variant ? variant.meta : '' }) : doc.createElement('p');
      const makeBtn = (label, act, opts) => {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = 'btn ' + ((opts && opts.variant) || 'ghost') + ' tiny';
        button.textContent = label;
        if (opts && opts.title) button.title = opts.title;
        button.dataset.act = act;
        return button;
      };
      const lockBtn = makeBtn('Lock', 'lock', { title: 'Заблокировать: не меняется при Regenerate' });
      lockBtn.setAttribute('aria-pressed', 'false');
      const favBtn = makeBtn('☆', 'favorite', { title: 'В избранное' });
      const refreshBtn = makeBtn('↻', 'refresh', { title: 'Обновить только эту карточку' });
      const compareBtn = makeBtn('До/После', 'compare', { title: 'Сравнить с оригиналом' });
      const detailsBtn = makeBtn('Детали', 'details');
      const applyBtn = makeBtn('Применить', 'apply', { variant: 'accent' });
      const acts = el ? S.el('div', { class: 's26-card-acts' }, [lockBtn, favBtn, refreshBtn, compareBtn, detailsBtn, applyBtn])
        : doc.createElement('div');
      const body = el ? S.el('div', { class: 's26-card-body' }, [title, meta, acts]) : doc.createElement('div');
      const wrap = el ? S.el('article', { class: 's26-card', dataset: { slot: String(slot) } }, [media, body]) : doc.createElement('article');
      if (variant) {
        if (variant.locked) {
          wrap.classList.add('is-locked');
          lockBtn.setAttribute('aria-pressed', 'true');
          lockBtn.textContent = 'Locked';
        }
        if (variant.favorite) {
          favBtn.setAttribute('aria-pressed', 'true');
          favBtn.textContent = '★';
        }
      }
      acts.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-act]');
        if (!button) return;
        const variantNow = state.variants[slot];
        if (!variantNow) return;
        const act = button.dataset.act;
        if (act === 'lock') {
          variantNow.locked = !variantNow.locked;
          wrap.classList.toggle('is-locked', variantNow.locked);
          button.setAttribute('aria-pressed', variantNow.locked ? 'true' : 'false');
          button.textContent = variantNow.locked ? 'Locked' : 'Lock';
          setStatus(variantNow.locked ? 'Карточка заблокирована' : 'Карточка снова свободна');
        } else if (act === 'favorite') {
          variantNow.favorite = !variantNow.favorite;
          button.textContent = variantNow.favorite ? '★' : '☆';
          setStatus(variantNow.favorite ? 'Добавлено в избранное' : 'Убрано из избранного');
        } else if (act === 'refresh') {
          explore({ slot, keepLocks: false });
        } else if (act === 'compare') {
          toggleCompare(media, canvas, variantNow, button);
        } else if (act === 'details') {
          showDetails(variantNow);
        } else if (act === 'apply') {
          applyVariant(variantNow);
        }
      });
      media.addEventListener('click', () => {
        const variantNow = state.variants[slot];
        if (!variantNow) return;
        if (state.selected === slot) {
          state.selected = null;
          wrap.classList.remove('is-selected');
        } else {
          state.selected = slot;
          state.view.body.querySelectorAll('.s26-card').forEach((node) => node.classList.remove('is-selected'));
          wrap.classList.add('is-selected');
        }
      });
      return wrap;
    }

    function toggleCompare(media, canvas, variant, button) {
      if (!state.image) return;
      if (canvas.dataset.compare === '1') {
        delete canvas.dataset.compare;
        const source = variant.thumb || variant.canvas;
        if (source && source.width > 1) {
          const ctx = canvas.getContext('2d');
          canvas.width = source.width;
          canvas.height = source.height;
          ctx.drawImage(source, 0, 0);
        }
        button.textContent = 'До/После';
        return;
      }
      canvas.dataset.compare = '1';
      canvas.width = state.image.width;
      canvas.height = state.image.height;
      const ctx = canvas.getContext('2d');
      ctx.putImageData(new ImageData(new Uint8ClampedArray(state.image.data), state.image.width, state.image.height), 0, 0);
      button.textContent = 'После';
    }

    function applyVariant(variant) {
      if (!variant) return;
      const ok = studio().applySteps(variant.steps, {
        label: variant.title,
        question: 'Применить вариант «' + variant.title + '»? Текущий стек будет заменён, отмена — кнопкой «Вернуть».'
      });
      if (ok) {
        // Применение — это переход в основной редактор: там работает Ctrl+Z и
        // видна кнопка «Вернуть». Оставлять Look Lab поверх значило бы запереть
        // отмену (диалог монополизирует клавиатуру).
        if (state.view && state.view.dialog.open) state.view.close();
        studio().toast('Вариант «' + variant.title + '» применён — отмена: Ctrl+Z');
      }
    }

    function showDetails(variant) {
      if (!variant) return;
      const S = studio();
      const view = S.openWorkspace({ id: 'look-detail', title: variant.title, subtitle: variant.note || '', size: 'full' });
      const canvas = doc.createElement('canvas');
      canvas.className = 's26-detail-canvas';
      if (variant.canvas) {
        canvas.width = variant.canvas.width;
        canvas.height = variant.canvas.height;
        canvas.getContext('2d').drawImage(variant.canvas, 0, 0);
      }
      const list = doc.createElement('ol');
      list.className = 's26-steps';
      variant.steps.forEach((item) => {
        const def = effectsName()[item.effect];
        const li = doc.createElement('li');
        const pairs = Object.keys(item.params || {}).map((key) => key + ': ' + String(item.params[key]));
        li.textContent = (def ? def.name : item.effect) + ' — ' + pairs.join(', ');
        list.appendChild(li);
      });
      const info = doc.createElement('p');
      info.className = 's26-muted';
      info.textContent = 'Seed ' + variant.seed + ' · ' + variant.steps.length + ' шагов · ' + (variant.ms || 0) + ' мс';
      view.setActions([
        { label: 'Скопировать Seed', onClick: () => copyText(String(variant.seed)) },
        { label: 'Сохранить как пресет', onClick: () => savePreset(variant, true) },
        { label: 'Применить', accent: true, onClick: () => { applyVariant(variant); view.close(); } }
      ]);
      view.body.appendChild(canvas);
      view.body.appendChild(info);
      view.body.appendChild(list);
    }

    function copyText(text) {
      try {
        if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
          root.navigator.clipboard.writeText(text);
        } else {
          const area = doc.createElement('textarea');
          area.value = text;
          doc.body.appendChild(area);
          area.select();
          doc.execCommand('copy');
          area.remove();
        }
        setStatus('Seed скопирован: ' + text);
      } catch (error) {
        setStatus('Не удалось скопировать Seed', true);
      }
    }

    function savePreset(variant, fromDialog) {
      const apps = app();
      if (!apps || !apps.addCustomPreset) {
        studio().toast('Сохранение пресетов недоступно', 'err');
        return false;
      }
      const label = fromDialog && typeof root.prompt === 'function'
        ? String(root.prompt(root.DS_I18N && root.DS_I18N.t ? root.DS_I18N.t('Название пресета') : 'Название пресета', variant.title) || '').trim()
        : variant.title;
      if (!label) return false;
      try {
        apps.addCustomPreset({
          label,
          category: 'Look Lab',
          raw: variant.steps.map((step) => ({
            effect: step.effect,
            params: Object.assign({}, step.params),
            enabled: true,
            opacity: 1,
            blend: 'normal',
            mask: null
          })),
          global_mask: null
        });
        studio().toast('Пресет сохранён: «' + label + '»');
        if (!fromDialog) setStatus('Пресет сохранён: «' + label + '»');
        return true;
      } catch (error) {
        studio().toast('Не удалось сохранить пресет: ' + error.message, 'err');
        return false;
      }
    }

    /* Contact sheet рисуется из данных, а не из DOM: те же холсты вариантов. */
    function exportSheet() {
      const ready = state.variants.map((variant, slot) => ({ variant, slot })).filter((item) => item.variant && item.variant.canvas);
      if (!ready.length) {
        setStatus('Сначала дождитесь вариантов', true);
        return;
      }
      const includeSource = Boolean(state.includeSource);
      const items = ready.slice();
      if (includeSource && state.image) items.unshift({ variant: { title: 'Оригинал', meta: 'Источник', seed: 0, canvas: null, source: true }, slot: -1 });
      const plan = contactSheetPlan({
        count: items.length,
        columns: state.columns,
        tileW: 320,
        tileH: 240,
        gap: 16,
        headerH: 54,
        margin: 28
      });
      const canvas = doc.createElement('canvas');
      canvas.width = plan.width;
      canvas.height = plan.height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FCFAFB';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      items.forEach((item, index) => {
        const cell = plan.cells[index];
        const variant = item.variant;
        ctx.fillStyle = '#E7E1E4';
        ctx.fillRect(cell.x, cell.y + cell.h - cell.h, cell.w, cell.h);
        if (variant.source && state.image) {
          const source = doc.createElement('canvas');
          drawInto(source, state.image);
          drawContain(ctx, source, cell.x, cell.imageY, cell.w, cell.h);
        } else if (variant.thumb || variant.canvas) {
          drawContain(ctx, variant.thumb || variant.canvas, cell.x, cell.imageY, cell.w, cell.h);
        }
        ctx.fillStyle = '#1F1519';
        ctx.font = '600 15px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(variant.title || '', cell.x + 2, cell.y + 20);
        ctx.fillStyle = '#5A454D';
        ctx.font = '12px "Segoe UI", system-ui, sans-serif';
        const sub = (variant.meta || '') + (variant.seed ? ' · seed ' + variant.seed : '');
        ctx.fillText(sub.slice(0, 52), cell.x + 2, cell.y + 38);
      });
      canvas.toBlob((blob) => {
        if (!blob) {
          setStatus('Не удалось собрать PNG', true);
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = doc.createElement('a');
        link.href = url;
        link.download = 'look-lab-sheet-' + state.seed + '.png';
        link.click();
        URL.revokeObjectURL(url);
        setStatus('Контактный лист сохранён (PNG)');
      }, 'image/png');
    }

    function drawContain(ctx, source, x, y, w, h) {
      if (!source || !source.width || !source.height) return;
      const scale = Math.min(w / source.width, h / source.height);
      const dw = source.width * scale;
      const dh = source.height * scale;
      ctx.drawImage(source, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    }

    function open() {
      const S = studio();
      if (!S.requireSource()) return null;
      if (state.view && state.view.dialog.open) {
        state.view.close();
        state.view = null;
        return null;
      }
      const view = S.openWorkspace({
        id: 'look-lab',
        title: 'Look Lab',
        subtitle: 'Девять вариантов одного кадра: блокируйте удачные, обновляйте остальные',
        size: 'full',
        toolbar: true,
        actions: [
          { id: 'explore', label: 'Explore', accent: true, onClick: () => explore({ keepLocks: true }) },
          { id: 'regen', label: 'Regenerate', onClick: () => regenerate() },
          { id: 'remix', label: 'Remix', onClick: openRemix },
          { id: 'save', label: 'Save as Preset', onClick: () => { const first = state.variants[state.selected == null ? 0 : state.selected]; savePreset(first, true); } },
          { id: 'sheet', label: 'Contact Sheet', onClick: exportSheet }
        ]
      });
      state.view = view;
      const toolbar = view.toolbar;

      const profileChips = doc.createElement('div');
      profileChips.className = 's26-chips';
      Object.values(PROFILES).forEach((profile) => {
        const chip = doc.createElement('button');
        chip.type = 'button';
        chip.className = 's26-chip';
        chip.textContent = profile.title;
        chip.setAttribute('aria-pressed', profile.id === state.profile ? 'true' : 'false');
        chip.addEventListener('click', () => {
          state.profile = profile.id;
          profileChips.querySelectorAll('.s26-chip').forEach((node) => node.setAttribute('aria-pressed', node === chip ? 'true' : 'false'));
          explore({ keepLocks: false });
        });
        profileChips.appendChild(chip);
      });

      const seedField = doc.createElement('label');
      seedField.className = 's26-field';
      seedField.innerHTML = '<span>Seed</span>';
      const seedInput = doc.createElement('input');
      seedInput.type = 'number';
      seedInput.className = 's26-seed';
      seedInput.value = '';
      seedInput.setAttribute('aria-label', 'Seed генерации');
      seedInput.addEventListener('change', () => {
        const value = Number(seedInput.value);
        state.seed = Number.isFinite(value) && value >= 0 ? Math.floor(value) : state.seed;
        seedInput.value = String(state.seed);
        explore({ keepLocks: false });
      });
      seedField.appendChild(seedInput);
      const dice = doc.createElement('button');
      dice.type = 'button';
      dice.className = 'btn ghost tiny';
      dice.textContent = 'Случайный';
      dice.addEventListener('click', () => {
        state.seed = Math.floor(Math.random() * 2147483647);
        seedInput.value = String(state.seed);
        explore({ keepLocks: false });
      });
      seedField.appendChild(dice);

      const strengthField = doc.createElement('label');
      strengthField.className = 's26-field';
      strengthField.innerHTML = '<span>Вариативность</span>';
      const strengthInput = doc.createElement('input');
      strengthInput.type = 'range';
      strengthInput.min = '0';
      strengthInput.max = '1.5';
      strengthInput.step = '0.1';
      strengthInput.value = String(state.strength);
      strengthInput.addEventListener('change', () => {
        state.strength = Number(strengthInput.value);
        explore({ keepLocks: false });
      });
      strengthField.appendChild(strengthInput);

      const complexityField = doc.createElement('label');
      complexityField.className = 's26-field';
      complexityField.innerHTML = '<span>Сложность</span>';
      const complexityInput = doc.createElement('input');
      complexityInput.type = 'range';
      complexityInput.min = '0';
      complexityInput.max = '1';
      complexityInput.step = '0.1';
      complexityInput.value = String(state.complexity);
      complexityInput.addEventListener('change', () => {
        state.complexity = Number(complexityInput.value);
        explore({ keepLocks: false });
      });
      complexityField.appendChild(complexityInput);

      const qualityField = doc.createElement('label');
      qualityField.className = 's26-field';
      qualityField.innerHTML = '<span>Превью</span>';
      const qualitySelect = doc.createElement('select');
      Object.values(QUALITY).forEach((option) => {
        const node = doc.createElement('option');
        node.value = option.id;
        node.textContent = option.title;
        if (option.id === state.quality) node.selected = true;
        qualitySelect.appendChild(node);
      });
      qualitySelect.addEventListener('change', () => {
        state.quality = qualitySelect.value;
        state.image = null;
        explore({ keepLocks: false });
      });
      qualityField.appendChild(qualitySelect);

      const sourceField = doc.createElement('label');
      sourceField.className = 's26-field';
      const sourceCheck = doc.createElement('input');
      sourceCheck.type = 'checkbox';
      sourceCheck.addEventListener('change', () => { state.includeSource = sourceCheck.checked; });
      sourceField.appendChild(sourceCheck);
      sourceField.appendChild(doc.createTextNode('Оригинал в листе'));

      [profileChips, seedField, strengthField, complexityField, qualityField, sourceField].forEach((node) => toolbar.appendChild(node));

      const grid = doc.createElement('div');
      grid.className = 's26-grid';
      grid.id = 'lookGrid';
      for (let slot = 0; slot < SLOTS; slot += 1) grid.appendChild(card(slot));
      view.body.appendChild(grid);

      const empty = doc.createElement('div');
      empty.className = 's26-empty';
      empty.id = 'lookEmpty';
      empty.textContent = 'Нажмите Explore — девять вариантов появятся здесь. Исходный проект не меняется.';
      view.body.appendChild(empty);

      state.seed = Math.floor(Math.random() * 2147483647);
      seedInput.value = String(state.seed);
      state.image = currentSource();
      view.dialog.addEventListener('close', () => {
        invalidate();
        state.view = null;
      });
      // Regenerate — это новый Seed при сохранённых Lock. Без нового Seed
      // кнопка повторяла Explore и не меняла ни одной свободной карточки.
      function regenerate() {
        state.seed = Math.floor(Math.random() * 2147483647);
        seedInput.value = String(state.seed);
        view.setStatus('Seed ' + state.seed + ' · профиль ' + PROFILES[state.profile].title);
        explore({ keepLocks: true });
      }
      view.setStatus('Seed ' + state.seed + ' · профиль ' + PROFILES[state.profile].title);
      explore({ keepLocks: false });
      return view;
    }

    function openRemix() {
      const S = studio();
      const ready = state.variants.map((variant, slot) => ({ variant, slot })).filter((item) => item.variant);
      if (ready.length < 2) {
        S.toast('Для Remix нужно хотя бы два варианта', 'err');
        return;
      }
      const view = S.openWorkspace({
        id: 'look-remix',
        title: 'Remix',
        subtitle: 'Выберите два варианта: числа интерполируются, выбор и цвета переносятся целиком',
        actions: [{ id: 'remix', label: 'Смешать', accent: true, onClick: () => runRemix() }]
      });
      const list = doc.createElement('div');
      list.className = 's26-remix-list';
      const picks = [];
      ready.slice(0, 9).forEach((item, index) => {
        const label = doc.createElement('label');
        label.className = 's26-field';
        const input = doc.createElement('input');
        input.type = 'checkbox';
        input.dataset.slot = String(item.slot);
        input.addEventListener('change', () => {
          if (input.checked) picks.push(item);
          else {
            const at = picks.indexOf(item);
            if (at >= 0) picks.splice(at, 1);
          }
          if (picks.length > 2) {
            const first = picks.shift();
            const stale = list.querySelector('[data-slot="' + first.slot + '"]');
            if (stale) stale.checked = false;
          }
        });
        label.appendChild(input);
        label.appendChild(doc.createTextNode(index + 1 + '. ' + item.variant.title + ' · ' + item.variant.meta));
        list.appendChild(label);
      });
      view.body.appendChild(list);
      const preview = doc.createElement('div');
      preview.className = 's26-empty';
      preview.textContent = 'Результат Remix заменит выделенную карточку Look Lab после «Смешать».';
      view.body.appendChild(preview);

      function runRemix() {
        if (picks.length < 2) {
          view.setStatus('Отметьте два варианта', 'err');
          return;
        }
        const mixed = remix(picks[0].variant.steps, picks[1].variant.steps, {
          registry: effectsName(),
          seed: state.seed + picks[0].slot + picks[1].slot
        });
        if (!mixed) {
          view.setStatus('Не удалось смешать варианты', 'err');
          return;
        }
        const slot = state.selected == null ? 0 : state.selected;
        mixed.slot = slot;
        mixed.title = 'Remix ' + (slot + 1);
        mixed.canvas = null;
        state.variants[slot] = mixed;
        invalidate();
        const token = state.token;
        state.busy = true;
        state.queue = [{ slot, variant: mixed, token }];
        const cardNode = state.view.body.querySelector('[data-slot="' + slot + '"]');
        if (cardNode) {
          const title = cardNode.querySelector('.s26-card-title');
          if (title) title.textContent = mixed.title;
        }
        step();
        view.close();
      }
    }

    return { open, api };
  }

  let instance = null;
  function openLookLab() {
    if (!instance) instance = ui();
    return instance.open();
  }

  root.DSA_LOOKLAB = Object.assign(api, { open: openLookLab });

  if (root.DSSTUDIO && root.DSSTUDIO.registerModule) {
    root.DSSTUDIO.registerModule({
      id: 'look-lab',
      title: 'Look Lab',
      description: 'Девять вариантов кадра, Lock, Regenerate, Remix и контактный лист.',
      icon: '✦',
      order: 10,
      open: () => openLookLab()
    });
  }
})(typeof self !== 'undefined' ? self : this);
