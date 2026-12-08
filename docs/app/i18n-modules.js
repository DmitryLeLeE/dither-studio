/* Dither Studio Web — английские строки вторичных модулей (Timeline,
 * Palette Studio, галерея пресетов). Подключается после i18n-app.js; тот же
 * формат словаря по русской строке, что и у остальных файлов.
 *
 * Переводятся и текстовые узлы, и атрибуты (aria-label, title, placeholder),
 * поэтому подписи полей и иконочных кнопок в словаре ниже есть отдельными
 * строками: без них английский интерфейс читался бы скринридером по-русски.
 */
(function () {
  'use strict';
  const i18n = window.DS_I18N;
  if (!i18n || typeof i18n.add !== 'function') return;

  i18n.add({
    // -- Timeline: шапка, панель действий ---------------------------------
    'Видео и кадры': 'Video & frames',
    'Загрузить видео': 'Load video',
    'Из текущего кадра': 'From the current frame',
    'Кадров/с': 'Frames/s',
    'До (сек)': 'Up to (sec)',
    'Повтор': 'Loop',
    'Превью кадра': 'Frame preview',
    'Загрузите видео или соберите кадры из текущего изображения': 'Load a video or build frames from the current image',
    'Играть': 'Play',
    'Пауза': 'Pause',
    'Позиция кадра': 'Frame position',

    // -- Timeline: ключевые кадры -----------------------------------------
    'Ключевые кадры — анимация параметра активного эффекта': 'Keyframes — animating a parameter of the active effect',
    'Параметр': 'Parameter',
    'Значение в текущем кадре': 'Value at the current frame',
    // placeholder числового поля ключевого кадра приходит отдельной строкой
    'Значение': 'Value',
    'Сглаживание': 'Easing',
    'Линейно': 'Linear',
    'Ускорение': 'Ease in',
    'Замедление': 'Ease out',
    'Плавно': 'Ease in out',
    '+ Ключевой кадр': '+ Keyframe',
    'Очистить трек': 'Clear track',
    'Ключевых кадров нет.': 'No keyframes yet.',
    'В стеке нет эффектов': 'No effects in the stack',

    // -- Timeline: статусы ------------------------------------------------
    'Готово к работе': 'Ready',
    'Экспорт WebM': 'Export WebM',
    'Сначала откройте изображение в редакторе.': 'Open an image in the editor first.',
    'Декодирование видео…': 'Decoding the video…',
    'Запись WebM…': 'Recording WebM…',
    'WebM экспортирован.': 'WebM exported.',
    'Нет кадров или MediaRecorder не поддерживается.': 'No frames, or MediaRecorder is not supported.',
    'Не удалось прочитать видеофайл.': 'Could not read the video file.',

    // -- Palette Studio: шапка и панель -----------------------------------
    'Редактор палитры': 'Palette editor',
    'Цвета палитры': 'Palette colours',
    'Палитр нет': 'No palettes',
    '+ Цвет': '+ Colour',
    'Удалить цвет': 'Delete colour',
    'Цветов': 'Colours',
    'Случайная': 'Random',
    'Сортировать': 'Sort',
    'Без сортировки': 'No sorting',
    'По яркости': 'By luminance',
    'По оттенку': 'By hue',
    'По насыщенности': 'By saturation',
    'Цвет': 'Colour',
    'Скопировать HEX': 'Copy HEX',
    'Гармонии': 'Harmonies',
    'Комплементарная': 'Complementary',
    'Аналоговая': 'Analogous',
    'Триада': 'Triadic',
    'Раздельно-комплементарная': 'Split complementary',
    'Тетрада': 'Tetradic',
    'Градиент палитры': 'Palette gradient',
    'Градиент PNG (4K)': 'Gradient PNG (4K)',
    'Экспорт JSON': 'Export JSON',
    'Импорт JSON': 'Import JSON',
    'Отмена': 'Cancel',
    'Применить к эффекту': 'Apply to effect',

    // -- Palette Studio: отклики ------------------------------------------
    'Скопировано': 'Copied',
    'Не удалось скопировать': 'Could not copy',
    'В палитре минимум два цвета': 'A palette needs at least two colours',
    'Не удалось создать PNG': 'Could not create the PNG',
    'Градиент PNG сохранён': 'Gradient PNG saved',
    'JSON сохранён': 'JSON saved',
    'В файле нет списка цветов': 'The file contains no colour list',
    'Не удалось прочитать файл': 'Could not read the file',
    // -- C6 Audio & Video Integration -------------------------------------
    'Аудио': 'Audio',
    'Громкость': 'Volume',
    'Смещение (с)': 'Offset (s)',
    'Старт (с)': 'Trim start (s)',
    'Конец (с)': 'Trim end (s)',
    'Экспорт со звуком (WebM VP9 + Opus)': 'Export with Audio (WebM VP9 + Opus)',
    'Видео + аудио готовы:': 'Video + audio ready:',
    'Видео готово (без аудио):': 'Video ready (no audio):',
    'Экспорт A/V': 'A/V Export',
    'Кодирование аудио Opus…': 'Encoding Opus audio…',
    'Готово (VP9 + Opus):': 'Done (VP9 + Opus):',
    'WebCodecs/Opus недоступны — экспорт без звука…': 'WebCodecs/Opus unavailable — exporting without audio…'
  }, [
    // -- Timeline: динамические строки ------------------------------------
    [/^Создано (\d+) кадров \((.+)\)$/, (m) => `Created ${m[1]} frames (${m[2]})`],
    [/^Загружено кадров: (\d+) \((.+)\)$/, (m) => `Frames loaded: ${m[1]} (${m[2]})`],
    [/^Кадр (\d+) \/ (\d+)$/, (m) => `Frame ${m[1]} / ${m[2]}`],
    [/^Кадр (\d+): (.*) \((.*)\)$/, (m) => `Frame ${m[1]}: ${m[2]} (${i18n.text(m[3])})`],
    [/^Удалить ключевые кадры трека \((\d+)\)\?$/, (m) => `Delete the keyframes of this track (${m[1]})?`],
    // -- Palette Studio: динамические строки ------------------------------
    [/^Цвет (\d+): (.+)$/, (m) => `Colour ${m[1]}: ${m[2]}`],
    [/^Загружено цветов: (\d+)$/, (m) => `Colours loaded: ${m[1]}`],
    [/^HEX (.*) скопирован$/, (m) => `HEX ${m[1]} copied`]
  ]);
})();
