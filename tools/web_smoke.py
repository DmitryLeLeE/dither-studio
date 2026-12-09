"""Browser smoke test for the static web app.

Requires the optional Playwright Python package and Chromium:
    python -m pip install playwright
    python -m playwright install chromium
    python tools/web_smoke.py
"""

from __future__ import annotations

import argparse
import os
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

try:
    from browser_launch import launch_browser, wait_for_js
except ImportError:
    from tools.browser_launch import launch_browser, wait_for_js


ROOT = Path(__file__).resolve().parents[1]
PORT = 8768
URL = f"http://127.0.0.1:{PORT}/app/"


def wait_for_server(port: int = PORT, timeout: float = 15.0) -> None:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with opener.open(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("local web server did not start")


def _find_chromium(explicit: str) -> str:
    if explicit:
        return explicit
    cache = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"
    if cache.is_dir():
        candidates = sorted(
            cache.glob("chromium-*/chrome-win64/chrome.exe"),
            key=lambda path: path.stat().st_mtime,
            reverse=True,
        )
        if candidates:
            return str(candidates[0])
    return ""



def dismiss_start_screen(page) -> None:
    """2.6: стартовый экран перекрывает редактор — смоук проверяет редактор.

    Экран показывается не мгновенно (boot приложения + отложенный показ),
    поэтому ждём и пробуем дважды.
    """
    script = """() => {
      if (window.DSA_START && window.DSA_START.isVisible && window.DSA_START.isVisible()) {
        window.DSA_START.hide(true);
        return true;
      }
      return false;
    }"""
    for _ in range(4):
        page.wait_for_timeout(1100)
        if page.evaluate(script):
            page.wait_for_timeout(300)
            return


def canvas_signature(page) -> int:
    """Colour checksum of the visible canvas (catches tint changes)."""

    return int(
        page.evaluate(
            """() => {
                const canvas = document.querySelector('#canvas');
                const width = Math.min(96, canvas.width);
                const height = Math.min(96, canvas.height);
                const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
                let sum = 0;
                for (let i = 0; i < data.length; i += 4) {
                    sum = (sum + data[i] + data[i + 1] * 3 + data[i + 2] * 7) % 1000000007;
                }
                return sum;
            }"""
        )
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Browser smoke test for the web app")
    parser.add_argument(
        "--chromium",
        default="",
        help="Путь к chrome.exe, если браузер Playwright не установлен (офлайн-сборка)",
    )
    parser.add_argument("--port", type=int, default=PORT)
    args = parser.parse_args()
    port = args.port
    url = f"http://127.0.0.1:{port}/app/"
    sys.stdout.reconfigure(errors="replace")
    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(port)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(ROOT),
    )
    errors: list[str] = []
    try:
        wait_for_server(port=port)
        with sync_playwright() as playwright:
            browser = launch_browser(playwright, args.chromium or "")
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
            page.on(
                "console",
                lambda message: errors.append(f"console: {message.text}")
                if message.type == "error"
                else None,
            )
            page.goto(url, wait_until="networkidle")
            dismiss_start_screen(page)
            wait_for_js(page, 
                "() => !document.querySelector('#exportBtn').disabled",
                timeout=30_000,
            )
            wait_for_js(page, 
                "() => document.querySelector('#statusText').textContent.includes('Web Worker')",
                timeout=30_000,
            )
            width, height = page.eval_on_selector("#canvas", "canvas => [canvas.width, canvas.height]")
            assert (width, height) == (1200, 800), (width, height)
            print(f"initial canvas: {width}x{height}")

            # Счётчик библиотеки: общее число берётся из реестра, а поиск и
            # фильтр показывают «N из M»; список и счётчик не расходятся.
            registry = int(page.evaluate("() => window.DSA.effectIds.length"))

            def counter_state() -> tuple[int, int, int]:
                return (
                    int(page.get_attribute("#effectCount", "data-total")),
                    int(page.get_attribute("#effectCount", "data-visible")),
                    page.eval_on_selector_all(".library-item", "els => els.length"),
                )

            assert counter_state() == (registry, registry, registry), counter_state()
            page.fill("#searchInput", "zzzzzz")
            page.wait_for_timeout(300)
            assert counter_state() == (registry, 0, 0), counter_state()
            page.fill("#searchInput", "pixel")
            page.wait_for_timeout(300)
            total, visible, items = counter_state()
            assert total == registry and 0 < visible == items < registry, counter_state()
            page.fill("#searchInput", "")
            page.wait_for_timeout(300)
            assert counter_state() == (registry, registry, registry), counter_state()
            print(f"library counter: {registry} effects, search/filter counts OK")

            initial_steps = int(
                page.eval_on_selector(
                    "#pipelineCount",
                    "el => (el.textContent.match(/\\d+/) || ['0'])[0]",
                )
            )
            page.locator('[data-effect="dither.ordered"]').click()
            wait_for_js(page, 
                f"() => parseInt(document.querySelector('#pipelineCount').textContent, 10) === {initial_steps + 1}",
                timeout=5_000,
            )
            wait_for_js(page, 
                "() => document.querySelector('#statusText').textContent.includes('Web Worker')",
                timeout=30_000,
            )
            print(f"pipeline: {initial_steps + 1} steps")

            page.check("#compareChk")
            page.locator("#compareRange").fill("40")
            page.wait_for_timeout(250)
            assert page.is_visible("#canvasLabels")
            print("compare: visible")

            page.uncheck("#compareChk")
            page.wait_for_timeout(250)
            before = canvas_signature(page)
            if page.locator("#toneFold").count() and not page.evaluate("document.querySelector('#toneFold').open"):
                page.click("#toneFold summary")
                page.wait_for_timeout(150)
            page.check("#tintEnabled")
            page.select_option("#tintMode", "multiply")
            page.locator("#tintOpacity").fill("100")
            page.wait_for_timeout(1200)
            wait_for_js(page, 
                "() => document.querySelector('#statusText').textContent.includes('Web Worker')"
                " && !document.querySelector('#statusText').textContent.includes('Рендер')",
                timeout=30_000,
            )
            after = canvas_signature(page)
            assert after != before, "tint did not change the canvas"
            assert page.evaluate("() => document.querySelector('#tintHex').textContent") == "#00D5FF"
            print("tint: canvas changed")
            page.uncheck("#tintEnabled")
            page.wait_for_timeout(1200)
            wait_for_js(page, 
                "() => document.querySelector('#statusText').textContent.includes('Web Worker')"
                " && !document.querySelector('#statusText').textContent.includes('Рендер')",
                timeout=30_000,
            )

            with tempfile.TemporaryDirectory() as tmp:
                page.click("#exportBtn")
                wait_for_js(page, "() => document.querySelector('#exportDialog').open", timeout=5_000)
                with page.expect_download(timeout=60_000) as download:
                    page.click("#exportConfirm")
                target = Path(tmp) / "export.png"
                download.value.save_as(target)
                size = target.stat().st_size
                assert size > 10_000, size
                print(f"export: {size} bytes")

                wait_for_js(page, "() => !document.querySelector('#exportDialog').open", timeout=10_000)
                # «Сохранить проект» уехало в меню «Ещё» (левая панель, нижняя кнопка).
                page.click("#moreBtn")
                page.wait_for_timeout(400)
                page.click("#saveProjectSide")
                wait_for_js(page, "() => document.querySelector('#projectDialog').open", timeout=5_000)
                page.fill("#projectNameInput", "smoke-project")
                with page.expect_download(timeout=60_000) as download:
                    page.click("#projectSaveConfirm")
                project = Path(tmp) / "smoke.dstudio"
                download.value.save_as(project)
                assert project.stat().st_size > 1_000, project.stat().st_size
                print(f"project: {project.stat().st_size} bytes")

            # mobile: bottom sheets must open and stay inside the viewport
            mobile = browser.new_page(viewport={"width": 390, "height": 844})
            mobile_errors: list[str] = []
            mobile.on("pageerror", lambda error: mobile_errors.append(str(error)))
            mobile.goto(url, wait_until="networkidle")
            dismiss_start_screen(mobile)
            mobile.wait_for_timeout(1_500)
            mobile.click('#tabbar [data-tab="library"]')
            mobile.wait_for_timeout(400)
            assert int(mobile.get_attribute("#effectCount", "data-total")) == registry
            assert int(mobile.get_attribute("#effectCount", "data-visible")) == registry
            assert mobile.get_attribute("#inspector", "data-open") == "1"
            box = mobile.eval_on_selector(
                "#inspector",
                "el => { const r = el.getBoundingClientRect(); return [r.top, r.bottom, window.innerHeight]; }",
            )
            assert 0 <= box[0] < box[2] and box[1] <= box[2] + 1, box
            mobile.click("#moreTabBtn")
            mobile.wait_for_timeout(400)
            assert mobile.eval_on_selector("#moreDialog", "el => el.open") is True
            mobile.click("#moreCloseBtn")
            mobile.wait_for_timeout(250)
            assert not mobile_errors, mobile_errors
            print("mobile: bottom sheets OK")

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
