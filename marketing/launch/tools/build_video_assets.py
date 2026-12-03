"""Render vertical (9:16) artwork for the promo video + capture a real screen recording.

Outputs:
    marketing/launch/.cache/video/art/*.png      1080x1920 renders (full-bleed scenes)
    marketing/launch/.cache/video/cards/*.png    framed 4:3 renders for inset cards
    marketing/launch/.cache/video/screen.webm    real app recording (1440x900)
    marketing/launch/.cache/video/actions.json   action timestamps for cutting
"""

from __future__ import annotations

import base64
import json
import sys
import time
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ds_driver import JS_LOAD, ROOT, Driver, prepare_photo  # noqa: E402

LAUNCH = ROOT / "marketing" / "launch"
OUT = LAUNCH / ".cache" / "video"
ART = OUT / "art"
CARDS = OUT / "cards"
VERTICAL = (1080, 1920)
CARD = (1200, 900)


def crop(subject: str, size: tuple[int, int], anchor=(0.5, 0.42)) -> Path:
    src = {
        "portrait": LAUNCH / "source-photos" / "portrait-cc0.jpg",
        "facade": LAUNCH / "source-photos" / "facade-cc0.jpg",
        "nebula": LAUNCH / "source-photos" / "nebula-hubble-pdm.jpg",
    }[subject]
    dst = prepare_photo(src, max_px=1, out_dir=OUT / "src")  # placeholder, rewritten below
    dst = OUT / "src" / f"{subject}-{size[0]}x{size[1]}.jpg"
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists():
        return dst
    with Image.open(src) as im:
        im = im.convert("RGB")
        ratio = size[0] / size[1]
        width, height = im.size
        if width / height > ratio:
            new_w = round(height * ratio)
            left = round((width - new_w) * anchor[0])
            im = im.crop((left, 0, left + new_w, height))
        else:
            new_h = round(width / ratio)
            top = round((height - new_h) * anchor[1])
            im = im.crop((0, top, width, top + new_h))
        im = im.resize(size, Image.LANCZOS)
        im.save(dst, "JPEG", quality=95, subsampling=0)
    return dst


ART_SPECS = [
    ("facade-onebit", "facade", "preset:onebit_ink"),
    ("facade-chars", "facade", [["pattern.chars", {"cell": 10, "contrast": 1.2}]]),
    ("facade-crosshatch", "facade", [["pattern.crosshatch", {"spacing": 6, "thickness": 0.5,
                                                              "levels": 4}]]),
    ("facade-amber", "facade", "preset:amber_terminal"),
    ("facade-crt", "facade", [["retro.scanlines", {"spacing": 4, "softness": 0.4}],
                              ["retro.crt", {"curvature": 0.3, "bloom": 0.5, "vignette": 0.45}]]),
    ("nebula-neon", "nebula", "preset:neon_noir"),
    ("nebula-duotone", "nebula", [["retro.duotone", {"shadow": "#3B0F2E", "highlight": "#F7C8DA",
                                                      "contrast": 1.15}]]),
    ("nebula-sort", "nebula", [["glitch.pixel_sort", {"direction": "horizontal", "key": "luminance",
                                                       "low": 0.2, "high": 0.75, "max_length": 320}]]),
    ("nebula-riso", "nebula", "preset:riso_two_ink"),
]

CARD_SPECS = [
    ("portrait-atkinson", "portrait",
     [["color.grayscale", {"mode": "luma"}],
      ["dither.error_diffusion", {"algorithm": "atkinson", "palette": "1bit",
                                  "strength": 1, "pixel": 3, "serpentine": True}]]),
    ("portrait-detail", "portrait", "preset:newsprint"),
]


def record_screen(drv: Driver, photo: Path) -> dict:
    """Record a real interaction: preset, parameter change, mask drag."""

    actions: dict[str, list] = {"marks": []}
    started = time.time()

    def mark(name: str) -> None:
        actions["marks"].append({"name": name, "t": round(time.time() - started, 3)})

    payload = {"b64": base64.b64encode(photo.read_bytes()).decode("ascii"),
               "name": photo.name, "mime": "image/jpeg"}
    drv.page.evaluate(JS_LOAD, payload)
    drv.page.wait_for_timeout(1200)
    mark("loaded")

    drv.page.evaluate("() => window.DSAPP.applyPreset('amber_terminal')")
    drv.page.wait_for_timeout(1400)
    mark("preset")

    drv.page.evaluate("() => window.DSAPP.setPage('params')")
    drv.page.wait_for_timeout(900)
    mark("params")

    # Реальная правка параметра через поле и ползунок эффекта.
    for value in ("16", "10", "6", "4"):
        drv.page.evaluate(
            """(value) => {
              const inputs = [...document.querySelectorAll('#inspector input[type=range]')];
              const target = inputs[0];
              if (!target) return;
              target.value = value;
              target.dispatchEvent(new Event('input', { bubbles: true }));
            }""",
            value,
        )
        drv.page.wait_for_timeout(1100)
    mark("params-sweep")

    drv.page.evaluate("() => window.DSAPP.setPage('mask')")
    drv.page.wait_for_timeout(700)
    drv.page.evaluate("() => window.DSAPP.addMask()")
    drv.page.wait_for_timeout(500)
    drv.page.evaluate("() => window.DSAPP.setMaskEditMode('rect')")
    box = drv.page.locator("#canvas").bounding_box()
    if box:
        x0, y0 = box["x"] + box["width"] * 0.24, box["y"] + box["height"] * 0.24
        x1, y1 = box["x"] + box["width"] * 0.76, box["y"] + box["height"] * 0.72
        drv.page.mouse.move(x0, y0)
        drv.page.mouse.down()
        for step in range(1, 13):
            drv.page.mouse.move(x0 + (x1 - x0) * step / 12, y0 + (y1 - y0) * step / 12)
            drv.page.wait_for_timeout(30)
        drv.page.mouse.up()
    drv.page.wait_for_timeout(1600)
    mark("mask")

    drv.page.evaluate("() => window.DSAPP.setPage('library')")
    drv.page.wait_for_timeout(900)
    drv.page.evaluate("() => window.DSEXPORT.open()")
    drv.page.wait_for_timeout(1500)
    mark("export-dialog")

    with drv.page.expect_download(timeout=60_000) as download:
        drv.page.evaluate("() => document.querySelector('#exportConfirm').click()")
    saved = OUT / "export-check.png"
    download.value.save_as(saved)
    drv.page.wait_for_timeout(1200)
    mark("exported")
    actions["export_file"] = str(saved)
    actions["export_bytes"] = saved.stat().st_size if saved.exists() else 0
    return actions


def main() -> int:
    ART.mkdir(parents=True, exist_ok=True)
    CARDS.mkdir(parents=True, exist_ok=True)
    saved: list[str] = []
    with Driver(viewport=(1440, 900), dpr=1.0) as drv:
        for name, subject, steps in ART_SPECS:
            photo = crop(subject, VERTICAL)
            drv.load_photo(photo, max_px=2400)
            if isinstance(steps, str):
                raw = drv.render_preset(steps.split(":", 1)[1])
            else:
                raw = drv.render(steps)
            path = ART / f"{name}.png"
            path.write_bytes(raw)
            saved.append(f"art/{name}.png {drv.last_render}")
            print(f"art {name}: {drv.last_render}")

        for name, subject, steps in CARD_SPECS:
            photo = crop(subject, CARD, anchor=(0.5, 0.40))
            drv.load_photo(photo, max_px=2400)
            raw = drv.render(steps) if not isinstance(steps, str) else drv.render_preset(
                steps.split(":", 1)[1])
            (CARDS / f"{name}.png").write_bytes(raw)
            print(f"card {name}: {drv.last_render}")

        # Скриншот-кадр интерфейса для сцены «Meet Dither Studio»
        drv.load_photo(crop("facade", CARD))
        drv.render_preset("amber_terminal")
        drv.page.evaluate("() => window.DSAPP.setPage('library')")
        drv.page.wait_for_timeout(1500)
        (OUT / "ui-main.png").write_bytes(drv.page.screenshot())
        drv.page.evaluate("() => window.DSAPP.setPage('params')")
        drv.page.wait_for_timeout(1200)
        (OUT / "ui-params.png").write_bytes(drv.page.screenshot())
        drv.page.evaluate("() => window.DSEXPORT.open()")
        drv.page.wait_for_timeout(1500)
        (OUT / "ui-export.png").write_bytes(drv.page.screenshot())
        drv.page.evaluate("() => document.querySelector('#exportDialog').close()")

        print("external requests:", drv.external_requests or "none")

    # Реальная запись экрана — отдельный контекст с record_video_dir.
    from playwright.sync_api import sync_playwright

    import subprocess
    import urllib.request

    port = 8133
    server = subprocess.Popen([sys.executable, str(ROOT / "tools" / "serve_web.py"),
                               "--port", str(port)],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=str(ROOT))
    try:
        for _ in range(80):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1):
                    break
            except Exception:
                time.sleep(0.25)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1440, "height": 900},
                                          record_video_dir=str(OUT / "raw"),
                                          record_video_size={"width": 1440, "height": 900})
            page = context.new_page()
            page.on("dialog", lambda dialog: dialog.accept())
            page.goto(f"http://127.0.0.1:{port}/app/", wait_until="networkidle")
            page.wait_for_function("() => window.DSAPP && window.DSAPP.state", timeout=40_000)
            page.wait_for_function("() => !document.querySelector('#exportBtn').disabled",
                                   timeout=40_000)
            page.evaluate("() => window.DS_I18N.setLanguage('en')")
            drv2 = Driver.__new__(Driver)  # лёгкая обёртка только для evaluate
            drv2.page = page
            actions = record_screen(drv2, crop("facade", CARD))
            video = page.video
            context.close()
            path = video.path()
        (OUT / "screen.webm").write_bytes(Path(path).read_bytes())
        (OUT / "actions.json").write_text(json.dumps(actions, ensure_ascii=False, indent=2),
                                          encoding="utf-8")
        print("recording:", (OUT / "screen.webm").stat().st_size // 1024, "KB")
        print("actions:", actions)
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()

    print("art files:", len(saved))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
