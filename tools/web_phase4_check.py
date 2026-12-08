"""Phase 4 checks: presets, projects, batch, palettes, export, print, SVG.

Сценарии идут в реальном Chromium: сохраняем и открываем .dstudio, гоняем
пачку с ошибкой и отменой, экспортируем все форматы и разбираем заголовки
файлов, проверяем матрицу «формат × параметр», TAC и память пачки.

    python tools/web_phase4_check.py --chromium "...\\chrome.exe"
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
import time
import urllib.request
import zipfile
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

try:
    from browser_launch import launch_browser, wait_for_js
except ImportError:
    from tools.browser_launch import launch_browser, wait_for_js
from web_qa import dismiss_start_screen

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "docs" / "qa" / "phase4"
TMP = ROOT / ".tmp" / "phase4"
PORT = 8782
CHROME_FALLBACK = ""


def wait_for_server(port: int, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("local web server did not start")


def make_image(path: Path, width: int, height: int, seed: int = 1) -> Path:
    import numpy as np
    from PIL import Image

    rng = np.random.default_rng(seed)
    x = np.linspace(0, 1, width, dtype=np.float32)[None, :, None]
    y = np.linspace(0, 1, height, dtype=np.float32)[:, None, None]
    base = 120 + 90 * x - 40 * y
    noise = rng.integers(-18, 19, size=(height, width, 1), dtype=np.int16)
    pixels = np.clip(base + noise, 0, 255).astype(np.uint8)
    pixels = np.repeat(pixels, 3, axis=2)
    Image.fromarray(pixels, "RGB").save(path)
    return path


def png_header(data: bytes) -> dict:
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "не PNG"
    width, height, depth, color = struct.unpack(">IIBB", data[16:26])
    return {"width": width, "height": height, "depth": depth, "color": color, "data": data}


def png_dpi(data: bytes) -> int | None:
    pos = 8
    while pos + 8 <= len(data):
        length = int.from_bytes(data[pos:pos + 4], "big")
        kind = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + length]
        if kind == b"pHYs" and len(body) >= 9:
            x = int.from_bytes(body[0:4], "big")
            unit = body[8]
            return round(x * 0.0254) if unit == 1 else None
        pos += 12 + length
    return None


def tiff_tag(data: bytes, tag: int) -> int | None:
    endian = "<" if data[:2] == b"II" else ">"
    offset = struct.unpack(endian + "I", data[4:8])[0]
    count = struct.unpack(endian + "H", data[offset:offset + 2])[0]
    for index in range(count):
        entry = offset + 2 + index * 12
        current = struct.unpack(endian + "H", data[entry:entry + 2])[0]
        if current == tag:
            kind = struct.unpack(endian + "H", data[entry + 2:entry + 4])[0]
            if kind == 3:
                return struct.unpack(endian + "H", data[entry + 8:entry + 10])[0]
            if kind == 4:
                return struct.unpack(endian + "I", data[entry + 8:entry + 12])[0]
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Phase 4 UI checks")
    parser.add_argument("--chromium", default=CHROME_FALLBACK)
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--skip-memory", action="store_true", help="не гонять замер памяти на больших изображениях")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    url = f"http://127.0.0.1:{args.port}/app/?lang=ru"
    SHOTS.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)

    passed = 0
    failed = 0
    skipped = 0

    def check(name: str, ok: bool, detail: str = "") -> None:
        nonlocal passed, failed
        if ok:
            passed += 1
            print(f"ok   {name}" + (f" — {detail}" if detail else ""))
        else:
            failed += 1
            print(f"FAIL {name}" + (f" — {detail}" if detail else ""))

    def skip(name: str, reason: str) -> None:
        nonlocal skipped
        skipped += 1
        print(f"skip {name} — {reason}")

    fixtures = {
        "small": make_image(TMP / "small.png", 320, 240, 1),
        "medium": make_image(TMP / "medium.png", 900, 600, 2),
        "large": make_image(TMP / "large.png", 2400, 1600, 3),
        "huge": make_image(TMP / "huge.png", 3600, 2400, 4),
        "кириллица": make_image(TMP / "кириллица-кадр.png", 480, 320, 5),
    }
    import shutil

    for index in (1, 2, 3):
        shutil.copy(fixtures["large"], TMP / f"large-{index}.png")
        shutil.copy(fixtures["huge"], TMP / f"huge-{index}.png")
    corrupt = TMP / "corrupt.png"
    corrupt.write_bytes(b"\x89PNG\r\n\x1a\nnot really a png" + bytes(64))
    bad_pack = TMP / "bad-pack.json"
    bad_pack.write_text('{"format": "something-else"}', encoding="utf-8")
    bad_project = TMP / "broken.dstudio"
    bad_project.write_text('{"format":"dither-studio","version":2,"pipeline":{"steps":[', encoding="utf-8")
    hex_palette = TMP / "colors.hex"
    hex_palette.write_text("#FF0000 #00FF00 #0000FF\n", encoding="utf-8")

    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(args.port)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(ROOT),
    )
    errors: list[str] = []
    try:
        wait_for_server(args.port)
        with sync_playwright() as playwright:
            browser = launch_browser(playwright, args.chromium or "", args=["--enable-precise-memory-info"])
            context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
            page = context.new_page()
            page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
            page.on(
                "console",
                lambda message: errors.append(f"console: {message.text}") if message.type == "error" else None,
            )
            page.goto(url, wait_until="networkidle")
            dismiss_start_screen(page)
            wait_for_js(page, "() => window.DSAPP && window.DSAPP.state.busy === false", timeout=30_000)
            page.wait_for_timeout(1800)

            def shot(name: str) -> None:
                page.screenshot(path=str(SHOTS / name))

            last_download_name = {"value": ""}

            def download(action, timeout: int = 60_000) -> Path:
                with page.expect_download(timeout=timeout) as item:
                    action()
                last_download_name["value"] = item.value.suggested_filename
                return Path(item.value.path())

            def toast() -> str:
                return page.evaluate("() => document.querySelector('#toast').textContent")

            # ================================================== 1. Пресеты ====
            page.evaluate("() => window.DSAPP.applyPreset('newsprint')")
            page.wait_for_timeout(700)
            page.evaluate(
                """() => {
                  const s = window.DSAPP.state;
                  s.pipeline[0].opacity = 0.42;
                  s.pipeline[0].blend = 'screen';
                  s.global = { enabled: true, mask: { shape: 'ellipse', x: 0.1, y: 0.1, w: 0.6, h: 0.6, feather: 0.1, invert: false } };
                  window.prompt = () => 'QA пресет';
                  window.confirm = () => true;
                  window.DSPRO.openPresetDialog();
                }"""
            )
            page.fill("#presetName", "QA пресет")
            page.select_option("#presetCategory", "Печать")
            page.evaluate("() => document.querySelector('#presetConfirm').click()")
            page.wait_for_timeout(900)
            custom = page.evaluate("() => Object.values(window.DSAPP.getCustomPresets())")
            stored = custom[0] if custom else {}
            raw = (stored.get("raw") or [{}])[0]
            check("пресет: сохраняется из диалога без ошибок", not errors, errors[:3])
            check("пресет: диалог закрылся", page.evaluate("() => !document.querySelector('#presetDialog').open"))
            check(
                "пресет: слои и маска холста в записи",
                raw.get("opacity") == 0.42 and raw.get("blend") == "screen" and bool(stored.get("global_mask")),
                {"opacity": raw.get("opacity"), "blend": raw.get("blend"), "global": bool(stored.get("global_mask"))},
            )
            check("пресет: категория сохранена", stored.get("category") == "Печать", stored.get("category"))
            check(
                "пресет: список в сайдбаре видим и содержит запись",
                page.evaluate("() => { const h = document.querySelector('#presetListSide'); return !h.hidden && h.querySelectorAll('.preset-item').length >= 33; }"),
            )
            page.evaluate("() => { window.DSAPP.setLibraryMode('presets'); window.DSAPP.renderPresetGallery(); }")
            page.wait_for_timeout(2200)
            tiles = page.evaluate("() => document.querySelectorAll('#presetGrid .preset-tile').length")
            check("пресет: галерея рисует свои пресеты на кадре", tiles >= 33, tiles)
            page.evaluate("() => { const input = document.querySelector('#searchInput'); input.value = 'QA'; input.dispatchEvent(new Event('input', {bubbles: true})); }")
            page.wait_for_timeout(1500)
            filtered = page.evaluate("() => document.querySelectorAll('#presetGrid .preset-tile').length")
            check("пресет: поиск в галерее фильтрует по имени", filtered == 1, filtered)
            page.evaluate("() => { const input = document.querySelector('#searchInput'); input.value = ''; input.dispatchEvent(new Event('input', {bubbles: true})); }")
            page.wait_for_timeout(600)
            page.evaluate("() => { const row = Array.from(document.querySelectorAll('#presetListSide [data-preset]')).find(b => b.dataset.preset.startsWith('custom:')).parentElement; row.querySelectorAll('.btn.tiny.ghost')[0].click(); }")
            page.wait_for_timeout(500)
            favs = page.evaluate("() => JSON.parse(localStorage.getItem('dither.favorites.presets') || '[]')")
            check("пресет: избранное сохраняется", any(key.startswith("custom:") for key in favs), favs)
            page.evaluate("() => { const chip = document.querySelector('#presetCategories [data-favorites]'); chip.click(); }")
            page.wait_for_timeout(1600)
            fav_tiles = page.evaluate("() => document.querySelectorAll('#presetGrid .preset-tile').length")
            check("пресет: фильтр «Избранное» в галерее", fav_tiles == 1, fav_tiles)
            page.evaluate("() => document.querySelector('#presetCategories [data-category=\"all\"]').click()")
            page.wait_for_timeout(1200)

            page.evaluate("() => { window.prompt = () => 'QA переименован'; }")
            page.evaluate(
                """() => {
                  const row = Array.from(document.querySelectorAll('#presetListSide [data-preset]')).find(b => b.dataset.preset.startsWith('custom:')).parentElement;
                  row.querySelectorAll('.btn.tiny.ghost')[1].click();
                }"""
            )
            page.wait_for_timeout(500)
            renamed = page.evaluate("() => Object.values(window.DSAPP.getCustomPresets())[0].label")
            check("пресет: переименование", renamed == "QA переименован", renamed)

            pack_path = download(lambda: page.evaluate("() => document.querySelector('#packExportBtn').click()"))
            pack = json.loads(pack_path.read_text(encoding="utf-8"))
            pack_preset = list(pack.get("presets", {}).values())[0]
            check(
                "пресет: пак содержит raw, слои и маску",
                pack.get("format") == "dither-studio-presets"
                and pack_preset.get("raw", [{}])[0].get("blend") == "screen",
                pack.get("format"),
            )
            page.set_input_files("#packFileInput", str(bad_pack))
            page.wait_for_timeout(700)
            check("пресет: битый пак отклонён с сообщением", "пак" in toast().lower() or "Не удалось" in toast(), toast())

            page.reload(wait_until="networkidle")
            dismiss_start_screen(page)
            wait_for_js(page, "() => window.DSAPP && window.DSAPP.state.busy === false", timeout=30_000)
            page.wait_for_timeout(1500)
            page.evaluate("() => { window.confirm = () => true; window.prompt = () => 'QA'; }")
            persisted = page.evaluate("() => Object.values(window.DSAPP.getCustomPresets()).map(p => p.label)")
            check("пресет: переживает перезагрузку", "QA переименован" in persisted, persisted)
            page.evaluate("() => { const row = Array.from(document.querySelectorAll('#presetListSide [data-preset]')).find(b => b.dataset.preset.startsWith('custom:')).parentElement; row.querySelectorAll('.btn.tiny.ghost')[2].click(); }")
            page.wait_for_timeout(600)
            check("пресет: удаление", page.evaluate("() => Object.keys(window.DSAPP.getCustomPresets()).length") == 0)

            # ================================================= 2. Проект =====
            page.evaluate("() => { window.DSAPP.state.sourceDpi = 300; document.querySelector('#matSelect').value = 'dark'; document.querySelector('#matSelect').dispatchEvent(new Event('change', {bubbles: true})); }")
            page.evaluate("() => window.DSAPP.setTint({ enabled: true, color: '#FF8800', opacity: 0.4 })")
            page.wait_for_timeout(600)
            page.evaluate("() => window.DSPRO.openProjectDialog()")
            page.fill("#projectNameInput", "QA проект")
            project_path = download(lambda: page.click("#projectSaveConfirm"), timeout=45_000)
            archive = zipfile.ZipFile(project_path)
            manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
            check("проект: .dstudio скачан с именем", last_download_name["value"].endswith(".dstudio"), last_download_name["value"])
            check(
                "проект: имя, холст и DPI в манифесте",
                manifest.get("name") == "QA проект"
                and manifest.get("workspace", {}).get("mat") == "dark"
                and manifest.get("source", {}).get("dpi") == 300,
                {"name": manifest.get("name"), "workspace": manifest.get("workspace"), "dpi": manifest.get("source", {}).get("dpi")},
            )
            autosave_count = page.evaluate(
                """() => new Promise((resolve) => {
                  const request = indexedDB.open('ditherstudio-web');
                  request.onsuccess = () => {
                    const db = request.result;
                    if (!db.objectStoreNames.contains('autosave')) { resolve(0); return; }
                    const count = db.transaction('autosave', 'readonly').objectStore('autosave').count();
                    count.onsuccess = () => resolve(count.result);
                    count.onerror = () => resolve(-1);
                  };
                  request.onerror = () => resolve(-1);
                })"""
            )
            check("проект: после явного сохранения автосейв очищен", autosave_count == 0, autosave_count)
            page.evaluate("() => window.DSAPP.setTint({ opacity: 0.8 })")
            page.wait_for_timeout(400)
            check(
                "проект: изменение тона поднимает флаг несохранённых",
                page.evaluate("() => !document.querySelector('#dirtyDot').hidden"),
            )
            page.evaluate("() => { const s = window.DSAPP.state; s.savedAt = s.touchedAt; }")
            page.set_input_files("#projectInput", str(project_path))
            page.wait_for_timeout(2500)
            reopened = page.evaluate("() => ({ name: window.DSAPP.state.projectName, mat: window.DSAPP.state.canvasMat, tint: window.DSAPP.state.tint.enabled, steps: window.DSAPP.state.pipeline.length, dirty: window.DSAPP.hasUnsavedChanges() })")
            check("проект: открывается с именем и шагами", reopened["name"] == "QA проект" and reopened["steps"] > 0, reopened)
            check("проект: настройки холста и тон восстановлены", reopened["mat"] == "dark" and reopened["tint"] is True, reopened)
            check("проект: после открытия нет несохранённых изменений", reopened["dirty"] is False)

            page.set_input_files("#projectInput", str(bad_project))
            page.wait_for_timeout(1800)
            issue_text = page.evaluate("() => document.querySelector('#projectIssueBody').textContent")
            check(
                "проект: повреждённый JSON показывает отчёт и восстанавливает шаги",
                page.evaluate("() => document.querySelector('#projectIssueDialog').open")
                and "восстановлен" in issue_text.lower(),
                issue_text[:90],
            )
            page.evaluate("() => document.querySelector('#projectIssueClose').click()")

            damaged = TMP / "damaged.dstudio"
            with zipfile.ZipFile(project_path) as source, zipfile.ZipFile(damaged, "w", zipfile.ZIP_DEFLATED) as target:
                for info in source.infolist():
                    data = source.read(info.filename)
                    if info.filename.startswith("source/"):
                        data = b"broken image bytes"
                    target.writestr(info.filename, data)
            page.evaluate("() => { const s = window.DSAPP.state; s.savedAt = s.touchedAt; }")
            page.set_input_files("#projectInput", str(damaged))
            page.wait_for_timeout(1800)
            salvage = page.evaluate("() => ({ open: document.querySelector('#projectIssueDialog').open, text: document.querySelector('#projectIssueBody').textContent, steps: window.DSAPP.state.pipeline.length })")
            check(
                "проект: повреждённое изображение не мешает открыть pipeline",
                salvage["open"] and salvage["steps"] > 0 and "изображени" in salvage["text"],
                {"steps": salvage["steps"], "text": salvage["text"][:70]},
            )
            page.evaluate("() => document.querySelector('#projectIssueClose').click()")

            # ================================================ 3. Палитры ====
            page.evaluate("() => window.DSAPP.setPage('library')")
            page.evaluate("() => { const b = document.querySelector('[data-effect=\"dither.ordered\"]'); if (b) b.click(); }")
            page.wait_for_timeout(900)
            page.evaluate("() => window.DSAPP.setPage('params')")
            page.wait_for_timeout(500)
            options = page.evaluate("() => Array.from(document.querySelectorAll('#paramsPanel .prow[data-param=\"palette\"] select option')).map(o => o.value)")
            check("палитра: adaptive и custom доступны в списке", "adaptive" in options and "custom" in options, len(options))
            page.evaluate("() => { const s = document.querySelector('#paramsPanel .prow[data-param=\"palette\"] select'); s.value = 'cga'; s.dispatchEvent(new Event('change', {bubbles: true})); }")
            page.wait_for_timeout(500)
            gpl_path = download(lambda: page.evaluate("() => Array.from(document.querySelectorAll('.paltool')).find(b => b.textContent.includes('Экспорт GPL')).click()"))
            gpl_text = gpl_path.read_text(encoding="utf-8")
            check("палитра: GPL экспортирует выбранную встроенную палитру", "Name: IBM CGA" in gpl_text and gpl_text.count("\n") >= 16, gpl_text.splitlines()[:2])
            page.evaluate("() => { window.prompt = () => 'QA палитра'; Array.from(document.querySelectorAll('.paltool')).find(b => b.textContent === 'Палитра из изображения').click(); }")
            page.wait_for_timeout(700)
            page.evaluate("() => { Array.from(document.querySelectorAll('.paltool')).find(b => b.textContent === 'В список').click(); }")
            page.wait_for_timeout(600)
            palettes = page.evaluate("() => window.DSAPP.getUserPalettes()")
            check("палитра: извлечение из кадра и сохранение в список", len(palettes) == 1 and len(palettes[0]["colors"]) >= 2, palettes)
            page.evaluate("() => { window.prompt = () => 'QA переименована'; Array.from(document.querySelectorAll('.paltool')).find(b => b.textContent === 'Имя…').click(); }")
            page.wait_for_timeout(600)
            renamed_palette = page.evaluate("() => window.DSAPP.getUserPalettes()[0].name")
            check("палитра: переименование", renamed_palette == "QA переименована", renamed_palette)
            page.evaluate("() => { window.confirm = () => true; Array.from(document.querySelectorAll('.paltool')).find(b => b.textContent === 'Удалить').click(); }")
            page.wait_for_timeout(500)
            check("палитра: удаление своей палитры", page.evaluate("() => window.DSAPP.getUserPalettes().length") == 0)
            page.set_input_files("#paletteFileInput", str(hex_palette))
            page.wait_for_timeout(700)
            imported = page.evaluate("() => (window.DSAPP.state.pipeline.find(s => s.params.custom_palette) || {}).params.custom_palette")
            check("палитра: импорт HEX-списка", isinstance(imported, str) and "#FF0000" in imported and "#0000FF" in imported, imported)

            # ================================================= 4. Экспорт ====
            page.evaluate("() => window.DSEXPORT.open()")
            page.wait_for_timeout(500)
            page.evaluate("() => { document.querySelector('#exportAdvanced').open = true; }")
            page.select_option("#exportFormat", "jpeg")
            page.wait_for_timeout(200)
            check("экспорт: JPEG скрывает глубину и альфу", page.evaluate("() => document.querySelector('#depthField').hidden && document.querySelector('#alphaField').hidden"))
            page.select_option("#exportFormat", "webp")
            page.wait_for_timeout(200)
            check("экспорт: WebP скрывает DPI и ICC", page.evaluate("() => document.querySelector('#dpiField').hidden && document.querySelector('#dpiSourceField').hidden && document.querySelector('#exportIcc').closest('.check').hidden"))
            page.select_option("#exportFormat", "pdf")
            page.wait_for_timeout(200)
            check("экспорт: PDF скрывает каналы", page.evaluate("() => document.querySelector('#channelsField').hidden"))
            page.select_option("#exportFormat", "svg")
            page.wait_for_timeout(200)
            check("экспорт: SVG показывает векторные поля и скрывает каналы", page.evaluate("() => !document.querySelector('#vectorFields').hidden && document.querySelector('#channelsField').hidden"))
            page.select_option("#exportFormat", "png")
            page.select_option("#exportDepth", "8")
            page.fill("#exportDpi", "300")
            page.fill("#exportWidth", "600")
            page.dispatch_event("#exportWidth", "input")
            page.wait_for_timeout(300)
            check("экспорт: пропорции сохраняются", page.evaluate("() => document.querySelector('#exportHeight').value") == "400")
            check("экспорт: физический размер в мм", "мм" in page.evaluate("() => document.querySelector('#exportPhysical').textContent"), page.evaluate("() => document.querySelector('#exportPhysical').textContent"))
            shot("desktop-export.png")
            page.evaluate("() => document.querySelector('#exportDialog').close()")
            png_path = download(lambda: page.evaluate("() => window.DSEXPORT.run()"))
            png = png_header(png_path.read_bytes())
            check("экспорт: PNG 600×400, 8 бит, RGB", (png["width"], png["height"], png["depth"], png["color"]) == (600, 400, 8, 2), {k: png[k] for k in ("width", "height", "depth", "color")})
            check("экспорт: PNG хранит DPI 300", png_dpi(png["data"]) == 300, png_dpi(png["data"]))

            page.evaluate("() => window.DSEXPORT.open()")
            page.evaluate("() => { document.querySelector('#exportAdvanced').open = true; }")
            page.select_option("#exportAlpha", "keep")
            page.select_option("#exportDepth", "16")
            page.wait_for_timeout(300)
            warn_text = page.evaluate("() => document.querySelector('#exportWarn').textContent")
            check("экспорт: 16 бит + альфа предупреждает о потере прозрачности", "16-битном PNG" in warn_text, warn_text)
            page.evaluate("() => document.querySelector('#exportDialog').close()")
            png16_path = download(lambda: page.evaluate("() => window.DSEXPORT.run()"))
            png16 = png_header(png16_path.read_bytes())
            check("экспорт: 16 бит — глубина 16 и без альфы", png16["depth"] == 16 and png16["color"] == 2, {"depth": png16["depth"], "color": png16["color"]})

            for fmt, label, verifier in [
                ("jpeg", "JPEG", lambda data: data[:2] == b"\xff\xd8" and b"JFIF" in data and b"Exif" in data),
                ("webp", "WebP", lambda data: data[:4] == b"RIFF" and data[8:12] == b"WEBP"),
                ("tiff", "TIFF", lambda data: data[:2] in (b"II", b"MM") and tiff_tag(data, 256) is not None),
                ("bmp", "BMP", lambda data: data[:2] == b"BM" and int.from_bytes(data[18:22], "little") > 0),
                ("pdf", "PDF", lambda data: data[:5] == b"%PDF-" and b"MediaBox" in data),
            ]:
                page.evaluate("() => window.DSEXPORT.open()")
                page.select_option("#exportFormat", fmt)
                page.wait_for_timeout(200)
                page.evaluate("() => document.querySelector('#exportDialog').close()")
                exported = download(lambda: page.evaluate("() => window.DSEXPORT.run()"), timeout=60_000)
                data = exported.read_bytes()
                check(f"экспорт: {label} — корректный файл", verifier(data), {"bytes": len(data), "head": data[:48].hex()})

            page.evaluate("() => window.DSEXPORT.open()")
            page.select_option("#exportFormat", "svg")
            page.fill("#exportWidth", "300")
            page.dispatch_event("#exportWidth", "input")
            page.evaluate("() => document.querySelector('#exportDialog').close()")
            svg_path = download(lambda: page.evaluate("() => window.DSEXPORT.run()"), timeout=60_000)
            svg_text = svg_path.read_text(encoding="utf-8", errors="replace")
            check("экспорт: SVG учитывает заданный размер", 'viewBox="0 0 300 200"' in svg_text, svg_text[:150])
            check("экспорт: SVG без вложенного растра", "<image" not in svg_text and "base64" not in svg_text)

            page.evaluate("() => window.DSEXPORT.open()")
            page.evaluate("() => { document.querySelector('#exportAdvanced').open = true; }")
            page.select_option("#exportFormat", "svg")
            page.fill("#exportWidth", "3000")
            page.dispatch_event("#exportWidth", "input")
            page.evaluate("() => { window.__asked = false; window.confirm = () => { window.__asked = true; return false; }; }")
            page.click("#exportConfirm")
            page.wait_for_timeout(600)
            check("SVG: большое изображение требует подтверждения", page.evaluate("() => window.__asked"))
            page.evaluate("() => document.querySelector('#exportDialog').close()")

            page.evaluate("() => window.DSEXPORT.open()")
            page.fill("#exportWidth", "10000")
            page.dispatch_event("#exportWidth", "input")
            page.fill("#exportHeight", "6000")
            page.dispatch_event("#exportHeight", "input")
            page.click("#exportConfirm")
            page.wait_for_timeout(500)
            check("экспорт: больше 50 Мп блокируется с ошибкой", "50 Мп" in toast(), toast())
            check("экспорт: диалог остаётся открытым при ошибке", page.evaluate("() => document.querySelector('#exportDialog').open"))
            page.evaluate("() => document.querySelector('#exportDialog').close()")

            page.evaluate("() => window.DSEXPORT.open()")
            page.select_option("#exportFormat", "bmp")
            page.fill("#exportWidth", "400")
            page.dispatch_event("#exportWidth", "input")
            page.wait_for_timeout(300)
            estimate_text = page.evaluate("() => document.querySelector('#exportEstimate').textContent")
            page.evaluate("() => document.querySelector('#exportDialog').close()")
            bmp_path = download(lambda: page.evaluate("() => window.DSEXPORT.run()"))
            real_size = bmp_path.stat().st_size
            estimated = None
            if "МБ" in estimate_text:
                estimated = float(estimate_text.split("≈")[1].replace("МБ", "").strip().replace(",", ".")) * 1024 * 1024
            elif "КБ" in estimate_text:
                estimated = float(estimate_text.split("≈")[1].replace("КБ", "").strip().replace(",", ".")) * 1024
            check(
                "экспорт: оценка размера BMP в пределах ±60 %",
                estimated is not None and 0.4 < estimated / real_size < 1.6,
                {"estimate": estimate_text, "real": real_size},
            )

            # ================================================ 5. Печать =====
            page.evaluate("() => window.DSEXPORT.open()")
            page.evaluate("() => { document.querySelector('#exportAdvanced').open = true; }")
            page.click("#exportPresets [data-export-preset=\"separations\"]")
            page.wait_for_timeout(400)
            check("печать: пресет CMYK включает каналы и чёрную", page.evaluate("() => document.querySelector('#exportChannels').value === 'cmyk' && !document.querySelector('#blackField').hidden"))
            page.select_option("#exportBlack", "gcr")
            page.fill("#exportDpi", "300")
            page.evaluate("() => document.querySelector('#exportDialog').close()")
            plates_path = download(lambda: page.evaluate("() => window.DSEXPORT.run()"), timeout=60_000)
            plates_zip = zipfile.ZipFile(plates_path)
            names = plates_zip.namelist()
            report = plates_zip.read([n for n in names if n.endswith("-report.txt")][0]).decode("utf-8")
            plate_pngs = [n for n in names if n.endswith(".png")]
            check("печать: ZIP с четырьмя формами и отчётом", len(plate_pngs) == 4 and "-report.txt" in " ".join(names), names)
            check("печать: отчёт с GCR, TAC и физическим размером", "gcr" in report and "TAC max" in report and "300 DPI" in report, report.splitlines()[:6])
            plate_dpi = png_dpi(plates_zip.read(plate_pngs[0]))
            check("печать: формы получают DPI из настроек", plate_dpi == 300, plate_dpi)

            page.evaluate("() => window.DSEXPORT.open()")
            page.evaluate("() => { document.querySelector('#exportAdvanced').open = true; }")
            page.select_option("#exportChannels", "rgb")
            page.wait_for_timeout(300)
            page.evaluate("() => document.querySelector('#exportDialog').close()")
            rgb_path = download(lambda: page.evaluate("() => window.DSEXPORT.run()"), timeout=60_000)
            rgb_zip = zipfile.ZipFile(rgb_path)
            rgb_report = rgb_zip.read([n for n in rgb_zip.namelist() if n.endswith("-report.txt")][0]).decode("utf-8")
            check("печать: RGB-разделение — три формы", len([n for n in rgb_zip.namelist() if n.endswith(".png")]) == 3 and "режим: RGB" in rgb_report)

            # ================================================= 6. Пачка =====
            def reload_app():
                page.reload(wait_until="networkidle")
                dismiss_start_screen(page)
                wait_for_js(page, "() => window.DSAPP && window.DSAPP.state.busy === false", timeout=30_000)
                page.wait_for_timeout(1200)

            reload_app()
            page.evaluate("() => window.DSAPP.applyPreset('photocopy')")
            page.wait_for_timeout(600)
            page.evaluate("() => window.DSPRO.openBatch()")
            page.wait_for_timeout(400)
            page.set_input_files("#batchFiles", [str(fixtures["small"]), str(fixtures["medium"]), str(fixtures["кириллица"]), str(corrupt)])
            page.wait_for_timeout(900)
            items = page.evaluate("() => document.querySelectorAll('#batchList .batch-item').length")
            check("пачка: несколько файлов в очереди", items == 4, items)
            page.click("#batchList .batch-item .batch-del")
            page.wait_for_timeout(300)
            check("пачка: удаление файла", page.evaluate("() => document.querySelectorAll('#batchList .batch-item').length") == 3)
            page.set_input_files("#batchFiles", [str(fixtures["small"])])
            page.wait_for_timeout(400)
            check("пачка: файлы добавляются, а не заменяют очередь", page.evaluate("() => document.querySelectorAll('#batchList .batch-item').length") == 4)
            shot("desktop-batch.png")
            pipelines = page.evaluate("() => Array.from(document.querySelectorAll('#batchPipeline option')).map(o => o.value)")
            check("пачка: выбор пресета в Pipeline", any(value.startswith("preset:") for value in pipelines), len(pipelines))
            page.select_option("#batchPipeline", "preset:photocopy")
            page.select_option("#batchFormat", "png")
            page.wait_for_timeout(200)
            batch_zip_path = download(lambda: page.click("#batchStart"), timeout=120_000)
            batch_zip = zipfile.ZipFile(batch_zip_path)
            batch_names = batch_zip.namelist()
            batch_csv = batch_zip.read("report.csv").decode("utf-8-sig")
            check(
                "пачка: один сбойный файл не останавливает пакет",
                len([n for n in batch_names if n.startswith("results/")]) == 3 and "error" in batch_csv,
                batch_names,
            )
            check("пачка: итоговый отчёт и CSV", "report.txt" in batch_names and "name;width;height" in batch_csv)
            check("пачка: отчёт называет упавший файл", "corrupt.png" in batch_csv)
            retry_visible = page.evaluate("() => !document.querySelector('#batchRetry').hidden")
            check("пачка: кнопка повтора проблемных", retry_visible)
            retry_zip_path = download(lambda: page.click("#batchRetry"), timeout=120_000)
            retry_zip = zipfile.ZipFile(retry_zip_path)
            retry_rows = retry_zip.read("report.csv").decode("utf-8-sig").strip().splitlines()
            check("пачка: повтор обрабатывает только упавший файл", len(retry_rows) == 2 and "error" in retry_rows[1], retry_rows)
            page.evaluate("() => document.querySelector('#batchDialog').close()")

            # Отмена: очередь из трёх крупных кадров, останавливаем после первого готового.
            reload_app()
            page.evaluate("() => window.DSAPP.applyPreset('photocopy')")
            page.wait_for_timeout(600)
            page.evaluate("() => window.DSPRO.openBatch()")
            page.wait_for_timeout(300)
            page.set_input_files("#batchFiles", [str(TMP / "large-1.png"), str(TMP / "large-2.png"), str(TMP / "large-3.png")])
            page.wait_for_timeout(700)
            try:
                with page.expect_download(timeout=240_000) as cancelled:
                    page.evaluate("() => document.querySelector('#batchStart').click()")
                    page.wait_for_selector("#batchResults .batch-row.ok", timeout=180_000)
                    page.evaluate("() => document.querySelector('#batchStart').click()")
                cancel_zip = zipfile.ZipFile(Path(cancelled.value.path()))
                cancel_names = cancel_zip.namelist()
                cancel_csv = cancel_zip.read("report.csv").decode("utf-8-sig")
                check(
                    "пачка: отмена сохраняет готовые файлы и отчёт",
                    any(name.startswith("results/") for name in cancel_names) and "report.csv" in cancel_names,
                    cancel_names,
                )
                check("пачка: отмена отмечается в отчёте", "cancel" in cancel_csv, cancel_csv.splitlines()[-2:])
            except Exception as error:
                check("пачка: отмена сохраняет готовые файлы и отчёт", False, str(error)[:160])
            page.evaluate("() => { const d = document.querySelector('#batchDialog'); if (d.open) d.close(); }")

            # Имена с кириллицей.
            reload_app()
            page.evaluate("() => window.DSPRO.openBatch()")
            page.set_input_files("#batchFiles", [str(fixtures["кириллица"])])
            page.select_option("#batchPipeline", "none")
            page.wait_for_timeout(500)
            cyr_zip = zipfile.ZipFile(download(lambda: page.click("#batchStart"), timeout=90_000))
            cyr_names = [n for n in cyr_zip.namelist() if n.startswith("results/")]
            check("пачка: кириллица в имени результата сохраняется", any("кириллица" in name for name in cyr_names), cyr_names)
            page.evaluate("() => document.querySelector('#batchDialog').close()")

            # ================================================= 7. Память =====
            if args.skip_memory:
                skip("память: пик пачки", "ключ --skip-memory")
            else:
                page.evaluate("() => window.DSPRO.openBatch()")
                page.set_input_files("#batchFiles", [str(TMP / "huge-1.png"), str(TMP / "huge-2.png"), str(TMP / "huge-3.png")])
                page.select_option("#batchPipeline", "preset:photocopy")
                page.select_option("#batchFormat", "jpeg")
                page.wait_for_timeout(500)
                page.evaluate(
                    """() => {
                      window.__memPeak = 0;
                      window.__memStop = false;
                      const tick = () => {
                        if (window.__memStop) return;
                        if (performance.memory) window.__memPeak = Math.max(window.__memPeak, performance.memory.usedJSHeapSize);
                        requestAnimationFrame(tick);
                      };
                      tick();
                    }"""
                )
                mem_zip = download(lambda: page.click("#batchStart"), timeout=240_000)
                peak = page.evaluate("() => { window.__memStop = true; return window.__memPeak; }")
                if peak:
                    print(f"     память пачки: пик {peak / (1024 * 1024):.0f} МБ, ZIP {mem_zip.stat().st_size / (1024 * 1024):.1f} МБ")
                    check("память: пик пачки меньше 1.6 ГБ", peak < 1.6 * 1024 ** 3, f"{peak / (1024 * 1024):.0f} МБ")
                else:
                    skip("память: пик пачки", "performance.memory недоступен")
                page.evaluate("() => document.querySelector('#batchDialog').close()")

            # ============================================= 8. Мобильный UI ===
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(600)
            page.evaluate("() => window.DSEXPORT.open()")
            page.wait_for_timeout(500)
            overflow = page.evaluate("() => { const d = document.querySelector('#exportDialog'); return d.scrollWidth - d.clientWidth; }")
            check("мобильный: диалог экспорта без горизонтального вылета", overflow <= 1, overflow)
            shot("mobile-export.png")
            page.evaluate("() => document.querySelector('#exportDialog').close()")
            page.evaluate("() => window.DSPRO.openBatch()")
            page.wait_for_timeout(500)
            overflow = page.evaluate("() => { const d = document.querySelector('#batchDialog'); return d.scrollWidth - d.clientWidth; }")
            check("мобильный: диалог пачки без горизонтального вылета", overflow <= 1, overflow)
            shot("mobile-batch.png")
            page.evaluate("() => document.querySelector('#batchDialog').close()")
            page.set_viewport_size({"width": 1440, "height": 900})
            page.evaluate("() => { window.DSAPP.setPage('library'); window.DSAPP.setLibraryMode('presets'); window.DSAPP.renderPresetGallery(); }")
            page.wait_for_timeout(1800)
            shot("desktop-presets.png")

            check("консоль: без ошибок за весь сценарий", not errors, errors[:5])
            browser.close()
    finally:
        server.terminate()

    print(f"\nphase 4 checks: {passed} passed, {failed} failed, {skipped} skipped")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
