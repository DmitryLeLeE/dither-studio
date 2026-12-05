/* Dither Studio — Russian/English UI layer for the static site and web app.
 *
 * The Russian text stays in the source markup and algorithm catalogue; this
 * file translates rendered text nodes and a handful of dynamic status strings.
 * The original text is cached on each node, so switching back to Russian does
 * not need a reload and does not lose the current web-app image or pipeline.
 */
(() => {
  'use strict';

  const EN = Object.freeze({
    // -- app shell ---------------------------------------------------------
    'Dither Studio Web — дизеринг и глитч в браузере': 'Dither Studio Web — dithering and glitch in the browser',
    'Браузерная версия Dither Studio: 35 реальных эффектов, pipeline, пресеты, загрузка и полноразмерный экспорт. Работает локально, без сервера и загрузки файлов.': 'The browser edition of Dither Studio: 35 real effects, a pipeline, presets, image loading and full-resolution export. Runs locally, with no server or uploads.',
    '49 эффектов: дизеринг, растры, печатная графика, ретро и глитч. Изображение не покидает ваш компьютер.': '49 effects: dithering, halftones, printmaking, retro and glitch. Your image never leaves your computer.',
    'Dither Studio — на главную': 'Dither Studio — home',
    'Разделы': 'Sections',
    'Параметры': 'Parameters',
    'Библиотека эффектов': 'Effect library',
    'Справка': 'Help',
    'Инспектор': 'Inspector',
    'Холст': 'Canvas',
    'Граница сравнения': 'Comparison divider',
    'Результат обработки': 'Processed result',
    'Масштаб': 'Zoom',
    'Уменьшить': 'Zoom out',
    'Сбросить масштаб': 'Reset zoom',
    'Увеличить': 'Zoom in',
    'По размеру окна': 'Fit to window',
    'Режим рендера': 'Render mode',
    'Полный рендер 1:1': 'Full 1:1 render',
    'Пересчёт на каждое изменение': 'Re-render on every change',
    'Пересчёт по отпусканию слайдера': 'Re-render when a slider is released',
    'Обновить превью': 'Refresh preview',
    'Отменить (Ctrl+Z)': 'Undo (Ctrl+Z)',
    'Отменить': 'Undo',
    'Повторить (Ctrl+Shift+Z)': 'Redo (Ctrl+Shift+Z)',
    'Повторить': 'Redo',
    'Импорт, экспорт, пресеты': 'Import, export and presets',
    'Знак Dither Studio': 'Dither Studio mark',
    'Формат экспорта': 'Export format',
    'Включить тон': 'Enable tint',
    'Цвет тона': 'Tint colour',
    'Режим наложения тона': 'Tint blend mode',
    'Непрозрачность тона': 'Tint opacity',
    'Время рендера': 'Render time',
    'Вычислитель': 'Renderer',
    'Файлы не покидают браузер': 'Files never leave the browser',
    'Нет изображения': 'No image',
    'Открыть': 'Open',
    'загрузите файл или откройте пример': 'open a file or load the sample',
    'На сайт': 'Website',
    'Сброс': 'Reset',
    'Библиотека': 'Library',
    'Очистить': 'Clear',
    'Сохранить .json': 'Save .json',
    'Загрузить .json': 'Load .json',
    'Сравнить': 'Compare',
    'Перетащите изображение': 'Drop an image',
    'PNG, JPEG, WebP или TIFF. Файл остаётся на вашем компьютере.': 'PNG, JPEG, WebP or TIFF. The file stays on your computer.',
    'Выбрать файл': 'Choose file',
    'Посмотреть пример': 'View the sample',
    'Рендер…': 'Rendering…',
    'Оригинал': 'Original',
    'Результат': 'Result',
    'Импорт': 'Import',
    'Формат': 'Format',
    'Файл не выбран': 'No file selected',
    'Тон': 'Tint',
    'Режим': 'Mode',
    'Умножение': 'Multiply',
    'Экран': 'Screen',
    'Перекрытие': 'Overlay',
    'Мягкий свет': 'Soft light',
    'Цвет': 'Colour',
    'Непрозрачность': 'Opacity',
    'Пресеты': 'Presets',
    'Оформление': 'Appearance',
    'Розовая тема. Другие темы отключены.': 'Rose theme. Other themes are disabled.',
    'Сбросить всё': 'Reset all',
    'Загрузите изображение или откройте пример.': 'Open an image or load the sample.',
    '— мс': '— ms',
    'локально': 'local',
    'Режимы рендера': 'Render modes',
    '— превью пересчитывается на каждое изменение.': ' — the preview re-renders on every change.',
    '— только по отпусканию слайдера или кнопке «Обновить».': ' — only when a slider is released or “Refresh preview” is pressed.',
    '— полный рендер 1:1, пока режим включён.': ' — a full 1:1 render while the mode is active.',
    'Горячие клавиши': 'Keyboard shortcuts',
    '— открыть файл': ' — open a file',
    '— сохранить проект': ' — save the project',
    '— экспорт': ' — export',
    '— отмена и повтор': ' — undo and redo',
    '— по размеру окна,': ' — fit to window,',
    'Колесо мыши — зум к курсору.': 'Mouse wheel — zoom around the cursor.',
    'Перетаскивание — панорама.': 'Drag — pan the canvas.',
    'Перетащите файл в окно, чтобы открыть его.': 'Drop a file into the window to open it.',
    'Данные': 'Data',
    'Всё считается локально в браузере: файлы не уходят на сервер. Web-версия ограничена 24 Мп.': 'Everything runs locally in the browser: files are never sent to a server. The web edition is limited to 24 MP.',
    'Исходники': 'Source code',
    'О проекте': 'About the project',
    'Закрыть': 'Close',
    'Поиск эффекта': 'Search effects',
    '0 шагов': '0 steps',
    'Рендер…': 'Rendering…',
    'Случайность': 'Randomness',
    'Цвет и палитра': 'Colour & palette',
    'Основные': 'Main',
    'новый': 'new',
    'Случайное зерно': 'Random seed',
    'Группа сброшена': 'Group reset',
    'Параметры сброшены': 'Parameters reset',
    'Pipeline сохранён в JSON.': 'Pipeline saved to JSON.',
    'Нет поля pipeline': 'No pipeline field',
    'В проекте нет известных эффектов': 'The project contains no known effects',
    'Состояние сброшено': 'State reset',
    'Ничего не найдено.': 'Nothing found.',
    'Настроить шаг': 'Edit step',
    'Выключить шаг': 'Disable step',
    'Включить шаг': 'Enable step',
    'Выше': 'Up',
    'Ниже': 'Down',
    'Дублировать': 'Duplicate',
    'Удалить': 'Delete',
    'Pipeline пуст. Добавьте эффект в библиотеке — шаги применяются сверху вниз.': 'The pipeline is empty. Add an effect from the library — steps run from top to bottom.',
    'Добавлен шаг': 'Step added',
    'Pipeline очищен': 'Pipeline cleared',
    'Отменено': 'Undone',
    'Повторено': 'Redone',
    'Браузер не смог создать файл.': 'The browser could not create the file.',
    'Экспорт…': 'Exporting…',
    'Экспорт в полном разрешении…': 'Exporting at full resolution…',
    'Ошибка экспорта.': 'Export failed.',
    'Ошибка рендера.': 'Render failed.',
    'Полный рендер…': 'Full render…',
    'Чтение файла…': 'Reading file…',
    'Не удалось открыть файл': 'Could not open the file',
    'Web-версия ограничена 24 Мп. Для больших файлов используйте Windows-версию.': 'The web edition is limited to 24 MP. Use the Windows app for larger files.',
    'Это не изображение. Выберите PNG, JPEG, WebP или TIFF.': 'This is not an image. Choose a PNG, JPEG, WebP or TIFF file.',
    'Ошибка чтения файла.': 'Could not read the file.',
    'Web Worker недоступен': 'Web Worker unavailable',
    'Ошибка рендера': 'Render error',
    'Полный рендер ограничен 24 Мп. Для больших файлов используйте Windows-версию.': 'The full render is limited to 24 MP. Use the Windows app for larger files.',
    'Изображение': 'Image',
    'По умолчанию': 'Default',
    'Розовая': 'Rose',
    'Дизеринг': 'Dithering',
    'Растр': 'Halftone',
    'Искажение': 'Distort',
    'Цвет': 'Colour',

    // -- effect catalogue (web) -------------------------------------------
    'Диффузия ошибки': 'Error diffusion',
    'Floyd–Steinberg и другие ядра, Riemersma по кривой Гильберта.': 'Floyd–Steinberg and other kernels, plus Riemersma along a Hilbert curve.',
    'Алгоритм': 'Algorithm',
    'Серпантин': 'Serpentine',
    'Байер': 'Bayer',
    'Пороговая матрица 2×2…16×16.': 'A 2×2…16×16 threshold matrix.',
    'Матрица': 'Matrix',
    'Порог по маске с подавленными низкими частотами.': 'Threshold mask with suppressed low frequencies.',
    'Порог': 'Threshold',
    'Два цвета с настраиваемой мягкостью границы.': 'Two colours with adjustable edge softness.',
    'Мягкость': 'Softness',
    'Чернила': 'Ink',
    'Бумага': 'Paper',
    'Случайный дизеринг': 'Random dithering',
    'Равномерный шум вместо матрицы порогов.': 'Uniform noise instead of a threshold matrix.',
    'Зерно': 'Seed',
    'AM-растр': 'AM halftone',
    'Поворотный точечный растр с формой точки и dot gain.': 'Rotated dot screen with dot shapes and dot gain.',
    'Ячейка, px': 'Cell, px',
    'Угол, °': 'Angle, °',
    'Форма': 'Shape',
    'Краска': 'Ink',
    'CMYK-растр': 'CMYK halftone',
    'Генерация чёрного, предел краски, четыре угла 15/75/0/45°.': 'Black generation, ink limit and four screen angles: 15/75/0/45°.',
    'Генерация чёрного': 'Black generation',
    'Предел краски, %': 'Ink limit, %',
    'Riso: две краски': 'Riso: two inks',
    'Две краски с раздельными растрами, сдвигом приводки и зерном.': 'Two inks with separate screens, misregistration and grain.',
    'Угол краски 1': 'Ink 1 angle',
    'Угол краски 2': 'Ink 2 angle',
    'Прирост точки': 'Dot gain',
    'Плотность краски 2': 'Ink 2 density',
    'Сдвиг приводки': 'Misregistration',
    'Краска 1': 'Ink 1',
    'Краска 2': 'Ink 2',
    'Стохастический растр (FM)': 'Stochastic screen (FM)',
    'Blue-noise растр без углов и розетки.': 'Blue-noise screen without angles or a rosette.',
    'Скан-линии': 'Scanlines',
    'Тёмные строки с регулируемым шагом и плотностью.': 'Dark lines with adjustable spacing and density.',
    'Шаг, px': 'Spacing, px',
    'Толщина': 'Thickness',
    'Плотность': 'Density',
    'CRT-экран': 'CRT screen',
    'Скан-линии, виньетка и RGB-маска.': 'Scanlines, vignette and an RGB mask.',
    'Шаг линий': 'Line spacing',
    'Виньетка': 'Vignette',
    'RGB-маска': 'RGB mask',
    'Дрожание строк, хроматический сдвиг, трекинг и зерно.': 'Line jitter, chroma shift, tracking and grain.',
    'Дрожание, px': 'Jitter, px',
    'Сдвиг цвета, px': 'Chroma shift, px',
    'Трекинг': 'Tracking',
    'Выпадения': 'Dropouts',
    'LCD-экран (Game Boy)': 'LCD screen (Game Boy)',
    'Крупные пиксели DMG, сетка матрицы, послесвечение и свечение.': 'Large DMG pixels, matrix grid, ghosting and glow.',
    'Сетка': 'Grid',
    'Послесвечение': 'Ghosting',
    'Свечение': 'Glow',
    'Плёнка 35 мм': '35 mm film',
    'Зерно по светам и теням, гало вокруг бликов, дрожание кадра, пыль и царапины.': 'Grain in highlights and shadows, halation around bright areas, gate weave, dust and scratches.',
    'Гало': 'Halation',
    'Дрожание кадра, px': 'Gate weave, px',
    'Пыль': 'Dust',
    'Царапины': 'Scratches',
    'Выцветание': 'Fade',
    'Тепло': 'Warmth',
    'Зерно кадра': 'Frame seed',
    'CRT-маска': 'CRT mask',
    'Апертурная решётка RGB или слот-маска.': 'RGB aperture grille or slot mask.',
    'Тип': 'Type',
    'Апертурная': 'Aperture grille',
    'Слот-маска': 'Slot mask',
    'Масштаб, px': 'Scale, px',
    'Компенсация': 'Compensation',
    'Хроматическая аберрация': 'Chromatic aberration',
    'Сдвиг или радиальное расхождение R/B.': 'R/B shift or radial separation.',
    'Сдвиг': 'Shift',
    'Радиальное': 'Radial',
    'Смещение, px': 'Offset, px',
    'Радиальное затемнение с настраиваемым цветом краёв.': 'Radial darkening with an adjustable edge colour.',
    'Начало': 'Start',
    'Цвет краёв': 'Edge colour',
    'Постеризация': 'Posterize',
    'Ограничение числа уровней на канал.': 'Limit the number of levels per channel.',
    'Уровней': 'Levels',
    'Дуотон': 'Duotone',
    'Две краски по яркости.': 'Two inks mapped to luminance.',
    'Тени': 'Shadows',
    'Свет': 'Highlights',
    'Пикселизация': 'Pixelate',
    'Средний цвет блока, без «дыр» на границах.': 'Average block colour, with no gaps at the edges.',
    'Блок, px': 'Block, px',
    'Slice-глитч': 'Slice glitch',
    'Сдвиг случайных горизонтальных срезов.': 'Shift random horizontal slices.',
    'Срезов': 'Slices',
    'Сдвиг, px': 'Shift, px',
    'Смещение блоков': 'Block displacement',
    'Прямоугольные фрагменты переносятся из других мест кадра.': 'Rectangular fragments are copied from elsewhere in the frame.',
    'Блоков': 'Blocks',
    'Размер, px': 'Size, px',
    'Заворачивать': 'Wrap',
    'Сдвиг каналов': 'Channel shift',
    'Красный и синий каналы расходятся по X/Y.': 'Red and blue channels separate along X/Y.',
    'Сдвиг X, px': 'X shift, px',
    'Сдвиг Y, px': 'Y shift, px',
    'Шум': 'Noise',
    'Цветной или монохромный шум с зерном.': 'Colour or monochrome noise with a seed.',
    'Монохром': 'Monochrome',
    'Сортировка ярких участков строк или столбцов.': 'Sort bright runs of rows or columns.',
    'Ось': 'Axis',
    'Строки': 'Rows',
    'Столбцы': 'Columns',
    'По убыванию': 'Descending',
    'Датамош': 'Datamosh',
    'Макроблоки по вектору движения и цветовой хвост.': 'Macroblocks along a motion vector, with a colour smear.',
    'Макроблок, px': 'Macroblock, px',
    'Смещение': 'Intensity',
    'Хвост цвета': 'Colour smear',
    'JPEG-повреждение': 'JPEG damage',
    'Блочные артефакты сжатия, ringing и потерянные макроблоки.': 'Block compression artefacts, ringing and lost macroblocks.',
    'Качество': 'Quality',
    'Повреждение': 'Corruption',
    'Ч/б': 'B&W',
    'Взвешенная яркость Rec. 709 с регулируемой силой.': 'Weighted Rec. 709 luminance with adjustable strength.',
    'Экспозиция, контраст, гамма и насыщенность.': 'Exposure, contrast, gamma and saturation.',
    'Экспозиция': 'Exposure',
    'Контраст': 'Contrast',
    'Гамма': 'Gamma',
    'Насыщенность': 'Saturation',
    'Ближайший цвет палитры без дизеринга.': 'Nearest palette colour without dithering.',

    // -- web presets -------------------------------------------------------
    'Game Boy · камера': 'Game Boy camera',
    'Газетный растр': 'Newsprint',
    'CMYK-печать': 'CMYK press',
    'Riso · две краски': 'Riso · two inks',
    'Amber-терминал': 'Amber terminal',

    // -- parameter options ------------------------------------------------
    'Круг': 'Round',
    'Квадрат': 'Square',
    'Ромб': 'Diamond',
    'Линия': 'Line',
    'Эллипс': 'Ellipse',
    'Палитра': 'Palette',
    'Сила': 'Strength',
    'Пиксель, px': 'Pixel, px',
    'Порог': 'Threshold',
    'Чернила': 'Ink',
    'Бумага': 'Paper',
    'Зерно': 'Seed',
    '2×2': '2×2',
    '4×4': '4×4',
    '8×8': '8×8',
    '16×16': '16×16',
    'Обычный': 'Normal',
    'Умножение': 'Multiply',
    'Экран': 'Screen',
    'Перекрытие': 'Overlay',
    'Мягкий свет': 'Soft light',
    'Цвет': 'Colour',
    'Горизонтально': 'Horizontal',
    'Вертикально': 'Vertical',
    'Среднее': 'Average',
    'Центр': 'Centre',
    'Чёрный': 'Black',
    'Белый': 'White',
    'Серый': 'Grey',
    'Красный': 'Red',
    'Зелёный': 'Green',
    'Синий': 'Blue',
    'Гауссов': 'Gaussian',
    'Равномерный': 'Uniform',
    'Яркость': 'Luminance',
    'Максимум': 'Maximum',
    'Обратный порядок': 'Reverse order',
    'Заворачивать': 'Wrap',
    'Строки': 'Rows',
    'Столбцы': 'Columns',
    'По возрастанию': 'Ascending',
    'По убыванию': 'Descending',
    'Монохромный': 'Monochrome',
    'Цветной': 'Colour',
    'Сдвиг': 'Shift',
    'Радиальное': 'Radial',
    'Апертурная': 'Aperture grille',
    'Слот-маска': 'Slot mask',
    '1-Bit': '1-Bit',
    '1-Bit (чёрный/белый)': '1-Bit (black/white)',
    'Game Boy DMG': 'Game Boy DMG',
    'Commodore 64': 'Commodore 64',
    'IBM CGA 16': 'IBM CGA 16',
    'PICO-8': 'PICO-8',
    'ZX Spectrum': 'ZX Spectrum',
    'NES (54 цвета)': 'NES (54 colours)',
    'Teletext': 'Teletext',
    'Amber CRT': 'Amber CRT',
    'Green CRT': 'Green CRT',
    'Чёрно-белая': 'Black & white',
    'Чёрно-белая (1-bit)': 'Black & white (1-bit)',
    'Серый 16': 'Grey 16',
    'Серый 256': 'Grey 256',
    'Web-safe 216': 'Web-safe 216',
    'Адаптивная': 'Adaptive',
    'Своя': 'Custom',
    'Адаптивная (из изображения)': 'Adaptive (from image)',
    'Своя палитра': 'Custom palette',
    'R и B': 'R and B',
    'Только R': 'R only',
    'Только B': 'B only',
    'Sierra (3 строки)': 'Sierra (3 rows)',
    'Sierra (2 строки)': 'Sierra (2 rows)',
    'Riemersma (кривая Гильберта)': 'Riemersma (Hilbert curve)',
    'Floyd–Steinberg': 'Floyd–Steinberg',
    'Jarvis–Judice–Ninke': 'Jarvis–Judice–Ninke',
    'Stucki': 'Stucki',
    'Burkes': 'Burkes',
    'Sierra Lite': 'Sierra Lite',
    'Atkinson': 'Atkinson',
    'Oklab (перцептивное)': 'Oklab (perceptual)',
    'RGB (классика)': 'RGB (classic)',

    // -- dynamic status fragments ----------------------------------------
    'Превью': 'Preview',
    'Полный рендер': 'Full render',
    'Экспорт': 'Export',
    'Экспорт готов': 'Export complete',
    'Открыто': 'Opened',
    'Загружено': 'Loaded',
    'Добавлен шаг': 'Step added',
    'Пресет': 'Preset',
    'Формат экспорта': 'Export format',
    'Отменено': 'Undone',
    'Повторено': 'Redone',
    'JS fallback': 'JS fallback',
    'Web Worker': 'Web Worker',
    'мс': 'ms',
  });

  const IMAGE_EN = {
    'screenshot-main.png': 'screenshot-en-main.png',
    'screenshot-pink.png': 'screenshot-en-main.png',
    'screenshot-library.png': 'screenshot-en-library.png',
    'screenshot-pipeline.png': 'screenshot-en-pipeline.png',
    'screenshot-mask.png': 'screenshot-en-mask.png',
    'screenshot-export.png': 'screenshot-en-export.png',
    'screenshot-100.png': 'screenshot-en-100.png',
    'screenshot-web.png': 'screenshot-en-web.png',
  };

  const EXTRA = [];

  const PATTERNS = [
    [/^(\d+) (шаг|шага|шагов)$/, (m) => `${m[1]} ${m[1] === '1' ? 'step' : 'steps'}`],
    [/^(\d+) (эффект|эффекта|эффектов)$/, (m) => `${m[1]} ${m[1] === '1' ? 'effect' : 'effects'}`],
    [/^(\d+) из (\d+)$/, (m) => `${m[1]} of ${m[2]}`],
    [/^Эффектов в реестре: (\d+)$/, (m) => `Effects in registry: ${m[1]}`],
    [/^Пресетов в реестре: (\d+)$/, (m) => `Presets in registry: ${m[1]}`],
    [/^(\d+) (пресет|пресета|пресетов)$/, (m) => `${m[1]} ${m[1] === '1' ? 'preset' : 'presets'}`],
    [/^(\d+) мс$/, (m) => `${m[1]} ms`],
    [/^Открыто: (.+)$/, (m) => `Opened: ${m[1]}`],
    [/^Рендер… (\d+)\/(\d+)$/, (m) => `Rendering… ${m[1]}/${m[2]}`],
    [/^Экспорт: (.+)$/, (m) => `Export: ${m[1]}`],
    [/^Экспорт готов · (.*)$/, (m) => `Export complete · ${m[1]}`],
    [/^Оригинал · (.*)$/, (m) => `Original · ${m[1]}`],
    [/^Оригинал 1:1 · (.*)$/, (m) => `Original 1:1 · ${m[1]}`],
    [/^Превью · (.*)$/, (m) => `Preview · ${m[1]}`],
    [/^Полный рендер 1:1 · (.*)$/, (m) => `Full 1:1 render · ${m[1]}`],
    [/^Полный рендер не удался: (.*)$/, (m) => `Full render failed: ${m[1]}`],
    [/^Экспорт не удался: (.*)$/, (m) => `Export failed: ${m[1]}`],
    [/^Не удалось открыть изображение: (.*)$/, (m) => `Could not open the image: ${m[1]}`],
    [/^Не удалось загрузить проект: (.*)$/, (m) => `Could not load the project: ${m[1]}`],
    [/^Загружено (.*)\.$/, (m) => `Loaded ${m[1]}.`],
    [/^Добавлен шаг: (.*)$/, (m) => `Step added: ${m[1]}`],
    [/^Пресет: (.*)$/, (m) => `Preset: ${m[1]}`],
    [/^Формат экспорта: (.*)$/, (m) => `Export format: ${m[1]}`],
    [/^Сбросить группу «(.*)»$/, (m) => `Reset group “${translate(m[1])}”`],
    [/^Сбросить группу (.*)$/, (m) => `Reset group ${translate(m[1])}`],
    [/^Рендер… (.*)$/, (m) => `Rendering… ${m[1]}`],
    [/^Ошибка рендера: (.*)$/, (m) => `Render error: ${m[1]}`],
    [/^Ошибка экспорта: (.*)$/, (m) => `Export error: ${m[1]}`],
    [/^Не удалось открыть файл: (.*)$/, (m) => `Could not open the file: ${m[1]}`],
    [/^(\d+) (шаг|шага|шагов) · (.*)$/, (m) => `${m[1]} ${m[1] === '1' ? 'step' : 'steps'} · ${m[3]}`],
    [/^(Дизеринг|Растр|Цвет|Retro|Glitch|Distort) · (.+)$/, (m) => `${EN[m[1]] || m[1]} · ${m[2]}`],
    [/^Step added: (.+)$/, (m) => `Step added: ${translate(m[1])}`],
  ];

  let language = 'ru';
  let observer = null;
  const originals = new WeakMap();
  const originalAttrs = new WeakMap();

  /* Единицы измерения не переводятся словарём по целой строке: они живут в
   * составных строках («3 шага · 142 мс · Web Worker»). Раньше нормализация
   * стояла только в ветке «совпадений нет», и любое правило, сработавшее на
   * части строки, оставляло «мс» русским. Теперь единицы приводятся всегда. */
  function normalizeUnits(text) {
    return text
      .replace(/мс/g, 'ms')
      .replace(/Мп/g, 'MP')
      .replace(/Кп/g, 'KP');
  }

  function translate(text) {
    if (!text) return text;
    const trimmed = text.trim();
    if (!trimmed) return text;
    // Russian is the source language: only the English mode rewrites strings,
    // otherwise T() would leak English labels into the Russian interface.
    if (language !== 'en') return text;
    const key = trimmed.replace(/\s+/g, ' ');
    for (const dictionary of EXTRA) {
      if (Object.prototype.hasOwnProperty.call(dictionary, key)) {
        return normalizeUnits(text.replace(trimmed, dictionary[key]));
      }
    }
    if (Object.prototype.hasOwnProperty.call(EN, key)) {
      return normalizeUnits(text.replace(trimmed, EN[key]));
    }
    for (const [pattern, replacer] of PATTERNS) {
      const match = key.match(pattern);
      if (match) return normalizeUnits(text.replace(trimmed, replacer(match)));
    }
    return normalizeUnits(text);
  }

  function translateTextNode(node) {
    if (!node || !node.nodeValue || !node.parentElement) return;
    const parent = node.parentElement;
    if (parent.closest('script, style, code')) return;
    if (!originals.has(node)) originals.set(node, node.nodeValue);
    const original = originals.get(node);
    const target = language === 'en' ? translate(original) : original;
    if (node.nodeValue !== target) node.nodeValue = target;
  }

  function translateAttributes(element) {
    if (!element || element.nodeType !== 1) return;
    const names = ['placeholder', 'title', 'aria-label', 'alt'];
    if (!originalAttrs.has(element)) originalAttrs.set(element, {});
    const cache = originalAttrs.get(element);
    for (const name of names) {
      if (!element.hasAttribute(name)) continue;
      if (!(name in cache)) cache[name] = element.getAttribute(name);
      const original = cache[name];
      const target = language === 'en' ? translate(original) : original;
      if (target !== original) element.setAttribute(name, target);
      else element.setAttribute(name, original);
    }
  }

  function translateTree(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) {
      translateTextNode(root);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node = walker.nextNode();
    while (node) {
      if (node.nodeType === Node.TEXT_NODE) translateTextNode(node);
      else translateAttributes(node);
      node = walker.nextNode();
    }
    if (root.nodeType === Node.ELEMENT_NODE) translateAttributes(root);
  }

  function translateImages() {
    for (const image of document.querySelectorAll('img[src]')) {
      const source = image.getAttribute('src');
      if (!image.dataset.dsRuSrc) image.dataset.dsRuSrc = source;
      const original = image.dataset.dsRuSrc;
      const name = original.split('/').pop();
      const target = language === 'en' && IMAGE_EN[name] ? original.replace(name, IMAGE_EN[name]) : original;
      if (image.getAttribute('src') !== target) image.setAttribute('src', target);
    }
  }

  function translateDocumentMeta() {
    const title = document.querySelector('title');
    if (title) {
      if (!title.dataset.dsRu) title.dataset.dsRu = title.textContent;
      title.textContent = language === 'en' ? translate(title.dataset.dsRu) : title.dataset.dsRu;
    }
    for (const element of document.querySelectorAll('meta[name="description"], meta[property="og:description"], meta[property="og:title"]')) {
      if (!element.dataset.dsRu) element.dataset.dsRu = element.getAttribute('content') || '';
      const value = language === 'en' ? translate(element.dataset.dsRu) : element.dataset.dsRu;
      if (value) element.setAttribute('content', value);
    }
  }

  function updateToggles() {
    for (const button of document.querySelectorAll('[data-lang-toggle]')) {
      button.textContent = language === 'en' ? 'RU' : 'EN';
      button.setAttribute('aria-label', language === 'en' ? 'Switch to Russian' : 'Переключить на английский');
    }
    document.documentElement.lang = language;
  }

  function apply() {
    if (observer) observer.disconnect();
    try {
      translateDocumentMeta();
      translateTree(document.body);
      translateImages();
      updateToggles();
    } finally {
      if (observer) observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  function setLanguage(next, options) {
    const value = next === 'en' ? 'en' : 'ru';
    language = value;
    try { localStorage.setItem('dither.lang', value); } catch (_) { /* private mode */ }
    const url = new URL(window.location.href);
    if (value === 'en') url.searchParams.set('lang', 'en');
    else url.searchParams.delete('lang');
    try { history.replaceState(null, '', url); } catch (_) { /* file:// */ }
    apply();
    window.dispatchEvent(new CustomEvent('ds-language', { detail: { language: value } }));
    return value;
  }

  function init() {
    const params = new URLSearchParams(window.location.search);
    let stored = null;
    try { stored = localStorage.getItem('dither.lang'); } catch (_) { /* ignore */ }
    const queryLanguage = params.get('lang');
    const browserEnglish = String(navigator.language || '').toLowerCase().startsWith('en');
    language = queryLanguage === 'en' ? 'en' : queryLanguage === 'ru' ? 'ru' : (stored === 'en' ? 'en' : (stored === 'ru' ? 'ru' : (browserEnglish ? 'en' : 'ru')));
    for (const button of document.querySelectorAll('[data-lang-toggle]')) {
      button.addEventListener('click', () => setLanguage(language === 'en' ? 'ru' : 'en'));
    }
    observer = new MutationObserver((mutations) => {
      if (language !== 'en') return;
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') translateTextNode(mutation.target);
        for (const node of mutation.addedNodes) translateTree(node);
      }
    });
    apply();
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  window.DS_I18N = {
    get language() { return language; },
    t: translate,
    text: translate,
    setLanguage,
    init,
    add(dictionary, patterns) {
      if (dictionary && typeof dictionary === 'object') EXTRA.push(dictionary);
      if (Array.isArray(patterns)) PATTERNS.push(...patterns);
      if (document.readyState !== 'loading') apply();
    },
    apply,
    steps(count) {
      return language === 'en' ? `${count} ${count === 1 ? 'step' : 'steps'}` : `${count} ${count === 1 ? 'шаг' : (count >= 2 && count <= 4 ? 'шага' : 'шагов')}`;
    },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
