# Dither Studio — baseline перед maintenance-выпуском 2.5.1

Дата аудита: 05.12.2026. Проверки выполнены на локальном клоне и на публичных
страницах GitHub. Файлы до конца аудита не менялись.

## Git

| Что | Значение |
|---|---|
| Ветка | `main`, синхронизирована с `origin/main` |
| HEAD | `53c4a8f` — `docs(project): точная причина G13, A/B-проверка и итог публикации` |
| Рабочее дерево | чисто, кроме четырёх пользовательских `.patch` (untracked) |
| Теги локально и на `origin` | `v0.1.0`, `v1.0.0`, `v1.1.0`, `v2.0.0`, `v2.5.0` |
| Пользовательские `.patch` | `dither-studio-cleanup.patch`, `dither-studio-cleanup-part2.patch`, `dither-studio-ui-part3.patch`, `web-csp-optional.patch` — не трогать и не коммитить |

## Версии

| Продукт | Версия | Источник |
|---|---|---|
| Web | **2.5.0** | `docs/app/pro.js` (`const VERSION`), `docs/app/index.html` (JSON-LD, meta) |
| Пакет `ditherstudio` (desktop-цикл) | **2.0.0** | `pyproject.toml`, `ditherstudio/version.py`, `CHANGELOG.md` |
| Опубликованная Windows-сборка | **1.1.0** | release `v1.1.0` с ZIP, setup.exe и SHA256SUMS |

Версии независимы: веб-релиз 2.5.0 не означает Windows 2.5.0.

## Фактические счётчики (из реестров кода)

| Показатель | Web | Источник | Desktop | Источник |
|---|---:|---|---:|---|
| Эффекты | **49** | `docs/app/algorithms.js` (`DSA.effectIds`) | 32 | `ditherstudio/core/effects.py` |
| Категории | **8** | `DSA.categories` | — | — |
| Пресеты | **53** | `docs/app/app.js` (`PRESETS`) | 20 | `ditherstudio/core/presets.py` |
| Палитры | **28** | `docs/app/algorithms.js` (`palettes`) | 13 | `ditherstudio/core/palettes.py` (`PALETTES`) |
| Только в вебе | 17 эффектов, 33 пресета | `webOnly`, `tests/web/web-only-presets.json` | — | — |

Категории: Дизеринг (5), Растр (6), Печать (6), Узор (3), Retro (11),
Glitch (7), Цвет (7), Distort (4).

## Проверки на момент аудита

| Проверка | Результат |
|---|---|
| `node --test "tests/web/*.test.cjs"` | 67 pass, 0 fail |
| `python tools/check_version.py` | OK, 2.0.0 везде |
| `node tools/docs_facts.cjs --check` | в порядке |
| `node tools/gen_effects_doc.cjs --check` | в порядке |
| `python tools/check_doc_counts.py` | расхождений нет (49/53/32/20) |
| `pytest tests` | см. отчёт о прогоне в `RELEASE_2_5_1_MAINTENANCE_REPORT.md` |

## Публичное состояние

| Что | Состояние |
|---|---|
| GitHub Pages | приложение и лендинг отдаются (HTTP 200), деплой от 2.5.0; HTML библиотеки содержит устаревший fallback `35` |
| GitHub Releases | последний релиз — `v2.0.0` **без прикреплённых файлов**; Windows-файлы — только в `v1.1.0`; релиза `v2.5.0` нет, хотя тег есть |
| GitHub About | `Dithering, halftone, riso and glitch studio. 35 effects in the browser, 32 in the Windows build...` — устарело (35) |
| Website URL в About | `https://dmitrylelee.github.io/dither-studio/launch/` — корректный лендинг |
| Topics | 20 тем, устаревших чисел нет |

## Найденные несоответствия

1. **Счётчик эффектов.** `docs/app/index.html` содержит жёстко прописанный
   fallback `35`; до инициализации библиотеки (и при любой ошибке JS до
   `renderLibrary`) пользователь видит 35 вместо 49. Плюс счётчик не отражает
   результат поиска/фильтра: при запросе без совпадений остаётся «49».
2. **README.md** называет веб-версию 2.0.0 (строки 6–8, 26), таблица «Веб и
   Windows» — «35 и 32» эффектов и пресетов, при этом соседние строки уже
   говорят 49/53/28. Категории перечислены без «Печати» и «Узора».
3. **WEB.md**: вводный абзац и таблица паритета — 35 эффектов, 32 пресета,
   13 палитр; текст «Что работает» перечисляет только три веб-эффекта вместо 17;
   «32 встроенных пресета» в разделе пресетов. Раздел «Что нового в 2.5.0» и
   ограничения уже корректны.
4. **PROJECT_STATUS.md**: заголовок «Dither Studio 2.0.0», в сводке 35 эффектов,
   32 пресета, 13 палитр, приёмка 83/83 (фаза 6), 65 Node-тестов — всё это
   состояние до 2.5.0.
5. **GitHub About** — 35 эффектов в браузере.
6. **GitHub Releases** — нет релиза `v2.5.0`; `latest` = `v2.0.0` без файлов.
7. **16-bit/ICC/EXIF/маски/Transform/GIF-APNG** описаны в `WEB.md` и README
   ограничениями корректно, но в README строка экспорта «PNG 8/16» читается как
   полноценные 16 бит; в WEB.md «ICC sRGB» местами звучит как управление
   профилями.
8. **GitHub Actions**: `actions/checkout@v4`, `actions/setup-node@v4`,
   `actions/upload-artifact@v4` работают на Node.js 20 и дают предупреждение о
   принудительном переходе на Node.js 24; `actions/setup-python@v5` уже на 24.
   Список Node-тестов в CI перечислен вручную (25 файлов из 28):
   `effects-2_5.test.cjs`, `transform.test.cjs` и будущие тесты в CI не попадают.
9. **`tools/check_doc_counts.py`**: докстринг и комментарии всё ещё называют
   «35 web / 32 presets» как актуальные — вводит в заблуждение при правках.
