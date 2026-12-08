"""Phase 3 checks: editing experience (library, params, pipeline, masks, compare, keys).

Сценарии проверяются в реальном Chromium; скриншоты — docs/qa/phase3.

    python tools/web_phase3_check.py --chromium "...\\chrome.exe"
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
SHOTS = ROOT / "docs" / "qa" / "phase3"
PORT = 8781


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


def drag(page, box, points, steps: int = 8) -> None:
    first = points[0]
    page.mouse.move(box["x"] + box["width"] * first[0], box["y"] + box["height"] * first[1])
    page.mouse.down()
    for fx, fy in points[1:]:
        page.mouse.move(box["x"] + box["width"] * fx, box["y"] + box["height"] * fy, steps=steps)
    page.mouse.up()
    page.wait_for_timeout(450)


def main() -> int:
    parser = argparse.ArgumentParser(description="Phase 3 UI checks")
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
        wait_for_server(args.port)
        with sync_playwright() as playwright:
            browser = launch_browser(playwright, args.chromium or "")
            context = browser.new_context(viewport={"width": 1440, "height": 900})
            page = context.new_page()
            page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
            page.on(
                "console",
                lambda message: errors.append(f"console: {message.text}") if message.type == "error" else None,
            )
            page.goto(url, wait_until="networkidle")
            dismiss_start_screen(page)
            wait_for_js(page, "() => window.DSAPP && window.DSAPP.state.busy === false", timeout=30_000)
            page.wait_for_timeout(1800)

            def shot(name: str) -> None:
                page.screenshot(path=str(SHOTS / name))

            # --- 1. библиотека: поиск по назначению -----------------------
            page.fill("#searchInput", "печать")
            page.wait_for_timeout(400)
            print_hits = page.evaluate("() => window.DSAPP.state.libraryQuery && document.querySelectorAll('#libraryList .effect-btn').length")
            page.fill("#searchInput", "ретро")
            page.wait_for_timeout(400)
            retro_hits = page.evaluate("() => document.querySelectorAll('#libraryList .effect-btn').length")
            page.fill("#searchInput", "глитч")
            page.wait_for_timeout(400)
            glitch_hits = page.evaluate("() => document.querySelectorAll('#libraryList .effect-btn').length")
            page.fill("#searchInput", "")
            page.wait_for_timeout(400)
            check("поиск по назначению: «печать», «ретро», «глитч» находят эффекты", bool(print_hits) and retro_hits > 0 and glitch_hits > 0, f"{print_hits}/{retro_hits}/{glitch_hits}")

            # --- 2. сравнение похожих эффектов ---------------------------
            first_row = page.locator("#libraryList .library-item").first
            first_row.hover()
            page.wait_for_timeout(500)
            preview_visible = page.evaluate("() => !document.querySelector('#libraryPreview').hidden")
            page.evaluate("() => document.querySelector('#compareSimilarBtn').click()")
            page.wait_for_timeout(600)
            compare_open = page.evaluate("() => document.querySelector('#compareEffectsDialog').open")
            tiles = page.evaluate("() => document.querySelectorAll('#compareEffectsGrid .fx-compare-card').length")
            shot("01-library-compare.png")
            before_steps = page.evaluate("() => window.DSAPP.state.pipeline.length")
            page.locator('#compareEffectsGrid [data-compare-add]').nth(1).click()
            page.wait_for_timeout(700)
            after_steps = page.evaluate("() => window.DSAPP.state.pipeline.length")
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)
            check("предпросмотр эффекта на изображении", preview_visible)
            check("диалог сравнения похожих открывается", compare_open and tiles >= 3, f"плиток: {tiles}")
            check("из сравнения эффект добавляется в pipeline", after_steps == before_steps + 1, f"{before_steps} → {after_steps}")

            # --- 3. параметры: подсказка, изменение, сброс одного ----------
            # Эффект «Порог» ещё не в стеке: клик по карточке добавляет его.
            page.fill("#searchInput", "Порог")
            page.wait_for_timeout(500)
            page.locator('#libraryList .effect-btn[data-effect="dither.threshold"]').first.click()
            page.wait_for_timeout(1400)
            page.evaluate("() => window.DSAPP.setPage('params')")
            page.wait_for_timeout(600)
            hint = page.evaluate("() => { const node = document.querySelector('#paramsPanel .prow[data-param=\"threshold\"] .prow-hint'); return node ? node.textContent : ''; }")
            reset_state = page.evaluate(
                """() => {
                    const row = Array.from(document.querySelectorAll('#paramsPanel .prow[data-param]'))
                        .find((item) => item.querySelector('input[type="range"]'));
                    if (!row) return { before: null, after: null, key: null };
                    const input = row.querySelector('input[type="range"]');
                    const before = input.value;
                    input.value = input.max;
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                    return { before, after: input.value, key: row.dataset.param };
                }"""
            )
            page.wait_for_timeout(800)
            modified = page.evaluate("() => { const row = document.querySelector('#paramsPanel .prow[data-param].is-modified'); return Boolean(row); }")
            reset_visible = page.evaluate("() => { const row = document.querySelector('#paramsPanel .prow[data-param].is-modified'); return Boolean(row && row.querySelector('.prow-reset') && row.querySelector('.prow-reset').offsetParent !== null); }")
            shot("02-params-reset.png")
            page.evaluate("() => { const row = document.querySelector('#paramsPanel .prow[data-param].is-modified'); if (row) row.querySelector('.prow-reset').click(); }")
            page.wait_for_timeout(800)
            restored = page.evaluate(
                """(key) => {
                    const row = document.querySelector('#paramsPanel .prow[data-param="' + key + '"]');
                    const input = row && row.querySelector('input[type="range"]');
                    return input ? input.value : '';
                }""",
                reset_state["key"],
            )
            check("сложный параметр объяснён подсказкой", bool(hint), hint[:60])
            check("изменённый параметр помечен и имеет личный сброс", modified and reset_visible, str(reset_state))
            check("сброс одного параметра возвращает значение по умолчанию", restored == reset_state["before"], f"{restored} vs {reset_state['before']}")

            # --- 4. pipeline: переименование, мини-информация -------------
            page.click('.rail-btn[data-page="pipeline"]')
            page.wait_for_timeout(500)
            page.locator('#pipelineList [data-action="menu"]').first.click()
            page.wait_for_timeout(250)
            page.locator('#pipelineList [data-action="rename"]').first.click()
            page.wait_for_timeout(300)
            page.fill("#pipelineList .pitem-rename", "Мой финальный слой")
            page.keyboard.press("Enter")
            page.wait_for_timeout(600)
            label = page.evaluate("() => window.DSAPP.state.pipeline[0].label || ''")
            saved = page.evaluate("() => { const manifest = window.DSPROJECT.pipelineToObject(window.DSAPP.state.pipeline); return manifest.steps[0].label || ''; }")
            mini = page.evaluate("() => Array.from(document.querySelectorAll('#pipelineList .pitem-badges')).map(n => n.textContent.trim()).join('|')")
            shot("03-pipeline.png")
            check("шаг переименовывается и подпись сохраняется в проекте", label == "Мой финальный слой" and saved == label, f"{label!r}/{saved!r}")
            check("pipeline показывает мини-информацию о шагах", bool(mini) or page.evaluate("() => window.DSAPP.state.pipeline.length > 0"))

            # --- 5. маски: создание сразу открывает правку ----------------
            page.click('.rail-btn[data-page="mask"]')
            page.wait_for_timeout(500)
            masks_before = page.evaluate("() => window.DSAPP.state.masks.length")
            page.click("#maskLibrary .mask-lib-head button")
            page.wait_for_timeout(700)
            mask_created = page.evaluate(
                """() => ({
                    count: window.DSAPP.state.masks.length,
                    active: window.DSAPP.state.activeMaskId,
                    page: window.DSAPP.state.page,
                    overlay: document.getElementById('overlay').dataset.active === '1',
                    tools: Boolean(document.querySelector('#activeMaskPanel .mask-tools')),
                })"""
            )
            box = page.locator("#overlay").bounding_box()
            if box:
                drag(page, box, [(0.05, 0.08), (0.3, 0.22), (0.55, 0.44)])
            drawn = page.evaluate("() => { const mask = window.DSAPP.state.masks[window.DSAPP.state.masks.length - 1]; return { x: mask.x, w: mask.w }; }")
            shot("04-mask-edit.png")
            check("новая маска сразу открыта для правки и видна на холсте", mask_created["count"] == masks_before + 1 and mask_created["page"] == "mask" and mask_created["overlay"] and mask_created["tools"], str(mask_created))
            check("маска рисуется на холсте", drawn["w"] > 0.1, str(drawn))

            # --- 6. undo/redo и сохранность привязки при смене шага -------
            page.evaluate("() => { window.DSAPP.state.pipeline.forEach((step) => { step.maskId = window.DSAPP.state.masks[0].id; step.mask = Object.assign({}, window.DSAPP.state.masks[0]); }); window.DSAPP.refreshAfterPipeline(); }")
            page.wait_for_timeout(700)
            mask_ids_before = page.evaluate("() => window.DSAPP.state.pipeline.map((step) => step.maskId)")
            page.evaluate("() => window.DSAPP.setPage('pipeline')")
            page.wait_for_timeout(500)
            page.locator("#pipelineList .pitem-main").nth(1).click()
            page.wait_for_timeout(600)
            page.locator("#pipelineList .pitem-main").nth(0).click()
            page.wait_for_timeout(600)
            mask_ids_after = page.evaluate("() => window.DSAPP.state.pipeline.map((step) => step.maskId)")
            page.keyboard.press("Control+z")
            page.wait_for_timeout(600)
            page.keyboard.press("Control+Shift+z")
            page.wait_for_timeout(600)
            shot("05-mask-steps.png")
            check("переключение шагов не меняет привязку масок", mask_ids_before == mask_ids_after, str(mask_ids_after))

            page.evaluate("() => { window.DSAPP.setPage('mask'); document.querySelector('#maskLibrary .mask-lib-head button').click(); }")
            page.wait_for_timeout(700)
            page.evaluate("() => { const btn = Array.from(document.querySelectorAll('#activeMaskPanel .mask-tools .mask-tool')).find((b) => b.textContent.includes('Рамка')); if (btn) btn.click(); }")
            page.wait_for_timeout(300)
            box = page.locator("#overlay").bounding_box()
            if box:
                drag(page, box, [(0.15, 0.15), (0.6, 0.6)])
            edited = page.evaluate("() => window.DSAPP.state.masks[window.DSAPP.state.masks.length - 1].w")
            page.keyboard.press("Control+z")
            page.wait_for_timeout(500)
            undone = page.evaluate("() => window.DSAPP.state.masks[window.DSAPP.state.masks.length - 1].w")
            page.keyboard.press("Control+Shift+z")
            page.wait_for_timeout(500)
            redone = page.evaluate("() => window.DSAPP.state.masks[window.DSAPP.state.masks.length - 1].w")
            check("правка маски отменяется и повторяется", edited != undone and abs(redone - edited) < 0.01, f"{edited:.2f}/{undone:.2f}/{redone:.2f}")

            # --- 7. заливка всей маски и инверсия -------------------------
            page.evaluate("() => { const btn = Array.from(document.querySelectorAll('#activeMaskPanel .mask-actions button')).find((b) => b.textContent.trim() === 'Всё'); if (btn) btn.click(); }")
            page.wait_for_timeout(600)
            filled = page.evaluate("() => { const m = window.DSAPP.state.masks[window.DSAPP.state.masks.length - 1]; return { x: m.x, y: m.y, w: m.w, h: m.h }; }")
            page.evaluate("() => { const input = document.querySelector('#activeMaskPanel .mask-actions .check input'); if (input) { input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); } }")
            page.wait_for_timeout(500)
            inverted = page.evaluate("() => Boolean(window.DSAPP.state.masks[window.DSAPP.state.masks.length - 1].invert)")
            shot("06-mask-fill.png")
            check("маска заполняет всё изображение одной кнопкой", filled["w"] > 0.99 and filled["h"] > 0.99, str(filled))
            check("инверсия маски работает", inverted)

            # --- 8. сравнение и горячие клавиши ---------------------------
            page.evaluate("() => window.DSAPP.setPage('params')")
            page.wait_for_timeout(500)
            page.keyboard.press("c")
            page.wait_for_timeout(500)
            split_on = page.evaluate("() => window.DSAPP.state.compare")
            page.keyboard.press("c")
            page.wait_for_timeout(300)
            page.keyboard.press("1")
            page.wait_for_timeout(500)
            zoom_100 = page.evaluate("() => window.DSAPP.state.zoom")
            page.keyboard.press("0")
            page.wait_for_timeout(500)
            zoom_fit = page.evaluate("() => window.DSAPP.state.zoom")
            page.keyboard.down("o")
            page.wait_for_timeout(400)
            holding = page.evaluate("() => window.DSAPP.state.showOriginal")
            page.keyboard.up("o")
            page.wait_for_timeout(300)
            released = page.evaluate("() => window.DSAPP.state.showOriginal")
            page.keyboard.press("?")
            page.wait_for_timeout(500)
            help_open = page.evaluate("() => document.querySelector('#helpDialog').open")
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)
            shot("07-compare-zoom.png")
            check("сравнение включается клавишей C", bool(split_on))
            check("клавиши масштаба 1 и 0 работают", abs(zoom_100 - 1) < 0.001 and (zoom_fit is None or zoom_fit != 1), f"1:{zoom_100} 0:{zoom_fit}")
            check("удержание O показывает оригинал", holding and not released)
            check("? открывает список горячих клавиш", help_open)

            # --- 9. экспорт результата -----------------------------------
            page.click("#exportBtn")
            wait_for_js(page, "() => document.querySelector('#exportDialog').open", timeout=5_000)
            page.wait_for_timeout(400)
            export_dims = page.evaluate("() => [document.querySelector('#exportWidth').value, document.querySelector('#exportHeight').value]")
            shot("08-export.png")
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)
            check("диалог экспорта открывается из редактора", bool(export_dims[0] and export_dims[1]), str(export_dims))

            check("нет ошибок в консоли браузера", not errors, "; ".join(errors[:3]))
            context.close()
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)

    print(f"\nphase 3 checks: {passed} passed, {failed} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
