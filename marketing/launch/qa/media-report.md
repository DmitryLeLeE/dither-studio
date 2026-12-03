# QA медиа

- Файлов: 69
- ffprobe: есть; ffmpeg: есть
- Итог: **WARN** (PASS=359, WARN=28, FAIL=0)

## cover-9x16.png (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 1080x1920, RGB, PNG |
| PASS | габариты | 1080x1920 = 2.07 Мпикс |
| PASS | яркость | min=0.0 mean=63.1 max=255.0 (разброс 255.0) |

## dither-studio-demo-15s.mp4 (video) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | открывается | ffprobe разобрал контейнер |
| PASS | контейнер | mov,mp4,m4a,3gp,3g2,mj2 |
| PASS | видеокодек | h264 |
| PASS | аудиокодек | aac 48000 Гц |
| PASS | pixel format | yuv420p |
| PASS | чётность | 1080x1920 |
| PASS | fps | 30.000 |
| PASS | длительность | 15.00 с |
| PASS | битрейт | 5.86 Мбит/с |
| PASS | соотношение | 1080x1920 ≈ 9:16 (DAR ?) |
| PASS | blackdetect | чёрных вставок от 0.25 с нет |
| WARN | freezedetect | статика ≥2 с: 0.00 с |
| PASS | громкость | средняя -21.4 dB, пик -9.7 dB |
| PASS | кадры | 2 шт. в marketing\launch\qa\media-frames |

## dither-studio-demo-9x16.mp4 (video) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | открывается | ffprobe разобрал контейнер |
| PASS | контейнер | mov,mp4,m4a,3gp,3g2,mj2 |
| PASS | видеокодек | h264 |
| PASS | аудиокодек | aac 48000 Гц |
| PASS | pixel format | yuv420p |
| PASS | чётность | 1080x1920 |
| PASS | fps | 30.000 |
| PASS | длительность | 36.40 с |
| PASS | битрейт | 3.16 Мбит/с |
| PASS | соотношение | 1080x1920 ≈ 9:16 (DAR ?) |
| PASS | blackdetect | чёрных вставок от 0.25 с нет |
| WARN | freezedetect | статика ≥2 с: 2.03 с, 3.00 с, 2.13 с, 3.47 с, 0.00 с |
| PASS | громкость | средняя -20.3 dB, пик -9.7 dB |
| PASS | кадры | 2 шт. в marketing\launch\qa\media-frames |

## 01-hook.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 540x960, RGB, PNG |
| PASS | габариты | 540x960 = 0.52 Мпикс |
| WARN | размер | сторона 540 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=67.5 max=255.0 (разброс 255.0) |

## 02-app.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 540x960, RGB, PNG |
| PASS | габариты | 540x960 = 0.52 Мпикс |
| WARN | размер | сторона 540 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=85.7 max=255.0 (разброс 255.0) |

## 03-effects.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 540x960, RGB, PNG |
| PASS | габариты | 540x960 = 0.52 Мпикс |
| WARN | размер | сторона 540 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=190.8 max=255.0 (разброс 255.0) |

## 04-controls.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 540x960, RGB, PNG |
| PASS | габариты | 540x960 = 0.52 Мпикс |
| WARN | размер | сторона 540 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=83.3 max=255.0 (разброс 255.0) |

## 05-compare.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 540x960, RGB, PNG |
| PASS | габариты | 540x960 = 0.52 Мпикс |
| WARN | размер | сторона 540 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=94.7 max=248.0 (разброс 248.0) |

## 06-export.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 540x960, RGB, PNG |
| PASS | габариты | 540x960 = 0.52 Мпикс |
| WARN | размер | сторона 540 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=119.7 max=255.0 (разброс 255.0) |

## 07-cta.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 540x960, RGB, PNG |
| PASS | габариты | 540x960 = 0.52 Мпикс |
| WARN | размер | сторона 540 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=37.5 max=255.0 (разброс 255.0) |

## 08-end.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 540x960, RGB, PNG |
| PASS | габариты | 540x960 = 0.52 Мпикс |
| WARN | размер | сторона 540 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=37.5 max=255.0 (разброс 255.0) |

## subtitles-15s.ru.srt (subtitles) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | кодировка | utf-8-sig |
| PASS | субтитры | 5 реплик |
| PASS | монотонность | реплики идут по времени без наложений |
| PASS | строки | не больше 2 строк в реплике |
| PASS | длина строки | ≤ 42 символов |

## subtitles-15s.srt (subtitles) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | кодировка | utf-8-sig |
| PASS | субтитры | 5 реплик |
| PASS | монотонность | реплики идут по времени без наложений |
| PASS | строки | не больше 2 строк в реплике |
| PASS | длина строки | ≤ 42 символов |

## subtitles.ru.srt (subtitles) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | кодировка | utf-8-sig |
| PASS | субтитры | 8 реплик |
| PASS | монотонность | реплики идут по времени без наложений |
| PASS | строки | не больше 2 строк в реплике |
| WARN | длина строки | > 42 символов: реплика 2: 48 символов; реплика 3: 45 символов; реплика 7: 43 символов |

## subtitles.srt (subtitles) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | кодировка | utf-8-sig |
| PASS | субтитры | 8 реплик |
| PASS | монотонность | реплики идут по времени без наложений |
| PASS | строки | не больше 2 строк в реплике |
| WARN | длина строки | > 42 символов: реплика 2: 47 символов; реплика 3: 50 символов |

## classic-dithering.gif (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | gif по magic, расширение .gif |
| PASS | verify() | структура файла целая |
| PASS | load() | 720x596, P, GIF |
| PASS | габариты | 720x596 = 0.43 Мпикс |
| WARN | размер | сторона 596 px < 600 px — для релиза мелко |
| PASS | яркость | min=3.0 mean=123.4 max=254.0 (разброс 251.0) |

## creative-workflow.gif (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | gif по magic, расширение .gif |
| PASS | verify() | структура файла целая |
| PASS | load() | 720x596, P, GIF |
| PASS | габариты | 720x596 = 0.43 Мпикс |
| WARN | размер | сторона 596 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=90.2 max=255.0 (разброс 255.0) |

## effects-comparison.gif (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | gif по magic, расширение .gif |
| PASS | verify() | структура файла целая |
| PASS | load() | 720x596, P, GIF |
| PASS | габариты | 720x596 = 0.43 Мпикс |
| WARN | размер | сторона 596 px < 600 px — для релиза мелко |
| PASS | яркость | min=20.0 mean=58.9 max=204.0 (разброс 184.0) |

## presets-flicker.gif (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | gif по magic, расширение .gif |
| PASS | verify() | структура файла целая |
| PASS | load() | 720x596, P, GIF |
| PASS | габариты | 720x596 = 0.43 Мпикс |
| WARN | размер | сторона 596 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=69.3 max=255.0 (разброс 255.0) |

## dithering-floyd.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 720x596, RGB, PNG |
| PASS | габариты | 720x596 = 0.43 Мпикс |
| WARN | размер | сторона 596 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=123.7 max=255.0 (разброс 255.0) |

## effects-riso.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 720x596, RGB, PNG |
| PASS | габариты | 720x596 = 0.43 Мпикс |
| WARN | размер | сторона 596 px < 600 px — для релиза мелко |
| PASS | яркость | min=19.0 mean=58.4 max=239.0 (разброс 220.0) |

## presets-onebit.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 720x596, RGB, PNG |
| PASS | габариты | 720x596 = 0.43 Мпикс |
| WARN | размер | сторона 596 px < 600 px — для релиза мелко |
| PASS | яркость | min=11.0 mean=64.6 max=229.0 (разброс 218.0) |

## workflow-final.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 720x596, RGB, PNG |
| PASS | габариты | 720x596 = 0.43 Мпикс |
| WARN | размер | сторона 596 px < 600 px — для релиза мелко |
| PASS | яркость | min=24.0 mean=86.8 max=229.0 (разброс 205.0) |

## hero-amber.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1200x900, RGB, WEBP |
| PASS | габариты | 1200x900 = 1.08 Мпикс |
| PASS | яркость | min=11.0 mean=67.8 max=180.0 (разброс 169.0) |

## hero-chars.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1200x900, RGB, WEBP |
| PASS | габариты | 1200x900 = 1.08 Мпикс |
| PASS | яркость | min=17.0 mean=195.9 max=244.0 (разброс 227.0) |

## hero-crosshatch.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1200x900, RGB, WEBP |
| PASS | габариты | 1200x900 = 1.08 Мпикс |
| PASS | яркость | min=17.0 mean=70.5 max=244.0 (разброс 227.0) |

## facade-after.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1000x750, RGB, WEBP |
| PASS | габариты | 1000x750 = 0.75 Мпикс |
| PASS | яркость | min=11.0 mean=67.8 max=180.0 (разброс 169.0) |

## facade-before.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1000x750, RGB, WEBP |
| PASS | габариты | 1000x750 = 0.75 Мпикс |
| PASS | яркость | min=0.0 mean=92.5 max=215.0 (разброс 215.0) |

## nebula-after.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1000x750, RGB, WEBP |
| PASS | габариты | 1000x750 = 0.75 Мпикс |
| PASS | яркость | min=9.0 mean=37.0 max=156.0 (разброс 147.0) |

## nebula-before.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1000x750, RGB, WEBP |
| PASS | габариты | 1000x750 = 0.75 Мпикс |
| PASS | яркость | min=3.0 mean=61.9 max=255.0 (разброс 252.0) |

## portrait-after.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1000x750, RGB, WEBP |
| PASS | габариты | 1000x750 = 0.75 Мпикс |
| PASS | яркость | min=0.0 mean=130.3 max=255.0 (разброс 255.0) |

## portrait-before.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1000x750, RGB, WEBP |
| PASS | габариты | 1000x750 = 0.75 Мпикс |
| PASS | яркость | min=0.0 mean=133.0 max=255.0 (разброс 255.0) |

## amber_terminal.webp (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 640x480, RGB, WEBP |
| PASS | габариты | 640x480 = 0.31 Мпикс |
| WARN | размер | сторона 480 px < 600 px — для релиза мелко |
| PASS | яркость | min=11.0 mean=67.9 max=180.0 (разброс 169.0) |

## blueprint.webp (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 640x480, RGB, WEBP |
| PASS | габариты | 640x480 = 0.31 Мпикс |
| WARN | размер | сторона 480 px < 600 px — для релиза мелко |
| PASS | яркость | min=23.0 mean=84.5 max=190.0 (разброс 167.0) |

## neon_noir.webp (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 640x480, RGB, WEBP |
| PASS | габариты | 640x480 = 0.31 Мпикс |
| WARN | размер | сторона 480 px < 600 px — для релиза мелко |
| PASS | яркость | min=15.0 mean=54.3 max=145.0 (разброс 130.0) |

## newsprint.webp (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 640x480, RGB, WEBP |
| PASS | габариты | 640x480 = 0.31 Мпикс |
| WARN | размер | сторона 480 px < 600 px — для релиза мелко |
| PASS | яркость | min=20.0 mean=33.3 max=238.0 (разброс 218.0) |

## onebit_ink.webp (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 640x480, RGB, WEBP |
| PASS | габариты | 640x480 = 0.31 Мпикс |
| WARN | размер | сторона 480 px < 600 px — для релиза мелко |
| PASS | яркость | min=0.0 mean=73.5 max=255.0 (разброс 255.0) |

## riso_two_ink.webp (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 640x480, RGB, WEBP |
| PASS | габариты | 640x480 = 0.31 Мпикс |
| WARN | размер | сторона 480 px < 600 px — для релиза мелко |
| PASS | яркость | min=19.0 mean=76.6 max=239.0 (разброс 220.0) |

## chars.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 900x675, RGB, WEBP |
| PASS | габариты | 900x675 = 0.61 Мпикс |
| PASS | яркость | min=17.0 mean=173.0 max=244.0 (разброс 227.0) |

## crosshatch.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 900x675, RGB, WEBP |
| PASS | габариты | 900x675 = 0.61 Мпикс |
| PASS | яркость | min=17.0 mean=119.2 max=244.0 (разброс 227.0) |

## crt.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 900x675, RGB, WEBP |
| PASS | габариты | 900x675 = 0.61 Мпикс |
| PASS | яркость | min=0.0 mean=51.2 max=197.0 (разброс 197.0) |

## duotone.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 900x675, RGB, WEBP |
| PASS | габариты | 900x675 = 0.61 Мпикс |
| PASS | яркость | min=25.0 mean=71.8 max=223.0 (разброс 198.0) |

## error-diffusion.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 900x675, RGB, WEBP |
| PASS | габариты | 900x675 = 0.61 Мпикс |
| PASS | яркость | min=0.0 mean=132.9 max=255.0 (разброс 255.0) |

## halftone-am.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 900x675, RGB, WEBP |
| PASS | габариты | 900x675 = 0.61 Мпикс |
| PASS | яркость | min=17.0 mean=92.9 max=244.0 (разброс 227.0) |

## halftone-cmyk.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 900x675, RGB, WEBP |
| PASS | габариты | 900x675 = 0.61 Мпикс |
| PASS | яркость | min=0.0 mean=28.7 max=255.0 (разброс 255.0) |

## ordered-bayer.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 900x675, RGB, WEBP |
| PASS | габариты | 900x675 = 0.61 Мпикс |
| PASS | яркость | min=0.0 mean=95.8 max=255.0 (разброс 255.0) |

## pixel-sort.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 900x675, RGB, WEBP |
| PASS | габариты | 900x675 = 0.61 Мпикс |
| PASS | яркость | min=2.0 mean=61.9 max=255.0 (разброс 253.0) |

## vhs.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 900x675, RGB, WEBP |
| PASS | габариты | 900x675 = 0.61 Мпикс |
| PASS | яркость | min=0.0 mean=124.5 max=255.0 (разброс 255.0) |

## app-batch-en.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=14.0 mean=109.5 max=255.0 (разброс 241.0) |

## app-batch-ru.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=14.0 mean=109.3 max=255.0 (разброс 241.0) |

## app-compare-en.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=0.0 mean=181.7 max=255.0 (разброс 255.0) |

## app-compare-ru.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=0.0 mean=181.3 max=255.0 (разброс 255.0) |

## app-export-en.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=9.0 mean=144.3 max=255.0 (разброс 246.0) |

## app-export-ru.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=9.0 mean=144.0 max=255.0 (разброс 246.0) |

## app-main-en.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=0.0 mean=178.4 max=255.0 (разброс 255.0) |

## app-main-ru.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=0.0 mean=178.0 max=255.0 (разброс 255.0) |

## app-mask-en.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=2.0 mean=177.6 max=255.0 (разброс 253.0) |

## app-mask-ru.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=3.0 mean=177.0 max=255.0 (разброс 252.0) |

## app-mobile-en.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 780x1688, RGB, WEBP |
| PASS | габариты | 780x1688 = 1.32 Мпикс |
| PASS | яркость | min=18.0 mean=193.4 max=255.0 (разброс 237.0) |

## app-mobile-ru.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 780x1688, RGB, WEBP |
| PASS | габариты | 780x1688 = 1.32 Мпикс |
| PASS | яркость | min=18.0 mean=193.1 max=255.0 (разброс 237.0) |

## app-params-en.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=0.0 mean=178.4 max=255.0 (разброс 255.0) |

## app-params-ru.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=0.0 mean=178.0 max=255.0 (разброс 255.0) |

## app-presets-en.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=0.0 mean=168.3 max=255.0 (разброс 255.0) |

## app-presets-ru.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x1000, RGB, WEBP |
| PASS | габариты | 1600x1000 = 1.60 Мпикс |
| PASS | яркость | min=0.0 mean=168.0 max=255.0 (разброс 255.0) |

## desktop-app.webp (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | webp по magic, расширение .webp |
| PASS | verify() | структура файла целая |
| PASS | load() | 1500x940, RGB, WEBP |
| PASS | габариты | 1500x940 = 1.41 Мпикс |
| PASS | яркость | min=0.0 mean=174.6 max=255.0 (разброс 255.0) |

## avatar-dark-1024.png (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 1024x1024, RGB, PNG |
| PASS | габариты | 1024x1024 = 1.05 Мпикс |
| PASS | яркость | min=24.0 mean=93.2 max=255.0 (разброс 231.0) |

## icon-1024.png (image) — PASS

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 1024x1024, RGBA, PNG |
| PASS | габариты | 1024x1024 = 1.05 Мпикс |
| PASS | яркость | min=0.0 mean=200.2 max=249.0 (разброс 249.0) |

## lockup-dark.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x520, RGB, PNG |
| PASS | габариты | 1600x520 = 0.83 Мпикс |
| WARN | размер | сторона 520 px < 600 px — для релиза мелко |
| PASS | яркость | min=24.0 mean=47.9 max=255.0 (разброс 231.0) |

## lockup-light.png (image) — WARN

| Статус | Проверка | Деталь |
|---|---|---|
| PASS | формат | png по magic, расширение .png |
| PASS | verify() | структура файла целая |
| PASS | load() | 1600x520, RGB, PNG |
| PASS | габариты | 1600x520 = 0.83 Мпикс |
| WARN | размер | сторона 520 px < 600 px — для релиза мелко |
| PASS | яркость | min=24.0 mean=241.4 max=255.0 (разброс 231.0) |

