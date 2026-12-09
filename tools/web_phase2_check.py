"""Phase 2 UI/UX checks and screenshots for the web app.

Запускает приложение в Chromium, проходит все рабочие состояния, сохраняет
скриншоты в docs/qa/phase2 и проверяет раскладку:

* нет горизонтального переполнения на 1440 / 1024 / 768 / 390;
* холст — главный элемент и остаётся в кадре;
* ручки панелей меняют ширину и запоминают её после перезагрузки;
* левая панель сворачивается и разворачивается, состояние переживает reload;
* инспектор скрывается и возвращается, состояние переживает reload;
* параметры помечают изменённые значения;
* диалог экспорта, библиотека, Pipeline, маска и мобильные шторки работают.

Требуется Playwright и Chromium:
    python tools/web_phase2_check.py --chromium "C:\\...\\msedge.exe"
"""

from __future__ import annotations

import argparse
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
from web_qa import dismiss_start_screen

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "docs" / "qa" / "phase2"
PORT = 8777
URL = f"http://127.0.0.1:{PORT}/app/?lang=ru"

VIEWPORTS = [(1440, 900), (1024, 768), (768, 900), (390, 844)]


def wait_for_server(port: int = PORT, timeout: float = 15.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("local web server did not start")


def main() -> int:
    parser = argparse.ArgumentParser(description="Phase 2 UI checks")
    parser.add_argument("--chromium", default="")
    parser.add_argument("--port", type=int, default=PORT)
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    url = f"http://127.0.0.1:{args.port}/app/?lang=ru"
    SHOTS.mkdir(parents=True, exist_ok=True)

    passed = 0
    failed = 0

    def check(name: str, ok: bool, detail: str = "") -> None:
        nonlocal passed, failed
        if ok:
            passed += 1
            print(f"ok   {name}" + (f" — {detail}" if detail else ""))
        else:
            failed += 1
            print(f"FAIL {name}" + (f" — {detail}" if detail else ""))

    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(args.port)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(ROOT),
    )
    errors: list[str] = []
    try:
        wait_for_server(port=args.port)
        with sync_playwright() as playwright:
            browser = launch_browser(playwright, args.chromium or "")
            with tempfile.TemporaryDirectory() as _tmp:
                context = browser.new_context(viewport={"width": 1600, "height": 900})
                page = context.new_page()
                page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
                page.on(
                    "console",
                    lambda message: errors.append(f"console: {message.text}")
                    if message.type == "error"
                    else None,
                )
                page.goto(url, wait_until="networkidle")
                dismiss_start_screen(page)
                wait_for_js(page, "() => window.DSAPP && window.DSAPP.state.busy === false", timeout=30_000)
                page.wait_for_timeout(1800)

                def shot(name: str) -> None:
                    page.screenshot(path=str(SHOTS / name))

                # --- 1. загруженное изображение / библиотека -------------------
                shot("01-workspace.png")
                layout = page.evaluate(
                    """() => {
                        const shell = document.querySelector('#shell').getBoundingClientRect();
                        const stage = document.querySelector('.stage').getBoundingClientRect();
                        const canvas = document.querySelector('#canvas').getBoundingClientRect();
                        const side = document.querySelector('#inspector').getBoundingClientRect();
                        const insp = document.querySelector('#cinspector').getBoundingClientRect();
                        return {
                            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                            stage: Math.round(stage.width),
                            canvas: Math.round(canvas.width),
                            side: Math.round(side.width),
                            insp: Math.round(insp.width),
                            stageShare: stage.width / shell.width,
                        };
                    }"""
                )
                check("нет горизонтального переполнения", layout["overflow"] <= 0, str(layout["overflow"]))
                check("холст занимает основную площадь", layout["stageShare"] > 0.42, f"{layout['stageShare']:.0%}")
                check("панели не нулевой ширины", layout["side"] >= 240 and layout["insp"] >= 260, str(layout))

                # --- 2. выбор эффекта и параметры ----------------------------
                page.locator("#libraryList .library-item .effect-btn").nth(1).click()
                page.wait_for_timeout(1200)
                shot("02-effect-params.png")
                modified = page.evaluate(
                    """() => {
                        const step = window.DSAPP.currentStep();
                        const row = Array.from(document.querySelectorAll('#paramsPanel .prow[data-param]'))
                            .find((item) => item.querySelector('input[type="range"]'));
                        if (!row) return { hasRows: false };
                        const input = row.querySelector('input[type="range"]');
                        const min = Number(input.min || 0);
                        const max = Number(input.max || 1);
                        input.value = String(Number(input.value) >= max ? min : max);
                        input.dispatchEvent(new Event('input', { bubbles: true }));
                        input.dispatchEvent(new Event('change', { bubbles: true }));
                        return {
                            hasRows: true,
                            changed: row.classList.contains('is-modified'),
                            step: Boolean(step),
                        };
                    }"""
                )
                page.wait_for_timeout(700)
                check("параметры помечают изменённые значения", modified["hasRows"] and modified["changed"], str(modified))

                # --- 3. Pipeline ---------------------------------------------
                page.click('.rail-btn[data-page="pipeline"]')
                page.wait_for_timeout(500)
                shot("03-pipeline.png")
                pipeline = page.evaluate("() => ({ steps: window.DSAPP.state.pipeline.length, items: document.querySelectorAll('#pipelineList .pitem').length })")
                check("Pipeline показывает все шаги", pipeline["steps"] == pipeline["items"] and pipeline["steps"] > 0, str(pipeline))

                # --- 4. маска ------------------------------------------------
                page.click('.rail-btn[data-page="mask"]')
                page.wait_for_timeout(600)
                shot("04-mask.png")

                # --- 5. экспорт ----------------------------------------------
                page.click("#exportBtn")
                wait_for_js(page, "() => document.querySelector('#exportDialog').open", timeout=5_000)
                page.wait_for_timeout(300)
                shot("05-export.png")
                check("диалог экспорта открылся", page.evaluate("() => document.querySelector('#exportDialog').open"))
                page.keyboard.press("Escape")
                page.wait_for_timeout(300)

                # --- 6. свёрнутая панель -------------------------------------
                page.click('.rail-btn[data-page="library"]')
                page.wait_for_timeout(400)
                page.click("#sideToggleBtn")
                page.wait_for_timeout(500)
                collapsed = page.evaluate(
                    """() => ({
                        class: document.querySelector('#shell').classList.contains('side-collapsed'),
                        side: document.querySelector('#inspector').getBoundingClientRect().width,
                        stage: document.querySelector('.stage').getBoundingClientRect().width,
                    })"""
                )
                shot("06-panel-collapsed.png")
                check("левая панель сворачивается и отдаёт место холсту", collapsed["class"] and collapsed["side"] == 0, str(collapsed))
                page.reload(wait_until="networkidle")
                dismiss_start_screen(page)
                wait_for_js(page, "() => window.DSAPP && window.DSAPP.state.busy === false", timeout=30_000)
                page.wait_for_timeout(800)
                persisted = page.evaluate("() => document.querySelector('#shell').classList.contains('side-collapsed')")
                check("свёрнутость панели переживает перезагрузку", persisted, str(persisted))
                page.click("#sideToggleBtn")
                page.wait_for_timeout(500)

                # --- 7. ширина панелей и запоминание -------------------------
                handle = page.query_selector("#inspSplitter")
                box = handle.bounding_box() if handle else None
                if box:
                    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + 200)
                    page.mouse.down()
                    page.mouse.move(box["x"] - 60, box["y"] + 200, steps=6)
                    page.mouse.up()
                    page.wait_for_timeout(400)
                width_after = page.evaluate("() => Math.round(document.querySelector('#cinspector').getBoundingClientRect().width)")
                stored = page.evaluate("() => localStorage.getItem('ds.inspWidth')")
                check("инспектор меняет ширину ручкой", width_after >= 300, f"{width_after}px, stored={stored}")
                page.reload(wait_until="networkidle")
                dismiss_start_screen(page)
                wait_for_js(page, "() => window.DSAPP && window.DSAPP.state.busy === false", timeout=30_000)
                page.wait_for_timeout(700)
                width_reload = page.evaluate("() => Math.round(document.querySelector('#cinspector').getBoundingClientRect().width)")
                check("ширина инспектора переживает перезагрузку", abs(width_reload - width_after) <= 2, f"{width_reload}px")

                # --- 8. скрытие инспектора -----------------------------------
                page.click("#inspectorHideBtn")
                page.wait_for_timeout(500)
                hidden = page.evaluate("() => document.querySelector('#cinspector').hidden")
                check("инспектор скрывается", hidden, str(hidden))
                page.click("#panelBtn")
                page.wait_for_timeout(500)
                restored = page.evaluate("() => !document.querySelector('#cinspector').hidden")
                check("инспектор возвращается кнопкой в шапке", restored, str(restored))

                # --- 9. узкие окна -------------------------------------------
                for width, height in VIEWPORTS[:3]:
                    page.set_viewport_size({"width": width, "height": height})
                    page.wait_for_timeout(500)
                    overflow = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
                    canvas_ok = page.evaluate("() => document.querySelector('#canvas').getBoundingClientRect().width > 100")
                    check(f"раскладка {width}×{height}: без переполнения и с холстом", overflow <= 0 and canvas_ok, f"overflow={overflow}")

                # --- 10. телефон ---------------------------------------------
                page.evaluate("() => { localStorage.removeItem('ds.sideCollapsed'); localStorage.removeItem('ds.inspector'); }")
                page.set_viewport_size({"width": 390, "height": 844})
                page.reload(wait_until="networkidle")
                dismiss_start_screen(page)
                wait_for_js(page, "() => window.DSAPP && window.DSAPP.state.busy === false", timeout=30_000)
                page.wait_for_timeout(1200)
                shot("07-mobile-canvas.png")
                mobile = page.evaluate(
                    """() => ({
                        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                        topbar: document.querySelector('.topbar').getBoundingClientRect().height,
                        tabbar: getComputedStyle(document.querySelector('#tabbar')).display,
                        canvas: document.querySelector('#canvas').getBoundingClientRect().width,
                    })"""
                )
                check("телефон 390: без переполнения", mobile["overflow"] <= 0, str(mobile))
                check("телефон: нижняя навигация видна", mobile["tabbar"] != "none", mobile["tabbar"])

                page.click('#tabbar [data-tab="library"]')
                page.wait_for_timeout(600)
                page.screenshot(path=str(SHOTS / "08-mobile-library.png"))
                sheet = page.evaluate("() => document.querySelector('#inspector').dataset.open")
                check("телефон: библиотека открывается шторкой", sheet == "1", str(sheet))
                page.click('#tabbar [data-tab="params"]')
                page.wait_for_timeout(500)
                page.screenshot(path=str(SHOTS / "09-mobile-params.png"))
                page.click('#moreTabBtn')
                page.wait_for_timeout(500)
                page.screenshot(path=str(SHOTS / "10-mobile-project.png"))
                page.click('#moreCloseBtn')
                page.wait_for_timeout(250)

                # --- 11. пустое состояние ------------------------------------
                page.set_viewport_size({"width": 1440, "height": 900})
                page.evaluate("() => window.DSAPP.clearWorkspace()")
                page.wait_for_timeout(600)
                shot("11-empty.png")
                empty = page.evaluate(
                    """() => ({
                        visible: !document.querySelector('#emptyState').hidden,
                        toolbar: getComputedStyle(document.querySelector('.canvas-dock')).display,
                    })"""
                )
                check("пустое состояние показывает подсказку и прячет зум", empty["visible"] and empty["toolbar"] == "none", str(empty))

                check("нет ошибок в консоли браузера", not errors, "; ".join(errors[:3]))
                context.close()
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)

    print(f"\nphase 2 checks: {passed} passed, {failed} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
