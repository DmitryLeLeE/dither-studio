# D1.0 — Professional Color Pipeline Audit & Architecture Design

**Статус:** **D1 Final QA Complete** (D1.0–D1.4 завершены; версия `2.6.0` сохранена)  
**Версия продукта:** Dither Studio Web `2.6.0`  
**Дата:** 08.12.2026  

---

## 1. Реальная схема текущего Color Pipeline

Ниже приведена фактическая цепочка обработки пикселей, подтверждённая по модулям `docs/app/codec.js`, `docs/app/app.js`, `docs/app/worker.js`, `docs/app/algorithms.js`, `docs/app/tint.js`, `docs/app/histogram.js`, `docs/app/pro.js` и `docs/app/timeline.js`:

```text
[1. Файл PNG/TIFF/BMP/JPEG/WebP/MP4/WebM]
        │
        ├─ PNG/TIFF/BMP ──▶ codec.js (DS_CODEC.decode)
        │                    └─ 16-bit PNG/TIFF сжимаются до 8-bit; извлекается icc (Uint8Array|null)
        │                       и dpi, но в рабочий буфер уходит только 8-bit Uint8ClampedArray
        │
        └─ JPEG/WebP/Video ─▶ createImageBitmap / HTMLVideoElement + Canvas 2D getImageData()
                               └─ Браузер декодирует в sRGB, преобразует в Canvas (по умолчанию sRGB),
                                  возвращает straight-alpha Uint8ClampedArray (8-bit/канал)
        ▼
[2. Состояние в app.js]
        │  ImageData (width, height, Uint8ClampedArray, colorSpace: 'srgb' по умолчанию)
        │  ICC-профиль источника не передаётся в алгоритмическое ядро
        ▼
[3. worker.js (Transferable ArrayBuffer)]
        │  { width, height, data: new Uint8ClampedArray(buffer) }
        ▼
[4. algorithms.js — DSA.applyPipeline(image, steps, ctx)]
        │  ├─ applyStepsSequence(): пошаговый и рекурсивный (группы до глубины 4) проход
        │  ├─ Эффекты и Adjustment Layers (color.*): вычисления в гамма-кодированном sRGB (0..255),
        │  │  исключение — квантизация палитр в пространстве 'oklab' (srgbToLinear -> rgbToOklab)
        │  ├─ Пост-шаг: maskedStep() / blendImage() в гамма-кодированном sRGB (0..1 -> Math.round * 255)
        │  │  ├─ Шаги обработки: { preserveAlpha: true } (сохраняет alpha документа при bA === tA)
        │  │  └─ Независимый композитинг: Porter-Duff Source-Over (straight alpha)
        │  └─ tint.js (DS_TINT.apply): поверх пайплайна, в sRGB 0..255
        ▼
[5. Отображение и Экспорт]
        ├─ Preview (app.js / timeline.js): putImageData(ImageData 8-bit sRGB) -> <canvas> (sRGB)
        ├─ Static Export (pro.js + codec.js):
        │    ├─ PNG 8/16-bit, TIFF 8/16-bit (16-bit контейнер заполняется расширением 8-bit значений), BMP, JPEG/WebP
        │    └─ Опциональный srgbICC() (фиксированный профиль littleCMS sRGB), оригинальный ICC не пробрасывается
        └─ Video Export (timeline.js + webm-muxer.js):
             └─ putImageData -> exportCanvas -> new VideoFrame(exportCanvas) -> VideoEncoder (VP9/VP8, yuv420p) -> WebM
```

---

## 2. Карта разрядности и цветовых пространств по этапам

| Этап | Тип данных | Разрядность | Цветовое пространство | Кодирование | Представление Alpha | Потери / особенности |
|---|---|---:|---|---|---|---|
| **1. Декодирование PNG/TIFF/BMP (`codec.js`)** | `Uint8ClampedArray` | 8 бит/канал | Как в файле (не конвертируется) | Гамма (предполагается sRGB) | Straight alpha | 16-bit вход даунскейлится до 8-bit; `icc` извлекается, но отбрасывается после `decode` |
| **2. Декодирование браузером (`app.js`)** | `ImageBitmap` → `ImageData` | 8 бит/канал | sRGB (Canvas 2D по умолчанию) | Гамма (sRGB) | Преобразование premultiplied (внутри Canvas) ↔ straight (`getImageData`) | Округление при low-alpha через Canvas 2D premultiplication |
| **3. Воркер (`worker.js`)** | `ArrayBuffer` / `Uint8ClampedArray` | 8 бит/канал | Не маркируется (трактуется как sRGB) | Гамма | Straight alpha | Потерь при передаче нет (zero-copy Transferable) |
| **4. Эффекты и `color.*` (`algorithms.js`)** | `Uint8ClampedArray` (промежуточно `Float64`/`Float32` в отдельных фильтрах) | Выход каждого шага — **8 бит** | Гамма sRGB (кроме Oklab в `color.palette` и дизеринге) | Гамма sRGB | Straight alpha (большинство эффектов не трогают alpha) | Накопление ошибок округления `Math.round` и `clamp(0..255)` на каждом шаге стека |
| **5. `blendImage` / `maskedStep`** | `Uint8ClampedArray` | 8 бит/канал | Гамма sRGB | Гамма sRGB | Straight alpha (`Source-Over` или `preserveAlpha`) | Смешивание и blend modes в гамма-sRGB, затем округление в `Uint8ClampedArray` |
| **6. `tint.js` и `histogram.js`** | `Uint8ClampedArray` / `Uint32Array` | 8 бит/канал | Гамма sRGB | Гамма sRGB | Сохранение alpha | Яркость считается формулой `0.2126*R + 0.7152*G + 0.0722*B` по нелинейным байтам |
| **7. Preview (`app.js`)** | `ImageData` → Canvas 2D | 8 бит/канал | sRGB | Гамма sRGB | Straight → Premultiplied в композиторе браузера | Широкий охват (Display P3) не задействован |
| **8. Static Export (`pro.js` + `codec.js`)** | `Uint8ClampedArray` → PNG/TIFF | 8 бит (или 16-bit контейнер из 8-bit) | sRGB (`srgbICC()` опционально) | Гамма sRGB | Straight alpha (16-bit TIFF без alpha) | 16-bit экспорт не даёт реального 16-битного динамического диапазона |
| **9. Video Export (`timeline.js`)** | `ImageData` → `VideoFrame` → VP9 | 8 бит/канал (YUV 4:2:0) | Не указан явно в `VideoFrame` | Гамма (BT.709 / sRGB) | Без альфа-канала (непрозрачный VP9) | Субдискретизация цветности 4:2:0 при кодировании |

---

## 3. Проблемы точности и Alpha

### 3.1. Накопление ошибок квантования (8-bit Bottleneck)
- Каждый шаг `applyStepsSequence` принимает `Uint8ClampedArray` и обязан вернуть `Uint8ClampedArray` (`0..255` с `Math.round` и жёстким clamp `[0, 255]`).
- При последовательном применении 3–5 корректирующих слоёв (`color.tone` → `color.levels` → `color.curves` → `color.hsl`) происходит:
  - **posterization / banding** на плавных 8-битных градиентах (особенно в тенях после подъёма экспозиции);
  - **жёсткий клиппинг** ярких участков (`> 255`) на промежуточном шаге без возможности восстановления на последующем шаге;
  - невозможность честного **16-bit** экспорта (`codec.js` сейчас лишь дублирует 8-битные байты в 16-битный контейнер).

### 3.2. Alpha и границы прозрачности
- **Canvas 2D `getImageData` / `putImageData` круговорот**: при импорте через `<canvas>` браузер хранит пиксели в premultiplied alpha. Для низких значений альфы (`alpha = 1..10`) квантование `straight -> premultiplied -> straight` приводит к потере точности RGB (вплоть до обнуления RGB при `alpha = 0`).
- **Spatial Blur & Resizing (`makeSampler`, `boxBlurPlane`)**: билинейная интерполяция и `boxBlurPlane` выполняются над каналами отдельно (в straight alpha), либо в Canvas без защиты от цветных ореолов на границе прозрачных и непрозрачных областей (RGB «протекает» из полупрозрачных или прозрачных пикселей с ненулевым RGB).
- **Разделение операций (уже закреплено в C5.1)**: `Source-Over` (для независимых слоёв) и `Alpha-Preserving` (для шагов обработки с сохранённой альфой документа) разделены, но обе операции работают в 8-битном гамма-пространстве, а не в линейном свете / Float32.

---

## 4. Аудит Linear Light vs sRGB

| Операция | Текущее пространство | Проблема / влияние | Рекомендация для D1 |
|---|---|---|---|
| **Alpha Compositing (Source-Over)** | Гамма sRGB | Тёмные каймы на границах переходов (особенно красный/зелёный) | Опциональный / целевой режим в **Linear Light** + сохранение Legacy sRGB режима |
| **Multiply, Screen, Overlay, Soft Light, Hard Light, Color Dodge, Color Burn** | Гамма sRGB (`W3C`) | Физически корректное освещение/отражение требует Linear; однако привычный вид пресетов и референс-тесты завязаны на sRGB | Оставить **sRGB** по умолчанию ради обратной совместимости; добавить режим `Linear Light` |
| **Darken, Lighten, Difference, Exclusion** | Гамма sRGB | Разница в воспринимаемой яркости середины | Поддержка переключаемого рабочего пространства (sRGB по умолчанию) |
| **Color Tone (Exposure), Levels, Curves, Gradient Map** | Гамма sRGB | Экспозиция (`exposure`) в гамме искажает насыщенность; линейный свет даёт естественный роллофф светов | Поддержать `Linear` режим для `color.tone` / `color.curves` / `color.levels`, сохранив `sRGB` как Legacy |
| **HSL / Saturation** | Гамма sRGB | Изменение насыщенности/тона в sRGB сдвигает субъективную яркость | Рассмотреть перцептивную/линейную коррекцию как опцию |
| **Blur (`boxBlurPlane`, `boxBlurSeparable`) и Resizing (`makeSampler`)** | Гамма sRGB | Потемнение границ контрастных цветов (особенно синего/красного), т.н. «gamma darkening» | Высокий приоритет для **Linear Light** (или opt-in) |
| **Histogram (`histogram.js`) и Mask Luminance (`algorithms.js`)** | Смешанное: `histogram.js`/`tint.js` используют `0.2126/0.7152/0.0722` по гамме; `maskAlphaField('luminance'/'edge')` использует `0.299/0.587/0.114` по гамме | Разные коэффициенты яркости и нелинейная шкала | Унифицировать расчёт яркости (BT.709 после sRGB→Linear для физического luminance) |
| **Palette Quantization (`oklab`)** | **Уже Linear** (`srgbToLinear` → `rgbToOklab`) | Эталонный пример: перевод через `srgbToLinear` уже реализован в `algorithms.js:176` | Переиспользовать `srgbToLinear` / `linearToSrgb` в общем модуле Color Core |

---

## 5. Аудит ICC и Display P3

- **Импорт**:
  - При декодировании PNG/TIFF через `DS_CODEC.decode()` байты `icc` извлекаются (`Uint8Array | null`), но в `app.js` они не применяются для преобразования цветов в рабочее пространство и не прикрепляются к `state` для дальнейшего экспорта.
  - При декодировании через браузер (`createImageBitmap` / `HTMLVideoElement` → `Canvas 2D` без `colorSpace`) браузер выполняет автоматическое преобразование встроенного профиля в sRGB-буфер с 8-битным клиппингом всех цветов вне охвата sRGB.
- **Экспорт**:
  - `pro.js` + `codec.js` поддерживают встраивание **фиксированного** `srgbICC()` (littleCMS sRGB), но не передают профиль Display P3 или исходный ICC-профиль.
  - В `timeline.js` `new VideoFrame(exportCanvas, ...)` не задаёт явно `colorSpace` (`VideoColorSpace`), полагаясь на дефолты энкодера.
- **Риски двойной конвертации**: если в будущем перевести рабочий `<canvas>` в `display-p3` без пересчёта пикселей из `srgb`, цвета будут интерпретированы как P3 и станут перенасыщенными. Необходим явный тэг `workingColorSpace` (`'srgb' | 'linear-srgb' | 'display-p3'`) на каждом буфере.

---

## 6. Ограничения браузеров (подтверждено реальным feature detection)

Проведена прямая проверка API в **Google Chrome** и **Microsoft Edge** (Playwright headless, Windows):

| Возможность / API | Chrome | Edge | Примечание |
|---|---|---|---|
| `typeof Float16Array !== 'undefined'` | `true` | `true` | Тип в JS присутствует |
| `new ImageData(2, 2, { pixelFormat: 'float16' })` | **`false`** | **`false`** | Отклоняется без экспериментальных флагов (`'float16' is not a valid enum value of type ImageDataPixelFormat`) |
| `new ImageData(2, 2, { colorSpace: 'display-p3' })` | `true` | `true` | Поддерживается 8-bit `display-p3` |
| `canvas.getContext('2d', { colorSpace: 'display-p3' })` | `true` | `true` | Поддерживается |
| `typeof VideoColorSpace !== 'undefined'` | `true` | `true` | Поддерживается для WebCodecs |
| `WebGL2` + `EXT_color_buffer_float` | `true` | `true` | Доступны float-текстуры |
| `navigator.gpu` (WebGPU) | `false` | `false` | Недоступен без спец. окружения/флагов в headless |

**Вывод:** Опираться на `ImageData` с `pixelFormat: 'float16'` или на `WebGPU` как на базовый механизм в стабильной веб-версии нельзя.

---

## 7. Сравнение подходов: CPU Float32 vs Hybrid vs GPU

| Критерий | A. Чистый Float32 CPU Pipeline | B. Гибридная архитектура (Рекомендуется) | C. GPU Pipeline (WebGL2 / WebGPU) |
|---|---|---|---|
| **Точность** | Максимальная (Float32 везде) | Высокая для композитинга, коррекций, масок и 16-bit экспорта; совместима с 8-bit эффектами | Высокая (`RGBA16F` / `RGBA32F`), но возможны отличия округления драйверов |
| **Скорость** | Ниже на 8-bitLUT-эффектах и error-diffusion дизеринге (увеличение трафика памяти в 4×) | Оптимальная: error-diffusion/dither остаются быстрыми в 8-bit, Float32 включается там, где даёт выигрыш | Быстрая для фильтров/блюра, но **плохо подходит** для последовательных алгоритмов (Floyd-Steinberg, Riemersma, Pixel Sort) из-за readback CPU↔GPU |
| **Расход памяти** | В 4× выше для всех шагов и кэша префиксов | Контролируемый: кэш префиксов в `Uint8`/`Uint16`, `Float32` живёт только на активном участке | Видеопамять (VRAM) + дубликаты в RAM для CPU-эффектов |
| **Совместимость с 63 эффектами** | Потребует переписывания всех 63 эффектов и нарушит паритет с desktop | **100% обратная совместимость**; эффекты переводятся поэтапно через адаптер буфера | Потребует переписывания на GLSL/WGSL (часть алгоритмов принципиально не распараллеливается) |
| **Сложность поддержки** | Высокая | Умеренная и поэтапная | Очень высокая (шейдеры, контекст loss, readback синхронизация) |

---

## 8. Расчёт памяти RGBA для 1080p, 4K и 8K

Расчёт для одного RGBA-буфера (`width × height × 4` каналов) и типичного стека из **4 буферов** (`original`, `base`, `result`, `prefixCache` / `worker copy`):

| Разрешение | Пикселей | `8-bit` (1 буфер) | `Float16` (1 буфер) | `Float32` (1 буфер) | `Float32` × 4 буфера |
|---|---:|---:|---:|---:|---:|
| **1080p** (`1920×1080`) | `2 073 600` | `7.91 МиБ` (`8.29 МБ`) | `15.82 МиБ` (`16.59 МБ`) | `31.64 МиБ` (`33.18 МБ`) | `126.56 МиБ` (`132.71 МБ`) |
| **4K** (`3840×2160`) | `8 294 400` | `31.64 МиБ` (`33.18 МБ`) | `63.28 МиБ` (`66.36 МБ`) | `126.56 МиБ` (`132.71 МБ`) | `506.25 МиБ` (`530.84 МБ`) |
| **8K** (`7680×4320`) | `33 177 600` | `126.56 МиБ` (`132.71 МБ`) | `253.13 МиБ` (`265.42 МБ`) | `506.25 МиБ` (`530.84 МБ`) | **`2.03 ГиБ`** (`2.12 ГБ`) |

**Практический вывод:** Хранение полного 8K-пайплайна в `Float32` (4+ буфера ≈ `2 ГиБ`) небезопасно для браузерных вкладок. Гибридная архитектура с адаптером `ensureFloatBuffer` / `toUint8Buffer` и `Uint8`/`Uint16` кэшем префиксов удерживает пик памяти даже на 4K в безопасных пределах.

---

## 9. Рекомендуемая целевая архитектура D1

### Структура модулей
1. **`docs/app/color-core.js` (`DSA_COLOR`)** — единое беззависимое ядро:
   - Transfer functions: `srgbToLinear(u8)`, `linearToSrgb(f32)`, предвычисленные LUT (256-entry `Float32Array` для `u8 -> linear`, 4096-entry LUT для `linear -> u8` с точным округлением).
   - Конвертации: `toFloat32RGBA(img, colorSpace)`, `toUint8RGBA(f32Img, targetSpace)`, `toUint16RGBA(f32Img)` (для реального 16-bit PNG/TIFF экспорта!).
   - Матрицы sRGB ↔ Display P3 (XYZ D65), единая яркость BT.709 `linearLuminance(r, g, b)`.
2. **Унифицированный дескриптор буфера изображения**:
   ```js
   {
     width, height,
     data: Uint8ClampedArray | Uint16Array | Float32Array,
     format: 'u8' | 'u16' | 'f32', // по умолчанию 'u8' для совместимости
     colorSpace: 'srgb' | 'linear-srgb' | 'display-p3',
     alphaMode: 'straight' | 'premultiplied' // внутри ядра строго 'straight'
   }
   ```
3. **Политика режима цвета проекта (`colorPolicy`)**:
   - `'legacy-srgb'` (по умолчанию для старых `.dstudio` и 100% совпадения с текущими 99 пресетами);
   - `'linear-compositing'` (Linear Light для `blendImage`, `maskedStep`, `blur`, `color.*`);
   - `'wide-p3'` (опциональный рабочий охват `display-p3` для поддерживаемых Canvas/экспорта).

---

## 10. План поэтапной реализации (D1.1–D1.6)

| Этап | Цель | Модули и API | Критерии завершения | Зависимость | Статус |
|---|---|---|---|---|---|
| **D1.1 — Color Core & Transfer Functions** | Вынести `srgbToLinear`/`linearToSrgb`, LUT, `linearLuminance`, матрицы sRGB↔P3 и конвертеры `u8`/`u16`/`f32` в единый беззависимый модуль | `docs/app/color-core.js` (`DSA_COLOR`), подключение в `docs/app/index.html`, `tests/web/color-core.test.cjs` | Точность round-trip `u8 -> f32 -> u8` и `u16 -> f32 -> u16` с MAE = 0, unit-тесты LUT и матриц | Нет | **Выполнен** (без интеграции в эффекты) |
| **D1.2 — Linear-Light Compositing & Alpha** | Подключить `DSA_COLOR` и добавить `colorPolicy` (`legacy-srgb` vs `linear-compositing`) в `blendImage`, `maskedStep`, `boxBlurPlane`, защитить края прозрачности | `algorithms.js`, `worker.js`, `project.js` (`colorPolicy` в манифесте) | Тесты C5/C5.1 зелёные в `legacy-srgb`; эталонные тесты Linear Source-Over и Blur без тёмной каймы | D1.1 | **Выполнен** (совместно с Float32 High-Precision и 16-bit PNG/TIFF) |
| **D1.3 — High-Precision Processing & 16-bit Export** | Сквозной `Float32` конвейер для группы `color.*` (Adjustment Layers) и реальный 16-bit вывод в `codec.js` (`Uint16Array`) | `algorithms.js`, `codec.js`, `pro.js`, `worker.js` | Настоящие 16-битные градиенты без ступенек (banding) в экспортированном 16-bit PNG/TIFF | D1.1, D1.2 | Запланирован |
| **D1.4 — Color Space Management (P3 & ICC)** | Пробрасывать `icc` источника в `state`, поддерживать `display-p3` на Canvas/ImageData там, где `canvasP3` доступен | `app.js`, `codec.js`, `pro.js` | Корректное отображение P3-тестов без двойной конвертации, явная индикация профиля | D1.1, D1.3 | Запланирован |
| **D1.5 — Preview/Export & Video Color Consistency** | Согласовать `VideoFrame` `colorSpace` (`VideoColorSpace`) и Canvas Preview с экспортом | `app.js`, `timeline.js`, `worker.js` | MAE между Preview и Static/Video Export в пределах допуска квантования/YUV | D1.2, D1.4 | Запланирован |
| **D1.6 — Visual Regression & Performance Optimization** | Построить регрессионный набор (MAE/PSNR/SSIM) для пресетов и оптимизировать SIMD-дружественные циклы `Float32` | `tests/web/` (новый `color-regression.test.cjs`) | 0 визуальных регрессий в `legacy-srgb`, бюджет памяти и скорости в норме | D1.1–D1.5 | Запланирован |

### Документация API модуля `docs/app/color-core.js` (`DSA_COLOR`, этап D1.1)

- **Transfer functions (IEC 61966-2-1, без авто-clamp):** `srgbToLinear(value)`, `linearToSrgb(value)` (нечётное расширение для отрицательных значений, сохранение `> 1`, `NaN`, `±Infinity`).
- **Ленивые LUT:** `getSrgbU8ToLinearLut()` (`Float32Array(256)`, 1 КБ), `getSrgbU16ToLinearLut()` (`Float32Array(65536)`, 256 КБ).
- **Буферные конвертеры RGBA (RGB через transfer, Alpha строго линейна, поддержка опционального `out`):**
  - `srgbU8ToLinearFloat32(in, out)`, `linearFloat32ToSrgbU8(in, out)`
  - `srgbU16ToLinearFloat32(in, out)`, `linearFloat32ToSrgbU16(in, out)`
  - `srgbFloat32ToLinearFloat32(in, out)`, `linearFloat32ToSrgbFloat32(in, out)`
  - Линейные без transfer function: `u8ToFloat32`, `float32ToU8`, `u16ToFloat32`, `float32ToU16`
- **Linear Luminance (D65):** `linearLuminanceSRGB(r, g, b)` (`0.2126 / 0.7152 / 0.0722`), `linearLuminanceP3(r, g, b)` (`0.2289745640697488 / 0.6917385218365064 / 0.079286914093745`), а также `encodedSRGBLuminance` и `encodedP3Luminance`.
- **Преобразования пространств (без gamut clipping):** `linearSRGBToLinearP3(r, g, b, out?)`, `linearP3ToLinearSRGB(r, g, b, out?)`, `linearSRGBBufferToLinearP3(in, out?)`, `linearP3BufferToLinearSRGB(in, out?)`.
- **Явные clamp/quantization/метаданные:** `clamp01`, `clampBuffer01`, `quantizeToU8`, `quantizeToU16`, `normalizeU8`, `normalizeU16`, `COLOR_SPACES`, `FORMATS`, `ALPHA_MODES`, `createBufferDescriptor`, `describeBuffer`.
- **Ограничения D1.1:** модуль пока не подключён к эффектам, Worker, `codec.js` или UI; полноценная работа с ICC-профилями, сквозной 16-bit/Float32 Pipeline и Display P3 import/export остаются в рамках D1.2–D1.4.

---

## 11. Изменяемые файлы и потенциальные точки интеграции

- **Новые модули (в будущем D1.1):** `docs/app/color-core.js`.
- **Точки интеграции:**
  - [algorithms.js](file:///e:/WORK/Studio/docs/app/algorithms.js): `applyPipeline`, `blendImage`, `maskedStep`, `boxBlurPlane`, `color.*`, `maskAlphaField('luminance'|'edge')`.
  - [codec.js](file:///e:/WORK/Studio/docs/app/codec.js): приём `Uint16Array` для реального 16-bit кодирования без потери 8-bit совместимости.
  - [app.js](file:///e:/WORK/Studio/docs/app/app.js) и [worker.js](file:///e:/WORK/Studio/docs/app/worker.js): пересылка `format`/`colorSpace` в сообщениях Worker и создание `ImageData` с `{ colorSpace }`.
  - [pro.js](file:///e:/WORK/Studio/docs/app/pro.js), [project.js](file:///e:/WORK/Studio/docs/app/project.js), [timeline.js](file:///e:/WORK/Studio/docs/app/timeline.js), [histogram.js](file:///e:/WORK/Studio/docs/app/histogram.js), [tint.js](file:///e:/WORK/Studio/docs/app/tint.js).

---

## 12. Риски регрессий и стратегия визуальной совместимости

- **Главный риск:** изменение вида существующих 63 эффектов и 99 пресетов при переходе `blendImage` или `color.*` на Linear Light.
- **Стратегия сохранения совместимости:**
  1. **Legacy Color Mode (`'legacy-srgb'`)**: проекты без явного флага `colorPolicy` всегда открываются в `'legacy-srgb'`, гарантируя побитовую/точную совместимость с пресетами версии 2.x.
  2. **Опора на существующие тесты и фикстуры:** `tests/web/algorithms.test.cjs`, `tests/web/parity.test.cjs` (сравнение с Python desktop-эталонами), `tests/web/layers.test.cjs`, `tests/web/c5-compositing.test.cjs`, `tests/web/c5-hardening.test.cjs`, `tests/web/tint.test.cjs`, `tests/web/histogram.test.cjs`.
  3. **Метрики D1.6:** `MAE <= 0` для `legacy-srgb` (идентичность), `MAE`/`PSNR`/`SSIM` для проверки преобразований `u8 <-> f32`, тесты градиентов без banding и тест прозрачных границ без ореолов.

---

## 13. Конкретные критерии качества (D1.x Acceptance Gate)

- Отсутствие регрессий в `legacy-srgb` на всех существующих наборах тестов.
- `Float32` round-trip (`u8 -> f32 -> u8`) без единой ошибки (`MAE = 0`).
- Реальный 16-битный градиент в экспортированном 16-bit PNG/TIFF (`> 256` уникальных уровней на 16-bit канале).
- Предотвращение тёмных кайм при Linear Light `blur` и `Source-Over`.
- Контроль пиковой памяти на 4K/8K (отсутствие OOM при 4 буферах).

---

## Приложение: Статус среды и опора аудита

- **Текущий `git status`:** рабочие изменения предыдущих этапов C1–C6.3 сосредоточены в `docs/app/`, `tests/web/`, `tools/` и документации; в ходе D1.0 код приложения не изменялся, создан только данный документ.
- **Подтверждённые факты:** структура конвейера проверена напрямую в `codec.js`, `app.js`, `worker.js`, `algorithms.js`, `timeline.js`, `histogram.js`, `tint.js`, `pro.js`; браузерный feature detection (`imageDataFloat16: false`, `canvasP3: true`, `webgl2Float: true`, `webgpu: false`) подтверждён живым запуском в Chrome и Edge.
- **Предположения для проверки в D1.1–D1.6:** фактическая производительность `Float32` LUT на 4K-кадрах в Video Studio и поведение `VideoColorSpace` при кодировании VP9 в Chrome/Edge.

---

## 14. Отчёт о реализации D1.2 — Linear Processing, Alpha Compositing & High Precision

- **Реализованные `COLOR_POLICIES` (по умолчанию `legacy-srgb`):**
  - `legacy-srgb` — побитово прежняя математика всех 63 эффектов, 12 blend modes, `Source-Over`, `Alpha-Preserving`, групп и масок.
  - `linear-compositing` — линейный свет в `blendImage`, `maskedStep`, `applyGlobalMask` и `boxBlurRGBA` (через premultiplied linear RGB с защитой `outA <= 1e-6` и исключением протечки RGB прозрачных пикселей).
  - `high-precision` — сквозной `Float32Array` конвейер для последовательных шагов `color.levels`, `color.tone`, `color.curves`, `color.hsl`, `color.gradient_map`, `color.grayscale` (переиспользование пары буферов `floatBufA`/`floatBufB`, сброс в null после завершения `applyStepsSequence`, квантизация только на выходе из цепочки).
  - `linear-high-precision` — объединение `linear-compositing` и `high-precision` (вход через `srgbU8ToLinearFloat32`/`srgbU16ToLinearFloat32`, выход через `linearFloat32ToSrgbU8`/`linearFloat32ToSrgbU16`).
- **Реальное состояние 16-bit import/export (`codec.js` + `algorithms.js`):**
  - `DSCODEC.decodePNG(..., { preserveBitDepth: true })` и `decodeTIFF(..., { preserveBitDepth: true })` возвращают `Uint16Array` (0..65535) без сжатия в 8-bit; `encodePNG` и `encodeTIFF` при получении `Uint16Array` записывают настоящие 16-bit сэмплы (big-endian для PNG, little-endian для TIFF) вместо дублирования 8-bit байта (`v * 257`).
  - `DSA.applyPipeline` при `Uint16Array` или `outputBitDepth: 16` прогоняет поддерживаемую `color.*` цепочку в `Float32` с выводом в `Uint16Array` без промежуточного перехода в `U8`.
  - **Ограничения:** Canvas 2D превью и эффекты вне `FLOAT32_COLOR_OPS` (включая дизеринг/глтчи/печать) остаются 8-битными; ICC-профили и Display P3 import/export запланированы на следующий этап D1.3.
- **Оценка памяти (RGBA):** на цепочке `Float32` одновременно живут не более 2 рабочих `Float32Array` буферов (`1080p`: `63.28 МиБ`, `4K`: `253.13 МиБ`, `8K` расчётно: `1.01 ГиБ` на пару `f32A/f32B` + вход/выход `u8`/`u16`).
- **Бенчмарк `tools/d1_2_color_bench.cjs` (в `node:vm`, где JIT ограничен; нативные браузерные тайминги ниже):**
  - `1080p`: Legacy `7554 ms`, Linear `blendImage` `9236 ms`, Float32 HP `32442 ms`, Linear+HP `32785 ms`, Mixed `12135 ms`.
  - `4K`: Legacy `30431 ms`, Linear `blendImage` `34520 ms`, Float32 HP `117531 ms`, Linear+HP `128549 ms`, Mixed `47665 ms`.

---

## 15. Отчёт о реализации D1.3 — Professional Color Management, ICC, Display P3 & Pipeline Integration

1. **Реализованные цветовые пространства (`DSA_COLOR.COLOR_SPACES`):** `srgb`, `linear-srgb`, `display-p3`, `linear-display-p3`, с разделением понятий `sourceSpace`, `workingSpace`, `displaySpace`, `outputSpace`, `policy`, `iccStatus` (`createColorState`).
2. **Поддерживаемые ICC-профили (`inspectICC`, `extractJpegICC`, `DSCODEC.srgbICC`, `DSCODEC.displayP3ICC`):**
   - Распознавание встроенных PNG `iCCP`, TIFF tag `34675` и JPEG `APP2` (`ICC_PROFILE\0`) для **sRGB** и **Display P3** по сигнатуре `acsp`, описанию `desc` и D50 Bradford-колорантам `rXYZ`/`gXYZ`/`bXYZ`.
   - Валидный ICC v2.4 профиль `displayP3ICC()` для экспорта Display P3 (и корректное имя `iCCP` в PNG: `'Display P3'` vs `'sRGB'`).
3. **Ограничения ICC:** реализованы инспекция заголовка/тегов и matrix/TRC преобразования для `sRGB` и `Display P3`; произвольные профили (Adobe RGB, ProPhoto, CMYK и др.) **не** подменяются молча sRGB, помечаются как `unsupported` и сохраняются в метаданных с предупреждением в UI.
4. **Алгоритм Display P3 Import (`app.js`):** для PNG/TIFF с распознанным Display P3 ICC берутся сырые закодированные пиксели через `DSCODEC` и при наличии `Canvas 2D { colorSpace: 'display-p3' }` помещаются в P3 canvas без двойной конвертации; при отсутствии поддержки P3 выполняется контролируемое преобразование в `srgb` с `gamutMap: 'luma-preserve'`.
5. **Canvas Color Management (`app.js`):** проверка `supportsDisplayP3Canvas()`. При `workingSpace === 'display-p3'` и `policy !== 'legacy-srgb'` отрисовка на `#canvas` идёт в `display-p3`; при отсутствии поддержки браузером выполняется предсказуемый fallback в sRGB. Режим `legacy-srgb` не изменён.
6. **Static Export (`pro.js` + `codec.js`):** при `workingSpace !== outputSpace` выполняется преобразование `DSA_COLOR.convertRgbaBuffer` (`gamutMap: 'luma-preserve'`), а встраиваемый ICC (`srgbICC()` или `displayP3ICC()`) всегда соответствует фактическим пикселям `outputSpace` (поддерживаются PNG 8/16-bit, TIFF 8/16-bit и JPEG).
7. **Video Color Management (`timeline.js` + `webm-muxer.js`):** `exportCanvas` и `WebMMuxer` получают согласованные метаданные `Colour` (`0x55B0`: `Primaries` `1` для BT.709/sRGB или `12` для Display P3 при поддержке P3 Canvas, `Transfer=13`, `Matrix=1`, `Range=2`). При недоступности P3 Canvas видео экспортируется в sRGB с метаданными sRGB.
8. **Сериализация `.dstudio` (`project.js`):** компактный блок `manifest.color` (`source_space`, `working_space`, `output_space`, `policy`, `icc_status`, `icc_description`, `icc_sha256` без хранения бинарного ICC в JSON). Старые проекты без `manifest.color` открываются как `legacy-srgb` / `srgb`.
9. **Компактный UI (`index.html` + `app.js`):** блок «Управление цветом» в стиле Rose Quartz (Рабочее пространство, Вывод, Режим, статус источника/ICC, предупреждения о неподдерживаемом профиле и fallback).
10. **Реальные Browser Worker Benchmarks (`tools/browser_d1_3_check.cjs`, `color.levels` → `color.tone` → `color.curves`):**
    - **Google Chrome (headless, Web Worker `workerMs`):** `1080p Legacy = 272.1 ms`, `1080p Float32 HP = 493.0 ms`, `1080p Linear+HP = 569.8 ms`, `4K Legacy = 1271.2 ms`, `4K Linear+HP = 2187.0 ms`.
    - **Microsoft Edge (headless, Web Worker `workerMs`):** `1080p Legacy = 252.5 ms`, `1080p Float32 HP = 456.1 ms`, `1080p Linear+HP = 558.2 ms`, `4K Legacy = 974.4 ms`, `4K Linear+HP = 2330.1 ms`.
11. **Память и ограничения 8K:** `color.curves` оптимизирован через 4096-entry `Float32Array` LUT (`16 КБ`/канал), а `applyStepsSequence` обрабатывает `FLOAT32_COLOR_OPS` чанками по `65536` пикселей (пиковая временная память пары буферов `floatBufA`/`floatBufB` = **`2 МиБ`** даже на 8K `33.2 Мп` вместо `1.01 ГиБ`). Обычные не-Float32 эффекты и Canvas-превью по-прежнему ограничены 8-bit и браузерным лимитом `50 Мп`.
12. **Неподдерживаемые функции и fallback:** произвольные ICC (CMYK/AdobeRGB/ProPhoto), WebGPU, `ImageData(float16)`, а также тестирование в Firefox и Safari (не проверялись).

---

## 16. Итоговая верификация D1.4 — Final QA Complete

| Возможность | Статус | Подтверждение | Ограничения |
|---|---|---|---|
| **Legacy sRGB** | **VERIFIED** | Побитовое совпадение 12 blend modes, `Source-Over`, `Alpha-Preserving`, групп, масок и `applyPipeline` (`MAE = 0`); все прежние тесты `tests/web/*.cjs` зелёные | Режим по умолчанию для совместимости |
| **Linear Compositing** | **VERIFIED** | `d1-2-color-pipeline.test.cjs`: физическая середина `(255,0,0)+(0,255,0)`, защита прозрачных границ и `boxBlurRGBA` без тёмной каймы | Применимо к композитингу слоёв/групп/масок и `boxBlurRGBA`; 63 эффекта сохраняют свою модель |
| **Float32** | **VERIFIED** | `d1-2-color-pipeline.test.cjs` + `d1-3-color-management.test.cjs`: цепочка `-3 EV → +3 EV`, 4096-LUT `color.curves`, чанкирование по 65536 пкс | Поддерживаются 6 попиксельных эффектов `color.*` (`levels`, `grayscale`, `tone`, `gradient_map`, `curves`, `hsl`) |
| **16-bit PNG/TIFF** | **VERIFIED** | `d1-2` + `d1-3`: round-trip `Uint16Array` (значения `30000..31023`, `> 500` уникальных уровней) без скрытого перехода в `U8` | Canvas-превью и эффекты вне `FLOAT32_COLOR_OPS` остаются 8-bit |
| **ICC sRGB** | **VERIFIED** | `inspectICC(srgbICC())` (`acsp`, `desc`, `wtpt`, `chad`, `rXYZ/gXYZ/bXYZ`, `rTRC/gTRC/bTRC`), экспорт в PNG/TIFF/JPEG | Только matrix/TRC проверка |
| **ICC Display P3** | **VERIFIED** | `inspectICC(displayP3ICC())`, извлечение PNG `iCCP`, TIFF `34675`, JPEG `APP2` (`extractJpegICC`), имя чанка PNG `'Display P3'` | Только matrix/TRC модель sRGB TRC + D50 Bradford primaries |
| **Unknown ICC** | **VERIFIED** | `d1-3` + `d1-4`: профили без обязательных тегов или с чужими primaries (`Adobe RGB`) отклоняются как `unknown` (`supported: false`) | Преобразование произвольных ICC (CMYK/AdobeRGB/ProPhoto) не поддерживается |
| **Display P3 Canvas** | **VERIFIED** | Проверено в живом Chrome и Edge (`supportsDisplayP3Canvas() === true`, `ImageData({ colorSpace: 'display-p3' })`) | В браузерах без поддержки включается `srgb` fallback через `convertRgbaBuffer` |
| **P3 Static Export** | **VERIFIED** | `d1-3` + `d1-4`: PNG 8/16-bit и TIFF 8/16-bit с `displayP3ICC()`; P3 → sRGB `luma-preserve` gamut mapping; Preview vs Export `MAE = 0` | Только для `PNG`, `TIFF` и `JPEG` (для JPEG встраивание через `APP2`) |
| **Video Color Metadata** | **VERIFIED** | Реальный WebM (VP9) из Chrome и Edge проверен через `ffprobe`: `bt709`, `iec61966-2-1`, `tv` range, 24 FPS, `Colour` EBML `0x55B0` | Сквозной P3-видеоконвейер ограничен энкодером/браузером; по умолчанию проверенный `sRGB/BT.709` fallback |
| **.dstudio Color Management** | **VERIFIED** | `manifest.color` без бинарного ICC (`icc_sha256`), восстановление ICC из `sourceBytes` (`decodeToCanvas`), честное `missing` предупреждение при потере | По SHA-256 хешу утерянный ICC не восстанавливается; старые `.dstudio` → `legacy-srgb` |
| **Memory Safety** | **VERIFIED** | Чанкирование `65536` пкс (`2 МиБ` пиковой временной памяти пары `Float32Array` даже для 8K), реальные Chrome/Edge Worker замеры `1080p` (`0.23–0.87 с`) и `4K` (`0.91–2.43 с`) | Лимит источника в браузере 50 Мп |

### Примечания по браузерной совместимости и исправлениям D1.4
- **Chrome и Edge (проверено в живом headless + Web Worker + `ffprobe`):** все функции работают с 0 ошибок консоли; исправлен парсинг ICC-тега `'XYZ '` (4 байта с пробелом) в `inspectICC`, усилена проверка обязательных тегов `wtpt`/`rTRC/gTRC/bTRC`/`rXYZ/gXYZ/bXYZ`, добавлено восстановление ICC в `pro.js` (`decodeToCanvas`) и статус `missing` при отсутствии источника, а `WebMMuxer` `Colour` `Range` согласован с фактическим `tv` (`1`) диапазоном VP9.
- **Firefox и Safari:** в рамках D1.4 не тестировались и совместимыми не объявляются.
