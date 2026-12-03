"""Page screenshot pass: full-page renders of the launch page in both locales.

Uses the same static server as the rest of the tooling (docs/ root), so paths are
exactly what GitHub Pages will serve.
"""

from __future__ import annotations

import subprocess
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ds_driver import ROOT  # noqa: E402

OUT = ROOT / "marketing" / "launch" / ".cache" / "site"
PORT = 8137


def wait(port: int) -> None:
    for _ in range(80):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/launch/", timeout=1):
                return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("server did not start")


def main() -> int:
    from playwright.sync_api import sync_playwright

    OUT.mkdir(parents=True, exist_ok=True)
    server = subprocess.Popen([sys.executable, str(ROOT / "tools" / "serve_web.py"),
                               "--port", str(PORT), "--root", str(ROOT / "docs")],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=str(ROOT))
    try:
        wait(PORT)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            for name, path, size, full in (
                ("en-desktop", "/launch/", (1440, 900), True),
                ("en-tablet", "/launch/", (768, 1024), True),
                ("en-mobile", "/launch/", (390, 844), True),
                ("ru-desktop", "/launch/ru/", (1440, 900), True),
                ("en-1920", "/launch/", (1920, 1080), False),
                ("en-1366", "/launch/", (1366, 768), False),
            ):
                page = browser.new_page(viewport={"width": size[0], "height": size[1]},
                                        device_scale_factor=1)
                page.goto(f"http://127.0.0.1:{PORT}{path}", wait_until="networkidle")
                page.wait_for_timeout(600)
                # прокрутка вниз и обратно: иначе loading="lazy" картинки не успевают
                page.evaluate(
                    """async () => {
                      const step = window.innerHeight * 0.8;
                      for (let y = 0; y < document.body.scrollHeight; y += step) {
                        window.scrollTo(0, y);
                        await new Promise(r => setTimeout(r, 90));
                      }
                      window.scrollTo(0, 0);
                      await new Promise(r => setTimeout(r, 400));
                    }"""
                )
                page.wait_for_load_state("networkidle")
                page.wait_for_timeout(500)
                target = OUT / f"{name}.png"
                page.screenshot(path=str(target), full_page=full)
                height = page.evaluate("() => document.documentElement.scrollHeight")
                print(f"{name}: {size[0]}x{size[1]} page {height}px -> {target.name}")
                page.close()

            # интерактив: ползунок до/после и переключение примеров
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.goto(f"http://127.0.0.1:{PORT}/launch/", wait_until="networkidle")
            frame = page.locator('.ba-pane.is-active [data-slider]')
            frame.scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            box = frame.bounding_box()
            page.mouse.move(box["x"] + box["width"] * 0.2, box["y"] + box["height"] / 2)
            page.mouse.down()
            page.mouse.move(box["x"] + box["width"] * 0.8, box["y"] + box["height"] / 2, steps=12)
            page.mouse.up()
            page.wait_for_timeout(300)
            ratio = page.evaluate(
                "() => document.querySelector('.ba-pane.is-active [data-handle]').style.left")
            print("slider after drag:", ratio)
            page.screenshot(path=str(OUT / "en-slider.png"))
            page.click('.ba-tab[data-pair="nebula"]')
            page.wait_for_timeout(400)
            active = page.evaluate(
                "() => document.querySelector('.ba-pane.is-active').getAttribute('data-pane')")
            print("active pane after tab click:", active)
            page.locator("#effects").scroll_into_view_if_needed()
            page.wait_for_timeout(600)
            page.screenshot(path=str(OUT / "en-effects.png"))
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

