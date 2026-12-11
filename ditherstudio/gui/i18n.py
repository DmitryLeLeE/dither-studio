"""Small, dependency-light English layer for the Qt front-end.

Russian remains the source language in the code.  The English catalogue is
keyed by the exact source strings, so a missing translation falls back to
Russian instead of producing an empty label.  Language is chosen at start-up;
the sidebar writes the setting and asks for a restart because Qt widgets are
built with their source text once.
"""

from __future__ import annotations

from typing import Any

LANGUAGES: tuple[tuple[str, str], ...] = (("ru", "Русский"), ("en", "English"))
DEFAULT_LANGUAGE = "ru"
_current = DEFAULT_LANGUAGE


UI_EN: dict[str, str] = {
    "Файл": "File",
    "Вектор": "Vector",
    "Упрощение": "Simplification",
    "Мин. область": "Min region",
    "Цветов": "Colors",
    "Допуск цвета": "Color tolerance",
    "Сглаживание контура": "Contour smoothing",
    "Правка": "Edit",
    "Вид": "View",
    "Справка": "Help",
    "Открыть…": "Open…",
    "Открыть изображение": "Open image",
    "Открыть изображение…": "Open image…",
    "Новый проект": "New project",
    "Открыть проект…": "Open project…",
    "Сохранить проект": "Save project",
    "Сохранить проект как…": "Save project as…",
    "Экспорт…": "Export…",
    "Экспорт в полном разрешении": "Export at full resolution",
    "Пакетная обработка…": "Batch process…",
    "Обработать папку целиком": "Process a whole folder",
    "Сохранить пресет…": "Save preset…",
    "Выход": "Quit",
    "Отменить": "Undo",
    "Повторить": "Redo",
    "Удалить шаг": "Delete step",
    "Дублировать шаг": "Duplicate step",
    "Сбросить параметры": "Reset parameters",
    "Вписать": "Fit",
    "Увеличить": "Zoom in",
    "Уменьшить": "Zoom out",
    "Сравнить": "Compare",
    "Сравнить (C)": "Compare (C)",
    "МАСКА": "MASK",
    "Маска": "Mask",
    "Маски шагов: выбрать и редактировать на холсте": "Step masks: pick one and edit it on the canvas",
    "Масок пока нет": "No masks yet",
    "Добавить маску текущему шагу": "Add a mask to the current step",
    "Маска: {name}": "Mask: {name}",
    "Добавлен эффект: {name}": "Effect added: {name}",
    "Только в маске": "Only inside the mask",
    "Применить шаг только внутри области; остальное оставить как было.": "Apply this step only inside the region; leave the rest untouched.",
    "Маска холста": "Canvas mask",
    "МАСКА ХОЛСТА": "CANVAS MASK",
    "Работать только с маской": "Work inside the mask only",
    "Применять все эффекты только внутри маски холста.": "Apply every effect only inside the canvas mask.",
    "Обвести новую область: форма станет произвольной": "Draw a new area: the shape becomes freeform",
    "Удалить текущий эффект из pipeline (Delete)": "Delete the current effect from the pipeline (Delete)",
    "← Эффекты": "← Effects",
    "К списку эффектов": "Back to the effect list",
    "Эффект удалён": "Effect deleted",
    "Все эффекты работают только внутри маски холста": "Every effect works only inside the canvas mask",
    "Маска холста выключена: эффекты действуют по всему изображению": "Canvas mask off: effects cover the whole image",
    "Одна маска на весь pipeline: внутри неё работают все эффекты, снаружи остаётся исходное изображение.": "One mask for the whole pipeline: every effect works inside it, the original image stays outside.",
    "Эффектов в pipeline: {count}. Маска применяется ко всем сразу, маски шагов действуют поверх неё.": "Effects in the pipeline: {count}. The mask applies to all of them; step masks layer on top.",
    "Pipeline пуст: маска сохранится и включится, как только появится первый эффект.": "The pipeline is empty: the mask is kept and turns on with the first effect.",
    "Форма": "Shape",
    "Прямоугольник": "Rectangle",
    "Эллипс": "Ellipse",
    "Произвольная форма": "Freeform",
    "Ш": "W",
    "В": "H",
    "Обвести": "Draw",
    "Нарисовать новую область прямо на холсте": "Draw a new region directly on the canvas",
    "Край": "Edge",
    "Половина": "Half",
    "Инверсия": "Invert",
    "Тяните углы и стороны рамки. Shift — сохранить пропорции, Alt — от центра, стрелки — сдвиг на 1 px.": "Drag the corners and edges. Shift keeps the proportions, Alt resizes from the centre, arrow keys nudge by 1 px.",
    "Обведите область мышью или расставьте точки щелчками, Enter — замкнуть. Щелчок по ребру добавляет точку. Shift — пропорции, Alt — от центра, стрелки — сдвиг на 1 px.": "Drag around the region or click points, Enter closes the outline. Click an edge to add a point. Shift keeps the proportions, Alt resizes from the centre, arrow keys nudge by 1 px.",
    "Тяните рамку и правый край прямо на холсте.": "Drag the box or its right edge on the canvas.",
    "Показать оригинал слева от разделителя": "Show the original left of the divider",
    "Скрыть панели": "Hide panels",
    "Показать панели": "Show panels",
    "Режим только изображения": "Image-only mode",
    "Полный экран": "Fullscreen",
    "Развернуть окно на весь экран": "Expand the window to fullscreen",
    "Руководство пользователя": "User guide",
    "Открыть недавние": "Open recent",
    "Недавние проекты": "Recent projects",
    "Недавние файлы": "Recent files",
    "Нет недавних файлов": "No recent files",
    "Нет недавних проектов": "No recent projects",
    "Очистить список": "Clear list",
    "Качество превью": "Preview quality",
    "Превью 1200 px": "Preview 1200 px",
    "Превью 1600 px": "Preview 1600 px",
    "Превью 2048 px": "Preview 2048 px",
    "О программе": "About",
    "Открыть": "Open",
    "Импорт": "Import",
    "Экспорт": "Export",
    "Библиотека": "Library",
    "Параметры": "Parameters",
    "Оформление": "Appearance",
    "Язык": "Language",
    "Применится после перезапуска.": "Applies after restart.",
    "Русский": "Russian",
    "Розовая": "Rose",
    "Сбросить всё": "Reset all",
    "Непрозрачность": "Opacity",
    "Формат": "Format",
    "Режим": "Mode",
    "Тон": "Tint",
    "Тон:": "Tint:",
    "Нет изображения": "No image",
    "Откройте изображение\nили перетащите файл сюда": "Open an image\nor drop a file here",
    "без изображения": "no image",
    "изображение": "image",
    "откройте файл или перетащите его в окно": "open a file or drop it into the window",
    "Dither Studio — без изображения": "Dither Studio — no image",
    "web и desktop": "web and desktop",
    "Библиотека эффектов": "Effect library",
    "Параметры выбранного эффекта": "Parameters for the selected effect",
    "Pipeline: порядок эффектов": "Pipeline: effect order",
    "Пресеты": "Presets",
    "Пресеты ·": "Presets ·",
    "Поиск пресета…": "Search presets…",
    "Поиск пресета": "Search presets",
    "Поиск по названию и описанию…": "Search by name and description…",
    "Поиск эффекта": "Search effects",
    "эффектов": "effects",
    "Избранное": "Favourites",
    "Недавние": "Recent",
    "В избранное": "Add to favourites",
    "Убрать из избранного": "Remove from favourites",
    "Закрепить эффект в начале библиотеки": "Pin the effect to the top of the library",
    "Добавить в pipeline": "Add to pipeline",
    "Добавить эффект": "Add effect",
    "Удалить свой пресет": "Delete custom preset",
    "Удалить пресет": "Delete preset",
    "Удалить пользовательский пресет «{name}»?": "Delete custom preset “{name}”?",
    "Выберите шаг pipeline, чтобы настроить его.": "Select a pipeline step to edit it.",
    "Pipeline пуст.\nДобавьте эффект из библиотеки или кнопкой «Добавить эффект».": "The pipeline is empty.\nAdd an effect from the library or with “Add effect”.",
    "Добавьте эффект в pipeline — параметры появятся здесь.\nЭффекты открываются на вкладке «Библиотека» слева.": "Add an effect to the pipeline — its parameters will appear here.\nEffects are on the Library tab on the left.",
    "ШАГ PIPELINE": "PIPELINE STEP",
    "Смешивание": "Blend",
    "Адаптивная (из изображения)": "Adaptive (from image)",
    "Своя палитра": "Custom palette",
    "Обычный": "Normal",
    "Умножение": "Multiply",
    "Экран": "Screen",
    "Перекрытие": "Overlay",
    "Мягкий свет": "Soft light",
    "Разница": "Difference",
    "Основные": "Main",
    "Цвет и палитра": "Colour & palette",
    "Переключатели": "Switches",
    "Случайность": "Randomness",
    "Сбросить группу": "Reset group",
    "Цвет": "Colour",
    "пикселей": "pixels",
    "эффект": "effect",
    "эффекта": "effects",
    "шаг": "step",
    "шага": "steps",
    "шагов": "steps",
    "Пакетная обработка": "Batch processing",
    "Пакетная обработка папки": "Batch process a folder",
    "Один pipeline применяется к каждому файлу. Файлы обрабатываются по одному, существующие результаты пропускаются без перезаписи.": "One pipeline is applied to every file. Files are processed one at a time; existing results are skipped unless overwrite is enabled.",
    "Папка или один файл": "Folder or a single file",
    "Файл…": "File…",
    "Папка…": "Folder…",
    "Источник": "Source",
    "Куда сохранять результаты": "Where to save results",
    "Папка результата": "Output folder",
    "Текущий pipeline": "Current pipeline",
    "Обработка": "Processing",
    "Включая подпапки": "Include subfolders",
    "Качество JPEG/WebP": "JPEG/WebP quality",
    "Фон для JPEG/BMP": "JPEG/BMP background",
    "Доступно: {stem}, {name}, {ext}, {index}, {preset}": "Available: {stem}, {name}, {ext}, {index}, {preset}",
    "Шаблон имени": "Name template",
    "Перезаписывать существующие результаты": "Overwrite existing results",
    "По умолчанию существующие файлы пропускаются": "Existing files are skipped by default",
    "Записать CSV-отчёт рядом с результатами": "Write a CSV report next to the results",
    "Источник не изменяется. Отчёт создаётся с уникальным именем (batch_report_ГГГГММДД_ЧЧММСС.csv).": "The source is never modified. The report gets a unique name (batch_report_YYYYMMDD_HHMMSS.csv).",
    "Запустить": "Start",
    "Изображение": "Image",
    "Изображения (*.png *.jpg *.jpeg *.tif *.tiff *.webp *.bmp);;Все файлы (*.*)": "Images (*.png *.jpg *.jpeg *.tif *.tiff *.webp *.bmp);;All files (*.*)",
    "Проект Dither Studio (*.dstudio);;Все файлы (*.*)": "Dither Studio project (*.dstudio);;All files (*.*)",
    "Все файлы (*.*)": "All files (*.*)",
    "Папка с изображениями": "Image folder",
    "Пресет:": "Preset:",
    "Пресет": "Preset",
    "Название": "Name",
    "Описание": "Description",
    "Например: Мой газетный растр": "For example: My newsprint",
    "Что делает пресет (необязательно)": "What the preset does (optional)",
    "Сохранить": "Save",
    "Сохранить пресет": "Save preset",
    "Сохранить результат": "Save result",
    "Экспорт результата": "Export result",
    "Обзор…": "Browse…",
    "Изменить размер при экспорте": "Resize on export",
    "Пропорции": "Keep proportions",
    "Размер": "Size",
    "× В": "× H",
    "8 бит на канал": "8 bits per channel",
    "16 бит на канал": "16 bits per channel",
    "Глубина": "Bit depth",
    "Как в источнике": "Same as source",
    "Разрешение": "Resolution",
    "sRGB — встроить профиль": "sRGB — embed profile",
    "Без профиля": "No profile",
    "Профиль": "Profile",
    "Качество": "Quality",
    "Сжатие PNG": "PNG compression",
    "Сохранить прозрачность": "Keep transparency",
    "Фон": "Background",
    "Копировать EXIF (ориентация сбрасывается)": "Copy EXIF (orientation is reset)",
    "Открыть папку после экспорта": "Open the folder after export",
    "Отмена": "Cancel",
    "Экспортировать": "Export",
    "Цвет и печать": "Colour & print",
    "Сохранение": "Saving",
    "Полное разрешение:": "Full resolution:",
    "бит · ≈": "bit · ≈",
    "МБ без сжатия": "MB uncompressed",
    "TIFF 16 бит записывается без сжатия — файл будет крупным.": "16-bit TIFF is written without compression — the file will be large.",
    "PNG 16 бит — без потерь, альфа поддерживается.": "16-bit PNG is lossless; alpha is supported.",
    "BMP не хранит профиль и прозрачность.": "BMP stores neither an ICC profile nor transparency.",
    "WebP хранит ICC, но не DPI.": "WebP stores ICC but not DPI.",
    "EXIF копируется с ориентацией 1: пиксели уже повёрнуты.": "EXIF is copied with orientation 1: pixels are already rotated.",
    "Укажите путь к файлу.": "Enter a file path.",
    "Папка не существует": "Folder does not exist",
    "Файл существует": "File exists",
    "Размер больше 50 Мп — уменьшите изображение.": "The image is over 50 MP — resize it first.",
    "Введите название.": "Enter a name.",
    "PNG — без потерь, альфа, 8/16 бит": "PNG — lossless, alpha, 8/16 bit",
    "JPEG — фото, без альфы, 8 бит": "JPEG — photos, no alpha, 8 bit",
    "TIFF — для печати, 8/16 бит": "TIFF — for print, 8/16 bit",
    "WebP — компактный, альфа, 8 бит": "WebP — compact, alpha, 8 bit",
    "BMP — без сжатия, без альфы": "BMP — uncompressed, no alpha",
    "PNG (альфа)": "PNG (alpha)",
    "Полное разрешение: {width}×{height} px · {depth} бит · ≈ {mb:.0f} МБ без сжатия": "Full resolution: {width}×{height} px · {depth} bit · ≈ {mb:.0f} MB uncompressed",
    "Версия {version} · Windows · CPU": "Version {version} · Windows · CPU",
    "Профессиональная обработка изображений: дизеринг, растры, retro-графика и glitch-арт.\n\nУскорение: {acceleration}.\nGPU не требуется. Оригинальные файлы не изменяются.\n\nДокументация: docs/USER_GUIDE.md, docs/ALGORITHMS.md, PROJECT_STATUS.md.": "Image processing for print and screen: dithering, halftones, retro graphics and glitch art.\n\nAcceleration: {acceleration}.\nNo GPU required. Original files are never modified.\n\nDocumentation: docs/USER_GUIDE.md, docs/ALGORITHMS.md, PROJECT_STATUS.md.",
    "Источник не найден.": "The source was not found.",
    "Укажите папку результата.": "Choose an output folder.",
    "Шаблон имени пуст.": "The name template is empty.",
    "Текущий pipeline пуст. Добавьте эффект или выберите пресет.": "The current pipeline is empty. Add an effect or choose a preset.",
    "Версия": "Version",
    "Не удалось загрузить пресет:": "Could not load preset:",
    "Не удалось создать папку:": "Could not create folder:",
    "Не удалось сохранить пресет:": "Could not save preset:",
    "Не удалось восстановить состояние:": "Could not restore state:",
    "Не удалось записать отчёт:": "Could not write the report:",
    "Отчёт": "Report",
    "… и ещё": "… and more",
    "CSV-отчёт:": "CSV report:",
    "Не удалось открыть файл:": "Could not open file:",
    "Внутренняя ошибка рендера:": "Internal render error:",
    "Внутренняя ошибка экспорта:": "Internal export error:",
    "Внутренняя ошибка пакетной обработки:": "Internal batch error:",
    "Полный просмотр": "Full view",
    "Ошибка загрузки": "Load error",
    "Ошибка обработки": "Processing error",
    "Ошибка экспорта": "Export error",
    "Проект": "Project",
    "Проект сохранён:": "Project saved:",
    "Перезаписать проект": "Overwrite project",
    "Пресет существует": "Preset already exists",
    "История": "History",
    "Автосохранение:": "Autosave:",
    "Восстановить проект": "Restore project",
    "Проект восстановлен из автосохранения": "Project restored from autosave",
    "Восстановление": "Recovery",
    "Найдено автосохранение несохранённого проекта:": "An autosave of an unsaved project was found:",
    "Восстановить его?": "Restore it?",
    "Автосохранение недоступно: нет доступа к папке данных": "Autosave is unavailable: the data folder is not accessible",
    "Несохранённые изменения": "Unsaved changes",
    "В проекте есть несохранённые изменения. Сохранить?": "The project has unsaved changes. Save them?",
    "Проект загружен без изображения": "Project loaded without an image",
    "Изображение не найдено": "Image not found",
    "Не найден файл:": "File not found:",
    "Выбрать изображение вручную?": "Choose the image manually?",
    "Выбрать изображение": "Choose image",
    "Сначала откройте изображение.": "Open an image first.",
    "Подготовка превью": "Preparing preview",
    "Полный рендер 100%": "Full render at 100%",
    "рендер {scale}%": "render {scale}%",
    "рендер 100% — показано превью (> 24 Мп)": "render 100% — preview shown (> 24 MP)",
    "мс": "ms",
    "полный рендер 100%": "full render at 100%",
    "100%: изображение больше 24 Мп — показано превью; экспорт полный": "100%: image is over 24 MP — preview shown; export stays full-size",
    "FULL: изображение больше 24 Мп — показано превью; экспорт полный": "FULL: image is over 24 MP — preview shown; export stays full-size",
    "STILL: превью обновится по отпусканию слайдера": "STILL: preview updates when the slider is released",
    "STILL: отпустите слайдер или нажмите Enter, чтобы пересчитать": "STILL: release the slider or press Enter to re-render",
    "Оформление и параметры сброшены": "Appearance and parameters reset",
    "Применён пресет:": "Preset applied:",
    "Pipeline пуст — нечего сохранять.": "The pipeline is empty — nothing to save.",
    "» сохранён": "” saved",
    "Пресет «": "Preset “",
    "Экспорт:": "Export:",
    "Экспорт завершён:": "Export complete:",
    "Экспорт отменён": "Export cancelled",
    "Обработано:": "Processed:",
    "Пропущено:": "Skipped:",
    "Ошибок:": "Errors:",
    "Задание отменено.": "Job cancelled.",
    "Ошибки:": "Errors:",
    "Открыть проект": "Open project",
    "Файл не найден:": "File not found:",
    "Не удалось сохранить проект:": "Could not save project:",
    "Не удалось открыть проект:": "Could not open project:",
    "Не удалось выполнить:": "Could not complete:",
    "Вернуть оформление по умолчанию и сбросить параметры всех шагов pipeline?": "Restore the default appearance and reset every pipeline step?",
    "Загрузка": "Loading",
    "Загрузка…": "Loading…",
    "Готово": "Ready",
    "Нет": "No",
    "Да": "Yes",
    "OK": "OK",
    "Открыть папку": "Open folder",
    "Удалить": "Delete",
    "Перезаписать": "Overwrite",
    "Продолжить": "Continue",
    "Создать": "Create",
    "Папка «": "Folder “",
    "» не существует. Создать её?": "” does not exist. Create it?",
    "Файл «": "File “",
    "» уже существует. Перезаписать?": "” already exists. Overwrite it?",
    "Удалить пользовательский пресет «": "Delete custom preset “",
    "»?": "”?",
}

EFFECT_EN: dict[str, tuple[str, str]] = {
    "dither.error_diffusion": (
        "Error diffusion",
        "Classic error diffusion over neighbouring pixels: eight kernels plus Riemersma along a Hilbert curve, with serpentine order and perceptual colour matching.",
    ),
    "dither.ordered": (
        "Ordered dithering (Bayer)",
        "A 2×2…16×16 Bayer threshold matrix. For N-colour palettes the amplitude follows the number of levels; at 1 bit it is the classic Bayer pattern.",
    ),
    "dither.blue_noise": (
        "Blue-noise dithering",
        "Threshold mask with suppressed low frequencies: an even structure without visible cells, closer to stochastic screening.",
    ),
    "dither.random": (
        "Random dithering",
        "Uniform noise instead of a threshold matrix; useful for texture and film grain.",
    ),
    "dither.threshold": (
        "Threshold (2 colours)",
        "Direct luminance threshold into two colours. Softness antialiases the edge without turning the result into a blur.",
    ),
    "halftone.am": (
        "Halftone dot (AM)",
        "A rotated regular screen with an accurate tonal scale: a 50% tone covers 50% of the area with ink. Dot shapes, dot gain and antialiasing.",
    ),
    "halftone.cmyk": (
        "CMYK halftone",
        "Colour separation with black generation, ink limit, four screens at 15/75/0/45° and subtractive synthesis with a rosette.",
    ),
    "halftone.fm": (
        "Stochastic screen (FM)",
        "Irregular blue-noise screening without angles or a rosette. Ink density is driven by tone and dot gain.",
    ),
    "halftone.riso": (
        "Riso: two inks",
        "Two inks on paper: the main screen carries midtones, the second adds density and hue. Misregistration and grain make it feel like a real risograph.",
    ),
    "halftone.shape_designer": (
        "Shape Designer",
        "Geometric dithering with circles, squares, triangles, lines and diamonds mapped to luminance ranges.",
    ),
    "retro.scanlines": (
        "Scanlines",
        "Regular dark CRT lines with soft edges and an adjustable phase.",
    ),
    "retro.crt_mask": (
        "CRT mask",
        "RGB aperture grille or slot mask with brightness compensation.",
    ),
    "retro.chromatic": (
        "Chromatic aberration",
        "Shift or radial separation of the R/B channels, like a lens or a CRT.",
    ),
    "retro.vignette": (
        "Vignette",
        "Radial darkening (or tinting) from the centre to the edges.",
    ),
    "retro.pixelate": (
        "Pixelate",
        "Block averaging or centre sampling; the block size is measured in full-frame pixels.",
    ),
    "retro.posterize": (
        "Posterize",
        "Limit the number of levels per channel — the base of CGA/EGA aesthetics.",
    ),
    "retro.duotone": (
        "Duotone",
        "Two-colour gradient mapped to luminance: shadows and highlights are set separately.",
    ),
    "retro.vhs": (
        "VHS / video tape",
        "Line jitter, chroma delay, tracking bands, head switching and dropouts.",
    ),
    "retro.crt": (
        "CRT screen",
        "Barrel geometry, bloom and edge falloff — like a real tube.",
    ),
    "retro.lcd": (
        "LCD screen (Game Boy)",
        "Large DMG pixels, matrix grid, ghosting and a green glow.",
    ),
    "retro.film": (
        "35 mm film",
        "Negative film: grain in highlights and shadows, halation around bright areas, gate weave, dust and scratches.",
    ),
    "glitch.channel_shift": (
        "Channel shift",
        "Moves R and B along a direction; edge pixels are stretched.",
    ),
    "glitch.slice": (
        "Slice glitch",
        "Random horizontal (or vertical) strips with an offset.",
    ),
    "glitch.block_displace": (
        "Block displacement",
        "Rectangular fragments are copied from elsewhere in the frame (datamosh logic).",
    ),
    "glitch.pixel_sort": (
        "Pixel sorting",
        "Sorts continuous runs of rows or columns by luminance or a channel. Thresholds decide which pixels take part.",
    ),
    "glitch.noise": (
        "Noise",
        "Additive Gaussian or uniform noise, monochrome or colour.",
    ),
    "glitch.jpeg": (
        "JPEG damage",
        "Real databending: the image is encoded as JPEG, stream bytes are corrupted and the stream is decoded again.",
    ),
    "glitch.datamosh": (
        "Datamosh",
        "Macroblocks drift along a shared motion vector and colour smears behind them, like missing I-frames in compressed video.",
    ),
    "color.grayscale": (
        "Grayscale",
        "Convert to grey using Rec.709, channel average or channel maximum.",
    ),
    "color.tone": (
        "Exposure & contrast",
        "Exposure in linear light, contrast around the midpoint, gamma and saturation. Useful as a preparation step before dithering.",
    ),
    "color.palette": (
        "Palette (no dithering)",
        "Replaces each pixel with the nearest palette colour, without error diffusion.",
    ),
    "distort.wave": (
        "Wave / line",
        "A wave or straight shift from a movable axis: drag the line on the canvas to place the distortion.",
    ),
}

PARAM_EN: dict[str, str] = {
    "Форма": "Shape",
    "Тёмные тона": "Dark tones",
    "Средние тона": "Midtones",
    "Светлые тона": "Highlights",
    "Размер ячейки": "Cell size",
    "Плотность": "Density",
    "Угол": "Angle",
    "Мин. размер": "Min size",
    "Макс. размер": "Max size",
    "Случайный сдвиг": "Random jitter",
    "Seed": "Seed",
    "Цвет фигур": "Shape colour",
    "Цвет фона": "Background colour",
    "Алгоритм": "Algorithm",
    "Палитра": "Palette",
    "Цветов в адаптивной палитре": "Colours in adaptive palette",
    "Своя палитра (hex через запятую)": "Custom palette (hex, comma-separated)",
    "Цветовое расстояние": "Colour distance",
    "Сила дизеринга": "Dither strength",
    "Пиксель, px": "Pixel, px",
    "Серпантин": "Serpentine",
    "Матрица": "Matrix",
    "Зерно": "Seed",
    "Порог": "Threshold",
    "Мягкость": "Softness",
    "Цвет чернил": "Ink colour",
    "Цвет бумаги": "Paper colour",
    "Ячейка растра, px": "Screen cell, px",
    "Угол, °": "Angle, °",
    "Форма точки": "Dot shape",
    "Прирост точки": "Dot gain",
    "Сглаживание": "Antialiasing",
    "Цвет краски": "Ink colour",
    "Угол Cyan, °": "Cyan angle, °",
    "Угол Magenta, °": "Magenta angle, °",
    "Угол Yellow, °": "Yellow angle, °",
    "Угол Black, °": "Black angle, °",
    "Генерация чёрного": "Black generation",
    "Предел краски, %": "Ink limit, %",
    "Угол краски 1, °": "Ink 1 angle, °",
    "Угол краски 2, °": "Ink 2 angle, °",
    "Плотность краски 2": "Ink 2 density",
    "Сдвиг приводки, px": "Misregistration, px",
    "Зерно бумаги": "Paper grain",
    "Краска 1": "Ink 1",
    "Краска 2": "Ink 2",
    "Бумага": "Paper",
    "Период, px": "Spacing, px",
    "Толщина линии": "Line thickness",
    "Непрозрачность": "Opacity",
    "Фаза": "Phase",
    "Направление": "Direction",
    "Тип": "Type",
    "Масштаб, px": "Scale, px",
    "Сила": "Strength",
    "Компенсация яркости": "Brightness compensation",
    "Режим": "Mode",
    "Смещение, px": "Offset, px",
    "Угол сдвига, °": "Shift angle, °",
    "Начало": "Start",
    "Цвет краёв": "Edge colour",
    "Блок, px": "Block, px",
    "Метод": "Method",
    "Уровней на канал": "Levels per channel",
    "Сглаживание порога": "Threshold smoothing",
    "Тени": "Shadows",
    "Света": "Highlights",
    "Контраст": "Contrast",
    "Гамма": "Gamma",
    "Дрожание, px": "Jitter, px",
    "Задержка цвета, px": "Chroma delay, px",
    "Трекинг": "Tracking",
    "Выпадения": "Dropouts",
    "Шум": "Noise",
    "Изгиб": "Curvature",
    "Свечение": "Bloom",
    "Затемнение краёв": "Edge falloff",
    "Сетка": "Grid",
    "Послесвечение": "Ghosting",
    "Гало": "Halation",
    "Дрожание кадра, px": "Gate weave, px",
    "Пыль": "Dust",
    "Царапины": "Scratches",
    "Выцветание": "Fade",
    "Тепло": "Warmth",
    "Зерно кадра": "Frame seed",
    "Ось": "Axis",
    "Положение": "Position",
    "Амплитуда, px": "Amplitude, px",
    "Длина волны, px": "Wavelength, px",
    "Затухание": "Falloff",
    "Фаза, °": "Phase, °",
    "Каналы": "Channels",
    "Полос": "Slices",
    "Толщина, px": "Thickness, px",
    "Макс. сдвиг, px": "Max offset, px",
    "Заворачивать": "Wrap",
    "Блоков": "Blocks",
    "Размер, px": "Size, px",
    "Ключ": "Key",
    "Нижний порог": "Low threshold",
    "Верхний порог": "High threshold",
    "Макс. длина": "Max length",
    "Обратный порядок": "Reverse order",
    "Количество": "Amount",
    "Распределение": "Distribution",
    "Монохромный": "Monochrome",
    "Качество JPEG": "JPEG quality",
    "Повреждение": "Corruption",
    "Макроблок, px": "Macroblock, px",
    "Смещение": "Intensity",
    "Хвост цвета": "Colour smear",
    "Экспозиция, EV": "Exposure, EV",
    "Насыщенность": "Saturation",
    "Цветов в адаптивной": "Colours in adaptive",
    "Своя палитра (hex)": "Custom palette (hex)",
}

CHOICE_EN: dict[str, str] = {
    "Единая форма": "Single shape",
    "По диапазонам яркости": "By tonal range",
    "Треугольник": "Triangle",
    "Floyd–Steinberg": "Floyd–Steinberg",
    "Jarvis–Judice–Ninke": "Jarvis–Judice–Ninke",
    "Stucki": "Stucki",
    "Burkes": "Burkes",
    "Sierra (3 строки)": "Sierra (3 rows)",
    "Sierra (2 строки)": "Sierra (2 rows)",
    "Sierra Lite": "Sierra Lite",
    "Atkinson": "Atkinson",
    "Riemersma (кривая Гильберта)": "Riemersma (Hilbert curve)",
    "RGB (классика)": "RGB (classic)",
    "Oklab (перцептивное)": "Oklab (perceptual)",
    "2x2": "2×2",
    "4x4": "4×4",
    "8x8": "8×8",
    "16x16": "16×16",
    "Круг": "Round",
    "Квадрат": "Square",
    "Ромб": "Diamond",
    "Эллипс": "Ellipse",
    "Линия": "Line",
    "Крест": "Cross",
    "Выкл (1x)": "Off (1×)",
    "3x3": "3×3",
    "Горизонтальные": "Horizontal",
    "Вертикальные": "Vertical",
    "Апертурная решётка": "Aperture grille",
    "Слот-маска": "Slot mask",
    "Сдвиг": "Shift",
    "Волна": "Wave",
    "Сдвиг линии": "Line shift",
    "Вертикальная линия": "Vertical line",
    "Горизонтальная линия": "Horizontal line",
    "Радиальное расхождение": "Radial separation",
    "Среднее": "Average",
    "Центр блока": "Block centre",
    "R и B": "R and B",
    "Только R": "R only",
    "Только B": "B only",
    "Горизонтально": "Horizontal",
    "Вертикально": "Vertical",
    "Яркость": "Luminance",
    "Красный": "Red",
    "Зелёный": "Green",
    "Синий": "Blue",
    "Гауссов": "Gaussian",
    "Равномерный": "Uniform",
    "Яркость Rec.709": "Rec.709 luminance",
    "Максимум": "Maximum",
    "Oklab": "Oklab",
    "RGB": "RGB",
    "1-Bit (чёрный/белый)": "1-Bit (black/white)",
    "2 цвета (чёрный/белый)": "2 colours (black/white)",
    "Game Boy DMG": "Game Boy DMG",
    "Commodore 64": "Commodore 64",
    "IBM CGA 16": "IBM CGA 16",
    "PICO-8": "PICO-8",
    "ZX Spectrum": "ZX Spectrum",
    "NES (54 цвета)": "NES (54 colours)",
    "Teletext": "Teletext",
    "Amber CRT": "Amber CRT",
    "Green CRT": "Green CRT",
    "CGA 16": "CGA 16",
    "EGA 16": "EGA 16",
    "Чёрно-белая": "Black & white",
    "Чёрно-белая (1-bit)": "Black & white (1-bit)",
    "Серый 16": "Grey 16",
    "Серый 256": "Grey 256",
    "Web-safe 216": "Web-safe 216",
    "Адаптивная (из изображения)": "Adaptive (from image)",
    "Своя палитра": "Custom palette",
    "Обычный": "Normal",
    "Умножение": "Multiply",
    "Экран": "Screen",
    "Перекрытие": "Overlay",
    "Мягкий свет": "Soft light",
    "Разница": "Difference",
    "Нормальный": "Normal",
    "Замена": "Replace",
}

PRESET_EN: dict[str, tuple[str, str]] = {
    "onebit_ink": ("1-Bit Ink", "Black-and-white print with Atkinson diffusion and high contrast."),
    "gameboy_camera": ("Game Boy Camera", "DMG matrix: large pixels, grid, ghosting and a green glow."),
    "newsprint": ("Newsprint 45°", "Black newsprint screen at 45°: round dots, dot gain and warm paper."),
    "cmyk_press": ("CMYK Press", "Colour separation with black generation, ink limit and a 15/75/0/45° rosette."),
    "cga_title": ("CGA Title Screen", "Sixteen CGA colours and ordered Bayer dithering."),
    "vhs_1987": ("VHS 1987", "Line jitter, chroma bleed, tracking and scanlines."),
    "datamosh": ("Datamosh", "Displaced blocks, slices and channel separation — digital failure."),
    "blue_etch": ("Blue Noise Etching", "Stochastic 1-bit etching without a regular grid."),
    "riso_two_ink": ("Riso Two Ink", "Two inks on paper: main screen, second density, misregistration and grain."),
    "crt_arcade": ("CRT Arcade", "Curved tube, bloom, mask and scanlines."),
    "amber_terminal": ("Amber Terminal", "Amber monochrome terminal with a 4×4 Bayer matrix."),
    "jpeg_damage": ("JPEG Damage", "Real JPEG stream damage followed by decoding."),
    "portra_film": ("Portra 400", "Warm negative film: soft contrast, halation around highlights, grain and dust."),
    "super8": ("Super 8", "Home 8 mm film: heavy grain, unstable frame, scratches and fade."),
    "neon_noir": ("Neon Noir", "Night neon: film halation, contrast and a pink-purple duotone."),
    "photocopy": ("Photocopy", "Photocopy: torn black-and-white threshold, dust and uneven fill."),
    "riso_pink": ("Riso Pink", "Pink-plum risograph: two inks, misregistration and paper grain."),
    "thermal_cam": ("Thermal Camera", "Thermal camera: hot highlights in orange, cold shadows in violet."),
    "blueprint": ("Blueprint", "Blue copy paper: deep indigo and cyan highlights."),
    "c64": ("Commodore 64", "Sixteen C64 colours and ordered Bayer without smoothing."),
}

CATEGORY_EN: dict[str, str] = {
    "Dithering": "Dithering",
    "Halftone": "Halftone",
    "Retro": "Retro",
    "Glitch": "Glitch",
    "Color": "Colour",
    "Distort": "Distort",
    "Искажение": "Distort",
    "Дизеринг": "Dithering",
    "Растр": "Halftone",
    "Цвет": "Colour",
}


def set_language(code: str | None) -> str:
    global _current
    _current = code if code in {"ru", "en"} else DEFAULT_LANGUAGE
    return _current


def current_language() -> str:
    return _current


def tr(text: str, **values: Any) -> str:
    translated = text if _current != "en" else UI_EN.get(text, text)
    if values:
        # Подстановки нужны в обоих языках: иначе в русском интерфейсе видны «{width}».
        try:
            return translated.format(**values)
        except (KeyError, ValueError, IndexError):
            return translated
    return translated


def effect_name(effect: Any) -> str:
    if _current == "en":
        return EFFECT_EN.get(effect.type_id, (effect.name, ""))[0]
    return effect.name


def effect_description(effect: Any) -> str:
    if _current == "en":
        return EFFECT_EN.get(effect.type_id, ("", effect.description))[1]
    return effect.description


def param_label(label: str) -> str:
    return PARAM_EN.get(label, label) if _current == "en" else label


def choice_label(label: str) -> str:
    return CHOICE_EN.get(label, label) if _current == "en" else label


def category_label(label: str) -> str:
    return CATEGORY_EN.get(label, label) if _current == "en" else label


def preset_name(preset: Any) -> str:
    if _current == "en":
        return PRESET_EN.get(preset.key, (preset.name, ""))[0]
    return preset.name


def preset_description(preset: Any) -> str:
    if _current == "en":
        return PRESET_EN.get(preset.key, ("", preset.description))[1]
    return preset.description


def localize_widget_tree(root: Any) -> None:
    """Translate already-built widgets by exact Russian source text."""

    if _current != "en" or root is None:
        return
    from PySide6.QtGui import QAction
    from PySide6.QtWidgets import (
        QAbstractButton,
        QComboBox,
        QGroupBox,
        QLabel,
        QLineEdit,
        QMenu,
        QTabWidget,
        QWidget,
    )

    def put(obj: Any, text: str) -> str:
        return UI_EN.get(text, text)

    for obj in root.findChildren(QWidget) + [root]:
        if isinstance(obj, QLabel) and obj.text():
            obj.setText(put(obj, obj.text()))
        if isinstance(obj, QAbstractButton) and obj.text():
            obj.setText(put(obj, obj.text()))
        if isinstance(obj, QGroupBox) and obj.title():
            obj.setTitle(put(obj, obj.title()))
        if isinstance(obj, QLineEdit) and obj.placeholderText():
            obj.setPlaceholderText(put(obj, obj.placeholderText()))
        if isinstance(obj, QComboBox):
            for index in range(obj.count()):
                obj.setItemText(index, put(obj, obj.itemText(index)))
        if isinstance(obj, QTabWidget):
            for index in range(obj.count()):
                obj.setTabText(index, put(obj, obj.tabText(index)))
        if isinstance(obj, QMenu) and obj.title():
            obj.setTitle(put(obj, obj.title()))
        if obj.toolTip():
            obj.setToolTip(put(obj, obj.toolTip()))
        if obj.windowTitle():
            obj.setWindowTitle(put(obj, obj.windowTitle()))
    for action in root.findChildren(QAction):
        if action.text():
            action.setText(put(action, action.text()))
        if action.toolTip():
            action.setToolTip(put(action, action.toolTip()))
