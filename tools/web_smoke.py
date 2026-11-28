"""Browser smoke test for the static web app.

Requires the optional Playwright Python package and Chromium:
    python -m pip install playwright
    python -m playwright install chromium
    python tools/web_smoke.py
"""

from __future__ import annotations

import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PORT = 8768
URL = f"http://127.0.0.1:{PORT}/app/"


def wait_for_server(timeout: float = 15.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("local web server did not start")


def main() -> int:
    sys.stdout.reconfigure(errors="replace")
    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(PORT)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(ROOT),
    )
    errors: list[str] = []
    try:
        wait_for_server()
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
            page.on(
                "console",
                lambda message: errors.append(f"console: {message.text}")
                if message.type == "error"
                else None,
            )
            page.goto(URL, wait_until="networkidle")
            page.wait_for_function(
                "() => !document.querySelector('#exportBtn').disabled",
                timeout=30_000,
            )
            page.wait_for_function(
                "() => document.querySelector('#statusText').textContent.includes('Web Worker')",
                timeout=30_000,
            )
            width, height = page.eval_on_selector("#canvas", "canvas => [canvas.width, canvas.height]")
            assert (width, height) == (1200, 800), (width, height)
            print(f"initial canvas: {width}x{height}")

            page.locator('[data-effect="dither.ordered"]').click()
            page.wait_for_function(
                "() => document.querySelector('#pipelineCount').textContent.trim().startsWith('3')",
                timeout=5_000,
            )
            page.wait_for_function(
                "() => document.querySelector('#statusText').textContent.includes('Web Worker')",
                timeout=30_000,
            )
            print("pipeline: 3 steps")

            page.check("#compareChk")
            page.locator("#compareRange").fill("40")
            page.wait_for_timeout(250)
            assert page.is_visible("#canvasLabels")
            print("compare: visible")

            with tempfile.TemporaryDirectory() as tmp:
                with page.expect_download(timeout=60_000) as download:
                    page.click("#exportBtn")
                target = Path(tmp) / "export.png"
                download.value.save_as(target)
                size = target.stat().st_size
                assert size > 10_000, size
                print(f"export: {size} bytes")

            assert not errors, errors
            print("browser smoke: OK")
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
