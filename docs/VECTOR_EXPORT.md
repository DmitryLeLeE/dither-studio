# Векторный экспорт (SVG)

Dither Studio выводит результат не только в растр, но и в настоящий векторный
документ: SVG состоит из `rect`, `path` и `circle`, без вложенных PNG и без
`<image>`. Реализация — `ditherstudio/core/vector.py`, точка входа —
`renderer.export_svg` (десктоп/CLI) и команда `svg` в CLI.

## Быстрый старт

```powershell
# Пресет + контуры, фон белый
.\.venv\Scripts\python.exe -m ditherstudio svg -i photo.jpg -o photo.svg --preset newsprint

# Точная пиксельная копия (пиксель-арт, дизеринг 1 бит)
.\.venv\Scripts\python.exe -m ditherstudio svg -i photo.jpg -o photo.svg --method pixel

# Растр с точками: каждая точка — <circle>
.\.venv\Scripts\python.exe -m ditherstudio svg -i photo.jpg -o poster.svg --method shape

# Прозрачный фон, физический размер 300 dpi, отчёт
.\.venv\Scripts\python.exe -m ditherstudio svg -i photo.jpg -o print.svg --transparent --dpi 300 --report print.json
```

Из кода:

```python
from ditherstudio.core.image import load_image
from ditherstudio.core.pipeline import Pipeline
from ditherstudio.core.renderer import export_svg
from ditherstudio.core.vector import VectorOptions

image = load_image("photo.jpg")
pipeline = Pipeline([...])           # или get_preset("newsprint").pipeline()
export_svg(image, pipeline, "photo.svg",
           options=VectorOptions(mode="region", background="#FFFFFF", simplify=0.6))
```

В графическом интерфейсе: **«Экспорт» → формат «SVG»**. Появляется секция
«Вектор»: метод, упрощение, минимальная область и предел числа цветов;
рабочий размер и профиль для вектора не нужны и скрываются, а «Сохранить
прозрачность» убирает подложку. Экспорт считается в фоновом потоке
(`SvgManager`), ход виден в окне прогресса, экспорт можно отменить.

![Диалог экспорта в режиме SVG](screenshots/export-dialog-svg.png)

## Методы векторизации

| Метод | Что делает | Когда выбирать | Размер/точность |
|---|---|---|---|
| `region` (по умолчанию) | Контуры по границам областей одинакового цвета → `<path fill-rule="evenodd">`. Коллинеарные точки схлопываются, контур упрощается (Дуглас–Пекер) и при желании сглаживается (Chaikin). | Градиенты, полутона, логотипы, любые «плакатные» области | С `simplify 0` — **попиксельно точно** (проверено в браузере, отличие 0,00 %) |
| `pixel` | Горизонтальные серии пикселей одного цвета объединяются в вертикальные полосы → `<rect>` | Пиксель-арт, 1-битный дизеринг, когда нужна абсолютная точность и маленький файл | Точно, 1 элемент на серию |
| `shape` | Компактные контуры превращаются в `<circle>`/`<ellipse>`, остальное остаётся путём | Halftone, растровые точки, трафарет, лазер | Приближение: точка растра описывается окружностью равной площади |

Дыры и вложенность корректны: каждый контур — отдельный подпуть одного `<path>`
с `fill-rule="evenodd"`, поэтому кольца и «бублики» не заливаются.

## Параметры (`VectorOptions` / флаги CLI)

| Параметр | CLI | По умолчанию | Смысл |
|---|---|---|---|
| `mode` | `--method` | `region` | Метод векторизации |
| `tolerance` | `--tolerance` | 1 | Равномерное квантование цвета; 1 — без потерь, 8–16 — «плакат» |
| `max_colors` | `--max-colors` | 24 | Предел числа цветов; если больше — шаг квантования автоматически удваивается |
| `min_region` | `--min-region` | 4 | Минимальная площадь области в пикселях; меньше — выбрасывается вместе с дырами |
| `simplify` | `--simplify` | 0.6 | Допуск упрощения контура, px; 0 — контур остаётся по пиксельной сетке |
| `smooth` | `--smooth` | 0 | Проходы Chaikin (0–3) для мягких кривых |
| `scale` | `--scale` | 1.0 | Масштаб координат (viewBox = размер × scale) |
| `precision` | `--precision` | 2 | Знаков после запятой |
| `background` | `--background` / `--transparent` | `#FFFFFF` | Фон; `--transparent` убирает подложку |
| `alpha_floor` | — | 128 | Пиксели с альфой ниже считаются прозрачными |
| `dpi` | `--dpi` | 96 | Из него считается физический размер в `mm` в заголовке SVG |

## Что именно получается

```svg
<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="82.021mm" height="82.021mm"
     viewBox="0 0 320 320" shape-rendering="crispEdges">
<title>Dither Studio — region</title>
<rect x="0" y="0" width="320" height="320" fill="#ffffff"/>
<path fill="#111111" fill-rule="evenodd" d="M0 0L40 0L40 40L0 40Z…"/>
</svg>
```

- `width/height` в миллиметрах (по `dpi`) — документ сразу пригоден для печати;
  `viewBox` — в пикселях источника.
- `shape-rendering="crispEdges"` для `pixel` и несглаженного `region`, чтобы
  пиксельные края не размывались антиалиасингом; при `--smooth` используется
  `geometricPrecision`.
- Никаких `<image>`, `data:` и `base64` — это гарантирует тест
  `test_no_raster_payload_is_embedded`.

## Ограничения и лимиты

| Лимит | Значение | Поведение |
|---|---|---|
| Пикселей в источнике | 60 Мп | `VectorError` |
| Границ на цвет | 3 000 000 | `VectorError` с советом сменить метод |
| Контуров на цвет | 60 000 | `VectorError`: «слишком мелкая детализация, используйте pixel» |
| Элементов в документе | 400 000 | `VectorError` для `pixel`-режима |

Замеры на 768×576 (halftone, 129 000 элементов): `pixel` — 1,2 с, `region` — 11,5 с,
файл 4,4–7,2 МБ. Это экстремальный случай (растр с ячейкой 6 px); для печати
обычно достаточно ячейки 8–12 и `min_region 4`.

## Проверки

```powershell
.\.venv\Scripts\python.exe -m pytest -q tests\test_svg_export.py   # 26 тестов
.\.venv\Scripts\python.exe tools\svg_visual_check.py --method region --simplify 0
.\.venv\Scripts\python.exe tools\svg_visual_check.py --method pixel
```

`tools/svg_visual_check.py` открывает результат в Chromium и сравнивает с
растровым рендером: `region --simplify 0` и `pixel` дают **0,00 %** отличий,
`region` с упрощением 0,6 — около 1 % (края), `shape` — стилистическое
приближение точек.

## Пока не сделано (честно)

- PDF и цветоделение по формам — STAGE 8.
- SVG в веб-версии — STAGE 8 (нужен отдельный JS-векторизатор).
- Оценка числа путей и размера файла до экспорта: диалог показывает настройки,
  но не прогнозирует размер документа (нужен «сухой» прогон на превью).
