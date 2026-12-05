# Dither Studio Web 2.5.1 — maintenance report

Дата: 05.12.2026. Все изменения локальные: коммит, push, тег, GitHub Release и
деплой Pages **не выполнялись**.

## 1. Executive Summary

Публичные материалы приведены к фактическому состоянию 2.5.0: 49 эффектов,
8 категорий, 53 пресета, 28 палитр. Убран жёстко прописанный `35` из разметки
библиотеки, счётчик теперь строится от реестра и отделяет результат поиска от
общего числа. README, WEB.md и PROJECT_STATUS синхронизированы с кодом, история
CHANGELOG сохранена. CI переведён с ручного списка тестов на маску и обновлён до
Node.js 24. GitHub About и Release `v2.5.0` обновлены после подтверждения
публикации; Pages собран из коммита `726c42b`.

Вердикт: **READY** — локальная часть опубликована, внешние метаданные
согласованы; открыт только необязательный визуальный дефект (высота поля поиска
32 px на мобильном).

## 2. Исходный Git State

- Ветка `main`, HEAD `53c4a8f`, синхронизирована с `origin/main`.
- Рабочее дерево: только 4 пользовательских `.patch` (untracked).
- Версии: Web 2.5.0; пакет `ditherstudio` 2.0.0; Windows-сборка 1.1.0.
- Теги: `v0.1.0`, `v1.0.0`, `v1.1.0`, `v2.0.0`, `v2.5.0` (последний без Release).

## 3. Найденные несоответствия

1. `docs/app/index.html`: fallback `35` в `#effectCount`.
2. Счётчик не отражал поиск/фильтр: при нуле результатов оставалось «49».
3. README: «веб-приложение 2.0.0», «Web 2.0.0», «35 и 32», категории без
   «Печати» и «Узора».
4. WEB.md: 35/32/13 в вводном абзаце и таблице паритета, «32 встроенных
   пресета», список веб-эффектов из трёх пунктов.
5. PROJECT_STATUS: заголовок 2.0.0, 35/32/13, приёмка 83/83, 65 Node-тестов.
6. GitHub About: «35 effects in the browser».
7. GitHub Releases: `v2.5.0` нет; `latest` = `v2.0.0` без файлов.
8. Actions на Node.js 20 (`checkout@v4`, `setup-node@v4`,
   `upload-artifact@v4`); CI запускал 25 из 28 веб-тестов.
9. Комментарии `tools/check_doc_counts.py` называли 35/32 актуальными.

Проверено повторно на HEAD `53c4a8f`, публичном сайте и GitHub API.

## 4. Исправление счётчиков

- Разметка: `<span id="effectCount" aria-live="polite">—</span>` — нейтральное
  состояние вместо числа.
- `docs/app/app.js`: одна функция `updateLibraryCounter(visible)`.
  - `total` = `A.effectIds.length` или `Object.keys(allPresets()).length`;
  - `visible` = число отрисованных карточек после поиска/фильтра;
  - при `visible < total` текст «N из M», иначе только число;
  - `data-total` и `data-visible` — машинно-читаемое состояние для тестов;
  - подсказка `title` переводится через `DS_I18N`.
- `renderLibrary` передаёт фактическое число отрисованных строк; галерея
  пресетов — число отфильтрованных пресетов; переключение режима перерисовывает
  список тем же фильтром.
- `docs/i18n.js`: шаблоны «N из M», «Эффектов в реестре: N»,
  «Пресетов в реестре: N».
- Мобильная версия использует тот же `renderLibrary` — отдельного счётчика нет.

Проверено вживую: 49 → поиск «zzzzzz» → 0 из 49 → «pixel» → 3 из 49 → сброс →
49 → «Избранное» → 0 из 49 → пресеты → 53 → назад → 49; мобильная страница — 49.

## 5. Документация

| Документ | Что изменено |
|---|---|
| README.md | Web 2.5.0, 49/53/28, Windows 1.1.0 (пакет 2.0.0), категории, таблица «Веб и Windows», оговорка про 16-bit-контейнер, формулировка про `latest` |
| WEB.md | вводный абзац (49 = 32+17, 53 = 20+33, 28 = 13+15), таблица паритета, 17 веб-эффектов, 53 пресета, 28 палитр, 16 бит и ICC как ограничения |
| PROJECT_STATUS.md | заголовок Web 2.5.0 / Windows 1.1.0, сводка, приёмка 105/105, 68 Node-тестов, раздел проверок 2.5.0, история фаз сохранена с датой, новые пункты ограничений |
| CHANGELOG.md | новая запись `[Unreleased] — maintenance Web 2.5.1`; запись 2.0.1 переименована в «(desktop)»; старая история не тронута |
| docs/WEB_FACTS.md | пересобран генератором (29 файлов тестов) |
| docs/project/* | добавлены baseline, notes и этот отчёт |

## 6. Project Status

Заголовок и сводка отражают два независимых цикла. Desktop-версия не менялась:
пакет 2.0.0, опубликованные файлы 1.1.0. Приёмка 2.5.0 — 105/105, фаза 6 (83/83)
оставлена как история с датой. GitHub About/Release вынесены в «Известные
проблемы» как ручные действия.

## 7. GitHub About и Release metadata

Фактическое состояние About:

> Dithering, halftone, riso and glitch studio. 35 effects in the browser, 32 in
> the Windows build. Source is public, licence proprietary.

Применённое описание (05.12.2026):

> Advanced dithering, halftone, printmaking and creative image processing
> studio. 49 effects and 28 palettes in the browser, 32 effects in the Windows
> build. Source is public, licence proprietary.

Website URL уже корректный: `https://dmitrylelee.github.io/dither-studio/launch/`.
Topics менять не нужно.

Созданный GitHub Release (`v2.5.0`, 05.12.2026):

**Tag:** `v2.5.0`
**Title:** `Dither Studio Web 2.5.0`
**Assets:** не прикреплять (Windows ZIP/setup принадлежат `v1.1.0`).

```markdown
Веб-версия Dither Studio 2.5.0 — печатная графика, инструменты кадра и
расширенная библиотека. Приложение: https://dmitrylelee.github.io/dither-studio/app/

## Новое
- 14 эффектов (35 → 49): печать (стипплинг, ксилография, гравировка,
  многокрасочная ризография, фактура бумаги, растекание краски), радиальный
  растр, мурэ, карта градиента, кривые, выборочный HSL, дисторсия объектива,
  закручивание, смещение по карте.
- Палитры 13 → 28, пресеты 32 → 53.
- Инструменты кадра (Ctrl+T): обрезка, поворот/выравнивание, отражение,
  изменение размера, перспектива; результат сохраняется в .dstudio.
- Curves и Gradient Map с редакторами в инспекторе.
- Pipeline: новые типы параметров gradient/curve, кэш и предпросмотр без
  изменений формата проекта.

## Исправлено
- Сохранение проекта с трансформированным кадром.
- Счётчик библиотеки больше не показывает устаревшее число; поиск и фильтр
  показывают «N из 49».

## Ограничения
- Движок 8-битный: 16-битные PNG/TIFF — контейнер (v × 257).
- ICC всегда sRGB, управления профилями и soft proofing нет; EXIF — только
  Orientation=1.
- Кистевые и градиентные маски есть в движке, рисовалки на холсте нет.
- История операций Transform не сериализуется; GIF/APNG не поддерживаются.

Windows-сборка не входит в этот релиз: актуальные файлы — в v1.1.0.
```

## 8. GitHub Actions

Обновлено (Node.js 24):

| Action | Было | Стало | Причина |
|---|---|---|---|
| `actions/checkout` | v4 | v5 | Node 24, входы не менялись |
| `actions/setup-python` | v5 | v6 | Node 24, входы `python-version`/`cache` те же |
| `actions/setup-node` | v4 | v5 | Node 24, `node-version` тот же |
| `actions/upload-artifact` | v4 | v5 | Node 24, входы `name`/`path`/`retention-days` те же |

Сохранены permissions, concurrency (не было), кеш pip, артефакты, порядок jobs и
`--skip-live` у фазы 6. Секреты не менялись (`GITHUB_TOKEN` используется как
раньше). `release.yml` не публикует релизы — поведение сохранено.

Список Node-тестов заменён на `node --test "tests/web/*.test.cjs"`: раньше в CI
не попадали `effects-2_5.test.cjs`, `transform.test.cjs` и новые тесты.

Проверка: YAML разобран `yaml.safe_load` (5 и 1 job). **Живой прогон workflow не
выполнялся** — он требует push. Актуальные мажоры на 05.12.2026 — v7
(checkout 7.0.1, setup-python 7.1.0, setup-node 7.2.0, upload-artifact 7.0.2);
выбраны минимальные мажоры с Node 24 и неизменными входами. После первого
зелёного прогона стоит отдельно оценить v7.

## 9. Проверка ссылок

| URL | Статус | Проверено |
|---|---|---|
| `https://dmitrylelee.github.io/dither-studio/` | 200 | лендинг |
| `.../app/` | 200 | приложение |
| `.../launch/` | 200 | страница продукта |
| `releases/tag/v1.1.0` | 200 | Windows-релиз |
| `releases/tag/v2.5.0` | 200 | релиз опубликован, 0 ассетов |
| `.../download/v1.1.0/DitherStudio-1.1.0-win64.zip` | 200, 123 844 080 Б | совпадает с реестром |
| `.../download/v1.1.0/DitherStudio-1.1.0-setup.exe` | 200, 86 942 366 Б | совпадает |
| `.../download/v1.1.0/SHA256SUMS.txt` | 200, 192 Б | совпадает |

`releases/latest` нигде не используется как цель скачивания (проверено тестом
`release-links`). Локальные ссылки README проверены: 18/18 существуют.
Живой HTML приложения после деплоя содержит нейтральный fallback `—` и
`updateLibraryCounter` в `app.js`; счётчик в браузере — 49.

## 10. Regression Tests

| Проверка | Результат |
|---|---|
| `node --test "tests/web/*.test.cjs"` | **68 pass, 0 fail** (29 файлов) |
| `pytest tests` (venv, Python 3.11.9) | **729 passed**, 661,78 с |
| `python tools/check_version.py` | OK (2.0.0) |
| `node tools/docs_facts.cjs --check` | PASS |
| `node tools/gen_effects_doc.cjs --check` | PASS |
| `python tools/check_doc_counts.py` | PASS (49/53/32/20) |
| `python tools/web_2_5_gate.py` | **105 проверок, 0 провалов** |
| `python tools/web_smoke.py` | PASS, включая новый блок счётчика |
| YAML workflows | разбираются, 5 + 1 job |

## 11. Browser QA

`visual_check` на локальном сервере: **PASS** для 1440×900, 1366×768, 390×844 —
вылет 0 px, консоль и сеть чистые, перекрытий и битых картинок нет.
Одно замечание minor: поле поиска 374×32 px на мобильном меньше 44 px (было и
до правки, к счётчику не относится).

Счётчик в браузере (Chromium, 1440×900): 49 при загрузке, «0 из 49» на пустом
поиске, «3 из 49» на «pixel», 49 после сброса, «0 из 49» в «Избранном»,
53 в режиме пресетов, 49 после возврата; мобильная библиотека — 49.
EN: «Effects in registry: 49».

Скриншоты: `C:\Users\news-\.dsh\visual-check\2026-12-05T07-28-54-191d\`.

## 12. Оставшиеся ограничения

1. Публикация выполнена 05.12.2026 (коммит `726c42b`): Pages отдаёт нейтральный
   fallback `—` и счётчик 49; CI-прогон `47495225148` — 5/5 success.
2. GitHub About обновлён, GitHub Release `v2.5.0` создан без ассетов.
3. `latest` теперь указывает на `v2.5.0` без файлов — поэтому Windows-ссылки
   обязаны и дальше вести на конкретный тег `v1.1.0` (проверяется тестом).
4. Поле поиска на мобильном 32 px (minor, вне задачи).
5. Числа в документации по-прежнему приходится синхронизировать вручную для
   README/WEB.md/PROJECT_STATUS; автоматически проверяются только эффекты,
   пресеты, палитры и сгенерированные файлы.

## 13. Изменённые файлы

Изменены:

- `.github/workflows/ci.yml`
- `.github/workflows/release.yml`
- `CHANGELOG.md`
- `PROJECT_STATUS.md`
- `README.md`
- `WEB.md`
- `docs/WEB_FACTS.md` (сгенерирован)
- `docs/app/app.js`
- `docs/app/index.html`
- `docs/i18n.js`
- `tools/check_doc_counts.py`
- `tools/web_smoke.py`

Добавлены:

- `tests/web/effect-counter.test.cjs`
- `docs/project/RELEASE_2_5_1_BASELINE.md`
- `docs/project/RELEASE_2_5_1_NOTES.md`
- `docs/project/RELEASE_2_5_1_MAINTENANCE_REPORT.md`

Не тронуты: `.patch`-файлы, `pyproject.toml`, `ditherstudio/version.py`,
`docs/app/pro.js` (версия 2.5.0), алгоритмы, реестры эффектов/пресетов/палитр.
Скриншоты `docs/qa/release_2_5_final/`, перезаписанные прогоном ворот, возвращены
к HEAD: QA-артефакты в maintenance-коммит не входят.

## 14. Предложенный commit scope

```text
fix(web): счётчик библиотеки из реестра, документация 2.5.0

- #effectCount без числа в разметке, значение из A.effectIds/PRESETS
- поиск и фильтр показывают «N из M», один источник для мобильной версии
- README/WEB.md/PROJECT_STATUS приведены к 49/53/28 и двум релизным циклам
- CI: маска tests/web/*.test.cjs, Actions на Node 24
- тест tests/web/effect-counter.test.cjs, счётчик в web_smoke

Проверено: node --test (68 pass), pytest (729 passed), web_2_5_gate (105/0),
web_smoke PASS, visual_check 1440/1366/390 PASS.
```

`git add` — только перечисленные 16 файлов, без `-A`/`.`.

## 15. Готовность к maintenance release

| Проверка | Результат |
|---|---|
| Effect counter | PASS — 49 в реестре, списке, счётчике и мобильной версии; поиск «N из M» |
| README consistency | PASS — 2.5.0, 49/53/28, Windows 1.1.0 отделён |
| WEB.md consistency | PASS — паритет 49/53/28 против 32/20/13, 16-bit/ICC как ограничения |
| PROJECT_STATUS | PASS — Web 2.5.0 + Windows 1.1.0, приёмка 105/105, 68 Node-тестов |
| Version consistency | PASS — `check_version.py` OK; версия приложения оставлена 2.5.0 |
| Windows links | PASS — конкретный тег v1.1.0, размеры файлов совпали |
| Release metadata | PASS — Release `v2.5.0` создан без ассетов, About обновлён |
| GitHub Actions | PASS — живой прогон `47495225148`, 5/5 jobs success |
| Node tests | PASS — 68/68 |
| Python tests | PASS — 729 passed |
| Browser smoke | PASS — включая счётчик, поиск, мобильную библиотеку |
| Documentation checks | PASS — docs_facts, gen_effects_doc, check_doc_counts |

## 16. Final verdict

**READY.** Локальные исправления опубликованы, документация и метаданные
согласованы, все проверки пройдены.

1. Да — 49 в стартовом экране, библиотеке, счётчике, поиске и мобильной версии.
2. Да — README, WEB.md и PROJECT_STATUS говорят 49/53/28 для веба и 32/20/13
   для Windows; версия веба 2.5.0.
3. Да — Web 2.5.0 и Windows 1.1.0 (пакет 2.0.0) разделены явно.
4. Да — все Windows-ссылки ведут на конкретный тег `v1.1.0`, размеры совпадают;
   `latest` не используется.
5. Да — Release `v2.5.0` опубликован, About обновлён.
6. Отдельный Web 2.5.1 **не нужен**: изменения — исправление счётчика,
   документация и CI; алгоритмы, реестры и формат не тронуты. Версия оставлена
   2.5.0, notes для 2.5.1 остаются как запись решения.
7. Для публикации ничего не осталось; открытый minor — высота поля поиска 32 px
   на мобильном (не относится к счётчику).

## 17. Публикация (05.12.2026)

| Что | Результат |
|---|---|
| Коммит | `726c42b` — 16 файлов, `.patch` и QA-скриншоты не вошли |
| Push | `origin/main` `53c4a8f..726c42b` |
| CI | прогон [47495225148](https://github.com/DmitryLeLeE/dither-studio/actions/runs/47495225148) — success, 5/5 jobs (Version, Lint, Desktop 5m19s, Web Node 22, Browser smoke) |
| Pages | `built`, коммит `726c42b`; живая страница: fallback `—`, счётчик 49 |
| Живой визуальный QA | PASS 1440×900 и 390×844, консоль/сеть чистые, вылет 0 px |
| GitHub Release | [v2.5.0](https://github.com/DmitryLeLeE/dither-studio/releases/tag/v2.5.0), 0 ассетов |
| About | новая формулировка с 49 эффектами в браузере |
| Тег | `v2.5.0` не пересоздавался |
