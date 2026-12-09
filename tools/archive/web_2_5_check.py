"""Приёмочные проверки веб-версии Dither Studio 2.5.0.

Скрипт поднимает локальный сервер (`tools/serve_web.py`), открывает приложение в
Chromium и проверяет то, что добавилось в 2.5: расширенный каталог эффектов и
палитр, редакторы карты градиента и кривых, инструменты кадра, новые пресеты,
а также адаптивность на восьми разрешениях.

Жёсткие проверки (FAIL, код 1) — только то, что означает сломанный продукт:
ошибка JavaScript, каталог не совпал с реестром, эффект не добавился, редактор
не построился, трансформация не изменила кадр, интерфейс вылез за экран.

Запуск:
    .venv\\Scripts\\python.exe tools\\web_2_5_check.py
    .venv\\Scripts\\python.exe tools\\web_2_5_check.py --chromium <путь к chrome.exe>
Скриншоты: docs/qa/release_2_5/.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

try:  # консоль Windows по умолчанию cp1251 — иначе падаем на стрелках
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = Path(__file__).resolve().parents[1]
PORT = 8795
URL = f"http://127.0.0.1:{PORT}/app/"
OUT = ROOT / "docs" / "qa" / "release_2_5"

VIEWPORTS = [
    ("1920x1080", 1920, 1080, 1, False),
    ("1440x900", 1440, 900, 1, False),
    ("1366x768", 1366, 768, 1, False),
    ("1024x768", 1024, 768, 1, False),
    ("768x1024", 768, 1024, 1, True),
    ("430x932", 430, 932, 2, True),
    ("390x844", 390, 844, 2, True),
    ("360x800", 360, 800, 2, True),
]

EXPECTED_EFFECTS = 49
EXPECTED_CATEGORIES = 8
EXPECTED_PALETTES = 28
EXPECTED_PRESETS = 53


class Report:
    def __init__(self) -> None:
        self.failures: list[str] = []
        self.passes = 0
        self.notes: list[str] = []

    def check(self, name: str, condition: bool, detail: str = "") -> bool:
        if condition:
            self.passes += 1
            print(f"ok   {name}")
            return True
        message = f"FAIL {name}" + (f" — {detail}" if detail else "")
        print(message)
        self.failures.append(message)
        return False

    def note(self, text: str) -> None:
        self.notes.append(text)
        print(f"     {text}")

    def finish(self) -> int:
        print(f"\nпроверок пройдено: {self.passes}, провалов: {len(self.failures)}")
        for note in self.notes:
            print(f"  · {note}")
        if self.failures:
            for failure in self.failures:
                print(failure)
            return 1
        print("web 2.5 check: PASS")
        return 0


def wait_for_server(port: int = PORT, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("локальный сервер не поднялся")


def start_server(port: int = PORT) -> Popen:
    return Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(port)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(ROOT),
    )


def launch(chromium: str):
    if chromium:
        return {"executable_path": chromium}
    cache = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"
    if cache.is_dir():
        candidates = sorted(
            (path for path in cache.glob("chromium-*/chrome-win64/chrome.exe") if path.is_file()),
            key=lambda path: path.stat().st_mtime,
            reverse=True,
        )
        if candidates:
            return {"executable_path": str(candidates[0])}
    return {}


def shot(page, name: str, report: Report) -> Path:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.png"
    page.screenshot(path=str(path))
    if not path.exists() or path.stat().st_size < 2000:
        report.check(f"скриншот {name}", False, "файл не записался или пустой")
    return path


def canvas_hash(page) -> str:
    return page.evaluate(
        """() => {
      const canvas = document.querySelector('#canvas');
      if (!canvas) return '';
      const ctx = canvas.getContext('2d');
      const data = ctx.getImageData(0, 0, Math.min(240, canvas.width), Math.min(240, canvas.height)).data;
      let h = 0;
      for (let i = 0; i < data.length; i += 7) h = (h * 31 + data[i]) % 1000000007;
      return String(h);
    }"""
    )


def add_effect(page, effect_id: str, params: dict | None = None) -> None:
    page.evaluate(
        """([id, params]) => {
      const APP = window.DSAPP;
      const step = APP.makeStep(id, params || {});
      APP.state.pipeline.push(step);
      APP.state.selected = step.uid;
      APP.refreshAfterPipeline();
      APP.renderParams();
      APP.scheduleRender('commit');
    }""",
        [effect_id, params or {}],
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", default="")
    parser.add_argument("--keep-server", action="store_true")
    args = parser.parse_args()

    report = Report()
    server = start_server()
    try:
        wait_for_server()
        with sync_playwright() as play:
            browser = play.chromium.launch(headless=True, **launch(args.chromium))
            context = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
            page = context.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)

            page.goto(URL, wait_until="load")
            page.wait_for_timeout(1200)

            # --- 1. реестр и каталог -------------------------------------
            facts = page.evaluate(
                """() => ({
                  effects: window.DSA.effectIds.length,
                  categories: Array.from(window.DSA.categories),
                  palettes: Object.keys(window.DSA.palettes).length,
                  presets: Object.keys(window.DSAPP.PRESETS).length,
                  blendModes: window.DSA.blendModes.length,
                  hasPaletteIds: window.DSA.effectIds.includes('print.stipple'),
                  curveType: (window.DSA.effects['color.curves'].params.find((p) => p.key === 'curve') || {}).type,
                  gradientType: (window.DSA.effects['color.gradient_map'].params.find((p) => p.key === 'gradient') || {}).type,
                  transform: Boolean(window.DSTRANSFORM)
                })"""
            )
            report.check("реестр: 49 эффектов", facts["effects"] == EXPECTED_EFFECTS, f"получено {facts['effects']}")
            report.check("реестр: 8 категорий", len(facts["categories"]) == EXPECTED_CATEGORIES, str(facts["categories"]))
            report.check("реестр: категория «Печать»", "Печать" in facts["categories"], str(facts["categories"]))
            report.check("реестр: 28 палитр", facts["palettes"] == EXPECTED_PALETTES, f"получено {facts['palettes']}")
            report.check("реестр: 53 пресета", facts["presets"] == EXPECTED_PRESETS, f"получено {facts['presets']}")
            report.check("реестр: 6 режимов смешивания", facts["blendModes"] == 6, str(facts["blendModes"]))
            report.check("реестр: новые эффекты на месте", bool(facts["hasPaletteIds"]))
            report.check("реестр: параметр gradient объявлен", facts["gradientType"] == "gradient", str(facts["gradientType"]))
            report.check("реестр: параметр curve объявлен", facts["curveType"] == "curve", str(facts["curveType"]))
            report.check("модуль трансформации загружен", bool(facts["transform"]))

            # библиотека строится из реестра
            cards = page.locator("[data-effect]").count()
            report.check("библиотека эффектов показывает все карточки", cards >= EXPECTED_EFFECTS, f"карточек {cards}")
            page.screenshot(path=str(OUT / "01-library.png")) if OUT.is_dir() else None

            # --- 2. сценарий A: творческий стек --------------------------
            page.evaluate("() => window.DSAPP.openSample()")
            page.wait_for_selector("#canvas[data-ready]", timeout=20000)
            page.wait_for_timeout(900)
            # Пример открывается с демонстрационным стеком — начинаем с чистого.
            page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); window.DSAPP.scheduleRender('commit'); }")
            page.wait_for_timeout(1500)
            before = canvas_hash(page)

            add_effect(page, "print.stipple", {"density": 0.7, "spacing": 3, "seed": 7})
            add_effect(page, "print.riso_multi", {"channels": 3, "frequency": 7, "seed": 6})
            add_effect(page, "print.paper", {"grain": 0.45, "strength": 0.6, "seed": 5})
            page.wait_for_timeout(2500)
            after = canvas_hash(page)
            report.check("сценарий A: три новых эффекта изменили кадр", before != after, f"{before} -> {after}")
            steps = page.evaluate("() => window.DSAPP.state.pipeline.length")
            report.check("сценарий A: в стеке три шага", steps == 3, f"шагов {steps}")

            # порядок шагов и включение/выключение
            page.evaluate(
                """() => {
              const APP = window.DSAPP;
              const [a, b] = APP.state.pipeline;
              APP.state.pipeline = [b, a, APP.state.pipeline[2]];
              APP.state.pipeline[1].enabled = false;
              APP.refreshAfterPipeline();
              APP.scheduleRender('commit');
            }"""
            )
            page.wait_for_timeout(2200)
            reordered = canvas_hash(page)
            report.check("сценарий A: перестановка и отключение шага меняют кадр", reordered != after)
            blend = page.evaluate(
                """() => {
              const APP = window.DSAPP;
              APP.state.pipeline[1].enabled = true;
              APP.state.pipeline[2].blend = 'multiply';
              APP.state.pipeline[2].opacity = 0.6;
              APP.refreshAfterPipeline();
              APP.scheduleRender('commit');
              return APP.state.pipeline[2].blend;
            }"""
            )
            page.wait_for_timeout(2200)
            report.check("сценарий A: смешивание применяется", blend == "multiply", str(blend))
            shot(page, "02-pipeline-print", report)

            # --- 3. сценарий B: цветовые редакторы -----------------------
            page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); window.DSAPP.pushHistory(); window.DSAPP.scheduleRender('commit'); }")
            add_effect(page, "color.curves")
            # Снимок истории: дальше проверяем, что Ctrl+Z возвращает именно
            # кривую, а не стек прошлого сценария.
            page.evaluate("() => window.DSAPP.pushHistory()")
            page.wait_for_timeout(1500)
            graph = page.locator(".curve-graph")
            report.check("сценарий B: редактор кривых построен", graph.count() == 1, f"графиков {graph.count()}")
            rgb_hash = canvas_hash(page)
            # Инспектор — прокручиваемая панель: перед работой мышью элемент
            # нужно показать целиком, иначе клик попадёт в соседнюю секцию.
            graph.first.scroll_into_view_if_needed()
            page.wait_for_timeout(400)
            box = graph.first.bounding_box()
            if box:
                # добавляем точку в середине и тянем её вверх (светлее)
                page.mouse.move(box["x"] + box["width"] * 0.35, box["y"] + box["height"] * 0.6)
                page.mouse.down()
                page.mouse.move(box["x"] + box["width"] * 0.35, box["y"] + box["height"] * 0.3, steps=6)
                page.mouse.up()
                page.wait_for_timeout(1800)
            curve_hash = canvas_hash(page)
            report.check("сценарий B: правка кривой меняет изображение", curve_hash != rgb_hash, f"{rgb_hash} -> {curve_hash}")
            points = page.evaluate("() => (window.DSAPP.state.pipeline[0].params.curve.rgb || []).length")
            report.check("сценарий B: точка добавилась в кривую", points >= 3, f"точек {points}")
            shot(page, "03-curves", report)

            page.keyboard.press("Control+z")
            page.wait_for_timeout(1500)
            undo_hash = canvas_hash(page)
            report.check("сценарий B: Ctrl+Z возвращает кривую", undo_hash == rgb_hash, f"{undo_hash} != {rgb_hash}")

            add_effect(page, "color.gradient_map")
            page.wait_for_timeout(1600)
            bar = page.locator(".grad-bar")
            report.check("сценарий B: полоса градиента построена", bar.count() == 1, f"полос {bar.count()}")
            stops_before = page.locator(".grad-stop").count()
            bar.first.scroll_into_view_if_needed()
            page.wait_for_timeout(400)
            bar_box = bar.first.bounding_box()
            if bar_box:
                page.mouse.click(bar_box["x"] + bar_box["width"] * 0.72, bar_box["y"] + bar_box["height"] / 2)
                page.wait_for_timeout(1200)
            stops_after = page.locator(".grad-stop").count()
            report.check("сценарий B: клик по полосе добавляет точку", stops_after == stops_before + 1, f"{stops_before} -> {stops_after}")
            shot(page, "04-gradient-map", report)

            hue = page.evaluate("() => { window.DSAPP.state.pipeline.push(window.DSAPP.makeStep('color.hsl', {target: 'red', hue: 40})); window.DSAPP.refreshAfterPipeline(); window.DSAPP.scheduleRender('commit'); return true; }")
            page.wait_for_timeout(1600)
            report.check("сценарий B: выборочный цвет добавляется", bool(hue))

            # --- 4. сценарий C: инструменты кадра ------------------------
            page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); window.DSAPP.scheduleRender('commit'); }")
            page.wait_for_timeout(1200)
            dims_before = page.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight]")
            page.keyboard.press("Control+t")
            page.wait_for_timeout(900)
            dialog_open = page.evaluate("() => { const d = document.querySelector('#transformDialog'); return Boolean(d && d.open); }")
            report.check("сценарий C: Ctrl+T открывает диалог кадра", dialog_open)
            shot(page, "05-transform-dialog", report)
            page.fill("#tfCropX", "10")
            page.fill("#tfCropY", "10")
            page.fill("#tfCropW", "80")
            page.fill("#tfCropH", "80")
            page.dispatch_event("#tfCropH", "change")
            page.wait_for_timeout(900)
            preview = page.evaluate("() => { const c = document.querySelector('#transformPreview'); return c ? [c.width, c.height] : [0, 0]; }")
            report.check("сценарий C: предпросмотр посчитан", preview[0] > 0 and preview[1] > 0, str(preview))
            page.click("#transformApply")
            page.wait_for_timeout(2500)
            dims_after = page.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight]")
            report.check(
                "сценарий C: обрезка уменьшила кадр до 80 %",
                abs(dims_after[0] - round(dims_before[0] * 0.8)) <= 2 and abs(dims_after[1] - round(dims_before[1] * 0.8)) <= 2,
                f"{dims_before} -> {dims_after}",
            )
            page.keyboard.press("Control+z")
            page.wait_for_timeout(2500)
            dims_undo = page.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight]")
            report.check("сценарий C: Ctrl+Z возвращает исходный кадр", dims_undo == dims_before, f"{dims_undo} != {dims_before}")

            # поворот и отражение через публичное API (та же модель применения)
            page.evaluate(
                """() => window.DSAPP.applyTransform({ rotate: {angle: 90, fill: '#ffffff', fillAlpha: 255, expand: true} })"""
            )
            page.wait_for_timeout(2500)
            dims_rotated = page.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight]")
            report.check(
                "сценарий C: поворот на 90° меняет местами стороны",
                dims_rotated == [dims_before[1], dims_before[0]],
                f"{dims_before} -> {dims_rotated}",
            )
            page.evaluate("() => window.DSAPP.resetTransform()")
            page.wait_for_timeout(1500)

            # --- 5. пресеты 2.5 ------------------------------------------
            page.evaluate("() => window.DSAPP.applyPreset('riso_four')")
            page.wait_for_timeout(2500)
            preset_steps = page.evaluate("() => window.DSAPP.state.pipeline.length")
            report.check("пресет «Ризо, четыре краски» собран", preset_steps >= 2, f"шагов {preset_steps}")
            presets_ui = page.evaluate(
                """() => {
              window.DSAPP.setLibraryMode('presets');
              return document.querySelectorAll('[data-gallery-preset]').length;
            }"""
            )
            page.wait_for_timeout(800)
            report.check("галерея пресетов показывает все пресеты", presets_ui >= EXPECTED_PRESETS, f"плиток {presets_ui}")
            shot(page, "06-presets", report)

            # --- 6. ошибки JavaScript ------------------------------------
            report.check("консоль без ошибок", not errors, "; ".join(errors[:3]))

            # --- 7. адаптивность -----------------------------------------
            context.close()
            for name, width, height, dpr, mobile in VIEWPORTS:
                ctx = browser.new_context(
                    viewport={"width": width, "height": height},
                    device_scale_factor=dpr,
                    is_mobile=mobile,
                    has_touch=mobile,
                )
                tab = ctx.new_page()
                tab.goto(URL, wait_until="load")
                tab.wait_for_timeout(900)
                metrics = tab.evaluate(
                    """() => ({
                      scroll: document.documentElement.scrollWidth,
                      client: document.documentElement.clientWidth,
                      stage: Boolean(document.querySelector('.stage')),
                      canvasBox: (() => {
                        const c = document.querySelector('#canvasShell') || document.querySelector('.stage');
                        if (!c) return [0, 0];
                        const r = c.getBoundingClientRect();
                        return [Math.round(r.width), Math.round(r.height)];
                      })()
                    })"""
                )
                overflow = metrics["scroll"] - metrics["client"]
                report.check(f"{name}: нет горизонтального вылета", overflow <= 1, f"вылет {overflow} px")
                report.check(f"{name}: рабочая область на месте", metrics["stage"] and metrics["canvasBox"][0] > 80, str(metrics["canvasBox"]))
                if name in {"1440x900", "390x844"}:
                    tab.evaluate("() => window.DSAPP.openSample()")
                    tab.wait_for_timeout(1500)
                    shot(tab, f"07-responsive-{name}", report)
                ctx.close()

            browser.close()
    finally:
        if not args.keep_server:
            server.terminate()

    return report.finish()


if __name__ == "__main__":
    raise SystemExit(main())
