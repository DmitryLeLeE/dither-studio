"""Capture real interface screenshots of the web app in both locales.

The app is driven by Playwright: real clicks, real canvas drags, real dialogs.
Nothing here paints a mock-up — if an action fails, the shot is skipped and
reported, not faked.

Output: marketing/launch/assets/ui/{app-main,app-params,app-presets,app-mask,
app-compare,app-export,app-batch,app-mobile}-{en,ru}.webp
"""

from __future__ import annotations

import base64
import sys
from io import BytesIO
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ds_driver import JS_LOAD, ROOT, Driver  # noqa: E402

LAUNCH = ROOT / "marketing" / "launch"
ASSETS = LAUNCH / "assets"
UI = ASSETS / "ui"


def to_webp(src: Path | bytes, dst: Path, quality: int = 88) -> Path:
    dst.parent.mkdir(parents=True, exist_ok=True)
    im = Image.open(BytesIO(src)) if isinstance(src, (bytes, bytearray)) else Image.open(src)
    im = im.convert("RGB")
    im.save(dst, "WEBP", quality=quality, method=6)
    return dst


def wait_render(drv: Driver, timeout: int = 90_000) -> None:
    drv.page.wait_for_function(
        "() => { const t = document.querySelector('#statusText');"
        " return t && !t.textContent.includes('Рендер') && !t.textContent.includes('Rendering'); }",
        timeout=timeout,
    )
    drv.page.wait_for_timeout(300)


def setup_frame(drv: Driver, crop: Path) -> None:
    payload = {"b64": base64.b64encode(crop.read_bytes()).decode("ascii"),
               "name": crop.name, "mime": "image/jpeg"}
    drv.page.evaluate(JS_LOAD, payload)
    drv.page.evaluate("(k) => window.DSAPP.applyPreset(k)", "amber_terminal")
    wait_render(drv)
    drv.page.evaluate(
        "() => { const ds = window.DSAPP; const last = ds.state.pipeline[ds.state.pipeline.length - 1];"
        " if (last) ds.selectStep(last.uid); }"
    )
    drv.page.wait_for_timeout(400)


def capture(lang: str, crop: Path) -> tuple[list[str], list[str]]:
    shots: list[str] = []
    failures: list[str] = []

    def run(drv: Driver, name: str, action) -> None:
        try:
            action(drv.page)
            raw = drv.page.screenshot()
            out = to_webp(raw, UI / f"{name}-{lang}.webp")
            print(f"  {name}-{lang}: {out.stat().st_size // 1024} KB")
            shots.append(f"{name}-{lang}")
        except Exception as error:  # noqa: BLE001 - отчёт вместо падения
            failures.append(f"{name}-{lang}: {type(error).__name__}: {str(error).splitlines()[0]}")
            print(f"  FAILED {name}-{lang}: {error}")

    with Driver(viewport=(1600, 1000), dpr=1.0) as drv:
        drv.set_lang(lang)
        setup_frame(drv, crop)

        def main_page(page):
            page.evaluate("() => window.DSAPP.setPage('library')")
            page.wait_for_timeout(800)

        run(drv, "app-main", main_page)

        def params_page(page):
            page.evaluate("() => window.DSAPP.setPage('params')")
            page.wait_for_timeout(800)

        run(drv, "app-params", params_page)

        def presets_page(page):
            page.evaluate("() => window.DSAPP.setPage('library')")
            page.wait_for_timeout(300)
            page.evaluate("() => window.DSAPP.setLibraryMode('presets')")
            page.wait_for_timeout(3500)
            page.wait_for_function(
                "() => !document.querySelector('#statusText').textContent.includes('Рендер')",
                timeout=120_000,
            )
            page.wait_for_timeout(500)

        run(drv, "app-presets", presets_page)

        def mask_page(page):
            page.evaluate("() => window.DSAPP.setLibraryMode('effects')")
            page.evaluate("() => window.DSAPP.setPage('mask')")
            page.wait_for_timeout(700)
            page.evaluate("() => window.DSAPP.addMask()")
            page.wait_for_timeout(400)
            page.evaluate("() => window.DSAPP.setMaskEditMode('rect')")
            box = page.locator("#canvas").bounding_box()
            if not box:
                raise RuntimeError("canvas has no box")
            x0, y0 = box["x"] + box["width"] * 0.28, box["y"] + box["height"] * 0.22
            x1, y1 = box["x"] + box["width"] * 0.58, box["y"] + box["height"] * 0.78
            page.mouse.move(x0, y0)
            page.mouse.down()
            page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, steps=8)
            page.mouse.move(x1, y1, steps=8)
            page.mouse.up()
            page.wait_for_timeout(1200)
            wait_render(drv)

        run(drv, "app-mask", mask_page)

        # Чистое состояние без перезагрузки страницы: автосейв открыл бы диалог
        # восстановления и перекрыл снимок. Выходим из режима маски и снимаем
        # ограничение — pipeline остаётся тем же.
        drv.page.evaluate(
            """() => {
              const ds = window.DSAPP;
              try { ds.exitMaskSession(); } catch (e) { /* уже вышли */ }
              ds.setMaskEditMode('select');
              if (ds.state.global) ds.state.global.enabled = false;
              ds.state.masks = [];
              ds.setPage('library');
              ds.refreshAfterPipeline();
            }"""
        )
        wait_render(drv)
        drv.page.wait_for_timeout(600)

        def compare(page):
            # Клик через Playwright иногда перехватывает тост/диалог — управляем
            # тем же чекбоксом и ползунком, что и пользователь.
            page.evaluate(
                "() => { const c = document.querySelector('#compareChk');"
                " if (!c.checked) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); } }"
            )
            page.evaluate(
                "() => { const r = document.querySelector('#compareRange'); r.value = '42';"
                " r.dispatchEvent(new Event('input', { bubbles: true })); }"
            )
            page.wait_for_timeout(1000)

        run(drv, "app-compare", compare)

        def export_dialog(page):
            page.evaluate(
                "() => { const c = document.querySelector('#compareChk');"
                " if (c.checked) { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); } }"
            )
            page.evaluate("() => window.DSEXPORT.open()")
            page.wait_for_function("() => document.querySelector('#exportDialog').open", timeout=10_000)
            page.wait_for_timeout(800)

        run(drv, "app-export", export_dialog)

        def batch_dialog(page):
            page.evaluate("() => document.querySelector('#exportDialog').close()")
            page.evaluate("() => { document.querySelector('#moreBtn').click(); }")
            page.wait_for_timeout(400)
            page.evaluate("() => document.querySelector('#batchBtn').click()")
            page.wait_for_function("() => document.querySelector('#batchDialog').open", timeout=10_000)
            page.wait_for_timeout(700)

        run(drv, "app-batch", batch_dialog)

        def mobile_shot(page):
            page.evaluate("() => document.querySelector('#batchDialog').close()")

        try:
            mobile_shot(drv.page)
        except Exception:  # noqa: BLE001
            pass

        # мобильная раскладка — отдельный контекст
        try:
            mobile = drv.browser.new_context(viewport={"width": 390, "height": 844},
                                             device_scale_factor=2, is_mobile=True, has_touch=True)
            mpage = mobile.new_page()
            mpage.goto(drv.url, wait_until="networkidle")
            mpage.wait_for_function("() => window.DSAPP && window.DSAPP.state", timeout=40_000)
            mpage.evaluate("(l) => window.DS_I18N.setLanguage(l)", lang)
            payload = {"b64": base64.b64encode(crop.read_bytes()).decode("ascii"),
                       "name": crop.name, "mime": "image/jpeg"}
            mpage.evaluate(JS_LOAD, payload)
            mpage.evaluate("(k) => window.DSAPP.applyPreset(k)", "gameboy_camera")
            mpage.wait_for_timeout(3000)
            out = to_webp(mpage.screenshot(), UI / f"app-mobile-{lang}.webp")
            print(f"  app-mobile-{lang}: {out.stat().st_size // 1024} KB")
            shots.append(f"app-mobile-{lang}")
            mobile.close()
        except Exception as error:  # noqa: BLE001
            failures.append(f"app-mobile-{lang}: {type(error).__name__}: {str(error).splitlines()[0]}")

        print("  external requests:", drv.external_requests or "none")
        print("  page errors:", drv.page_errors or "none")
    return shots, failures


def main() -> int:
    UI.mkdir(parents=True, exist_ok=True)
    crop = LAUNCH / ".cache" / "crops" / "facade-1200x900.jpg"
    if not crop.exists():
        from build_assets import crop_to

        crop = crop_to("facade", (1200, 900))
    all_shots: list[str] = []
    all_failures: list[str] = []
    for lang in ("en", "ru"):
        print(f"--- {lang}")
        shots, failures = capture(lang, crop)
        all_shots += shots
        all_failures += failures

    # real PySide6 window of the Windows build 1.1.0; the web app has its own shots above
    desktop_src = ROOT / "docs" / "screenshots" / "after-desktop-mask.png"
    if desktop_src.exists():
        out = to_webp(desktop_src, UI / "windows-app.webp", quality=85)
        print(f"windows-app: {out.stat().st_size // 1024} KB")
        all_shots.append("windows-app")

    print("shots:", ", ".join(all_shots))
    if all_failures:
        print("FAILURES:")
        for line in all_failures:
            print(" -", line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
