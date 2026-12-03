# Раскадровка: dither-studio-demo-9x16.mp4

Файл: `video/dither-studio-demo-9x16.mp4` · 1080×1920 · 30 fps · 36.4 с · H.264 + AAC 48 кГц.
Короткая версия: `video/dither-studio-demo-15s.mp4` (15.0 с).

Каждый кадр — либо настоящий рендер веб-сборки Dither Studio, либо скриншот её же интерфейса,
либо запись живого взаимодействия (`screen.webm`, снята Playwright). Нарисованных «примеров»
в ролике нет.

| # | Время | Сцена | Что в кадре | Титры | Источник |
|---|---|---|---|---|---|
| 1 | 0.0–3.4 | Hook | Карточка с фотографией; розовая линия проходит слева направо и превращает снимок в 1-битный оттиск | «Turn photos into pixel art.» · чип «1-bit · Atkinson» · подпись «Real render of a real photo — no mock-up» | `cards/portrait-atkinson.png`, `src/portrait-1200x900.jpg` |
| 2 | 3.4–7.4 | Знакомство | Интерфейс веб-приложения целиком, медленный наезд 1.0→1.03 | «Meet Dither Studio.» · «web app · Windows build» · чип «Open in a tab — nothing to install» | `ui-main.png` (скриншот живого приложения) |
| 3 | 7.4–14.6 | Эффекты | Шесть вертикальных рендеров, каждый ~1.0 с, лёгкий zoom, вспышка при склейке | Баннер «35 effects» + чипы «1-Bit Ink», «Character print», «Crosshatch», «Neon Noir», «Duotone», «Pixel sort» | `art/facade-onebit.png`, `art/facade-chars.png`, `art/facade-crosshatch.png`, `art/nebula-neon.png`, `art/nebula-duotone.png`, `art/nebula-sort.png` |
| 4 | 14.6–21.2 | Параметры и маски | Запись реального взаимодействия: правка ползунков (кадр камеры меняется), затем растягивание маски на холсте | «Every parameter is a slider» · «Limit an effect to one area» · чипы «live preview while you drag», «outside the mask the photo stays untouched» | `screen.webm`, отрезки 3.6–8.4 с и 12.4–14.9 с |
| 5 | 21.2–26.6 | До / после | Полноэкранный вертикальный кадр: оригинал слева, пресет Amber Terminal справа, граница идёт вправо | Баннер «Before / After» · метки BEFORE / AFTER | `src/facade-1080x1920.jpg`, `art/facade-amber.png` |
| 6 | 26.6–31.0 | Экспорт | Диалог экспорта с реальной матрицей форматов, наезд 1.0→1.04 | «Export ready» · «PNG · TIFF · SVG · PDF» · «CMYK plates · batch · 16-bit container» · чип «No upload — the file stays on your machine» | `ui-export.png` |
| 7 | 31.0–36.4 | CTA | Знак, надпись, две ссылки на подложках | «Create something different.» · «Dither Studio — try it now» · «Free web app · Windows 1.1.0 · source available» | `press-kit/logos/icon-1024.png` |

## Ритм и монтаж

- Одна мысль — одна сцена; средняя длина 4–7 с, быстрая только «Эффекты» (1.0 с на кадр).
- Переходы: только склейка и вспышка 0.12 с на смене эффекта. Наложений и «3D-кубов» нет.
- Zoom медленный (1.0→1.08 за сцену), чтобы на телефоне читались пиксели, а не дрожание кадра.
- Все тексты — в верхней трети, не перекрывают артефакт; кегль ≥ 72 px для заголовков
  и ≥ 30 px для подписей (проверено на 390 px по ширине).
- Звук: синтезированная подложка (аккорды + мягкий пульс, −18 dB), без чужой музыки.
  Речь не записывалась — субтитры дублируют экранный текст.

## Кадры для проверки

`video/storyboard-frames/` — 8 кадров (по одному на сцену), выгружены из финального MP4:
`01-hook.png`, `02-app.png`, `03-effects.png`, `04-controls.png`, `05-compare.png`,
`06-export.png`, `07-cta.png`, `08-end.png`.

## Ограничения

- Запись экрана снята в headless-Chromium: курсор не рисуется, движения маски видны
  по рамке и по изменению холста.
- Интерфейс в записи английский; в маске остаются две русские строки (`Режим маски`,
  `Выход из режима маски`) — это фактическое состояние локализации, а не монтажная ошибка.
