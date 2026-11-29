# Сборка и поставка Windows-.exe

## Готовая сборка

Опубликована в GitHub Releases:

<https://github.com/DmitryLeLeE/dither-studio/releases/latest>

- `DitherStudio-1.1.0-win64.zip` — 123 741 858 байт (≈118 МБ), Windows 10/11 x64;
- `DitherStudio-1.1.0-setup.exe` — 86 827 009 байт (≈82,8 МБ), установщик Inno Setup;
- SHA-256 ZIP: `7debfb739c5ff445a6453ee1124bd5032c51a1fe3563fdbdd3bf470007f3bc79`;
- SHA-256 setup: `a215cf43390398a06481b3dfe56e6d47a79fe1c1979d5e4db443be4e63d9e869`;
- оба файла перечислены в `SHA256SUMS.txt`;
- распакованная папка — 298 МБ, Python не требуется;
- распаковывать **весь архив**, а не только `.exe`.

Релиз 1.1.0 опубликован 29.11.2026:
<https://github.com/DmitryLeLeE/dither-studio/releases/tag/v1.1.0>.
Локальная копия — `release\DitherStudio-1.1.0-win64.zip`, тот же SHA-256.
Содержит розовую тему, 31 эффект (включая wave/mask), `retro.film` и 20 пресетов; `dist` проверен
`selftest`/`uismoke`.

## Web-версия

Отдельная статическая сборка в `docs/app/`; GitHub Pages берёт её из
`main /docs` без шага сборки. Проверка локально:

```powershell
python tools\serve_web.py --port 8000
# http://127.0.0.1:8000/app/
```

`serve_web.py` нужен из-за Windows MIME для `.js`; Pages выставляет
`application/javascript` сам. Подробности — `WEB.md`.

## Что собирается

PyInstaller **one-folder**:

```
dist\DitherStudio\
  DitherStudio.exe          ← запускать это
  _internal\                ← Qt, Python, NumPy, Numba, llvmlite, assets
  README.md, USER_GUIDE.md, ALGORITHMS.md, PROJECT_STATUS.md, PACKAGING.md,
  TESTING.md, CHANGELOG.md, LICENSE.txt
```

One-folder выбран вместо one-file: запуск быстрее, файлы видны для диагностики,
антивирус меньше подозревает самораспаковку. Копировать нужно **всю папку
`DitherStudio`**, а не только `.exe`.

## Требования к сборке

- Windows 10/11 x64.
- Python 3.11 и рабочее `.venv` (см. `setup.ps1`).
- PyInstaller в `.venv`:

```powershell
.\.venv\Scripts\python.exe -m pip install pyinstaller
```

PyInstaller — инструмент сборки, не runtime-зависимость приложения.

## Сборка

```powershell
cd E:\WORK\Studio
powershell -ExecutionPolicy Bypass -File .\tools\build_exe.ps1
```

Скрипт:

1. запускает `pytest` (если не указан `-SkipTests`);
2. вызывает PyInstaller с `--windowed`, иконкой, assets, Numba/llvmlite;
3. копирует документацию в `dist\DitherStudio`;
4. печатает путь и размер.

`--clean` каждый раз пересобирает; старый `dist\DitherStudio` удаляется.
Если `.exe` запущен, Windows блокирует удаление — закройте процесс.

## ZIP, SHA256 и установщик

### Портативный ZIP

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\build_release.ps1
```

Скрипт при необходимости вызывает `build_exe.ps1`, затем пакует
`dist\DitherStudio\*` в `release\DitherStudio-<версия>-win64.zip` и пишет
`release\SHA256SUMS.txt`. Артефакт не публикуется автоматически.

### Установщик Inno Setup

```powershell
# один раз: winget install JRSoftware.InnoSetup
powershell -ExecutionPolicy Bypass -File .\tools\build_installer.ps1
```

`installer\ditherstudio.iss`:

- ставит в `Program Files\Dither Studio`, добавляет Start Menu и (опционально)
  ярлык на рабочий стол;
- регистрирует `.dstudio` (`DitherStudio.Project`) и команду
  `"DitherStudio.exe" "%1"` — CLI уже открывает переданный файл;
- при удалении **не трогает** проекты и пресеты в `%APPDATA%\DitherStudio`;
- использует `PrivilegesRequired=admin` и `ChangesAssociations=yes`.

Если Inno Setup не установлен, скрипт печатает `BLOCKED`, инструкцию и
завершается с кодом 2, не создавая фиктивный файл. На машине сборки 29.11.2026
Inno Setup 6.7.3 установлен, установщик собран и приложен к релизу. Установка
на чистую Windows не проверялась: среда блокирует запуск setup-файлов.

### Подпись

Подпись не выполнена: сертификата нет. Скрипт `tools\sign.ps1` и переменные
`DITHER_SIGN_CERT`, `DITHER_SIGN_PASSWORD`, `DITHER_SIGNTOOL` готовы; без них
сборка остаётся неподписанной, и SmartScreen может предупредить. Это не
«исправлено» и не заявляется как исправленное.

### Release workflow

`.github/workflows/release.yml` запускается только вручную: собирает exe,
проверяет `selftest`, делает ZIP/SHA256 и загружает artifact. Release не
создаётся и не публикуется — это отдельное решение человека.

## Проверка

### 1. Рендер без GUI

```powershell
$env:QT_QPA_PLATFORM = "offscreen"
Start-Process .\dist\DitherStudio\DitherStudio.exe `
  -ArgumentList "selftest","-o","$PWD\tests\tmp\exe_selftest.png" -Wait -NoNewWindow
```

Ожидается exit code 0 и PNG 128×96. Проверка включает grayscale, диффузию
Atkinson (Numba JIT) и скан-линии.

### 2. GUI offscreen

```powershell
$env:QT_QPA_PLATFORM = "offscreen"
& .\dist\DitherStudio\DitherStudio.exe uismoke -o "$PWD\tests\tmp\exe_ui.png"
```

Создаёт скриншот 1280×800: окно, тема, шрифты, панели, эффект VHS.
Это проверяет Qt-плагины и `gui/assets`.

### 3. Обычный запуск

```powershell
& .\dist\DitherStudio\DitherStudio.exe
```

Окно должно называться `Dither Studio — без изображения`. Закройте его вручную.

### Фактический прогон 27.11.2026

- PyInstaller 6.22.3, Python 3.11.9, PySide6 6.12.0.
- Размер папки: **298 МБ**.
- `selftest` → exit 0, `exe_selftest.png` 128×96.
- `uismoke` → `exe_ui.png` 1280×800, интерфейс без ошибок.
- Обычный запуск → заголовок `Dither Studio — без изображения`, процесс живой.
- `_internal\ditherstudio\assets\blue_noise_256.png` и `gui\assets\arrow_*.png`
  присутствуют.

## Что внутри

- `llvmlite.dll` (~115 МБ) — JIT Numba; без него диффузия ошибки была бы
  неприемлемо медленной.
- Qt6 Core/Gui/Widgets, плагины `qwindows.dll` и `qoffscreen.dll`.
- NumPy, Pillow, PySide6, numba, llvmlite.
- Blue-noise, иконка, стрелки спинбоксов.
- Кэш Numba вынесен в `%LOCALAPPDATA%\DitherStudio\numba_cache`, чтобы
  приложение работало из Program Files.

## Ограничения

- Установщик `DitherStudio-1.1.0-setup.exe` (82,8 МБ, SHA-256
  `522D68E9...CD89`) опубликован. Проверить установку в этой среде не удалось:
  хост не запускает ни один Inno Setup, включая минимальный probe-инсталлятор;
  это ограничение среды, а не ошибка компиляции.
- Подписи кода нет; Windows SmartScreen может показать предупреждение.
- 298 МБ — цена llvmlite и Qt; one-file был бы ещё больше и медленнее стартовал.
- Нет автоматического обновления.
- Сборка не коммитится в Git: `dist/` и `build/` в `.gitignore`;
  воспроизводится скриптом.
- Первый запуск JIT может быть дольше; кэш ускоряет последующие.
- `dist` на диске пересобран 29.11.2026; проверен `selftest`/`uismoke`.

## Чек-лист перед передачей

- [x] CI 1.1 — 640 passed; локально 235 точечных после wave/mask.
- [x] Node-тесты — 19 passed.
- [x] `tools\check_version.py` — версии совпадают.
- [x] `tools\build_exe.ps1` пересобрал `dist`; `selftest` и `uismoke` прошли.
- [x] `tools\build_release.ps1` и `release.yml` написаны; ZIP 1.1.0 опубликован в Release.
- [x] `tools\build_installer.ps1 -SkipBuild` собрал setup 82,8 МБ без фиктивного файла.
- [x] Inno Setup 6 установлен, `DitherStudio-1.1.0-setup.exe` собран.
- [ ] Установка/удаление и ассоциация проверены на чистой машине (среда блокирует запуск setup).
- [ ] Сертификат и подпись `.exe`/установщика.
- [x] `dist` пересобран после правок 29.11, `selftest`/`uismoke` прошли.
- [x] В `PROJECT_STATUS.md` и `TESTING.md` обновлён статус.
