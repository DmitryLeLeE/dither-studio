"""Скриншоты для лендинга (docs/screenshot-*.png) из живой веб-версии.

Запуск (сервер поднимается сам):

    .venv\\Scripts\\python.exe tools\\web_landing_shots.py
    .venv\\Scripts\\python.exe tools\\web_landing_shots.py --chromium путь\\chrome.exe

Снимает те же сцены, что показаны на сайте: главный экран, веб-версия,
pipeline, библиотека, маска, окно экспорта, 100 %, «Волна / линия», телефон.
Русские кадры пишутся в docs/screenshot-*.png, английские — в
docs/screenshot-en-*.png (имена берутся из карты docs/i18n.js).
Скрипт ничего не правит в разметке и не трогает логику приложения.
"""

from __future__ import annotations

import argparse
import sys
import time
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
PORT = 8142


def wait_server(timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:  # noqa: BLE001 - ждём сервер
            time.sleep(0.25)
    raise RuntimeError("локальный сервер не поднялся")


class Shooter:
    def __init__(self, browser, lang: str):
        self.browser = browser
        self.lang = lang
        self.suffix = "" if lang == "ru" else "en-"
        self.errors: list[str] = []

    def scene(self, name: str, width: int, height: int, actions, mobile: bool = False, element: str | None = None) -> None:
        context = self.browser.new_context(
            viewport={"width": width, "height": height},
            device_scale_factor=1,
            is_mobile=mobile,
            has_touch=mobile,
        )
        page = context.new_page()
        page.on("pageerror", lambda error: self.errors.append(f"{name}: {error}"))
        page.goto(f"http://127.0.0.1:{PORT}/app/?lang={self.lang}", wait_until="networkidle")
        page.wait_for_timeout(1500)
        page.wait_for_function(
            "() => document.querySelector('#statusText').textContent.includes('Web Worker')",
            timeout=30_000,
        )
        actions(page)
        page.wait_for_timeout(700)
        target = DOCS / f"screenshot-{self.suffix}{name}.png"
        if element:
            page.locator(element).screenshot(path=str(target))
        else:
            page.screenshot(path=str(target))
        print(f"{target.name}: {width}x{height}")
        context.close()


def wait_idle(page) -> None:
    page.wait_for_function(
        "() => !document.querySelector('#renderBadge') || document.querySelector('#renderBadge').hidden",
        timeout=30_000,
    )
    page.wait_for_timeout(600)


def add_effect(page, effect_id: str) -> None:
    page.click('.rail-btn[data-page="library"]')
    page.wait_for_timeout(250)
    page.click(f'.effect-btn[data-effect="{effect_id}"]')
    wait_idle(page)


def scene_main(page) -> None:
    page.check("#compareChk")
    page.wait_for_timeout(800)


def scene_web(page) -> None:
    add_effect(page, "dither.ordered")


def scene_pipeline(page) -> None:
    add_effect(page, "retro.vhs")
    add_effect(page, "color.palette")
    page.click('.rail-btn[data-page="pipeline"]')
    page.wait_for_timeout(500)


def scene_library(page) -> None:
    page.click('.rail-btn[data-page="library"]')
    page.wait_for_timeout(500)


def scene_mask(page) -> None:
    page.click('.rail-btn[data-page="mask"]')
    page.wait_for_timeout(600)

    def add_mask() -> None:
        button = page.query_selector("#maskLibrary .mask-lib-head .link-btn")
        if button:
            button.click()
            page.wait_for_timeout(600)

    add_mask()
    add_mask()
    # Вторую область отодвигаем, чтобы на кадре был виден состав объединённой маски.
    page.evaluate(
        """() => { const s = window.DSAPP && window.DSAPP.state; if (!s || !s.masks[1]) return;
            s.masks[1].x = 0.58; s.masks[1].y = 0.5; s.masks[1].w = 0.32; s.masks[1].h = 0.38; }"""
    )
    for _ in range(2):
        boxes = page.query_selector_all("#maskLibrary .mask-lib-check input")
        for box in boxes:
            if not box.is_checked():
                box.click()
                page.wait_for_timeout(400)
                break
    merge = page.query_selector("#maskLibrary .mask-lib-tools .btn:not(.accent)")
    if merge and not merge.is_disabled():
        merge.click()
        page.wait_for_timeout(800)
    assign = page.query_selector("#maskLibrary .mask-lib-tools .btn.accent")
    if assign and not assign.is_disabled():
        assign.click()
        page.wait_for_timeout(1200)


def scene_export(page) -> None:
    page.click("#exportBtn")
    page.wait_for_timeout(700)


def scene_100(page) -> None:
    page.click("#zoom100Btn")
    page.wait_for_timeout(900)


def scene_wave(page) -> None:
    add_effect(page, "distort.wave")
    page.click('.rail-btn[data-page="params"]')
    page.wait_for_timeout(700)


def scene_phone(page) -> None:
    page.wait_for_timeout(500)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", default="")
    parser.add_argument("--lang", default="both", choices=["ru", "en", "both"])
    args = parser.parse_args()
    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(PORT)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(ROOT),
    )
    launch = {"headless": True}
    if args.chromium:
        launch["executable_path"] = args.chromium
    errors: list[str] = []
    try:
        wait_server()
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(**launch)
            languages = ["ru", "en"] if args.lang == "both" else [args.lang]
            for lang in languages:
                shooter = Shooter(browser, lang)
                shooter.scene("main", 1500, 940, scene_main)
                shooter.scene("web", 1440, 900, scene_web)
                shooter.scene("pipeline", 1500, 940, scene_pipeline)
                shooter.scene("pink", 1500, 940, lambda page: page.wait_for_timeout(300))
                shooter.scene("library", 1500, 940, scene_library)
                shooter.scene("mask", 1400, 900, scene_mask)
                shooter.scene("export", 1440, 900, scene_export, element="#exportDialog")
                shooter.scene("100", 1500, 940, scene_100)
                shooter.scene("wave", 1400, 900, scene_wave)
                if lang == "ru":
                    shooter.scene("web-390", 390, 844, scene_phone, mobile=True)
                errors.extend(shooter.errors)
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)
    if errors:
        print("ошибки страницы:")
        for item in errors:
            print(f"  ! {item}")
        return 1
    print("скриншоты лендинга обновлены")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
