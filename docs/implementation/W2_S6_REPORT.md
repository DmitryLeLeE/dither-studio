# W2 · Этап S6 — Timeline Dock (отчёт)

Дата: 2026-12-09. Этап по плану [W2_UX_UI_ARCHITECTURE.md](W2_UX_UI_ARCHITECTURE.md) §6: «S6. Timeline-док» — перенос Timeline из модального `<dialog>` в постоянно интегрируемую нижнюю панель рабочего пространства. S7–S8 не начинались.

---

## 1. Новая архитектура Timeline Dock

- Внутри `.stage` сразу под `#canvasShell` добавлен контейнер `#timelineDockHost` (`index.html`).
- В `timeline.js` (`ensureDialog()`) вместо модального `<dialog>` создаётся `<section id="timelineDialog" class="tl-dock tl-dialog">` с совместимыми свойствами `.open`, `.showModal()` и `.close()`.
- На Desktop (`>= 901 px`) док встраивается в flex-колонку `.stage`: Canvas, Inspector, левая панель и Timeline сосуществуют в одном рабочем пространстве без перекрытия Header, Rail и боковых панелей.
- Повторный вызов `open()` при уже инициализированном доке (`dlg.dataset.wired === '1'`) не перевешивает обработчики и не создаёт повторных `AudioContext`.

---

## 2. Три состояния и сохранение настроек

1. **`collapsed` (`36 px` на Desktop, `44 px` на Mobile)**: компактная полоса с заголовком «Timeline», статусом воспроизведения (`#tlDockPlayState`: «Пауза» / «Играет»), счётчиком кадров/таймкодом (`#tlDockCounter`), быстрой кнопкой Play/Stop (`#tlDockPlayBtn`), кнопкой «Развернуть» и кнопкой закрытия `✕`. При сворачивании состояние дорожек, кадров и аудио не сбрасывается.
2. **`compact` (`210 px` по умолчанию на Desktop, или сохранённая высота в `[140, 0.62*innerHeight]`)**: рабочее состояние со шкалой времени, транспортом, дорожками и ключевыми кадрами.
3. **`expanded` (до `~48–62%` высоты окна на Desktop, `calc(100dvh - tabbar - 52px)` на Mobile)**: расширенный режим для работы с превью, слоями Motion, Audio и экспортом.

Состояние (`ds.tlState`) и пользовательская высота (`ds.tlHeight`) сохраняются в `localStorage` с зажимом к текущему размеру viewport.

---

## 3. Механика изменения высоты и поведение Canvas

- **Верхняя граница (`#tlResizer`)**: `role="separator"`, `aria-orientation="horizontal"`, `tabindex="0"`.
- **Pointer**: `setPointerCapture` + `pointermove` + завершение по `pointerup` / `pointercancel` / `lostpointercapture`, без конфликтов с Canvas.
- **Клавиатура**: `ArrowUp` / `ArrowDown` (±16 px, ±40 с `Shift`), `Home` (140 px), `End` (максимальная высота `0.62 * innerHeight`).
- **Canvas**: при изменении высоты дока сохраняются текущий zoom (`#zoomStatus`) и положение прокрутки (`scrollLeft` / `scrollTop` у `#canvasScroll`).

---

## 4. Мобильное поведение (`768×1024`, `390×844`)

- На `<= 900 px` `.tl-dock` работает как нижняя выдвижная панель (bottom sheet) над `#tabbar` (`z-index: calc(var(--ds-z-overlay) + 1)`).
- Поддерживаются все три состояния (`44 px` collapsed, `min(56dvh, 460px)` compact, `calc(100dvh - tabbar - 52px)` expanded) через кнопки «Свернуть / Развернуть» и «Полный / Компактно».
- В мобильной шапке дока `.tl-dock-counter` скрыт во избежание наложений на `390 px` (таймкод остаётся видимым в транспорте).

---

## 5. Сохранённая функциональность

Сохранены без изменений движков и форматов `.dstudio`:
- загрузка видео и сборка кадров из текущего изображения (`#tlFromCurrent`);
- playback, playhead, scrub, loop;
- дорожки, добавление/удаление/дублирование ключевых кадров и кривые интерполяции (Linear / Ease / Bezier / Spring);
- процедурные Motion-слои, огибающие и BPM-сетка;
- Audio-дорожка, waveform, mute/volume/offset/trim/fade;
- параметры экспорта видео и WebM-экспорт.

---

## 6. Изменённые файлы

- [docs/app/index.html](../../docs/app/index.html) — добавлен `#timelineDockHost` в `.stage`.
- [docs/app/modules.css](../../docs/app/modules.css) — стили `.tl-dock-host`, `.tl-dock`, `.tl-resizer`, `.tl-dock-head`, 3 состояний и мобильного bottom sheet.
- [docs/app/timeline.js](../../docs/app/timeline.js) — dock-оболочка, `applyDockState`, `#tlResizer` (pointer + keyboard), защита от повторной привязки, сохранение zoom/pan Canvas, `localStorage`.
- [tools/w2_ux_audit.py](../../tools/archive/w2_ux_audit.py) — проверка 3 состояний дока, добавления keyframe, Motion/Audio и сохранения zoom Canvas.
- [docs/implementation/W2_UX_UI_ARCHITECTURE.md](W2_UX_UI_ARCHITECTURE.md) — обновлён статус этапов.
- [docs/implementation/W2_S6_REPORT.md](W2_S6_REPORT.md) — данный отчёт.

---

## 7. Скриншоты и метрики (8 разрешений)

Папки: [w2-s6/](w2-s6/) (все 8 размеров) и [w2-s6-mobile/](w2-s6-mobile/) (повторная проверка мобильной шапки `390×844`, `768×1024`).

| Размер | `dock?` | `compact h` | `collapsed h` | `expanded h` | `kf_added` | `Motion + Audio` | `zoom_ok` | `ovX` | Ошибки |
|---|---|---|---|---|---|---|---|---|---|
| 1920×1080 | `True` | 210 | 36 | 518 | `True` | `True` | `True` | 0 | 0 |
| 1600×900 | `True` | 210 | 36 | 432 | `True` | `True` | `True` | 0 | 0 |
| 1440×900 | `True` | 210 | 36 | 432 | `True` | `True` | `True` | 0 | 0 |
| 1366×768 | `True` | 210 | 36 | 369 | `True` | `True` | `True` | 0 | 0 |
| 1280×800 | `True` | 210 | 36 | 384 | `True` | `True` | `True` | 0 | 0 |
| 1024×768 | `True` | 210 | 36 | 369 | `True` | `True` | `True` | 0 | 0 |
| 768×1024 | `True` | 460 | 44 | 914 | `True` | `True` | `True` | 0 | 0 |
| 390×844 | `True` | 460 | 44 | 734 | `True` | `True` | `True` | 0 | 0 |

Ключевые кадры: [1920_4timeline](w2-s6/1920_4timeline.png), [1920_4timeline_expanded](w2-s6/1920_4timeline_expanded.png), [390_4timeline](w2-s6-mobile/390_4timeline.png), [390_4timeline_expanded](w2-s6-mobile/390_4timeline_expanded.png).

---

## 8. Результаты тестирования

| Проверка | Результат | Статус |
|---|---|---|
| `npm run test:unit` (с `DITHER_STUDIO_PYTHON=D:\Python311\python.exe`) | 118/118 пройдено (в т.ч. `timeline.test.cjs`, `motion.test.cjs`, `c6-audio.test.cjs`); `WEB_FACTS.md`, `EFFECTS.md`, release links OK | VERIFIED |
| `npm run test:browser:smoke` | OK | VERIFIED |
| `tools/w2_ux_audit.py` (8 размеров + `w2-s6-mobile`) | Все 3 состояния, keyframe, Motion/Audio и сохранение zoom Canvas пройдены; `ovX = 0`, `errors = []` | VERIFIED |
| WebM export с реальным видеопотоком | Движок WebM muxer не менялся (`timeline.test.cjs` / `webm-muxer` логика не затронуты); интерактивный экспорт длинного видео в браузере не запускался | NOT VERIFIED |

---

## 9. Известные ограничения

- Внешний тест `tools/web_2_5_gate.py` проверяет `.tl-dialog.open` — геттер `.open` сохранён для обратной совместимости.
- Следующий этап по плану — **S7 (оптимизация мобильного режима)**.
