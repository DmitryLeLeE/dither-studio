<div align="center">

<p><a href="README.md">English</a> | <strong>Русский</strong></p>

<img src="ditherstudio/assets/icon.png" alt="Логотип Dither Studio" width="68" height="68">

# Dither Studio

**Творческая студия обработки изображений: дизеринг, растры, печатная графика, глитч и иллюстрация.**

[![CI](https://github.com/DmitryLeLeE/dither-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/DmitryLeLeE/dither-studio/actions/workflows/ci.yml)
[![Web Release](https://img.shields.io/badge/Web%20Release-2.6.0-d94a7c?style=flat-square)](https://github.com/DmitryLeLeE/dither-studio/releases/tag/web-v2.6.0)
[![Web App](https://img.shields.io/badge/Web%20App-Live%20Online-2b7a78?style=flat-square)](https://dmitrylelee.github.io/dither-studio/app/)
[![Windows Build](https://img.shields.io/badge/Windows%20Build-v1.1.0-3a4a6b?style=flat-square)](https://github.com/DmitryLeLeE/dither-studio/releases/tag/v1.1.0)
[![Browser](https://img.shields.io/badge/Browser-Chrome%20%26%20Edge%20tested-4c6ef5?style=flat-square)](#поддержка-браузеров)
[![License](https://img.shields.io/badge/License-Proprietary-5f5560?style=flat-square)](LICENSE.txt)

[Открыть веб-приложение](https://dmitrylelee.github.io/dither-studio/app/) ·
[Страница продукта](https://dmitrylelee.github.io/dither-studio/launch/ru/) ·
[Web Release 2.6.0](https://github.com/DmitryLeLeE/dither-studio/releases/tag/web-v2.6.0) ·
[Windows 1.1.0](https://github.com/DmitryLeLeE/dither-studio/releases/tag/v1.1.0)

<br>

<img src="docs/launch/screenshots/01-main-workspace.png" alt="Основное рабочее пространство Dither Studio Web 2.6.0" width="900">

*Неразрушающий конвейер эффектов, рендер в Web Worker, маски кистью и экспорт для печати — локально прямо в браузере.*

</div>

---

## Что такое Dither Studio

Dither Studio превращает фотографии, иллюстрации и видеокадры в пиксель-арт, полиграфические растры, ризографию, гравюру, CRT/VHS-кадры и глитч-композиции. Каждый шаг конвейера неразрушающий: его можно переставлять, смешивать и ограничивать масками.

Проект развивается в **двух независимых ветках релизов**:

- **Dither Studio Web (`2.6.0`, тег `web-v2.6.0`)** — статическое веб-приложение с локальным рендером в Web Worker. Изображения не покидают устройство; регистрация и установка не требуются.
- **Dither Studio для Windows (`1.1.0`, тег `v1.1.0`)** — нативное настольное приложение на Python, NumPy, Numba CPU JIT и PySide6 (GPU не требуется).

## Главные особенности

- **63 эффекта в 9 категориях** — диффузия ошибки и упорядоченный дизеринг, AM/FM/CMYK/кольцевые и многослойные растры, шелкография, офорт, линогравюра, высокая печать, перо и тушь, уголь, литография, CRT/VHS, глитч, цветокоррекция и искажения.
- **99 пресетов и 28 палитр** — от 1-Bit Ink и газетного растра до Portra 400, ксилографии и тепловизора, плюс импорт `.gpl`/hex и извлечение палитр в CIE Lab / Oklab.
- **Неразрушающий композитинг** — вложенные группы слоёв (до 4 уровней), **12 режимов смешивания**, непрозрачность шагов, корректирующие слои и кэширование префиксов.
- **Модули студии 2.6 (Web)** — Look Lab (сетка 3×3 вариантов кадра), Smart Palette Lab, Brush Mask Studio, Command Palette (`Ctrl+K`), стартовый экран с демо-проектами, снимки Pipeline и карточки Showcase.
- **Полная приватность** — вся обработка выполняется локально на вашем компьютере.

## Примеры и режимы работы

| Растр и печатная графика | Глитч и иллюстрация | Маски и группы слоёв |
|---|---|---|
| <img src="docs/launch/screenshots/03-halftone-printmaking.png" alt="Растры и печатная графика" width="290"> | <img src="docs/launch/screenshots/04-glitch-illustration.png" alt="Глитч и иллюстрация" width="290"> | <img src="docs/launch/screenshots/05-masks-groups.png" alt="Маски и группы слоёв" width="290"> |

## До и после

| Живое сравнение «до / после» | Инспектор сравнения и разницы |
|---|---|
| <img src="docs/launch/before-after.gif" alt="Анимация до и после дизеринга" width="430"> | <img src="docs/launch/screenshots/02-dithering-compare.png" alt="Режим сравнения в Dither Studio" width="430"> |

## Веб-версия и Windows-сборка

Веб-приложение и настольная сборка для Windows используют **независимые циклы версий**: `2.6.0` — актуальный веб-релиз (`web-v2.6.0`), `1.1.0` — актуальная сборка для Windows (`v1.1.0`, Python-пакет `ditherstudio` `2.0.0`).

| Возможность | Dither Studio Web (`2.6.0`) | Windows Desktop (`1.1.0`) |
|---|---|---|
| **Установка** | Не нужна (работает в браузере) | Портативный ZIP или установщик Inno Setup |
| **Эффекты** | **63 эффекта** в 9 категориях | **32 эффекта** |
| **Пресеты** | **99 пресетов** (экспорт/импорт паков `.json`) | **20 пресетов** + пользовательские |
| **Палитры** | **28** встроенных + адаптивная + своя | 13 встроенных + адаптивная + своя |
| **Режимы смешивания** | **12 режимов** + вложенные группы | 6 режимов смешивания |
| **Инструменты студии** | Look Lab, Smart Palette Lab, Brush Mask Studio, `Ctrl+K`, снимки, Showcase | Effect Explorer, CLI, пакетная обработка в GUI |
| **Экспорт** | PNG (8/16-bit), TIFF (8/16-bit), BMP, JPEG, WebP, SVG, PDF, пластины CMYK/RGB, WebM | PNG (8/16-bit), TIFF (8/16-bit), BMP, JPEG, WebP, SVG |
| **Метаданные EXIF** | Только `Orientation=1` | Копируются с нормализацией ориентации |
| **Работа офлайн** | После загрузки страницы | Полностью офлайн |

### Скачать

| Вариант | Формат | Ссылка |
|---|---|---|
| **Web 2.6.0** | Веб-приложение | <https://dmitrylelee.github.io/dither-studio/app/> |
| **Windows 1.1.0 · Портативная** | ZIP (Python не нужен) | <https://github.com/DmitryLeLeE/dither-studio/releases/download/v1.1.0/DitherStudio-1.1.0-win64.zip> |
| **Windows 1.1.0 · Установщик** | `DitherStudio-1.1.0-setup.exe` | <https://github.com/DmitryLeLeE/dither-studio/releases/download/v1.1.0/DitherStudio-1.1.0-setup.exe> |
| **Контрольные суммы и релизы** | `SHA256SUMS.txt` | <https://github.com/DmitryLeLeE/dither-studio/releases/download/v1.1.0/SHA256SUMS.txt> · [Все релизы](https://github.com/DmitryLeLeE/dither-studio/releases) |

> Примечание: прямые ссылки на Windows-сборку ведут на тег `v1.1.0`, так как веб-релизы (`web-v2.6.0`) не содержат прикреплённых `.zip` и `.exe` файлов.

## Основные возможности

- **Дизеринг и растры**: 9 ядер диффузии ошибки (Floyd–Steinberg, Jarvis, Stucki, Burkes, Sierra 3/2/Lite, Atkinson, Riemersma), Байер 2×2…16×16, blue-noise, AM/FM/радиальный/кольцевой/многослойный растры, CMYK-углы и двухкрасочная ризография.
- **Печатная графика и иллюстрация**: шелкография, офорт, линогравюра, высокая печать (letterpress), стипплинг, ксилография, гравюра, растекание краски, фактура бумаги, перо и тушь, штриховка по форме, графит, уголь и литография.
- **Маски и геометрия**: прямоугольник, эллипс, контур/лассо, Brush Mask Studio (кисть, ластик, линейный и радиальный градиенты), процедурные маски (по яркости, краям и диапазону цвета), булевы операции, общая маска холста, а также обрезка, поворот и перспектива.
- **Пакетная обработка**: обработка набора файлов в ZIP с CSV-отчётом (Web) или рекурсивный обход папок через GUI/CLI (Windows).
- **Видео и движение (Web)**: таймлайн с ключевыми кадрами, процедурный Motion Engine (8 типов движения, 17 motion-шаблонов, привязка к BPM), аудиодорожка (смещение, обрезка, затухание, громкость) и экспорт WebM (VP9/VP8 + Opus).

## Быстрый старт

### Веб-версия
Откройте <https://dmitrylelee.github.io/dither-studio/app/> в десктопном браузере и перетащите изображение на холст либо выберите один из встроенных демо-проектов.

### Портативная версия для Windows
Скачайте `DitherStudio-1.1.0-win64.zip`, распакуйте архив целиком и запустите `DitherStudio.exe`.

### Запуск из исходников (Windows 10/11, Python 3.11)
```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
.\run.bat
```

### CLI (из исходников / пакета Windows)
```powershell
.\.venv\Scripts\python.exe -m ditherstudio effects
.\.venv\Scripts\python.exe -m ditherstudio render -i photo.jpg -o out.png --preset gameboy_camera
.\.venv\Scripts\python.exe -m ditherstudio batch -i C:\Photos -o C:\Out --preset newsprint
.\.venv\Scripts\python.exe -m ditherstudio svg -i photo.jpg -o art.svg --method pixel
```

Подробности сборки `.exe` и установщика Inno Setup — в [PACKAGING.md](PACKAGING.md).

## Формат проекта и экспорт

- **Формат `.dstudio` v2**: ZIP-архив с `manifest.json`, исходным изображением, миниатюрой, шагами конвейера, вложенными группами, масками, цветовыми настройками и состоянием таймлайна. В браузере работают автосохранение каждые 30 секунд, восстановление после сбоя и починка повреждённых JSON-манифестов.
- **Растровый экспорт**: 8-bit и 16-bit PNG/TIFF, BMP, JPEG, WebP.
- **Вектор и печать (Web)**: SVG (`region`, `pixel`, `shape`), одностраничный PDF с физическим размером из DPI и печатные пластины CMYK/RGB с отчётом о покрытии краски и TAC.

## Поддержка браузеров

- **Проверено**: десктопные **Google Chrome** и **Microsoft Edge** (автоматические гейты Playwright, Web Worker и замеры WebM-экспорта).
- **Мобильная раскладка**: на узких экранах (390 px) доступны адаптивные шторки, однако сложный монтаж Timeline и Brush Mask Studio ориентированы на десктоп.
- **Формально не тестировались**: Mozilla Firefox и Apple Safari.

## Ограничения

- **Базовый движок эффектов остаётся 8-битным**: честные `Float32` и 16-bit цепочки реализованы для коррекции цвета (`color.*`) и контейнеров PNG/TIFF; Canvas-превью и остальные эффекты работают в 8 бит.
- **ICC-профили**: инспекция и matrix/TRC-преобразования поддерживают `sRGB` и `Display P3`; произвольные профили CMYK, Adobe RGB или ProPhoto помечаются как `unsupported`.
- **EXIF в вебе**: сохраняется только `Orientation=1`; полное копирование EXIF с нормализацией доступно в Windows-сборке.
- **PDF и цветоделение**: экспорт PDF формирует одну страницу по DPI (не PDF/X, без меток обрезки); цветоделение CMYK строится по арифметике UCR/GCR без ICC-цветопробы.
- **Brush Mask Studio (2.6)**: кисть, ластик и градиенты рисуют область; выделение по яркости и диапазону цвета находится в генераторе масок, а не в самой кисти, и кисть не правит маску группы напрямую.
- **Look Lab и Smart Palette Lab**: Look Lab считает 9 вариантов порциями в главном потоке; Smart Palette Lab строит превью на уменьшенном кадре в Oklab, поэтому узор Bayer/Флойда–Стейнберга в превью выглядит мельче, чем при полном экспорте.
- **Перевод модулей 2.6**: словарь покрывает интерфейс почти полностью, с тремя известными исключениями в EN-режиме (мета-строка карточки, подпись Seed в Look Lab и нативный `window.confirm()` при замене стека).
- **Нет экспорта GIF/APNG** и **нет нативной сборки под Linux/macOS** (используйте веб-версию).
- **Установщик Windows не подписан**: `DitherStudio-1.1.0-setup.exe` не имеет цифровой подписи и может вызывать предупреждение SmartScreen; надёжнее использовать портативный ZIP.

## Документация

| Документ | Назначение |
|---|---|
| [USER_GUIDE.md](USER_GUIDE.md) | Руководство пользователя |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Руководство разработчика: окружение, тесты, QA и CI |
| [WEB.md](WEB.md) | Архитектура веб-версии, паритет с Windows и ограничения |
| [docs/WEB_FACTS.md](docs/WEB_FACTS.md) | Автоматическая сводка фактов из реестров (эффекты, пресеты, палитры, тесты) |
| [docs/EFFECTS.md](docs/EFFECTS.md) | Автоматический справочник всех 63 веб-эффектов и параметров |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Архитектура ядра и GUI для Windows |
| [ALGORITHMS.md](ALGORITHMS.md) | Математика алгоритмов и параметры |
| [TESTING.md](TESTING.md) | Тесты, крайние случаи и бенчмарки |
| [PACKAGING.md](PACKAGING.md) | Сборка `.exe` и установщика Inno Setup |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | Матрица реализации и статус QA |
| [CHANGELOG.md](CHANGELOG.md) | История изменений и релизов |

## Лицензия

Dither Studio — **проприетарное программное обеспечение** Дмитрия Папилина (`Copyright (c) 2026 Dmitry Papilin. All rights reserved.`).

Исходный код опубликован в открытом репозитории для чтения, изучения, проверки алгоритмов и сборки в личных некоммерческих целях. Готовое приложение можно свободно использовать для своих изображений и творческих проектов. **Репозиторий НЕ является Open Source** — распространение, продажа, включение в коммерческие продукты и использование имени «Dither Studio» для форков требуют предварительного письменного разрешения правообладателя.

Полные условия и список лицензий сторонних компонентов приведены в [LICENSE.txt](LICENSE.txt) и [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Обратная связь

- Сообщить об ошибке или предложить идею: [Открыть Issue](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose)
- Вопросы и публикация работ: [GitHub Discussions](https://github.com/DmitryLeLeE/dither-studio/discussions)
