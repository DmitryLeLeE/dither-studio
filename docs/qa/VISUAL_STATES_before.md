# Визуальный прогон веб-версии (итерация 2.3)

Дата: 2026-11-30 20:58 · сервер: http://127.0.0.1:8132/app/?lang=ru · Chromium

Скрипт: `tools/web_visual_states.py`. Состояния проходятся в живом
браузере на реальных изображениях, скриншоты лежат в `docs/qa/screenshots/`.

## desktop — 1440×900

| Состояние | Скриншот | Вылет, px | Блоки за краем | Таргеты < 44 px |
|---|---|---|---|---|
| Стартовый экран с примером | `before-desktop-01-start.png` | 0 | 0 | 0 |
| Импорт фотографии | `before-desktop-02-import.png` | 0 | 0 | 0 |
| Один эффект в pipeline | `before-desktop-03-one-effect.png` | 0 | 0 | 0 |
| Pipeline из трёх шагов | `before-desktop-04-pipeline.png` | 0 | 0 | 0 |
| Библиотека эффектов | `before-desktop-05-library.png` | 0 | 0 | 0 |
| Поиск по библиотеке | `before-desktop-06-library-search.png` | 0 | 0 | 0 |
| Сравнение до и после | `before-desktop-09-compare.png` | 0 | 0 | 0 |
| Окно экспорта | `before-desktop-11-export.png` | 0 | 0 | 0 |

## Замечания

Горизонтальных вылетов, перекрытий и ошибок консоли не найдено.
