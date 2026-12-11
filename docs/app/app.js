/* Dither Studio Web — интерфейс и оркестрация рендера.
   Алгоритмы живут в algorithms.js / worker.js / blue-noise.js и здесь не меняются. */
(function () {
  'use strict';

  const A = window.DSA;
const i18n = () => window.DS_I18N;
const T = (text) => (window.DS_I18N ? window.DS_I18N.text(text) : text);
  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  const MAX_PREVIEW = 1600;
  // Пока пользователь двигает ползунок и предыдущий кадр ещё считается, новый
  // запрос идёт по уменьшенному превью: 900 px по длинной стороне дают кадр в
  // ~3 раза быстрее. После паузы автоматически считается полноразмерное превью.
  const MAX_PREVIEW_FAST = 900;
  const PREVIEW_QUALITY_DELAY = 260;
  const MAX_SOURCE_PIXELS = 50_000_000;
  const MAX_FULL_PIXELS = 24_000_000;
  // Старое имя оставлено для совместимости с сохранёнными настройками.
  const MAX_EXPORT_PIXELS = MAX_SOURCE_PIXELS;
  const THEME_KEY = 'dither.theme';
  const DEFAULT_THEME = 'pink';
  const MIN_ZOOM = 0.05;
  const MAX_ZOOM = 8;
  const MODE_DELAY = 110;

  // One brand theme: rose quartz. Legacy stored values fall back to pink.
  const THEMES = [
    { id: 'pink', label: 'Розовая', dots: ['#FBE9EF', '#F6DDE6', '#A62B58'] }
  ];
  const CAT_COLORS = {
    'Дизеринг': '#8A5A2E',
    'Растр': '#3F6E6B',
    'Печать': '#8A3A2E',
    'Иллюстрация': '#7A4258',
    'Узор': '#4F6B8A',
    'Retro': '#6B5477',
    'Glitch': '#8A3F4E',
    'Цвет': '#6E8A3F',
    'Distort': '#B06A38',
    // Категория пресетов, которой нет среди категорий эффектов.
    'Эксперимент': '#5A4B8A'
  };
  const ICON_PATHS = {
    up: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5.5v-1A1.5 1.5 0 0013.5 3h-8A1.5 1.5 0 004 4.5v8A1.5 1.5 0 005.5 14h1"/>',
    trash: '<path d="M4 7h16"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l.9 12.5h9.2L17.5 7"/>',
    eye: '<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.5"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 6.2A9.9 9.9 0 0112 6c6 0 9.5 6 9.5 6a16.6 16.6 0 01-2.7 3.4"/><path d="M6.2 7.4A16.4 16.4 0 002.5 12s3.5 6 9.5 6c1.3 0 2.4-.3 3.4-.7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    reset: '<path d="M4 10a8 8 0 1114.9 4"/><path d="M4 4.5V10h5.5"/>'
  };

  const PRESETS = {
    onebit_ink: {
      label: "1-Bit Ink", category: "Дизеринг",
      steps: [["color.grayscale",{}],["color.tone",{"contrast":0.28}],["dither.error_diffusion",{"algorithm":"atkinson","palette":"1bit","serpentine":true,"strength":1,"pixel":2}]]
    },
    gameboy_camera: {
      label: "Game Boy Camera", category: "Retro",
      steps: [["retro.lcd",{"block":5,"grid":0.45,"ghost":0.2,"glow":0.25}]]
    },
    newsprint: {
      label: "Newsprint 45°", category: "Печать",
      steps: [["color.grayscale",{}],["color.tone",{"contrast":0.18}],["halftone.am",{"cell":8,"angle":45,"shape":"round","dot_gain":0.14,"samples":2,"ink":"#141414","paper":"#F3EEE2"}]]
    },
    cmyk_press: {
      label: "CMYK Press", category: "Печать",
      steps: [["color.tone",{"contrast":0.08,"saturation":0.9}],["halftone.cmyk",{"cell":12,"black":0.75,"ink_limit":300,"dot_gain":0.08,"samples":2,"paper":"#FBFAF5"}]]
    },
    cga_title: {
      label: "CGA Title Screen", category: "Retro",
      steps: [["color.palette",{"palette":"cga"}],["dither.ordered",{"matrix":4,"palette":"cga","strength":0.6,"pixel":2}]]
    },
    vhs_1987: {
      label: "VHS 1987", category: "Retro",
      steps: [["retro.vhs",{"jitter":2.5,"chroma_bleed":3.5,"tracking":0.5,"dropout":0.55,"noise":0.1,"seed":7}],["retro.chromatic",{"mode":"shift","offset":1.5,"angle":0}],["retro.scanlines",{"spacing":3,"thickness":0.45,"opacity":0.3,"softness":0.3}]]
    },
    datamosh: {
      label: "Datamosh", category: "Глитч",
      steps: [["glitch.datamosh",{"block":48,"intensity":0.9,"smear":0.9,"seed":21}],["glitch.channel_shift",{"offset":3,"angle":0}],["glitch.noise",{"amount":0.015,"monochrome":true,"seed":3}]]
    },
    blue_etch: {
      label: "Blue Noise Etching", category: "Узор",
      steps: [["color.grayscale",{}],["color.tone",{"contrast":0.3}],["dither.blue_noise",{"palette":"1bit","strength":1,"pixel":2}]]
    },
    riso_two_ink: {
      label: "Riso Two Ink", category: "Печать",
      steps: [["color.tone",{"contrast":0.1,"saturation":0.2}],["halftone.riso",{"cell":9,"angle1":15,"angle2":75,"dot_gain":0.12,"second_density":0.4,"misregistration":2,"grain":0.18,"ink1":"#E2452F","ink2":"#1F4E8C","paper":"#F3EDE1"}]]
    },
    crt_arcade: {
      label: "CRT Arcade", category: "Retro",
      steps: [["retro.crt",{"curvature":0.3,"bloom":0.3,"vignette":0.4}],["retro.scanlines",{"spacing":3,"thickness":0.5,"opacity":0.32,"softness":0.25}],["retro.crt_mask",{"kind":"aperture","scale":2,"strength":0.3,"gain":0.4}],["retro.chromatic",{"mode":"radial","offset":1.2}]]
    },
    amber_terminal: {
      label: "Amber Terminal", category: "Retro",
      steps: [["color.grayscale",{}],["color.tone",{"contrast":0.2}],["dither.ordered",{"matrix":4,"palette":"amber","strength":1,"pixel":2}]]
    },
    jpeg_damage: {
      label: "JPEG Damage", category: "Глитч",
      steps: [["glitch.jpeg",{"quality":30,"corruption":0.06,"seed":12}],["glitch.channel_shift",{"offset":1.5,"angle":90}]]
    },
    portra_film: {
      label: "Portra 400", category: "Retro",
      steps: [["color.tone",{"exposure":0.03,"contrast":0.06,"saturation":0.85}],["retro.film",{"grain":0.12,"halation":0.35,"weave":0.7,"dust":0.2,"scratches":0.08,"fade":0.12,"warmth":0.18,"seed":41}],["retro.vignette",{"strength":0.18,"radius":0.62,"softness":0.6}]]
    },
    super8: {
      label: "Super 8", category: "Retro",
      steps: [["color.tone",{"exposure":0.02,"contrast":0.12,"saturation":1.05}],["retro.film",{"grain":0.3,"halation":0.55,"weave":2.4,"dust":0.5,"scratches":0.5,"fade":0.28,"warmth":0.3,"seed":8}],["retro.vignette",{"strength":0.42,"radius":0.5,"softness":0.7}]]
    },
    neon_noir: {
      label: "Neon Noir", category: "Цвет",
      steps: [["color.tone",{"contrast":0.22,"saturation":1.25}],["retro.film",{"grain":0.16,"halation":0.65,"weave":0.4,"dust":0.15,"scratches":0.05,"fade":0.05,"warmth":0.05,"seed":23}],["retro.duotone",{"shadow":"#140A20","highlight":"#FF5C9E","contrast":1.15,"gamma":1}]]
    },
    photocopy: {
      label: "Photocopy", category: "Печать",
      steps: [["color.grayscale",{}],["color.tone",{"contrast":0.35}],["glitch.noise",{"amount":0.018,"monochrome":true,"seed":5}],["dither.threshold",{"threshold":0.48,"softness":0.04,"ink":"#171717","paper":"#F7F1EA"}]]
    },
    riso_pink: {
      label: "Riso Pink", category: "Печать",
      steps: [["color.tone",{"contrast":0.08,"saturation":0.15}],["halftone.riso",{"cell":7,"angle1":15,"angle2":75,"dot_gain":0.12,"second_density":0.5,"misregistration":1.8,"grain":0.16,"ink1":"#D94A78","ink2":"#3A1D32","paper":"#FBE9EF"}]]
    },
    thermal_cam: {
      label: "Thermal Camera", category: "Цвет",
      steps: [["color.grayscale",{}],["color.tone",{"contrast":0.25,"gamma":0.9}],["retro.duotone",{"shadow":"#160A2A","highlight":"#FF8A3D","contrast":1.2,"gamma":1}],["glitch.noise",{"amount":0.012,"monochrome":true,"seed":9}]]
    },
    blueprint: {
      label: "Blueprint", category: "Печать",
      steps: [["color.grayscale",{}],["color.tone",{"contrast":0.15,"gamma":1.05}],["retro.duotone",{"shadow":"#071A33","highlight":"#9BD8FF","contrast":1.1,"gamma":1}]]
    },
    newsprint_fine: {
      label: "Газета, мелкий растр", category: "Печать",
      steps: [["color.grayscale",{}],["color.levels",{"black":0.06,"white":0.92}],["color.tone",{"contrast":0.22}],["halftone.am",{"cell":5,"angle":45,"shape":"round","dot_gain":0.1,"samples":3,"ink":"#101010","paper":"#F7F3E8"}]]
    },
    laser_print: {
      label: "Лазерный принтер", category: "Печать",
      steps: [["color.grayscale",{"method":"luminance"}],["dither.error_diffusion",{"algorithm":"sierra3","palette":"1bit","strength":1,"pixel":1,"serpentine":true}]]
    },
    thermal_fax: {
      label: "Термобумага, факс", category: "Печать",
      steps: [["color.grayscale",{}],["dither.threshold",{"threshold":0.46,"softness":0.05,"ink":"#1B1A17","paper":"#EDE6D6"}],["glitch.noise",{"amount":0.05,"distribution":"uniform","monochrome":true,"seed":11}]]
    },
    fax_dither: {
      label: "Факс, диффузия 1 бит", category: "Печать",
      steps: [["color.grayscale",{}],["dither.error_diffusion",{"algorithm":"atkinson","palette":"1bit","strength":1,"pixel":1}],["retro.scanlines",{"spacing":3,"thickness":0.35,"opacity":0.12,"softness":0.4,"phase":0,"direction":"horizontal"}]]
    },
    cyanotype: {
      label: "Цианотипия", category: "Цвет",
      steps: [["color.grayscale",{}],["retro.duotone",{"shadow":"#0B2A45","highlight":"#DCEBF5","contrast":0.12,"gamma":1.1}],["dither.ordered",{"matrix":4,"palette":"custom","custom_palette":"#0B2A45,#2E5F86,#8FB6CE,#DCEBF5","space":"rgb","strength":0.85,"pixel":1}]]
    },
    sepia_print: {
      label: "Сепия, старая книга", category: "Цвет",
      steps: [["color.grayscale",{}],["retro.duotone",{"shadow":"#2B1D12","highlight":"#F0E2C8","contrast":0.18,"gamma":1.05}],["halftone.am",{"cell":6,"angle":15,"shape":"line","dot_gain":0.12,"samples":2,"ink":"#2B1D12","paper":"#F0E2C8"}]]
    },
    pen_hatch: {
      label: "Перо и штриховка", category: "Узор",
      steps: [["color.grayscale",{}],["color.tone",{"contrast":0.2}],["pattern.crosshatch",{"spacing":5,"angle":38,"thickness":0.4,"levels":5,"ink":"#141414","paper":"#FBF7EE"}]]
    },
    ascii_terminal: {
      label: "ASCII-терминал", category: "Узор",
      steps: [["color.grayscale",{}],["pattern.chars",{"cell":7,"contrast":1.15,"ink":"#8CF39A","paper":"#0B120B"}]]
    },
    stencil: {
      label: "Трафарет", category: "Дизеринг",
      steps: [["color.grayscale",{}],["color.levels",{"black":0.32,"white":0.68}],["dither.threshold",{"threshold":0.5,"softness":0.02,"ink":"#000000","paper":"#FFFFFF"}]]
    },
    gameboy_pocket: {
      label: "Game Boy Pocket", category: "Retro",
      steps: [["retro.lcd",{"block":3,"grid":0.3,"ghost":0.12,"glow":0.18}],["color.tone",{"exposure":0.05,"contrast":0.1,"gamma":1,"saturation":0.6}]]
    },
    vhs_tracking: {
      label: "VHS, сбой трекинга", category: "Retro",
      steps: [["retro.vhs",{"jitter":5.5,"chroma_bleed":6,"tracking":0.85,"dropout":0.4,"noise":0.18,"seed":7}],["glitch.slice",{"count":3,"thickness":14,"offset":16,"direction":"horizontal","wrap":true,"seed":5}]]
    },
    scope_film: {
      label: "Кино, широкий кадр", category: "Retro",
      steps: [["retro.film",{"grain":0.22,"halation":0.3,"weave":0.15,"dust":0.1,"scratches":0.08,"fade":0.18,"warmth":0.2,"seed":3}],["retro.vignette",{"strength":0.45,"radius":0.72,"softness":0.5,"color":"#000000"}]]
    },
    c64: {
      label: "Commodore 64", category: "Retro",
      steps: [["color.palette",{"palette":"c64"}],["dither.ordered",{"matrix":8,"palette":"c64","strength":0.8,"pixel":1}]]
    },

    /* --- Печать 2.5: стипплинг, гравюра, ризо, фактура -------------------- */
    stipple_portrait: {
      label: "Стипплинг-портрет", category: "Печать",
      steps: [["color.grayscale",{}],["color.tone",{"contrast":0.18}],["print.stipple",{"dot_size":2.4,"density":0.62,"spacing":3.4,"contrast":0.22,"distribution":"poisson","randomness":0.4,"dot_shape":"round","seed":7}]]
    },
    stipple_news: {
      label: "Газетный стипплинг", category: "Печать",
      steps: [["color.tone",{"contrast":0.16,"saturation":0.35}],["print.stipple",{"dot_size":1.8,"density":0.72,"spacing":2.6,"distribution":"grid","dot_shape":"square","seed":12}],["print.paper",{"fiber_scale":3,"grain":0.4,"stains":0.2,"strength":0.5,"seed":5}]]
    },
    woodcut_ink: {
      label: "Ксилография", category: "Печать",
      steps: [["color.grayscale",{}],["color.levels",{"black":0.06,"white":0.85}],["color.tone",{"exposure":0.3,"gamma":1.3}],["print.woodcut",{"threshold":0.5,"contrast":0.45,"ink_density":0.85,"line_angle":38,"line_spacing":14,"edge_strength":0.8,"texture":0.2,"seed":3}]]
    },
    woodcut_red: {
      label: "Красная ксилография", category: "Печать",
      steps: [["color.grayscale",{}],["color.levels",{"black":0.05,"white":0.86}],["color.tone",{"exposure":0.28,"gamma":1.28}],["print.woodcut",{"threshold":0.52,"contrast":0.42,"ink_density":0.82,"line_angle":70,"line_spacing":12,"edge_strength":0.7,"texture":0.22,"ink":"#B22A21","paper":"#F4E8D6","seed":9}]]
    },
    engraving_classic: {
      label: "Классическая гравюра", category: "Печать",
      steps: [["color.grayscale",{}],["color.levels",{"black":0.08,"white":0.8}],["color.tone",{"exposure":0.3,"gamma":1.25}],["print.engraving",{"line_density":14,"angle_primary":45,"angle_secondary":135,"crosshatch":0.35,"stroke_width":1.2,"contrast":0.15}]]
    },
    engraving_banknote: {
      label: "Банкнота", category: "Печать",
      steps: [["color.grayscale",{}],["color.levels",{"black":0.04,"white":0.8}],["color.tone",{"exposure":0.3,"gamma":1.25}],["print.engraving",{"line_density":20,"angle_primary":60,"angle_secondary":150,"crosshatch":0.5,"stroke_width":0.9,"texture":0.35}],["print.paper",{"color":"#EFE8D2","stains":0.2,"strength":0.3,"seed":4}]]
    },
    radial_print: {
      label: "Радиальный растр", category: "Печать",
      steps: [["color.grayscale",{}],["color.tone",{"exposure":0.25,"gamma":1.25}],["halftone.radial",{"center_x":0.5,"center_y":0.42,"frequency":14,"dot_size":0.45,"radial_strength":1,"contrast":0.1}]]
    },
    radial_rays: {
      label: "Радиальные лучи", category: "Печать",
      steps: [["color.grayscale",{}],["color.tone",{"exposure":0.25,"gamma":1.25}],["halftone.radial",{"center_x":0.55,"center_y":0.34,"frequency":6,"dot_size":0.6,"rotation":20,"radial_strength":0.3,"dot_shape":"line","contrast":0.1}]]
    },
    riso_four: {
      label: "Ризо, четыре краски", category: "Печать",
      steps: [["color.tone",{"contrast":0.06,"saturation":0.4,"exposure":0.12,"gamma":1.1}],["print.riso_multi",{"channels":4,"frequency":10,"ink_density":0.5,"registration_x":1.6,"registration_y":1,"grain":0.14,"ink1":"#FF6FB5","ink2":"#3D8BD6","ink3":"#F2E36B","ink4":"#8A8A8A","seed":6}]]
    },
    riso_teal: {
      label: "Ризо, бирюза и коралл", category: "Печать",
      steps: [["print.riso_multi",{"channels":2,"frequency":6,"ink1":"#0F6E6E","ink2":"#F2A0A0","registration_x":-1.6,"registration_y":0.8,"grain":0.3,"ink_density":0.8,"seed":14}]]
    },
    paper_zine: {
      label: "Зин на бумаге", category: "Печать",
      steps: [["color.tone",{"exposure":0.1,"contrast":0.12}],["print.paper",{"fiber_scale":2.6,"grain":0.5,"roughness":0.5,"stains":0.3,"strength":0.55,"color":"#FBF3E4","seed":8}]]
    },
    ink_bleed_press: {
      label: "Высокая печать, растекание", category: "Печать",
      steps: [["color.grayscale",{}],["color.tone",{"exposure":0.6,"gamma":1.5,"contrast":0.1}],["print.ink_bleed",{"spread":2.2,"amount":0.5,"absorption":0.4,"texture":0.4,"blur":1.5,"seed":9}],["print.paper",{"fiber_scale":3,"grain":0.35,"stains":0.2,"strength":0.45,"seed":2}]]
    },

    /* --- Эксперимент 2.5: муар и смещение -------------------------------- */
    moire_silk: {
      label: "Муар на шёлке", category: "Эксперимент",
      steps: [["color.grayscale",{}],["color.tone",{"exposure":0.15,"contrast":0.1}],["pattern.moire",{"angle_a":28,"angle_b":31,"frequency_a":12,"frequency_b":13,"contrast":0.4,"amplitude":0.5,"blend":"overlay"}]]
    },
    moire_chroma: {
      label: "Цветной муар", category: "Эксперимент",
      steps: [["color.tone",{"saturation":1.25,"exposure":0.1}],["pattern.moire",{"angle_a":45,"angle_b":48,"frequency_a":30,"frequency_b":31.5,"contrast":0.3,"amplitude":0.45,"blend":"overlay"}]]
    },
    displace_smear: {
      label: "Смещение по карте", category: "Эксперимент",
      steps: [["distort.displacement",{"source":"image","horizontal_scale":60,"vertical_scale":18,"blur":3,"strength":1.1,"edge":"mirror"}]]
    },
    swirl_grain: {
      label: "Закручивание и зерно", category: "Эксперимент",
      steps: [["distort.swirl",{"center_x":0.48,"center_y":0.46,"radius":0.72,"angle":140,"falloff":0.65}],["glitch.noise",{"amount":0.02,"monochrome":true,"seed":4}]]
    },

    /* --- Цвет 2.5: карта градиента, кривые, выборочный цвет -------------- */
    gradient_duotone: {
      label: "Карта градиента, дуотон", category: "Цвет",
      steps: [["color.grayscale",{}],["color.gradient_map",{"gradient":[{"pos":0,"color":"#0B0F1A"},{"pos":0.55,"color":"#3E6E8E"},{"pos":1,"color":"#F3E2C0"}],"interpolation":"smooth"}]]
    },
    gradient_magma: {
      label: "Карта градиента, магма", category: "Цвет",
      steps: [["color.grayscale",{}],["color.tone",{"contrast":0.22}],["color.gradient_map",{"gradient":[{"pos":0,"color":"#05030B"},{"pos":0.35,"color":"#6A1B6D"},{"pos":0.7,"color":"#E85D3D"},{"pos":1,"color":"#FDF6D8"}],"interpolation":"smooth"}]]
    },
    curves_contrast: {
      label: "Кривые: контраст и цвет", category: "Цвет",
      steps: [["color.curves",{"curve":{"rgb":[[0,0],[0.24,0.14],[0.76,0.86],[1,1]],"r":[[0,0],[0.5,0.52],[1,1]],"g":[[0,0],[0.5,0.5],[1,1]],"b":[[0,0],[0.5,0.44],[1,1]]},"interpolation":"monotone"}],["color.tone",{"saturation":0.95}]]
    },
    selective_teal: {
      label: "Выборочный цвет: бирюза", category: "Цвет",
      steps: [["color.hsl",{"target":"blue","hue":26,"saturation":0.35,"lightness":0.04,"range_width":0.45,"feathering":0.35}],["color.tone",{"contrast":0.08}]]
    },
    selective_warm: {
      label: "Выборочный цвет: тёплые", category: "Цвет",
      steps: [["color.hsl",{"target":"orange","hue":-18,"saturation":0.28,"lightness":0.06,"range_width":0.5,"feathering":0.4}],["color.tone",{"contrast":0.05,"saturation":1.05}]]
    },

    /* --- C1: Advanced Glitch & Halftone ---------------------------------- */
    sync_breakdown: {
      label: "Sync Breakdown", category: "Глитч",
      steps: [["glitch.sync_tear",{"amplitude":38,"frequency":6,"tear_prob":0.4,"tear_height":18,"roll":0.15,"blanking":0.7,"luma_jitter":0.25,"seed":11}]]
    },
    signal_lost: {
      label: "Signal Lost", category: "Глитч",
      steps: [["color.grayscale",{}],["glitch.sync_tear",{"amplitude":56,"frequency":11,"tear_prob":0.65,"tear_height":8,"roll":0.42,"blanking":0.9,"luma_jitter":0.4,"seed":29}]]
    },
    rgb_misalign: {
      label: "RGB Misalignment", category: "Глитч",
      steps: [["glitch.rgb_split",{"rx":22,"ry":-6,"gx":-4,"gy":4,"bx":-24,"by":10,"prism":0.06,"blend_mode":"screen","mix":0.95}]]
    },
    prism_echo: {
      label: "Prism Echo", category: "Глитч",
      steps: [["glitch.rgb_split",{"rx":32,"ry":12,"gx":0,"gy":-8,"bx":-28,"by":-14,"prism":0.1,"blend_mode":"difference","mix":0.85}]]
    },
    bit_corrupt_xor: {
      label: "Digital Corruption", category: "Глитч",
      steps: [["glitch.bit_corrupt",{"block":16,"density":0.45,"mode":"xor","mask_bits":170,"intensity":0.85,"seed":77}]]
    },
    chroma_fragments: {
      label: "Data Fragments", category: "Глитч",
      steps: [["glitch.bit_corrupt",{"block":24,"density":0.6,"mode":"chroma_bleed","mask_bits":96,"intensity":0.9,"seed":103}],["glitch.rgb_split",{"rx":8,"ry":0,"bx":-8,"by":0,"prism":0.02,"mix":0.6}]]
    },
    concentric_rings: {
      label: "Concentric Print", category: "Печать",
      steps: [["halftone.concentric",{"pattern":"concentric","period":10,"min_width":0.08,"max_width":0.9,"contrast":1.25,"ink":"#1D1418","paper":"#FBF2F5"}]]
    },
    spiral_op_art: {
      label: "Spiral Op-Art", category: "Печать",
      steps: [["halftone.concentric",{"pattern":"spiral","period":8,"min_width":0.05,"max_width":0.95,"contrast":1.4,"ink":"#141B29","paper":"#F4F7FA"}]]
    },
    wave_engraving: {
      label: "Wave Engraving", category: "Печать",
      steps: [["halftone.concentric",{"pattern":"wave_lines","period":7,"angle":30,"min_width":0.06,"max_width":0.88,"contrast":1.15,"ink":"#261A14","paper":"#F7EFE6"}]]
    },
    diamond_screen: {
      label: "Geometric Screen", category: "Печать",
      steps: [["halftone.concentric",{"pattern":"diamond_grid","period":11,"angle":45,"min_width":0.1,"max_width":0.9,"contrast":1.2,"ink":"#1F1519","paper":"#FBE9EF"}]]
    },
    duotone_rosette: {
      label: "Multilayer Duotone", category: "Печать",
      steps: [["halftone.multilayer",{"cell1":8,"angle1":15,"shape1":"round","ink1":"#1C1630","cell2":9,"angle2":60,"shape2":"line","ink2":"#D94A7C","offset_x":3,"offset_y":-2,"layer3":0,"dot_gain":0.1,"paper":"#FBF7F2"}]]
    },
    moire_trilayer: {
      label: "Trilayer Moiré Print", category: "Печать",
      steps: [["halftone.multilayer",{"cell1":10,"angle1":22,"shape1":"diamond","ink1":"#0E3A4D","cell2":11,"angle2":34,"shape2":"ellipse","ink2":"#E0523C","offset_x":4,"offset_y":3,"layer3":0.65,"dot_gain":0.12,"paper":"#FAF5EC"}]]
    },

    /* --- C2: Printmaking Studio ------------------------------------------ */
    citrus_riso: {
      label: "Citrus Riso", category: "Печать",
      steps: [["print.riso_multi",{"channels":"3","ink1":"#F29F05","ink2":"#D94A7C","ink3":"#1E3A5F","frequency":9,"registration_x":3,"registration_y":-2,"grain":0.18}]]
    },
    midnight_riso: {
      label: "Midnight Riso", category: "Печать",
      steps: [["print.riso_multi",{"channels":"2","ink1":"#121E3A","ink2":"#FF4D8D","frequency":10,"ink_density":0.95,"grain":0.25}]]
    },
    candy_registration: {
      label: "Candy Registration", category: "Печать",
      steps: [["print.riso_multi",{"channels":"3","ink1":"#FF3E8A","ink2":"#00B8D4","ink3":"#FFE033","frequency":8,"registration_x":5,"registration_y":4}]]
    },
    three_ink_poster: {
      label: "Three Ink Poster", category: "Печать",
      steps: [["print.riso_multi",{"channels":"3","ink1":"#D6342C","ink2":"#1B5E91","ink3":"#1D1B1A","frequency":8,"ink_density":0.9,"grain":0.15}]]
    },
    vintage_screen: {
      label: "Vintage Screen", category: "Печать",
      steps: [["print.screen_print",{"mesh_freq":7,"ink_density":0.88,"coverage_var":0.35,"spot_color":"#D94A7C","spot_color2":"#1E2438"}]]
    },
    heavy_ink_screen: {
      label: "Heavy Ink", category: "Печать",
      steps: [["print.screen_print",{"mesh_freq":4.5,"ink_density":1.25,"ink_spread":0.32,"squeegee_pressure":0.9,"spot_color":"#E03C31","spot_color2":"#141414"}]]
    },
    imperfect_screen: {
      label: "Imperfect Screen", category: "Печать",
      steps: [["print.screen_print",{"mesh_freq":9,"coverage_var":0.72,"squeegee_dir":"vertical","squeegee_pressure":0.45,"paper_influence":0.65}]]
    },
    bold_color_blocks: {
      label: "Bold Color Blocks", category: "Печать",
      steps: [["print.screen_print",{"edge_softness":0.08,"ink_density":1.1,"spot_color":"#1D4ED8","spot_color2":"#111827","paper":"#FFFDF7"}]]
    },
    copperplate_etching: {
      label: "Copperplate", category: "Печать",
      steps: [["print.etching",{"acid_bite":0.75,"line_spacing":4.5,"contour_follow":0.8,"aquatint":0.2,"ink":"#2B1D16","paper":"#F5ECDC"}]]
    },
    dense_etching: {
      label: "Dense Etching", category: "Печать",
      steps: [["print.etching",{"acid_bite":1.05,"line_spacing":3.5,"cross_threshold":0.32,"aquatint":0.55}]]
    },
    fine_crosshatch: {
      label: "Fine Crosshatch", category: "Печать",
      steps: [["print.engraving",{"line_density":1.4,"crosshatch":0.75,"stroke_width":0.85,"contrast":1.2}]]
    },
    black_relief: {
      label: "Black Relief", category: "Печать",
      steps: [["print.linocut",{"carve_mode":"linocut","threshold":0.48,"detail":0.75,"contrast":1.45,"ink":"#141216"}]]
    },
    rough_linocut: {
      label: "Rough Linocut", category: "Печать",
      steps: [["print.linocut",{"carve_mode":"rough_relief","edge_roughness":0.7,"stroke_width":7,"paper_influence":0.5,"ink":"#2B1810"}]]
    },
    letterpress_deboss: {
      label: "Letterpress Deboss", category: "Печать",
      steps: [["print.letterpress",{"pressure":0.85,"deboss":1.1,"edge_halo":0.65,"paper_influence":0.55,"ink":"#231A1D","paper":"#F7F1E8"}]]
    },
    fine_technical_pen: {
      name: 'Fine Technical Pen',
      category: 'Иллюстрация',
      description: 'Чёткая техническая тушь с тонкими контурами и ровной штриховкой.',
      steps: [["illustration.pen_ink",{"style":"technical_ink","line_weight":0.85,"contour_strength":0.95,"detail_level":0.8,"edge_sensitivity":0.62,"stroke_density":0.55,"line_irregularity":0.1,"ink":"#141418","paper":"#FCFBF7"}]]
    },
    vintage_ink: {
      name: 'Vintage Ink',
      category: 'Иллюстрация',
      description: 'Книжная гравюра пером на тёплой бумаге с лёгкой неровностью линий.',
      steps: [["illustration.pen_ink",{"style":"fine_pen","line_weight":1.1,"contour_strength":0.85,"detail_level":0.7,"stroke_density":0.7,"line_irregularity":0.35,"paper_influence":0.45,"ink":"#2B1E1A","paper":"#F5EAD6"}]]
    },
    loose_ink: {
      name: 'Loose Ink',
      category: 'Иллюстрация',
      description: 'Свободный набросок пером с разрывами штриха и выразительным контуром.',
      steps: [["illustration.pen_ink",{"style":"loose_illustration","line_weight":1.45,"contour_strength":0.95,"detail_level":0.48,"stroke_density":0.58,"line_irregularity":0.55,"paper_influence":0.35,"ink":"#161214","paper":"#FAF6EE"}]]
    },
    comic_contour: {
      name: 'Comic Contour',
      category: 'Иллюстрация',
      description: 'Смелый комиксный контур тушью с плотными теневыми штрихами.',
      steps: [["illustration.pen_ink",{"style":"comic_ink","line_weight":1.85,"contour_strength":1.2,"edge_sensitivity":0.72,"local_contrast":0.8,"stroke_density":0.75,"line_irregularity":0.15,"ink":"#0E0D10","paper":"#FFFDF8"}]]
    },
    classic_crosshatch: {
      name: 'Classic Crosshatch',
      category: 'Иллюстрация',
      description: 'Классическая перекрёстная штриховка без муара с плавным переходом теней.',
      steps: [["illustration.crosshatching",{"hatch_mode":"crosshatch","hatch_angle":35,"secondary_angle":-55,"line_spacing":6,"line_width":0.42,"crosshatch_strength":0.75,"irregularity":0.18}]]
    },
    contour_study: {
      name: 'Contour Study',
      category: 'Иллюстрация',
      description: 'Штриховка строго по касательной к форме и изгибам объекта.',
      steps: [["illustration.crosshatching",{"hatch_mode":"contour","curvature":0.75,"line_spacing":5.5,"line_width":0.45,"crosshatch_strength":0.6,"edge_preservation":0.75,"irregularity":0.22}]]
    },
    dense_engraving_sketch: {
      name: 'Dense Engraving Sketch',
      category: 'Иллюстрация',
      description: 'Трёхслойная плотная штриховка с глубокой проработкой теней.',
      steps: [["illustration.crosshatching",{"hatch_mode":"dense_shading","line_spacing":5,"line_width":0.48,"tone_response":1.25,"density":1.05,"crosshatch_strength":0.85,"edge_preservation":0.7}]]
    },
    architectural_hatching: {
      name: 'Architectural Hatching',
      category: 'Иллюстрация',
      description: 'Строгая архитектурная параллельная штриховка с чёткими гранями.',
      steps: [["illustration.crosshatching",{"hatch_mode":"parallel","hatch_angle":45,"line_spacing":5,"line_width":0.38,"edge_preservation":0.9,"irregularity":0.06,"ink":"#1D222B","paper":"#F7F6F2"}]]
    },
    hb_pencil: {
      name: 'HB Pencil',
      category: 'Иллюстрация',
      description: 'Твёрдый карандаш HB: тонкий академический штрих и чистые света.',
      steps: [["illustration.graphite",{"pencil_style":"hard_pencil","pencil_hardness":0.72,"pressure":0.68,"stroke_scale":2.8,"smudge":0.22,"grain":0.35,"detail":0.78,"paper_influence":0.4,"ink":"#3A3A40","paper":"#FAF8F3"}]]
    },
    soft_graphite: {
      name: 'Soft Graphite',
      category: 'Иллюстрация',
      description: 'Мягкий графит 4B с бархатистым растушёвыванием и глубокими полутонами.',
      steps: [["illustration.graphite",{"pencil_style":"soft_graphite","pencil_hardness":0.2,"pressure":0.95,"stroke_scale":4.2,"graphite_density":1.05,"smudge":0.65,"grain":0.52,"paper_influence":0.5,"ink":"#222226","paper":"#F6F2EA"}]]
    },
    detailed_pencil: {
      name: 'Detailed Pencil',
      category: 'Иллюстрация',
      description: 'Детальный карандашный портрет/предметка с акцентом на контуры и текстуру.',
      steps: [["illustration.graphite",{"pencil_style":"detailed","pencil_hardness":0.52,"pressure":0.82,"stroke_scale":2.4,"smudge":0.35,"detail":0.9,"grain":0.4,"paper_influence":0.38}]]
    },
    rough_sketch: {
      name: 'Rough Sketch',
      category: 'Иллюстрация',
      description: 'Быстрый выразительный карандашный набросок с крупным штрихом.',
      steps: [["illustration.graphite",{"pencil_style":"sketch","pencil_hardness":0.35,"pressure":0.85,"stroke_scale":5.5,"graphite_density":0.88,"smudge":0.3,"grain":0.62,"paper_influence":0.6}]]
    },
    soft_charcoal: {
      name: 'Soft Charcoal',
      category: 'Иллюстрация',
      description: 'Мягкий уголь с плотными тональными массами и деликатными бликами.',
      steps: [["illustration.charcoal",{"charcoal_style":"soft_charcoal","stroke_size":10,"darkness":1.08,"pressure":0.82,"smudge_radius":0.78,"grain_intensity":0.48,"paper_texture":0.45,"highlight_preservation":0.5}]]
    },
    expressive_charcoal: {
      name: 'Expressive Charcoal',
      category: 'Иллюстрация',
      description: 'Экспрессивный уголь с грубыми мазками, разрывом края и яркими бликами.',
      steps: [["illustration.charcoal",{"charcoal_style":"expressive","stroke_size":13,"stroke_density":0.95,"darkness":1.28,"pressure":0.98,"smudge_radius":0.52,"grain_scale":2.4,"grain_intensity":0.82,"paper_texture":0.7,"highlight_preservation":0.58}]]
    },
    dark_portrait: {
      name: 'Dark Portrait',
      category: 'Иллюстрация',
      description: 'Драматический тёмный уголь для портретов с глубоким бархатным тоном.',
      steps: [["illustration.charcoal",{"charcoal_style":"rough_charcoal","stroke_size":8.5,"stroke_density":1.05,"darkness":1.42,"pressure":1.05,"smudge_radius":0.7,"grain_intensity":0.68,"highlight_preservation":0.4,"ink":"#0E0C0E","paper":"#ECE4D8"}]]
    },
    charcoal_study: {
      name: 'Charcoal Study',
      category: 'Иллюстрация',
      description: 'Академический этюд углём на фактурной бумаге.',
      steps: [["illustration.charcoal",{"charcoal_style":"charcoal_sketch","stroke_size":11,"stroke_density":0.8,"darkness":1.05,"smudge_radius":0.55,"grain_scale":1.6,"grain_intensity":0.6,"paper_texture":0.62,"highlight_preservation":0.52}]]
    },
    litho_crayon: {
      name: 'Litho Crayon',
      category: 'Иллюстрация',
      description: 'Литографский жирный мелок на зернистом известняковом камне.',
      steps: [["illustration.lithography",{"crayon_texture":0.82,"tusche_intensity":0.35,"stroke_weight":1.1,"grain":0.72,"stone_grain":0.68,"ink_density":0.95}]]
    },
    tusche_wash: {
      name: 'Tusche Wash',
      category: 'Иллюстрация',
      description: 'Мягкая литографская размывка тушью с плавными тональными переходами.',
      steps: [["illustration.lithography",{"crayon_texture":0.38,"tusche_intensity":0.88,"stroke_weight":0.85,"tonal_range":1.2,"edge_softness":0.72,"stone_grain":0.42,"ink_density":0.9}]]
    },
    limestone_print: {
      name: 'Limestone Print',
      category: 'Иллюстрация',
      description: 'Классическая литография с балансом мелка, размывки и фактуры камня.',
      steps: [["illustration.lithography",{"crayon_texture":0.65,"tusche_intensity":0.62,"stroke_weight":1,"tonal_range":1.05,"edge_softness":0.48,"grain":0.58,"stone_grain":0.62,"ink":"#1D1A22","paper":"#F4EDE0"}]]
    },
    deep_stone_litho: {
      name: 'Deep Stone Litho',
      category: 'Иллюстрация',
      description: 'Насыщенная контрастная литография с глубоким чёрным тоном на тёплой бумаге.',
      steps: [["illustration.lithography",{"crayon_texture":0.75,"tusche_intensity":0.7,"stroke_weight":1.25,"tonal_range":1.35,"edge_softness":0.35,"grain":0.65,"stone_grain":0.55,"ink_density":1.15,"ink":"#121016","paper":"#EFE6D5"}]]
    }
  };

  const thumbCache = Object.create(null);
  // Куда применять импортированную палитру: заполняется при отрисовке строки.
  let paletteImportTarget = null;
  // Свои палитры: имя + цвета, живут в localStorage рядом с прочими настройками.
  let userPalettes = [];
  let thumbQueue = null;

  const state = {
    sourceCanvas: null,
    sourceName: '',
    sourceWidth: 0,
    sourceHeight: 0,
    sourceBytes: null,
    sourceMime: '',
    sourceType: '',
    sourceDpi: null,
    color: (window.DSA_COLOR && typeof window.DSA_COLOR.createColorState === 'function')
      ? window.DSA_COLOR.createColorState()
      : { sourceSpace: 'srgb', workingSpace: 'srgb', displaySpace: 'srgb', outputSpace: 'srgb', policy: 'legacy-srgb', iccStatus: 'none', iccDescription: '', iccBytes: null },
    projectId: null,
    projectName: '',
    projectCreated: '',
    savedAt: 0,
    preview: null,
    previewScale: 1,
    previewFast: null,
    previewFastScale: 1,
    previewIsFast: false,
    // До какого момента правки считаются «живым» перетаскиванием. Только в это
    // окно разрешено временное превью 900 px: программные рендеры (открытие
    // примера, применение пресета) всегда идут в полном размере.
    interactiveUntil: 0,
    originalCanvas: null,
    result: null,
    pipeline: [],
    global: { uid: 'global', enabled: false, mask: null },
    selected: null,
    worker: null,
    workerGeneration: -1,
    workerSteps: 0,
    sourceSeq: 0,
    renderStamp: 0,
    cacheStats: null,
    lastWorkerError: null,
    lastHistogram: null,
    blinkPhase: 0,
    generation: 0,
    busy: false,
    exporting: false,
    compare: false,
    diffMode: false,
    // Показ оригинала по удержанию клавиши O (как «до/после» в редакторах).
    showOriginal: false,
    blink: false,
    split: 50,
    mode: 'live',
    dirty: false,
    touchedAt: 0,
    canvasMat: 'checker',
    zoom: null,
    effectiveScale: 1,
    page: 'library',
    theme: DEFAULT_THEME,
    themeChoice: 'default',
    tint: readTint(),
    collapsed: new Set(),
  openedGroups: new Set(),
    history: [],
    historyIndex: -1,
    debounce: null,
    toastTimer: null,
    libraryFilter: 'all',
    libraryQuery: '',
    favorites: [],
    recentEffects: [],
    customPresets: {},
    autosaveTimer: null,
    exportSettings: null,
    histSource: 'result',
    libraryMode: 'effects',
    expandedStep: null,
    masks: [],
    selectedMasks: [],
    maskPrimary: null,
    // Маска, которую сейчас правят, и инструмент правки. Не связаны с шагом:
    // привязка к шагу живёт в step.maskId и меняется только явной командой.
    activeMaskId: null,
    maskEditMode: 'select',
    maskSession: false,
    inspectorMode: false,
    // Правая колонка видна по умолчанию; «Панель» в шапке освобождает место холсту.
    panelHidden: false,
    inspectorHidden: false,
  inspectorPinned: false,
  inspectorUserClosed: false,
    presetCategory: 'all',
    presetFavoritesOnly: false,
    gallerySignature: '',
    galleryPending: null
  };
  let uid = 0;
  let drag = null;

  /* -------------------------------------------------------------- утилиты */
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function svgIcon(name, size) {
    const box = size || 14;
    return `<svg viewBox="0 0 24 24" width="${box}" height="${box}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
  }

  function formatNumber(value, step) {
    const number = Number(value);
    if (!Number.isFinite(number)) return String(value);
    if (Number(step) >= 1) return String(Math.round(number * 100) / 100);
    return String(Math.round(number * 1000) / 1000);
  }

  function formatPixels(count) {
    if (!count) return '0';
    const million = i18n() && i18n().language === 'en' ? 'MP' : 'Мп';
    const thousand = i18n() && i18n().language === 'en' ? 'KP' : 'Кп';
    if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(2)} ${million}`;
    if (count >= 1000) return `${(count / 1000).toFixed(0)} ${thousand}`;
    return String(count);
  }

  function plural(count, forms) {
    const value = Math.abs(count) % 100;
    const last = value % 10;
    if (value > 10 && value < 20) return forms[2];
    if (last > 1 && last < 5) return forms[1];
    if (last === 1) return forms[0];
    return forms[2];
  }

  function stepsLabel(count) {
    if (window.DS_I18N) return window.DS_I18N.steps(count);
    return `${count} ${plural(count, ['шаг', 'шага', 'шагов'])}`;
  }

  function categoryColor(category) {
    return CAT_COLORS[category] || '#A62B58';
  }

  function setRangeFill(input) {
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const value = Number(input.value) || 0;
    const percent = max === min ? 0 : ((value - min) / (max - min)) * 100;
    input.style.setProperty('--p', `${clamp(percent, 0, 100).toFixed(2)}%`);
  }

  function makeStep(effect, params) {
    uid += 1;
    return {
      uid,
      effect,
      params: Object.assign(A.defaults(effect), params || {}),
      enabled: true,
      opacity: 1,
      blend: 'normal',
      mask: null
    };
  }

  function makeGroupStep(name, children) {
    uid += 1;
    return {
      uid,
      kind: 'group',
      name: name || `Группа ${uid}`,
      collapsed: false,
      enabled: true,
      opacity: 1,
      blend: 'normal',
      maskId: null,
      mask: null,
      children: Array.isArray(children) ? children : []
    };
  }

  function findStepLocation(uidValue, list, parent) {
    const arr = list || state.pipeline;
    for (let i = 0; i < arr.length; i += 1) {
      const s = arr[i];
      if (!s) continue;
      if (s.uid === uidValue) return { list: arr, index: i, step: s, parent: parent || null };
      if ((s.kind === 'group' || Array.isArray(s.children)) && Array.isArray(s.children)) {
        const nested = findStepLocation(uidValue, s.children, s);
        if (nested) return nested;
      }
    }
    return null;
  }

  function flattenSteps(list, depth) {
    const out = [];
    const d = depth || 0;
    for (const s of (list || state.pipeline)) {
      if (!s) continue;
      out.push({ step: s, depth: d });
      if ((s.kind === 'group' || Array.isArray(s.children)) && Array.isArray(s.children)) {
        out.push(...flattenSteps(s.children, d + 1));
      }
    }
    return out;
  }

  function currentStep() {
    const loc = findStepLocation(state.selected);
    return loc ? loc.step : null;
  }

  function serializeStepNode(step) {
    if (!step) return null;
    if (step.kind === 'group' || (Array.isArray(step.children) && !step.effect)) {
      return {
        uid: step.uid,
        kind: 'group',
        name: step.name || 'Группа',
        collapsed: Boolean(step.collapsed),
        enabled: step.enabled !== false,
        opacity: step.opacity == null ? 1 : step.opacity,
        blend: step.blend || 'normal',
        maskId: step.maskId == null ? null : step.maskId,
        mask: step.mask ? Object.assign({}, step.mask) : null,
        children: (step.children || []).map(serializeStepNode).filter(Boolean)
      };
    }
    const out = {
      uid: step.uid,
      effect: step.effect,
      params: Object.assign({}, step.params),
      enabled: step.enabled !== false,
      opacity: step.opacity == null ? 1 : step.opacity,
      blend: step.blend || 'normal',
      maskId: step.maskId == null ? null : step.maskId,
      mask: step.mask ? Object.assign({}, step.mask) : null
    };
    if (step.kind) out.kind = step.kind;
    if (step.label) out.label = step.label;
    return out;
  }

  function serializePipeline() {
    return state.pipeline.map(serializeStepNode).filter(Boolean);
  }

  /* Библиотека масок — рядом с шагами, чтобы при открытии маски не размножались. */
  function serializeMasks() {
    if (!Array.isArray(state.masks) || !state.masks.length) return [];
    return state.masks.map((mask) => {
      const lib = maskLib();
      const geometry = lib ? lib.geometryOf(mask) : Object.assign({}, mask);
      const entry = Object.assign(geometry, { id: mask.id, name: mask.name });
      // Состав объединённой маски нужен истории (undo/redo), в проект он не
      // попадает: project.js сериализует только маску шага.
      if (Array.isArray(mask.sourceIds)) entry.sourceIds = mask.sourceIds.slice();
      return entry;
    });
  }

  function serializeGlobalMask() {
    const global = state.global;
    if (!global || !global.enabled || !global.mask) return null;
    return Object.assign({ enabled: true }, global.mask);
  }

  /* -------------------------------------------------------------- сообщения */
  /* Тост обязан быть виден поверх модальных <dialog>: они уводят содержимое в
   * top layer, а обычный div остаётся под подложкой. popover="manual"
   * добавляем из JS (разметку не трогаем) и показываем через showPopover().
   * Сообщения пачки, экспорта и проекта теперь доходят до пользователя. */
  function showToastLayer(toast) {
    if (!toast || !('showPopover' in toast)) return;
    if (!toast.hasAttribute('popover')) toast.setAttribute('popover', 'manual');
    if (toast.matches(':popover-open')) return;
    try {
      toast.showPopover();
    } catch (error) {
      // Popover уже открыт или элемент вне документа — тост просто остаётся
      // обычным слоем, как раньше.
    }
  }

  function hideToast(toast) {
    const node = toast || $('#toast');
    if (!node) return;
    if (typeof node.hidePopover === 'function' && node.matches(':popover-open')) {
      try {
        node.hidePopover();
      } catch (error) {
        // Уже закрыт — дальше просто прячем.
      }
    }
    node.hidden = true;
  }

  function announce(message, error, action) {
    const toast = $('#toast');
    // Ошибки озвучиваем сразу (assertive), обычные подсказки — вежливо.
    toast.setAttribute('role', error ? 'alert' : 'status');
    toast.setAttribute('aria-live', error ? 'assertive' : 'polite');
    toast.textContent = T(message);
    toast.classList.toggle('error', Boolean(error));
    toast.classList.toggle('has-action', Boolean(action));
    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'toast-action';
      button.textContent = T(action.label || 'Отменить');
      button.addEventListener('click', () => {
        hideToast(toast);
        if (typeof action.run === 'function') action.run();
      });
      toast.appendChild(button);
    }
    toast.hidden = false;
    showToastLayer(toast);
    // На телефоне подсказка короче и снимается касанием: иначе она висит над
    // панелью управления и мешает следующим действиям.
    const narrow = window.matchMedia('(max-width: 900px)').matches;
    toast.onclick = () => { hideToast(toast); };
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { hideToast(toast); }, action ? 7000 : (narrow ? 2400 : 4200));
    const dot = $('#statusDot');
    dot.classList.toggle('error', Boolean(error));
    if (error) setStatus(message);
  }

  function setStatus(text) {
    $('#statusText').textContent = T(text);
  }


  /* Единица времени зависит от языка интерфейса: раньше «мс» оставалось
   * русским в английском режиме, потому что строка состояния собирается из
   * частей и словарём по целой строке не ловится. */
  function msLabel(milliseconds) {
    const value = Math.round(Number(milliseconds) || 0);
    if (window.DS_I18N && window.DS_I18N.language === 'en') return `${value} ms`;
    return `${value} мс`;
  }

  function setEngine(label) {
    $('#engineStatus').textContent = label;
  }

  function setSpeed(milliseconds) {
    $('#speedStatus').textContent = milliseconds == null ? T('— мс') : T(`${Math.round(milliseconds)} мс`);
  }

  function setBusy(value, label, done, total) {
    state.busy = value;
    document.body.classList.toggle('is-busy', Boolean(value));
    const badge = $('#renderBadge');
    badge.hidden = !value;
    if (value) badge.textContent = T(label || 'Рендер…');
    const progress = $('#progress');
    if (value && total) {
      progress.hidden = false;
      const percent = Math.round((done / Math.max(1, total)) * 100);
      $('#progressBar').style.width = `${percent}%`;
      progress.setAttribute('aria-valuenow', String(percent));
      progress.setAttribute('aria-valuetext', `${percent}%`);
    } else if (!value) {
      progress.hidden = true;
      progress.setAttribute('aria-valuenow', '0');
      progress.setAttribute('aria-valuetext', '0%');
      $('#progressBar').style.width = '0%';
    }
    $('#statusDot').classList.toggle('busy', Boolean(value));
    updateActions();
  }

  /* --------------------------------------------------------------- действия */
  function updateActions() {
    const hasImage = Boolean(state.sourceCanvas);
    const busy = state.busy || state.exporting;
    setExportEnabled(hasImage && !busy);
    $('#clearBtn').disabled = state.pipeline.length === 0;
    $('#saveProjectBtn').disabled = state.pipeline.length === 0;
    $('#resetParamsBtn').disabled = !currentStep();
    const deleteStepBtn = $('#deleteStepBtn');
    if (deleteStepBtn) deleteStepBtn.disabled = !currentStep();
    $('#compareRange').disabled = !state.compare || !hasImage;
    $('#fitBtn').disabled = !hasImage;
    $('#zoomInBtn').disabled = !hasImage;
    $('#zoomOutBtn').disabled = !hasImage;
    $('#docName').textContent = hasImage ? state.sourceName : 'Нет изображения';
    // Полное имя доступно по наведению и скринридеру, даже если в шапке оно обрезано по ширине.
    const docNameNode = $('#docName');
    if (hasImage) docNameNode.title = `${state.sourceName} · ${state.sourceWidth}×${state.sourceHeight} px`;
    else docNameNode.removeAttribute('title');
    $('#docDims').textContent = hasImage
      ? `${state.sourceWidth}×${state.sourceHeight} px · ${formatPixels(state.sourceWidth * state.sourceHeight)}`
      : 'загрузите файл или откройте пример';
    const stageName = $('#stageName');
    if (stageName) stageName.textContent = hasImage ? state.sourceName : 'Изображение';
    const stageInfo = $('#stageInfo');
    if (stageInfo) stageInfo.textContent = hasImage ? `${state.sourceWidth}×${state.sourceHeight}` : '—';
    $('#sbFileInfo').textContent = hasImage
      ? `${state.sourceName} · ${state.sourceWidth}×${state.sourceHeight}`
      : 'Файл не выбран';
    const count = state.pipeline.length;
    $('#pipelineCount').textContent = count ? `${stepsLabel(count)} · применяются сверху вниз` : stepsLabel(count);
    $('#updateBtn').hidden = state.mode === 'live';
    $('#updateBtn').disabled = !hasImage;
    const undo = $('#undoBtn');
    const redo = $('#redoBtn');
    undo.disabled = state.historyIndex <= 0;
    redo.disabled = state.historyIndex < 0 || state.historyIndex >= state.history.length - 1;
    const projectLabel = $('#projectNameLabel');
    if (projectLabel) projectLabel.textContent = state.projectName || 'Без проекта';
    const savedLabel = $('#projectSavedLabel');
    if (savedLabel) {
      savedLabel.textContent = state.savedAt
        ? T(`Сохранён ${new Date(state.savedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`)
        : 'Не сохранён на диск';
    }
    const dirtyDot = $('#dirtyDot');
    if (dirtyDot) {
      const unsaved = hasImage && state.touchedAt > (state.savedAt || 0) && state.touchedAt > 0;
      dirtyDot.hidden = !unsaved;
      dirtyDot.title = unsaved ? T('Несохранённые изменения') : '';
      dirtyDot.setAttribute('aria-label', unsaved ? T('Несохранённые изменения') : '');
    }
    const step = currentStep();
    const maskBadge = $('#maskBadge');
    if (maskBadge) maskBadge.hidden = !(step && step.mask);
    const globalBadge = $('#globalMaskBadge');
    if (globalBadge) globalBadge.hidden = !(state.global && state.global.enabled && state.global.mask);
    updateZoomLabel();
  }

  function setExportEnabled(enabled) {
    const exportButton = $('#exportBtn');
    if (exportButton) exportButton.disabled = !enabled;
    const transformButton = $('#transformBtn');
    if (transformButton) transformButton.disabled = !enabled;
  }

  /* ------------------------------------------------------------------- тон */
  const TINT_KEY = 'dither.tint';

  function readTint() {
    try {
      const raw = window.localStorage.getItem(TINT_KEY);
      if (raw) return DS_TINT.normalize(JSON.parse(raw));
    } catch (error) {
      /* приватный режим или битые данные — остаётся значение по умолчанию */
    }
    return DS_TINT.normalize(DS_TINT.DEFAULT);
  }

  function persistTint() {
    try {
      window.localStorage.setItem(TINT_KEY, JSON.stringify(state.tint));
    } catch (error) {
      /* приватный режим */
    }
  }

  function applyTintTo(result) {
    if (!result || !window.DS_TINT) return result;
    return DS_TINT.apply(result, state.tint);
  }

  function syncTintUi() {
    const enabled = $('#tintEnabled');
    if (!enabled) return;
    enabled.checked = state.tint.enabled;
    $('#tintColor').value = state.tint.color.toLowerCase();
    $('#tintHex').textContent = state.tint.color.toUpperCase();
    $('#tintMode').value = state.tint.mode;
    const percent = Math.round(state.tint.opacity * 100);
    $('#tintOpacity').value = String(percent);
    $('#tintOpacityValue').textContent = `${percent}%`;
    ['#tintColor', '#tintMode', '#tintOpacity'].forEach((selector) => {
      $(selector).disabled = !state.tint.enabled;
    });
    const badge = $('#toneFoldBadge');
    if (badge) {
      badge.textContent = state.tint.enabled ? 'вкл' : 'выкл';
      badge.classList.toggle('is-on', state.tint.enabled);
    }
  }

  function setTint(patch, options) {
    state.tint = DS_TINT.normalize(Object.assign({}, state.tint, patch));
    persistTint();
    syncTintUi();
    if (state.sourceCanvas) {
      if (!options || options.history !== false) pushHistory();
      scheduleRender('commit');
    }
  }

  function hasUnsavedChanges() {
    return Boolean(state.sourceCanvas && state.touchedAt > (state.savedAt || 0));
  }

  function confirmDiscard(actionLabel) {
    if (!hasUnsavedChanges()) return true;
    const text = `Есть несохранённые изменения. ${actionLabel || 'Продолжить и потерять их?'}`;
    return typeof window.confirm === 'function' ? window.confirm(T(text)) : true;
  }

  /* ------------------------------------------------------------------- темы */
  function readTheme() {
    let stored = null;
    try {
      stored = window.localStorage.getItem(THEME_KEY);
    } catch (error) {
      stored = null;
    }
    if (stored && THEMES.some((theme) => theme.id === stored)) {
      state.themeChoice = stored;
      state.theme = stored;
    } else {
      state.themeChoice = 'default';
      state.theme = DEFAULT_THEME;
    }
    applyTheme();
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const value = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim();
      if (value) meta.setAttribute('content', value);
    }
    renderTokenPreview();
  }

  function setTheme(choice) {
    if (choice === 'default') {
      state.themeChoice = 'default';
      state.theme = DEFAULT_THEME;
      try { window.localStorage.removeItem(THEME_KEY); } catch (error) { /* приватный режим */ }
    } else if (THEMES.some((theme) => theme.id === choice)) {
      state.themeChoice = choice;
      state.theme = choice;
      try { window.localStorage.setItem(THEME_KEY, choice); } catch (error) { /* приватный режим */ }
    }
    applyTheme();
    renderThemes();
  }

  function renderThemes() {
    ['#themeGrid', '#themeGridSide'].forEach((selector) => {
      const host = $(selector);
      if (!host) return;
      host.innerHTML = '';
      THEMES.forEach((theme) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'theme-chip';
        chip.dataset.themeChoice = theme.id;
        chip.setAttribute('aria-pressed', String(state.themeChoice === theme.id));
        chip.innerHTML = `<span class="dots">${theme.dots.map((color) => `<i style="background:${escapeHtml(color)}"></i>`).join('')}</span><span>${escapeHtml(theme.label)}</span>`;
        host.appendChild(chip);
      });
      const plain = document.createElement('button');
      plain.type = 'button';
      plain.className = 'theme-chip plain';
      plain.dataset.themeChoice = 'default';
      plain.setAttribute('aria-pressed', String(state.themeChoice === 'default'));
      plain.textContent = 'По умолчанию';
      host.appendChild(plain);
    });
  }

  function renderTokenPreview() {
    const host = $('#tokenPreview');
    if (!host) return;
    const tokens = ['--bg', '--surface', '--surface_2', '--line', '--text', '--accent', '--canvas', '--check_b'];
    const styles = getComputedStyle(document.documentElement);
    host.innerHTML = tokens
      .map((token) => `<i style="background:${styles.getPropertyValue(token).trim() || 'transparent'}" title="${escapeHtml(token.replace('--', ''))}"></i>`)
      .join('');
  }

  /* --------------------------------------------------------------- страницы */
  /* На широком экране параметры живут в правом инспекторе. Тогда в левой
   * колонке показываем библиотеку: пустая панель выглядела как сбой. */
  function deckPageFor(name) {
    return name === 'params' && state.inspectorMode ? 'library' : name;
  }

  function applyDeckPage(name) {
    const displayed = deckPageFor(name);
    $$('.page').forEach((page) => {
      if (page.dataset.page === displayed) page.dataset.active = '1';
      else delete page.dataset.active;
    });
    $$('.rail-btn[data-page]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.page === displayed));
    });
  }

  function setPage(name) {
    const pages = $$('.page');
    if (!pages.some((page) => page.dataset.page === name)) return;
    state.page = name;
    // Панель предпросмотра принадлежит библиотеке: на другой странице закрепление
    // снимаем, иначе оно «всплывает» при возврате.
    if (name !== 'library') unpinLibraryPreview();
    applyDeckPage(name);
    if (name === 'theme') renderTokenPreview();
    if (name === 'mask' && window.DSPRO && window.DSPRO.renderMaskPage) window.DSPRO.renderMaskPage();
    if (name === 'mask') renderMaskLibrary();
    syncMaskOutlines();
    document.dispatchEvent(new CustomEvent('ds-page', { detail: { page: name } }));
  }

  /* ------------------------------------------------------------------ холст */
  function applyZoom() {
    const canvas = $('#canvas');
    const result = state.result;
    if (!result || !canvas.dataset.ready) return;
    const stage = $('.canvas-stage');
    if (!stage) return;
    const styles = getComputedStyle(stage);
    const padX = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
    const padY = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
    // Свободное место считаем по окну прокрутки, а не по .canvas-stage: у
    // последнего высота равна содержимому плюс padding, поэтому при открытом
    // нижнем листе (padding-bottom = высота листа) масштаб не уменьшался и
    // холст уезжал под панель.
    const viewport = $('#canvasScroll') || stage;
    const availWidth = Math.max(48, viewport.clientWidth - padX);
    const availHeight = Math.max(48, viewport.clientHeight - padY);
    const fitScale = Math.min(availWidth / result.width, availHeight / result.height, 1);
    const scale = state.zoom == null ? Math.max(fitScale, MIN_ZOOM) : state.zoom;
    state.effectiveScale = scale;
    canvas.style.width = `${Math.max(1, Math.round(result.width * scale))}px`;
    canvas.style.height = `${Math.max(1, Math.round(result.height * scale))}px`;
    canvas.classList.toggle('pixelated', scale >= 1.2);
    if (window.DSMASK && window.DSMASK.drawOverlay) window.DSMASK.drawOverlay();
    updateZoomLabel();
  }

  function updateZoomLabel() {
    const label = `${Math.round((state.effectiveScale || 1) * 100)}%`;
    const chip = $('#zoomStatus');
    if (chip) chip.textContent = label;
    const bar = $('#zoomStatusBar');
    if (bar) bar.textContent = label;
  }

  function zoomBy(factor, clientX, clientY) {
    const canvas = $('#canvas');
    if (!canvas.dataset.ready) return;
    const shell = $('#canvasScroll');
    const before = canvas.getBoundingClientRect();
    if (!before.width || !before.height) return;
    const anchorX = clientX == null ? 0.5 : clamp((clientX - before.left) / before.width, 0, 1);
    const anchorY = clientY == null ? 0.5 : clamp((clientY - before.top) / before.height, 0, 1);
    const next = clamp((state.effectiveScale || 1) * factor, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(next - (state.effectiveScale || 1)) < 0.0005) return;
    state.zoom = next;
    applyZoom();
    const after = canvas.getBoundingClientRect();
    const dx = (after.left + anchorX * after.width) - (before.left + anchorX * before.width);
    const dy = (after.top + anchorY * after.height) - (before.top + anchorY * before.height);
    shell.scrollLeft += dx;
    shell.scrollTop += dy;
  }

  function resetZoom() {
    state.zoom = null;
    applyZoom();
    centerCanvas();
  }

  /* 1:1 — один пиксель изображения на пиксель экрана; после смены масштаба
   * холст возвращается в центр, иначе он «уезжает» в угол прокрутки. */
  function setZoom100() {
    if (!state.sourceCanvas) return;
    state.zoom = 1;
    applyZoom();
    centerCanvas();
  }

  function centerCanvas() {
    const shell = $('#canvasScroll');
    const canvas = $('#canvas');
    if (!shell || !canvas || !canvas.dataset.ready) return;
    shell.scrollLeft = Math.max(0, (canvas.offsetWidth - shell.clientWidth) / 2);
    shell.scrollTop = Math.max(0, (canvas.offsetHeight - shell.clientHeight) / 2);
  }

  /* Фон холста — только визуализация: класс на #canvasShell меняет шахматку
   * или подложку, обработка и экспорт о нём не знают. */
  const MAT_KEY = 'ds.canvasMat';
  const MAT_MODES = ['checker', 'gray', 'light', 'dark', 'pink'];

  function applyCanvasMat(value, persist) {
    const shell = $('#canvasShell');
    if (!shell) return;
    const mat = MAT_MODES.includes(value) ? value : 'checker';
    state.canvasMat = mat;
    shell.dataset.mat = mat;
    shell.classList.toggle('mat-dark', mat === 'dark');
    const select = $('#matSelect');
    if (select && select.value !== mat) select.value = mat;
    if (persist !== false) {
      try { window.localStorage.setItem(MAT_KEY, mat); } catch (error) { /* приватный режим */ }
    }
  }

  function readCanvasMat() {
    try {
      const stored = window.localStorage.getItem(MAT_KEY);
      return MAT_MODES.includes(stored) ? stored : 'checker';
    } catch (error) {
      return 'checker';
    }
  }

  /* Ширина левой панели: 240–460 px, значение живёт в localStorage.
   * Двойной щелчок по ручке или Enter возвращают исходные 300 px. */
  const SIDE_KEY = 'ds.sideWidth';
  const SIDE_MIN = 240;
  const SIDE_MAX = 460;
  const SIDE_DEFAULT = 300;

  function syncSplitterValue(id, value, min, max) {
    const node = $('#' + id);
    if (!node) return;
    node.setAttribute('aria-valuenow', String(value));
    node.setAttribute('aria-valuemin', String(min));
    node.setAttribute('aria-valuemax', String(max));
    node.setAttribute('aria-valuetext', `${value} px`);
  }

  function setSideWidth(width, persist) {
    const value = Math.round(clamp(width, SIDE_MIN, SIDE_MAX));
    document.documentElement.style.setProperty('--side-w', `${value}px`);
    syncSplitterValue('sideSplitter', value, SIDE_MIN, SIDE_MAX);
    if (persist) {
      try { window.localStorage.setItem(SIDE_KEY, String(value)); } catch (error) { /* приватный режим */ }
    }
    return value;
  }

  function wireSideSplitter() {
    const handle = $('#sideSplitter');
    const rail = $('#rail');
    try {
      const stored = Number(window.localStorage.getItem(SIDE_KEY));
      if (stored >= SIDE_MIN && stored <= SIDE_MAX) setSideWidth(stored, false);
    } catch (error) { /* приватный режим */ }
    if (!handle) return;
    let dragging = false;
    syncSplitterValue('sideSplitter',
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--side-w')) || SIDE_DEFAULT,
      SIDE_MIN, SIDE_MAX);
    const railWidth = () => (rail ? rail.getBoundingClientRect().width : 52);
    const move = (event) => {
      if (!dragging) return;
      setSideWidth(event.clientX - railWidth(), false);
      applyZoom();
    };
    const end = () => {
      if (!dragging) return;
      dragging = false;
      handle.removeAttribute('data-dragging');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      const width = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--side-w')) || SIDE_DEFAULT;
      setSideWidth(width, true);
      applyZoom();
    };
    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      dragging = true;
      handle.setAttribute('data-dragging', '');
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      event.preventDefault();
    });
    handle.addEventListener('dblclick', () => {
      setSideWidth(SIDE_DEFAULT, true);
      applyZoom();
    });
    handle.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 40 : 16;
      if (event.key === 'Enter' || event.key === 'Home') {
        event.preventDefault();
        setSideWidth(SIDE_DEFAULT, true);
        applyZoom();
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const current = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--side-w')) || SIDE_DEFAULT;
      setSideWidth(current + (event.key === 'ArrowRight' ? step : -step), true);
      applyZoom();
    });
  }

  /* Ширина правого инспектора: 260–460 px, живёт в localStorage.
   * Двойной щелчок по ручке или Enter возвращают исходные 320 px. */
  const INSP_KEY = 'ds.inspWidth';
  const INSP_MIN = 260;
  const INSP_MAX = 460;
  const INSP_DEFAULT = 320;
  const SIDE_COLLAPSE_KEY = 'ds.sideCollapsed';
  const INSPECTOR_KEY = 'ds.inspector';
  const INSPECTOR_PIN_KEY = 'ds.inspectorPinned';

  function setInspWidth(width, persist) {
    const value = Math.round(clamp(width, INSP_MIN, INSP_MAX));
    document.documentElement.style.setProperty('--insp-w', `${value}px`);
    syncSplitterValue('inspSplitter', value, INSP_MIN, INSP_MAX);
    if (persist) {
      try { window.localStorage.setItem(INSP_KEY, String(value)); } catch (error) { /* приватный режим */ }
    }
    return value;
  }

  /* Сброс ширины: убираем пользовательское значение, и ширину снова задаёт токен --insp-w из design.css. */
  function resetInspWidth() {
    document.documentElement.style.removeProperty('--insp-w');
    try { window.localStorage.removeItem(INSP_KEY); } catch (error) { /* приватный режим */ }
    const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--insp-w')) || INSP_DEFAULT;
    syncSplitterValue('inspSplitter', value, INSP_MIN, INSP_MAX);
  }

  function wireInspSplitter() {
    const handle = $('#inspSplitter');
    try {
      const stored = Number(window.localStorage.getItem(INSP_KEY));
      if (stored >= INSP_MIN && stored <= INSP_MAX) setInspWidth(stored, false);
    } catch (error) { /* приватный режим */ }
    if (!handle) return;
    let dragging = false;
    syncSplitterValue('inspSplitter',
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--insp-w')) || INSP_DEFAULT,
      INSP_MIN, INSP_MAX);
    const move = (event) => {
      if (!dragging) return;
      setInspWidth(window.innerWidth - event.clientX, false);
      applyZoom();
    };
    const end = () => {
      if (!dragging) return;
      dragging = false;
      handle.removeAttribute('data-dragging');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      const width = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--insp-w')) || INSP_DEFAULT;
      setInspWidth(width, true);
      applyZoom();
    };
    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      dragging = true;
      handle.setAttribute('data-dragging', '');
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      event.preventDefault();
    });
    handle.addEventListener('dblclick', () => {
      resetInspWidth();
      applyZoom();
    });
    handle.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 40 : 16;
      if (event.key === 'Enter' || event.key === 'Home') {
        event.preventDefault();
        resetInspWidth();
        applyZoom();
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const current = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--insp-w')) || INSP_DEFAULT;
      setInspWidth(current + (event.key === 'ArrowLeft' ? step : -step), true);
      applyZoom();
    });
  }

  /* Панель слева можно свернуть: холст получает всю ширину, а разделы
   * остаются доступны с рельса (клик по разделу разворачивает панель). */
  function setSideCollapsed(collapsed, persist) {
    const shell = $('#shell');
    if (!shell) return;
    const next = Boolean(collapsed);
    if (!next && sideIsOverlay() && !state.inspectorHidden) {
      state.inspectorHidden = true;
      syncInspector();
    }
    shell.classList.toggle('side-collapsed', next);
    const toggle = $('#sideToggleBtn');
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(Boolean(collapsed)));
      toggle.setAttribute('aria-label', collapsed ? 'Развернуть панель' : 'Свернуть панель');
    }
    if (persist) {
      try { window.localStorage.setItem(SIDE_COLLAPSE_KEY, collapsed ? '1' : '0'); } catch (error) { /* приватный режим */ }
    }
    applyZoom();
  }

  /* 901–1279 px: левая панель открывается поверх холста и не отнимает у него
   * ширину (раскладка в design.css). Состояние там временное — не сохраняется. */
  function sideIsOverlay() {
    return window.matchMedia('(min-width: 901px) and (max-width: 1279px)').matches;
  }

  function closeSideOverlay(returnFocus) {
    const shell = $('#shell');
    if (!shell || !sideIsOverlay() || shell.classList.contains('side-collapsed')) return false;
    setSideCollapsed(true, false);
    const toggle = $('#sideToggleBtn');
    if (returnFocus && toggle) toggle.focus();
    return true;
  }

  function closeInspectorOverlay(returnFocus) {
    if (!sideIsOverlay() || state.inspectorHidden) return false;
    state.inspectorHidden = true;
    syncInspector();
    const btn = $('#panelBtn');
    if (returnFocus && btn) btn.focus();
    return true;
  }

  function wireSideOverlay() {
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('dialog[open]')) return;
      if (closeSideOverlay(true) || closeInspectorOverlay(true)) event.preventDefault();
    });
    const shell = $('#canvasShell');
    if (shell) shell.addEventListener('pointerdown', () => {
      closeSideOverlay(false);
      closeInspectorOverlay(false);
    });
  }

  function toggleSideCollapsed() {
    const shell = $('#shell');
    setSideCollapsed(!(shell && shell.classList.contains('side-collapsed')), true);
  }

  function isMediumDesktop() {
    return window.innerWidth >= 1280 && window.innerWidth <= 1599;
  }

  function persistInspectorHidden() {
    if (window.innerWidth < 1600) return;
    try {
      window.localStorage.setItem(INSPECTOR_KEY, state.inspectorHidden ? '1' : '0');
    } catch (error) { /* приватный режим */ }
  }

  function persistInspectorPinned() {
    try {
      window.localStorage.setItem(INSPECTOR_PIN_KEY, state.inspectorPinned ? '1' : '0');
    } catch (error) { /* приватный режим */ }
  }

  /* Восстанавливает раскладку до первого syncInspector/syncPanel: иначе
   * сохранённая ширина и свёрнутые панели применяются с миганием. */
  function restoreLayout() {
    const shell = $('#shell');
    if (!shell) return;
    try {
      const storedCollapse = window.localStorage.getItem(SIDE_COLLAPSE_KEY);
      if (storedCollapse === '1') setSideCollapsed(true, false);
      if (sideIsOverlay()) setSideCollapsed(true, false);
      state.inspectorPinned = window.localStorage.getItem(INSPECTOR_PIN_KEY) === '1';
      if (window.innerWidth >= 1600) {
        state.inspectorHidden = window.localStorage.getItem(INSPECTOR_KEY) === '1';
      } else if (isMediumDesktop()) {
        state.inspectorHidden = !state.inspectorPinned;
      } else if (sideIsOverlay()) {
        state.inspectorHidden = true;
      }
    } catch (error) { /* приватный режим */ }
  }

  function updateStatusDims() {
    const node = $('#statDims');
    if (!node) return;
    node.textContent = state.sourceWidth && state.sourceHeight
      ? `${state.sourceWidth} × ${state.sourceHeight}`
      : '—';
  }


  function compareSource(result) {
    if (!state.originalCanvas) return null;
    if (result.width === state.sourceWidth && result.height === state.sourceHeight && state.sourceCanvas) {
      return state.sourceCanvas;
    }
    return state.originalCanvas;
  }

  let blinkTimer = null;

  /* «Разница» показывает, что именно изменил pipeline; «Мигание» помогает
   * поймать разницу глазом там, где она не бросается. Режимы взаимоисключающие. */
  function setDiffMode(enabled) {
    const next = Boolean(enabled);
    if (next && blinkTimer) {
      window.clearInterval(blinkTimer);
      blinkTimer = null;
      state.blink = false;
      state.blinkPhase = false;
    }
    state.diffMode = next;
    if (next) {
      state.compare = false;
      const check = $('#compareChk');
      if (check) check.checked = false;
      syncViewButtons();
    }
    syncViewButtons();
    if (state.result) draw();
  }

  function setBlink(enabled) {
    const next = Boolean(enabled);
    if (blinkTimer) {
      window.clearInterval(blinkTimer);
      blinkTimer = null;
    }
    state.blink = next;
    if (next) {
      state.diffMode = false;
      state.compare = false;
      const check = $('#compareChk');
      if (check) check.checked = false;
      blinkTimer = window.setInterval(() => {
        state.blinkPhase = !state.blinkPhase;
        if (state.result) draw();
      }, 600);
    } else {
      state.blinkPhase = false;
    }
    syncViewButtons();
    if (state.result) draw();
  }

  function syncViewButtons() {
    const diff = $('#diffModeBtn');
    if (diff) diff.setAttribute('aria-pressed', String(Boolean(state.diffMode)));
    const blink = $('#blinkBtn');
    if (blink) blink.setAttribute('aria-pressed', String(Boolean(state.blink)));
    const range = $('#compareRange');
    if (range) range.disabled = !state.compare || !state.result;
  }

  /* ------------------------------------------------------------- инспектор */
  /* На широком экране страница «Параметры» переезжает в правую колонку: шаг
   * выбран — его параметры уже видны, переключать вкладки не нужно. Узел
   * страницы один и тот же, поэтому слушатели и состояние не дублируются. */
  function paramsSection() {
    return document.querySelector('.page[data-page="params"]');
  }

  /* Правая колонка (файл, тон, пресеты, оформление) на широком экране
   * сворачивается: холст получает место. Всё её содержимое доступно из шапки. */
  /* Содержимое правой колонки (проект, пресеты, оформление, сброс) уехало
   * в диалог «Ещё»: на широком экране панель всегда в диалоге, на узком
   * остаётся нижним листом, как раньше. */
  function syncPanel() {
    // Нижний лист существует только до 900px: на 901–1023px панель живёт в
    // диалоге «Ещё», и вытаскивать её в оболочку там нельзя — она накрыла бы
    // холст колонкой без всякого листа.
    const sheet = window.matchMedia('(max-width: 900px)').matches;
    const sidebar = $('#sidebar');
    const slot = $('#sidebarSlot');
    const shell = $('#shell');
    const body = $('#moreBody');
    if (!sidebar) return;
    sidebar.hidden = false;
    if (!sheet) {
      if (body && sidebar.parentElement !== body) body.appendChild(sidebar);
      // Состояние нижнего листа не переносится через брейкпоинт: открытый лист
      // на десктопе стал бы «залипшим» атрибутом.
      if (sidebar.dataset.open) delete sidebar.dataset.open;
    } else if (sidebar.parentElement !== shell && sidebar.parentElement !== slot) {
      // Узкий экран: панель обязана вернуться в оболочку. Раньше она оставалась
      // в #moreBody (закрытый <dialog> «Ещё»), и таб «Проект» включал data-open
      // у невидимого узла: экран затемнялся подложкой, а лист не появлялся.
      const anchor = slot && slot.parentNode === shell ? slot : null;
      if (anchor) shell.insertBefore(sidebar, anchor.nextSibling);
      else shell.appendChild(sidebar);
    }
  }

  function openMore() {
    const dialog = $('#moreDialog');
    const body = $('#moreBody');
    const sidebar = $('#sidebar');
    if (!dialog || !body || !sidebar) return;
    if (sidebar.parentElement !== body) body.appendChild(sidebar);
    fillMoreExtras(body);
    if (!dialog.open) dialog.showModal();
  }

  /* На телефоне рейл скрыт целиком, поэтому «Справка» и «Видео» оставались
   * недоступными: единственные входы — кнопки рейла. Дублируем их в «Ещё»,
   * но только на узком экране, чтобы не плодить дубли на десктопе. */
  function fillMoreExtras(body) {
    if (!body) return;
    const narrow = window.matchMedia('(max-width: 900px)').matches;
    let host = body.querySelector('.more-extras');
    if (!narrow) {
      if (host) host.hidden = true;
      return;
    }
    if (!host) {
      host = document.createElement('div');
      host.className = 'sb-block more-extras';
      const help = document.createElement('button');
      help.type = 'button';
      help.className = 'btn wide ghost';
      help.textContent = 'Справка и горячие клавиши';
      help.addEventListener('click', () => {
        closeMore();
        const helpDialog = $('#helpDialog');
        if (!helpDialog) return;
        if (typeof helpDialog.showModal === 'function') helpDialog.showModal();
        else helpDialog.setAttribute('open', '');
      });
      // Кадр доступен и с телефона: кнопка в верхней панели на узком экране
      // скрыта, и без этой строки инструменты трансформации были недостижимы.
      const frame = document.createElement('button');
      frame.type = 'button';
      frame.className = 'btn wide ghost';
      frame.id = 'moreTransformBtn';
      frame.textContent = 'Кадр: обрезка, поворот, размер';
      frame.addEventListener('click', () => {
        closeMore();
        openTransform();
      });
      const colorBtn = document.createElement('button');
      colorBtn.type = 'button';
      colorBtn.className = 'btn wide ghost';
      colorBtn.id = 'moreColorBtn';
      colorBtn.textContent = 'Цвет и профили';
      colorBtn.addEventListener('click', () => {
        closeMore();
        if (window.DSPRO && window.DSPRO.openSheet) window.DSPRO.openSheet('inspector');
        setPage('color');
      });
      const timeline = document.createElement('button');
      timeline.type = 'button';
      timeline.className = 'btn wide ghost';
      timeline.textContent = 'Timeline и видео';
      timeline.addEventListener('click', () => {
        closeMore();
        if (window.DSA_TIMELINE) window.DSA_TIMELINE.open();
      });
      host.append(colorBtn, frame, help, timeline);
      body.appendChild(host);
    }
    host.hidden = false;
  }

  function closeMore() {
    const dialog = $('#moreDialog');
    if (dialog && dialog.open) dialog.close();
  }

  function openGallery() {
    setPage('library');
    setLibraryMode('presets');
    const search = $('#searchInput');
    if (search) search.value = '';
    state.presetQuery = '';
    state.presetCategory = 'all';
    state.presetFavoritesOnly = false;
    renderLibrary('');
    renderPresetGallery();
  }

  function wireInspector() {
    const hide = $('#inspectorHideBtn');
    if (hide && !hide.dataset.wired) {
      hide.dataset.wired = '1';
      hide.addEventListener('click', () => {
        state.inspectorHidden = true;
        state.inspectorUserClosed = true;
        persistInspectorHidden();
        syncInspector();
      });
    }
    const pin = $('#inspectorPinBtn');
    if (pin && !pin.dataset.wired) {
      pin.dataset.wired = '1';
      pin.addEventListener('click', () => {
        state.inspectorPinned = !state.inspectorPinned;
        persistInspectorPinned();
        if (state.inspectorPinned) {
          state.inspectorHidden = false;
          state.inspectorUserClosed = false;
        }
        syncInspector();
      });
    }
  }

  function syncInspector() {
    const shell = $('#shell');
    const aside = $('#cinspector');
    const host = $('#cinspectorBody');
    const section = paramsSection();
    const toneFold = $('#toneFold');
    if (!shell || !aside || !host || !section) return;
    const isDesktop = window.innerWidth >= 901;
    const wide = isDesktop && !state.inspectorHidden;
    state.inspectorMode = wide;
    shell.classList.toggle('cinspector-on', wide);
    const panelBtn = $('#panelBtn');
    if (panelBtn) {
      panelBtn.hidden = !isDesktop;
      panelBtn.setAttribute('aria-pressed', String(wide));
    }
    const pinBtn = $('#inspectorPinBtn');
    if (pinBtn) {
      pinBtn.hidden = !isMediumDesktop();
      pinBtn.setAttribute('aria-pressed', String(Boolean(state.inspectorPinned)));
      pinBtn.title = state.inspectorPinned ? 'Открепить инспектор' : 'Закрепить инспектор';
    }
    const paramsRailBtn = $('.rail-btn[data-page="params"]');
    if (paramsRailBtn) paramsRailBtn.hidden = wide;
    if (wide) {
      if (section.parentElement !== host) host.appendChild(section);
      if (toneFold && toneFold.parentElement !== aside) aside.appendChild(toneFold);
      aside.hidden = false;
      if (state.page === 'params') state.page = 'library';
    } else {
      const placeholder = $('#paramsSlot');
      if (placeholder && section.parentElement !== placeholder) placeholder.appendChild(section);
      if (toneFold && toneFold.parentElement !== section) section.appendChild(toneFold);
      aside.hidden = true;
    }
    applyDeckPage(state.page);
    if (state.sourceCanvas) applyZoom();
  }

  /* ------------------------------------------------------------ гистограмма */
  /* Гистограмма считается по превью результата: она нужна как индикатор тонов,
   * а не как точное измерение полного кадра. Пересчёт — не чаще 150 мс и только
   * когда панель развёрнута. */
  const HIST_MIN_INTERVAL = 150;
  let histTimer = null;
  let histLastAt = 0;
  let histLastImage = null;
  let histLastSource = null;

  function histogramImage() {
    if (!window.DSA_HIST) return null;
    if (state.histSource === 'original') {
      const original = compareSource(state.result);
      if (!original) return null;
      const canvas = document.createElement('canvas');
      canvas.width = original.width;
      canvas.height = original.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(original, 0, 0);
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      return { width: image.width, height: image.height, data: image.data };
    }
    return state.result || null;
  }

  function drawHistogramBars(context, bins, color, width, height, scale) {
    const columns = window.DSA_HIST.columns(bins, width);
    context.fillStyle = color;
    for (let x = 0; x < columns.length; x += 1) {
      const value = Math.min(1, columns[x] / scale);
      const barHeight = value * (height - 2);
      if (barHeight <= 0) continue;
      context.fillRect(x, height - barHeight, 1, barHeight);
    }
  }

  function updateHistogram() {
    const panel = $('#histPanel');
    const canvas = $('#histCanvas');
    if (!panel || !canvas || !window.DSA_HIST) return;
    // Свёрнутая панель не видна: считать гистограмму на каждый кадр незачем
    // (на превью 1600 px это ~40 мс главного потока).
    if (panel.getAttribute('data-collapsed') === '1') return;
    const image = histogramImage();
    if (!image) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    if (image === histLastImage && state.histSource === histLastSource) return;
    // Во время перетаскивания ползунка кадры идут чаще, чем нужна гистограмма.
    const now = performance.now();
    const wait = HIST_MIN_INTERVAL - (now - histLastAt);
    if (wait > 0) {
      if (!histTimer) {
        histTimer = setTimeout(() => {
          histTimer = null;
          updateHistogram();
        }, wait);
      }
      return;
    }
    let histogram;
    try {
      histogram = window.DSA_HIST.compute(image);
    } catch (error) {
      panel.hidden = true;
      return;
    }
    histLastImage = image;
    histLastSource = state.histSource;
    histLastAt = performance.now();
    const context = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    context.clearRect(0, 0, width, height);
    // Общая шкала по яркости: иначе каналы визуально «перевешивают» друг друга.
    const peak = Math.max(1, ...window.DSA_HIST.columns(histogram.luma, width));
    drawHistogramBars(context, histogram.red, 'rgba(214, 74, 124, .38)', width, height, peak);
    drawHistogramBars(context, histogram.green, 'rgba(74, 160, 124, .38)', width, height, peak);
    drawHistogramBars(context, histogram.blue, 'rgba(90, 110, 210, .38)', width, height, peak);
    drawHistogramBars(context, histogram.luma, 'rgba(60, 40, 50, .55)', width, height, peak);
    const label = $('#histStats');
    if (label) label.textContent = window.DSA_HIST.describe(histogram.stats);
    const sourceButton = $('#histSourceBtn');
    if (sourceButton) sourceButton.setAttribute('aria-pressed', state.histSource === 'original' ? 'true' : 'false');
    state.lastHistogram = histogram;
  }

  /* Автоуровни: если выбран шаг «Уровни» — подставляем точки в него,
   * иначе добавляем новый шаг с найденными значениями. */
  function applyAutoLevels() {
    if (!window.DSA_HIST) return;
    const image = histogramImage();
    if (!image) return;
    let histogram;
    try {
      histogram = window.DSA_HIST.compute(image);
    } catch (error) {
      announce('Не удалось посчитать гистограмму', true);
      return;
    }
    const { black, white } = window.DSA_HIST.suggestLevels(histogram, 0.005);
    if (white - black < 0.02) {
      announce('Диапазон тонов уже полный — уровни не нужны', false);
      return;
    }
    const current = state.pipeline.find((step) => step.uid === state.selected);
    if (current && current.effect === 'color.levels') {
      pushHistory();
      current.params.black = black;
      current.params.white = white;
      commitParam();
      renderParams();
      announce(`Уровни: ${Math.round(black * 255)}…${Math.round(white * 255)}`, false);
      return;
    }
    addEffect('color.levels');
    const step = state.pipeline[state.pipeline.length - 1];
    if (step && step.effect === 'color.levels') {
      step.params.black = black;
      step.params.white = white;
      commitParam();
      renderParams();
      announce(`Добавлены уровни ${Math.round(black * 255)}…${Math.round(white * 255)}`, false, {
        label: 'Отменить',
        run: undo
      });
    }
  }

  /* Свёрнутость гистограммы — пользовательская настройка, а не состояние
   * сессии: раньше панель разворачивалась заново после каждой перезагрузки. */
  const HIST_COLLAPSE_KEY = 'ds.histCollapsed';

  function applyHistCollapsed(collapsed) {
    const panel = $('#histPanel');
    const button = $('#histCollapseBtn');
    if (!panel) return;
    if (collapsed) {
      panel.setAttribute('data-collapsed', '1');
      // Тело скрыто, но шапка с кнопкой должна быть доступна — иначе из
      // свёрнутого состояния нет выхода.
      panel.hidden = false;
      if (button) button.setAttribute('aria-expanded', 'false');
    } else {
      panel.removeAttribute('data-collapsed');
      if (button) button.setAttribute('aria-expanded', 'true');
      histLastImage = null;
      updateHistogram();
    }
  }

  function restoreHistCollapsed() {
    let stored = null;
    try {
      stored = window.localStorage.getItem(HIST_COLLAPSE_KEY);
    } catch (error) { /* приватный режим */ }
    if (stored !== '0') applyHistCollapsed(true);
  }

  function wireHistogram() {
    const collapseButton = $('#histCollapseBtn');
    if (collapseButton && !collapseButton.dataset.wired) {
      collapseButton.dataset.wired = '1';
      collapseButton.addEventListener('click', () => {
        const panel = $('#histPanel');
        if (!panel) return;
        const collapsed = panel.getAttribute('data-collapsed') === '1';
        if (collapsed) {
          applyHistCollapsed(false);
        } else {
          applyHistCollapsed(true);
        }
        try {
          window.localStorage.setItem(HIST_COLLAPSE_KEY, collapsed ? '0' : '1');
        } catch (error) { /* приватный режим */ }
      });
    }
    const sourceButton = $('#histSourceBtn');
    if (sourceButton && !sourceButton.dataset.wired) {
      sourceButton.dataset.wired = '1';
      sourceButton.addEventListener('click', () => {
        state.histSource = state.histSource === 'original' ? 'result' : 'original';
        updateHistogram();
      });
    }
    const autoButton = $('#histAutoBtn');
    if (autoButton && !autoButton.dataset.wired) {
      autoButton.dataset.wired = '1';
      autoButton.addEventListener('click', applyAutoLevels);
    }
  }

  let _cachedP3Support = null;
  function supportsDisplayP3Canvas() {
    if (_cachedP3Support !== null) return _cachedP3Support;
    try {
      const probe = document.createElement('canvas');
      probe.width = 1; probe.height = 1;
      const ctx = probe.getContext('2d', { colorSpace: 'display-p3' });
      const attrs = ctx && ctx.getContextAttributes ? ctx.getContextAttributes() : null;
      _cachedP3Support = Boolean(attrs && attrs.colorSpace === 'display-p3');
    } catch (_e) {
      _cachedP3Support = false;
    }
    return _cachedP3Support;
  }

  function syncColorUi() {
    const c = state.color || {};
    const ws = $('#colorWorkingSpace');
    const os = $('#colorOutputSpace');
    const pol = $('#colorPolicySelect');
    const srcEl = $('#colorSourceStatus');
    const warnEl = $('#colorWarning');
    const p3Ok = supportsDisplayP3Canvas();

    if (ws) {
      const p3Opt = ws.querySelector('option[value="display-p3"]');
      if (p3Opt) p3Opt.textContent = p3Ok ? 'Display P3' : 'Display P3 (fallback в sRGB)';
      ws.value = c.workingSpace === 'display-p3' ? 'display-p3' : 'srgb';
    }
    if (os) os.value = c.outputSpace === 'display-p3' ? 'display-p3' : 'srgb';
    if (pol) pol.value = c.policy || 'legacy-srgb';

    if (srcEl) {
      const srcLabel = c.sourceSpace === 'display-p3' ? 'Display P3' : 'sRGB';
      let iccText = 'без ICC';
      if (c.iccStatus === 'srgb') iccText = c.iccDescription ? `ICC: ${c.iccDescription}` : 'ICC: sRGB';
      else if (c.iccStatus === 'display-p3') iccText = c.iccDescription ? `ICC: ${c.iccDescription}` : 'ICC: Display P3';
      else if (c.iccStatus === 'unsupported') iccText = `неподдерживаемый ICC (${c.iccDescription || 'unknown'})`;
      else if (c.iccStatus === 'missing') iccText = `ICC недоступен (${c.iccDescription || 'потерян'})`;
      srcEl.textContent = `Источник: ${srcLabel} · ${iccText}`;
    }

    if (warnEl) {
      const warnings = [];
      if (c.iccStatus === 'unsupported') {
        warnings.push('Профиль источника не является sRGB/Display P3: исходный ICC сохранён в метаданных без подмены.');
      }
      if (c.iccStatus === 'missing') {
        warnings.push('Исходный ICC-профиль недоступен (по SHA-256 хешу профиль не восстанавливается). Перепривяжите исходный файл.');
      }
      if (c.workingSpace === 'display-p3' && !p3Ok) {
        warnings.push('Браузер не поддерживает P3 Canvas 2D: предпросмотр выполняется с преобразованием в sRGB.');
      }
      if (warnings.length) {
        warnEl.hidden = false;
        warnEl.textContent = warnings.join(' ');
      } else {
        warnEl.hidden = true;
        warnEl.textContent = '';
      }
    }
  }

  function setColorSettings(next, options) {
    const opts = options || {};
    const prev = state.color || {};
    const merged = Object.assign({}, prev, next || {});
    if (window.DSA_COLOR && typeof window.DSA_COLOR.createColorState === 'function') {
      state.color = window.DSA_COLOR.createColorState(merged);
    } else {
      state.color = merged;
    }
    state.color.displaySpace = (state.color.workingSpace === 'display-p3' && supportsDisplayP3Canvas())
      ? 'display-p3'
      : 'srgb';
    syncColorUi();
    if (!opts.silent) {
      stopWorker();
      scheduleRender();
    }
  }

  function draw() {
    const canvas = $('#canvas');
    const result = state.result;
    if (!result) return;
    canvas.width = result.width;
    canvas.height = result.height;
    const cState = state.color || {};
    const wantP3 = cState.workingSpace === 'display-p3' && supportsDisplayP3Canvas() && cState.policy !== 'legacy-srgb';
    const context = wantP3
      ? canvas.getContext('2d', { colorSpace: 'display-p3' })
      : canvas.getContext('2d');
    const actualCtxSpace = (context.getContextAttributes && context.getContextAttributes().colorSpace) || 'srgb';
    const drawAsP3 = wantP3 && actualCtxSpace === 'display-p3';
    const makeDisplayImageData = (rgba, w, h) => {
      let pixels = rgba;
      if (cState.workingSpace === 'display-p3' && !drawAsP3 && window.DSA_COLOR && typeof window.DSA_COLOR.convertRgbaBuffer === 'function') {
        pixels = window.DSA_COLOR.convertRgbaBuffer(rgba, 'display-p3', 'srgb', { gamutMap: 'luma-preserve' });
      }
      return drawAsP3
        ? new ImageData(new Uint8ClampedArray(pixels), w, h, { colorSpace: 'display-p3' })
        : new ImageData(new Uint8ClampedArray(pixels), w, h);
    };
    const original = compareSource(result);
    // Результат обычно в размере превью, оригинал — в полном: для попиксельных
    // сравнений приводим оригинал к размеру результата, для «Сравнить» хватало
    // drawImage с масштабированием.
    let sameSizedCanvas = null;
    let sameSizedImage = null;
    if (original) {
      sameSizedCanvas = document.createElement('canvas');
      sameSizedCanvas.width = result.width;
      sameSizedCanvas.height = result.height;
      const scaledContext = sameSizedCanvas.getContext('2d', { willReadFrequently: true });
      scaledContext.drawImage(original, 0, 0, result.width, result.height);
      const image = scaledContext.getImageData(0, 0, result.width, result.height);
      sameSizedImage = { width: image.width, height: image.height, data: image.data };
    }
    const showDiff = state.diffMode && sameSizedImage && window.DSA_COMPARE;
    const showBlinkOriginal = state.blink && state.blinkPhase && sameSizedCanvas && !showDiff;
    const showOriginalHold = state.showOriginal && sameSizedCanvas && !showDiff;
    if (showOriginalHold) {
      context.drawImage(sameSizedCanvas, 0, 0, result.width, result.height);
    } else if (showBlinkOriginal) {
      context.drawImage(sameSizedCanvas, 0, 0, result.width, result.height);
    } else if (showDiff) {
      let diffImage = null;
      try {
        diffImage = window.DSA_COMPARE.difference(result, sameSizedImage);
        const stats = window.DSA_COMPARE.stats(result, sameSizedImage);
        const label = $('#diffStats');
        if (label) {
          label.hidden = false;
          label.textContent = window.DSA_COMPARE.describeStats(stats);
        }
      } catch (error) {
        diffImage = null;
      }
      if (diffImage) {
        context.putImageData(makeDisplayImageData(diffImage.data, diffImage.width, diffImage.height), 0, 0);
      } else {
        context.putImageData(makeDisplayImageData(result.data, result.width, result.height), 0, 0);
      }
    } else {
      context.putImageData(makeDisplayImageData(result.data, result.width, result.height), 0, 0);
    }
    if (state.compare && !showDiff && !showBlinkOriginal && !showOriginalHold) {
      const original = compareSource(result);
      if (original) {
        const split = Math.max(1, Math.min(result.width - 1, Math.round((result.width * state.split) / 100)));
        context.drawImage(original, 0, 0, original.width, original.height, 0, 0, split, result.height);
        // Разделитель — фирменный розовый, чтобы «до/после» читалось как часть
        // интерфейса, а не как случайная жёлтая линия на изображении.
        context.fillStyle = 'rgba(166, 43, 88, .95)';
        context.fillRect(split - 1, 0, 2, result.height);
        context.fillStyle = 'rgba(255, 255, 255, .75)';
        context.fillRect(split + 1, 0, 1, result.height);
        const grip = Math.max(5, Math.round(Math.min(result.width, result.height) * 0.018));
        const gy = Math.round(result.height / 2);
        context.beginPath();
        context.arc(split + 0.5, gy, grip, 0, Math.PI * 2);
        context.fillStyle = 'rgba(255, 255, 255, .92)';
        context.fill();
        context.lineWidth = Math.max(1, Math.round(grip / 5));
        context.strokeStyle = 'rgba(166, 43, 88, .95)';
        context.stroke();
        context.strokeStyle = 'rgba(166, 43, 88, .95)';
        context.lineWidth = Math.max(1, Math.round(grip / 5));
        context.beginPath();
        context.moveTo(split - grip * 0.4, gy - grip * 0.32);
        context.lineTo(split - grip * 0.4, gy + grip * 0.32);
        context.moveTo(split + grip * 0.4, gy - grip * 0.32);
        context.lineTo(split + grip * 0.4, gy + grip * 0.32);
        context.stroke();
      }
    }
    canvas.dataset.ready = '1';
    $('#canvasLabels').hidden = !state.compare || showDiff || showBlinkOriginal || showOriginalHold;
    const statsLabel = $('#diffStats');
    if (statsLabel && !showDiff) statsLabel.hidden = true;
    $('#emptyState').hidden = true;
    applyZoom();
    if (window.DSMASK && window.DSMASK.drawOverlay) window.DSMASK.drawOverlay();
    if (state.zoom == null && window.requestAnimationFrame) {
      window.requestAnimationFrame(() => {
        if (state.zoom == null) applyZoom();
      });
    }
    updateActions();
    updateHistogram();
  }

  /* -------------------------------------------------------------- источник */
  function canvasFromImage(image, colorSpace) {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const useP3 = colorSpace === 'display-p3' && supportsDisplayP3Canvas();
    const context = useP3
      ? canvas.getContext('2d', { colorSpace: 'display-p3', willReadFrequently: true })
      : canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    // ImageBitmap держит декодированные пиксели (до 200 МБ на 50 Мп) до close().
    if (image && typeof image.close === 'function') image.close();
    return canvas;
  }

  function setSource(canvas, name, bytes, options) {
    if (!canvas || !canvas.width || !canvas.height) return;
    const opts = options || {};
    let resetEffects = false;
    // Смена источника: новый файл не должен открываться с чужими эффектами и
    // с историей прошлого кадра (Ctrl+Z возвращал шаги чужого изображения).
    // Загрузка проекта проходит через keepProject и этот сброс не спрашивает.
    if (state.sourceCanvas && !opts.keepProject) {
      const steps = state.pipeline.length;
      const masks = (state.masks || []).length;
      if (steps || masks) {
        const lost = [];
        if (steps) lost.push(stepsLabel(steps));
        if (masks) lost.push(masks === 1 ? '1 маска' : `маски (${masks})`);
        const question = `Открыть «${name || 'изображение'}» заново и сбросить ${lost.join(' и ')}?`;
        if (typeof window.confirm === 'function' && !window.confirm(T(question))) return false;
      }
      resetEffects = true;
      state.pipeline = [];
      state.selected = null;
      state.expandedStep = null;
      state.masks = [];
      state.selectedMasks = [];
      state.activeMaskId = null;
      state.maskSession = false;
      state.maskSessionOwnsGlobal = false;
      state.global.enabled = false;
      state.global.mask = null;
      state.history = [];
      state.historyIndex = -1;
    }
    resetLibraryPreviewSource();
    // Новый источник (файл или проект) всегда приходит без кадра: настройки
    // трансформации прошлого документа к нему не относятся.
    if (!opts.fromTransform) resetTransformState();
    // Смена изображения отменяет всё, что считается в фоне, иначе старый кадр
    // доедет до нового холста, а воркеры продолжат держать чужую память.
    stopWorker();
    if (state.sourceCanvas && state.sourceCanvas !== canvas) {
      state.sourceCanvas.width = 0;
      state.sourceCanvas.height = 0;
    }
    if (state.originalCanvas) {
      state.originalCanvas.width = 0;
      state.originalCanvas.height = 0;
      state.originalCanvas = null;
    }
    state.sourceCanvas = canvas;
    state.sourceName = name || 'image';
    state.sourceWidth = canvas.width;
    state.sourceHeight = canvas.height;
    state.sourceBytes = bytes || null;
    state.sourceMime = opts.mime || '';
    state.sourceType = opts.type || '';
    state.sourceDpi = opts.dpi || null;
    // Меняется при каждой новой картинке — по нему worker сбрасывает кэш префиксов.
    state.sourceSeq = (state.sourceSeq || 0) + 1;
    if (!opts.keepProject) {
      state.projectId = null;
      state.projectName = String(name || 'image').replace(/\.[^.]+$/, '');
      state.projectCreated = new Date().toISOString().slice(0, 19);
      state.savedAt = 0;
    }
    const factor = Math.min(1, MAX_PREVIEW / Math.max(canvas.width, canvas.height));
    const pw = Math.max(1, Math.round(canvas.width * factor));
    const ph = Math.max(1, Math.round(canvas.height * factor));
    const preview = document.createElement('canvas');
    preview.width = pw;
    preview.height = ph;
    const previewContext = preview.getContext('2d', { willReadFrequently: true });
    previewContext.imageSmoothingEnabled = true;
    previewContext.drawImage(canvas, 0, 0, pw, ph);
    state.preview = previewContext.getImageData(0, 0, pw, ph);
    state.previewScale = canvas.width / pw;
    // Уменьшенная копия для быстрых кадров во время перетаскивания.
    const fastFactor = Math.min(1, MAX_PREVIEW_FAST / Math.max(canvas.width, canvas.height));
    const fw = Math.max(1, Math.round(canvas.width * fastFactor));
    const fh = Math.max(1, Math.round(canvas.height * fastFactor));
    const fastCanvas = document.createElement('canvas');
    fastCanvas.width = fw;
    fastCanvas.height = fh;
    const fastContext = fastCanvas.getContext('2d', { willReadFrequently: true });
    fastContext.imageSmoothingEnabled = true;
    fastContext.drawImage(canvas, 0, 0, fw, fh);
    state.previewFast = fastContext.getImageData(0, 0, fw, fh);
    state.previewFastScale = canvas.width / fw;
    state.previewIsFast = false;
    state.originalCanvas = document.createElement('canvas');
    state.originalCanvas.width = pw;
    state.originalCanvas.height = ph;
    state.originalCanvas.getContext('2d').putImageData(state.preview, 0, 0);
    state.result = {
      width: pw,
      height: ph,
      data: new Uint8ClampedArray(state.preview.data),
      elapsed: 0
    };
    state.zoom = null;
    $('#emptyState').hidden = true;
    document.body.classList.remove('no-image');
    // Список шагов и карточка параметров обязаны исчезнуть сразу: иначе они
    // показывают стек прошлого изображения.
    if (resetEffects) refreshAfterPipeline();
    draw();
    updateActions();
    updateStatusDims();
    scheduleRender('commit');
    if (window.DSPRO && window.DSPRO.sourceChanged) window.DSPRO.sourceChanged();
  }

  function sampleCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 800;
    const ctx = canvas.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, 800);
    sky.addColorStop(0, '#081827');
    sky.addColorStop(0.34, '#2f536b');
    sky.addColorStop(0.62, '#b56f4c');
    sky.addColorStop(1, '#f0a63c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1200, 800);

    const glow = ctx.createRadialGradient(860, 290, 5, 860, 290, 240);
    glow.addColorStop(0, 'rgba(255, 233, 177, 0.95)');
    glow.addColorStop(0.32, 'rgba(255, 190, 99, 0.45)');
    glow.addColorStop(1, 'rgba(255, 190, 99, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(560, 20, 600, 560);

    ctx.beginPath();
    ctx.arc(860, 290, 92, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe4a5';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 570);
    ctx.lineTo(190, 380);
    ctx.lineTo(370, 545);
    ctx.lineTo(540, 350);
    ctx.lineTo(760, 570);
    ctx.lineTo(940, 425);
    ctx.lineTo(1200, 590);
    ctx.lineTo(1200, 800);
    ctx.lineTo(0, 800);
    ctx.closePath();
    ctx.fillStyle = '#1b2631';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 680);
    ctx.lineTo(220, 560);
    ctx.lineTo(420, 660);
    ctx.lineTo(650, 530);
    ctx.lineTo(880, 670);
    ctx.lineTo(1200, 590);
    ctx.lineTo(1200, 800);
    ctx.lineTo(0, 800);
    ctx.closePath();
    ctx.fillStyle = '#0c131b';
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    for (let i = 0; i < 110; i += 1) {
      const x = 40 + ((i * 97) % 1120);
      const y = 40 + ((i * 53) % 330);
      const r = 0.6 + ((i * 13) % 7) / 8;
      ctx.fillRect(x, y, r, r);
    }

    ctx.fillStyle = 'rgba(240, 166, 60, 0.8)';
    ctx.font = '700 12px Consolas, monospace';
    ctx.fillText('DITHER STUDIO / WEB SAMPLE', 36, 44);
    return canvas;
  }

  async function loadFile(file) {
    if (!file) return;
    const name = file.name || 'image';
    const extension = (name.split('.').pop() || '').toLowerCase();
    const isTiff = extension === 'tif' || extension === 'tiff' || file.type === 'image/tiff';
    const isBmp = extension === 'bmp' || file.type === 'image/bmp' || file.type === 'image/x-ms-bmp';
    if (!file.type.startsWith('image/') && !isTiff && !isBmp) {
      announce('Это не изображение. Выберите PNG, JPEG, WebP, TIFF или BMP.', true);
      return;
    }
    if (!confirmDiscard('Открыть другое изображение? Несохранённые правки будут потеряны.')) return;
    // «Чтение файла…» принадлежит операции, а не времени: если загрузка
    // прервана (отказ в подтверждении сброса, лимит пикселей), строка состояния
    // возвращается к тому, что было до неё. Успех и ошибка выставляют свой статус.
    const statusNode = $('#statusText');
    const statusBefore = statusNode.textContent;
    const readingText = T('Чтение файла…');
    let statusSettled = false;
    setStatus('Чтение файла…');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const colorCore = window.DSA_COLOR;
      const p3Supported = supportsDisplayP3Canvas();
      let iccBytes = null;
      let iccInfo = null;
      let source;
      let decoded = null;
      const isPng = extension === 'png' || file.type === 'image/png';
      const isJpeg = extension === 'jpg' || extension === 'jpeg' || file.type === 'image/jpeg';

      if (isTiff && window.DSCODEC) {
        decoded = await DSCODEC.decodeTIFF(bytes);
        iccBytes = decoded.icc || null;
      } else if (isBmp && window.DSCODEC) {
        decoded = DSCODEC.decodeBMP(bytes);
      } else if (isPng && window.DSCODEC) {
        try {
          const pngDec = await DSCODEC.decodePNG(bytes);
          iccBytes = pngDec.icc || null;
          if (iccBytes && colorCore) {
            iccInfo = colorCore.inspectICC(iccBytes);
            // Для Display P3 PNG берём сырые закодированные пиксели без браузерного sRGB клиппинга
            if (iccInfo.recognizedSpace === 'display-p3') {
              decoded = pngDec;
            }
          }
        } catch (_pngErr) { /* fallback to browser decoder */ }
      } else if (isJpeg && colorCore) {
        iccBytes = colorCore.extractJpegICC(bytes);
      }

      if (iccBytes && !iccInfo && colorCore) {
        iccInfo = colorCore.inspectICC(iccBytes);
      }

      let detectedSourceSpace = 'srgb';
      let iccStatus = 'none';
      let iccDescription = '';
      if (iccInfo && iccInfo.valid) {
        iccDescription = iccInfo.description || '';
        if (iccInfo.recognizedSpace === 'display-p3') {
          detectedSourceSpace = 'display-p3';
          iccStatus = 'display-p3';
        } else if (iccInfo.recognizedSpace === 'srgb') {
          detectedSourceSpace = 'srgb';
          iccStatus = 'srgb';
        } else {
          iccStatus = 'unsupported';
        }
      }

      if (decoded) {
        const canvas = document.createElement('canvas');
        canvas.width = decoded.width;
        canvas.height = decoded.height;
        const useP3Ctx = detectedSourceSpace === 'display-p3' && p3Supported;
        const context = useP3Ctx
          ? canvas.getContext('2d', { colorSpace: 'display-p3', willReadFrequently: true })
          : canvas.getContext('2d', { willReadFrequently: true });
        let putPixels = decoded.data;
        if (detectedSourceSpace === 'display-p3' && !useP3Ctx && colorCore) {
          putPixels = colorCore.convertRgbaBuffer(decoded.data, 'display-p3', 'srgb', { gamutMap: 'luma-preserve' });
          detectedSourceSpace = 'srgb';
        }
        const imgData = useP3Ctx
          ? new ImageData(new Uint8ClampedArray(putPixels), decoded.width, decoded.height, { colorSpace: 'display-p3' })
          : new ImageData(new Uint8ClampedArray(putPixels), decoded.width, decoded.height);
        context.putImageData(imgData, 0, 0);
        canvas.dpi = decoded.dpi || null;
        source = canvas;
      } else if ('createImageBitmap' in window) {
        source = await createImageBitmap(new Blob([bytes], { type: file.type || 'application/octet-stream' }));
      } else {
        source = await new Promise((resolve, reject) => {
          const image = new Image();
          const url = URL.createObjectURL(file);
          image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
          image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Не удалось открыть файл')); };
          image.src = url;
        });
      }
      if (source.width * source.height > MAX_SOURCE_PIXELS) {
        if (source && typeof source.close === 'function') source.close();
        announce(`Файл больше 50 Мп (${formatPixels(source.width * source.height)}). Уменьшите его или используйте Windows-версию.`, true);
        statusSettled = true;
        return;
      }
      const useP3Import = detectedSourceSpace === 'display-p3' && p3Supported;
      const canvas = source instanceof HTMLCanvasElement
        ? source
        : canvasFromImage(source, useP3Import ? 'display-p3' : 'srgb');
      const actualImportSpace = useP3Import ? 'display-p3' : 'srgb';
      const type = decoded ? decoded.format : (extension || 'image');
      if (setSource(canvas, name, bytes, { mime: file.type || '', type, dpi: canvas.dpi || null }) === false) return;
      statusSettled = true;
      setColorSettings({
        sourceSpace: actualImportSpace,
        iccStatus,
        iccDescription,
        iccBytes
      }, { silent: true });
      announce(`Открыто: ${name}`);
    } catch (error) {
      announce(`Не удалось открыть изображение: ${error.message}`, true);
      setStatus('Ошибка чтения файла.');
      statusSettled = true;
    } finally {
      if (!statusSettled && statusNode.textContent === readingText) statusNode.textContent = statusBefore;
    }
  }

  function openSample() {
    const canvas = sampleCanvas();
    // Отказ в подтверждении смены источника — пример не открываем: иначе пресет
    // применился бы к прошлому изображению пользователя.
    if (setSource(canvas, 'demo · test card') === false) return;
    applyPreset('vhs_1987', true);
    // Байты нужны, чтобы демо-проект тоже сохранялся со встроенным изображением.
    canvas.toBlob((blob) => {
      if (!blob || state.sourceName !== 'demo · test card') return;
      blob.arrayBuffer().then((buffer) => {
        state.sourceBytes = new Uint8Array(buffer);
        state.sourceMime = 'image/png';
        state.sourceType = 'png';
        if (window.DSPRO && window.DSPRO.sourceChanged) window.DSPRO.sourceChanged();
      });
    }, 'image/png');
  }

  /* ----------------------------------------------------------------- worker */
  const RENDER_WORKER_TIMEOUT = 180000;
  const renderWorkers = new Set();

  function stopWorker() {
    if (previewTimer) {
      clearTimeout(previewTimer);
      previewTimer = null;
    }
    if (previewQualityTimer) {
      clearTimeout(previewQualityTimer);
      previewQualityTimer = null;
    }
    previewInFlight = null;
    previewPending = null;
    appliedPreviewGeneration = state.generation;
    if (state.worker) {
      state.worker.terminate();
      state.worker = null;
    }
    stopRenderWorkers();
    // Остановленный кадр уже не ответит: если очередь пуста, снимаем «занято».
    // Вызывающие этот путь сразу ставят флаг заново, так что мигания нет.
    settlePreviewBusy();
  }

  function stopRenderWorkers() {
    for (const record of Array.from(renderWorkers)) {
      record.cancel(new Error('Рендер остановлен'));
    }
    renderWorkers.clear();
  }

  function renderDirect(image, steps, scale) {
    return A.applyPipeline(image, steps, {
      scale: scale || 1,
      globalMask: serializeGlobalMask(),
      colorPolicy: (state.color && state.color.policy) || 'legacy-srgb',
      onProgress: (done, total) => setBusy(true, `Рендер… ${done}/${total}`, done, total)
    });
  }

  function renderImageInWorker(imageData, steps, scale, options) {
    // Полные рендеры (1:1, экспорт, пачка) идут в отдельных воркерах. Держим их
    // в наборе, чтобы stopRenderWorkers() прерывал тяжёлый кадр при смене
    // изображения и закрытии вкладки, а таймаут не оставлял экспорт в вечном busy.
    const opts = options || {};
    // Свежий ImageData после getImageData можно передать в worker без копии:
    // на 50 Мп это экономит 200 МБ. Копия остаётся, когда вызывающий код
    // собирается использовать те же пиксели после рендера (пачка, фолбэк).
    const canTransfer = Boolean(opts.transferSource) && imageData.data
      && imageData.data.byteOffset === 0
      && imageData.data.byteLength === imageData.data.buffer.byteLength;
    return new Promise((resolve, reject) => {
      let worker;
      try {
        worker = new Worker('worker.js');
      } catch (error) {
        reject(error);
        return;
      }
      const id = 900000 + Math.floor(Math.random() * 100000);
      const record = {
        worker,
        settled: false,
        timer: null,
        cancel(reason) {
          settle(() => reject(reason || new Error('Рендер остановлен')));
        }
      };
      const settle = (callback) => {
        if (record.settled) return;
        record.settled = true;
        clearTimeout(record.timer);
        renderWorkers.delete(record);
        worker.terminate();
        callback();
      };
      renderWorkers.add(record);
      record.timer = setTimeout(() => {
        record.cancel(new Error('Полный рендер не завершился за 3 минуты и был остановлен'));
      }, RENDER_WORKER_TIMEOUT);
      worker.onmessage = (event) => {
        const message = event.data || {};
        if (message.id !== id) return;
        if (message.type === 'progress') {
          setBusy(true, `Рендер… ${message.done}/${message.total}`, message.done, message.total);
          return;
        }
        if (message.type === 'error') {
          settle(() => reject(new Error(message.message || 'Ошибка рендера в Web Worker')));
          return;
        }
        if (message.type === 'result') {
          settle(() => resolve({
            width: message.width,
            height: message.height,
            data: new Uint8ClampedArray(message.buffer),
            elapsed: message.elapsed
          }));
        }
      };
      worker.onerror = (event) => {
        const detail = event && event.message ? `: ${event.message}` : '';
        settle(() => reject(new Error(`Web Worker недоступен${detail}`)));
      };
      try {
        const copy = canTransfer ? null : new Uint8ClampedArray(imageData.data);
        const buffer = canTransfer ? imageData.data.buffer : copy.buffer;
        worker.postMessage({
          type: 'render', id,
          width: imageData.width,
          height: imageData.height,
          buffer,
          steps,
          globalMask: serializeGlobalMask(),
          scale,
          colorPolicy: (state.color && state.color.policy) || 'legacy-srgb',
          sourceSignature: opts.sourceSignature || ''
        }, [buffer]);
      } catch (error) {
        settle(() => reject(error));
      }
    });
  }

  /* --------------------------------------------------------------- превью */
  /* Очередь превью: в полёте не больше одного кадра, ожидает только последнее
   * состояние. Так при быстрых правках worker считает 1–2 кадра вместо N, а
   * устаревшие задания отбрасываются до отправки. */
  let previewInFlight = null;
  let previewPending = null;
  let previewTimer = null;
  // Поколение кадра, который уже нарисован. Поздний ответ воркера на более
  // старый запрос не должен перерисовывать более новый кадр (например,
  // оригинал, показанный сразу после очистки pipeline).
  let appliedPreviewGeneration = 0;
  let previewQualityTimer = null;
  const PREVIEW_TIMEOUT = 45000;

  function scheduleRender(kind) {
    if (!state.sourceCanvas) return;
    clearTimeout(state.debounce);
    if (kind === 'input' || kind === 'auto') {
      state.interactiveUntil = performance.now() + 450;
    }
    if (state.mode === 'live') {
      // Троттлинг с ведущим вызовом: первый сдвиг ползунка показывает кадр
      // сразу, следующие — не чаще MODE_DELAY. Раньше был debounce, и во время
      // непрерывного перетаскивания не выполнялось ни одного рендера.
      const now = performance.now();
      const since = now - (state.lastPreviewAt || 0);
      if (since >= MODE_DELAY) {
        state.lastPreviewAt = now;
        renderNow();
        return;
      }
      state.debounce = setTimeout(() => {
        state.debounce = null;
        state.lastPreviewAt = performance.now();
        if (state.sourceCanvas) renderNow();
      }, Math.max(16, MODE_DELAY - since));
      return;
    }
    if (kind === 'commit') {
      renderNow();
      return;
    }
    state.dirty = true;
    updateActions();
  }

  function renderNow() {
    state.dirty = false;
    updateActions();
    if (!state.sourceCanvas) return;
    if (state.mode === 'full') renderFullNow();
    else renderPreviewNow();
  }

  function fallbackPreview(generation) {
    if (generation !== state.generation) return;
    try {
      const result = renderDirect(state.preview, serializePipeline(), state.previewScale);
      appliedPreviewGeneration = generation;
      state.previewIsFast = false;
      state.result = applyTintTo(result);
      draw();
      setBusy(false);
      setSpeed(result.elapsed);
      setStatus(`${stepsLabel(state.pipeline.length)} · ${msLabel(result.elapsed)} · JS fallback`);
      setEngine('JS fallback');
    } catch (error) {
      setBusy(false);
      announce(`Ошибка рендера: ${error.message}`, true);
      setStatus('Ошибка рендера.');
    }
  }

  /* Один долгоживущий worker на превью: его кэш префиксов переживает правки
   * параметров, поэтому пересчитывается только изменившийся хвост pipeline.
   * Полный рендер по-прежнему идёт в отдельном worker'е и убивает кэш. */
  function ensurePreviewWorker() {
    if (state.worker) return state.worker;
    let worker;
    try {
      worker = new Worker('worker.js');
    } catch (error) {
      return null;
    }
    state.worker = worker;
    worker.onmessage = (event) => handlePreviewMessage(event);
    worker.onerror = () => {
      const generation = state.workerGeneration || state.generation;
      stopWorker();
      fallbackPreview(generation);
    };
    return worker;
  }

  function handlePreviewMessage(event) {
    const message = event.data || {};
    if (message.type === 'progress') {
      if (message.id === state.generation) {
        setBusy(true, `Рендер… ${message.done}/${message.total}`, message.done, message.total);
      }
      return;
    }
    if (message.type === 'dropped') {
      finishPreview(message.id);
      drainPreview();
      settlePreviewBusy();
      return;
    }
    if (message.type === 'cache') {
      state.cacheStats = message;
      return;
    }
    const current = message.id === state.generation;
    if (message.type === 'error') {
      finishPreview(message.id);
      if (current) {
        state.lastWorkerError = message.message || 'worker error';
        stopWorker();
        fallbackPreview(message.id);
        return;
      }
      drainPreview();
      return;
    }
    if (message.type !== 'result') return;
    finishPreview(message.id);
    const wasFast = Boolean(message.fast);
    state.previewIsFast = wasFast;
    if (message.id < appliedPreviewGeneration) {
      // Кадр старше уже нарисованного: выбрасываем, но очередь двигаем.
      drainPreview();
      return;
    }
    // Кадры приходят в порядке возрастания поколений (в полёте один запрос),
    // поэтому устаревший кадр можно показать: он ближе к текущему состоянию,
    // чем предыдущий на холсте, и даёт живую обратную связь во время
    // перетаскивания. Финал всё равно будет за последним запросом.
    const total = Number(message.total) || state.workerSteps || 0;
    appliedPreviewGeneration = message.id;
    state.result = applyTintTo({
      width: message.width,
      height: message.height,
      data: new Uint8ClampedArray(message.buffer),
      elapsed: message.elapsed
    });
    draw();
    setSpeed(message.elapsed);
    state.cacheStats = message.cache || null;
    // Счётчик завершённых рендеров: по нему проверки и UI понимают, что кадр новый.
    state.renderStamp = (state.renderStamp || 0) + 1;
    const skipped = Number(message.skipped) || 0;
    const saved = skipped > 0 ? ` · кэш: ${skipped} из ${total} шагов` : '';
    if (current) {
      setStatus(`${stepsLabel(total)} · ${msLabel(message.elapsed)} · Web Worker${saved}`);
      setEngine('Web Worker');
    } else {
      setStatus(`Превью · обновление… ${stepsLabel(total)}`);
    }
    if (!current) {
      drainPreview();
      settlePreviewBusy();
      return;
    }
    if (previewPending) {
      drainPreview();
      settlePreviewBusy();
    } else {
      setBusy(false);
      if (wasFast) scheduleQualityPreview();
    }
  }

  function finishPreview(id) {
    if (previewInFlight === id) previewInFlight = null;
    if (previewTimer) {
      clearTimeout(previewTimer);
      previewTimer = null;
    }
  }

  function drainPreview() {
    if (previewInFlight != null || !previewPending) return;
    const next = previewPending;
    previewPending = null;
    postPreview(next);
  }

  /* Кадр могли выбросить (worker сам отбрасывает устаревшие, воркер прерван,
   * ответ пришёл на прошлое поколение). Раньше в этих ветках флаг «занято»
   * оставался включённым навсегда: кнопка «Экспорт» больше не включалась
   * (на раннере CI это ловилось как busy=True при готовом кадре в статусе).
   * Снимаем флаг, только если очередь действительно пуста и им не владеет
   * полный рендер, экспорт или пачка. */
  function settlePreviewBusy() {
    if (previewInFlight != null || previewPending) return;
    if (renderWorkers.size || state.exporting) return;
    if (state.busy) setBusy(false);
  }

  function postPreview(request) {
    const worker = ensurePreviewWorker();
    if (!worker) {
      fallbackPreview(request.id);
      return;
    }
    previewInFlight = request.id;
    state.workerSteps = request.steps.length;
    // Пока предыдущий кадр считается, новый идёт по уменьшенному превью:
    // после паузы автоматически вернётся полноразмерное качество.
    const source = request.fast && state.previewFast ? state.previewFast : state.preview;
    const scale = request.fast && state.previewFast ? state.previewFastScale : state.previewScale;
    const copy = new Uint8ClampedArray(source.data);
    try {
      worker.postMessage({
        type: 'render',
        id: request.id,
        width: source.width,
        height: source.height,
        buffer: copy.buffer,
        steps: request.steps,
        globalMask: serializeGlobalMask(),
        scale,
        colorPolicy: (state.color && state.color.policy) || 'legacy-srgb',
        fast: Boolean(request.fast && state.previewFast),
        sourceSignature: `src${state.sourceSeq || 0}:${state.preview.width}x${state.preview.height}`
      }, [copy.buffer]);
    } catch (error) {
      finishPreview(request.id);
      previewPending = null;
      stopWorker();
      fallbackPreview(request.id);
      return;
    }
    if (previewTimer) clearTimeout(previewTimer);
    const id = request.id;
    previewTimer = setTimeout(() => {
      previewTimer = null;
      if (previewInFlight !== id) return;
      previewInFlight = null;
      previewPending = null;
      stopWorker();
      if (id === state.generation) {
        setBusy(false);
        setStatus('Рендер превью остановлен: 45 с без ответа.');
        announce('Превью не посчиталось за 45 с — рендер остановлен. Попробуйте уменьшить изображение.', true);
      }
    }, PREVIEW_TIMEOUT);
  }

  function renderPreviewNow(options) {
    if (!state.sourceCanvas || !state.preview) return;
    if (previewQualityTimer) {
      clearTimeout(previewQualityTimer);
      previewQualityTimer = null;
    }
    const quality = Boolean(options && options.quality);
    const generation = ++state.generation;
    // Поколение фиксируем сразу: иначе поздний ответ воркера на предыдущий
    // рендер проходит проверку в handlePreviewMessage и перерисовывает холст
    // кадром с уже удалённым эффектом.
    state.workerGeneration = generation;
    state.workerSteps = 0;
    const steps = serializePipeline();
    if (steps.length === 0) {
      previewPending = null;
      state.previewIsFast = false;
      appliedPreviewGeneration = generation;
      state.result = applyTintTo({
        width: state.preview.width,
        height: state.preview.height,
        data: new Uint8ClampedArray(state.preview.data),
        elapsed: 0
      });
      draw();
      setBusy(false);
      setSpeed(0);
      setStatus(`Оригинал · ${state.sourceWidth}×${state.sourceHeight}`);
      return;
    }
    setBusy(true, 'Рендер…');
    setStatus(`Превью · ${stepsLabel(steps.length)}…`);
    if (previewInFlight != null) {
      // Кадр уже считается: запоминаем только последнее состояние. Оно уйдёт
      // в worker сразу после ответа, устаревшие промежуточные — никогда.
      // Пока идёт живое перетаскивание, считаем по уменьшенному превью —
      // иначе финальный кадр ждал бы ещё один полный проход конвейера.
      previewPending = { id: generation, steps, fast: Boolean(state.previewFast && !quality && performance.now() < state.interactiveUntil) };
      return;
    }
    postPreview({
      id: generation,
      steps,
      fast: Boolean(state.previewFast && !quality && performance.now() < state.interactiveUntil)
    });
  }

  function scheduleQualityPreview() {
    if (previewQualityTimer) clearTimeout(previewQualityTimer);
    previewQualityTimer = setTimeout(() => {
      previewQualityTimer = null;
      if (!state.sourceCanvas || state.mode === 'full') return;
      if (previewInFlight != null || previewPending) return;
      renderPreviewNow({ quality: true });
    }, PREVIEW_QUALITY_DELAY);
  }
  function renderFullNow() {
    if (!state.sourceCanvas) return;
    const steps = serializePipeline();
    const pixels = state.sourceWidth * state.sourceHeight;
    if (pixels > MAX_FULL_PIXELS) {
      announce('Полный рендер 1:1 ограничен 24 Мп: для больших файлов показывается превью. Экспорт при этом идёт в полном разрешении.', true);
      state.mode = 'live';
      updateModeUi();
      renderPreviewNow();
      return;
    }
    const generation = ++state.generation;
    stopWorker();
    const sourceContext = state.sourceCanvas.getContext('2d', { willReadFrequently: true });
    const sourceData = sourceContext.getImageData(0, 0, state.sourceWidth, state.sourceHeight);
    if (steps.length === 0) {
      state.result = applyTintTo({
        width: sourceData.width,
        height: sourceData.height,
        data: new Uint8ClampedArray(sourceData.data),
        elapsed: 0
      });
      draw();
      setBusy(false);
      setStatus(`Оригинал 1:1 · ${state.sourceWidth}×${state.sourceHeight}`);
      return;
    }
    setBusy(true, 'Полный рендер…', 0, steps.length);
    setStatus(`Полный рендер 1:1 · ${stepsLabel(steps.length)}…`);
    renderImageInWorker(sourceData, steps, 1, {
      transferSource: true,
      sourceSignature: `src${state.sourceSeq || 0}:${sourceData.width}x${sourceData.height}`
    })
      .then((result) => {
        if (generation !== state.generation) {
          settlePreviewBusy();
          return;
        }
        state.result = applyTintTo(result);
        state.zoom = 1;
        draw();
        setBusy(false);
        setSpeed(result.elapsed);
        setStatus(`${stepsLabel(steps.length)} · ${msLabel(result.elapsed)} · Web Worker · 1:1`);
        setEngine('Web Worker');
      })
      .catch(() => {
        if (generation !== state.generation) {
          settlePreviewBusy();
          return;
        }
        try {
          // Буфер уже передан в worker: полный кадр для фолбэка читаем заново.
          const fresh = sourceContext.getImageData(0, 0, state.sourceWidth, state.sourceHeight);
          const result = renderDirect(fresh, steps, 1);
          state.result = applyTintTo(result);
          state.zoom = 1;
          draw();
          setBusy(false);
          setSpeed(result.elapsed);
          setStatus(`${stepsLabel(steps.length)} · ${msLabel(result.elapsed)} · JS fallback · 1:1`);
          setEngine('JS fallback');
        } catch (error) {
          setBusy(false);
          announce(`Полный рендер не удался: ${error.message}`, true);
        }
      });
  }

  function updateModeUi() {
    $$('#modeSeg .seg-btn').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.mode === state.mode));
    });
    const statMode = $('#statMode');
    if (statMode) {
      const active = document.querySelector('#modeSeg .seg-btn[aria-pressed="true"]');
      statMode.textContent = active ? active.textContent : '';
      statMode.title = active ? (active.getAttribute('title') || '') : '';
    }
    updateActions();
  }

  function setMode(mode) {
    if (!['live', 'still', 'full'].includes(mode) || state.mode === mode) return;
    state.mode = mode;
    updateModeUi();
    if (!state.sourceCanvas) return;
    renderNow();
  }

  /* --------------------------------------------------------------- экспорт */
  async function renderFullResult() {
    if (!state.sourceCanvas) throw new Error('Нет изображения');
    // Поколение превью здесь не годится: оно меняется от каждого превью-рендера.
    // Отменяем экспорт только при смене самого изображения (sourceSeq).
    const sourceSeq = state.sourceSeq;
    const context = state.sourceCanvas.getContext('2d', { willReadFrequently: true });
    const sourceData = context.getImageData(0, 0, state.sourceWidth, state.sourceHeight);
    const steps = serializePipeline();
    if (!steps.length) {
      return applyTintTo({
        width: sourceData.width,
        height: sourceData.height,
        data: new Uint8ClampedArray(sourceData.data),
        elapsed: 0
      });
    }
    // Воркер полного рендера сообщает прогресс через setBusy(true). Экспорт и
    // пачка держат свой busy и снимают его сами, а прямой вызов из API (1:1,
    // тесты, консоль) оставлял бы интерфейс «занятым» навсегда — кнопка
    // «Экспорт» оставалась disabled. Запоминаем состояние на входе и
    // восстанавливаем, если занятость поставил именно этот рендер.
    const wasBusy = state.busy;
    try {
      const result = await renderImageInWorker(sourceData, steps, 1, {
        transferSource: true,
        sourceSignature: `src${sourceSeq}:${sourceData.width}x${sourceData.height}`
      });
      // Пока шёл полный рендер, изображение могли заменить: чужой кадр не
      // должен уйти в экспорт под новым именем.
      if (sourceSeq !== state.sourceSeq) {
        throw new Error(T('Экспорт отменён: изображение сменилось'));
      }
      return applyTintTo(result);
    } catch (error) {
      if (sourceSeq !== state.sourceSeq) throw error;
      const fresh = state.sourceCanvas
        ? state.sourceCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, state.sourceWidth, state.sourceHeight)
        : sourceData;
      return applyTintTo(renderDirect(fresh, steps, 1));
    } finally {
      if (!wasBusy && state.busy) setBusy(false);
      // Полный рендер из API (1:1, экспорт, проверки) мог застать идущее превью
      // и намеренно не снимать чужой флаг. Если превью к этому моменту уже
      // выброшено (устаревшее поколение), снимать его больше некому — здесь и
      // проверяем, что работы не осталось. На CI из-за этого кнопка «Экспорт»
      // оставалась выключенной навсегда.
      settlePreviewBusy();
    }
  }

  function formatInfo() {
    const select = $('#formatSelect');
    const format = select ? select.value : 'png';
    if (format === 'jpeg') return { mime: 'image/jpeg', ext: 'jpg' };
    if (format === 'webp') return { mime: 'image/webp', ext: 'webp' };
    return { mime: 'image/png', ext: 'png' };
  }

  function downloadBlob(blob, ext) {
    const safe = (state.sourceName || 'image').replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'image';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `ditherstudio-${safe}-${stamp}.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  }

  function exportImage() {
    if (!state.sourceCanvas || state.exporting) return;
    if (window.DSEXPORT && window.DSEXPORT.open) {
      window.DSEXPORT.open();
      return;
    }
    if (state.sourceWidth * state.sourceHeight > MAX_SOURCE_PIXELS) {
      announce('Web-версия ограничена 50 Мп. Для больших файлов используйте Windows-версию.', true);
      return;
    }
    state.exporting = true;
    setBusy(true, 'Экспорт…');
    setStatus('Экспорт в полном разрешении…');
    const steps = serializePipeline();
    const context = state.sourceCanvas.getContext('2d', { willReadFrequently: true });
    const sourceData = context.getImageData(0, 0, state.sourceWidth, state.sourceHeight);
    const finish = (rawResult) => {
      const result = applyTintTo(rawResult);
      const out = document.createElement('canvas');
      out.width = result.width;
      out.height = result.height;
      const outContext = out.getContext('2d');
      const legacyFormat = $('#formatSelect');
      if (legacyFormat && legacyFormat.value === 'jpeg') {
        outContext.fillStyle = '#FFFFFF';
        outContext.fillRect(0, 0, out.width, out.height);
      }
      outContext.putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
      const info = formatInfo();
      out.toBlob((blob) => {
        state.exporting = false;
        setBusy(false);
        if (!blob) {
          announce('Браузер не смог создать файл.', true);
          return;
        }
        downloadBlob(blob, info.ext);
        announce(`Экспорт: ${out.width}×${out.height}, ${msLabel(result.elapsed)}`);
        setStatus(`Экспорт готов · ${out.width}×${out.height} · ${info.ext.toUpperCase()}`);
      }, info.mime, 0.92);
    };
    const fail = (error) => {
      state.exporting = false;
      setBusy(false);
      announce(`Экспорт не удался: ${error.message}`, true);
      setStatus('Ошибка экспорта.');
    };
    if (steps.length === 0) {
      finish({ width: sourceData.width, height: sourceData.height, data: sourceData.data, elapsed: 0 });
      return;
    }
    renderImageInWorker(sourceData, steps, 1, {transferSource: true}).then(finish).catch((error) => {
      try {
        // Буфер передан в worker и отсоединён: для фолбэка берём пиксели заново.
        const fresh = state.sourceCanvas
          ? state.sourceCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, state.sourceWidth, state.sourceHeight)
          : sourceData;
        finish(renderDirect(fresh, steps, 1));
      } catch (fallbackError) {
        fail(fallbackError || error);
      }
    });
  }

  /* --------------------------------------------------------- трансформация */
  /* Кадр (обрезка, поворот, отражение, размер, перспектива) применяется к
   * источнику документа: state.sourceCanvas пересобирается из неизменённого
   * исходника (transformBase), поэтому повторные трансформации не накапливают
   * потери, а стек эффектов продолжает работать поверх нового кадра. Настройки
   * входят в снимок истории — Ctrl+Z возвращает прежний кадр. */
  let transformState = null;
  let transformBase = null;
  let transformDraft = null;
  let transformPreviewSource = null;
  let transformTab = 'crop';

  function transformModule() {
    return window.DSTRANSFORM || null;
  }

  function emptyTransform() {
    return {
      crop: { x: 0, y: 0, w: 1, h: 1 },
      rotate: { angle: 0, fill: '#ffffff', fillAlpha: 255, expand: true },
      flip: { horizontal: false, vertical: false },
      resize: { width: 0, height: 0, method: 'bilinear', active: false },
      perspective: {
        corners: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]
      }
    };
  }

  function cloneTransform(value) {
    const base = emptyTransform();
    const source = value || {};
    const crop = source.crop || {};
    const rotate = source.rotate || {};
    const flip = source.flip || {};
    const resize = source.resize || {};
    const corners = (source.perspective && Array.isArray(source.perspective.corners))
      ? source.perspective.corners
      : base.perspective.corners;
    return {
      crop: {
        x: clamp(Number(crop.x) || 0, 0, 0.99),
        y: clamp(Number(crop.y) || 0, 0, 0.99),
        w: clamp(Number(crop.w) || 1, 0.01, 1),
        h: clamp(Number(crop.h) || 1, 0.01, 1)
      },
      rotate: {
        angle: clamp(Number(rotate.angle) || 0, -180, 180),
        fill: isHexColor(rotate.fill) ? String(rotate.fill).toLowerCase() : '#ffffff',
        fillAlpha: clamp(Number(rotate.fillAlpha == null ? 255 : rotate.fillAlpha), 0, 255),
        expand: rotate.expand !== false
      },
      flip: { horizontal: Boolean(flip.horizontal), vertical: Boolean(flip.vertical) },
      resize: {
        width: Math.max(0, Math.round(Number(resize.width) || 0)),
        height: Math.max(0, Math.round(Number(resize.height) || 0)),
        method: ['nearest', 'bilinear', 'bicubic', 'lanczos3'].includes(resize.method) ? resize.method : 'bilinear',
        active: Boolean(resize.active)
      },
      perspective: {
        corners: [0, 1, 2, 3].map((index) => {
          const point = corners[index] || base.perspective.corners[index];
          return {
            x: clamp(Number(point.x) || 0, -0.5, 1.5),
            y: clamp(Number(point.y) || 0, -0.5, 1.5)
          };
        })
      }
    };
  }

  /* Обрезка считается активной только если она реально что-то отрезает:
   * прямоугольник «весь кадр» — это отсутствие операции. */
  function cropIsIdentity(crop) {
    return crop.x <= 0.0005 && crop.y <= 0.0005 && crop.w >= 0.9995 && crop.h >= 0.9995;
  }

  function cornersAreIdentity(corners) {
    const reference = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    return corners.every((point, index) => (
      Math.abs(point.x - reference[index].x) < 0.0005 && Math.abs(point.y - reference[index].y) < 0.0005
    ));
  }

  /* Только реальные операции: apply() модуля игнорирует отсутствующие ключи,
   * поэтому «пустой» кадр не тратит ни память, ни время. */
  function transformSpec(draft) {
    const value = cloneTransform(draft);
    const spec = {};
    if (!cropIsIdentity(value.crop)) spec.crop = value.crop;
    if (Math.abs(value.rotate.angle) > 0.0001) spec.rotate = value.rotate;
    if (value.flip.horizontal || value.flip.vertical) spec.flip = value.flip;
    if (!cornersAreIdentity(value.perspective.corners)) spec.perspective = value.perspective;
    if (value.resize.active && value.resize.width > 0 && value.resize.height > 0) spec.resize = value.resize;
    return spec;
  }

  function transformIsIdentity(draft) {
    return Object.keys(transformSpec(draft)).length === 0;
  }

  function transformBaseImage(size) {
    if (!transformBase) return null;
    const limit = size || 360;
    const factor = Math.min(1, limit / Math.max(transformBase.width, transformBase.height));
    const width = Math.max(1, Math.round(transformBase.width * factor));
    const height = Math.max(1, Math.round(transformBase.height * factor));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingEnabled = true;
    context.drawImage(transformBase, 0, 0, width, height);
    const data = context.getImageData(0, 0, width, height);
    return { width: data.width, height: data.height, data: data.data };
  }

  /* Пиксели кадра пересобраны, а state.sourceBytes всё ещё содержит исходный
   * файл. Проект (.dstudio) встраивает именно sourceBytes, поэтому перед
   * сохранением bytes перекодируются из текущего холста. Флаг снимается после
   * успешного кодирования — повторные сохранения не тратят время. */
  let transformSourcePending = false;

  function resetTransformState() {
    transformState = null;
    transformDraft = null;
    transformPreviewSource = null;
    transformSourcePending = false;
    if (transformBase) {
      transformBase.width = 0;
      transformBase.height = 0;
    }
    transformBase = null;
  }

  /* Единственная точка, откуда проект берёт картинку. Возвращает актуальные
   * байты: после трансформации кадра это PNG текущего холста (без потерь),
   * иначе — исходный файл как есть. */
  async function sourceBytesForSave() {
    if (!transformSourcePending || !state.sourceCanvas) return state.sourceBytes;
    const canvas = state.sourceCanvas;
    const blob = await new Promise((resolve) => {
      if (typeof canvas.toBlob !== 'function') {
        resolve(null);
        return;
      }
      canvas.toBlob(resolve, 'image/png');
    });
    if (!blob) return state.sourceBytes;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    state.sourceBytes = bytes;
    state.sourceMime = 'image/png';
    state.sourceType = 'image';
    transformSourcePending = false;
    return bytes;
  }

  function ensureTransformBase() {
    if (transformBase) return transformBase;
    if (!state.sourceCanvas) return null;
    const canvas = document.createElement('canvas');
    canvas.width = state.sourceWidth;
    canvas.height = state.sourceHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(state.sourceCanvas, 0, 0);
    transformBase = canvas;
    return transformBase;
  }

  /* Пересобрать источник по настройкам кадра. silent — вызов из истории:
   * снимок уже сделан, повторно его писать не нужно. */
  function applyTransform(draft, options) {
    const opts = options || {};
    const module = transformModule();
    if (!module || !state.sourceCanvas) return false;
    const next = cloneTransform(draft);
    const spec = transformSpec(next);
    if (!Object.keys(spec).length) {
      // «Пустой» кадр: возвращаем исходные пиксели и забываем базу.
      if (transformBase) {
        const canvas = document.createElement('canvas');
        canvas.width = transformBase.width;
        canvas.height = transformBase.height;
        canvas.getContext('2d', { willReadFrequently: true }).drawImage(transformBase, 0, 0);
        const name = state.sourceName;
        const bytes = state.sourceBytes;
        resetTransformState();
        setSource(canvas, name, bytes, { keepProject: true, fromTransform: true });
        // Пиксели вернулись к исходнику, но sourceBytes мог быть уже
        // перекодирован предыдущей трансформацией — помечаем, что нужно
        // пересобрать bytes из восстановленного холста.
        transformSourcePending = true;
      }
      if (!opts.silent) announce('Кадр возвращён к исходному');
      return true;
    }
    const base = ensureTransformBase();
    if (!base) return false;
    if (base.width * base.height > MAX_FULL_PIXELS) {
      announce('Трансформация ограничена 24 Мп: уменьшите изображение и повторите.', true);
      return false;
    }
    setBusy(true, 'Трансформация…');
    try {
      const context = base.getContext('2d', { willReadFrequently: true });
      const image = context.getImageData(0, 0, base.width, base.height);
      const result = module.apply({ width: image.width, height: image.height, data: image.data }, spec);
      const canvas = document.createElement('canvas');
      canvas.width = result.width;
      canvas.height = result.height;
      canvas.getContext('2d', { willReadFrequently: true })
        .putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
      transformState = next;
      transformPreviewSource = null;
      const name = state.sourceName;
      const bytes = state.sourceBytes;
      setSource(canvas, name, bytes, { keepProject: true, fromTransform: true });
      // Проект обязан хранить этот кадр, а не исходный файл.
      transformSourcePending = true;
      if (!opts.silent) {
        pushHistory();
        announce(`Кадр: ${result.width}×${result.height}`);
      }
      return true;
    } catch (error) {
      announce(`Трансформация не удалась: ${error.message}`, true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  /* Сброс кадра к исходнику: возвращает пиксели, а не только настройки. */
  function resetTransform() {
    if (transformBase) {
      applyTransform(emptyTransform(), { silent: true });
    } else {
      resetTransformState();
    }
    if (window.DSPRO && window.DSPRO.sourceChanged) window.DSPRO.sourceChanged();
    return true;
  }

  function drawTransformPreview(draft) {
    const canvas = $('#transformPreview');
    const module = transformModule();
    const label = $('#transformDims');
    if (!canvas) return;
    if (!module || !state.sourceCanvas) {
      canvas.width = 320;
      canvas.height = 200;
      if (label) label.textContent = 'Нет изображения';
      return;
    }
    if (!transformPreviewSource) {
      ensureTransformBase();
      transformPreviewSource = transformBaseImage(360);
    }
    const source = transformPreviewSource;
    if (!source) return;
    let result = source;
    const spec = transformSpec(draft);
    try {
      if (Object.keys(spec).length) result = module.apply(source, spec);
    } catch (error) {
      result = source;
    }
    canvas.width = result.width;
    canvas.height = result.height;
    canvas.getContext('2d').putImageData(
      new ImageData(new Uint8ClampedArray(result.data), result.width, result.height),
      0, 0
    );
    if (label) {
      const full = transformFullSize(spec);
      label.textContent = `${full.width}×${full.height} px · предпросмотр ${result.width}×${result.height}`;
    }
  }

  /* Итоговый размер кадра для подписи: масштаб операций считаем от исходника,
   * а не от уменьшенного предпросмотра. */
  function transformFullSize(spec) {
    const base = transformBase || state.sourceCanvas;
    let width = base ? base.width : 0;
    let height = base ? base.height : 0;
    if (!width || !height) return { width: 0, height: 0 };
    if (spec.rotate) {
      if (spec.rotate.expand) {
        const radians = (Math.abs(spec.rotate.angle) * Math.PI) / 180;
        const cos = Math.abs(Math.cos(radians));
        const sin = Math.abs(Math.sin(radians));
        const nextWidth = Math.ceil(width * cos + height * sin);
        const nextHeight = Math.ceil(width * sin + height * cos);
        width = nextWidth;
        height = nextHeight;
      }
    }
    if (spec.resize) {
      width = spec.resize.width;
      height = spec.resize.height;
    }
    if (spec.crop) {
      width = Math.max(1, Math.round(width * spec.crop.w));
      height = Math.max(1, Math.round(height * spec.crop.h));
    }
    return { width, height };
  }

  function syncTransformPanes() {
    $$('.tf-tab').forEach((tab) => {
      const on = tab.dataset.tfTab === transformTab;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', String(on));
    });
    $$('.tf-pane').forEach((pane) => {
      pane.hidden = pane.dataset.tfPane !== transformTab;
    });
  }

  function readTransformForm() {
    const draft = cloneTransform(transformDraft);
    const num = (selector, fallback) => {
      const input = $(selector);
      const value = input ? Number(input.value) : NaN;
      return Number.isFinite(value) ? value : fallback;
    };
    draft.crop = {
      x: clamp(num('#tfCropX', 0) / 100, 0, 0.99),
      y: clamp(num('#tfCropY', 0) / 100, 0, 0.99),
      w: clamp(num('#tfCropW', 100) / 100, 0.01, 1),
      h: clamp(num('#tfCropH', 100) / 100, 0.01, 1)
    };
    if (draft.crop.x + draft.crop.w > 1) draft.crop.w = 1 - draft.crop.x;
    if (draft.crop.y + draft.crop.h > 1) draft.crop.h = 1 - draft.crop.y;
    draft.rotate.angle = clamp(num('#tfRotateAngle', 0), -180, 180);
    const fill = $('#tfRotateFill');
    if (fill && isHexColor(fill.value)) draft.rotate.fill = fill.value.toLowerCase();
    const expand = $('#tfRotateExpand');
    if (expand) draft.rotate.expand = expand.checked;
    if (draft.resize.active) {
      draft.resize.width = Math.max(1, Math.round(num('#tfResizeW', state.sourceWidth)));
      draft.resize.height = Math.max(1, Math.round(num('#tfResizeH', state.sourceHeight)));
      const method = $('#tfResizeMethod');
      if (method) draft.resize.method = method.value;
    }
    draft.perspective.corners = [0, 1, 2, 3].map((index) => ({
      x: clamp(num(`#tfPx${index}`, [0, 100, 100, 0][index]) / 100, -0.5, 1.5),
      y: clamp(num(`#tfPy${index}`, [0, 0, 100, 100][index]) / 100, -0.5, 1.5)
    }));
    return draft;
  }

  function writeTransformForm(draft) {
    const value = cloneTransform(draft);
    const set = (selector, next) => {
      const input = $(selector);
      if (input) input.value = String(next);
    };
    set('#tfCropX', (value.crop.x * 100).toFixed(1));
    set('#tfCropY', (value.crop.y * 100).toFixed(1));
    set('#tfCropW', (value.crop.w * 100).toFixed(1));
    set('#tfCropH', (value.crop.h * 100).toFixed(1));
    set('#tfRotateAngle', value.rotate.angle.toFixed(1));
    const range = $('#tfRotateRange');
    if (range) range.value = String(value.rotate.angle);
    const fill = $('#tfRotateFill');
    if (fill) fill.value = value.rotate.fill;
    const expand = $('#tfRotateExpand');
    if (expand) expand.checked = value.rotate.expand;
    const base = transformBase || state.sourceCanvas;
    set('#tfResizeW', value.resize.width || (base ? base.width : 0));
    set('#tfResizeH', value.resize.height || (base ? base.height : 0));
    const method = $('#tfResizeMethod');
    if (method) method.value = value.resize.method;
    value.perspective.corners.forEach((point, index) => {
      set(`#tfPx${index}`, (point.x * 100).toFixed(1));
      set(`#tfPy${index}`, (point.y * 100).toFixed(1));
    });
    syncTransformPanes();
  }

  function openTransform() {
    closeMore();
    const dialog = $('#transformDialog');
    const module = transformModule();
    if (!dialog || !state.sourceCanvas) return;
    if (!module) {
      announce('Модуль трансформации не загрузился', true);
      return;
    }
    transformDraft = cloneTransform(transformState || emptyTransform());
    ensureTransformBase();
    transformPreviewSource = transformBaseImage(360);
    writeTransformForm(transformDraft);
    transformTab = 'crop';
    syncTransformPanes();
    drawTransformPreview(transformDraft);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function closeTransform() {
    const dialog = $('#transformDialog');
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
  }

  function wireTransform() {
    const dialog = $('#transformDialog');
    const button = $('#transformBtn');
    if (button && !button.dataset.wired) {
      button.dataset.wired = '1';
      button.addEventListener('click', openTransform);
    }
    if (!dialog || dialog.dataset.wired) return;
    dialog.dataset.wired = '1';

    const refresh = () => {
      transformDraft = readTransformForm();
      drawTransformPreview(transformDraft);
    };

    dialog.addEventListener('input', (event) => {
      if (event.target.closest('.tf-pane')) refresh();
    });
    dialog.addEventListener('change', (event) => {
      if (event.target.closest('.tf-pane')) refresh();
    });

    $$('.tf-tab', dialog).forEach((tab) => {
      tab.addEventListener('click', () => {
        transformTab = tab.dataset.tfTab;
        syncTransformPanes();
      });
    });

    const mirror = () => {
      const range = $('#tfRotateRange');
      const number = $('#tfRotateAngle');
      if (!range || !number) return;
      range.addEventListener('input', () => {
        number.value = range.value;
        refresh();
      });
      number.addEventListener('input', () => {
        range.value = number.value;
      });
    };
    mirror();

    $$('[data-tf-angle]', dialog).forEach((chip) => {
      chip.addEventListener('click', () => {
        const angle = Number(chip.dataset.tfAngle) || 0;
        writeTransformForm(Object.assign(readTransformForm(), {
          rotate: Object.assign(readTransformForm().rotate, { angle })
        }));
        refresh();
      });
    });

    const aspect = $('#tfCropAspect');
    if (aspect) {
      aspect.addEventListener('change', () => {
        const [wRatio, hRatio] = aspect.value === 'free'
          ? [0, 0]
          : aspect.value.split(':').map((part) => Number(part) || 1);
        if (!wRatio || !hRatio) return;
        const base = transformBase || state.sourceCanvas;
        if (!base) return;
        // Доля кадра, при которой ширина/высота области дают нужное
        // соотношение: (w * W) / (h * H) = target, то есть w/h = target / image.
        const target = wRatio / hRatio;
        const image = base.width / base.height;
        const ratio = target / image;
        let w = 1;
        let h = 1;
        if (ratio < 1) w = ratio;
        else if (ratio > 1) h = 1 / ratio;
        const draft = readTransformForm();
        draft.crop = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
        transformDraft = draft;
        writeTransformForm(draft);
        drawTransformPreview(draft);
      });
    }

    const center = $('#tfCropCenter');
    if (center) {
      center.addEventListener('click', () => {
        const draft = readTransformForm();
        draft.crop.x = (1 - draft.crop.w) / 2;
        draft.crop.y = (1 - draft.crop.h) / 2;
        transformDraft = draft;
        writeTransformForm(draft);
        drawTransformPreview(draft);
      });
    }

    const maxCrop = $('#tfCropMax');
    if (maxCrop) {
      maxCrop.addEventListener('click', () => {
        const draft = readTransformForm();
        draft.crop = { x: 0, y: 0, w: 1, h: 1 };
        transformDraft = draft;
        writeTransformForm(draft);
        drawTransformPreview(draft);
      });
    }

    const cropReset = $('#tfCropReset');
    if (cropReset) {
      cropReset.addEventListener('click', () => {
        const draft = readTransformForm();
        draft.crop = { x: 0, y: 0, w: 1, h: 1 };
        transformDraft = draft;
        writeTransformForm(draft);
        drawTransformPreview(draft);
      });
    }

    const rotateReset = $('#tfRotateReset');
    if (rotateReset) {
      rotateReset.addEventListener('click', () => {
        const draft = readTransformForm();
        draft.rotate.angle = 0;
        transformDraft = draft;
        writeTransformForm(draft);
        drawTransformPreview(draft);
      });
    }

    $$('[data-tf-scale]', dialog).forEach((chip) => {
      chip.addEventListener('click', () => {
        const base = transformBase || state.sourceCanvas;
        if (!base) return;
        const factor = Number(chip.dataset.tfScale) / 100;
        const draft = readTransformForm();
        draft.resize = {
          width: Math.max(1, Math.round(base.width * factor)),
          height: Math.max(1, Math.round(base.height * factor)),
          method: draft.resize.method,
          active: true
        };
        transformDraft = draft;
        writeTransformForm(draft);
        drawTransformPreview(draft);
      });
    });

    const lock = $('#tfResizeLock');
    const widthInput = $('#tfResizeW');
    const heightInput = $('#tfResizeH');
    if (widthInput && heightInput) {
      widthInput.addEventListener('input', () => {
        const draft = readTransformForm();
        if (lock && lock.checked && state.sourceWidth) {
          const ratio = state.sourceHeight / state.sourceWidth;
          heightInput.value = String(Math.max(1, Math.round(Number(widthInput.value) * ratio)));
        }
        draft.resize.active = true;
        transformDraft = readTransformForm();
        drawTransformPreview(transformDraft);
      });
      heightInput.addEventListener('input', () => {
        const draft = readTransformForm();
        if (lock && lock.checked && state.sourceHeight) {
          const ratio = state.sourceWidth / state.sourceHeight;
          widthInput.value = String(Math.max(1, Math.round(Number(heightInput.value) * ratio)));
        }
        draft.resize.active = true;
        transformDraft = readTransformForm();
        drawTransformPreview(transformDraft);
      });
    }

    const resizeReset = $('#tfResizeReset');
    if (resizeReset) {
      resizeReset.addEventListener('click', () => {
        const base = transformBase || state.sourceCanvas;
        const draft = readTransformForm();
        draft.resize = {
          width: base ? base.width : 0,
          height: base ? base.height : 0,
          method: draft.resize.method,
          active: false
        };
        transformDraft = draft;
        writeTransformForm(draft);
        drawTransformPreview(draft);
      });
    }

    const flipH = $('#tfFlipH');
    if (flipH) {
      flipH.addEventListener('click', () => {
        const draft = readTransformForm();
        draft.flip.horizontal = !draft.flip.horizontal;
        transformDraft = draft;
        drawTransformPreview(draft);
      });
    }
    const flipV = $('#tfFlipV');
    if (flipV) {
      flipV.addEventListener('click', () => {
        const draft = readTransformForm();
        draft.flip.vertical = !draft.flip.vertical;
        transformDraft = draft;
        drawTransformPreview(draft);
      });
    }

    const perspectiveReset = $('#tfPerspectiveReset');
    if (perspectiveReset) {
      perspectiveReset.addEventListener('click', () => {
        const draft = readTransformForm();
        draft.perspective = emptyTransform().perspective;
        transformDraft = draft;
        writeTransformForm(draft);
        drawTransformPreview(draft);
      });
    }

    const resetAll = $('#transformResetAll');
    if (resetAll) {
      resetAll.addEventListener('click', () => {
        transformDraft = emptyTransform();
        writeTransformForm(transformDraft);
        drawTransformPreview(transformDraft);
      });
    }

    const cancel = $('#transformCancel');
    if (cancel) cancel.addEventListener('click', closeTransform);

    const apply = $('#transformApply');
    if (apply) {
      apply.addEventListener('click', () => {
        const draft = readTransformForm();
        closeTransform();
        applyTransform(draft);
      });
    }
  }

  /* -------------------------------------------------------------- история */
  function historySnapshot() {
    const index = state.pipeline.findIndex((step) => step.uid === state.selected);
    const global = state.global || { enabled: false, mask: null };
    return {
      pipeline: serializePipeline(),
      selectedIndex: index,
      masks: serializeMasks(),
      tint: DS_TINT.normalize(state.tint),
      // Активная маска — состояние интерфейса, но отмена её создания обязана
      // вернуть и точку правки: иначе остаётся «мёртвый» активный id.
      activeMaskId: state.activeMaskId == null ? null : state.activeMaskId,
      maskEditMode: state.maskEditMode || 'select',
      global: { enabled: Boolean(global.enabled), mask: global.mask ? Object.assign({}, global.mask) : null },
      // Кадр (обрезка/поворот/…) — часть документа: отмена обязана вернуть его.
      transform: transformState ? cloneTransform(transformState) : null
    };
  }

  function pushHistory() {
    const snapshot = historySnapshot();
    const signature = JSON.stringify(snapshot);
    const current = state.history[state.historyIndex];
    if (current && JSON.stringify(current) === signature) return;
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(snapshot);
    if (state.history.length > 60) state.history.shift();
    state.historyIndex = state.history.length - 1;
    state.touchedAt = Date.now();
    updateActions();
  }

  function restoreHistory(index) {
    const snapshot = state.history[index];
    if (!snapshot) return;
    state.historyIndex = index;
    const lib = maskLib();
    state.pipeline = snapshot.pipeline.map((step) => {
      const created = makeStep(step.effect, Object.assign({}, step.params));
      if (step.uid != null) {
        created.uid = step.uid;
        if (typeof step.uid === 'number' && isFinite(step.uid)) uid = Math.max(uid, step.uid);
      }
      created.enabled = step.enabled !== false;
      created.opacity = step.opacity == null ? 1 : step.opacity;
      created.blend = step.blend || 'normal';
      created.mask = step.mask ? (lib ? lib.geometryOf(step.mask) : Object.assign({}, step.mask)) : null;
      created.maskId = step.maskId == null ? null : step.maskId;
      return created;
    });
    const selected = state.pipeline[snapshot.selectedIndex];
    state.selected = selected ? selected.uid : null;
    if (Array.isArray(snapshot.masks) && lib) {
      state.masks = snapshot.masks.map((mask) => lib.cloneMask(mask));
      state.selectedMasks = (state.selectedMasks || []).filter((id) => lib.findMask(state.masks, id));
    }
    state.activeMaskId = snapshot.activeMaskId == null ? null : snapshot.activeMaskId;
    if (lib && !lib.findMask(state.masks, state.activeMaskId)) state.activeMaskId = null;
    state.maskEditMode = snapshot.maskEditMode || 'select';
    if (snapshot.tint) {
      state.tint = DS_TINT.normalize(snapshot.tint);
      persistTint();
      syncTintUi();
    }
    if (snapshot.global) {
      state.global.enabled = Boolean(snapshot.global.enabled);
      state.global.mask = snapshot.global.mask ? Object.assign({}, snapshot.global.mask) : null;
    }
    // Кадр восстанавливаем до отрисовки: пиксели источника могли быть другими.
    const wanted = snapshot.transform ? cloneTransform(snapshot.transform) : null;
    const current = transformState ? cloneTransform(transformState) : null;
    if (JSON.stringify(wanted) !== JSON.stringify(current)) {
      // После отмены до исходного кадра база обнуляется, и повтору не из чего
      // собирать результат. Если текущий кадр тождествен исходнику, базу можно
      // заново снять с холста — двойной трансформации тут не будет.
      if (!transformBase && (!current || transformIsIdentity(current))) ensureTransformBase();
      // Без базы восстановить кадр нечем: снимок относится к проекту, который
      // уже перезагружен, и «дотрансформировать» текущие пиксели было бы
      // двойной трансформацией. Молча оставляем как есть.
      if (transformBase) {
        if (wanted && !transformIsIdentity(wanted)) applyTransform(wanted, { silent: true });
        else if (!wanted || transformIsIdentity(wanted)) applyTransform(emptyTransform(), { silent: true });
      }
    }
    refreshAfterPipeline();
  }

  function undo() {
    if (state.historyIndex <= 0) return;
    restoreHistory(state.historyIndex - 1);
    announce('Отменено');
  }

  function redo() {
    if (state.historyIndex >= state.history.length - 1) return;
    restoreHistory(state.historyIndex + 1);
    announce('Повторено');
  }

  /* ------------------------------------------------------------ библиотека */
  /* Живое превью: выбранный эффект применяется к текущему изображению
   * (уменьшенному до 220 px), чтобы решение принималось до добавления шага.
   * Считаем в свободном такте и по номеру запроса — устаревшее превью
   * отбрасывается, если курсор уже ушёл. */
  let libraryPreviewTimer = null;
  let libraryPreviewGeneration = 0;
  let libraryPreviewSource = null;
  /* Закреплённый по клику эффект: пока он задан, панель не скрывается при уходе
   * курсора. Это и есть путь к «Сравнить похожие» без hover (на тач-экранах
   * наведения нет вовсе). */
  let libraryPreviewPinned = null;
  let libraryPreviewHideTimer = null;

  function loadUserPalettes() {
    const store = window.DSSTORE;
    const saved = store && store.readJson ? store.readJson('palettes.custom', []) : [];
    userPalettes = (Array.isArray(saved) ? saved : []).filter(
      (item) => item && item.id && typeof item.name === 'string' && Array.isArray(item.colors) && item.colors.length
    );
    return userPalettes;
  }

  function saveUserPalettes(list) {
    userPalettes = Array.isArray(list) ? list : [];
    const store = window.DSSTORE;
    if (!store || !store.writeJson) return false;
    try {
      return store.writeJson('palettes.custom', userPalettes) !== false;
    } catch (error) {
      return false;
    }
  }

  function previewSourceImage() {
    if (libraryPreviewSource) return libraryPreviewSource;
    const source = state.sourceCanvas || state.result;
    if (!source) return null;
    const width = source.width || source.naturalWidth;
    const height = source.height || source.naturalHeight;
    if (!width || !height) return null;
    const scale = Math.min(1, 220 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    libraryPreviewSource = { width: data.width, height: data.height, data: data.data };
    return libraryPreviewSource;
  }

  function scheduleLibraryPreview(effectId) {
    if (libraryPreviewTimer) clearTimeout(libraryPreviewTimer);
    const generation = (libraryPreviewGeneration += 1);
    libraryPreviewTimer = setTimeout(() => {
      libraryPreviewTimer = null;
      const panel = $('#libraryPreview');
      const image = $('#libraryPreviewImg');
      const name = $('#libraryPreviewName');
      if (!panel || !image) return;
      const source = previewSourceImage();
      if (!source) return;
      try {
        const rendered = DSA_THUMBS.renderOn(effectId, source);
        if (generation !== libraryPreviewGeneration) return;
        image.src = DSA_THUMBS.toDataUrl(rendered);
        image.dataset.effect = effectId;
        if (name) name.textContent = A.effects[effectId] ? A.effects[effectId].name : effectId;
        panel.hidden = false;
      } catch (error) {
        panel.hidden = true;
      }
    }, 70);
  }

  function resetLibraryPreviewSource() {
    libraryPreviewSource = null;
  }

  /* Панель предпросмотра — не постоянная часть библиотеки: она появляется под
   * курсором и уходит, когда курсор ушёл с карточки (с небольшой задержкой,
   * чтобы не мигала при переходе между соседними строками). */
  function hideLibraryPreview(delay) {
    if (libraryPreviewTimer) {
      clearTimeout(libraryPreviewTimer);
      libraryPreviewTimer = null;
    }
    if (libraryPreviewHideTimer) clearTimeout(libraryPreviewHideTimer);
    libraryPreviewHideTimer = setTimeout(() => {
      libraryPreviewHideTimer = null;
      if (libraryPreviewPinned) return;
      const panel = $('#libraryPreview');
      if (panel) panel.hidden = true;
    }, delay == null ? 250 : delay);
  }

  function cancelLibraryPreviewHide() {
    if (libraryPreviewHideTimer) {
      clearTimeout(libraryPreviewHideTimer);
      libraryPreviewHideTimer = null;
    }
  }

  /* Клик по карточке закрепляет предпросмотр: image.dataset.effect остаётся,
   * поэтому «Сравнить похожие» работает и без наведения. */
  function pinLibraryPreview(effectId) {
    if (!effectId) return;
    libraryPreviewPinned = effectId;
    cancelLibraryPreviewHide();
    scheduleLibraryPreview(effectId);
  }

  function unpinLibraryPreview() {
    libraryPreviewPinned = null;
  }

  /* Похожие эффекты: та же категория, ближайшие по алфавиту, плюс текущий.
   * Сравнение идёт на реальном изображении пользователя и не меняет pipeline,
   * пока не нажата кнопка «Добавить». */
  function similarEffects(effectId, limit) {
    const current = A.effects[effectId];
    if (!current) return [];
    const pool = A.effectIds
      .filter((id) => id !== effectId && A.effects[id] && A.effects[id].category === current.category)
      .map((id) => [id, A.effects[id]]);
    pool.sort((left, right) => T(left[1].name).localeCompare(T(right[1].name), 'ru'));
    const rest = A.effectIds
      .filter((id) => id !== effectId && A.effects[id] && A.effects[id].category !== current.category)
      .map((id) => [id, A.effects[id]]);
    return pool.concat(rest).slice(0, Math.max(1, limit || 3));
  }

  function openEffectsCompare() {
    const dialog = $('#compareEffectsDialog');
    const grid = $('#compareEffectsGrid');
    const image = $('#libraryPreviewImg');
    if (!dialog || !grid) return;
    const currentId = image && image.dataset.effect;
    if (!currentId || !A.effects[currentId]) {
      announce('Наведите курсор на эффект в библиотеке — и сравнивайте его с похожими', true);
      return;
    }
    const source = previewSourceImage();
    if (!source) {
      announce('Сначала загрузите изображение — сравнение идёт на нём', true);
      return;
    }
    const entries = [[currentId, A.effects[currentId]]].concat(similarEffects(currentId, 3));
    grid.innerHTML = '';
    entries.forEach(([id, effect], index) => {
      const card = document.createElement('article');
      card.className = 'fx-compare-card' + (index === 0 ? ' is-current' : '');
      card.dataset.effect = id;
      let src = '';
      try {
        src = DSA_THUMBS.toDataUrl(DSA_THUMBS.renderOn(id, source));
      } catch (error) {
        src = '';
      }
      const inStack = state.pipeline.some((step) => step.effect === id);
      card.innerHTML = `
        <img src="${src}" alt="Предпросмотр ${escapeHtml(T(effect.name))}" loading="lazy">
        <div class="fx-compare-head"><b>${escapeHtml(T(effect.name))}</b><span>${escapeHtml(effect.category)}</span></div>
        <p>${escapeHtml(T(effect.description))}</p>
        <div class="fx-compare-actions">
          <button class="btn tiny accent" type="button" data-compare-add="${id}">${inStack ? 'Добавить ещё' : 'Добавить'}</button>
          ${index === 0 ? '<span class="pitem-badge">текущий предпросмотр</span>' : ''}
        </div>`;
      grid.appendChild(card);
    });
    const note = $('#compareEffectsNote');
    if (note) note.textContent = `Похожие на «${T(A.effects[currentId].name)}»: предпросмотр на текущем изображении. Настройки не меняются, пока не нажато «Добавить».`;
    if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
  }

  function closeCompareDialog() {
    const dialog = $('#compareEffectsDialog');
    if (dialog && dialog.open) dialog.close();
  }

  /* Миниатюры эффектов: рендер крошечный (28×28), поэтому считаем пачками
   * по 4 штуки в свободном такте, чтобы не подвешивать ввод и прокрутку.
   * Кэш живёт в памяти страницы: повторная отрисовка списка мгновенная. */
  function fillLibraryThumbs() {
    if (thumbQueue) return;
    const pending = () => $$('#libraryList .fx-thumb').filter((img) => !img.getAttribute('src'));
    const step = () => {
      const items = pending();
      if (!items.length) {
        thumbQueue = null;
        return;
      }
      items.slice(0, 4).forEach((img) => {
        const id = img.dataset.thumb;
        if (!id) return;
        try {
          if (!thumbCache[id]) thumbCache[id] = DSA_THUMBS.toDataUrl(DSA_THUMBS.renderThumb(id, DSA_THUMBS.THUMB_SIZE));
          if (thumbCache[id]) img.src = thumbCache[id];
          else img.classList.add('is-empty');
        } catch (error) {
          img.classList.add('is-empty');
        }
      });
      thumbQueue = setTimeout(step, 0);
    };
    thumbQueue = setTimeout(step, 0);
  }

  /* Счётчик библиотеки — только из реестров, без чисел в разметке и в коде.
   * total   — записей в реестре текущего режима (эффекты или пресеты);
   * visible — сколько из них прошло поиск и фильтр, null — показать всё.
   * «N из M» отделяет результат фильтра от общего числа: иначе поиск без
   * совпадений показывал «49» рядом с пустым списком. */
  function updateLibraryCounter(visible) {
    const counter = $('#effectCount');
    if (!counter) return;
    const presets = state.libraryMode === 'presets';
    const total = presets ? Object.keys(allPresets()).length : A.effectIds.length;
    const shown = visible == null ? total : Math.max(0, Math.min(visible, total));
    counter.textContent = shown === total ? String(total) : `${shown} из ${total}`;
    counter.dataset.total = String(total);
    counter.dataset.visible = String(shown);
    counter.title = presets ? `Пресетов в реестре: ${total}` : `Эффектов в реестре: ${total}`;
    if (window.DS_I18N && typeof window.DS_I18N.text === 'function') {
      counter.title = window.DS_I18N.text(counter.title);
    }
  }

  function renderLibrary(filter) {
    if (filter != null) state.libraryQuery = String(filter);
    const query = String(state.libraryQuery || '').toLowerCase().trim();
    const list = $('#libraryList');
    if (!list) return;
    list.innerHTML = '';
    let count = 0;
    const favorites = new Set(state.favorites || []);
    const recent = new Set(state.recentEffects || []);
    // Поиск по назначению: пользователь пишет «печать», «ретро», «глитч» —
    // находим эффекты соответствующих категорий, даже если слова нет в имени.
    const PURPOSE_TERMS = {
      'печат': ['Растр', 'Узор'],
      'полиграф': ['Растр', 'Узор'],
      'ретро': ['Retro'],
      'глитч': ['Glitch'],
      'шум': ['Дизеринг', 'шум'],
      'пиксел': ['Растр', 'Узор'],
      'скан': ['Retro'],
      'экран': ['Retro'],
      'контур': ['Узор'],
      'цвет': ['Цвет', 'палитра'],
      'дизер': ['Дизеринг'],
      'искаж': ['Distort'],
      'ч/б': ['Дизеринг'],
      'иллюстр': ['Иллюстрация'],
      'перо': ['Иллюстрация'],
      'туш': ['Иллюстрация'],
      'карандаш': ['Иллюстрация'],
      'графит': ['Иллюстрация'],
      'уголь': ['Иллюстрация'],
      'литограф': ['Иллюстрация'],
      'скетч': ['Иллюстрация']
    };
    const matches = ([id, effect]) => {
      if (!query) return true;
      const haystack = `${T(effect.name)} ${T(effect.description)} ${effect.category} ${id}`.toLowerCase();
      const tokens = query.split(/\s+/).filter(Boolean);
      return tokens.every((token) => {
        if (haystack.includes(token)) return true;
        const categories = Object.keys(PURPOSE_TERMS)
          .filter((prefix) => token.startsWith(prefix))
          .flatMap((prefix) => PURPOSE_TERMS[prefix])
          .map((item) => item.toLowerCase());
        return categories.some((needle) => haystack.includes(needle));
      });
    };
    const renderGroup = (title, category, entries, order) => {
      const group = document.createElement('div');
      group.className = 'library-group';
      const heading = document.createElement('h3');
      heading.setAttribute('aria-level', '2'); // после h1 панели «Библиотека»: без пропуска уровня
      heading.style.setProperty('--cat', categoryColor(category));
      heading.innerHTML = `<i></i>${escapeHtml(T(title))}`;
      group.appendChild(heading);
      entries.forEach(([id, effect]) => {
        const starred = favorites.has(id);
        const applied = state.pipeline.some((step) => step.effect === id);
        const row = document.createElement('div');
        row.className = `library-item${applied ? ' is-applied' : ''}`;
        row.innerHTML = `
          <button class="effect-btn" type="button" data-effect="${id}" title="${escapeHtml(effect.description)}">
            <img class="fx-thumb" data-thumb="${id}" alt="" width="44" height="44" loading="lazy">
            <span class="fx-text">
              <span class="fx-name">${escapeHtml(effect.name)}${effect.webOnly ? '<b class="fx-web" title="Только веб-версия: Windows-сборка этот эффект не откроет">веб</b>' : ''}${applied ? '<b class="fx-in-pipe" title="Уже в стеке: нажмите, чтобы открыть шаг">в стеке</b>' : ''}</span>
              <span class="fx-desc">${escapeHtml(effect.description)}</span>
            </span>
          </button>
          <button class="fx-star" type="button" data-star="${id}" aria-pressed="${starred}" title="${starred ? 'Убрать из избранного' : 'В избранное'}" aria-label="${starred ? 'Убрать из избранного' : 'В избранное'}">${starred ? '★' : '☆'}</button>`;
        const main = row.querySelector('[data-effect]');
        if (main) {
          main.addEventListener('pointerenter', () => {
            cancelLibraryPreviewHide();
            scheduleLibraryPreview(id);
          });
          main.addEventListener('focus', () => {
            cancelLibraryPreviewHide();
            scheduleLibraryPreview(id);
          });
        }
        group.appendChild(row);
        count += 1;
      });
      list.appendChild(group);
    };

    if (state.libraryFilter === 'recent') {
      const entries = (state.recentEffects || [])
        .map((id) => [id, A.effects[id]])
        .filter((entry) => entry[1] && matches(entry));
      if (entries.length) renderGroup('Недавние', 'Цвет', entries);
    } else if (state.libraryFilter === 'favorites') {
      const entries = A.effectIds.map((id) => [id, A.effects[id]]).filter(([id, effect]) => favorites.has(id) && matches([id, effect]));
      if (entries.length) renderGroup('Избранное', 'Цвет', entries);
    } else {
      A.categories.forEach((category) => {
        const entries = A.effectIds
          .map((id) => [id, A.effects[id]])
          .filter(([, effect]) => effect.category === category)
          .filter(matches);
        if (entries.length) renderGroup(category, category, entries);
      });
    }
    if (!count) {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = state.libraryFilter === 'favorites'
        ? 'В избранном пока пусто: нажмите ☆ у эффекта.'
        : state.libraryFilter === 'recent'
          ? 'Недавних эффектов нет: добавьте шаг в стек.'
          : 'Ничего не найдено.';
      list.appendChild(hint);
    }
    fillLibraryThumbs();
    updateLibraryCounter(count);
    $$('#libraryFilters [data-filter]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.filter === state.libraryFilter));
    });
  }

  /* -------------------------------------------------------------- pipeline */
  /* --------------------------------------------------------- маски шагов */
  /* Маски живут списком: одну и ту же маску можно повесить на несколько шагов,
   * а у шага может быть своя. Правка в одном шаге расходится по остальным. */
  function maskLib() {
    return window.DSA_MASKS || null;
  }

  function ensureMaskLibrary() {
    const lib = maskLib();
    if (!lib) return;
    if (!Array.isArray(state.masks)) state.masks = [];
    // Старые проекты: маска лежала прямо в шаге.
    if (state.pipeline.some((step) => step.mask && !step.maskId)) {
      const result = lib.migrate(state.pipeline, state.masks);
      state.masks = result.masks;
    }
  }

  function syncMasksFromStep() {
    const lib = maskLib();
    if (!lib) return;
    const author = state.pipeline.find((step) => step.uid === state.selected) || null;
    if (!author || !author.maskId) return;
    const changed = lib.syncFromStep(state.masks, state.pipeline, author);
    // Объединённые маски пересобираются из своих частей, если часть изменилась.
    const refreshed = lib.refreshGroups(state.masks, author.maskId);
    if (refreshed.removed.length) {
      for (const id of refreshed.removed) {
        state.masks = lib.removeMask(state.masks, state.pipeline, id);
        state.selectedMasks = (state.selectedMasks || []).filter((value) => value !== id);
      }
    }
    if (changed > 0 || refreshed.updated > 0 || refreshed.removed.length) renderMaskLibrary();
  }

  /* Новая маска — самостоятельная запись библиотеки: к шагу она не привязана,
   * эффект не меняется. Сразу становится активной и открывается на правку. */
  function createMaskRecord(shape) {
    const lib = maskLib();
    if (!lib) return null;
    // Новая маска встаёт со сдвигом, чтобы не накрыть предыдущую целиком.
    const offset = Math.min(0.18, 0.06 * state.masks.length);
    const x = 0.15 + offset;
    const y = 0.15 + offset;
    const baseGeom = {
      shape: shape || 'rect',
      x,
      y,
      w: Math.min(0.55, 1 - x),
      h: Math.min(0.5, 1 - y),
      feather: 0.12,
      invert: false
    };
    if (baseGeom.shape === 'brush') baseGeom.strokes = [];
    if (baseGeom.shape === 'luminance') { baseGeom.black = 0.2; baseGeom.white = 0.8; baseGeom.gamma = 1; }
    if (baseGeom.shape === 'color_range') { baseGeom.colors = ['#FFFFFF']; baseGeom.tolerance = 0.25; }
    if (baseGeom.shape === 'edge') { baseGeom.strength = 1.8; baseGeom.threshold = 0.08; }
    if (baseGeom.shape === 'angular') { baseGeom.x = 0.5; baseGeom.y = 0.5; baseGeom.angle = 0; }
    const mask = lib.createMask(state.masks, baseGeom, lib.uniqueName(state.masks, i18n() && i18n().language === 'en' ? 'Mask' : 'Маска'));
    state.masks.push(mask);
    return mask;
  }

  function syncMaskSessionBar() {
    const bar = $('#maskSessionBar');
    const txt = $('#maskSessionText');
    if (!bar) return;
    const active = Boolean(state.maskSession && state.global && state.global.enabled && state.global.mask);
    bar.hidden = !active;
    if (active && txt) {
      const entry = maskLib() ? maskLib().findMask(state.masks, state.activeMaskId) : null;
      const label = entry ? `«${entry.name}»` : 'выделенной области';
      txt.textContent = `Режим маски (${label}): все слои работают только внутри области`;
    }
  }

  /* Выделение маски — это правка, а не команда «ограничить весь pipeline».
   * Ограничение включает только явный переключатель маски холста, а здесь мы
   * лишь ведём за правкой уже включённое ограничение. Иначе выбор маски в
   * библиотеке молча обрезал весь стек областью — снаружи оставался оригинал. */
  function syncMaskSessionFromSelection() {
    const lib = maskLib();
    if (!lib) return;
    const selected = maskSelection();
    if (!selected.length) {
      if (state.maskSession) syncMaskSessionBar();
      return;
    }
    if (state.maskSession && state.maskSessionOwnsGlobal && state.global.enabled) {
      const target = selected.length === 1
        ? lib.geometryOf(selected[0])
        : lib.combineMasks(state.masks, state.selectedMasks);
      if (target) {
        state.global.mask = lib.geometryOf(target);
        // Геометрия ограничения изменилась — кадр нужно пересчитать.
        scheduleRender('commit');
      }
    }
    syncMaskSessionBar();
  }

  function enterMaskSession(mask) {
    const lib = maskLib();
    if (!lib || !mask) return;
    state.maskSession = true;
    state.maskSessionOwnsGlobal = true;
    state.global.mask = lib.geometryOf(mask);
    state.global.enabled = true;
    syncMaskSessionBar();
    pushHistory();
    refreshAfterPipeline();
    announce(`Весь стек ограничен маской «${mask.name}»: снаружи — оригинал`);
  }

  function exitMaskSession(options) {
    state.maskSession = false;
    state.global.enabled = false;
    if (state.maskSessionOwnsGlobal) {
      state.global.mask = null;
      state.maskSessionOwnsGlobal = false;
    }
    syncMaskSessionBar();
    refreshAfterPipeline();
    if (window.DSPRO && window.DSPRO.renderMaskPage) window.DSPRO.renderMaskPage();
    if (!options || options.silent !== true) {
      announce('Ограничение снято: эффекты действуют на всё изображение');
    }
  }

  /* Сделать маску активной для правки. */
  function activateMask(maskId, options) {
    const opts = options || {};
    const lib = maskLib();
    const mask = lib ? lib.findMask(state.masks, Number(maskId)) : null;
    if (!mask) return null;
    state.activeMaskId = mask.id;
    if (!Array.isArray(state.selectedMasks) || !state.selectedMasks.includes(mask.id)) {
      state.selectedMasks = [mask.id];
      state.maskPrimary = mask.id;
    }
    if (opts.mode) state.maskEditMode = opts.mode;
    if (opts.open !== false) syncMaskSessionFromSelection();
    renderMaskLibrary();
    // Переход на страницу «Маска» — обычный путь создания. Команда из списка
    // Pipeline (переключатель у шага) остаётся на месте: она про привязку.
    if (opts.open === false) return mask;
    if (state.page !== 'mask') setPage('mask');
    else if (window.DSPRO && window.DSPRO.renderMaskPage) window.DSPRO.renderMaskPage();
    if (window.DSPRO && window.DSPRO.focusMask) window.DSPRO.focusMask(mask.id, opts);
    return mask;
  }

  function setMaskEditMode(mode) {
    const allowed = ['select', 'rect', 'ellipse', 'poly', 'brush'];
    state.maskEditMode = allowed.includes(mode) ? mode : 'select';
    renderMaskLibrary();
    if (window.DSPRO && window.DSPRO.applyMaskTool) window.DSPRO.applyMaskTool(state.maskEditMode);
    return state.maskEditMode;
  }

  function addMask(initialShape) {
    const lib = maskLib();
    if (!lib) return null;
    const mask = createMaskRecord(initialShape);
    if (!mask) return null;
    const initialMode = mask.shape === 'brush' ? 'brush' : (mask.shape === 'poly' ? 'poly' : 'select');
    activateMask(mask.id, { mode: initialMode });
    if (window.DSPRO && window.DSPRO.applyMaskTool) window.DSPRO.applyMaskTool(initialMode);
    // История пишется после активации: undo/redo должны возвращать и точку
    // правки, иначе после повтора маска окажется «мёртвой» записью.
    pushHistory();
    // На телефоне панель-инспектор закрывается: иначе холст под ней не виден.
    if (window.DSPRO && window.DSPRO.closeSheet) window.DSPRO.closeSheet(true);
    announce(`Создана «${mask.name}» — сразу готова к правке на холсте`);
    return mask;
  }

  /* Создать маску и сразу привязать её к шагу — явное действие пользователя
   * (переключатель «Ограничить эффект этой маской» в пустой библиотеке). */
  function addMaskForStep(step) {
    const lib = maskLib();
    const target = step || currentStep();
    if (!lib || !target) return null;
    const mask = createMaskRecord();
    if (!mask) return null;
    lib.assignToStep(target, mask);
    // Сразу активируем маску для правки на холсте, не заставляя искать переключатели.
    activateMask(mask.id, { mode: 'select', open: true });
    pushHistory();
    refreshAfterPipeline();
    announce(`Создана «${mask.name}» и назначена объекту`);
    return mask;
  }

  function assignMaskToStep(maskId, targetUid) {
    const lib = maskLib();
    if (!lib) return;
    const loc = targetUid != null ? findStepLocation(Number(targetUid)) : findStepLocation(state.selected);
    const step = loc ? loc.step : null;
    if (!step) {
      announce('Сначала выберите слой или группу');
      return;
    }
    const mask = maskId == null || maskId === '' ? null : lib.findMask(state.masks, maskId);
    lib.assignToStep(step, mask);
    pushHistory();
    refreshAfterPipeline();
    announce(mask ? `Назначена «${mask.name}»` : 'Маска снята');
  }

  /* Маска может быть в работе: в шагах или в маске холста. Удалять такую
   * молча нельзя — перечисляем, что именно потеряется. */
  function maskUsageReport(masks) {
    const lib = maskLib();
    const list = (masks || []).filter(Boolean);
    if (!lib) return { count: 0, steps: 0, onCanvas: false };
    const selectedIds = new Set((state.selectedMasks || []).map(Number));
    const steps = list.reduce((sum, mask) => sum + lib.stepsUsing(state.pipeline, mask.id).length, 0);
    const limited = Boolean(state.maskSession && state.maskSessionOwnsGlobal && state.global && state.global.enabled);
    // Ограничение pipeline ведёт за выделением библиотеки, поэтому «на холсте»
    // — это случай, когда удаляется одна из выделенных масок при включённом
    // ограничении.
    const onCanvas = limited && list.some((mask) => selectedIds.has(Number(mask.id)));
    return { count: list.length, steps, onCanvas };
  }

  function confirmMaskRemoval(masks) {
    const report = maskUsageReport(masks);
    if (!report.steps && !report.onCanvas) return true;
    const places = [];
    if (report.steps) {
      places.push(report.steps === 1 ? 'в 1 шаге стека' : `в ${report.steps} шагах стека`);
    }
    if (report.onCanvas) places.push('в ограничении холста');
    const who = report.count > 1 ? 'Маски используются' : 'Маска используется';
    const text = `${who} ${places.join(' и ')}. Удалить?`;
    return typeof window.confirm === 'function' ? window.confirm(T(text)) : true;
  }

  /* Ограничение держится на библиотечной маске: после удаления переводим его
   * на оставшуюся выделенную/активную, а без масок — выключаем. */
  function resyncGlobalLimitAfterRemoval() {
    if (!state.maskSession || !state.maskSessionOwnsGlobal) return;
    const lib = maskLib();
    const target = maskSelection()[0]
      || (lib ? lib.findMask(state.masks, state.activeMaskId) : null)
      || (state.masks || [])[0]
      || null;
    if (target && lib) {
      state.global.mask = lib.geometryOf(target);
      state.global.enabled = true;
      syncMaskSessionBar();
    } else {
      exitMaskSession({ silent: true });
    }
  }

  function dropMask(maskId) {
    const lib = maskLib();
    if (!lib) return;
    const mask = lib.findMask(state.masks, maskId);
    if (!mask) return;
    if (!confirmMaskRemoval([mask])) return;
    const used = lib.stepsUsing(state.pipeline, maskId).length;
    state.masks = lib.removeMask(state.masks, state.pipeline, maskId);
    // Группы, в которых была удалённая маска, пересобираются без неё.
    const refreshed = lib.refreshGroups(state.masks, maskId);
    if (refreshed.removed.length) {
      for (const id of refreshed.removed) state.masks = lib.removeMask(state.masks, state.pipeline, id);
    }
    state.selectedMasks = (state.selectedMasks || []).filter((id) => lib.findMask(state.masks, id));
    if (!lib.findMask(state.masks, state.activeMaskId)) state.activeMaskId = null;
    resyncGlobalLimitAfterRemoval();
    syncMaskSessionFromSelection();
    pushHistory();
    refreshAfterPipeline();
    announce(used ? `Маска удалена, шагов освобождено: ${used}` : 'Маска удалена');
  }

  function dropActiveMask() {
    const mask = maskLib() ? maskLib().findMask(state.masks, state.activeMaskId) : null;
    if (!mask) return;
    dropMask(mask.id);
    if (window.DSPRO && window.DSPRO.renderMaskPage) window.DSPRO.renderMaskPage();
  }

  function duplicateMask(maskId) {
    const lib = maskLib();
    if (!lib) return null;
    const source = lib.findMask(state.masks, maskId == null ? state.activeMaskId : maskId);
    if (!source) return null;
    const copy = lib.createMask(state.masks, lib.geometryOf(source), `${source.name} (копия)`);
    state.masks = state.masks.concat([copy]);
    activateMask(copy.id, { mode: 'select' });
    pushHistory();
    refreshAfterPipeline();
    announce(`Создана копия: «${copy.name}»`);
    return copy;
  }

  function renameMask(maskId, nextName) {
    const lib = maskLib();
    if (!lib) return null;
    const entry = lib.findMask(state.masks, maskId == null ? state.activeMaskId : maskId);
    if (!entry) return null;
    const name = String(nextName != null ? nextName : (window.prompt(T('Название маски'), entry.name) ?? '')).trim();
    if (!name || name === entry.name) return entry;
    entry.name = name;
    pushHistory();
    refreshAfterPipeline();
    if (window.DSPRO && window.DSPRO.renderMaskPage) window.DSPRO.renderMaskPage();
    announce(`Маска переименована: «${name}»`);
    return entry;
  }

  /* Выделение масок: одна — эффект только в ней, несколько — их можно
   * объединить в одну маску и повесить на шаг. */
  function maskSelection() {
    const ids = Array.isArray(state.selectedMasks) ? state.selectedMasks : [];
    return ids
      .map((id) => maskLib().findMask(state.masks, id))
      .filter(Boolean);
  }

  function syncMaskOutlines() {
    // Правка выделенной маски двигает включённое ограничение, но не включает его.
    if (state.maskSession && state.global.enabled) {
      const lib = maskLib();
      const selected = lib ? maskSelection() : [];
      if (selected.length) {
        const target = selected.length === 1 ? selected[0] : lib.combineMasks(state.masks, state.selectedMasks);
        if (target) {
          state.global.mask = lib.geometryOf(target);
          syncMaskSessionBar();
        }
      }
    }
    if (!window.DSPRO || !window.DSPRO.setMaskOutlines) return;
    const show = state.page === 'mask' ? maskSelection() : [];
    window.DSPRO.setMaskOutlines(show);
  }

  function toggleMaskSelection(maskId, mode) {
    const id = Number(maskId);
    const current = Array.isArray(state.selectedMasks) ? state.selectedMasks.slice() : [];
    const has = current.includes(id);
    let next;
    if (mode === 'exclusive') {
      next = has && current.length === 1 ? [] : [id];
    } else if (mode === 'range' && state.maskPrimary != null) {
      const order = state.masks.map((mask) => mask.id);
      const from = order.indexOf(state.maskPrimary);
      const to = order.indexOf(id);
      if (from >= 0 && to >= 0) next = order.slice(Math.min(from, to), Math.max(from, to) + 1);
      else next = current.concat([id]);
    } else if (has) {
      next = current.filter((value) => value !== id);
    } else {
      next = current.concat([id]);
    }
    state.selectedMasks = next;
    if (mode !== 'range') state.maskPrimary = next.length ? id : null;
    else if (!next.includes(state.maskPrimary) && next.length) state.maskPrimary = next[0];
    syncMaskSessionFromSelection();
    renderMaskLibrary();
  }

  /* Открыть маску для правки: она становится единственной выделенной и
   * активной. Шаг pipeline, выбранный эффект и привязки не меняются. */
  function pickMask(maskId) {
    const lib = maskLib();
    const mask = lib ? lib.findMask(state.masks, maskId) : null;
    if (!mask) return null;
    state.selectedMasks = [mask.id];
    state.maskPrimary = mask.id;
    state.activeMaskId = mask.id;
    syncMaskSessionFromSelection();
    renderMaskLibrary();
    if (state.page !== 'mask') setPage('mask');
    else if (window.DSPRO && window.DSPRO.renderMaskPage) window.DSPRO.renderMaskPage();
    if (window.DSPRO && window.DSPRO.focusMask) window.DSPRO.focusMask(mask.id, { mode: 'select' });
    return mask;
  }

  function selectAllMasks() {
    state.selectedMasks = state.masks.map((mask) => mask.id);
    state.maskPrimary = state.selectedMasks.length ? state.selectedMasks[state.selectedMasks.length - 1] : null;
    syncMaskSessionFromSelection();
    renderMaskLibrary();
  }

  function clearMaskSelection() {
    state.selectedMasks = [];
    state.maskPrimary = null;
    syncMaskSessionFromSelection();
    renderMaskLibrary();
  }

  /* Удалить все выделенные маски одним действием и одной записью в истории. */
  function removeSelectedMasks() {
    const lib = maskLib();
    if (!lib) return;
    const selected = maskSelection();
    if (!selected.length) return;
    // Delete на странице «Маска» сносил маску одним нажатием — спрашиваем, если
    // она где-то используется.
    if (!confirmMaskRemoval(selected)) return;
    let freed = 0;
    for (const mask of selected) {
      freed += lib.stepsUsing(state.pipeline, mask.id).length;
      state.masks = lib.removeMask(state.masks, state.pipeline, mask.id);
    }
    for (const mask of selected) {
      const refreshed = lib.refreshGroups(state.masks, mask.id);
      for (const id of refreshed.removed) state.masks = lib.removeMask(state.masks, state.pipeline, id);
    }
    state.selectedMasks = [];
    state.maskPrimary = null;
    if (!lib.findMask(state.masks, state.activeMaskId)) state.activeMaskId = null;
    resyncGlobalLimitAfterRemoval();
    syncMaskSessionFromSelection();
    pushHistory();
    refreshAfterPipeline();
    announce(freed
      ? `Удалено масок: ${selected.length}, шагов освобождено: ${freed}`
      : `Удалено масок: ${selected.length}`);
  }

  /* Убрать одну исходную маску из объединённой; если частей не осталось —
   * союз удаляется вместе со ссылками на шагах. */
  function removeUnionSource(groupId, sourceId) {
    const lib = maskLib();
    if (!lib) return;
    const result = lib.removeSource(state.masks, groupId, sourceId);
    if (!result.ok) return;
    if (result.removed) {
      state.masks = lib.removeMask(state.masks, state.pipeline, groupId);
      state.selectedMasks = (state.selectedMasks || []).filter((id) => id !== groupId);
      if (state.maskPrimary === groupId) state.maskPrimary = null;
    } else {
      // Состав изменился в библиотеке — обновляем геометрию у шагов, которые
      // на союз ссылаются, иначе в карточке останется старая копия.
      const group = lib.findMask(state.masks, groupId);
      for (const step of lib.stepsUsing(state.pipeline, groupId)) {
        lib.assignToStep(step, group);
      }
    }
    pushHistory();
    refreshAfterPipeline();
    announce(result.removed ? 'Объединённая маска удалена: частей не осталось' : 'Часть убрана из объединённой маски');
  }

  /* Готовый союз для набора масок: тот же состав переиспользуем, а не плодим. */
  function unionForSelection(selected) {
    const lib = maskLib();
    const ids = selected.map((mask) => mask.id);
    const existing = lib.findGroupBySources(state.masks, ids);
    if (existing) return { mask: existing, reused: true };
    const mask = lib.combineMasks(state.masks, ids);
    state.masks.push(mask);
    return { mask, reused: false };
  }

  function assignSelectionToGlobal() {
    const lib = maskLib();
    if (!lib) return;
    const selected = maskSelection();
    if (!selected.length) return;
    const geom = selected.length === 1
      ? lib.geometryOf(selected[0])
      : lib.geometryOf(lib.combineMasks(state.masks, state.selectedMasks));
    if (!geom) return;
    state.global.mask = geom;
    state.global.enabled = true;
    state.maskSession = true;
    state.maskSessionOwnsGlobal = false;
    pushHistory();
    refreshAfterPipeline();
    if (window.DSPRO && window.DSPRO.renderMaskPage) window.DSPRO.renderMaskPage();
    announce(selected.length > 1
      ? `Объединённая маска (${selected.length}) назначена холсту`
      : `Маска «${selected[0].name}» назначена холсту`);
  }

  /* Объединить выделенные маски в одну: один эффект покрывает все области. */
  function combineSelectedMasks() {
    const lib = maskLib();
    const selected = maskSelection();
    if (!lib || selected.length < 2) {
      announce('Выделите две маски или больше', true);
      return null;
    }
    const built = unionForSelection(selected);
    const group = built.mask;
    state.selectedMasks = [group.id];
    state.maskPrimary = group.id;
    pushHistory();
    renderMaskLibrary();
    announce(built.reused
      ? `«${group.name}» уже собрана из этих масок`
      : `«${group.name}»: областей ${lib.partsOf(group).length}`);
    return group;
  }

  function combineMasksWithOp(op) {
    const lib = maskLib();
    const selected = maskSelection();
    if (!lib || selected.length < 2) {
      announce('Выделите две маски или больше', true);
      return null;
    }
    const mode = ['union', 'subtract', 'intersect', 'difference'].includes(op) ? op : 'union';
    if (mode === 'union') return combineSelectedMasks();
    const opLabels = { subtract: 'Вычитание', intersect: 'Пересечение', difference: 'Разница' };
    const group = lib.combineMasks(
      state.masks,
      selected.map((m) => m.id),
      `${opLabels[mode]} (${selected.length})`,
      mode
    );
    state.masks.push(group);
    state.selectedMasks = [group.id];
    state.maskPrimary = group.id;
    activateMask(group.id, { mode: 'select' });
    pushHistory();
    renderMaskLibrary();
    announce(`Создана маска «${group.name}» (${opLabels[mode]})`);
    return group;
  }

  /* Назначить шагу выделение: одна маска — только она, несколько — общая
   * объединённая маска. Так «один эффект на все маски» или «разные эффекты
   * на разные маски» — два разных пути, оба здесь. */
  function assignSelectionToStep() {
    const lib = maskLib();
    if (!lib) return;
    const step = currentStep();
    if (!step) {
      announce('Сначала выберите шаг стека');
      setPage('pipeline');
      return;
    }
    const selected = maskSelection();
    if (!selected.length) {
      announce('Выделите маску: одна — эффект только в ней, несколько — во всех');
      return;
    }
    let mask = selected[0];
    let reused = false;
    if (selected.length > 1) {
      const built = unionForSelection(selected);
      mask = built.mask;
      reused = built.reused;
      state.selectedMasks = [mask.id];
      state.maskPrimary = mask.id;
    }
    lib.assignToStep(step, mask);
    pushHistory();
    refreshAfterPipeline();
    if (selected.length > 1) {
      announce(reused
        ? `Шагу назначена уже собранная «${mask.name}»`
        : `Шагу назначена объединённая маска из ${selected.length} областей`);
    } else {
      announce(`Шагу назначена «${mask.name}»`);
    }
  }

  /* Миниатюра формы: 40×40, чтобы маску узнавать до щелчка. */
  function maskThumb(mask) {
    const size = 40;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const canvas = document.createElement('canvas');
    canvas.className = 'mask-lib-thumb';
    canvas.width = Math.round(size * ratio);
    canvas.height = Math.round(size * ratio);
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    const parts = window.DSA_MASKS ? window.DSA_MASKS.partsOf(mask) : [mask];
    const trace = (part) => {
      const x = Number(part.x) || 0;
      const y = Number(part.y) || 0;
      const w = Math.max(0.001, Number(part.w) || 0.001);
      const h = Math.max(0.001, Number(part.h) || 0.001);
      if (part.shape === 'poly' && Array.isArray(part.points) && part.points.length >= 3) {
        part.points.forEach((point, index) => {
          const px = Number(point[0]) * size;
          const py = Number(point[1]) * size;
          if (index === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
      } else if (part.shape === 'ellipse') {
        ctx.ellipse((x + w / 2) * size, (y + h / 2) * size, (w * size) / 2, (h * size) / 2, 0, 0, Math.PI * 2);
      } else {
        ctx.rect(x * size, y * size, Math.max(1, w * size), Math.max(1, h * size));
      }
    };
    ctx.fillStyle = 'rgba(166, 43, 88, 0.18)';
    parts.forEach((part) => {
      ctx.beginPath();
      trace(part);
      ctx.fill();
    });
    ctx.strokeStyle = 'rgba(166, 43, 88, 0.8)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    parts.forEach((part) => {
      ctx.beginPath();
      trace(part);
      ctx.stroke();
    });
    return canvas;
  }

  function renderMaskLibrary() {
    const host = $('#maskLibrary');
    if (!host || !maskLib()) return;
    ensureMaskLibrary();
    const lib = maskLib();
    if (!Array.isArray(state.selectedMasks)) state.selectedMasks = [];
    // Удалённые маски не должны оставаться ни в выделении, ни в правке.
    state.selectedMasks = state.selectedMasks.filter((id) => lib.findMask(state.masks, id));
    if (!lib.findMask(state.masks, state.activeMaskId)) state.activeMaskId = null;
    host.innerHTML = '';

    const title = document.createElement('div');
    title.className = 'mask-lib-head';
    title.innerHTML = `<b>Библиотека масок</b><span class="mask-lib-count">${state.masks.length}</span>`;
    const add = document.createElement('button');
    add.type = 'button';
    add.className = state.masks.length ? 'link-btn' : 'btn tiny accent';
    add.textContent = state.masks.length ? '+ Новая' : '+ Новая маска';
    add.title = 'Создать маску и сразу править её на холсте';
    add.addEventListener('click', () => addMask());
    title.appendChild(add);
    host.appendChild(title);

    const selected = maskSelection();
    const tools = document.createElement('div');
    tools.className = 'mask-lib-tools';
    const assign = document.createElement('button');
    assign.type = 'button';
    assign.className = 'btn tiny accent';
    assign.textContent = selected.length > 1 ? `Назначить шагу · объединить ${selected.length}` : 'Назначить шагу';
    assign.disabled = !selected.length;
    assign.title = selected.length > 1
      ? 'Объединить выделенные маски и назначить выбранному шагу'
      : 'Назначить выделенную маску выбранному шагу: эффект будет работать только в ней';
    assign.addEventListener('click', assignSelectionToStep);
    const assignGlobal = document.createElement('button');
    assignGlobal.type = 'button';
    assignGlobal.className = 'btn tiny';
    assignGlobal.textContent = selected.length > 1 ? `Назначить холсту (${selected.length})` : 'Назначить холсту';
    assignGlobal.disabled = !selected.length;
    assignGlobal.title = selected.length > 1
      ? 'Объединить выделенные маски и назначить маске холста'
      : 'Назначить выделенную маску маске холста (для всех эффектов)';
    assignGlobal.addEventListener('click', assignSelectionToGlobal);
    const merge = document.createElement('button');
    merge.type = 'button';
    merge.className = 'btn tiny';
    merge.textContent = selected.length > 1 ? `Объединить (${selected.length})` : 'Объединить';
    merge.disabled = selected.length < 2;
    merge.title = 'Собрать одну маску из выделенных областей';
    merge.addEventListener('click', combineSelectedMasks);
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'link-btn';
    clear.textContent = 'Снять';
    clear.disabled = !selected.length;
    clear.addEventListener('click', clearMaskSelection);
    const selectAll = document.createElement('button');
    selectAll.type = 'button';
    selectAll.className = 'link-btn';
    selectAll.textContent = 'Все';
    selectAll.title = 'Выделить все маски (Ctrl+A)';
    selectAll.disabled = !state.masks.length;
    selectAll.addEventListener('click', selectAllMasks);
    tools.append(assign, assignGlobal, merge, selectAll, clear);
    host.appendChild(tools);

    if (state.masks.length >= 2) {
      const boolBar = document.createElement('div');
      boolBar.className = 'mask-bool-bar';
      [
        ['subtract', 'Вычесть'],
        ['intersect', 'Пересечение'],
        ['difference', 'Разница (XOR)']
      ].forEach(([op, lbl]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn tiny';
        b.textContent = lbl;
        b.disabled = selected.length < 2;
        b.title = 'Применить булеву операцию к выделенным маскам';
        b.addEventListener('click', () => combineMasksWithOp(op));
        boolBar.appendChild(b);
      });
      host.appendChild(boolBar);
    }

    if (!state.masks.length) {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = 'Нажмите «+ Новая маска», затем выделите область на холсте.';
      host.appendChild(hint);
      syncMaskOutlines();
      return;
    }

    const hint = document.createElement('p');
    hint.className = 'hint mask-lib-hint';
    hint.textContent = selected.length > 1
      ? 'Выделено несколько масок: они подсвечены на холсте. «Назначить шагу» объединит их в одну, «Объединить» создаст отдельную объединённую маску.'
      : 'Щелчок открывает маску для правки; Ctrl — выделить несколько, Shift — диапазон. Правка и привязка к шагу независимы.';
    host.appendChild(hint);

    state.masks.forEach((mask) => {
      const isGroup = lib.isGroup(mask);
      const row = document.createElement('div');
      row.className = 'mask-lib-row';
      row.dataset.maskId = String(mask.id);
      if (state.selectedMasks.includes(mask.id)) row.classList.add('is-selected');
      if (state.activeMaskId === mask.id) row.classList.add('is-active');
      const geometry = lib.geometryOf(mask);
      const labels = { rect: 'рамка', ellipse: 'эллипс', poly: 'контур', group: 'объединённая' };
      const count = lib.stepsUsing(state.pipeline, mask.id).length;
      const assigned = state.pipeline.some((step) => step.uid === state.selected && step.maskId === mask.id);
      row.setAttribute('aria-current', String(assigned));
      const parts = isGroup ? lib.partsOf(mask).length : 0;

      const check = document.createElement('label');
      check.className = 'mask-lib-check';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = state.selectedMasks.includes(mask.id);
      box.setAttribute('aria-label', `Выделить маску «${mask.name}»`);
      // Флажок — только для групповых операций: активную маску он не меняет.
      box.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleMaskSelection(mask.id, 'toggle');
      });
      check.appendChild(box);
      row.appendChild(check);
      row.appendChild(maskThumb(mask));

      const text = document.createElement('span');
      text.className = 'mask-lib-text';
      const metaText = `${labels[geometry.shape] || geometry.shape}${isGroup ? ` · частей: ${parts}` : ''} · шагов: ${count}`;
      text.title = `${mask.name} · ${metaText}`;
      text.innerHTML = `
        <span class="mask-lib-name">${escapeHtml(mask.name)}${isGroup ? ' <b class="mask-lib-union">союз</b>' : ''}${assigned ? ' <b class="mask-lib-assigned">у шага</b>' : ''}</span>
        <span class="mask-lib-meta">${metaText}</span>`;
      // Щелчок по имени — правка этой маски; Ctrl/Shift — выделение группы.
      text.addEventListener('click', (event) => {
        if (event.ctrlKey || event.metaKey) {
          toggleMaskSelection(mask.id, 'toggle');
          return;
        }
        if (event.shiftKey) {
          toggleMaskSelection(mask.id, 'range');
          return;
        }
        pickMask(mask.id);
      });
      row.appendChild(text);

      const preview = document.createElement('button');
      preview.type = 'button';
      preview.className = 'icon-btn mask-lib-eye';
      preview.title = 'Показать на холсте';
      preview.setAttribute('aria-label', 'Показать маску на холсте');
      preview.textContent = '◎';
      preview.addEventListener('mouseenter', () => window.DSPRO && window.DSPRO.previewMask && window.DSPRO.previewMask(mask));
      preview.addEventListener('mouseleave', () => window.DSPRO && window.DSPRO.previewMask && window.DSPRO.previewMask(null));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'link-btn danger mask-lib-remove';
      remove.textContent = '✕';
      remove.title = isGroup ? 'Удалить объединённую маску' : 'Удалить маску';
      remove.addEventListener('click', (event) => {
        event.stopPropagation();
        dropMask(mask.id);
      });
      const acts = document.createElement('span');
      acts.className = 'mask-lib-acts';
      acts.append(preview, remove);
      row.appendChild(acts);
      host.appendChild(row);
    });
    syncMaskOutlines();
  }

  /* Параметры шага прямо под его строкой: чтобы не уходить на страницу
   * «Параметры» ради одного слайдера. Маска включается здесь же, а точная
   * настройка её формы остаётся на странице параметров. */
  function buildInlineParams(step, effect) {
    const body = document.createElement('div');
    body.className = 'pitem-body';
    const params = Array.isArray(effect.params) ? effect.params : [];
    if (!params.length) {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = 'У эффекта нет параметров.';
      body.appendChild(hint);
    }
    for (const param of params) {
      body.appendChild(renderParamRow(step, param));
    }

    const maskRow = document.createElement('label');
    maskRow.className = 'pitem-mask-row';
    const maskInput = document.createElement('input');
    maskInput.type = 'checkbox';
    maskInput.checked = Boolean(step.mask);
    maskInput.setAttribute('aria-label', 'Ограничить эффект этой маской');
    maskInput.addEventListener('change', () => {
      if (maskInput.checked) {
        const lib = maskLib();
        const existing = lib ? lib.findMask(state.masks, step.maskId) : null;
        // Выбранная в библиотеке маска: активная или основная, а не «первая».
        const chosen = lib ? lib.findMask(state.masks, state.activeMaskId || state.maskPrimary) : null;
        if (existing) {
          lib.assignToStep(step, existing);
        } else if (chosen) {
          lib.assignToStep(step, chosen);
        } else if (lib && state.masks.length) {
          // Маски есть, но ни одна не выбрана. Раньше сюда молча вешалась
          // первая — теперь просим выбрать явно.
          maskInput.checked = false;
          announce('Выберите маску в библиотеке масок — или создайте новую для этого шага', true);
          setPage('mask');
          return;
        } else {
          // Масок ещё нет: переключатель — явная команда, поэтому создаём
          // запись в библиотеке и сразу привязываем её к этому шагу.
          addMaskForStep(step);
          return;
        }
      } else {
        step.mask = null;
        step.maskId = null;
      }
      pushHistory();
      refreshAfterPipeline();
      if (window.DSPRO && window.DSPRO.drawOverlay) window.DSPRO.drawOverlay();
    });
    const maskTrack = document.createElement('span');
    maskTrack.className = 'switch-track';
    // Переключатель — отдельная «пилюля»: нельзя класть подпись внутрь .switch.
    const maskSwitch = document.createElement('span');
    maskSwitch.className = 'switch';
    maskSwitch.append(maskInput, maskTrack);
    const maskText = document.createElement('span');
    maskText.className = 'opt-label';
    maskText.textContent = 'Ограничить эффект этой маской';
    maskRow.append(maskSwitch, maskText);
    body.appendChild(maskRow);

    // Какая именно маска: список библиотеки плюс «＋ новая».
    const maskSelect = document.createElement('select');
    maskSelect.className = 'mask-select pitem-mask-select';
    maskSelect.setAttribute('aria-label', 'Маска шага');
    const none = document.createElement('option');
    none.value = '';
    none.textContent = 'Без маски';
    maskSelect.appendChild(none);
    state.masks.forEach((mask) => {
      const option = document.createElement('option');
      option.value = String(mask.id);
      option.textContent = mask.name;
      maskSelect.appendChild(option);
    });
    const create = document.createElement('option');
    create.value = '__new';
    create.textContent = '＋ новая маска';
    maskSelect.appendChild(create);
    maskSelect.value = step.maskId ? String(step.maskId) : '';
    maskSelect.disabled = !maskSelect.options.length;
    maskSelect.addEventListener('change', () => {
      if (maskSelect.value === '__new') {
        addMaskForStep(step);
        return;
      }
      assignMaskToStep(maskSelect.value === '' ? null : Number(maskSelect.value));
    });
    body.appendChild(maskSelect);

    const actions = document.createElement('div');
    actions.className = 'pitem-body-acts';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'paltool';
    open.textContent = 'Все параметры';
    open.title = 'Открыть шаг на странице параметров';
    open.addEventListener('click', () => {
      selectStep(step.uid);
      setPage('params');
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'paltool';
    close.textContent = 'Свернуть';
    close.addEventListener('click', () => {
      state.expandedStep = null;
      renderPipelineList();
    });
    actions.append(open, close);
    body.appendChild(actions);
    return body;
  }

  function toggleStepInline(uidValue) {
    state.expandedStep = state.expandedStep === uidValue ? null : uidValue;
    state.selected = uidValue;
    renderPipelineList();
    renderParams();
    updateActions();
  }

  /* Подпись шага: двойной щелчок по названию или пункт меню «Переименовать».
   * Подпись хранится в шаге как `label` (расширение веб-версии, desktop её
   * игнорирует) и переживает сохранение проекта. */
  function beginStepRename(step, item) {
    if (!step || !item) return;
    const nameNode = item.querySelector('.pitem-text b');
    if (!nameNode || nameNode.dataset.editing) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'pitem-rename';
    input.maxLength = 60;
    input.value = step.label || (A.effects[step.effect] ? A.effects[step.effect].name : '');
    input.setAttribute('aria-label', 'Название шага');
    nameNode.dataset.editing = '1';
    nameNode.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const commit = (save) => {
      if (done) return;
      done = true;
      const value = input.value.replace(/\s+/g, ' ').trim().slice(0, 60);
      const fallback = A.effects[step.effect] ? A.effects[step.effect].name : '';
      if (save) {
        if (value && value !== fallback) step.label = value;
        else delete step.label;
        pushHistory();
      }
      refreshAfterPipeline();
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        commit(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        commit(false);
      }
    });
    input.addEventListener('blur', () => commit(true));
    input.addEventListener('click', (event) => event.stopPropagation());
  }

  function renderStepNode(step, index, siblings, depth) {
    const isGroup = step.kind === 'group' || (Array.isArray(step.children) && !step.effect);
    const effect = isGroup ? null : A.effects[step.effect];
    const title = isGroup
      ? (step.name || `Группа ${index + 1}`)
      : (step.label || (effect ? effect.name : step.effect));
    const item = document.createElement('div');
    item.className = `pitem${isGroup ? ' pitem-group' : ''}${step.kind === 'adjustment' ? ' pitem-adj' : ''}`;
    item.dataset.uid = String(step.uid);
    item.setAttribute('aria-current', String(step.uid === state.selected));
    if (step.enabled === false) item.style.opacity = '.55';
    const enabled = step.enabled !== false;
    const badges = [];
    if (isGroup) badges.push(`<span class="pitem-badge">${(step.children || []).length} сл.</span>`);
    if (step.kind === 'adjustment') badges.push('<span class="pitem-badge pitem-badge-adj">коррекция</span>');
    if (step.mask) badges.push('<span class="pitem-badge" title="Маска шага">маска</span>');
    if (state.global && state.global.enabled && state.global.mask) {
      badges.push('<span class="pitem-badge pitem-badge-global" title="Шаг работает только внутри маски холста">общая</span>');
    }
    if (step.opacity != null && step.opacity < 0.999) badges.push(`<span class="pitem-badge">${Math.round(step.opacity * 100)}%</span>`);
    if (step.blend && step.blend !== 'normal') {
      const mode = (A.blendModes || []).find(([key]) => key === step.blend);
      badges.push(`<span class="pitem-badge">${escapeHtml(mode ? mode[1] : step.blend)}</span>`);
    }
    const groupsInRoot = (state.pipeline || []).filter((s) => s && (s.kind === 'group' || Array.isArray(s.children)) && s.uid !== step.uid);
    const groupItemsHtml = [
      depth > 0 ? '<button type="button" role="menuitem" data-action="out-of-group">Вынести из группы</button>' : '',
      !isGroup && depth < 3 && groupsInRoot.length
        ? groupsInRoot.slice(0, 4).map((g) => `<button type="button" role="menuitem" data-action="into-group" data-group-uid="${g.uid}">В «${escapeHtml(g.name || 'Группа')}»</button>`).join('')
        : '',
      isGroup ? '<button type="button" role="menuitem" data-action="ungroup">Разгруппировать</button>' : ''
    ].filter(Boolean).join('');

    const subText = isGroup
      ? `Группа · ${(step.children || []).length} сл.`
      : (step.label ? `${effect ? effect.name : step.effect} · ${step.effect}` : step.effect);
    const collapseBtn = isGroup
      ? `<button class="pitem-group-toggle" type="button" data-action="collapse" aria-expanded="${!step.collapsed}" title="${step.collapsed ? 'Развернуть группу' : 'Свернуть группу'}">${step.collapsed ? '▸' : '▾'}</button>`
      : '';
    item.draggable = true;
    item.innerHTML = `
      <div class="pitem-top">
        <span class="pitem-drag" title="Перетащите для изменения порядка" aria-hidden="true">⋮⋮</span>
        ${collapseBtn}
        <button class="pitem-main" type="button" data-action="select" title="${isGroup ? 'Настроить группу' : 'Настроить шаг'}">
          <span class="pitem-idx">${index + 1}</span>
          <span class="pitem-text"><b>${escapeHtml(title)}</b><span>${escapeHtml(subText)}</span></span>
          <span class="pitem-badges">${badges.join('')}</span>
        </button>
        <div class="pitem-acts">
          <button class="icon-btn" type="button" data-action="toggle" aria-pressed="${enabled}" title="${enabled ? 'Выключить' : 'Включить'}" aria-label="${enabled ? 'Выключить' : 'Включить'}">${svgIcon(enabled ? 'eye' : 'eyeOff')}</button>
          <button class="icon-btn danger pitem-quick-del" type="button" data-action="remove" title="Удалить" aria-label="Удалить">${svgIcon('trash')}</button>
          <div class="pitem-menu-wrap">
            <button class="icon-btn" type="button" data-action="menu" aria-expanded="false" aria-haspopup="menu" title="Ещё действия" aria-label="Ещё действия">⋯</button>
            <div class="pitem-menu" role="menu" hidden>
              <button type="button" role="menuitem" data-action="up" ${index === 0 ? 'disabled' : ''}>Выше</button>
              <button type="button" role="menuitem" data-action="down" ${index === siblings.length - 1 ? 'disabled' : ''}>Ниже</button>
              <button type="button" role="menuitem" data-action="duplicate">Дублировать</button>
              <button type="button" role="menuitem" data-action="rename">Переименовать</button>
              ${groupItemsHtml}
            </div>
          </div>
        </div>
      </div>`;

    const expanded = !isGroup && !state.inspectorMode && state.expandedStep === step.uid;
    if (expanded) item.classList.add('expanded');
    const mainButton = item.querySelector('[data-action="select"]');
    if (mainButton) mainButton.setAttribute('aria-expanded', String(expanded));
    if (expanded && effect) {
      item.appendChild(buildInlineParams(step, effect));
    }

    if (isGroup) {
      const box = document.createElement('div');
      box.className = 'pitem-children';
      if (step.collapsed) box.hidden = true;
      (step.children || []).forEach((child, cIdx) => {
        box.appendChild(renderStepNode(child, cIdx, step.children, depth + 1));
      });
      item.appendChild(box);
    }

    item.addEventListener('dragstart', (event) => {
      event.stopPropagation();
      item.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(step.uid));
      }
    });
    item.addEventListener('dragend', () => {
      item.classList.remove('is-dragging');
      $('#pipelineList')?.querySelectorAll('.pitem.drag-over').forEach((node) => node.classList.remove('drag-over'));
    });
    item.addEventListener('dragover', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      if (!item.classList.contains('is-dragging')) item.classList.add('drag-over');
    });
    item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
    item.addEventListener('drop', (event) => {
      event.preventDefault();
      event.stopPropagation();
      item.classList.remove('drag-over');
      const fromUid = event.dataTransfer ? Number(event.dataTransfer.getData('text/plain')) : NaN;
      if (!fromUid || fromUid === step.uid) return;
      const fromLoc = findStepLocation(fromUid);
      const toLoc = findStepLocation(step.uid);
      if (!fromLoc || !toLoc) return;
      // Запрет вложения группы саму в себя.
      if (findStepLocation(step.uid, fromLoc.step.children || [])) return;
      const [moved] = fromLoc.list.splice(fromLoc.index, 1);
      if (isGroup && depth < 3) {
        if (!Array.isArray(step.children)) step.children = [];
        step.children.push(moved);
        step.collapsed = false;
      } else {
        const insertIdx = toLoc.list.findIndex((entry) => entry.uid === step.uid);
        toLoc.list.splice(insertIdx < 0 ? toLoc.list.length : insertIdx, 0, moved);
      }
      pushHistory();
      refreshAfterPipeline();
    });
    item.addEventListener('mouseenter', () => {
      if (window.DSPRO && window.DSPRO.previewMask) window.DSPRO.previewMask(step.mask || null);
    });
    item.addEventListener('mouseleave', () => {
      if (window.DSPRO && window.DSPRO.previewMask) window.DSPRO.previewMask(null);
    });
    const nameButton = item.querySelector('.pitem-text b');
    if (nameButton) {
      nameButton.title = 'Двойной щелчок — переименовать';
      nameButton.addEventListener('dblclick', (event) => {
        event.stopPropagation();
        beginStepRename(step, item);
      });
    }
    return item;
  }

  function renderPipelineList() {
    const list = $('#pipelineList');
    if (!list) return;
    list.innerHTML = '';
    if (!state.pipeline.length) {
      list.innerHTML = '<p class="hint">Стек пуст. Добавьте эффект в библиотеке — шаги применяются сверху вниз.</p>';
      return;
    }
    state.pipeline.forEach((step, index) => {
      list.appendChild(renderStepNode(step, index, state.pipeline, 0));
    });
  }

  function refreshAfterPipeline() {
    ensureMaskLibrary();
    syncMasksFromStep();
    renderMaskLibrary();
    renderPipelineList();
    renderParams();
    updateActions();
    refreshPresetState();
    if (window.DSPRO && window.DSPRO.renderMaskPage) window.DSPRO.renderMaskPage();
    scheduleRender('commit');
  }

  function removeStep(uidValue) {
    const loc = findStepLocation(uidValue);
    if (!loc) return false;
    const [removed] = loc.list.splice(loc.index, 1);
    if (state.selected === uidValue) {
      const next = loc.list[Math.min(loc.index, loc.list.length - 1)] || state.pipeline[0] || null;
      state.selected = next ? next.uid : null;
    }
    pushHistory();
    refreshAfterPipeline();
    const effect = removed.effect ? A.effects[removed.effect] : null;
    const label = removed.kind === 'group' ? (removed.name || 'Группа') : (effect ? effect.name : removed.effect);
    announce(`Удалено: ${label}`, false, {
      label: 'Вернуть',
      run: undo
    });
    if (!state.pipeline.length) setPage('library');
    return true;
  }

  function addGroup(name) {
    const group = makeGroupStep(name);
    state.pipeline.push(group);
    state.selected = group.uid;
    pushHistory();
    refreshAfterPipeline();
    if (!state.inspectorMode) setPage('params');
    announce(`Создана группа «${group.name}»`);
    return group;
  }

  function addAdjustment(effectId) {
    const targetId = A.effects[effectId] ? effectId : 'color.tone';
    if (!A.effects[targetId]) return null;
    const step = makeStep(targetId, null);
    step.kind = 'adjustment';
    step.label = `Коррекция · ${A.effects[targetId].name}`;
    state.pipeline.push(step);
    state.selected = step.uid;
    pushHistory();
    refreshAfterPipeline();
    if (!state.inspectorMode) setPage('params');
    announce(`Добавлен корректирующий слой: ${A.effects[targetId].name}`);
    return step;
  }

  function ungroupStep(uidValue) {
    const loc = findStepLocation(uidValue);
    if (!loc || loc.step.kind !== 'group') return false;
    const children = Array.isArray(loc.step.children) ? loc.step.children : [];
    loc.list.splice(loc.index, 1, ...children);
    state.selected = children[0] ? children[0].uid : (state.pipeline[0] ? state.pipeline[0].uid : null);
    pushHistory();
    refreshAfterPipeline();
    announce('Группа расформирована, слои сохранены');
    return true;
  }

  function moveStepToGroup(stepUid, groupUid) {
    const fromLoc = findStepLocation(stepUid);
    const toLoc = findStepLocation(groupUid);
    if (!fromLoc || !toLoc || toLoc.step.kind !== 'group') return false;
    if (fromLoc.step.uid === toLoc.step.uid) return false;
    if (findStepLocation(groupUid, fromLoc.step.children || [])) return false;
    const [moved] = fromLoc.list.splice(fromLoc.index, 1);
    if (!Array.isArray(toLoc.step.children)) toLoc.step.children = [];
    toLoc.step.children.push(moved);
    toLoc.step.collapsed = false;
    pushHistory();
    refreshAfterPipeline();
    return true;
  }

  function autoOpenInspectorForSelection() {
    if (!isMediumDesktop() || state.inspectorPinned) return;
    if (state.inspectorHidden) {
      state.inspectorHidden = false;
      state.inspectorUserClosed = false;
      syncInspector();
    }
  }

  function selectStep(uidValue) {
    const changed = state.selected !== uidValue;
    state.selected = uidValue;
    renderPipelineList();
    renderParams();
    updateActions();
    if (uidValue != null && changed) autoOpenInspectorForSelection();
  }

  function addEffect(id) {
    if (!A.effects[id]) return;
    const step = makeStep(id, null);
    state.pipeline.push(step);
    state.selected = step.uid;
    pushHistory();
    refreshAfterPipeline();
    autoOpenInspectorForSelection();
    // На широком экране параметры и так в инспекторе — не уходим с библиотеки.
    if (!state.inspectorMode) setPage('params');
    if (window.DSPRO && window.DSPRO.addRecentEffect) window.DSPRO.addRecentEffect(id);
    announce(`Добавлен шаг: ${A.effects[id].name}`, false, {
      label: 'Отменить',
      run: undo
    });
  }

  function clearPipeline(silent) {
    state.pipeline = [];
    state.selected = null;
    pushHistory();
    refreshAfterPipeline();
    if (!silent) announce('Стек очищен');
  }

  /* ---------------------------------------------------------------- пресеты */
  /* Единый источник: встроенные PRESETS + свои записи из localStorage. Оба
   * набора приводятся к канону `raw` моделью presets-model.js, поэтому список,
   * галерея, паки и сохранение Pipeline говорят на одном языке. */
  const presetModel = () => window.DSA_PRESETS_MODEL;

  function readPresetStore() {
    const store = window.DSSTORE;
    const saved = store && store.readJson ? store.readJson('presets.custom', {}) : {};
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  }

  function loadCustomPresets() {
    const model = presetModel();
    if (!model) return {};
    return model.normalizeMap(readPresetStore(), { custom: true }).presets;
  }

  function persistCustomPresets(map) {
    const store = window.DSSTORE;
    if (!store || !store.writeJson) return false;
    try {
      return store.writeJson('presets.custom', map) !== false;
    } catch (error) {
      return false;
    }
  }

  /* Однократная миграция старых записей: без неё запись только с `steps`
   * ломала отрисовку, а запись только с `raw` теряла подпись в списке. */
  function migrateCustomPresets() {
    const model = presetModel();
    if (!model) return {};
    const result = model.normalizeMap(readPresetStore(), { custom: true });
    if (result.migrated.length || result.dropped.length) persistCustomPresets(result.presets);
    return result.presets;
  }

  function customPresetId(key) {
    return String(key == null ? '' : key).replace(/^custom:/, '');
  }

  function getCustomPresets() {
    return loadCustomPresets();
  }

  function saveCustomPresetsMap(map) {
    return persistCustomPresets(map || {});
  }

  function addCustomPreset(entry) {
    const model = presetModel();
    if (!model) throw new Error('модуль пресетов не загружен');
    const stored = model.toStored(entry);
    if (!stored) throw new Error('В пресете нет ни одного шага');
    const map = loadCustomPresets();
    const id = model.makeId(stored.label);
    map[id] = stored;
    if (!persistCustomPresets(map)) throw new Error('Хранилище недоступно: пресет не сохранился');
    refreshPresetsUi();
    return id;
  }

  function updateCustomPreset(id, patch) {
    const model = presetModel();
    const map = loadCustomPresets();
    const current = map[id];
    if (!model || !current) return false;
    const next = model.toStored(Object.assign({}, current, patch));
    if (!next) return false;
    map[id] = next;
    if (!persistCustomPresets(map)) return false;
    refreshPresetsUi();
    return true;
  }

  function removeCustomPreset(id) {
    const map = loadCustomPresets();
    if (!map[id]) return false;
    const label = map[id].label;
    delete map[id];
    if (!persistCustomPresets(map)) return false;
    const favorites = loadPresetFavorites();
    favorites.delete('custom:' + id);
    storeFavorites(favorites);
    refreshPresetsUi();
    return label;
  }

  function refreshPresetsUi() {
    renderPresets();
    if (state.libraryMode === 'presets') {
      state.gallerySignature = '';
      renderPresetGallery();
    }
  }

  function loadPresetFavorites() {
    const store = window.DSSTORE;
    const saved = store && store.readJson ? store.readJson('favorites.presets', []) : [];
    const custom = loadCustomPresets();
    const favorites = new Set();
    (Array.isArray(saved) ? saved : []).forEach((key) => {
      const raw = String(key || '');
      if (PRESETS[raw]) {
        favorites.add(raw);
        return;
      }
      const id = customPresetId(raw);
      if (custom[id]) favorites.add('custom:' + id);
    });
    return favorites;
  }

  function storeFavorites(favorites) {
    const store = window.DSSTORE;
    if (store && store.writeJson) store.writeJson('favorites.presets', Array.from(favorites));
  }

  function togglePresetFavorite(key) {
    const favorites = loadPresetFavorites();
    if (favorites.has(key)) favorites.delete(key);
    else favorites.add(key);
    storeFavorites(favorites);
    refreshPresetsUi();
  }

  function allPresets() {
    const model = presetModel();
    const merged = {};
    if (!model) return merged;
    Object.entries(PRESETS).forEach(([key, preset]) => {
      const normalized = model.normalizePreset(preset, { custom: false });
      if (normalized) {
        normalized.custom = false;
        merged[key] = normalized;
      }
    });
    Object.entries(loadCustomPresets()).forEach(([id, preset]) => {
      merged['custom:' + id] = preset;
    });
    return merged;
  }

  function saveCurrentAsPreset(name, category) {
    if (!state.pipeline.length) {
      announce('Сначала добавьте хотя бы один эффект в стек', true);
      return false;
    }
    if (name == null && window.DSPRO && window.DSPRO.openPresetDialog) {
      window.DSPRO.openPresetDialog();
      return false;
    }
    const label = String(name == null ? window.prompt(T('Название пресета'), T('Мой пресет')) : name || '').trim();
    if (!label) return false;
    try {
      addCustomPreset({
        label,
        category: category || 'Мои пресеты',
        raw: serializePipeline(),
        global_mask: serializeGlobalMask()
      });
      announce(`Пресет сохранён: «${label}»`);
      return true;
    } catch (error) {
      announce(`Не удалось сохранить пресет: ${error.message}`, true);
      return false;
    }
  }

  function renameCustomPreset(key) {
    const id = customPresetId(key);
    const current = loadCustomPresets()[id];
    if (!current) return;
    const name = String(window.prompt(T('Новое название пресета'), current.label) ?? '').trim();
    if (!name || name === current.label) return;
    if (updateCustomPreset(id, { label: name })) announce(`Пресет переименован: «${name}»`);
    else announce('Не удалось переименовать пресет: хранилище недоступно', true);
  }

  function deleteCustomPreset(key) {
    const id = customPresetId(key);
    const current = loadCustomPresets()[id];
    if (!current) return;
    if (typeof window.confirm === 'function' && !window.confirm(T(`Удалить пресет «${current.label}»?`))) return;
    const label = removeCustomPreset(id);
    if (label) announce(`Пресет удалён: «${label}»`);
    else announce('Не удалось удалить пресет: хранилище недоступно', true);
  }

  function applyPreset(key, silent) {
    const preset = allPresets()[key];
    if (!preset) return;
    const lib = maskLib();
    // Пресет заменяет стек целиком. Пока он пуст или совпадает с пресетом,
    // спрашивать не о чем; иначе — подтверждение, как у любого разрушающего
    // действия. Галерея (silent) показывает пресеты подряд и не спрашивает.
    const hadSteps = state.pipeline.length;
    const samePipeline = hadSteps > 0 && presetSignature(preset) === pipelineSignature();
    if (!silent && hadSteps && !samePipeline) {
      const question = `Заменить ${stepsLabel(hadSteps)} на пресет «${preset.label}»? Прежние шаги вернёт кнопка «Вернуть» внизу.`;
      if (typeof window.confirm === 'function' && !window.confirm(T(question))) return;
    }
    state.pipeline = preset.raw.map((entry) => {
      const created = makeStep(entry.effect, Object.assign({}, entry.params));
      created.enabled = entry.enabled !== false;
      created.opacity = entry.opacity == null ? 1 : entry.opacity;
      created.blend = entry.blend || 'normal';
      created.mask = entry.mask
        ? (lib ? lib.geometryOf(entry.mask) : Object.assign({}, entry.mask))
        : null;
      created.maskId = entry.maskId == null ? null : entry.maskId;
      return created;
    });
    state.selected = state.pipeline.length ? state.pipeline[0].uid : null;
    // Пресет задаёт и маску холста: иначе после встроенного пресета оставалась
    // маска предыдущего пользовательского.
    const global = preset.global_mask || null;
    state.global.enabled = Boolean(global && global.enabled !== false);
    state.global.mask = global ? Object.assign({}, global) : null;
    if (state.global.mask) delete state.global.mask.enabled;
    pushHistory();
    refreshAfterPipeline();
    if (!silent) {
      setPage('params');
      // Возврат — как у удаления шага: в истории лежит снимок до замены.
      announce(`Пресет: ${preset.label}`, false, hadSteps && !samePipeline
        ? { label: 'Вернуть', run: undo }
        : undefined);
    }
  }

  function presetSignature(preset) {
    const model = presetModel();
    if (model) return model.signature(preset, (effect, params) => A.normalizeParams(effect, params));
    return JSON.stringify(preset.raw || preset.steps || []);
  }

  function pipelineSignature() {
    // normalizePreset() отбрасывает запись без label, поэтому подпись pipeline
    // строится с техническим именем: иначе она всегда пустая и активный
    // пресет не находится ни в списке, ни в галерее.
    return presetSignature({ label: 'pipeline', raw: serializePipeline() });
  }

  function activePresetKey() {
    const signature = pipelineSignature();
    if (!state.pipeline.length) return null;
    return Object.keys(allPresets()).find((key) => presetSignature(allPresets()[key]) === signature) || null;
  }

  function presetColors(preset) {
    const model = presetModel();
    const normalized = model ? model.normalizePreset(preset, { custom: true }) : null;
    if (!normalized) return ['#888888'];
    const steps = normalized.raw
      .filter((entry) => A.effects[entry.effect])
      .map((entry) => ({ effect: entry.effect, params: A.normalizeParams(entry.effect, entry.params) }));
    if (!steps.length) return ['#888888'];
    const paletteStep = steps.find((entry) => entry.params.palette && A.palettes[entry.params.palette]);
    if (paletteStep) return A.palettes[paletteStep.params.palette].slice(0, 6);
    const colorStep = steps.find((entry) => (A.effects[entry.effect].params || []).some((param) => param.type === 'color'));
    if (colorStep) {
      const colors = A.effects[colorStep.effect].params
        .filter((param) => param.type === 'color')
        .map((param) => colorStep.params[param.key]);
      if (colors.length) return colors.slice(0, 6);
    }
    return [categoryColor(A.effects[steps[0].effect].category)];
  }

  /* ------------------------------------------------------- галерея пресетов */
  /* Каждый пресет считается на кадре пользователя: берём копию источника,
   * обрезаем по центру под пропорции плитки и прогоняем pipeline. Плитки
   * рисуются порциями по кадрам, чтобы интерфейс не замирал. */
  function gallerySource() {
    if (!window.DSA_GALLERY) return null;
    const source = state.sourceCanvas;
    if (!source) return null;
    const size = window.DSA_GALLERY.tileSize(source.width, source.height, 2);
    const rect = window.DSA_GALLERY.cropRect(source.width, source.height, size.width, size.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, size.width, size.height);
    return { width: size.width, height: size.height, data: context.getImageData(0, 0, size.width, size.height).data };
  }

  function gallerySteps(preset) {
    const model = presetModel();
    const normalized = model ? model.normalizePreset(preset, { custom: true }) : null;
    if (!normalized) return [];
    return normalized.raw.filter((entry) => entry.enabled !== false).map((entry) => ({
      effect: entry.effect,
      params: Object.assign({}, entry.params),
      enabled: true,
      opacity: entry.opacity,
      blend: entry.blend,
      mask: entry.mask
    }));
  }

  function renderPresetCategories(host, presets, favorites) {
    if (!host) return;
    const model = presetModel();
    const categories = model ? model.categories(presets) : [];
    host.innerHTML =
      '<button type="button" class="chip" data-category="all" aria-pressed="true">Все</button>' +
      '<button type="button" class="chip" data-favorites="1" aria-pressed="false">★ Избранное</button>' +
      categories.map((name) => `<button type="button" class="chip" data-category="${escapeHtml(name)}" aria-pressed="false">${escapeHtml(name)}</button>`).join('');
    if (host.dataset.wired) return;
    host.dataset.wired = '1';
    host.addEventListener('click', (event) => {
      const favoritesChip = event.target.closest('[data-favorites]');
      if (favoritesChip) {
        state.presetFavoritesOnly = !state.presetFavoritesOnly;
        state.presetCategory = 'all';
        state.gallerySignature = '';
        renderPresetGallery();
        return;
      }
      const button = event.target.closest('[data-category]');
      if (!button) return;
      state.presetCategory = button.dataset.category;
      state.presetFavoritesOnly = false;
      state.gallerySignature = '';
      renderPresetGallery();
    });
  }

  function renderPresetGallery() {
    const grid = $('#presetGrid');
    if (!grid || !window.DSA_GALLERY) {
      updateLibraryCounter(null);
      return;
    }
    const categoriesHost = $('#presetCategories');
    const source = gallerySource();
    const combined = allPresets();
    const favorites = loadPresetFavorites();
    const items = presetModel()
      ? presetModel().filterPresets(combined, {
        query: state.presetQuery || '',
        category: state.presetCategory || 'all',
        favorites,
        favoritesOnly: Boolean(state.presetFavoritesOnly)
      })
      : [];
    renderPresetCategories(categoriesHost, combined, favorites);
    updateLibraryCounter(items.length);
    if (categoriesHost) {
      categoriesHost.querySelectorAll('[data-category]').forEach((chip) => {
        chip.setAttribute('aria-pressed', String(chip.dataset.category === (state.presetCategory || 'all')));
      });
      const favChip = categoriesHost.querySelector('[data-favorites]');
      if (favChip) favChip.setAttribute('aria-pressed', String(Boolean(state.presetFavoritesOnly)));
    }

    grid.innerHTML = '';
    if (!source) {
      grid.innerHTML = '<p class="hint">Откройте изображение — пресеты покажутся на вашем кадре.</p>';
      return;
    }
    if (!items.length) {
      grid.innerHTML = '<p class="hint">Пресеты не найдены.</p>';
      return;
    }

    const active = activePresetKey();
    const tiles = items.map((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'preset-tile';
      // Не data-preset: на документе есть делегированный обработчик [data-preset],
      // который применяет пресет с переходом на «Параметры» — из галереи это лишнее.
      button.dataset.galleryPreset = item.key;
      button.setAttribute('aria-pressed', String(item.key === active));
      button.title = `${item.label} — ${item.steps} шаг(ов)${item.favorite ? ' · избранный' : ''}`;
      const canvas = document.createElement('canvas');
      canvas.width = source.width;
      canvas.height = source.height;
      const name = document.createElement('span');
      name.className = 'preset-tile-name';
      name.textContent = (item.favorite ? '★ ' : '') + item.label;
      const meta = document.createElement('span');
      meta.className = 'preset-tile-meta';
      meta.textContent = `${item.category || 'Без категории'} · ${item.steps} шаг(ов)`;
      button.append(canvas, name, meta);
      button.addEventListener('click', () => {
        // Из галереи не уходим на «Параметры»: хочется сравнивать пресеты подряд.
        applyPreset(item.key, true);
        announce(`Пресет: ${(combined[item.key] || {}).label || item.label}`, false, { label: 'Вернуть', run: undo });
        renderPresetGallery();
      });
      grid.appendChild(button);
      return { button, canvas, key: item.key };
    });

    // Порциями по 3 плитки за кадр: даже 64 плитки на слабом телефоне не
    // должны замораживать интерфейс.
    const signature = `${state.sourceSeq || 0}|${source.width}x${source.height}|${state.presetCategory}|${state.presetFavoritesOnly ? 'fav' : ''}|${state.presetQuery}`;
    let index = 0;
    const step = () => {
      if (state.gallerySignature !== signature) return;
      const until = Math.min(index + 3, tiles.length);
      for (; index < until; index += 1) {
        const tile = tiles[index];
        const preset = combined[tile.key];
        let result = null;
        try {
          result = preset ? A.applyPipeline(source, gallerySteps(preset), { scale: 1 }) : null;
        } catch (error) {
          result = null;
        }
        const context = tile.canvas.getContext('2d');
        if (result) {
          context.putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
        } else {
          context.fillStyle = '#eee';
          context.fillRect(0, 0, tile.canvas.width, tile.canvas.height);
        }
      }
      if (index < tiles.length) window.requestAnimationFrame(step);
    };
    state.gallerySignature = signature;
    window.requestAnimationFrame(step);
  }

  function setLibraryMode(mode) {
    const next = mode === 'presets' ? 'presets' : 'effects';
    state.libraryMode = next;
    const buttons = $$('#libraryMode [data-mode]');
    buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === next)));
    const filters = $('#libraryFilters');
    if (filters) filters.hidden = next === 'presets';
    const categories = $('#presetCategories');
    if (categories) categories.hidden = next !== 'presets';
    const grid = $('#presetGrid');
    if (grid) grid.hidden = next !== 'presets';
    const list = $('#libraryList');
    if (list) list.hidden = next === 'presets';
    const preview = $('#libraryPreview');
    if (preview && next === 'presets') {
      unpinLibraryPreview();
      preview.hidden = true;
    }
    const search = $('#searchInput');
    if (search) {
      search.placeholder = next === 'presets'
        ? 'Поиск пресета по имени, категории и эффекту'
        : 'Поиск по имени, описанию и категории';
      // Плейсхолдер выставляется кодом, а не разметкой: переводим его вручную,
      // иначе в английском интерфейсе остаётся русская подсказка.
      if (window.DS_I18N && typeof window.DS_I18N.text === 'function') {
        search.placeholder = window.DS_I18N.text(search.placeholder);
      }
      if (next === 'presets') search.value = state.presetQuery || '';
      else search.value = state.libraryQuery || '';
    }
    // Список эффектов перерисовывается тем же фильтром, что стоит в поиске:
    // счётчик и содержимое не расходятся после возврата из пресетов.
    if (next === 'presets') renderPresetGallery();
    else renderLibrary();
  }

  function renderPresets() {
    const active = activePresetKey();
    const combined = allPresets();
    const favorites = loadPresetFavorites();
    const model = presetModel();
    const host = $('#presetListSide');
    if (!host) return;
    host.hidden = false;
    host.innerHTML = '';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn tiny accent';
    saveBtn.style.marginBottom = '8px';
    saveBtn.style.width = '100%';
    saveBtn.textContent = '+ Сохранить текущий стек как пресет';
    saveBtn.addEventListener('click', () => saveCurrentAsPreset());
    host.appendChild(saveBtn);

    const entries = model
      ? model.filterPresets(combined, { query: state.presetQuery || '', favorites }).sort((a, b) => {
        if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
        if (a.custom !== b.custom) return a.custom ? -1 : 1;
        return 0;
      })
      : [];

    entries.forEach((entry) => {
      const key = entry.key;
      const preset = combined[key];
      const wrap = document.createElement('div');
      wrap.className = 'preset-item';
      wrap.style.display = 'flex';
      wrap.style.alignItems = 'center';
      wrap.style.gap = '4px';

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'preset';
      button.style.flex = '1';
      button.dataset.preset = key;
      button.setAttribute('aria-pressed', String(key === active));
      const colors = presetColors(preset).slice(0, 5).map((color) => `<i style="background:${escapeHtml(color)}"></i>`).join('');
      button.innerHTML = `
        <span class="preset-text">
          <span class="preset-name">${escapeHtml(preset.label)}</span>
          <span class="preset-steps">${escapeHtml(preset.category || 'Без категории')} · ${stepsLabel(entry.steps)}</span>
        </span>
        <span class="swatches">${colors}</span>`;

      const star = document.createElement('button');
      star.type = 'button';
      star.className = 'btn tiny ghost';
      star.title = entry.favorite ? 'Убрать из избранного' : 'В избранное';
      star.textContent = entry.favorite ? '★' : '☆';
      star.addEventListener('click', (event) => {
        event.stopPropagation();
        togglePresetFavorite(key);
      });

      wrap.append(button, star);
      if (preset.custom) {
        const ren = document.createElement('button');
        ren.type = 'button';
        ren.className = 'btn tiny ghost';
        ren.title = 'Переименовать пресет';
        ren.textContent = '✎';
        ren.addEventListener('click', (event) => {
          event.stopPropagation();
          renameCustomPreset(key);
        });
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn tiny ghost';
        del.title = 'Удалить пресет';
        del.textContent = '✕';
        del.addEventListener('click', (event) => {
          event.stopPropagation();
          deleteCustomPreset(key);
        });
        wrap.append(ren, del);
      }
      host.appendChild(wrap);
    });
  }

  function refreshPresetState() {
    const active = activePresetKey();
    $$('[data-preset]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.preset === active));
    });
    // Плитки галереи рисуются один раз на сигнатуру источника/фильтра и не
    // перерисовываются после применения пресета. Активную плитку отмечаем
    // отдельно — иначе aria-pressed остаётся false у применённого пресета.
    $$('[data-gallery-preset]').forEach((tile) => {
      tile.setAttribute('aria-pressed', String(tile.dataset.galleryPreset === active));
    });
  }

  /* ---------------------------------------------------------------- параметры */
  function paramGroup(param) {
    // «Случайность» — только про зерно. Прочие целые (ячейка, число цветов,
    // качество, толщина) — обычные параметры, а не seed.
    if (param.key === 'seed' || /(^|_)seed$/.test(param.key)) return { id: 'random', title: 'Случайность' };
    if (param.type === 'color' || param.key === 'palette') return { id: 'color', title: 'Цвет и палитра' };
    return { id: 'main', title: 'Основные' };
  }

  function rowShell(labelText, paramKey) {
    const row = document.createElement('div');
    row.className = 'prow';
    if (paramKey) row.dataset.param = paramKey;
    const head = document.createElement('div');
    head.className = 'prow-head';
    const label = document.createElement('span');
    label.className = 'prow-label';
    label.textContent = labelText;
    head.appendChild(label);
    row.appendChild(head);
    return { row, head };
  }

  /* Помечает параметры, отличающиеся от значений по умолчанию: пользователь
   * видит, что именно он изменил, не сверяясь с исходником эффекта. */
  function updateParamMarks() {
    const step = currentStep();
    if (!step) return;
    const defaults = A.defaults(step.effect) || {};
    $$('#paramsPanel .prow[data-param]').forEach((row) => {
      const key = row.dataset.param;
      const changed = JSON.stringify(step.params[key]) !== JSON.stringify(defaults[key]);
      row.classList.toggle('is-modified', changed);
    });
  }

  function onParamInput() {
    updateParamMarks();
    scheduleRender('auto');
  }

  function commitParam() {
    pushHistory();
    refreshPresetState();
    // Параметры одного шага видны в двух местах: в инспекторе и в раскрытом
    // слое списка. После правки обновляем вторую копию, чтобы числа не врали.
    syncParamCopies();
    scheduleRender('commit');
  }

  function syncParamCopies() {
    if (state.inspectorMode && !state.syncingParams) {
      state.syncingParams = true;
      try {
        renderParams();
      } finally {
        state.syncingParams = false;
      }
    }
    if (state.expandedStep && !state.syncingParams) {
      state.syncingParams = true;
      try {
        renderPipelineList();
      } finally {
        state.syncingParams = false;
      }
    }
  }

  /* Файл палитры читается один раз на страницу: обработчик не зависит от того,
   * нажимали ли кнопку «GPL…» — тесты и автотесты подают файл напрямую. */
  function wirePaletteInput() {
    const input = $('#paletteFileInput');
    if (!input || input.dataset.wired) return;
    input.dataset.wired = '1';
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        announce('Файл палитры больше 2 МБ — выберите список цветов, а не целое изображение.', true);
        return;
      }
      file.text().then((text) => {
        if (!paletteImportTarget) return;
        try {
          const colors = DSA_PALETTES.parseGpl(text);
          paletteImportTarget(colors, `Палитра «${file.name}»`);
        } catch (error) {
          announce(`Не удалось прочитать палитру: ${error.message}`, true);
        }
      }).catch((error) => announce(`Не удалось прочитать файл: ${error.message}`, true));
    });
  }

  /* ------------------------------------------------------- редакторы цвета 2.5
   * Два параметра не помещаются в ползунок: карта градиента (список точек со
   * своими цветами) и кривые (мастер-канал RGB плюс три канала). Здесь только
   * интерфейс: значения лежат в step.params, а математика — в algorithms.js.
   * Правила простые: любое действие сначала меняет значение, затем рисует
   * предпросмотр (scheduleRender('auto')), а фиксируется в истории на
   * pointerup/change — иначе перетаскивание забивает Undo. */

  const GRADIENT_FALLBACK = [
    { pos: 0, color: '#0b0b12' },
    { pos: 0.5, color: '#b03a5b' },
    { pos: 1, color: '#f6e7c1' }
  ];

  const isHexColor = (value) => /^#[0-9a-f]{6}$/i.test(String(value || ''));

  function parseJsonish(value) {
    if (typeof value !== 'string') return value;
    try {
      return JSON.parse(value);
    } catch (error) {
      return null;
    }
  }

  /* Счётчик в редакторах 2.5: в английском интерфейсе русские формы числа
   * («3 точки») читались бы как обрывок фразы. */
  function countLabel(count, forms, english) {
    const lang = i18n() && i18n().language;
    if (lang === 'en') return `${count} ${count === 1 ? english[0] : english[1]}`;
    return `${count} ${plural(count, forms)}`;
  }

  function normalizeGradientStops(value) {
    const parsed = parseJsonish(value);
    const list = Array.isArray(parsed) ? parsed : [];
    const clean = list
      .map((stop) => {
        const pos = Number(stop && stop.pos);
        const color = String((stop && stop.color) || '');
        if (!Number.isFinite(pos)) return null;
        return {
          pos: clamp(pos, 0, 1),
          color: isHexColor(color) ? color.toLowerCase() : '#000000'
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.pos - b.pos);
    if (clean.length < 2) return GRADIENT_FALLBACK.map((stop) => ({ ...stop }));
    if (clean[0].pos > 0) clean.unshift({ pos: 0, color: clean[0].color });
    if (clean[clean.length - 1].pos < 1) {
      clean.push({ pos: 1, color: clean[clean.length - 1].color });
    }
    return clean;
  }

  function gradientCss(stops) {
    return `linear-gradient(90deg, ${stops
      .map((stop) => `${stop.color} ${(stop.pos * 100).toFixed(2)}%`)
      .join(', ')})`;
  }

  function hexToTriplet(hex) {
    const value = String(hex || '#000000').replace('#', '');
    return [
      parseInt(value.slice(0, 2), 16) || 0,
      parseInt(value.slice(2, 4), 16) || 0,
      parseInt(value.slice(4, 6), 16) || 0
    ];
  }

  function tripletToHex(triplet) {
    return `#${triplet
      .map((channel) => clamp(Math.round(channel), 0, 255).toString(16).padStart(2, '0'))
      .join('')}`;
  }

  /* Цвет в точке между двумя соседними остановками — чтобы новая точка не
   * появлялась чёрной дырой посреди градиента. */
  function gradientColorAt(stops, pos) {
    const sorted = stops.slice().sort((a, b) => a.pos - b.pos);
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (pos >= a.pos && pos <= b.pos) {
        const span = b.pos - a.pos;
        const t = span <= 0 ? 0 : (pos - a.pos) / span;
        const ca = hexToTriplet(a.color);
        const cb = hexToTriplet(b.color);
        return tripletToHex(ca.map((channel, index) => channel + (cb[index] - channel) * t));
      }
    }
    return sorted[sorted.length - 1].color;
  }

  function renderGradientRow(step, param) {
    const { row, head } = rowShell(param.label, param.key);
    let stops = normalizeGradientStops(step.params[param.key]);
    step.params[param.key] = stops.map((stop) => ({ ...stop }));
    let active = 0;
    let dragIndex = -1;

    const counter = document.createElement('span');
    counter.className = 'pval';
    head.appendChild(counter);

    const bar = document.createElement('div');
    bar.className = 'grad-bar';
    bar.tabIndex = 0;
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', `${param.label}: точки градиента. Стрелки двигают выбранную точку.`);
    row.appendChild(bar);

    const tools = document.createElement('div');
    tools.className = 'grad-tools';
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.className = 'grad-color';
    picker.setAttribute('aria-label', `Цвет выбранной точки (${param.label})`);
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn tiny ghost';
    addBtn.textContent = '+ Точка';
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn tiny ghost';
    removeBtn.textContent = '− Точка';
    const reverseBtn = document.createElement('button');
    reverseBtn.type = 'button';
    reverseBtn.className = 'btn tiny ghost';
    reverseBtn.textContent = 'Реверс';
    tools.append(picker, addBtn, removeBtn, reverseBtn);
    row.appendChild(tools);

    const hint = document.createElement('p');
    hint.className = 'prow-hint';
    hint.textContent = 'Тяните точку по полосе, клик по полосе добавляет точку, цвет меняется пикером.';
    row.appendChild(hint);

    const store = () => {
      step.params[param.key] = stops.map((stop) => ({ ...stop }));
    };

    function paint() {
      bar.style.backgroundImage = gradientCss(stops);
      bar.innerHTML = '';
      stops.forEach((stop, index) => {
        const handle = document.createElement('button');
        handle.type = 'button';
        handle.className = `grad-stop${index === active ? ' is-active' : ''}`;
        handle.style.left = `${stop.pos * 100}%`;
        handle.style.background = stop.color;
        handle.dataset.index = String(index);
        handle.title = `${Math.round(stop.pos * 100)}% · ${stop.color}`;
        handle.setAttribute('aria-label', `Точка ${index + 1}: ${Math.round(stop.pos * 100)} процентов, ${stop.color}`);
        bar.appendChild(handle);
      });
      counter.textContent = countLabel(stops.length, ['точка', 'точки', 'точек'], ['stop', 'stops']);
      picker.value = stops[clamp(active, 0, stops.length - 1)].color;
      removeBtn.disabled = stops.length <= 2;
      addBtn.disabled = stops.length >= 12;
    }

    function select(index) {
      active = clamp(index, 0, stops.length - 1);
      paint();
    }

    function commit() {
      store();
      onParamInput();
      commitParam();
      renderParams();
    }

    bar.addEventListener('pointerdown', (event) => {
      const handle = event.target.closest('.grad-stop');
      const bounds = bar.getBoundingClientRect();
      if (!bounds.width) return;
      const pos = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
      if (handle) {
        dragIndex = Number(handle.dataset.index);
        active = dragIndex;
      } else {
        // клик по полосе: новая точка того же цвета, что в этом месте
        const color = gradientColorAt(stops, pos);
        stops.push({ pos, color });
        stops.sort((a, b) => a.pos - b.pos);
        active = stops.findIndex((stop) => stop.pos === pos && stop.color === color);
        dragIndex = active;
      }
      bar.setPointerCapture(event.pointerId);
      paint();
      store();
      onParamInput();
    });

    bar.addEventListener('pointermove', (event) => {
      if (dragIndex < 0) return;
      const bounds = bar.getBoundingClientRect();
      if (!bounds.width) return;
      const pos = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
      const stop = stops[dragIndex];
      if (!stop) return;
      stop.pos = pos;
      // Порядок точек не меняем на ходу: иначе выбранная точка «убегает»
      // из-под курсора при пересечении соседней.
      const handle = bar.querySelector(`.grad-stop[data-index="${dragIndex}"]`);
      if (handle) {
        handle.style.left = `${pos * 100}%`;
        handle.title = `${Math.round(pos * 100)}% · ${stop.color}`;
      }
      bar.style.backgroundImage = gradientCss(stops.slice().sort((a, b) => a.pos - b.pos));
      store();
      onParamInput();
    });

    const release = (event) => {
      if (dragIndex < 0) return;
      dragIndex = -1;
      if (bar.hasPointerCapture && bar.hasPointerCapture(event.pointerId)) {
        bar.releasePointerCapture(event.pointerId);
      }
      stops.sort((a, b) => a.pos - b.pos);
      active = clamp(active, 0, stops.length - 1);
      commit();
    };
    bar.addEventListener('pointerup', release);
    bar.addEventListener('pointercancel', release);

    bar.addEventListener('keydown', (event) => {
      const step5 = event.shiftKey ? 0.1 : 0.02;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const stop = stops[active];
        if (!stop) return;
        stop.pos = clamp(stop.pos + (event.key === 'ArrowRight' ? step5 : -step5), 0, 1);
        stops.sort((a, b) => a.pos - b.pos);
        active = stops.indexOf(stop);
        commit();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        if (stops.length <= 2) return;
        event.preventDefault();
        stops.splice(active, 1);
        active = clamp(active - 1, 0, stops.length - 1);
        commit();
      }
    });

    picker.addEventListener('input', () => {
      const stop = stops[active];
      if (!stop) return;
      stop.color = picker.value.toLowerCase();
      paint();
      store();
      onParamInput();
    });
    picker.addEventListener('change', () => {
      commit();
    });

    addBtn.addEventListener('click', () => {
      if (stops.length >= 12) return;
      const sorted = stops.slice().sort((a, b) => a.pos - b.pos);
      let pos = 0.5;
      for (let i = 0; i < sorted.length - 1; i += 1) {
        const gap = sorted[i + 1].pos - sorted[i].pos;
        if (gap > 0.02) {
          pos = sorted[i].pos + gap / 2;
          break;
        }
      }
      stops.push({ pos, color: gradientColorAt(stops, pos) });
      stops.sort((a, b) => a.pos - b.pos);
      active = stops.findIndex((stop) => stop.pos === pos);
      commit();
    });

    removeBtn.addEventListener('click', () => {
      if (stops.length <= 2) return;
      stops.splice(active, 1);
      active = clamp(active - 1, 0, stops.length - 1);
      commit();
    });

    reverseBtn.addEventListener('click', () => {
      stops = stops.map((stop) => ({ pos: 1 - stop.pos, color: stop.color }))
        .sort((a, b) => a.pos - b.pos);
      commit();
    });

    paint();
    return row;
  }

  const CURVE_CHANNELS = [['rgb', 'RGB'], ['r', 'R'], ['g', 'G'], ['b', 'B']];
  const CURVE_COLORS = { rgb: '#1F1519', r: '#A62B3E', g: '#2F7358', b: '#2C5A8A' };
  // Какой канал открыт в редакторе: состояние интерфейса, а не параметра,
  // поэтому живёт в модуле и не попадает в проект.
  let curveChannel = 'rgb';

  function identityCurve() {
    return [[0, 0], [1, 1]];
  }

  function normalizeCurveValue(value) {
    const parsed = parseJsonish(value);
    const source = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    const result = {};
    ['rgb', 'r', 'g', 'b'].forEach((channel) => {
      const points = Array.isArray(source[channel]) ? source[channel] : identityCurve();
      const clean = points
        .map((point) => {
          if (!Array.isArray(point) || point.length < 2) return null;
          const x = Number(point[0]);
          const y = Number(point[1]);
          if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
          return [clamp(x, 0, 1), clamp(y, 0, 1)];
        })
        .filter(Boolean)
        .sort((a, b) => a[0] - b[0]);
      if (clean.length < 2) {
        result[channel] = identityCurve();
        return;
      }
      if (clean[0][0] > 0) clean.unshift([0, clean[0][1]]);
      if (clean[clean.length - 1][0] < 1) clean.push([1, clean[clean.length - 1][1]]);
      // Дубли по X ломают монотонную интерполяцию — оставляем последний.
      const unique = [];
      clean.forEach((point) => {
        if (unique.length && Math.abs(unique[unique.length - 1][0] - point[0]) < 1e-6) {
          unique[unique.length - 1] = point;
        } else {
          unique.push(point);
        }
      });
      result[channel] = unique.length >= 2 ? unique : identityCurve();
    });
    return result;
  }

  /* Монотонная интерполяция Fritsch–Carlson — та же, что в algorithms.js:
   * редактор рисует именно ту кривую, которая применяется к изображению. */
  function curveSamples(points, count) {
    const pts = points.slice().sort((a, b) => a[0] - b[0]);
    const n = pts.length;
    const slopes = new Array(n - 1);
    for (let i = 0; i < n - 1; i += 1) {
      const dx = pts[i + 1][0] - pts[i][0];
      slopes[i] = dx <= 0 ? 0 : (pts[i + 1][1] - pts[i][1]) / dx;
    }
    const tangents = new Array(n).fill(0);
    tangents[0] = slopes[0];
    tangents[n - 1] = slopes[n - 2];
    for (let i = 1; i < n - 1; i += 1) {
      if (slopes[i - 1] * slopes[i] <= 0) tangents[i] = 0;
      else tangents[i] = (slopes[i - 1] + slopes[i]) / 2;
    }
    for (let i = 0; i < n - 1; i += 1) {
      if (slopes[i] === 0) {
        tangents[i] = 0;
        tangents[i + 1] = 0;
        continue;
      }
      const a = tangents[i] / slopes[i];
      const b = tangents[i + 1] / slopes[i];
      const h = a * a + b * b;
      if (h > 9) {
        const t = 3 / Math.sqrt(h);
        tangents[i] = t * a * slopes[i];
        tangents[i + 1] = t * b * slopes[i];
      }
    }
    const out = new Array(count);
    for (let s = 0; s < count; s += 1) {
      const x = s / (count - 1);
      let index = 0;
      while (index < n - 2 && x > pts[index + 1][0]) index += 1;
      const x0 = pts[index][0];
      const x1 = pts[index + 1][0];
      const h = x1 - x0;
      if (h <= 0) {
        out[s] = clamp(pts[index][1], 0, 1);
        continue;
      }
      const t = clamp((x - x0) / h, 0, 1);
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      out[s] = clamp(
        h00 * pts[index][1] + h10 * h * tangents[index] + h01 * pts[index + 1][1] + h11 * h * tangents[index + 1],
        0,
        1
      );
    }
    return out;
  }

  function renderCurveRow(step, param) {
    const { row, head } = rowShell(param.label, param.key);
    const curves = normalizeCurveValue(step.params[param.key]);
    step.params[param.key] = normalizeCurveValue(curves);
    let dragIndex = -1;
    let activePoint = -1;

    const badge = document.createElement('span');
    badge.className = 'pval';
    head.appendChild(badge);

    const tabs = document.createElement('div');
    tabs.className = 'curve-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Канал кривых');
    CURVE_CHANNELS.forEach(([key, label]) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'curve-tab';
      tab.textContent = label;
      tab.dataset.channel = key;
      tab.setAttribute('role', 'tab');
      tab.style.setProperty('--curve-color', CURVE_COLORS[key]);
      tab.addEventListener('click', () => {
        curveChannel = key;
        paint();
      });
      tabs.appendChild(tab);
    });
    row.appendChild(tabs);

    const graph = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    graph.setAttribute('class', 'curve-graph');
    graph.setAttribute('viewBox', '0 0 100 100');
    graph.setAttribute('preserveAspectRatio', 'none');
    graph.setAttribute('role', 'application');
    graph.setAttribute('aria-label', `${param.label}: график канала ${curveChannel.toUpperCase()}. Клик добавляет точку, стрелки двигают выбранную.`);
    row.appendChild(graph);

    const tools = document.createElement('div');
    tools.className = 'curve-tools';
    const linearBtn = document.createElement('button');
    linearBtn.type = 'button';
    linearBtn.className = 'btn tiny ghost';
    linearBtn.textContent = 'Прямая';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn tiny ghost';
    resetBtn.textContent = 'Сброс канала';
    tools.append(linearBtn, resetBtn);
    row.appendChild(tools);

    const hint = document.createElement('p');
    hint.className = 'prow-hint';
    hint.textContent = 'Клик по полю добавляет точку, Alt+клик по точке удаляет её.';
    row.appendChild(hint);

    const points = () => curves[curveChannel];

    function store() {
      step.params[param.key] = { rgb: curves.rgb, r: curves.r, g: curves.g, b: curves.b };
    }

    function paint() {
      tabs.querySelectorAll('.curve-tab').forEach((tab) => {
        const on = tab.dataset.channel === curveChannel;
        tab.classList.toggle('is-active', on);
        tab.setAttribute('aria-selected', String(on));
      });
      const channel = curveChannel;
      const samples = curveSamples(points(), 64);
      const path = samples
        .map((value, index) => `${index === 0 ? 'M' : 'L'}${(index / 63) * 100} ${100 - value * 100}`)
        .join(' ');
      const ghosts = ['rgb', 'r', 'g', 'b']
        .filter((key) => key !== channel && !isIdentity(curves[key]))
        .map((key) => {
          const ghost = curveSamples(curves[key], 32)
            .map((value, index) => `${index === 0 ? 'M' : 'L'}${(index / 31) * 100} ${100 - value * 100}`)
            .join(' ');
          return `<path d="${ghost}" class="curve-ghost" stroke="${CURVE_COLORS[key]}"/>`;
        })
        .join('');
      const handles = points()
        .map((point, index) => {
          const x = point[0] * 100;
          const y = 100 - point[1] * 100;
          const cls = index === activePoint ? 'curve-point is-active' : 'curve-point';
          return `<circle class="${cls}" data-index="${index}" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="4" stroke="${CURVE_COLORS[channel]}"/>`;
        })
        .join('');
      graph.innerHTML = `
        <rect class="curve-field" x="0" y="0" width="100" height="100"/>
        <line class="curve-grid" x1="0" y1="50" x2="100" y2="50"/>
        <line class="curve-grid" x1="50" y1="0" x2="50" y2="100"/>
        <line class="curve-diag" x1="0" y1="100" x2="100" y2="0"/>
        ${ghosts}
        <path class="curve-line" d="${path}" stroke="${CURVE_COLORS[channel]}"/>
        ${handles}`;
      badge.textContent = countLabel(points().length, ['точка', 'точки', 'точек'], ['point', 'points']);
      linearBtn.disabled = isIdentity(points());
      resetBtn.disabled = isIdentity(points());
    }

    function isIdentity(list) {
      return list.length === 2 && Math.abs(list[0][1]) < 1e-6 && Math.abs(list[1][1] - 1) < 1e-6;
    }

    function commit() {
      store();
      onParamInput();
      commitParam();
      renderParams();
    }

    function positionOf(event) {
      const bounds = graph.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return null;
      return {
        x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
        y: clamp(1 - (event.clientY - bounds.top) / bounds.height, 0, 1)
      };
    }

    graph.addEventListener('pointerdown', (event) => {
      const position = positionOf(event);
      if (!position) return;
      const handle = event.target.closest('.curve-point');
      const list = points();
      if (handle) {
        const index = Number(handle.dataset.index);
        if (event.altKey) {
          if (index > 0 && index < list.length - 1) {
            list.splice(index, 1);
            activePoint = -1;
            commit();
          }
          return;
        }
        dragIndex = index;
        activePoint = index;
        graph.setPointerCapture(event.pointerId);
        paint();
        return;
      }
      // новая точка на кривой
      const next = list.concat([[position.x, position.y]]).sort((a, b) => a[0] - b[0]);
      curves[curveChannel] = next;
      activePoint = next.findIndex((point) => point[0] === position.x);
      dragIndex = activePoint;
      graph.setPointerCapture(event.pointerId);
      store();
      paint();
      onParamInput();
    });

    graph.addEventListener('pointermove', (event) => {
      if (dragIndex < 0) return;
      const position = positionOf(event);
      if (!position) return;
      const list = points();
      const point = list[dragIndex];
      if (!point) return;
      const isEdge = dragIndex === 0 || dragIndex === list.length - 1;
      // Крайние точки держим по краям по X: кривая обязана покрывать весь
      // диапазон 0…1, иначе LUT пришлось бы экстраполировать.
      point[1] = position.y;
      if (!isEdge) {
        const low = list[dragIndex - 1][0] + 0.005;
        const high = list[dragIndex + 1][0] - 0.005;
        point[0] = clamp(position.x, low, high);
      }
      store();
      paint();
      onParamInput();
    });

    const release = (event) => {
      if (dragIndex < 0) return;
      dragIndex = -1;
      if (graph.hasPointerCapture && graph.hasPointerCapture(event.pointerId)) {
        graph.releasePointerCapture(event.pointerId);
      }
      commit();
    };
    graph.addEventListener('pointerup', release);
    graph.addEventListener('pointercancel', release);

    graph.addEventListener('keydown', (event) => {
      if (event.key === 'Delete' || event.key === 'Backspace') {
        const list = points();
        if (activePoint <= 0 || activePoint >= list.length - 1) return;
        event.preventDefault();
        list.splice(activePoint, 1);
        activePoint = -1;
        commit();
      }
    });

    linearBtn.addEventListener('click', () => {
      curves[curveChannel] = identityCurve();
      activePoint = -1;
      commit();
    });

    resetBtn.addEventListener('click', () => {
      curves[curveChannel] = identityCurve();
      activePoint = -1;
      commit();
    });

    paint();
    return row;
  }

  function renderParamRow(step, param) {
    const value = step.params[param.key];
    if (param.type === 'gradient') return renderGradientRow(step, param);
    if (param.type === 'curve') return renderCurveRow(step, param);
    if (param.type === 'bool') {
      const { row, head } = rowShell(param.label, param.key);
      const wrap = document.createElement('label');
      wrap.className = 'switch';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = Boolean(value);
      input.setAttribute('aria-label', param.label);
      const track = document.createElement('span');
      track.className = 'switch-track';
      wrap.append(input, track);
      head.appendChild(wrap);
      input.addEventListener('change', () => {
        step.params[param.key] = input.checked;
        onParamInput();
        commitParam();
      });
      row.appendChild(head);
      return row;
    }

    if (param.type === 'color') {
      const { row, head } = rowShell(param.label, param.key);
      const box = document.createElement('label');
      box.className = 'colorbox';
      const swatch = document.createElement('span');
      swatch.className = 'colorswatch';
      const paint = document.createElement('i');
      paint.style.background = value;
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.value = String(value).toLowerCase();
      picker.setAttribute('aria-label', param.label);
      swatch.append(paint, picker);
      const hex = document.createElement('span');
      hex.className = 'pval';
      hex.textContent = String(value).toUpperCase();
      box.append(swatch, hex);
      head.appendChild(box);
      picker.addEventListener('input', () => {
        step.params[param.key] = picker.value;
        paint.style.background = picker.value;
        hex.textContent = picker.value.toUpperCase();
        onParamInput();
      });
      picker.addEventListener('change', () => commitParam());
      return row;
    }

    if (param.key === 'seed' || param.type === 'int') {
      const { row, head } = rowShell(param.label, param.key);
      const wrap = document.createElement('span');
      wrap.className = 'seed-row';
      const input = document.createElement('input');
      input.type = 'number';
      input.className = 'pnum';
      input.min = String(param.min != null ? param.min : 0);
      input.max = String(param.max != null ? param.max : 99999);
      input.step = String(param.step || 1);
      input.value = String(value);
      input.setAttribute('aria-label', param.label);
      wrap.appendChild(input);
      let dice = null;
      if (param.key === 'seed') {
        dice = document.createElement('button');
        dice.type = 'button';
        dice.className = 'btn tiny';
        dice.textContent = 'новый';
        dice.title = 'Случайное зерно';
        wrap.appendChild(dice);
      } else if (param.unit) {
        const unit = document.createElement('span');
        unit.className = 'punit';
        unit.textContent = param.unit;
        wrap.appendChild(unit);
      }
      head.appendChild(wrap);
      const commitNumber = () => {
        const next = Number(input.value);
        const min = param.min != null ? param.min : 0;
        const max = param.max != null ? param.max : 99999;
        step.params[param.key] = Number.isFinite(next) ? clamp(Math.round(next), min, max) : param.default;
        input.value = String(step.params[param.key]);
        onParamInput();
        commitParam();
      };
      input.addEventListener('change', commitNumber);
      if (dice) dice.addEventListener('click', () => {
        const max = param.max != null ? param.max : 99999;
        input.value = String(Math.floor(Math.random() * (max + 1)));
        commitNumber();
      });
      return row;
    }

    if (param.type === 'text') {
      const { row } = rowShell(param.label, param.key);
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'ptext';
      input.value = String(value == null ? '' : value);
      input.setAttribute('aria-label', param.label);
      input.addEventListener('input', () => {
        step.params[param.key] = input.value;
        onParamInput();
      });
      input.addEventListener('change', () => commitParam());
      row.appendChild(input);
      return row;
    }

    if (param.type === 'palette' || (param.type === 'choice' && param.key === 'palette')) {
      const { row, head } = rowShell(param.label, param.key);
      const strip = document.createElement('div');
      strip.className = 'palstrip';
      const customColors = () => {
        const textParam = (A.effects[step.effect] || { params: [] }).params.find((p) => p.key === 'custom_palette');
        if (!textParam) return [];
        try {
          return DSA_PALETTES.parseHexList(step.params.custom_palette || '');
        } catch (error) {
          return [];
        }
      };
      const paintStrip = (key) => {
        strip.innerHTML = '';
        const matched = DSA_PALETTES ? DSA_PALETTES.matchPalette(userPalettes, customColors()) : null;
        const source = key === 'user' && matched
          ? matched.colors
          : key === 'custom' ? customColors() : (A.palettes[key] || []);
        source.slice(0, 16).forEach((color) => {
          const chip = document.createElement('i');
          chip.style.background = color;
          chip.title = color;
          chip.setAttribute('aria-label', color);
          strip.appendChild(chip);
        });
        if (source.length > 16) strip.title = `ещё ${source.length - 16}`;
      };
      const select = document.createElement('select');
      select.className = 'pselect';
      select.setAttribute('aria-label', param.label);
      (param.options && param.options.length ? param.options : A.paletteOptions).forEach(([optionValue, optionLabel]) => {
        const option = document.createElement('option');
        option.value = optionValue;
        option.textContent = optionLabel;
        select.appendChild(option);
      });
      if (userPalettes.length) {
        const group = document.createElement('optgroup');
        group.label = 'Свои палитры';
        userPalettes.forEach((item) => {
          const option = document.createElement('option');
          option.value = `user:${item.id}`;
          option.textContent = item.name;
          group.appendChild(option);
        });
        select.appendChild(group);
      }
      // Движок знает только «свою палитру» (custom), поэтому выбранная своя
      // палитра определяется сравнением набора цветов.
      const matchedPalette = DSA_PALETTES
        ? DSA_PALETTES.matchPalette(userPalettes, customColors())
        : null;
      const initialValue = String(value) === 'custom' && matchedPalette
        ? `user:${matchedPalette.id}`
        : String(value);
      select.value = initialValue;
      paintStrip(String(value));
      const name = document.createElement('span');
      name.className = 'pval';
      const paletteLabel = (key) => A.paletteLabels[key]
        || (key === 'adaptive' ? 'Адаптивная' : key === 'custom' ? 'Своя палитра' : String(key));
      name.textContent = paletteLabel(value);
      head.appendChild(name);
      select.addEventListener('change', () => {
        const chosen = select.value;
        if (chosen.startsWith('user:')) {
          const palette = DSA_PALETTES.findPalette(userPalettes, chosen.slice(5));
          if (palette) {
            applyPalette(palette.colors, palette.name);
            return;
          }
        }
        step.params[param.key] = chosen;
        // Встроенная палитра не должна оставлять за собой чужой custom_palette:
        // иначе «В список» и «GPL ↓» сохранят старые цвета.
        if (chosen !== 'custom') delete step.params.custom_palette;
        name.textContent = paletteLabel(chosen);
        paintStrip(chosen);
        onParamInput();
        commitParam();
      });
      const tools = document.createElement('div');
      tools.className = 'paltools';
      const applyPalette = (colors, label) => {
        const all = DSA_PALETTES.unique(colors);
        const list = all.slice(0, DSA_PALETTES.MAX_COLORS);
        if (!list.length) {
          announce('Палитра пустая — нечего применить.', true);
          return;
        }
        if (list.length < all.length) {
          announce(`Взяты первые ${list.length} из ${all.length} цветов: предел палитры ${DSA_PALETTES.MAX_COLORS}.`, true);
        }
        const textParam = (A.effects[step.effect] || { params: [] }).params.find((p) => p.key === 'custom_palette');
        if (!textParam) {
          announce('У этого эффекта нет своей палитры.', true);
          return;
        }
        step.params.custom_palette = DSA_PALETTES.toCsv(list);
        step.params[param.key] = 'custom';
        name.textContent = label;
        paintStrip('custom');
        announce(`${label}: ${DSA_PALETTES.describe(list)}`);
        onParamInput();
        commitParam();
        // Перерисовываем панель: иначе поле «Своя палитра» показывает старое значение.
        renderParams();
      };
      if (DSA_PALETTES) {
        const extract = document.createElement('button');
        extract.type = 'button';
        extract.className = 'paltool';
        extract.textContent = 'Палитра из изображения';
        extract.title = 'Взять палитру из текущего результата (median cut)';
        extract.addEventListener('click', () => {
          const source = state.result || (state.sourceCanvas ? state.sourceCanvas : null);
          if (!source) {
            announce('Сначала откройте изображение.', true);
            return;
          }
          try {
            const colorsParam = (A.effects[step.effect] || { params: [] }).params.find((p) => p.key === 'colors');
            const wanted = clamp(Number(step.params.colors) || (colorsParam ? colorsParam.default : 8) || 8, 2, 64);
            const colors = DSA_PALETTES.extractPalette(source, wanted);
            applyPalette(colors, 'Палитра из изображения');
          } catch (error) {
            announce(`Не удалось извлечь палитру: ${error.message}`, true);
          }
        });
        const load = document.createElement('button');
        load.type = 'button';
        load.className = 'paltool';
        load.textContent = 'Импорт GPL';
        load.title = 'Загрузить палитру GIMP/Inkscape (.gpl) или список hex';
        paletteImportTarget = applyPalette;
        wirePaletteInput();
        load.addEventListener('click', () => {
          const input = $('#paletteFileInput');
          if (input) input.click();
        });
        const selectedColors = () => {
          const selected = String(step.params[param.key]);
          if (selected === 'custom') return customColors();
          if (selected === 'adaptive') {
            try {
              return DSA_PALETTES.extractPalette(
                state.result || state.sourceCanvas,
                clamp(Number(step.params.colors) || 16, 2, 64)
              );
            } catch (error) {
              return [];
            }
          }
          return (A.palettes[selected] || []).slice();
        };
        const selectedLabel = () => {
          if (matchedPalette) return matchedPalette.name;
          const selected = String(step.params[param.key]);
          return A.paletteLabels[selected]
            || (selected === 'adaptive' ? 'Адаптивная' : selected === 'custom' ? 'Своя палитра' : 'Палитра');
        };
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'paltool';
        save.textContent = 'В список';
        save.title = 'Сохранить текущие цвета отдельной палитрой с именем';
        save.addEventListener('click', () => {
          const colors = selectedColors();
          if (!colors.length) {
            announce('Сначала возьмите палитру из изображения или из файла.', true);
            return;
          }
          const suggested = matchedPalette ? matchedPalette.name : 'Моя палитра';
          const answer = window.prompt(T('Название палитры'), suggested);
          if (answer === null) return;
          try {
            const saved = saveUserPalettes(DSA_PALETTES.upsertPalette(userPalettes, answer, colors));
            if (!saved) {
              announce('Палитра не сохранилась: хранилище недоступно или переполнено.', true);
              return;
            }
            announce(`Палитра сохранена: ${DSA_PALETTES.cleanName(answer)}`);
            renderParams();
          } catch (error) {
            announce(`Не удалось сохранить палитру: ${error.message}`, true);
          }
        });
        const rename = document.createElement('button');
        rename.type = 'button';
        rename.className = 'paltool';
        rename.textContent = 'Имя…';
        rename.title = 'Переименовать свою палитру';
        rename.disabled = !matchedPalette;
        rename.addEventListener('click', () => {
          if (!matchedPalette) return;
          const answer = window.prompt(T('Новое название палитры'), matchedPalette.name);
          if (answer === null) return;
          try {
            const next = DSA_PALETTES.renamePalette(userPalettes, matchedPalette.id, answer);
            if (!saveUserPalettes(next)) {
              announce('Не удалось переименовать: хранилище недоступно.', true);
              return;
            }
            announce(`Палитра переименована: ${DSA_PALETTES.cleanName(answer)}`);
            renderParams();
          } catch (error) {
            announce(error.message, true);
          }
        });
        const exportGpl = document.createElement('button');
        exportGpl.type = 'button';
        exportGpl.className = 'paltool';
        exportGpl.textContent = 'Экспорт GPL';
        exportGpl.title = 'Сохранить текущую палитру в файл .gpl';
        exportGpl.addEventListener('click', () => {
          const colors = selectedColors();
          if (!colors.length) {
            announce('Нет палитры для экспорта.', true);
            return;
          }
          try {
            const name = selectedLabel();
            const text = DSA_PALETTES.toGpl(name, colors);
            const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `${String(name).replace(/[^\wа-яА-Я\- ]+/g, '').trim() || 'palette'}.gpl`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
            announce(`Палитра сохранена: ${DSA_PALETTES.describe(colors)}`);
          } catch (error) {
            announce(`Не удалось сохранить палитру: ${error.message}`, true);
          }
        });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'paltool';
        remove.textContent = 'Удалить';
        remove.title = 'Убрать свою палитру из списка';
        remove.hidden = !matchedPalette;
        remove.addEventListener('click', () => {
          if (!matchedPalette) return;
          if (typeof window.confirm === 'function' && !window.confirm(T(`Удалить палитру «${matchedPalette.name}»?`))) return;
          if (!saveUserPalettes(DSA_PALETTES.removePalette(userPalettes, matchedPalette.id))) {
            announce('Не удалось удалить палитру: хранилище недоступно.', true);
            return;
          }
          announce(`Палитра удалена: ${matchedPalette.name}`);
          renderParams();
        });
        const harmony = document.createElement('button');
        harmony.type = 'button';
        harmony.className = 'paltool';
        harmony.textContent = 'Гармония';
        harmony.title = 'Сгенерировать цветовую гармонию (Complementary / Triadic / Analogous / Tetradic)';
        harmony.addEventListener('click', () => {
          const baseList = customColors();
          const baseHex = (baseList[0] || '#E85A8B').replace('#', '');
          const r = parseInt(baseHex.slice(0, 2), 16) / 255 || 0.9;
          const g = parseInt(baseHex.slice(2, 4), 16) / 255 || 0.35;
          const b = parseInt(baseHex.slice(4, 6), 16) / 255 || 0.55;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const l = (max + min) / 2;
          const d = max - min;
          const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
          let h = 0;
          if (d !== 0) {
            if (max === r) h = ((g - b) / d) % 6;
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h *= 60;
            if (h < 0) h += 360;
          }
          const hslToHex = (hh, ss, ll) => {
            const hue = ((hh % 360) + 360) % 360;
            const c = (1 - Math.abs(2 * ll - 1)) * ss;
            const x = c * (1 - Math.abs((hue / 60) % 2 - 1));
            const m = ll - c / 2;
            let rr = 0; let gg = 0; let bb = 0;
            if (hue < 60) [rr, gg, bb] = [c, x, 0];
            else if (hue < 120) [rr, gg, bb] = [x, c, 0];
            else if (hue < 180) [rr, gg, bb] = [0, c, x];
            else if (hue < 240) [rr, gg, bb] = [0, x, c];
            else if (hue < 300) [rr, gg, bb] = [x, 0, c];
            else [rr, gg, bb] = [c, 0, x];
            const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0').toUpperCase();
            return `#${toHex(rr)}${toHex(gg)}${toHex(bb)}`;
          };
          const modes = [
            ['Triadic', [0, 120, 240]],
            ['Complementary', [0, 180]],
            ['Analogous', [-30, 0, 30]],
            ['Split Complementary', [0, 150, 210]],
            ['Tetradic', [0, 90, 180, 270]]
          ];
          const idx = (Number(harmony.dataset.modeIdx || 0)) % modes.length;
          harmony.dataset.modeIdx = String(idx + 1);
          const [modeName, offsets] = modes[idx];
          const colors = offsets.map((off) => hslToHex(h + off, Math.max(0.35, s), Math.min(0.8, Math.max(0.22, l))));
          applyPalette(colors);
          announce(`Гармония (${modeName}): ${colors.join(', ')}`);
        });
        const studio = document.createElement('button');
        studio.type = 'button';
        studio.className = 'paltool';
        studio.textContent = 'Редактор палитры';
        studio.title = 'Открыть визуальный редактор палитры (RGB/HEX/HSL, гармонии, 4K градиент, JSON)';
        studio.addEventListener('click', () => {
          if (!window.DSA_PALETTE_STUDIO) return;
          const initial = customColors().length ? customColors() : (A.palettes[step.params[param.key]] || ['#141414', '#E85A8B', '#F7F4EC']);
          window.DSA_PALETTE_STUDIO.open(initial, (nextColors) => {
            applyPalette(nextColors);
            announce(`Палитра обновлена (${nextColors.length} цв.)`);
          });
        });
        tools.append(extract, harmony, studio, load, save, rename, exportGpl, remove);
      }
      row.append(strip, select);
      if (tools.childElementCount) row.appendChild(tools);
      return row;
    }

    if (param.type === 'choice') {
      const { row } = rowShell(param.label, param.key);
      const select = document.createElement('select');
      select.className = 'pselect';
      select.setAttribute('aria-label', param.label);
      param.options.forEach(([optionValue, optionLabel]) => {
        const option = document.createElement('option');
        option.value = String(optionValue);
        option.textContent = optionLabel;
        select.appendChild(option);
      });
      select.value = String(value);
      select.addEventListener('change', () => {
        const raw = select.value;
        const numeric = typeof param.default === 'number' && /^-?\d+(\.\d+)?$/.test(raw);
        step.params[param.key] = numeric ? Number(raw) : raw;
        onParamInput();
        commitParam();
      });
      row.appendChild(select);
      return row;
    }

    const { row, head } = rowShell(param.label, param.key);
    const min = param.min != null ? param.min : 0;
    const max = param.max != null ? param.max : 1;
    const stepSize = param.step || 0.01;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(stepSize);
    input.value = String(value);
    input.setAttribute('aria-label', param.label);
    const box = document.createElement('span');
    box.className = 'pval';
    const sync = () => {
      const shown = formatNumber(step.params[param.key], stepSize);
      box.textContent = shown;
      // Скринридер должен слышать то же значение, что видно на экране.
      input.setAttribute('aria-valuetext', param.unit ? `${shown} ${param.unit}` : shown);
      setRangeFill(input);
    };
    sync();
    head.appendChild(box);
    input.addEventListener('input', () => {
      step.params[param.key] = Number(input.value);
      sync();
      onParamInput();
    });
    input.addEventListener('change', () => commitParam());
    input.addEventListener('dblclick', () => {
      step.params[param.key] = param.default;
      input.value = String(param.default);
      sync();
      onParamInput();
      commitParam();
    });
    row.appendChild(input);
    return row;
  }

  /* Сброс одного параметра и подсказка о диапазоне/значении по умолчанию.
   * Кнопка видна только у изменённых параметров (CSS .prow.is-modified). */
  function decorateParamRow(row, step, param) {
    if (!row || !param) return row;
    const defaults = A.defaults(step.effect) || {};
    const fallback = defaults[param.key] !== undefined ? defaults[param.key] : param.default;
    const range = param.min != null && param.max != null ? ` · ${param.min}…${param.max}${param.unit ? ' ' + param.unit : ''}` : '';
    row.title = `${param.label || param.key}${range} · по умолчанию: ${String(fallback)}`;
    const head = row.querySelector('.prow-head') || row;
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'prow-reset';
    reset.title = `Сбросить «${param.label || param.key}» к значению по умолчанию`;
    reset.setAttribute('aria-label', `Сбросить параметр ${param.label || param.key}`);
    reset.innerHTML = svgIcon('reset', 11);
    reset.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      step.params[param.key] = fallback;
      pushHistory();
      renderParams();
      scheduleRender('commit');
      announce(`Параметр «${param.label || param.key}» сброшен`);
    });
    head.appendChild(reset);
    if (param.hint) {
      const hint = document.createElement('p');
      hint.className = 'prow-hint';
      hint.textContent = param.hint;
      row.appendChild(hint);
    }
    return row;
  }

  function resetGroup(step, params) {
    const defaults = A.defaults(step.effect) || {};
    params.forEach((param) => {
      step.params[param.key] = defaults[param.key] !== undefined ? defaults[param.key] : param.default;
    });
    renderParams();
    pushHistory();
    scheduleRender('commit');
    announce('Группа сброшена');
  }

  function renderParams() {
    const panel = $('#paramsPanel');
    if (!panel) return;
    const step = currentStep();
    panel.innerHTML = '';
    if (!step) {
      panel.innerHTML = state.pipeline.length
        ? '<div class="params-empty"><p>Выберите шаг стека, чтобы настроить параметры.</p><button class="btn tiny" type="button" data-goto="pipeline">Открыть стек</button></div>'
        : '<div class="params-empty"><p>Стек пуст. Добавьте эффект — параметры появятся здесь.</p><button class="btn tiny" type="button" data-goto="library">Открыть библиотеку</button></div>';
      updateActions();
      return;
    }
    if (step.kind === 'group' || (Array.isArray(step.children) && !step.effect)) {
      const head = document.createElement('div');
      head.className = 'fx-head';
      head.innerHTML = `<span class="fx-dot"></span><div class="fx-titles"><h2>${escapeHtml(step.name || 'Группа')}</h2><p>Группа слоёв · ${(step.children || []).length} сл.</p></div>`;
      panel.appendChild(head);
      if (window.DSPRO && window.DSPRO.renderStepOptions) {
        window.DSPRO.renderStepOptions(panel, step);
      }
      const groupActions = document.createElement('div');
      groupActions.className = 'step-card';
      const ungroupBtn = document.createElement('button');
      ungroupBtn.type = 'button';
      ungroupBtn.className = 'btn tiny';
      ungroupBtn.textContent = 'Разгруппировать';
      ungroupBtn.addEventListener('click', () => ungroupStep(step.uid));
      groupActions.appendChild(ungroupBtn);
      panel.appendChild(groupActions);
      updateActions();
      return;
    }
    const effect = A.effects[step.effect];
    if (!effect) return;
    const color = categoryColor(effect.category);

    const head = document.createElement('div');
    head.className = 'fx-head';
    head.style.setProperty('--cat', color);
    head.innerHTML = `<span class="fx-dot"></span><div class="fx-titles"><h2>${escapeHtml(step.kind === 'adjustment' ? (step.label || effect.name) : effect.name)}</h2><p>${escapeHtml(effect.category)} · ${escapeHtml(step.effect)}</p></div>`;
    panel.appendChild(head);

    if (step.kind === 'adjustment') {
      const adjCard = document.createElement('div');
      adjCard.className = 'opt-row';
      const adjLabel = document.createElement('span');
      adjLabel.className = 'opt-label';
      adjLabel.textContent = 'Тип коррекции';
      const adjSelect = document.createElement('select');
      ['color.tone', 'color.levels', 'color.hsl', 'color.curves', 'color.gradient_map'].forEach((id) => {
        if (!A.effects[id]) return;
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = A.effects[id].name;
        adjSelect.appendChild(opt);
      });
      adjSelect.value = step.effect;
      adjSelect.addEventListener('change', () => {
        const nextId = adjSelect.value;
        if (!A.effects[nextId]) return;
        step.effect = nextId;
        step.params = Object.assign(A.defaults(nextId));
        step.label = `Коррекция · ${A.effects[nextId].name}`;
        pushHistory();
        refreshAfterPipeline();
      });
      adjCard.append(adjLabel, adjSelect);
      panel.appendChild(adjCard);
    }

    const description = document.createElement('p');
    description.className = 'fx-desc';
    description.textContent = effect.description;
    panel.appendChild(description);

    const groups = new Map();
    effect.params.forEach((param) => {
      const group = paramGroup(param);
      if (!groups.has(group.id)) groups.set(group.id, { ...group, params: [] });
      groups.get(group.id).params.push(param);
    });

    let groupIndex = 0;
    groups.forEach((group) => {
      const key = `${step.effect}:${group.id}`;
      const isSecondary = groupIndex > 0;
      groupIndex += 1;
      const isOpen = isSecondary
        ? state.openedGroups.has(key) && !state.collapsed.has(key)
        : !state.collapsed.has(key);
      const section = document.createElement('section');
      section.className = 'pgroup';
      section.dataset.open = isOpen ? '1' : '0';
      section.style.setProperty('--gcat', color);

      const header = document.createElement('div');
      header.className = 'pgroup-head';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'pgroup-toggle';
      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.innerHTML = `<span class="pgroup-chev">▾</span><span>${escapeHtml(group.title)}</span>`;
      toggle.addEventListener('click', () => {
        const currentlyOpen = section.dataset.open === '1';
        if (currentlyOpen) {
          state.collapsed.add(key);
          state.openedGroups.delete(key);
        } else {
          state.collapsed.delete(key);
          state.openedGroups.add(key);
        }
        const nextOpen = !currentlyOpen;
        section.dataset.open = nextOpen ? '1' : '0';
        toggle.setAttribute('aria-expanded', String(nextOpen));
      });
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'pgroup-reset';
      reset.title = `Сбросить группу «${group.title}»`;
      reset.setAttribute('aria-label', `Сбросить группу ${group.title}`);
      reset.innerHTML = svgIcon('reset', 12);
      reset.addEventListener('click', () => resetGroup(step, group.params));
      header.append(toggle, reset);

      const body = document.createElement('div');
      body.className = 'pgroup-body';
      group.params.forEach((param) => body.appendChild(decorateParamRow(renderParamRow(step, param), step, param)));

      section.append(header, body);
      panel.appendChild(section);
    });

    if (window.DSPRO && window.DSPRO.renderStepOptions) {
      window.DSPRO.renderStepOptions(panel, step);
    }

    // Полный сброс параметров доступен через #resetParamsBtn в шапке панели.

    updateParamMarks();
    updateActions();
  }

  function resetParams() {
    const step = currentStep();
    if (!step) return;
    step.params = A.defaults(step.effect);
    renderParams();
    pushHistory();
    scheduleRender('commit');
    announce('Параметры сброшены');
  }

  /* ------------------------------------------------------------- проект/сброс */
  function maskBindings() {
    const bindings = [];
    state.pipeline.forEach((step, index) => {
      if (step.maskId != null) bindings.push({ index, maskId: step.maskId });
    });
    return bindings;
  }

  function applyMaskBindings(pipeline, bindings) {
    if (!Array.isArray(bindings)) return 0;
    const lib = maskLib();
    let applied = 0;
    for (const binding of bindings) {
      if (!binding || !Number.isInteger(Number(binding.index))) continue;
      const step = (pipeline || [])[Number(binding.index)];
      if (!step) continue;
      const mask = lib ? lib.findMask(state.masks, binding.maskId) : null;
      if (!mask) continue;
      lib.assignToStep(step, mask);
      applied += 1;
    }
    return applied;
  }

  function saveProject() {
    const payload = {
      app: 'dither-studio-web',
      version: 1,
      image: state.sourceName || null,
      pipeline: serializePipeline(),
      tint: state.tint,
      global_mask: serializeGlobalMask(),
      // Библиотека масок и привязки: без них общая маска распалась бы на копии.
      masks: serializeMasks(),
      mask_bindings: maskBindings()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    downloadBlob(blob, 'json');
    announce('Стек сохранён в JSON.');
  }

  async function loadProject(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      if (!payload || !Array.isArray(payload.pipeline)) throw new Error('Нет поля pipeline');
      const pipeline = payload.pipeline
        .filter((step) => step && A.hasEffect(step.effect))
        .map((step) => {
          const created = makeStep(A.resolveEffect(step.effect), step.params);
          created.maskId = step.maskId == null ? null : Number(step.maskId);
          created.mask = step.mask && typeof step.mask === 'object' ? Object.assign({}, step.mask) : null;
          return created;
        });
      if (!pipeline.length) throw new Error('В проекте нет известных эффектов');
      state.pipeline = pipeline;
      state.selected = pipeline[0].uid;
      if (payload.tint) {
        state.tint = DS_TINT.normalize(payload.tint);
        persistTint();
        syncTintUi();
      }
      const globalRaw = payload.global_mask || payload.globalMask;
      state.global.enabled = Boolean(globalRaw && globalRaw.enabled);
      state.global.mask = globalRaw && typeof globalRaw === 'object' ? Object.assign({}, globalRaw) : null;
      if (state.global.mask) delete state.global.mask.enabled;
      // Библиотека масок, если она есть в файле; старый JSON обходится
      // миграцией из step.mask ниже (ensureMaskLibrary).
      const lib = maskLib();
      if (lib && Array.isArray(payload.masks)) {
        state.masks = payload.masks
          .filter((mask) => lib.isMask(mask))
          .map((mask) => lib.cloneMask(mask));
      } else {
        state.masks = [];
      }
      state.activeMaskId = null;
      ensureMaskLibrary();
      applyMaskBindings(state.pipeline, payload.mask_bindings);
      pushHistory();
      refreshAfterPipeline();
      announce(`Загружено ${stepsLabel(pipeline.length)}.`);
    } catch (error) {
      announce(`Не удалось загрузить проект: ${error.message}`, true);
    }
  }

  function resetAll() {
    // Кнопка стоит последней в блоке «Опасное» рядом с «О проекте»: промах
    // мышью не должен стирать работу, поэтому сначала перечисляем последствия.
    const lost = [
      state.pipeline.length ? `стек (${stepsLabel(state.pipeline.length)})` : '',
      state.masks.length ? `маски (${state.masks.length})` : '',
      state.tint && state.tint.enabled ? 'тон' : '',
      state.compare || state.diffMode || state.blink ? 'сравнение' : '',
      state.zoom != null ? 'зум' : ''
    ].filter(Boolean);
    const question = lost.length
      ? `Сбросить всё: ${lost.join(', ')}? Изображение останется открытым.`
      : 'Сбросить настройки просмотра? Изображение останется открытым.';
    if (typeof window.confirm === 'function' && !window.confirm(T(question))) return;
    state.pipeline = [];
    state.selected = null;
    state.masks = [];
    state.selectedMasks = [];
    state.activeMaskId = null;
    state.maskSession = false;
    state.maskSessionOwnsGlobal = false;
    state.global.enabled = false;
    state.global.mask = null;
    state.compare = false;
    $('#compareChk').checked = false;
    setDiffMode(false);
    setBlink(false);
    state.split = 50;
    $('#compareRange').value = '50';
    state.zoom = null;
    state.mode = 'live';
    state.tint = DS_TINT.normalize(DS_TINT.DEFAULT);
    persistTint();
    syncTintUi();
    updateModeUi();
    pushHistory();
    refreshAfterPipeline();
    draw();
    announce('Эффекты и настройки сброшены', false, { label: 'Вернуть', run: undo });
  }

  /* ------------------------------------------------------------------- bind */
  function bind() {
    $$('.rail-btn[data-page]').forEach((button) => {
      button.addEventListener('click', () => {
        const shell = $('#shell');
        if (shell && shell.classList.contains('side-collapsed')) setSideCollapsed(false, true);
        setPage(button.dataset.page);
      });
    });

    $('#helpBtn').addEventListener('click', () => {
      closeMore();
      const dialog = $('#helpDialog');
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    });

    ['#openBtn', '#importBtn', '#emptyOpenBtn'].forEach((selector) => {
      const node = $(selector);
      if (node) node.addEventListener('click', () => $('#fileInput').click());
    });
    $('#fileInput').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      loadFile(file);
    });
    $('#emptySampleBtn').addEventListener('click', openSample);

    $('#exportBtn').addEventListener('click', exportImage);
    $('#tintEnabled').addEventListener('change', (event) => setTint({ enabled: event.target.checked }));
    $('#tintColor').addEventListener('input', (event) => setTint({ color: event.target.value.toUpperCase() }));
    $('#tintMode').addEventListener('change', (event) => setTint({ mode: event.target.value }));
    $('#tintOpacity').addEventListener('input', (event) => setTint({ opacity: Number(event.target.value) / 100 }));
    const colorWs = $('#colorWorkingSpace');
    const colorOs = $('#colorOutputSpace');
    const colorPol = $('#colorPolicySelect');
    if (colorWs) colorWs.addEventListener('change', (event) => setColorSettings({ workingSpace: event.target.value }));
    if (colorOs) colorOs.addEventListener('change', (event) => setColorSettings({ outputSpace: event.target.value }));
    if (colorPol) colorPol.addEventListener('change', (event) => setColorSettings({ policy: event.target.value }));
    syncColorUi();
    const formatSelect = $('#formatSelect');
    if (formatSelect) {
      formatSelect.addEventListener('change', () => {
        const info = formatInfo();
        setStatus(`Формат экспорта: ${info.ext.toUpperCase()}`);
      });
    }

    $('#searchInput').addEventListener('input', (event) => {
      renderLibrary(event.target.value);
      if (state.libraryMode === 'presets') {
        state.presetQuery = event.target.value;
        state.gallerySignature = '';
        renderPresetGallery();
      }
    });
    $('#searchInput').addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && event.target.value) {
        event.target.value = '';
        renderLibrary('');
        if (state.libraryMode === 'presets') {
          state.presetQuery = '';
          state.gallerySignature = '';
          renderPresetGallery();
        }
      }
    });
    const libraryFilters = $('#libraryFilters');
    if (libraryFilters) {
      libraryFilters.addEventListener('click', (event) => {
        const button = event.target.closest('[data-filter]');
        if (!button) return;
        state.libraryFilter = button.dataset.filter;
        renderLibrary();
      });
    }
    const libraryListNode = $('#libraryList');
    // Курсор ушёл со списка — панель убирается (если эффект не закреплён кликом).
    libraryListNode.addEventListener('pointerleave', () => hideLibraryPreview(250));
    libraryListNode.addEventListener('pointerenter', cancelLibraryPreviewHide);
    libraryListNode.addEventListener('click', (event) => {
      const star = event.target.closest('[data-star]');
      if (star) {
        event.stopPropagation();
        if (window.DSPRO && window.DSPRO.toggleFavorite) window.DSPRO.toggleFavorite(star.dataset.star);
        return;
      }
      const button = event.target.closest('[data-effect]');
      if (button) {
        const id = button.dataset.effect;
        // Клик — явный выбор эффекта: предпросмотр закрепляется за ним.
        pinLibraryPreview(id);
        const existing = state.pipeline.find((step) => step.effect === id);
        if (existing) {
          // Повторный клик не удаляет шаг: выделяем его в Pipeline и показываем
          // параметры. Удаление — только осознанно, через шаг или Delete.
          if (state.selected !== existing.uid) {
            selectStep(existing.uid);
          }
          if (!state.inspectorMode) setPage('params');
          announce(`Выбран шаг: ${A.effects[id] ? A.effects[id].name : id}. Удалить — «Удалить шаг» в параметрах.`);
        } else {
          addEffect(id);
        }
      }
    });

    document.addEventListener('click', (event) => {
      const goto = event.target.closest('[data-goto]');
      if (goto) setPage(goto.dataset.goto);
      const preset = event.target.closest('[data-preset]');
      if (preset) applyPreset(preset.dataset.preset);
      const theme = event.target.closest('[data-theme-choice]');
      if (theme) setTheme(theme.dataset.themeChoice);
    });

    $('#clearBtn').addEventListener('click', () => clearPipeline(false));
    $('#resetParamsBtn').addEventListener('click', resetParams);
    const backToLibrary = $('#backToLibraryBtn');
    if (backToLibrary) backToLibrary.addEventListener('click', () => setPage('library'));
    const deleteStepBtn = $('#deleteStepBtn');
    if (deleteStepBtn) {
      deleteStepBtn.addEventListener('click', () => {
        if (state.selected != null) removeStep(state.selected);
      });
    }
    $('#saveProjectBtn').addEventListener('click', () => saveProject());
    $('#loadProjectBtn').addEventListener('click', () => $('#projectInput').click());
    $('#projectInput').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (window.DSPRO && window.DSPRO.loadProjectFile) window.DSPRO.loadProjectFile(file);
      else loadProject(file);
    });
    $('#resetAllBtn').addEventListener('click', resetAll);
    const resetPageBtn = $('#resetAllBtnPage');
    if (resetPageBtn) resetPageBtn.addEventListener('click', resetAll);

    const compareSimilarBtn = $('#compareSimilarBtn');
    if (compareSimilarBtn) compareSimilarBtn.addEventListener('click', openEffectsCompare);
    const compareDialog = $('#compareEffectsDialog');
    if (compareDialog) {
      compareDialog.addEventListener('click', (event) => {
        if (event.target.closest('[data-close-dialog]')) closeCompareDialog();
        const add = event.target.closest('[data-compare-add]');
        if (add) {
          addEffect(add.dataset.compareAdd);
          add.textContent = 'Добавлено';
          add.disabled = true;
        }
      });
      compareDialog.addEventListener('close', () => { /* нативное закрытие по Esc */ });
    }

    const addGroupBtn = $('#addGroupBtn');
    if (addGroupBtn) addGroupBtn.addEventListener('click', () => addGroup());
    const addAdjBtn = $('#addAdjustmentBtn');
    if (addAdjBtn) addAdjBtn.addEventListener('click', () => addAdjustment('color.tone'));

    $('#pipelineList').addEventListener('click', (event) => {
      const action = event.target.closest('[data-action]');
      if (!action) return;
      const item = action.closest('[data-uid]');
      if (!item) return;
      const uidValue = Number(item.dataset.uid);
      const loc = findStepLocation(uidValue);
      if (!loc) return;
      const siblings = loc.list;
      const index = loc.index;
      const targetStep = loc.step;
      const name = action.dataset.action;
      if (name === 'menu') {
        const menu = item.querySelector('.pitem-menu');
        const wasHidden = menu ? menu.hidden : true;
        $$('#pipelineList .pitem-menu').forEach((m) => {
          m.hidden = true;
          const btn = m.parentElement && m.parentElement.querySelector('[data-action="menu"]');
          if (btn) btn.setAttribute('aria-expanded', 'false');
        });
        if (menu && wasHidden) {
          menu.hidden = false;
          action.setAttribute('aria-expanded', 'true');
        }
        return;
      }
      if (name === 'collapse') {
        targetStep.collapsed = !targetStep.collapsed;
        renderPipelineList();
        return;
      }
      if (name === 'select') {
        if (event.detail >= 2 && event.target.closest('.pitem-text')) {
          beginStepRename(targetStep, item);
          return;
        }
        if (state.inspectorMode || targetStep.kind === 'group') {
          selectStep(uidValue);
        } else {
          toggleStepInline(uidValue);
        }
        return;
      }
      if (name === 'toggle') {
        targetStep.enabled = targetStep.enabled === false;
      } else if (name === 'remove') {
        removeStep(uidValue);
        return;
      } else if (name === 'ungroup') {
        ungroupStep(uidValue);
        return;
      } else if (name === 'into-group') {
        const gUid = Number(action.dataset.groupUid);
        moveStepToGroup(uidValue, gUid);
        return;
      } else if (name === 'out-of-group') {
        if (loc.parent) {
          const pLoc = findStepLocation(loc.parent.uid);
          if (pLoc) {
            const [moved] = siblings.splice(index, 1);
            pLoc.list.splice(pLoc.index + 1, 0, moved);
          }
        }
      } else if (name === 'duplicate') {
        const copy = targetStep.kind === 'group'
          ? makeGroupStep(`${targetStep.name || 'Группа'} (копия)`, (targetStep.children || []).map((c) => makeStep(c.effect, Object.assign({}, c.params))))
          : makeStep(targetStep.effect, Object.assign({}, targetStep.params));
        copy.enabled = targetStep.enabled !== false;
        copy.opacity = targetStep.opacity == null ? 1 : targetStep.opacity;
        copy.blend = targetStep.blend || 'normal';
        copy.mask = targetStep.mask ? Object.assign({}, targetStep.mask) : null;
        if (targetStep.kind === 'adjustment') copy.kind = 'adjustment';
        if (targetStep.label) copy.label = targetStep.label;
        siblings.splice(index + 1, 0, copy);
        state.selected = copy.uid;
      } else if (name === 'rename') {
        const menu = item.querySelector('.pitem-menu');
        if (menu) menu.hidden = true;
        beginStepRename(targetStep, item);
        return;
      } else if (name === 'up' && index > 0) {
        const [moved] = siblings.splice(index, 1);
        siblings.splice(index - 1, 0, moved);
      } else if (name === 'down' && index < siblings.length - 1) {
        const [moved] = siblings.splice(index, 1);
        siblings.splice(index + 1, 0, moved);
      } else {
        return;
      }
      pushHistory();
      refreshAfterPipeline();
    });

    const diffButton = $('#diffModeBtn');
    if (diffButton) diffButton.addEventListener('click', () => setDiffMode(!state.diffMode));
    const blinkButton = $('#blinkBtn');
    if (blinkButton) blinkButton.addEventListener('click', () => setBlink(!state.blink));
    $('#compareChk').addEventListener('change', (event) => {
      state.compare = event.target.checked;
      if (state.compare && (state.diffMode || state.blink)) {
        state.diffMode = false;
        if (blinkTimer) {
          window.clearInterval(blinkTimer);
          blinkTimer = null;
        }
        state.blink = false;
        state.blinkPhase = false;
        syncViewButtons();
      }
      updateActions();
      draw();
    });
    $('#compareRange').addEventListener('input', (event) => {
      state.split = Number(event.target.value);
      setRangeFill(event.target);
      draw();
    });
    setRangeFill($('#compareRange'));

    $('#zoomInBtn').addEventListener('click', () => zoomBy(1.25));
    $('#zoomOutBtn').addEventListener('click', () => zoomBy(1 / 1.25));
    $('#fitBtn').addEventListener('click', resetZoom);
    $('#zoomStatus').addEventListener('click', resetZoom);
    const zoom100Btn = $('#zoom100Btn');
    if (zoom100Btn) zoom100Btn.addEventListener('click', setZoom100);

    applyCanvasMat(readCanvasMat(), false);
    const matSelect = $('#matSelect');
    if (matSelect) {
      matSelect.addEventListener('change', () => {
        applyCanvasMat(matSelect.value, true);
        announce(`Фон холста: ${matSelect.options[matSelect.selectedIndex].textContent.toLowerCase()}`);
      });
    }
    wireSideSplitter();

    $$('#modeSeg .seg-btn').forEach((button) => {
      button.addEventListener('click', () => {
        // На телефоне виден только текущий режим: повторный тап переключает
        // по кругу, чтобы не занимать холст тремя кнопками.
        if (window.matchMedia('(max-width: 900px)').matches && button.getAttribute('aria-pressed') === 'true') {
          const modes = ['full', 'live', 'still'];
          const index = modes.indexOf(state.mode);
          setMode(modes[(index + 1) % modes.length]);
          return;
        }
        setMode(button.dataset.mode);
      });
    });
    $('#updateBtn').addEventListener('click', () => renderNow());
    $('#undoBtn').addEventListener('click', undo);
    $('#redoBtn').addEventListener('click', redo);

    const canvas = $('#canvas');
    const shell = $('#canvasScroll');
    shell.addEventListener('wheel', (event) => {
      if (!state.sourceCanvas || !canvas.dataset.ready) return;
      event.preventDefault();
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      zoomBy(Math.exp(-delta * 0.0016), event.clientX, event.clientY);
    }, { passive: false });

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.pointerType === 'touch') return;
      drag = { x: event.clientX, y: event.clientY, left: shell.scrollLeft, top: shell.scrollTop };
      canvas.classList.add('dragging');
      try {
        if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        /* синтетические события без pointerId */
      }
      event.preventDefault();
    });
    canvas.addEventListener('dblclick', (event) => {
      if (event.button !== 0) return;
      // Двойной щелчок по холсту — «вписать в окно», как в графических редакторах.
      resetZoom();
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!drag) return;
      shell.scrollLeft = drag.left - (event.clientX - drag.x);
      shell.scrollTop = drag.top - (event.clientY - drag.y);
    });
    const endDrag = () => {
      if (!drag) return;
      drag = null;
      canvas.classList.remove('dragging');
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', () => { if (!drag) canvas.classList.remove('dragging'); });

    /* --- панорама по пробелу ------------------------------------------------
     * Пока маска активна, её оверлей забирает указатель, и сдвинуть холст
     * было нельзя. Пробел включает временный «ручной» режим: оверлей на это
     * время прозрачен для указателя, правая кнопка/жесты и маска не сбрасываются.
     * Пробел не перехватывается в полях ввода, на кнопках и в диалогах:
     * там он принадлежит элементу (нажатие кнопки, ввод пробела). */
    const shellNode = $('#canvasShell');
    let spacePan = null;
    const isSpaceTargetBusy = (target) => {
      if (!target || !target.closest) return false;
      if (document.querySelector('dialog[open]')) return true;
      return Boolean(target.closest(
        'input, textarea, select, button, a[href], [contenteditable="true"], [role="textbox"]'
      ));
    };
    const setSpaceMode = (on) => {
      if (!shellNode) return;
      shellNode.classList.toggle('space-pan', on);
      if (!on) spacePan = null;
    };
    document.addEventListener('keydown', (event) => {
      if (event.code !== 'Space' && event.key !== ' ') return;
      if (event.repeat || isSpaceTargetBusy(event.target)) return;
      if (!state.sourceCanvas) return;
      event.preventDefault();
      setSpaceMode(true);
    });
    document.addEventListener('keyup', (event) => {
      if (event.code !== 'Space' && event.key !== ' ') return;
      // Даже если фокус уже ушёл в поле — снимаем режим, иначе он залипнет.
      setSpaceMode(false);
    });
    window.addEventListener('blur', () => setSpaceMode(false));
    if (shellNode) {
      shellNode.addEventListener('pointerdown', (event) => {
        if (!shellNode.classList.contains('space-pan')) return;
        if (event.button !== 0) return;
        spacePan = {
          x: event.clientX,
          y: event.clientY,
          left: shell.scrollLeft,
          top: shell.scrollTop,
          id: event.pointerId
        };
        shellNode.classList.add('panning');
        try {
          if (shellNode.setPointerCapture) shellNode.setPointerCapture(event.pointerId);
        } catch (error) { /* синтетические события */ }
        event.preventDefault();
        event.stopPropagation();
      }, true);
      shellNode.addEventListener('pointermove', (event) => {
        if (!spacePan) return;
        shell.scrollLeft = spacePan.left - (event.clientX - spacePan.x);
        shell.scrollTop = spacePan.top - (event.clientY - spacePan.y);
        event.preventDefault();
        event.stopPropagation();
      }, true);
      const endSpacePan = (event) => {
        if (!spacePan) return;
        spacePan = null;
        shellNode.classList.remove('panning');
        if (event) event.stopPropagation();
      };
      shellNode.addEventListener('pointerup', endSpacePan, true);
      shellNode.addEventListener('pointercancel', endSpacePan, true);
    }

    ['#canvasShell', '#emptyState'].forEach((selector) => {
      const node = $(selector);
      node.addEventListener('dragover', (event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      });
      node.addEventListener('drop', (event) => {
        event.preventDefault();
        const file = event.dataTransfer.files && event.dataTransfer.files[0];
        loadFile(file);
      });
    });

    /* Поля, которые набирают текст: печатные клавиши принадлежат им. Ползунки
     * (range), флажки, select и button текст не набирают, поэтому хоткеи после
     * клика по ним раньше молча умирали — так терялся Ctrl+Z. */
    const TEXT_INPUT_TYPES = ['text', 'search', 'number', 'color', 'password', 'email', 'url', 'tel'];
    /* Приложение-уровневые сочетания: их не блокирует даже поле ввода. */
    const APP_META_KEYS = ['s', 'e', 'o', 'b', 't'];

    document.addEventListener('keydown', (event) => {
      const target = event.target;
      const tag = target && target.tagName ? target.tagName : '';
      const type = tag === 'INPUT' ? String(target.type || '').toLowerCase() : '';
      const isTextField = tag === 'TEXTAREA' || (tag === 'INPUT' && TEXT_INPUT_TYPES.includes(type));
      const pro = window.DSPRO || {};
      const meta = event.ctrlKey || event.metaKey;
      const key = (event.key || '').toLowerCase();
      // Модальный диалог монополизирует клавиатуру: снаружи он невидим, и
      // Delete в диалоге экспорта удалял шаг за подложкой. Внутри работают
      // только Escape (нативное закрытие) и собственные обработчики диалога.
      if (document.querySelector('dialog[open]')) return;
      // Текстовое поле забирает печатные клавиши, но не команды приложения.
      if (isTextField && !(meta && APP_META_KEYS.includes(key))) return;
      if (meta && key === '\\') {
        event.preventDefault();
        toggleSideCollapsed();
      } else if (meta && key === 'o' && event.shiftKey) {
        event.preventDefault();
        if (pro.openProjectDialog) pro.openProjectDialog();
      } else if (meta && key === 'o') {
        event.preventDefault();
        $('#fileInput').click();
      } else if (meta && key === 'n') {
        event.preventDefault();
        if (pro.newProject) pro.newProject();
      } else if (meta && key === 's') {
        event.preventDefault();
        if (pro.saveProjectDialog) pro.saveProjectDialog({ saveAs: event.shiftKey });
        else if (state.pipeline.length) saveProject();
      } else if (meta && key === 'c' && (event.shiftKey || (!isTextField && !(window.getSelection && String(window.getSelection()))))) {
        if (state.sourceCanvas) {
          event.preventDefault();
          copyResultToClipboard();
        }
      } else if (meta && key === 'e') {
        event.preventDefault();
        if (state.sourceCanvas) exportImage();
      } else if (meta && key === 'b') {
        event.preventDefault();
        if (pro.openBatch) pro.openBatch();
      } else if (meta && key === 't') {
        event.preventDefault();
        if (state.sourceCanvas) openTransform();
      } else if (meta && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (meta && key === 'y') {
        event.preventDefault();
        redo();
      } else if (meta && key === 'd') {
        event.preventDefault();
        const step = currentStep();
        if (step) {
          const index = state.pipeline.findIndex((entry) => entry.uid === step.uid);
          const copy = makeStep(step.effect, Object.assign({}, step.params));
          copy.opacity = step.opacity;
          copy.blend = step.blend;
          copy.mask = step.mask ? Object.assign({}, step.mask) : null;
          if (step.label) copy.label = step.label;
          state.pipeline.splice(index + 1, 0, copy);
          state.selected = copy.uid;
          pushHistory();
          refreshAfterPipeline();
        }
      } else if (meta && event.key === '0') {
        event.preventDefault();
        resetZoom();
      } else if (meta && event.key === '1') {
        event.preventDefault();
        state.zoom = 1;
        applyZoom();
      } else if (meta && (event.key === '+' || event.key === '=')) {
        event.preventDefault();
        zoomBy(1.25);
      } else if (meta && event.key === '-') {
        event.preventDefault();
        zoomBy(1 / 1.25);
      } else if (state.page === 'mask' && meta && key === 'a') {
        event.preventDefault();
        selectAllMasks();
      } else if (state.page === 'mask' && (event.key === 'Delete' || event.key === 'Backspace')) {
        // На странице «Маска» Delete убирает выделенные маски, а не эффект.
        event.preventDefault();
        removeSelectedMasks();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        // На странице «Маска» Delete не должен сносить эффект: там идёт правка контура.
        if (state.page === 'mask') return;
        const step = currentStep();
        if (!step || state.pipeline.length === 0) return;
        event.preventDefault();
        removeStep(step.uid);
      } else if (key === 'c' && !meta) {
        state.compare = !state.compare;
        $('#compareChk').checked = state.compare;
        updateActions();
        draw();
      } else if (key === 'f' && !meta) {
        resetZoom();
      } else if (event.key === '1' && !meta) {
        state.zoom = 1;
        applyZoom();
      } else if (!meta && (event.key === '+' || event.key === '=')) {
        event.preventDefault();
        zoomBy(1.25);
      } else if (!meta && event.key === '-') {
        event.preventDefault();
        zoomBy(1 / 1.25);
      } else if (!meta && event.key === '0') {
        event.preventDefault();
        resetZoom();
      } else if (!meta && key === 'o' && !event.repeat) {
        // Удержание O показывает оригинал; отпускание возвращает результат.
        state.showOriginal = true;
        draw();
      } else if (!meta && (event.key === '?' || event.key === '/')) {
        event.preventDefault();
        const dialog = $('#helpDialog');
        if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
      } else if (event.key === 'F11') {
        event.preventDefault();
        if (pro.toggleFocus) pro.toggleFocus();
      } else if (event.key === 'F1') {
        event.preventDefault();
        const dialog = $('#helpDialog');
        if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
      } else if (event.key === 'Escape' && pro.escape) {
        pro.escape();
      }
    });

    window.addEventListener('keyup', (event) => {
      if (event.key && event.key.toLowerCase() === 'o' && state.showOriginal) {
        state.showOriginal = false;
        draw();
      }
    });

    window.addEventListener('resize', () => {
      applyZoom();
    });
    if (window.ResizeObserver) {
      const shellNode = $('#canvasShell');
      const observer = new ResizeObserver(() => {
        if (state.zoom == null) applyZoom();
      });
      observer.observe(shellNode);
    }
    window.addEventListener('beforeunload', stopWorker);
    window.addEventListener('beforeunload', (event) => {
      if (!hasUnsavedChanges()) return;
      event.preventDefault();
      event.returnValue = '';
    });
    wireTransform();
    setEngine(window.Worker ? 'Web Worker' : 'JS fallback');
  }

  function clearWorkspace() {
    // Сначала гасим рендеры: поздний кадр от прошлого изображения не должен
    // вернуться на пустой холст (см. тест web_phase1_check.py).
    stopWorker();
    state.generation += 1;
    state.workerGeneration = -1;
    if (blinkTimer) {
      window.clearInterval(blinkTimer);
      blinkTimer = null;
    }
    state.sourceCanvas = null;
    state.sourceBytes = null;
    state.sourceName = '';
    state.sourceMime = '';
    state.sourceType = '';
    state.sourceDpi = null;
    state.sourceWidth = 0;
    state.sourceHeight = 0;
    state.preview = null;
    state.previewScale = 1;
    state.originalCanvas = null;
    state.result = null;
    resetLibraryPreviewSource();
    resetTransformState();
    state.pipeline = [];
    state.selected = null;
    state.expandedStep = null;
    state.masks = [];
    state.activeMaskId = null;
    state.selectedMasks = [];
    state.global = { uid: 'global', enabled: false, mask: null };
    state.maskSession = false;
    state.compare = false;
    state.diffMode = false;
    state.blink = false;
    state.history = [];
    state.historyIndex = -1;
    state.touchedAt = 0;
    state.cacheStats = null;
    const canvas = $('#canvas');
    if (canvas) {
      delete canvas.dataset.ready;
      canvas.width = 0;
      canvas.height = 0;
      canvas.style.width = '';
      canvas.style.height = '';
    }
    const overlay = $('#overlay');
    if (overlay) {
      overlay.width = 0;
      overlay.height = 0;
    }
    const empty = $('#emptyState');
    if (empty) empty.hidden = false;
    const labels = $('#canvasLabels');
    if (labels) labels.hidden = true;
    const histPanel = $('#histPanel');
    if (histPanel) histPanel.hidden = true;
    const sessionBar = $('#maskSessionBar');
    if (sessionBar) sessionBar.hidden = true;
    refreshAfterPipeline();
    updateActions();
    updateStatusDims();
    // Строка состояния не должна помнить шаги прошлого проекта: после очистки
    // там оставалось «3 шага · 139 мс · Web Worker» при пустом Pipeline.
    setStatus('Загрузите изображение или откройте пример.');
    setSpeed(null);
    setEngine('—');
    document.body.classList.add('no-image');
  }

  /* ------------------------------------------------------------------- boot */
  async function copyResultToClipboard() {
    if (!state.sourceCanvas) {
      announce('Сначала откройте изображение.', true);
      return false;
    }
    if (!navigator.clipboard || typeof navigator.clipboard.write !== 'function' || typeof ClipboardItem === 'undefined') {
      announce('Копирование изображений в буфер обмена не поддерживается этим браузером.', true);
      return false;
    }
    setStatus('Копирование результата…');
    try {
      let width = state.sourceWidth;
      let height = state.sourceHeight;
      let canvas = null;
      try {
        const rendered = await renderFullResult();
        width = rendered.width;
        height = rendered.height;
        canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').putImageData(
          new ImageData(new Uint8ClampedArray(rendered.data), width, height),
          0,
          0
        );
      } catch (_err) {
        const visible = $('#canvas');
        if (visible && visible.width && visible.height) {
          canvas = visible;
          width = visible.width;
          height = visible.height;
        }
      }
      if (!canvas) throw new Error(T('Нет готового результата для копирования'));
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('PNG encode failed'))), 'image/png');
      });
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      const msg = `${T('Результат скопирован в буфер обмена')} (${width}×${height} px)`;
      setStatus(msg);
      announce(msg);
      return true;
    } catch (error) {
      const msg = error && error.message ? error.message : T('Не удалось скопировать изображение');
      setStatus(msg);
      announce(msg, true);
      return false;
    }
  }

  function wireClipboardPaste() {
    window.addEventListener('paste', (event) => {
      if (document.querySelector('dialog[open]')) return;
      const dt = event.clipboardData;
      if (!dt) return;
      const items = dt.items ? Array.from(dt.items) : [];
      const imageItem = items.find((item) => item && item.kind === 'file' && /^image\//i.test(item.type || ''));
      if (!imageItem) return;
      const target = event.target;
      const tag = target && target.tagName ? target.tagName : '';
      const type = tag === 'INPUT' ? String(target.type || '').toLowerCase() : '';
      const isTextField = tag === 'TEXTAREA' || (tag === 'INPUT' && TEXT_INPUT_TYPES.includes(type));
      if (isTextField && dt.getData && dt.getData('text/plain')) return;
      const file = imageItem.getAsFile();
      if (!file) return;
      event.preventDefault();
      loadFile(file);
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const isRemoteHttps = location.protocol === 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1';
    const forceLocalPwa = /(?:^|[?&])pwa=1(?:&|$)/.test(location.search || '');
    if (!isRemoteHttps && !forceLocalPwa) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
        /* офлайн-кэш необязателен */
      });
    }, { once: true });
  }

  async function pickColorFromCanvas(onColor) {
    if (typeof window.EyeDropper === 'function') {
      try {
        const picker = new window.EyeDropper();
        const result = await picker.open();
        if (result && result.sRGBHex) {
          const hex = result.sRGBHex.toUpperCase();
          if (typeof onColor === 'function') onColor(hex);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(hex).catch(() => {});
          }
          announce(`${T('Пипетка')}: ${hex}`);
          return hex;
        }
      } catch (_err) {
        return null;
      }
    }
    const canvas = $('#canvas');
    if (!canvas || !canvas.width || !canvas.height) return null;
    announce(T('Пипетка: нажмите на любой пиксель холста (Esc — отмена)'));
    return new Promise((resolve) => {
      const cleanup = () => {
        canvas.style.cursor = '';
        canvas.removeEventListener('click', onClick, true);
        window.removeEventListener('keydown', onKey, true);
      };
      const onKey = (ev) => {
        if (ev.key === 'Escape') {
          cleanup();
          resolve(null);
        }
      };
      const onClick = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const rect = canvas.getBoundingClientRect();
        const px = Math.min(canvas.width - 1, Math.max(0, Math.floor(((ev.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width)));
        const py = Math.min(canvas.height - 1, Math.max(0, Math.floor(((ev.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height)));
        const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(px, py, 1, 1).data;
        const hex = `#${[d[0], d[1], d[2]].map((n) => n.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
        cleanup();
        if (typeof onColor === 'function') onColor(hex);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(hex).catch(() => {});
        }
        announce(`${T('Пипетка')}: ${hex}`);
        resolve(hex);
      };
      canvas.style.cursor = 'crosshair';
      canvas.addEventListener('click', onClick, true);
      window.addEventListener('keydown', onKey, true);
    });
  }

  function wireTopbarCommandAndEyedropper() {
    const cmdBtn = $('#cmdPaletteBtn');
    if (cmdBtn) {
      cmdBtn.addEventListener('click', () => {
        if (window.DSA_CMDPAL && typeof window.DSA_CMDPAL.open === 'function') {
          window.DSA_CMDPAL.open();
        }
      });
    }
    const canvas = $('#canvas');
    if (canvas) {
      canvas.addEventListener('click', (event) => {
        if (!event.altKey || !state.sourceCanvas) return;
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = Math.min(canvas.width - 1, Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * canvas.width)));
        const py = Math.min(canvas.height - 1, Math.max(0, Math.floor(((event.clientY - rect.top) / rect.height) * canvas.height)));
        const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(px, py, 1, 1).data;
        const hex = `#${[d[0], d[1], d[2]].map((n) => n.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(hex).catch(() => {});
        }
        setStatus(`${T('Пипетка')}: ${hex} (${px}, ${py})`);
        announce(`${T('Пипетка')}: ${hex}`);
      });
    }
  }

  window.DSAPP = {
    clearWorkspace,
    copyResultToClipboard,
    pickColorFromCanvas,
    openMore,
    openTransform,
    applyTransform,
    resetTransform,
    sourceBytesForSave,
    transformSpecOf: () => (transformState ? cloneTransform(transformState) : null),
    state,
    A,
    loadUserPalettes,
    getUserPalettes: () => userPalettes,
    T,
    $,
    $$,
    clamp,
    escapeHtml,
    svgIcon,
    formatNumber,
    formatPixels,
    stepsLabel,
    announce,
    setStatus,
    setBusy,
    setEngine,
    setSpeed,
    updateActions,
    scheduleRender,
    renderNow,
    renderPreviewNow,
    getColorState: () => state.color,
    setColorState: (next, opts) => setColorSettings(next, opts),
    supportsDisplayP3Canvas,
    serializePipeline,
    serializeMasks,
    serializeGlobalMask,
    makeStep,
    makeGroupStep,
    addGroup,
    addAdjustment,
    ungroupStep,
    moveStepToGroup,
    findStepLocation,
    flattenSteps,
    currentStep,
    selectStep,
    removeStep,
    addMask,
    addMaskForStep,
    activateMask,
    pickMask,
    setMaskEditMode,
    combineMasksWithOp,
    dropActiveMask,
    dropMask,
    duplicateMask,
    renameMask,
    enterMaskSession,
    exitMaskSession,
    assignMaskToStep,
    renderMaskLibrary,
    maskBindings,
    applyMaskBindings,
    removeUnionSource,
    applyPreset,
    refreshAfterPipeline,
    renderLibrary,
    renderPresets,
    renderPresetGallery,
    setLibraryMode,
    refreshPresetsUi,
    allPresets,
    activePresetKey,
    loadCustomPresets,
    getCustomPresets,
    saveCustomPresetsMap,
    migrateCustomPresets,
    addCustomPreset,
    updateCustomPreset,
    removeCustomPreset,
    loadPresetFavorites,
    togglePresetFavorite,
    saveCurrentAsPreset,
    renderParams,
    setPage,
    draw,
    applyZoom,
    zoomBy,
    resetZoom,
    downloadBlob,
    loadFile,
    setSource,
    openSample,
    saveProject,
    loadProject,
    resetAll,
    pushHistory,
    restoreHistory,
    undo,
    redo,
    updateModeUi,
    setTint,
    syncTintUi,
    hasUnsavedChanges,
    confirmDiscard,
    applyCanvasMat,
    readCanvasMat,
    setRangeFill,
    renderFullResult,
    renderImageInWorker,
    renderDirect,
    applyTintTo,
    CAT_COLORS,
    PRESETS,
    MAX_SOURCE_PIXELS,
    MAX_FULL_PIXELS,
    MAX_PREVIEW
  };

  function boot() {
    readTheme();
    restoreLayout();
    wireHistogram();
    restoreHistCollapsed();
    wireInspector();
    wireSideOverlay();
    syncInspector();
    syncPanel();
    wireInspSplitter();
    const sideToggle = $('#sideToggleBtn');
    if (sideToggle) sideToggle.addEventListener('click', toggleSideCollapsed);
    const panelButton = $('#panelBtn');
    if (panelButton) {
      panelButton.addEventListener('click', () => {
        state.inspectorHidden = !state.inspectorHidden;
        state.inspectorUserClosed = state.inspectorHidden;
        if (!state.inspectorHidden && sideIsOverlay()) setSideCollapsed(true, false);
        persistInspectorHidden();
        syncInspector();
      });
    }
    const moreButton = $('#moreBtn');
    if (moreButton) moreButton.addEventListener('click', openMore);
    const timelineButton = $('#timelineBtn');
    if (timelineButton) {
      timelineButton.addEventListener('click', () => {
        if (window.DSA_TIMELINE) window.DSA_TIMELINE.open();
      });
    }
    const maskExitBtn = $('#maskSessionExitBtn');
    if (maskExitBtn) maskExitBtn.addEventListener('click', exitMaskSession);
    const moreClose = $('#moreCloseBtn');
    if (moreClose) moreClose.addEventListener('click', closeMore);
    const moreDialog = $('#moreDialog');
    if (moreDialog) {
      moreDialog.addEventListener('click', (event) => {
        if (event.target === moreDialog) closeMore();
      });
    }
    document.addEventListener('click', (event) => {
      if (!event.target.closest('.pitem-menu-wrap')) {
        $$('#pipelineList .pitem-menu').forEach((m) => {
          m.hidden = true;
          const btn = m.parentElement && m.parentElement.querySelector('[data-action="menu"]');
          if (btn) btn.setAttribute('aria-expanded', 'false');
        });
      }
    });

    const rail = $('#rail');
    if (rail) {
      rail.addEventListener('keydown', (event) => {
        if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
        const buttons = $$('.rail-btn', rail).filter((b) => !b.hidden && getComputedStyle(b).display !== 'none');
        const idx = buttons.indexOf(document.activeElement);
        if (idx < 0) return;
        event.preventDefault();
        let next = idx;
        if (event.key === 'ArrowDown') next = (idx + 1) % buttons.length;
        else if (event.key === 'ArrowUp') next = (idx - 1 + buttons.length) % buttons.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = buttons.length - 1;
        buttons[next].focus();
      });
    }

    const presetsButton = $('#presetsBtn');
    if (presetsButton) presetsButton.addEventListener('click', openGallery);
    const galleryButton = $('#openGalleryBtn');
    if (galleryButton) {
      galleryButton.addEventListener('click', () => {
        openGallery();
        if (window.DSPRO && window.DSPRO.closeSheet) window.DSPRO.closeSheet(true);
      });
    }
    window.addEventListener('resize', () => {
      syncInspector();
      syncPanel();
    });
    $$('#libraryMode [data-mode]').forEach((button) => {
      button.addEventListener('click', () => setLibraryMode(button.dataset.mode));
    });
    renderLibrary('');
    migrateCustomPresets();
    renderPresets();
    renderThemes();
    bind();
    wireClipboardPaste();
    wireTopbarCommandAndEyedropper();
    registerServiceWorker();
    syncTintUi();
    setPage('library');
    updateActions();
    openSample();
    updateModeUi();
    pushHistory();
    // Демо-кадр — пример, а не несохранённый проект: иначе браузер сразу
    // просит подтверждение при закрытии вкладки.
    state.savedAt = state.touchedAt;
    if (window.DSPRO && window.DSPRO.init) window.DSPRO.init();
  }

  boot();
})();
