# Архитектура Video Studio 2.0 (Этап B — основа)

Документ фиксирует результаты аудита текущего модуля таймлайна (`docs/app/timeline.js`) и задаёт архитектурную основу для Stage B без преждевременной переписки UI.

## 1. Аудит текущего `docs/app/timeline.js` (v2.6.0)

Проверка реального кода выявила следующие факты:

1. **Искусственный предел разрешения 360 px**:
   - В `tlFromCurrent` (строки 308–316) и `tlLoadVideo` (строки 349–351) размер кадров жёстко ограничивается `maxDim = 360`.
   - Это снижает качество и превью, и финального WebM-экспорта до 360 px по большей стороне.
2. **Хранение всех декодированных кадров в RAM**:
   - Массив `frames = []` держит все `ImageData` одновременно в памяти вкладки. Для 4K (3840×2160) даже 4 секунды при 12 fps (48 кадров) заняли бы ~1,5 ГБ только под несжатые исходники, что приводит к падению вкладки.
   - Кроме того, `let frames = []` объявлен внутри `open()` — при закрытии и повторном открытии диалога загруженные кадры теряются.
3. **Отсутствие сериализации в `.dstudio`**:
   - Объект `tracks` живёт только в замыкании модуля `timeline.js`.
   - `docs/app/project.js` не сохраняет и не восстанавливает ключевые кадры и настройки таймлайна (`fps`, `maxSec`, `loop`). После перезагрузки страницы анимация теряется.
4. **Ограниченная модель анимации и UI**:
   - Анимируются только `range` и `int` параметры эффектов (`step.uid:param.key`).
   - Выпадающий список `#tlParamKey` позволяет выбрать один трек, а ключевые кадры выводятся плоским списком текста (`#tlKfList`) без временной шкалы (секунды/кадры), перетаскивания, покадровой навигации и визуализации нескольких дорожек.
5. **Рендер в главном потоке и фиксированный экспорт**:
   - `renderAt()` вызывает `A.applyPipeline(src, pipeline, { scale: 1 })` синхронно в главном потоке, минуя `docs/app/worker.js`.
   - Экспорт вызывает `new MediaRecorder(stream, { mimeType: 'video/webm' })` без проверки `MediaRecorder.isTypeSupported`, без оценки времени/размера, без отмены и без сохранения аудио.
6. **Дефект локализации в `timeline.js`**:
   - В строке 388 вызывается несуществующая функция `T(...)` вместо локальной `label(...)`, что при подтверждении очистки трека способно вызвать `ReferenceError`.

---

## 2. Целевая архитектура Video Studio 2.0

### 2.1. Разделение качества: Preview / High Quality / Original Resolution

- **Preview (Interactive)**:
  - Максимальная сторона до 480–720 px (адаптивно к памяти устройства / `navigator.deviceMemory`).
  - Используется при скраббинге, воспроизведении и настройке ключевых кадров.
- **High Quality**:
  - До 1280 px по большей стороне (или 1080p) с пошаговой асинхронной обработкой.
- **Original Resolution (Export)**:
  - Использует исходные размеры видео или холста (`videoWidth × videoHeight` / `sourceCanvas.width × sourceCanvas.height`).
  - **Ключевое правило**: полноразмерные кадры **не хранятся в массиве `frames`**. Хранится только источник (`File`/`Blob` видео или один буфер текущего изображения) и кэш уменьшенных превью-кадров.

### 2.2. Потоковая последовательная обработка кадров

Для экспорта в полном разрешении:
1. Открывается `<video>` (или `VideoDecoder` при поддержке WebCodecs) с исходным `Blob` (или используется исходный кадр документа).
2. Для каждого индекса `i` от `0` до `totalFrames - 1`:
   - Вычисляется время `t = i / fps` и декодируется ровно один кадр в offscreen-canvas полного разрешения;
   - Вычисляются интерполированные параметры для кадра `i` через `evalTracks(tracks, i)`;
   - Кадр передаётся по `Transferable` (`ArrayBuffer`) в Web Worker (`worker.js` или выделенный видео-воркер);
   - Готовый буфер отрисовывается на экспортный `Canvas` / передаётся в `VideoEncoder` (WebCodecs) или `MediaRecorder` (`requestFrame()` через `CanvasCaptureMediaStreamTrack`);
   - Временный `ArrayBuffer` освобождается до перехода к кадру `i + 1`.
3. Поддерживаются `AbortController` / флаг отмены, точный прогресс-бар (`i / totalFrames`), оценка оставшегося времени (EMA по времени рендера кадра) и корректная очистка ресурсов в `finally`.

### 2.3. Какие параметры можно анимировать честно

Аудит `docs/app/algorithms.js` и `docs/app/app.js` показывает, что корректно и без разрывов между кадрами интерполируются:
- Числовые параметры эффектов (`type === 'range' | 'int'`).
- Непрозрачность шага (`step.opacity`, диапазон `0..1`).
- Глобальный тон (`state.tint.opacity`, если `state.tint.enabled`).

**Архитектурное ограничение**:
- `step.blend` (строковый enum: `normal`, `multiply`, `screen`, `overlay`, `soft_light`, `difference`) **не интерполируется** непрерывно — его можно переключать только ступенчато (hold-keyframe) или не включать в непрерывную кривую.
- Параметры `transform` (обрезка, поворот, перспектива) применяются к геометрии источника до Pipeline; их анимация требует пересчёта геометрии источника на каждом кадре, поэтому в 2.7 они рассматриваются только после стабилизации потокового декодера.

### 2.4. Кодеки браузера и аудиодорожка

- **Проверка кодеков**:
  - Перед показом доступных форматов экспорта выполняется реальная проверка `MediaRecorder.isTypeSupported(...)` для списка кандидатов:
    - `video/webm;codecs=vp9`
    - `video/webm;codecs=vp8`
    - `video/webm`
    - `video/mp4;codecs=avc1.42E01E` / `video/mp4` (показывается **только** если браузер реально вернул `true`).
  - Дополнительно проверяется наличие `typeof VideoEncoder !== 'undefined'` (WebCodecs) для точной покадровой кодировки без зависимости от `setTimeout`.
- **Аудиодорожка**:
  - Надёжное сохранение аудио возможно только при наличии исходного видеофайла и поддержке `video.captureStream()` / `AudioContext.createMediaElementSource` в реальном времени или через демультиплексор. Если браузер или режим (например, покадровый оффлайн-рендер быстрее/медленнее реального времени) не позволяет синхронизировать аудио без рассинхронизации, интерфейс обязан честно сообщать «Без звука», не имитируя поддержку.

### 2.5. Схема сериализации в `.dstudio` (`manifest.json` v2)

Чтобы сохранить 100% обратную совместимость со старыми проектами и настольной версией (`ditherstudio/core/project.py`), настройки таймлайна сохраняются в необязательном поле `timeline` внутри `manifest.json`:

```json
{
  "timeline": {
    "version": 1,
    "fps": 12,
    "maxSec": 4,
    "loop": true,
    "quality": "preview",
    "tracks": {
      "step_uid:amount": [
        { "frame": 0, "value": 0.2, "easing": "linear" },
        { "frame": 24, "value": 0.9, "easing": "ease_in_out" }
      ]
    }
  }
}
```

## 3. Статус реализации: Этап B1 (выполнено) и план на Этап B2

### Выполнено в B1
- Интеграция `timeline` v1 в `.dstudio` (`project.js`, `pro.js`) с ремаппингом `uidMap`, автосейвом/восстановлением и сохранением `step.uid` при Undo/Redo (`app.js`).
- Неразрушающее вычисление состояния кадра `evaluateStateAtFrame(pipeline, trackMap, frameIdx, A, tint)` для параметров эффектов, `step.opacity` и `tint.opacity` с применением `globalMask` и `DS_TINT`.
- Интерфейс Timeline (`timeline.js`, `modules.css`): линейка секунд/кадров, несколько дорожек, перетаскивание/дублирование/удаление ключевых кадров, 5 режимов интерполяции (включая `hold`), покадровая навигация, Stop и воспроизведение на `requestAnimationFrame`.
- Автотесты `tests/web/timeline.test.cjs` (7/7 PASS).

### Выполнено в B2 (Streaming Video Engine & High Quality Export)
- **Потоковая архитектура (`timeline.js`)**:
  - Убрано хранение массива полноразмерных кадров `frames = []` в RAM; вместо этого хранится дескриптор источника (`image` или `video` с `Blob URL`) и ограниченный LRU-кэш превью (`createFrameCache`: до 24 записей / 48 МБ, с вызовом `bitmap.close()` при вытеснении).
  - Реализованы 3 режима качества предпросмотра (`preview`: 360 px, `high`: 960 px, `original`: исходное разрешение без искусственного лимита) и пресеты разрешения экспорта (`original`, `1080p`, `720p`) с сохранением пропорций.
  - Добавлена оценка памяти (`assessVideoMemory` с мягким учётом `navigator.deviceMemory` и предупреждениями для 4K) и приблизительная оценка размера/времени экспорта (`estimateExportStats`).
- **Worker-рендер и отмена (`worker.js`, `timeline.js`)**:
  - `worker.js` подключил `tint.js` и обработчик `render-frame` с передачей `ArrayBuffer` по Transferable и отбрасыванием устаревших `id` (`dropped`).
  - В `timeline.js` предусмотрен автоматический fallback на синхронный рендер при недоступности или ошибке Worker.
- **Потоковый экспорт и аудио**:
  - Покадровый экспорт через `canvas.captureStream(0)` + `videoTrack.requestFrame()` (с fallback на `captureStream(fps)`) и `MediaRecorder` с выбором доступного кодека из `probeCodecs()`, живым прогрессом, ETA и кнопкой отмены (`#tlCancelExport`).
  - Аудио: честно не включается (пометка «без звука (покадровый рендер)»), так как покадровый оффлайн-рендер не синхронизируется с realtime-аудиопотоком без демультиплексора/муксера.

### Выполнено в B2.1 (Validation, Stress Testing & Hardening)
- **Исправлены обнаруженные дефекты**:
  - `resolveExportDimensions()` больше не отбрасывает 1 пиксель по битовой маске `& ~1`, если исходник меньше пресета (`scale >= 1`, например `900×675` в `720p` остаётся `900×675`). Зафиксирована семантика `1080p`/`720p`: вписывание в ограничивающий прямоугольник (`1920×1080` / `1280×720` с поворотом для портрета `9:16`, без апскейла и растяжения).
  - `dlg.onclose` теперь вызывает `clearSource()` (пауза, снятие `src`, `video.load()`, `URL.revokeObjectURL`), предотвращая утечку `Blob URL` и декодера при закрытии диалога.
  - При переходе в fallback (`workerDisabled = true`) интерфейс явно сообщает об ограничении в строке информации (`Worker недоступен: рендер в основном потоке`).
- **Подтверждённые видеотесты и бенчмарки (Microsoft Edge / Google Chrome, Worker активен)**:
  - Проверены 5 реальных видео: A (`640×480` 5 с 24 fps с аудио), B (`1080p` 10 с 30 fps), C (`4K 3840×2160` 5 с 24 fps), D (`1080p` 30 с 30 fps), E (`1080p` 60 с 30 fps, ограничено `maxSec = 30` в UI → 900 кадров).
  - 4K рендер по режимам: `Preview` (`360×203`) — `72,8 мс`; `High Quality` (`960×540`) — `132,0 мс`; `Original Resolution` (`3840×2160`) — `440,2 мс`.
  - Стресс-тест памяти (A→E + 4K + 3 открытия/закрытия + отмена + экспорт): `59 МБ used / 61 МБ total` JS Heap.
  - Экспорт A (`640×480`, 2 с, 24 fps, keyframe `0 → 1`) проверен независимо через `ffprobe`/`ffmpeg`: `matroska,webm` (`vp9`, `640×480`), первый и последний кадры различаются.

### Выполнено в C3.1 (Illustration Video Integration & Cache Validation)
- **Инвалидация и очистка кэшей (`algorithms.js`, `worker.js`, `timeline.js`)**:
  - `lumaSignature()` переведена с 64-точечной выборки на полный 64-битный хеш по всем пикселям `luma` (`Uint32Array`) — исключены коллизии при локальных изменениях или смене кадра видео.
  - Добавлены `DSA.clearAlgorithmCaches()` и `DSA.getAlgorithmCacheStats()`; очистка вызывается в `worker.js` по `'clear-cache'` и в `timeline.js` при `clearSource()` / закрытии диалога Video Studio.
- **Видеоэкспорт C3 и 4K проверка (Microsoft Edge / Google Chrome, `ffprobe`/`ffmpeg`)**:
  - Проверен реальный экспорт `1920×1080` VP9 WebM (12 fps, 3 с = 36 кадров) с анимацией ключевых кадров для всех 5 эффектов C3 (`pen_ink`, `crosshatching`, `graphite`, `charcoal`, `lithography`) и 3-шаговой комбинации (`pen_ink + halftone.am + print.paper`): все кадры валидны (`firstOk`/`midOk`/`lastOk`), анимация подтверждена попиксельно, утечек Undo нет.
  - 4K рендер (`illustration.graphite`): Edge — `Preview` `192,6 мс`, `High Quality` `372,8 мс`, `Original` `2999,8 мс`; Chrome — `Preview` `190,0 мс`, `High Quality` `357,9 мс`, `Original` `3018,5 мс`.
  - 5 циклов смены источников + закрытие Video Studio обнуляют `strokeFieldCache` и `paperFieldCache` без ошибок.

### Выполнено в C4 (Motion Design Studio: Procedural Engine & Advanced Control)
- **Procedural Motion Engine (`docs/app/motion.js`, `docs/app/timeline.js`)**:
  - Реализованы 8 детерминированных процедурных типов движения (`sine`, `triangle` с асимметрией, `sawtooth` с направлением, `pulse` с шириной импульса, `bounce` с затуханием, `smooth_noise`, `stepped_random`, `hold`).
  - Реализованы 5 режимов сочетания с ключевыми кадрами (`replace`, `add`, `multiply`, `modulate`, `override`) с последующим `clamp` и сохранением базового `Pipeline` без лишних записей Undo.
  - Добавлены 6 типов огибающих (`none`, `fade_in`, `fade_out`, `fade_in_out`, `hold`, `adsr`), 5 режимов повторения (`once`, `loop`, `ping_pong`, `repeat_delay`, `infinite`), кривые `cubic_bezier` и аналитический `spring`, ручная BPM-сетка с привязкой `snapFrameToBpm()` и 17 Motion Presets (`MOTION_PRESETS`).
- **Сериализация `.dstudio` и UI (`docs/app/project.js`, `docs/app/timeline.js`, `docs/app/modules.css`)**:
  - Расширен `normalizeTimeline` необязательными полями `procedural`, `bpm`, `bezier`, `spring` с полной обратной совместимостью со старыми проектами.
  - В диалоге Timeline добавлены панель процедурного движения, огибающих, BPM, предпросмотр кривой Безье и бейджи дорожек (`KF` / `PROC` / `KF+PROC`).
- **QA и браузерная проверка (Microsoft Edge и Google Chrome)**:
  - Evaluator на 1–20 дорожках в браузере: `0,021–0,050 мс/кадр`.
  - Адаптивность на `1440×900`, `1366×768`, `1024×768`, `390×844`: 0 переполнений и 0 JS-ошибок.
  - Проверен реальный VP9 WebM экспорт (`proc_sine_loop`, `kf_plus_modulate`, `preset_ui_ink_flow`, 3-шаговый `combo3_c4_multi`) + индивидуальный 1080p-экспорт оставшихся C3-эффектов в Chrome (`graphite`, `charcoal`, `lithography`) с подтверждением `ffprobe`/`ffmpeg`.
  - Автотесты `tests/web/motion.test.cjs` (**9/9 PASS**) и `tests/web/timeline.test.cjs` (**11/11 PASS**).

### Выполнено в C4.1 (Motion Engine Hardening & High Resolution Export)
- **Семантика режимов смешивания и защита от крайних значений (`motion.js`, `timeline.js`)**:
  - Устранена нечёткость `replace` vs `override`: поддержан массив процедурных слоёв на одном параметре (`procedural[key]`), где `replace` заменяет `keyframes` для последующих модификаторов (`add`, `multiply`, `modulate`), а последний активный `override` имеет абсолютный приоритет над всеми слоями и `keyframes`.
  - Разграничена математика `loop` (циклический сброс внутри `[0, dur]`) и `infinite` (непрерывное время для бесконечного развития шума и периодических волн).
  - Добавлена защита `Number.isFinite()` в `mapLoopTime()` и `evalCubicBezier()` (исключён `NaN` при `Infinity`/`NaN`), усилена точность `evalCubicBezier` (12 итераций Ньютона + бисекция до `1e-6`), добавлена оптимизация пропуска пустых дорожек в `evaluateStateAtFrame()`.
- **High Resolution Export и бенчмарк (Microsoft Edge и Google Chrome, `ffprobe`/`ffmpeg`)**:
  - В Microsoft Edge пройдены все 10 сценариев на `1920×1080` (24 FPS, 47–48 кадров, `7,3–79,9 с`) и 4K (`3840×2160`, 24 FPS, `13,52 с`); в Google Chrome пройдены 4 контрольных `1080p` + 4K (`11,72 с`) и отмена экспорта.
  - Масштабирование evaluator на 1–50 дорожках в браузере: Edge `0,020–0,064 мс/кадр`, Chrome `0,028–0,095 мс/кадр`.
  - Автотесты `tests/web/motion.test.cjs` расширены до **14/14 PASS** (контрольные точки, Spring underdamped/critical/overdamped, произвольный/обратный порядок кадров, 50 дорожек, устойчивость к некорректным полям `.dstudio`).

### Выполнено в C4.2 (Multi-Layer Motion Tracks & Timeline UX)
- **Многослойное управление в UI (`timeline.js`, `motion.js`, `modules.css`)**:
  - Добавлены чистые API-хелперы `getProcLayers`, `addProcLayer`, `duplicateProcLayer`, `removeProcLayer`, `moveProcLayer`, `resetProcLayer` с защитным лимитом `MAX_LAYERS_PER_PARAM = 32` и необязательным именем слоя `name`.
  - В панели Timeline реализована иерархия групп параметров со сворачиванием/разворачиванием (`Keyframes` + `Procedural Layer 1..N` в строгом порядке вычисления), бейджами (`KF`, `PROC×N`, `OVERRIDE`) и цветовой индикацией выключенных (`is-disabled`) и приоритетных (`is-override`) слоёв.
  - Добавлены кнопки `+ Слой`, `Дубл.`, `↑`/`↓`, `Сброс`, `Удалить` (не затрагивает Keyframes и соседние слои), а также два режима `Motion Presets`: «К слою» (`#tlApplyPreset`) и «+ Как слой» (`#tlAddPresetLayer`).
- **QA и браузерная проверка (Edge и Chrome)**:
  - Проверка UI-операций, сворачивания/разворачивания и 4 разрешений (`1440×900`, `1366×768`, `1024×768`, `390×844`): 0 переполнений и 0 JS-ошибок.
  - Evaluator на 1–50 слоях на одном параметре: `0,009–0,012 мс/кадр` в Edge.
  - Экспорт 1080p (48 к., `3layers_kf_override` и `preset_plus_layer`) + короткий 4K (`3840×2160`, 23 к., 2 слоя) и отмена проверены через `ffprobe`/`ffmpeg`; `tests/web/motion.test.cjs` (**16/16 PASS**).

### Выполнено в C6 (Audio & Video Integration)
- **Архитектура звука и контейнера (`audio.js`, `webm-muxer.js`, `timeline.js`)**:
  - Контейнерная инспекция заголовков MP4 (`mp4a`/AAC, `Opus`, `.mp3`) и WebM (`A_OPUS`, `A_VORBIS`, `A_AAC`), декодирование в `AudioContext`, компактная пиковая waveform (`<= 512` бинов).
  - Синхронизированный A/V предпросмотр (`AudioContext` + `AudioBufferSourceNode` + `GainNode`), управление `Mute`, громкостью, `offsetSec`, `trimStart`/`trimEnd`, `Fade In`/`Fade Out`, а также трек `__audio:gain` в Keyframes / Motion Engine.
  - Timestamp-driven экспорт **WebM (`VP9` + `Opus` 48 кГц)** через `VideoEncoder` + `AudioEncoder` + `DSA_WEBM_MUXER` с backpressure (`encodeQueueSize`) и освобождением `VideoFrame`/`AudioData`, плюс безопасный `MediaRecorder` fallback без звука.
  - Сериализация `timeline.audio` в `.dstudio` (с подсказкой перепривязки исходного медиафайла и проверкой несовпадения имени/размера) и независимая FFmpeg-проверка фикстур в Chrome и Edge.
- **C6.1 Hardening (Long-Form & Muxer)**:
  - Исправлен интерливинг кластеров в `webm-muxer.js` (монотонные `Cluster` Timecodes при длинных роликах, поддержка 8-байтовых VINT и `OpusHead` от `AudioEncoder.decoderConfig`), добавлена оценка памяти PCM (`estimateAudioMemoryBytes`) и лимит длительности `tlMaxSec` до `180 с`.
  - Подтверждён 60-секундный `1080p` (`VP9` + `Opus`, `3001` аудиопакет) и короткий `4K` (`3840×2160`) A/V-экспорт в Chrome и Edge с воспроизведением в `<video>` и максимальной ошибкой синхронизации `7.0 мс` по импульсам (`0.5s`, `30.0s`, `59.2s`).

### Остаётся в планах
- Необязательный контейнерный muxer MP4 (`avc1` + `mp4a`) при наличии полной браузерной поддержки `AudioEncoder` для AAC.
- Сквозное тестирование сверхдлинных (5+ мин) 4K-источников на маломощных устройствах.
