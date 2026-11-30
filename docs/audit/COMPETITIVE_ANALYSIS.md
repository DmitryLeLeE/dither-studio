# COMPETITIVE ANALYSIS — Dither Studio vs Dither Boy

Источники — публичные описания продукта (не код конкурента, не его графика):
[studioaaa.com/product/dither-boy](https://studioaaa.com/product/dither-boy/),
[digitalproduction.com о Dither Boy 4.0](https://digitalproduction.com/2025/07/14/retro-dithering-goes-full%E2%80%91color-dither-boy-4-0-hits-all-52-effects/),
[80.lv](https://80.lv/articles/dither-boy-4-0-brings-full-color-dithering-to-over-50-effects),
[yelzkizi.org о 6.0](https://yelzkizi.org/dither-boy-6-0-animation-video-support-major-overhaul/),
[ezscape: DITHERON vs Dither Boy](https://ezscape.space/learn/ditheron-vs-dither-boy/).
Цифры конкурента — по этим публикациям на 30.11.2026 и могут отличаться от текущего релиза.

## 1. Сводка

Dither Boy — платный коммерческий инструмент (Win+Mac) с акцентом на кинематографичный
ретро-вид: 63 алгоритма, стаки эффектов, полный цвет, видео/анимация, **SVG-экспорт** и
готовые палитры по подписке. Dither Studio — открытая десктоп+веб пара: 31 эффект, стек
шагов, маски и маска холста, проекты `.dstudio` с встроенным исходником, 16-битный экспорт,
CLI и batch.

## 2. По критериям задания

| Критерий | Dither Boy | Dither Studio | Различие | Стоит ли делать | Как в нашей архитектуре |
|---|---|---|---|---|---|
| Dithering algorithms | 63 (15 error diffusion + bitmap, halftone, modulation, glitch) | 31 (5 дизеринг, 4 растр, 11 retro, 7 glitch, 1 искажение, 3 цвет) | У конкурента больше «битмап/модуляционных» и авторских алгоритмов | Да, частично: добавить pattern/bitmap-семейство и пару error diffusion (Sierra Lite, Stucki Lite уже есть? — проверить реестр) | `core/effects/dither.py`, `halftone.py`; реестр — кортеж `EFFECTS` в модуле |
| Error diffusion | 15 вариантов | 1 эффект, **9 ядер**: FS, Jarvis–Judice–Ninke, Stucki, Burkes, Sierra (3 строки), Sierra (2 строки), Sierra Lite, Atkinson, Riemersma (кривая Гильберта) | У конкурента больше ядер; у нас есть редкий Riemersma | Паритет достаточен | `core/effects/dither.py`, параметр `algorithm` |
| Ordered dithering | Да + кастомные карты | Bayer 2/4/8/16 + варианты, blue noise, random | Нет пользовательских матриц и поворота | Да (P1) | `core/effects/dither.py`: `ordered` + новый `custom_matrix` |
| Halftone | Включая CMYK Halftone (6.0), dot size/shape/angle | AM, CMYK, Riso, Stochastic | Формы точек ограничены, нет угла на канал в UI | Да (P0–P1) | `core/effects/halftone.py`: параметры `shape`, `angle` по каналам |
| CMYK processing | CMYK Halftone | `dither.cmyk`, `halftone.cmyk` | У нас нет ICC-CMYK, только имитация | Частично (P2) | Отдельный этап CM, без обещаний профилей |
| Glitch effects | Набор с анимацией | 7 статических (slice, block, channel, noise, sort, datamosh, jpeg) | У них анимируемые пресеты | Нет — видео вне объёма | — |
| Special effects | CRT/VHS и др. | 11 retro-эффектов | Сопоставимо | Нет срочности | — |
| Pattern generation | Bitmap/pattern-семейство | нет отдельного семейства (кроме ordered/blue noise) | Явный пробел | Да (P1) | Новый `core/effects/pattern.py` |
| Palette management | Готовые палитры по подписке, свои палитры | 13 встроенных, адаптивная, своя hex-строка | Нет импорта/экспорта (GPL/ASE/JSON), нет редактора | Да (P1) | `core/palettes.py` + диалог палитр |
| Effect presets | Встроенные пресеты | 20 встроенных + свои (полные шаги + маска холста) | У нас свои пресеты теперь полноценные; нет паков/категорий | Да (P1) | `core/presets.py` + экспорт/импорт JSON-пака |
| Pipeline | Стак эффектов | Стек шагов, blend/opacity, маски, маска холста | У них больше эффектов, у нас лучше контроль слоя | — | уже есть |
| Masking | Не заявлено подробно | Маски шага + общая маска холста, полигоны | У нас сильнее | — | — |
| Blend modes | Не заявлено | 6 режимов | У нас есть | — | — |
| Batch | Не заявлено | CLI + GUI batch, CSV-отчёт, dry-run | У нас есть | — | — |
| **Vector export** | **SVG (halftone/line), печать, лазер, вышивка** | **нет** | Ключевой разрыв | **Да, P0** | `core/vector.py` + `export_svg` (этот этап) |
| Image export | PNG/JPG (+SVG) | PNG8/16, TIFF8/16, JPEG, WebP, BMP, ICC sRGB, DPI, EXIF | У нас сильнее по растр-контейнерам | — | — |
| Image comparison | Before/after | Разделитель «Сравнить», web compare | Нет side-by-side/blink/difference | Да (P1) | `gui/preview.py` режимы |
| UX | Плотный «студийный» интерфейс, видео-таймлайн | Рельс + инспектор + холст, web-версия с маской и поиском | У них больше «витринности» (галереи, превью) | Да (P0–P1) | Effect Explorer (STAGE 3) |
| Платформы | Win + Mac | Win (desktop) + любой браузер (web) | У нас нет macOS-сборки | Нет в этом объёме | — |
| Цена/распространение | Платная лицензия, подписка на палитры | Открытый репозиторий, локальная работа | Разные модели | — | не меняем |

## 3. Где Dither Studio уже сильнее

1. **Проекты `.dstudio`** со встроенным исходником, автосейв и восстановление — у конкурента
   публично не заявлено.
2. **16-битные PNG/TIFF**, DPI/EXIF/ICC-sRGB, атомарная запись.
3. **Маски шага и общая маска холста** с полигонами и мягким краем.
4. **CLI и batch** с CSV-отчётом и `--dry-run`.
5. **Web-версия с полным паритетом эффектов** и работой без установки.

## 4. Что берём из UX конкурента (без копирования)

1. Витрина эффектов с одинаковым тестовым изображением — сравнение «яблок с яблоками».
2. SVG-экспорт как первоклассный сценарий (для печати/трафарета), а не «ещё один формат».
3. Наличие готовых «наборов» (у нас — паки пресетов и палитр, локальные файлы, без подписки).

## 5. Что осознанно не делаем

- Видео, таймлайн, анимацию (прямо исключено заданием).
- Клонирование конкретных авторских алгоритмов и визуальных материалов конкурента.
- Обязательную облачную инфраструктуру и подписочные палитры.
