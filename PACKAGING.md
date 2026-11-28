# Сборка и поставка Windows-.exe

## Готовая сборка

Опубликована в GitHub Releases:

<https://github.com/DmitryLeLeE/dither-studio/releases/latest>

- `DitherStudio-0.1.0-win64.zip` — 123 614 849 байт (≈124 МБ), Windows 10/11 x64;
- SHA-256: `4F87500DD5D9A702260F166A04C05A26C04D0630B439267C13D807F306FC41BD`;
- распакованная папка — 298 МБ, Python не требуется;
- распаковывать **весь архив**, а не только `.exe`.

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
  README.md, USER_GUIDE.md, ALGORITHMS.md, PROJECT_STATUS.md, PACKAGING.md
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

- Нет установщика/деинсталлятора (Inno Setup/MSIX) и подписи кода. Windows
  SmartScreen может показать предупреждение для неподписанного `.exe`.
- 298 МБ — цена llvmlite и Qt; one-file был бы ещё больше и медленнее стартовал.
- Нет автоматического обновления.
- Сборка не коммитится в Git: `dist/` и `build/` в `.gitignore`;
  воспроизводится скриптом.
- Первый запуск JIT может быть дольше; кэш ускоряет последующие.

## Чек-лист перед передачей

- [x] `pytest -q` — 478 passed.
- [x] `tools\build_exe.ps1` завершился, `dist\DitherStudio\DitherStudio.exe` есть.
- [x] `selftest` exit 0, PNG открывается.
- [x] `uismoke` даёт скриншот с интерфейсом.
- [x] Обычный запуск показывает окно.
- [ ] Скопирована **вся** папка, не только `.exe`.
- [x] В `PROJECT_STATUS.md` и `HANDOFF.md` обновлён статус.
