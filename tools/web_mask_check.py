"""Browser check for the canvas-mask page and the delete-step controls.

Covers what the Node tests cannot: the mask section in the real browser, the
"draw" button switching to a freeform outline, the global mask compositing in
the preview, and deleting an effect from the effect page.

Requires the optional Playwright Python package and Chromium:
    python -m pip install playwright
    python -m playwright install chromium
    python tools/web_mask_check.py
"""

from __future__ import annotations

import argparse
import sys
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
PORT = 8769
CHROME_LAYOUTS = ((1440, 900, "desktop"), (390, 844, "mobile"))


def wait_for_server(port: int, timeout: float = 15.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("local web server did not start")


def open_page(page, name: str, mobile: bool) -> None:
    if mobile:
        page.click(f'#tabbar [data-tab="{name}"]')
    else:
        btn = page.locator(f'.rail-btn[data-page="{name}"]')
        if name == "params" and btn.is_hidden():
            return
        btn.click()
    page.wait_for_timeout(350)


def drag(page, box, points) -> None:
    first = points[0]
    page.mouse.move(box["x"] + box["width"] * first[0], box["y"] + box["height"] * first[1])
    page.mouse.down()
    for fx, fy in points[1:]:
        page.mouse.move(box["x"] + box["width"] * fx, box["y"] + box["height"] * fy, steps=6)
    page.mouse.up()


def wait_idle(page, timeout: int = 20000) -> None:
    """Ждём завершения очереди рендера, а не фиксированные миллисекунды.

    С фазы 5 превью идёт через очередь (один кадр в полёте), поэтому после
    перетаскивания маски кадр может прийти позже прежних 700–800 мс. Ждём,
    пока очередь опустеет И кадр не менялся 500 мс: иначе можно поймать
    промежуточный быстрый кадр между двумя запросами.
    """
    wait_for_js(page, 
        """async () => {
            const app = window.DSAPP;
            let last = app.state.renderStamp;
            let stable = performance.now();
            const started = performance.now();
            while (performance.now() - started < 20000) {
                await new Promise((resolve) => setTimeout(resolve, 50));
                if (document.body.classList.contains('is-busy') || app.state.renderStamp !== last) {
                    last = app.state.renderStamp;
                    stable = performance.now();
                } else if (performance.now() - stable > 500) {
                    return true;
                }
            }
            return false;
        }""",
        timeout=timeout,
    )
    page.wait_for_timeout(100)


def check_layout(browser, width: int, height: int, tag: str, errors: list[str]) -> None:
    mobile = width <= 900
    page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
    page.on("pageerror", lambda error: errors.append(f"{tag} pageerror: {error}"))
    page.on(
        "console",
        lambda message: errors.append(f"{tag} console: {message.text}")
        if message.type == "error"
        else None,
    )
    page.goto(f"http://127.0.0.1:{PORT}/app/?lang=ru", wait_until="networkidle")
    dismiss_start_screen(page)
    page.wait_for_timeout(1400)

    # Два эффекта поверх демо-снимка, чтобы маска влияла на видимый результат.
    open_page(page, "library", mobile)
    page.click('[data-effect="dither.ordered"]')
    page.wait_for_timeout(600)
    if mobile:
        page.evaluate("() => window.DSPRO.closeSheet(true)")
    open_page(page, "library", mobile)
    page.click('[data-effect="color.palette"]')
    page.wait_for_timeout(900)
    if mobile:
        page.evaluate("() => window.DSPRO.closeSheet(true)")

    open_page(page, "params", mobile)
    assert page.is_visible("#deleteStepBtn") and not page.is_disabled("#deleteStepBtn"), \
        f"{tag}: «Удалить шаг» недоступна"
    if mobile:
        assert page.is_visible("#backToLibraryBtn"), f"{tag}: нет кнопки «← Эффекты»"
        page.click("#backToLibraryBtn")
        page.wait_for_timeout(250)
        assert page.evaluate('() => window.DSAPP.state.page') == "library", f"{tag}: «← Эффекты» не ведёт в библиотеку"
        open_page(page, "params", mobile)

    open_page(page, "mask", mobile)
    assert page.evaluate('() => document.getElementById("maskSelect").hidden'), \
        f"{tag}: список масок не скрыт на странице «Маска»"
    page.click("#globalMaskPanel .mask-create")
    page.wait_for_timeout(450)
    if mobile:
        page.evaluate("() => window.DSPRO.closeSheet(true)")
        page.wait_for_timeout(250)
    box = page.locator("#overlay").bounding_box()
    assert box, f"{tag}: оверлей не активен после «Выделить область»"
    drag(page, box, [(0.2, 0.25), (0.5, 0.5), (0.8, 0.75)])
    wait_idle(page)
    assert page.evaluate("() => Boolean(window.DSAPP.state.global.mask)"), f"{tag}: маска не создана"
    assert page.eval_on_selector("#globalMaskPanel .switch input", "el => el.checked"), \
        f"{tag}: переключатель маски не включён"

    pixels = page.evaluate(
        """() => {
            const st = window.DSAPP.state;
            if (!st.result || !st.sourceCanvas) return null;
            const c = document.createElement('canvas');
            c.width = st.sourceWidth;
            c.height = st.sourceHeight;
            const g = c.getContext('2d');
            g.drawImage(st.sourceCanvas, 0, 0);
            const src = g.getImageData(0, 0, c.width, c.height).data;
            const res = st.result.data;
            const at = (fx, fy) => {
                const i = (Math.floor(c.height * fy) * c.width + Math.floor(c.width * fx)) * 4;
                return [src[i], res[i]];
            };
            return { outside: at(0.03, 0.04), inside: at(0.5, 0.5) };
        }"""
    )
    assert pixels, f"{tag}: нет результата рендера"
    assert pixels["outside"][0] == pixels["outside"][1], f"{tag}: вне маски не исходник {pixels}"
    assert pixels["inside"][0] != pixels["inside"][1], f"{tag}: внутри маски нет эффекта {pixels}"

    # «Обвести» обязано включить произвольную форму и лассо.
    open_page(page, "mask", mobile)
    page.click("#globalMaskPanel .mask-actions button:nth-of-type(1)")
    page.wait_for_timeout(450)
    assert page.evaluate("() => window.DSAPP.state.global.mask.shape") == "poly", \
        f"{tag}: «Обвести» не включила произвольную форму"
    if mobile:
        page.evaluate("() => window.DSPRO.closeSheet(true)")
        page.wait_for_timeout(250)
    box = page.locator("#overlay").bounding_box()
    assert box, f"{tag}: оверлей не активен после «Обвести»"
    drag(page, box, [(0.3, 0.3), (0.7, 0.3), (0.72, 0.68), (0.35, 0.7)])
    wait_idle(page)
    lasso = page.evaluate(
        "() => { const m = window.DSAPP.state.global.mask; "
        "return m && { shape: m.shape, points: m.points ? m.points.length : 0 }; }"
    )
    assert lasso and lasso["shape"] == "poly" and lasso["points"] >= 3, f"{tag}: лассо не сохранилось {lasso}"

    overflow = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert overflow <= 0, f"{tag}: горизонтальный вылет {overflow} px"

    # Удаление эффекта со страницы эффекта и отмена через историю.
    open_page(page, "params", mobile)
    before = page.evaluate("() => window.DSAPP.state.pipeline.length")
    page.click("#deleteStepBtn")
    page.wait_for_timeout(500)
    after = page.evaluate("() => window.DSAPP.state.pipeline.length")
    assert after == before - 1, f"{tag}: шаг не удалился ({before} -> {after})"
    toast = page.inner_text("#toast")
    assert "ернуть" in toast, f"{tag}: тост без отмены: {toast!r}"
    page.evaluate("() => window.DSAPP.restoreHistory(window.DSAPP.state.historyIndex - 1)")
    page.wait_for_timeout(350)
    assert page.evaluate("() => window.DSAPP.state.pipeline.length") == before, f"{tag}: отмена не вернула шаг"

    # Удаление последнего эффекта возвращает к списку эффектов.
    page.evaluate("() => window.DSAPP.state.page && window.DSAPP.setPage('params')")
    while page.evaluate("() => window.DSAPP.state.pipeline.length") > 0:
        page.click("#deleteStepBtn")
        page.wait_for_timeout(350)
    assert page.evaluate('() => window.DSAPP.state.page') == "library", \
        f"{tag}: после удаления всех эффектов остались не в библиотеке"
    assert page.is_visible("#libraryList"), f"{tag}: список эффектов не виден после удаления"
    print(f"{tag}: после удаления всех эффектов открыт список эффектов")
    page.close()
    print(f"{tag}: mask page, draw, compositing and delete-step OK")


def main() -> int:
    parser = argparse.ArgumentParser(description="Canvas-mask and delete-step browser check")
    parser.add_argument("--chromium", default="", help="Путь к chrome.exe (офлайн-сборка)")
    parser.add_argument("--port", type=int, default=PORT)
    args = parser.parse_args()
    sys.stdout.reconfigure(errors="replace")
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
            browser = launch_browser(playwright, args.chromium or "")
            for width, height, tag in CHROME_LAYOUTS:
                check_layout(browser, width, height, tag, errors)
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)
    if errors:
        for line in errors:
            print(line)
        print("web mask check: FAIL")
        return 1
    print("web mask check: PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
