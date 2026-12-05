# Dither Studio

[![CI](https://github.com/DmitryLeLeE/dither-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/DmitryLeLeE/dither-studio/actions/workflows/ci.yml)

**Фото — в пиксель-арт, газетный оттиск и глитч.** Студия дизеринга в двух независимых сборках:
**веб-приложение 2.5.0** открывается в браузере и ничего не устанавливает, **Windows-сборка 1.1.0**
(пакет `ditherstudio` 2.0.0) — нативное приложение на Python/NumPy с JIT-ускорением Numba
и интерфейсом PySide6, GPU не нужен.
Версии нумеруются независимо: 2.5.0 — веб-релиз, у настольной сборки свой цикл.

- **Веб 2.5.0** — 49 эффектов, 53 пресета и 28 палитр, маски и слои, инструменты кадра, `.dstudio`-проекты, пакетная обработка,
  экспорт PNG/TIFF/SVG/PDF; картинка не покидает браузер.
- **Windows 1.1.0** — 32 эффекта, 20 пресетов; палитры — 13, офлайн, EXIF с нормализацией
  ориентации, CLI и пакетный режим; ZIP и установщик без Python.

**Открыть:** [веб-версия](https://dmitrylelee.github.io/dither-studio/app/) ·
[страница продукта](https://dmitrylelee.github.io/dither-studio/launch/) ·
[Windows 1.1.0](https://github.com/DmitryLeLeE/dither-studio/releases/tag/v1.1.0) ·
[обратная связь](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose)

![Dither Studio: студия дизеринга для браузера и Windows — 49 эффектов, 53 пресета](marketing/launch/press-kit/social-preview/card-1200x630.png)

## Скачать

| Версия | Что это | Ссылка |
|---|---|---|
| **Web 2.5.0** | работает в браузере, без установки | <https://dmitrylelee.github.io/dither-studio/app/> |
| **Windows 1.1.0 · ZIP** | портативная сборка, Python не нужен | <https://github.com/DmitryLeLeE/dither-studio/releases/download/v1.1.0/DitherStudio-1.1.0-win64.zip> |
| **Windows 1.1.0 · установщик** | `DitherStudio-1.1.0-setup.exe`, Inno Setup | <https://github.com/DmitryLeLeE/dither-studio/releases/download/v1.1.0/DitherStudio-1.1.0-setup.exe> |
| Все релизы и SHA256 | история версий, контрольные суммы | <https://github.com/DmitryLeLeE/dither-studio/releases> |

Ссылки на настольную сборку ведут на конкретный тег `v1.1.0`: веб-релизы (`v2.0.0`, `v2.5.0`)
выходят без прикреплённых файлов, поэтому `latest` может указывать на релиз без ZIP и установщика.

![Веб-версия: библиотека эффектов, холст и инспектор шага](marketing/launch/assets/ui/app-main-ru.webp)

## Что внутри

- **49 эффектов в восьми категориях**: дизеринг (9 ядер диффузии ошибки, Байер 2×2…16×16, blue-noise,
  порог, случайный), растры (AM с формой точки, CMYK, Riso, FM, радиальный), узоры (печать символами,
  штриховка, мурэ), печать (стипплинг, ксилография, гравировка, многокрасочная ризография, фактура
  бумаги, растекание краски), ретро (CRT, VHS, плёнка, дуотон, пикселизация), глитч (slice, датамош,
  сортировка, JPEG-повреждение), цвет (кривые, карта градиента, выборочный HSL) и искажение.
- **53 пресета и 28 палитр**: от 1-Bit Ink и Newsprint до Portra 400, VHS и Thermal Camera; импорт
  `.gpl`/hex, свои палитры по именам.
- **Конвейер как в студии**: шаги включаются и переставляются, у каждого — непрозрачность и один из
  шести режимов смешивания; кэш префикса пересчитывает только изменившийся шаг.
- **Маски**: прямоугольник, эллипс, лассо, мягкий край, инверсия; библиотека масок, одна маска на
  несколько шагов, маска холста.
- **Проекты `.dstudio`** — ZIP с изображением, конвейером и масками; автосохранение раз в 30 с,
  восстановление после сбоя, починка повреждённых проектов с отчётом.
- **Пакетная обработка**: папка или список файлов → ZIP с результатами и CSV-отчётом.
- **Экспорт**: PNG 8 бит и 16-битный контейнер, TIFF 8/16, BMP, JPEG, WebP, SVG (контуры, пиксели,
  фигуры), PDF на странице с размером из DPI, цветоделение CMYK/RGB пластинами с отчётом о покрытии
  краски и TAC.
- **Сравнение** «до/после»: ползунок-разделитель, режим разницы со статистикой, режим мигания.
- **Видео**: ключевые кадры параметра на таймлайне, экспорт WebM до 15 с, 2–30 fps, без звука.
- **Локально и без аккаунта**: рендер в Web Worker, на сервер ничего не уходит, аналитики нет.

| До и после | Windows-сборка 1.1.0 |
|---|---|
| ![Сравнение оригинала и результата](marketing/launch/assets/ui/app-compare-ru.webp) | ![Нативное окно Windows-сборки](marketing/launch/assets/ui/windows-app.webp) |

## Веб и Windows

| | Веб 2.5.0 | Windows 1.1.0 |
|---|---|---|
| Установка | не нужна | ZIP или установщик |
| Эффекты и пресеты | 49 и 53 | 32 и 20 |
| Палитры | 28 | 13 |
| Работа офлайн | после загрузки страницы | полностью |
| EXIF | только `Orientation=1` | копируется с нормализацией |
| Интерфейс | браузер, RU/EN на лету | PySide6, RU/EN после перезапуска |
| Дополнительно | SVG, PDF, пластины, 16-bit-контейнер | CLI, пакетный режим, 16-bit PNG/TIFF из float32-обработки |

## Быстрый старт

Веб-версия — просто открыть <https://dmitrylelee.github.io/dither-studio/app/>. Windows-сборке Python
не нужен: распакуйте ZIP целиком и запустите `DitherStudio.exe`.

Из исходников (Windows 10/11, Python 3.11; зависимости ставятся только в локальное окружение):

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
.\run.bat
```

Сборка портативной версии — `tools\build_exe.ps1` (PyInstaller), установщик — `tools\build_installer.ps1`
(Inno Setup 6). Подробности: [PACKAGING.md](PACKAGING.md).

## CLI

```powershell
.\.venv\Scripts\python.exe -m ditherstudio effects
.\.venv\Scripts\python.exe -m ditherstudio render -i photo.jpg -o out.png --preset gameboy_camera
.\.venv\Scripts\python.exe -m ditherstudio batch -i C:\Photos -o C:\Out --preset newsprint
.\.venv\Scripts\python.exe -m ditherstudio svg -i photo.jpg -o art.svg --method pixel
```

Без `--overwrite` CLI и GUI не перезаписывают файл.

## Ограничения

- **Движок 8-битный.** 16-битные PNG/TIFF — контейнер: значения расширяются как `v × 257`, новой
  точности не появляется; импорт 16-битных файлов приводится к 8 битам.
- **EXIF в вебе** — только метка ориентации (`Orientation=1`); остальные поля не копируются.
  Windows-сборка копирует метаданные с нормализацией ориентации.
- **PDF** — одна страница с размером из DPI, не PDF/X; меток обрезки нет. Цветоделение — арифметика
  UCR/GCR, а не цветопроба с ICC.
- **Установщик не подписан** и на чистой Windows не проверялся — SmartScreen может предупредить;
  портативный ZIP надёжнее.
- **Нативной сборки для Linux и macOS нет**: только Windows 10/11 x64. Веб-версия работает в любом
  современном браузере.

## Документация

- [ARCHITECTURE.md](ARCHITECTURE.md) — архитектура и потоки данных.
- [ALGORITHMS.md](ALGORITHMS.md) — математика эффектов и параметры.
- [docs/EFFECTS.md](docs/EFFECTS.md) — справочник эффектов, генерируется из кода.
- [USER_GUIDE.md](USER_GUIDE.md) — как пользоваться программой.
- [WEB.md](WEB.md) — браузерная версия: архитектура, паритет, ограничения.
- [TESTING.md](TESTING.md) — тесты, edge cases, регрессии, бенчмарки.
- [PACKAGING.md](PACKAGING.md) — сборка `.exe` и установщика.
- [CHANGELOG.md](CHANGELOG.md) · [ROADMAP.md](docs/project/ROADMAP.md) · [PROJECT_STATUS.md](PROJECT_STATUS.md).
- [marketing/launch/](marketing/launch/) — пакет запуска (страница, пресс-кит, видео, тексты), состояние
  материалов — [STATUS.md](marketing/launch/STATUS.md).

## Лицензия

Проприетарный проект Дмитрия Папилина, все права защищены. Исходный код открыт: его можно читать,
изучать и собирать для личной оценки, а приложение — использовать для своих изображений и проектов.
Распространение, продажа, включение в коммерческий продукт и форк под тем же именем требуют
письменного разрешения. Проект **не** является open source; полный текст — [LICENSE.txt](LICENSE.txt).

## Обратная связь

- Ошибка, идея или замечание по интерфейсу — [форма обратной связи](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose).
- Свободные вопросы и показ работ — [Discussions](https://github.com/DmitryLeLeE/dither-studio/discussions).
- Как устроен сбор и разбор обратной связи — [FEEDBACK_TRACKER.md](marketing/launch/FEEDBACK_TRACKER.md).
