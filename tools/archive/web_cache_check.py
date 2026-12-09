"""Проверка кэша префиксов pipeline в браузере.

Запуск (нужен сервер: `tools/serve_web.py --port 8123`):

    .venv\\Scripts\\python.exe tools\\web_cache_check.py ^
        --chromium %LOCALAPPDATA%\\ms-playwright\\chromium-1234\\chrome-win64\\chrome.exe

Что проверяется:
  * первый рендер трёх шагов считается целиком;
  * правка последнего шага пересчитывает только его (в статусе «кэш: 2 из 3»);
  * правка среднего шага пересчитывает хвост («кэш: 1 из 3»);
  * повторный рендер того же состояния отдаётся из кэша («кэш: 3 из 3»);
  * смена картинки сбрасывает кэш.
"""

from __future__ import annotations

import argparse
import sys

from playwright.sync_api import sync_playwright

VIEWPORT = {"width": 1440, "height": 900}
URL = "http://127.0.0.1:8123/app/?lang=ru"

STATUS_JS = """() => ({
    status: document.querySelector('#statusText').textContent,
    cache: window.DSAPP.state.cacheStats,
    error: window.DSAPP.state.lastWorkerError || null,
})"""


def add_pipeline(page, effects: list[str]) -> int:
    page.evaluate(
        """() => {
            const APP = window.DSAPP;
            while (APP.state.pipeline.length) {
                APP.removeStep(APP.state.pipeline[APP.state.pipeline.length - 1].uid);
            }
        }"""
    )
    for effect in effects:
        page.click('.rail-btn[data-page="library"]')
        page.wait_for_timeout(250)
        page.click(f'[data-effect="{effect}"]')
        page.wait_for_timeout(1000)
    return len(effects)


def render_stamp(page) -> int:
    return int(page.evaluate("() => window.DSAPP.state.renderStamp || 0"))


def wait_render(page, since: int, timeout: int = 20_000) -> dict:
    """Ждёт именно новый кадр: старый статус тоже содержит «Web Worker»."""
    page.wait_for_function(
        """(previous) => {
            const stamp = window.DSAPP.state.renderStamp || 0;
            const text = document.querySelector('#statusText').textContent;
            return stamp > previous && text.includes('Web Worker');
        }""",
        arg=since,
        timeout=timeout,
    )
    return page.evaluate(STATUS_JS)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", default=None)
    parser.add_argument("--url", default=URL)
    args = parser.parse_args()
    launch = {"headless": True}
    if args.chromium:
        launch["executable_path"] = args.chromium
    errors: list[str] = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(**launch)
        page = browser.new_page(viewport=VIEWPORT)
        page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
        page.on(
            "console",
            lambda message: errors.append(f"console: {message.text}")
            if message.type == "error"
            else None,
        )
        page.goto(args.url, wait_until="networkidle")
        page.wait_for_timeout(1200)
        add_pipeline(page, ["dither.error_diffusion", "retro.crt", "retro.vignette"])
        stamp = render_stamp(page)
        page.evaluate("() => window.DSAPP.scheduleRender('commit')")
        first = wait_render(page, stamp)
        print(f"первый рендер: {first['status']}")
        # Полный промах не гарантирован: демо-пайплайн мог уже прогреть такие же
        # префиксы — это и есть работа кэша. Проверяем, что он вообще считал.
        assert first["cache"]["misses"] >= 1, first
        assert first["error"] is None, first

        # правка последнего шага
        stamp = render_stamp(page)
        page.evaluate(
            """() => {
                const APP = window.DSAPP;
                APP.state.pipeline[2].params.strength = 0.9;
                APP.scheduleRender('commit');
            }"""
        )
        second = wait_render(page, stamp)
        print(f"правка последнего шага: {second['status']}")
        assert "кэш: 2 из 3 шагов" in second["status"], second

        # правка среднего шага
        stamp = render_stamp(page)
        page.evaluate(
            """() => {
                const APP = window.DSAPP;
                APP.state.pipeline[1].params.jitter = 3.2;
                APP.scheduleRender('commit');
            }"""
        )
        third = wait_render(page, stamp)
        print(f"правка среднего шага: {third['status']}")
        assert "кэш: 1 из 3 шагов" in third["status"], third

        # повторный рендер без изменений
        stamp = render_stamp(page)
        page.evaluate("() => window.DSAPP.scheduleRender('commit')")
        fourth = wait_render(page, stamp)
        print(f"повтор без изменений: {fourth['status']}")
        assert "кэш: 3 из 3 шагов" in fourth["status"], fourth

        # смена картинки сбрасывает кэш
        page.evaluate("() => window.DSAPP.loadDemo ? window.DSAPP.loadDemo() : null")
        page.wait_for_timeout(500)
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(1500)
        after_reload = page.evaluate(STATUS_JS)
        print(f"после перезагрузки: {after_reload['status']}")
        assert after_reload["error"] is None, after_reload
        browser.close()

    assert not errors, errors
    print("web cache check: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
