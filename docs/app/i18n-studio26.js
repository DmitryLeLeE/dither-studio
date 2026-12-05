/* Dither Studio Web — английские строки модулей 2.6 (Look Lab, Smart Palette
 * Lab, Brush Mask Studio, Command Palette, Start Screen, Snapshots, Showcase).
 *
 * Подключается после i18n-modules.js, чтобы словарь новых модулей жил по тем же
 * правилам, что и словари 2.5: русская строка — ключ, английская — значение;
 * динамические строки переводятся шаблонами (второй аргумент i18n.add).
 *
 * Здесь только строки, которых нет в словарях 2.5 (i18n-app.js, i18n-modules.js)
 * и в собственных словарях модулей: start-screen.js (EN_STRINGS) и
 * cmd-palette.js (EN_STRINGS). Движок смотрит словари в порядке подключения,
 * поэтому дублировать их ключи бессмысленно — применится ранний словарь,
 * а наш стал бы второй правдой о той же подписи.
 *
 * Динамика: числа, имена файлов и названия пользовательских пресетов и палитр
 * остаются как есть — шаблон переводит рамку, а подставленное имя не трогает.
 * Строки нативных confirm()/prompt() сюда не входят: они не проходят через DOM
 * и переводятся только правкой модуля (см. отчёт о приёмке).
 */
(function () {
  'use strict';
  const i18n = window.DS_I18N;
  if (!i18n || typeof i18n.add !== 'function') return;

  /* Вложенный перевод для составных строк: «метка · метка» и перечисления
   * через запятую. Внутри шаблонов нельзя звать i18n.t(text) целиком — это
   * тот же вызов, который сейчас исполняется. */
  const t = (text) => i18n.t(String(text == null ? '' : text));
  const tList = (text) => String(text == null ? '' : text)
    .split(' · ')
    .map((part) => t(part))
    .join(' · ');
  const tSegments = (text) => String(text == null ? '' : text)
    .split('. ')
    .map((part) => t(part))
    .join('. ');
  const plural = (count) => (Number(count) === 1 ? '' : 's');
  const colours = (count) => `${count} colour${plural(count)}`;

  i18n.add({
    // -- Studio 2.6: оболочка рабочей области -----------------------------
    'Студия': 'Studio',
    'Студия: Look Lab, палитры, маски, команды': 'Studio: Look Lab, palettes, masks, commands',
    'Закрыть (Esc)': 'Close (Esc)',
    'Esc — закрыть': 'Esc to close',
    'Исследование, цвет, маски и быстрый доступ к действиям': 'Exploration, colour, masks and quick access to actions',
    'Модули 2.6 не загрузились.': 'The 2.6 modules failed to load.',
    'Модулю нужен id': 'A module needs an id',
    'Нечего применять: набор шагов пуст': 'Nothing to apply: the step set is empty',
    'набор': 'set',
    'Сначала откройте изображение': 'Open an image first',

    // -- Look Lab: профили, превью и заметки рецептов ----------------------
    'Быстро': 'Fast',
    'Баланс': 'Balanced',
    'Высоко': 'High',
    'Газетный растр 45°': '45° newsprint screen',
    'Две краски, сдвиг приводки': 'Two inks, misregistration',
    'Гравировка, штрих по форме': 'Engraving, hatching follows the form',
    'Четыре зелёных тона': 'Four green tones',
    'Палитра эпохи 8/16 бит': '8/16-bit era palette',
    'Точки по тону': 'Dots follow the tone',
    'Ч/б через blue-noise': 'B/W through blue noise',
    'Плёнка: зерно и ореол': 'Film: grain and halation',
    'Сдвиги и повреждения': 'Shifts and damage',
    'Смешанная техника': 'Mixed technique',
    'Классический растр': 'Classic halftone',
    'Крупный пиксель и палитра': 'Big pixels and a palette',
    'Смешение двух вариантов': 'A blend of two variants',

    // -- Look Lab: карточки вариантов --------------------------------------
    'Заблокировать: не меняется при Regenerate': 'Lock it: it stays the same on Regenerate',
    'Обновить только эту карточку': 'Refresh this card only',
    'До/После': 'Before/After',
    'После': 'After',
    'Сравнить с оригиналом': 'Compare with the original',
    'Детали': 'Details',
    'Карточка заблокирована': 'Card locked',
    'Карточка снова свободна': 'Card unlocked',
    'Добавлено в избранное': 'Added to favourites',
    'Убрано из избранного': 'Removed from favourites',
    'считаю…': 'rendering…',
    'Скопировать Seed': 'Copy seed',
    'Сохранить как пресет': 'Save as preset',
    'Не удалось скопировать Seed': 'Could not copy the seed',
    'Сохранение пресетов недоступно': 'Saving presets is unavailable',
    'Не удалось собрать вариант': 'Could not build the variant',
    'Не удалось собрать PNG': 'Could not build the PNG',
    'Контактный лист сохранён (PNG)': 'Contact sheet saved (PNG)',
    'Сначала дождитесь вариантов': 'Wait for the variants first',

    // -- Look Lab: панель и Remix ------------------------------------------
    'Девять вариантов одного кадра: блокируйте удачные, обновляйте остальные': 'Nine variants of one frame: lock the keepers, refresh the rest',
    'Seed генерации': 'Generation seed',
    'Случайный': 'Random',
    'Вариативность': 'Variability',
    'Сложность': 'Complexity',
    'Оригинал в листе': 'Original on the sheet',
    'Источник': 'Source',
    'Нажмите Explore — девять вариантов появятся здесь. Исходный проект не меняется.': 'Press Explore — nine variants appear here. The source project stays untouched.',
    'Для Remix нужно хотя бы два варианта': 'Remix needs at least two variants',
    'Выберите два варианта: числа интерполируются, выбор и цвета переносятся целиком': 'Pick two variants: numbers are interpolated, choices and colours carry over as they are',
    'Результат Remix заменит выделенную карточку Look Lab после «Смешать».': 'The Remix result replaces the selected Look Lab card after “Blend”.',
    'Отметьте два варианта': 'Select two variants',
    'Смешать': 'Blend',
    'Не удалось смешать варианты': 'Could not blend the variants',
    'Девять вариантов кадра, Lock, Regenerate, Remix и контактный лист.': 'Nine frame variants, Lock, Regenerate, Remix and a contact sheet.',

    // -- Smart Palette Lab: извлечение и качество --------------------------
    'Быстро (прореживание)': 'Fast (subsampling)',
    'Точно (до 400 000 пикселей)': 'Exact (up to 400,000 pixels)',
    'Без дизеринга': 'No dithering',
    'Каркас модулей 2.6 не подключён': 'The 2.6 module scaffold is not connected',
    'Нет кадра: сначала откройте изображение': 'No frame: open an image first',
    'Кадр не взят: в приложении нет изображения': 'No frame taken: the app has no image',
    'Кадр ещё не взят': 'No frame taken yet',
    'Кадр не взят: нажмите «Взять текущий кадр»': 'No frame taken: press “Take the current frame”',
    'Нет изображения для палитры': 'No image for the palette',
    'Нет изображения для квантизации': 'No image to quantise',
    'В изображении нет видимых пикселей': 'The image has no visible pixels',
    'Палитра пуста: квантизовать нечем': 'The palette is empty: nothing to quantise with',
    'Палитра пуста: возьмите кадр или добавьте цвет.': 'The palette is empty: take a frame or add a colour.',
    'Палитра пуста': 'The palette is empty',
    'Палитра пуста: сохранять нечего': 'The palette is empty: nothing to save',
    'Откройте изображение в приложении и нажмите «Взять текущий кадр»: палитра соберётся в Lab, без изменения проекта.':
      'Open an image in the app and press “Take the current frame”: the palette is built in Lab, without touching the project.',
    'Взять текущий кадр': 'Take the current frame',

    // -- Smart Palette Lab: палитра и образцы ------------------------------
    'Палитра (копия)': 'Palette (copy)',
    'Общее': 'General',
    'Исходный кадр': 'Source frame',
    'Кадр, сведённый к палитре': 'Frame reduced to the palette',
    'Исходник': 'Source',
    'Образцы палитры': 'Palette swatches',
    'Новый цвет': 'New colour',
    'Добавить цвет': 'Add colour',
    'Слить похожие (ΔE < 4)': 'Merge similar (ΔE < 4)',
    'Сортировать по светимости': 'Sort by Lab lightness',
    'Тип гармонии': 'Harmony type',
    'Собрать гармонию': 'Build a harmony',
    'Выберите образец: цвет, имя, порядок и удаление — здесь.': 'Pick a swatch: colour, name, order and removal live here.',
    'Имя образца': 'Swatch name',
    'Копировать HEX': 'Copy HEX',
    '← Левее': '← Move left',
    'Правее →': 'Move right →',
    'Удалить образец': 'Delete the swatch',
    'В палитре должно остаться минимум 2 цвета': 'A palette must keep at least 2 colours',
    'HEX не разобран: нужен #RRGGBB': 'HEX not parsed: #RRGGBB is required',
    'Сначала выберите цвет': 'Pick a colour first',
    'Нужен базовый цвет': 'A base colour is required',
    'Сливать нечего': 'Nothing to merge',
    'Отсортировано по светимости Lab': 'Sorted by Lab lightness',
    'Пересчёт превью отменён': 'The preview recalculation was cancelled',
    'Превью считается порциями: интерфейс не блокируется, устаревшие результаты отбрасываются.':
      'The preview is computed in slices: the interface never blocks and stale results are dropped.',
    'Отменить пересчёт': 'Cancel the recalculation',

    // -- Smart Palette Lab: превью и Pipeline ------------------------------
    'Палитра + дизеринг': 'Palette + dithering',
    'С дизерингом': 'With dithering',
    'Применить к Pipeline': 'Apply to the pipeline',
    'Алгоритм извлечения': 'Extraction algorithm',
    'Режим извлечения': 'Extraction mode',
    'Количество цветов': 'Number of colours',
    'Алгоритм дизеринга в превью': 'Preview dithering algorithm',
    'Контраст превью': 'Preview contrast',

    // -- Smart Palette Lab: свои палитры -----------------------------------
    'Категория палитры': 'Palette category',
    'Сохранить палитру': 'Save the palette',
    'Поиск по имени': 'Search by name',
    'Поиск своих палитр': 'Search my palettes',
    'Фильтр по категории': 'Filter by category',
    'Имя': 'Name',
    'Все категории': 'All categories',
    'Ничего не найдено по фильтру.': 'Nothing matches the filter.',
    'Своих палитр пока нет: соберите палитру и нажмите «Сохранить палитру».':
      'No palettes of your own yet: build one and press “Save the palette”.',
    'Загрузить': 'Load',
    'Хранилище недоступно': 'Storage is unavailable',
    'Хранилище недоступно: палитра не сохранена': 'Storage is unavailable: the palette was not saved',
    'Файл палитры .gpl или .json': 'Palette file .gpl or .json',
    'Текст палитры для импорта': 'Palette text to import',
    'Импортировать текст': 'Import the text',
    'CSS-переменные': 'CSS variables',
    'CSS-переменные выгружены': 'CSS variables exported',
    'Импорт и экспорт: .gpl, .json, hex-список или вставка текста':
      'Import and export: .gpl, .json, a hex list or pasted text',
    'Импорт: пустой текст': 'Import: the text is empty',
    'текст': 'text',
    'Палитра с таким именем уже есть': 'A palette with this name already exists',
    'Пустая палитра: сохранять нечего': 'Empty palette: nothing to save',
    'Пустая палитра: нечего сохранять': 'Empty palette: nothing to save',
    'Это не .gpl: нет шапки «GIMP Palette» и hex-цветов': 'Not a .gpl file: no “GIMP Palette” header and no hex colours',
    'В .gpl не найдено ни одного цвета': 'No colours found in the .gpl file',
    'В JSON нет цветов': 'No colours in the JSON',
    'В JSON нет объекта палитры': 'The JSON has no palette object',
    'В JSON нет поля colors со списком hex': 'The JSON has no colors field with a hex list',
    'Сравнивать можно только два цвета вида #RRGGBB': 'Only two colours in #RRGGBB form can be compared',
    'Палитра из кадра в Lab, гармонии, дизеринг и экспорт GPL/JSON':
      'A palette from the frame in Lab, harmonies, dithering and GPL/JSON export',
    'Палитра из кадра в Lab: median cut и k-means, гармонии, дизеринг, GPL/JSON.':
      'A palette from the frame in Lab: median cut and k-means, harmonies, dithering, GPL/JSON.',

    // -- Brush Mask Studio -------------------------------------------------
    'Только маска': 'Mask only',
    'Кадр + маска': 'Frame + mask',
    'Кисть': 'Brush',
    'Ластик': 'Eraser',
    'Линейный': 'Linear',
    'Радиальный': 'Radial',
    'кисть': 'brush',
    'градиент': 'gradient',
    'радиус': 'radius',
    'рамка': 'frame',
    'эллипс': 'ellipse',
    'контур': 'path',
    'объединённая': 'combined',
    '— нет —': '— none —',
    'Новая кистевая маска': 'New brush mask',
    'Рисуйте по холсту. Размер кисти — в экранных пикселях, поэтому zoom не меняет ощущение.':
      'Paint on the canvas. The brush size is in screen pixels, so zoom does not change the feel.',
    'Готово': 'Done',
    'Нет кистевой маски — создайте её кнопкой выше.': 'No brush mask yet — create one with the button above.',
    'Градиент заменит штрихи маски — отмена кнопкой «Отменить»': 'The gradient replaces the mask strokes — undo with “Undo”',
    'Размер (px)': 'Size (px)',
    'Жёсткость': 'Hardness',
    'Поток': 'Flow',
    'Интервал': 'Spacing',
    'Показ маски': 'Mask view',
    'Показ': 'View',
    'Инверсия: вкл': 'Invert: on',
    'Шире': 'Wider',
    'Уже': 'Narrower',
    'Редактирование маски на холсте': 'Mask editing on the canvas',
    'Не удалось создать кистевую маску': 'Could not create the brush mask',
    'Mask Studio: кисть по холсту, штрихи без Ctrl+Z можно отменить кнопкой «Отменить»':
      'Mask Studio: paint on the canvas, strokes have no Ctrl+Z, use the “Undo” button',
    'Кисть и ластик по маске на холсте, градиенты и режимы показа.': 'Brush and eraser over a mask on the canvas, gradients and view modes.',

    // -- Command Palette: категории и команды ------------------------------
    'Движок эффектов не загрузился': 'The effect engine did not load',
    'Поиск действий, эффектов, пресетов и модулей — Ctrl+K': 'Search actions, effects, presets and modules — Ctrl+K',

    // -- Start screen: подписи, которых нет в словаре самого модуля --------
    'Пустой проект': 'Empty project',
    'Выбрать изображение': 'Choose an image',
    'Проекты .dstudio, недавние и сохранение': 'Projects .dstudio, recent ones and saving',
    'Вернуться к холсту (Esc)': 'Back to the canvas (Esc)',

    // -- Snapshots ---------------------------------------------------------
    'Снимки Pipeline': 'Pipeline snapshots',
    'Снимок': 'Snapshot',
    'Снимков пока нет — сохраните текущее состояние, чтобы вернуться к нему':
      'No snapshots yet — save the current state to come back to it',
    'Именованные состояния стека: вернуться, сравнить и отдать файлом':
      'Named stack states: return to one, compare and hand over as a file',
    'Именованные состояния стека: вернуться к снимку, сравнить два и обменяться файлом.':
      'Named stack states: return to a snapshot, compare two and exchange the file.',
    'Создать снимок': 'Create a snapshot',
    'Снимки живут на этом рабочем месте и привязаны к проекту: в файл .dstudio они не попадают. Отметьте один снимок для «Восстановить» / «Переименовать» / «Удалить», два — для «Сравнить».':
      'Snapshots live on this workstation and belong to the project: they never go into a .dstudio file. Select one snapshot for “Restore” / “Rename” / “Delete”, two for “Compare”.',
    'Заменить текущий стек выбранным снимком': 'Replace the current stack with the selected snapshot',
    'Отметьте два снимка': 'Select two snapshots',
    'Новое имя для выбранного снимка': 'A new name for the selected snapshot',
    'Удалить выбранный снимок (с подтверждением)': 'Delete the selected snapshot (with confirmation)',
    'Сохранить все снимки в файл': 'Save all snapshots to a file',
    'Снимки не входят в проект: это закладки рабочего места': 'Snapshots are not part of the project: they are workstation bookmarks',
    'без проекта': 'no project',
    'До восстановления': 'Before the restore',
    'Снимки совпадают: стек, параметры и маски не отличаются': 'Snapshots match: the stack, parameters and masks are identical',
    'Порядок шагов: изменён': 'Step order: changed',
    'изменены': 'changed',
    'без изменений': 'unchanged',
    'данные не читаются': 'the data cannot be read',
    'пусто': 'empty',
    'битый JSON': 'corrupt JSON',
    'ожидался объект или массив': 'an object or an array was expected',
    'без даты': 'no date',
    'Снимки не сохранились: localStorage недоступен': 'Snapshots were not saved: localStorage is unavailable',
    'Отметьте снимок для восстановления': 'Select a snapshot to restore',
    'Для сравнения отметьте два снимка': 'Select two snapshots to compare',
    'Отметьте снимок, который нужно переименовать': 'Select the snapshot to rename',
    'Название не может быть пустым': 'The name cannot be empty',
    'Отметьте снимок для удаления': 'Select a snapshot to delete',
    'Экспортировать нечего: снимков нет': 'Nothing to export: there are no snapshots',
    'В файле нет снимков': 'The file has no snapshots',

    // -- Showcase ----------------------------------------------------------
    'До / после': 'Before / after',
    'Сетка 2×2': '2×2 grid',
    'Постер': 'Poster',
    'Исходник слева, результат справа.': 'Source on the left, result on the right.',
    'Исходник и три промежуточных варианта.': 'The source and three intermediate variants.',
    'Крупный результат и список эффектов.': 'A large result and the list of effects.',
    'Результат и полоса цветов из шагов.': 'The result and a colour strip taken from the steps.',
    'Результат в рамке, название и подпись.': 'The result in a frame, a title and a caption.',
    'Без названия': 'Untitled',
    'Стек пуст — эффекты не применялись': 'The stack is empty — no effects were applied',
    'нет кадра': 'no frame',
    'Карточка работы: до/после, сетка, пайплайн, палитра и постер': 'A work card: before/after, grid, pipeline, palette and poster',
    'Карточка работы: до/после, сетка, пайплайн, палитра и постер в PNG или JPEG.':
      'A work card: before/after, grid, pipeline, palette and poster as PNG or JPEG.',
    'Esc — закрыть · файлы собираются локально, без сети': 'Esc to close · files are built locally, with no network',
    'Предпросмотр карточки Showcase': 'Showcase card preview',
    'Кадр не открыт': 'No frame is open',
    'Showcase собирает карточку из текущего кадра и стека эффектов. Откройте изображение — карточка появится сразу.':
      'Showcase builds a card from the current frame and the effect stack. Open an image and the card appears at once.',
    'Нет кадра: откройте изображение и вернитесь в Showcase': 'No frame: open an image and come back to Showcase',
    'Canvas 2D недоступен в этом браузере': 'Canvas 2D is unavailable in this browser',
    '4 плитки': '4 tiles',
    'с подписью': 'with a caption',
    'Карточка ещё не нарисована': 'The card is not drawn yet',
    'Не удалось собрать файл': 'Could not build the file',
    'Короткое описание: техника, повод, серия': 'A short description: technique, occasion, series',
    'Подпись «Dither Studio» включена — она попадёт в файл': 'The “Dither Studio” caption is on — it will be in the file',
    'Подпись выключена': 'The caption is off',
    'Скачать PNG': 'Download PNG',
    'Скачать JPEG (0.92)': 'Download JPEG (0.92)',
    'Шаблон': 'Template',
    'Текст': 'Text',
    'Описание': 'Description',
    'Подпись «Dither Studio»': '“Dither Studio” caption',
    'По умолчанию выключена: водяной знак — только с вашего согласия.':
      'Off by default: a watermark only with your consent.',
    'Карточка рисуется заново на canvas: PNG без потерь, JPEG 0.92 для соцсетей.':
      'The card is redrawn on a canvas: lossless PNG, JPEG 0.92 for social media.',
    'Showcase: карточка собирается локально, файлы не покидают браузер':
      'Showcase: the card is built locally, files never leave the browser',
    // -- строки, добавленные на финальной приёмке (нативные диалоги и статусы) --
    'ошибка рендера': 'render failed',
    'отмена: Ctrl+Z': 'undo: Ctrl+Z',
    'Очистить все штрихи маски': 'Clear all mask strokes',
    'Отмена — кнопкой «Вернуть».': 'Undo is available with “Revert”.',
    'Шаги, которые её использовали, останутся без маски.': 'Steps that used it will keep no mask.',
  }, [
    // -- Studio 2.6 --------------------------------------------------------
    [/^Модуль не подключён: (.+)$/, (m) => `Module not connected: ${m[1]}`],
    [/^Модуль упал: (.*)$/, (m) => `Module crashed: ${m[1]}`],
    [/^Pipeline: (.+) \(добавлено\)$/, (m) => `Pipeline: ${t(m[1])} (added)`],

    // -- Look Lab ----------------------------------------------------------
    [/^(\d+) из (\d+) вариантов готовы$/, (m) => `${m[1]} of ${m[2]} variants ready`],
    [/^Считаю варианты… (\d+)\/(\d+)$/, (m) => `Rendering variants… ${m[1]}/${m[2]}`],
    [/^Ошибка рендера варианта: (.*)$/, (m) => `Variant render error: ${m[1]}`],
    [/^Вариант (\d+)$/, (m) => `Variant ${m[1]}`],
    [/^Seed (\d+) · профиль (.+)$/, (m) => `Seed ${m[1]} · profile ${t(m[2])}`],
    [/^Seed (\d+) · (\d+) шагов · (\d+) мс$/, (m) => `Seed ${m[1]} · ${m[2]} steps · ${m[3]} ms`],
    [/^(.+?) · (\d+) шаг\(ов\) · (\d+) мс$/, (m) => `${tList(m[1])} · ${m[2]} steps · ${m[3]} ms`],
    [/^Seed скопирован: (.*)$/, (m) => `Seed copied: ${m[1]}`],
    [/^Пресет сохранён: «(.+)»$/, (m) => `Preset saved: “${m[1]}”`],
    [/^Не удалось сохранить пресет: (.*)$/, (m) => `Could not save the preset: ${m[1]}`],
    [/^Вариант «(.+)» применён — отмена: Ctrl\+Z$/, (m) => `Variant “${m[1]}” applied — undo with Ctrl+Z`],
    [/^(.+?) — ([a-z][\w ]*: .*)$/, (m) => `${t(m[1])} — ${m[2]}`],

    // -- Smart Palette Lab: извлечение -------------------------------------
    [/^Кадр (\d+)×(\d+): палитра в Lab, дизеринг и экспорт$/,
      (m) => `Frame ${m[1]}×${m[2]}: palette in Lab, dithering and export`],
    [/^Палитра: (\d+) (цвет|цвета|цветов) · (точно|быстро)$/,
      (m) => `Palette: ${colours(m[1])} · ${m[3] === 'точно' ? 'exact' : 'fast'}`],
    [/^Палитра не извлеклась: (.*)$/, (m) => `The palette was not extracted: ${m[1]}`],

    // -- Smart Palette Lab: образцы и правка -------------------------------
    [/^Образец (#[0-9A-Fa-f]{6})(?:, (.+))?$/, (m) => `Swatch ${m[1]}${m[2] ? ', ' + m[2] : ''}`],
    [/^Цвет образца (#[0-9A-Fa-f]{6})$/, (m) => `Swatch colour ${m[1]}`],
    [/^HEX образца (#[0-9A-Fa-f]{6})$/, (m) => `Swatch HEX ${m[1]}`],
    [/^Имя образца (#[0-9A-Fa-f]{6})$/, (m) => `Swatch name ${m[1]}`],
    [/^Сравнение: ΔE ([\d.,]+) к первому образцу · контраст к бумаге ([\d.,]+):1$/,
      (m) => `Comparison: ΔE ${m[1]} to the first swatch · contrast to paper ${m[2]}:1`],
    [/^HEX скопирован: (.*)$/, (m) => `HEX copied: ${m[1]}`],
    [/^Копирование недоступно — HEX на экране: (.*)$/, (m) => `Copying is unavailable — the HEX is on screen: ${m[1]}`],
    [/^Копирование недоступно: (.*)$/, (m) => `Copying is unavailable: ${m[1]}`],
    [/^Такой цвет в палитре уже есть: (.*)$/, (m) => `The palette already has this colour: ${m[1]}`],
    [/^В палитре максимум (\d+) цветов$/, (m) => `The palette holds at most ${m[1]} colours`],
    [/^Добавлен (#[0-9A-Fa-f]{6})$/, (m) => `Added ${m[1]}`],
    [/^Гармония (\S+): добавлено (\d+) (цвет|цвета|цветов)$/, (m) => `Harmony ${m[1]}: added ${colours(m[2])}`],
    [/^Гармония (\S+): все цвета уже в палитре$/, (m) => `Harmony ${m[1]}: every colour is already in the palette`],
    [/^Похожих цветов \(ΔE < ([\d.,]+)\) нет$/, (m) => `No similar colours (ΔE < ${m[1]})`],
    [/^Слито похожих: (\d+) · осталось (\d+) (цвет|цвета|цветов)$/,
      (m) => `Merged similar: ${m[1]} · ${colours(m[2])} left`],
    [/^Неизвестная гармония: (.*)$/, (m) => `Unknown harmony: ${m[1]}`],

    // -- Smart Palette Lab: превью и Pipeline ------------------------------
    [/^Считаю превью… (\d+)%$/, (m) => `Rendering the preview… ${m[1]}%`],
    [/^Превью не собралось: (.*)$/, (m) => `The preview was not built: ${m[1]}`],
    [/^(\d+) (цвет|цвета|цветов) в результате · (.+)$/, (m) => `${colours(m[1])} in the result · ${t(m[3])}`],
    [/^Превью готово: (\d+) (цвет|цвета|цветов) в результате, (.+)$/,
      (m) => `Preview ready: ${colours(m[1])} in the result, ${t(m[3])}`],
    [/^В Pipeline добавлен (dither\.error_diffusion|color\.palette) с палитрой (\d+) (цвет|цвета|цветов)$/,
      (m) => `Added ${m[1]} with a ${colours(m[2])} palette to the pipeline`],
    [/^Pipeline не принял шаг: (.*)$/, (m) => `The pipeline rejected the step: ${m[1]}`],

    // -- Smart Palette Lab: сохранение и избранное -------------------------
    [/^Палитра сохранена: (.+) · (\d+) (цвет|цвета|цветов)$/,
      (m) => `Palette saved: ${m[1]} · ${colours(m[2])}`],
    [/^(Экспорт GPL|Экспорт JSON|CSS-переменные выгружены): (\d+) (цвет|цвета|цветов)$/,
      (m) => `${t(m[1])}: ${colours(m[2])}`],
    [/^Импорт \((.+)\): (\d+) (цвет|цвета|цветов)$/, (m) => `Import (${t(m[1])}): ${colours(m[2])}`],
    [/^JSON не разобран: (.*)$/, (m) => `JSON not parsed: ${m[1]}`],
    [/^Файл не сохранился: (.*)$/, (m) => `The file was not saved: ${m[1]}`],
    [/^Файл не прочитан: (.*)$/, (m) => `The file was not read: ${m[1]}`],
    [/^Загружена палитра: (.*)$/, (m) => `Palette loaded: ${m[1]}`],
    [/^Палитра продублирована: (.*)$/, (m) => `Palette duplicated: ${m[1]}`],
    [/^Палитра удалена: (.*)$/, (m) => `Palette deleted: ${m[1]}`],
    [/^(.+) \(копия\)$/, (m) => `${m[1]} (copy)`],
    [/^(.+) · избранное$/, (m) => `${m[1]} · favourite`],
    [/^Убрать из избранного: (.*)$/, (m) => `Remove from favourites: ${m[1]}`],
    [/^В избранное: (.*)$/, (m) => `Add to favourites: ${m[1]}`],
    [/^В избранном: (.*)$/, (m) => `In favourites: ${m[1]}`],
    [/^Свои палитры хранятся отдельно: ключ localStorage «(.+)», палитры приложения не меняются\.$/,
      (m) => `Your palettes are stored separately: the localStorage key is “${m[1]}”, app palettes stay untouched.`],

    // -- Brush Mask Studio -------------------------------------------------
    [/^Маска «(.+)» станет кистевой: рамка\/градиент заменяются штрихами$/,
      (m) => `The mask “${m[1]}” becomes a brush mask: the frame and gradient are replaced by strokes`],
    [/^Маска «(.+)»: (\d+) штрих\(ов\), покрытие ≈ (\d+) %\. (.*)$/,
      (m) => `Mask “${m[1]}”: ${m[2]} strokes, coverage ≈ ${m[3]} %. ${t(m[4])}`],
    // Пункт списка масок: «Маска 1 — кисть (4)» / «Маска 1 — рамка».
    [/^(.+) — (кисть|градиент|радиус|рамка|эллипс|контур|объединённая) \((\d+)\)$/,
      (m) => `${t(m[1])} — ${t(m[2])} (${m[3]})`],
    [/^(.+) — (кисть|градиент|радиус|рамка|эллипс|контур|объединённая)$/,
      (m) => `${t(m[1])} — ${t(m[2])}`],

    // -- Command Palette ---------------------------------------------------
    [/^Неизвестный эффект: (.*)$/, (m) => `Unknown effect: ${m[1]}`],
    [/^Шаг добавлен: (.*)$/, (m) => `Step added: ${t(m[1])}`],
    [/^(.+) не выполнено: (.*)$/, (m) => `${t(m[1])} failed: ${m[2]}`],
    [/^(.+) не подключён$/, (m) => `${t(m[1])} is not connected`],
    [/^Команда не выполнена: (.*)$/, (m) => `The command failed: ${m[1]}`],

    // -- Start screen ------------------------------------------------------
    [/^Миниатюра демо «(.+)»$/, (m) => `Demo thumbnail “${m[1]}”`],
    [/^(.+)\. (.+) Открыть демо-проект\.$/, (m) => `${m[1]}. ${t(m[2])} Open the demo project.`],
    [/^Открыть проект «(.+)», (.*)$/, (m) => `Open the project “${m[1]}”, ${t(m[2])}`],
    [/^(.*?)(\d[\d,]*)\s?(КБ|МБ|Б)$/, (m) => `${m[1]}${m[2]} ${{ КБ: 'KB', МБ: 'MB', Б: 'B' }[m[3]]}`],

    // -- Snapshots ---------------------------------------------------------
    [/^(.+)\. Маски: (изменены|без изменений)$/, (m) => `${tSegments(m[1])}. Masks: ${t(m[2])}`],
    [/^Маски: (изменены|без изменений)$/, (m) => `Masks: ${t(m[1])}`],
    [/^Добавлено (\d+) (шаг|шага|шагов): (.+)$/, (m) => `Added ${m[1]} step${plural(m[1])}: ${tList(m[3])}`],
    [/^Убрано (\d+): (.+)$/, (m) => `Removed ${m[1]}: ${tList(m[2])}`],
    [/^Изменено параметров: (\d+)$/, (m) => `Parameters changed: ${m[1]}`],
    [/^проект «(.+)»$/, (m) => `project “${m[1]}”`],
    [/^Снимков: (\d+) из (\d+) · (.+?) · отмечено: (\d+)$/,
      (m) => `Snapshots: ${m[1]} of ${m[2]} · ${t(m[3])} · selected: ${m[4]}`],
    [/^Снимков: (\d+) из (\d+) · (.+)$/, (m) => `Snapshots: ${m[1]} of ${m[2]} · ${t(m[3])}`],
    [/^Отметить «(.+)» \(двойной щелчок — восстановить\)$/, (m) => `Select “${m[1]}” (double click to restore)`],
    [/^Лимит (\d+): самый старый снимок убран$/, (m) => `Limit of ${m[1]}: the oldest snapshot was removed`],
    [/^Снимок сохранён: (.*)$/, (m) => `Snapshot saved: ${m[1]}`],
    [/^Снимок восстановлен: (.*?) \((\d+) (шаг|шага|шагов)\)$/, (m) => `Snapshot restored: ${m[1]} (${m[2]} steps)`],
    [/^Снимок переименован: (.*)$/, (m) => `Snapshot renamed: ${m[1]}`],
    [/^Снимок удалён: (.*)$/, (m) => `Snapshot deleted: ${m[1]}`],
    [/^Сравнено: «(.+)» и «(.+)»$/, (m) => `Compared: “${m[1]}” and “${m[2]}”`],
    [/^Экспортировано снимков: (\d+)$/, (m) => `Snapshots exported: ${m[1]}`],
    [/^Импортировано: (\d+) из (\d+)( \(лимит \d+, старые убраны\))?( \(отброшено шагов с неизвестным эффектом: (\d+) — (.+)\))?$/,
      (m) => `Imported: ${m[1]} of ${m[2]}${m[3] ? ' (the oldest were removed)' : ''}`
        + (m[4] ? ` (steps with unknown effects dropped: ${m[5]} — ${m[6]})` : '')],
    [/^В файле нет снимков с известными эффектами \(отброшено шагов: (\d+)\)$/,
      (m) => `The file has no snapshots with known effects (steps dropped: ${m[1]})`],
    [/^Импортировано: (\d+) из (\d+) \(лимит \d+, старые убраны\)$/,
      (m) => `Imported: ${m[1]} of ${m[2]} (the oldest were removed)`],
    [/^Импортировано: (\d+) из (\d+)$/, (m) => `Imported: ${m[1]} of ${m[2]}`],
    [/^Импорт не удался: (.*)$/, (m) => `The import failed: ${t(m[1])}`],
    [/^Не удалось выгрузить файл: (.*)$/, (m) => `Could not export the file: ${m[1]}`],
    [/^(.+) · (\d+) (маска|маски|масок)$/, (m) => `${t(m[1])} · ${m[2]} mask${plural(m[2])}`],
    [/^(.+) · (\d+) (шаг|шага|шагов)$/, (m) => `${m[1]} · ${m[2]} steps`],

    // -- Showcase ----------------------------------------------------------
    [/^Шаг (\d+)$/, (m) => `Step ${m[1]}`],
    [/^В стеке (\d+) шаг\(ов\): свободные плитки показывают результат$/,
      (m) => `The stack has ${m[1]} steps: the free tiles show the result`],
    [/^Карточка (\d+) × (\d+) готова$/, (m) => `Card ${m[1]} × ${m[2]} is ready`],
    [/^(\d+) эффект\(ов\)$/, (m) => `${m[1]} effects`],
    [/^Сохранено: (.*)$/, (m) => `Saved: ${m[1]}`],

    // -- составные строки: должны стоять последними ------------------------
    // Счётчик палитры и подписи вида «16 цветов · Median Cut» приходят
    // склейкой из кусков, поэтому переводим посегментно, а не целиком.
    [/^(\d+) (цвет|цвета|цветов)$/, (m) => colours(m[1])],
    [/^(\d+) (цвет|цвета|цветов) в результате$/, (m) => `${colours(m[1])} in the result`],
    [/^(.+?) → (.+)$/, (m) => [m[1], m[2]].map((part) => t(part)).join(' → ')],
    [/^(.+?) · (.+)$/, (m) => tList(String(m[1]) + ' · ' + String(m[2]))],
    // -- статусы финальной приёмки -----------------------------------------
    [/^Пересчитываю вариант (\d+)…$/, (m) => `Recalculating variant ${m[1]}…`],
    [/^Удалить палитру «(.+)»\?$/, (m) => `Delete the palette “${t(m[1])}”?`]
  ]);
})();
