# REGRESSION REPORT

Дата: 30.11.2026. Проверка после STAGE 1 (векторный экспорт).

## Что запускалось

```powershell
.\.venv\Scripts\python.exe -m pytest -q          # 687 passed, 380,9 с
node --test tests/web/*.cjs                      # 6 наборов, все pass
.\.venv\Scripts\python.exe tools\web_smoke.py    # browser smoke: OK
.\.venv\Scripts\python.exe tools\web_mask_check.py
.\.venv\Scripts\python.exe tools\svg_visual_check.py --method region --simplify 0
```

## Результат

| Набор | До этапа | После | Изменение |
|---|---|---|---|
| pytest | 661 passed | **687 passed** | +26 (новый `test_svg_export.py`) |
| Node | 6 наборов pass | 6 наборов pass | без изменений |
| Chromium smoke | OK | OK | без изменений |
| Canvas-mask check | PASS | PASS | без изменений |
| SVG visual check | — | OK (0,00 % отличий) | новый |

Падений и ошибок нет. Время полного прогона выросло с 371 до 381 с (+2,7 %) — это
новые тесты, а не деградация существующих.

## Изменение поведения, которое стоит знать

1. **`ParamsPanel` больше не владеет виджетами маски** — они в `gui/mask_editor.py`.
   Два теста (`tests/test_wave_mask.py`) обращались к приватным полям и переведены
   на `panel._mask_editor`; проверяемое поведение то же (эмиссия масок, «Половина»,
   «Край», переключение на произвольную форму).
2. **Выбор «Произвольная форма» теперь сразу включает обводку** (как в web) —
   тест дополнен проверкой запроса рисования.
3. **`shape-rendering`** в SVG: `crispEdges` для `pixel` и несглаженного `region`,
   `geometricPrecision` при сглаживании. Без этого браузер размывал края
   пиксельных фигур (13,7 % отличий вместо 0,99 %).
4. **CLI**: добавлена команда `svg`; существующие команды не менялись.
   Неизвестный пресет по-прежнему возвращает код 2.

## Существующая функциональность: выборочная проверка

| Область | Чем подтверждено |
|---|---|
| 31 эффект | `tests/test_effects.py` (43), `tests/test_regression.py` (golden) |
| Pipeline, слои, маски | `tests/test_pipeline.py`, `tests/test_layers.py`, `tests/test_wave_mask.py` |
| Маска холста | `tests/test_canvas_mask.py` (9), `tests/test_gui.py` |
| Проекты `.dstudio` | `tests/test_project.py` (10), `tests/test_autosave.py` |
| Экспорт PNG/TIFF/JPEG/WebP/BMP | `tests/test_export.py`, `tests/test_image_io.py` |
| CLI render/batch | `tests/test_cli.py`, `tests/test_batch.py` |
| GUI | `tests/test_gui.py` (23) |
| Web-версия | 6 наборов Node + браузерные проверки |
