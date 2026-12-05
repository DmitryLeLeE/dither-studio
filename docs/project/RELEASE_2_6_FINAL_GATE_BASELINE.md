# Dither Studio Web 2.6.0 — baseline финальной приёмки

Дата: 05.12.2026. Независимая приёмка релиз-кандидата 2.6.0. Файлы приложения до
завершения этой проверки не менялись.

## Git

| Что | Значение |
|---|---|
| Ветка | `main` |
| HEAD | `575b7ae` — `docs(project): публикация 2.5.0 — Release, About и прогон CI` |
| Последние коммиты | `575b7ae`, `726c42b`, `53c4a8f`, `7d504e7`, `da2b8ce` |
| Рабочее дерево | 38 изменённых и новых файлов 2.6 (список ниже), никаких коммитов 2.6 нет |
| Пользовательские `.patch` | 4 файла untracked: `dither-studio-cleanup.patch`, `dither-studio-cleanup-part2.patch`, `dither-studio-ui-part3.patch`, `web-csp-optional.patch` — не читались, не менялись, в коммиты не попадут |
| Теги | 2.6.0 не тегирован; публикация не выполнялась |

## Версии

| Продукт | Версия | Источник |
|---|---|---|
| Web (RC) | **2.6.0** | `docs/app/pro.js` (`const VERSION`) |
| Desktop | 2.0.0 | `ditherstudio/version.py`, `pyproject.toml` |
| Windows-сборка | 1.1.0 | release `v1.1.0` (ассеты не тронуты) |
| Лендинг | «Веб-версия 2.6.0» | `docs/index.html`, JSON-LD `softwareVersion: 2.6.0` |

## Состав изменений 2.6.0 (до приёмки)

Новые файлы приложения:

| Файл | Байт | SHA256 (12) |
|---|---:|---|
| `docs/app/studio26.js` | 16040 | 26127AFB91FF |
| `docs/app/studio26.css` | 10867 | 51CA73F3032F |
| `docs/app/look-lab.js` | 54911 | 5F369CEBBF4A |
| `docs/app/palette-lab.js` | 102493 | 549E6CB6E698 |
| `docs/app/mask-brush.js` | 38997 | 2FBD294ED38B |
| `docs/app/cmd-palette.js` | 39354 | AAA20F7E5ABC |
| `docs/app/start-screen.js` | 77518 | 83A0734D302A |
| `docs/app/snapshots.js` | 41138 | C7AADF42A3B9 |
| `docs/app/showcase.js` | 57136 | 3825F17E40BC |
| `docs/app/i18n-studio26.js` | 822 | 493B8399627B |

`i18n-studio26.js` — пустой словарь, подключён в `index.html` перед началом
приёмки как точка для локализации (этап I). Никакой логики в нём нет.

Изменённые файлы приложения:

| Файл | Байт | Что изменено |
|---|---:|---|
| `docs/app/algorithms.js` | 213184 | `opacity`/`flow` штриха кистевой маски (по умолчанию 1) |
| `docs/app/index.html` | 75433 | теги девяти модулей 2.6, CSS-слой, meta 2.6.0 |
| `docs/app/pro.js` | 191712 | `VERSION = '2.6.0'` |

Новые тесты: `tests/web/{look-lab,mask-brush,palette-lab,cmd-palette,start-screen,snapshots,showcase}.test.cjs`
(127 проверок). Новый гейт: `tools/web_2_6_gate.py`.

Документация: `README.md`, `WEB.md`, `CHANGELOG.md`, `PROJECT_STATUS.md`,
`USER_GUIDE.md`, `docs/index.html`, `docs/landing-i18n.js`, `docs/WEB_FACTS.md`,
`docs/project/RELEASE_2_6_{BASELINE,WORKLOG,0_NOTES,FINAL_REPORT}.md`.

Инструменты: `tools/release_links.cjs` (WEB.version → 2.6.0),
`tests/web/release-links.test.cjs` (три ассерта версии),
`tools/web_2_5_gate.py` и `tools/web_smoke.py` (закрытие стартового экрана 2.6).

## Проверки на момент baseline

| Проверка | Результат |
|---|---|
| `node --test tests/web/*.cjs` | 75 файлов, 0 fail |
| `pytest tests` | 729 passed |
| `tools/web_2_6_gate.py` | 51 PASS, 0 FAIL |
| `tools/web_smoke.py` | PASS |
| `check_version.py` | OK (2.0.0 desktop, 2.6.0 web) |
| `docs_facts.cjs --check` | в порядке |
| Visual QA | 12 скриншотов в `docs/qa/release_2_6/`, просмотрены |

Это результаты разработки. Независимая приёмка ниже проверяет их заново, а не
принимает на веру.

## Известные ограничения на входе (перепроверяются)

1. Look Lab без Worker, порциями; 86–207 мс на вариант на демо-кадре.
2. Нет групп Pipeline.
3. Нет Canvas Toolkit (пипетка, линейки, направляющие).
4. Нет пресетов расположения панелей.
5. Нет Compact/List и сравнения двух пресетов в галерее.
6. Нет luminance/color-range selection масок.
7. Тексты новых модулей преимущественно русские (этап I — исправить).
8. GIF/APNG отсутствуют.
9. ICC-управление отсутствует.
10. Полный 16-bit pipeline не реализован.

## Статическая проверка приватности (Phase M, до браузерных сценариев)

Поиск по новым модулям (`fetch(`, `XMLHttpRequest`, `WebSocket`,
`navigator.sendBeacon`, `eval(`, `new Function`, внешние `http(s)://`): найдено
только `http://www.w3.org/2000/svg` — namespace для `createElementNS`, сетевого
запроса не создаёт. Остальное — чисто.

## Порядок приёмки

Этапы A–Q из брифа: baseline (этот файл) → независимые сценарии по модулям и
браузеру → исправления с регрессионными тестами → локализация RU/EN →
нагрузка и память → совместимость формата → полный регрессионный прогон →
скриншоты `docs/qa/release_2_6_final/` → отчёт
`docs/project/RELEASE_2_6_FINAL_GATE_REPORT.md`.
