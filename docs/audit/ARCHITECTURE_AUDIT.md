# ARCHITECTURE AUDIT — Dither Studio

## 1. Слои и зависимости

```
ditherstudio/
  core/            обработка изображений, без Qt
    effects/       реестр эффектов (dither, halftone, retro, glitch, distort, colorops)
    pipeline.py    Step, Pipeline, RenderContext, RenderCache, blend_arrays
    mask.py        StepMask: rect/ellipse/poly → alpha-поле
    image.py       ImageData (float32 RGB[A] + meta), load/save, ICC→sRGB
    formats.py     PNG16/TIFF16 писатели (собственные)
    renderer.py    render_preview / render_full / export_image
    project.py     .dstudio ZIP v2 (manifest + source + thumbnail + metadata)
    presets.py     Preset, BUILTIN_PRESETS, пользовательские JSON
    palettes.py    статические палитры, адаптивная (median cut)
    batch.py       run_batch
    autosave.py    автосейв и восстановление
    accelerate.py  необязательный numba-путь
  gui/             PySide6 6.12
    main_window.py оркестратор: состояние, undo/redo, проект, экспорт, панели
    params_panel.py параметры шага (аккордеон), слой и маска через MaskEditor
    mask_editor.py  общий редактор маски (шаг/холст)
    mask_page.py    страница «Маска холста»
    preview.py      QWidget-холст: зум, пан, сравнение, оверлеи маски и волны
    library.py, pipeline_panel.py, sidebar.py, widgets.py, theme.py, i18n.py
    worker.py       QThreadPool: PreviewManager, ExportManager, BatchManager, LoadManager
  cli.py           render/batch/presets/effects/selftest/uismoke/gui
docs/app/          статическая web-версия (ES-модули, Worker, ZIP-кодеки)
```

Правило «ядро не зависит от GUI» соблюдается: `core/*` не импортирует Qt, GUI и CLI
вызывают `renderer.*` и `project.*`. Это позволило добавить страницу «Маска» и
векторный экспорт без второго движка.

## 2. Модель данных

- `ImageData`: `rgb: float32 (H,W,3)`, `alpha: float32 (H,W)` или `None`, `meta` (dpi, exif, …).
  Вся обработка идёт в float32 0..1; 8/16 бит появляются только на записи.
- `Step`: `uid, effect, params, enabled, opacity, blend, mask`.
- `StepMask`: нормализованные `x,y,w,h` + `points` (poly) + `feather/invert`,
  `alpha(width, height)` — единое поле и для превью, и для экспорта.
- Маска холста (новая): `Pipeline.render(..., global_mask=...)` — финальный композит
  `original*(1-α) + processed*α`. Хранится в `Project.global_mask` (+ `global_mask_enabled`)
  и в manifest как `global_mask: {enabled, shape, …}` — общий формат с web.
- Проект: ZIP v2 `manifest.json` + `source/<name>` + `previews/thumbnail.png` +
  `metadata/source.json`; версия 1 читается (миграция на месте).

## 3. Потоки и отмена

- Превью, экспорт, загрузка и пачка выполняются в `QThreadPool` (`gui/worker.py`),
  у каждой задачи свой `cancel: np.ndarray[1]` — отмена по флагу внутри эффектов
  (`RenderContext.check_cancel`).
- Новая задача превью инвалидирует старую (generation-счётчик), результат устаревшей
  задачи игнорируется.
- Web: `docs/app/worker.js` + `generation` для отмены, рендер вне главного потока.

## 4. Кэширование

- `RenderCache` — префиксный кэш результатов шагов, 3 записи / ≤12 Мп
  (`core/pipeline.py`): ускоряет правку «хвоста» пайплайна (4,36× в бенчмарке).
- Кэш **не учитывает** маску холста: композит применяется после кэша, поэтому
  изменение глобальной маски не требует сброса кэша — это корректно и дёшево.

## 5. Цвет

- При чтении: если у файла есть ICC — конверсия в sRGB через Pillow `ImageCms`.
- Внутри: float32 без профиля (sRGB как рабочее пространство).
- При записи: ICC sRGB (588 байт), DPI, EXIF Orientation=1.
- Ограничение: нет Display P3 / AdobeRGB / CMYK-профилей, нет soft-proofing;
  16-битные PNG/TIFF пишутся значением `v*65535` из float32, но реальный динамический
  диапазон 8-битных входов не расширяется.

## 6. Экспорт

`render_full` → `save_image` (Pillow) либо собственные писатели PNG16/TIFF16.
Атомарная запись: временный файл + `os.replace`. Валидация размеров, DPI, форматов.
Отсутствует: SVG/PDF/EPS, раздельные цветовые формы, contact sheet.

## 7. Производительность (замеры из бенчмарков)

| Сценарий | Время | Память |
|---|---|---|
| 1080p Game Boy | 1,16 с рендер / 1,93 с экспорт | 194,6 МБ |
| 1080p CMYK | 5,69 / 6,68 с | 252,9 МБ |
| 4K Game Boy | 5,54 / 5,88 с | 793,5 МБ |
| 4K CMYK | 18,00 / 16,50 с | 1020,3 МБ |

Нет тайлового рендера: полный рендер ограничен 24 Мп в превью, экспорт — без лимита.
Error diffusion требует глобального контекста, поэтому наивные тайлы дадут швы;
тайловый путь для них возможен только с перекрытием и переносом ошибки между тайлами
(в roadmap как отдельная задача с тестом на идентичность результата).

## 8. Риски

1. **SVG-экспорт и большие изображения.** Контуры на 24 Мп дадут миллионы сегментов.
   Нужен лимит по числу пикселей/сегментов и честная ошибка, а не «зависание».
2. **Дублирование форматов между desktop и web.** Новые форматы (SVG) придётся
   реализовывать дважды; сначала делаем desktop+CLI, web — отдельным этапом.
3. **История.** Снимки `to_dict()` дешёвые; если добавлять состояния холста — только
   метаданные, не пиксели.
4. **Зависимости.** Сейчас numpy + Pillow + PySide6 (+ необязательный numba).
   Векторизация реализуется на numpy без scipy/OpenCV, чтобы не тянуть тяжёлые колёса.
