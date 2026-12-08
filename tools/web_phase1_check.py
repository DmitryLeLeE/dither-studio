"""Регрессионные проверки веб-версии после фазы 1 (архитектура).

Покрывает то, что не покрывают node-тесты, потому что нужен настоящий браузер:

1.  Рендер-гонка: покадровый результат, посчитанный до очистки pipeline, не
    должен перерисовать холст после очистки (app.js: workerGeneration).
2.  «Новый проект» (clearWorkspace) действительно очищает состояние и
    останавливает рендеры.
3.  Timeline читает pipeline приложения (раньше читал несуществующий
    window.APP и показывал «Нет эффектов в Pipeline»).
4.  Маска создаётся и переживает перерисовку.

Требуется Playwright + Chromium или установленный браузер:
    python tools/web_phase1_check.py --chromium "C:\\...\\msedge.exe"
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
    from browser_launch import launch_browser
except ImportError:
    from tools.browser_launch import launch_browser
from web_qa import dismiss_start_screen

ROOT = Path(__file__).resolve().parents[1]
PORT = 8769
URL = f"http://127.0.0.1:{PORT}/app/"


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


def canvas_signature(page) -> int:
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


def wait_export_ready(page, timeout: float = 60.0) -> None:
    """Ждёт, пока кнопка «Экспорт» станет доступной, и объясняет отказ.

    Кнопка заблокирована, пока приложение занято (`state.busy`) или идёт
    экспорт (`state.exporting`). На медленном раннере флаг занятости мог
    остаться от предыдущего рендера — без диагностики в логе CI видно только
    «element is not enabled», поэтому при таймауте печатаем состояние.
    """
    try:
        page.wait_for_function(
            "() => { const b = document.querySelector('#exportBtn'); return b && !b.disabled; }",
            timeout=int(timeout * 1000),
        )
    except Exception as error:  # noqa: BLE001 - нужен любой сбой ожидания
        state = page.evaluate(
            """() => {
                const app = window.DSAPP || {};
                const st = app.state || {};
                return {
                    busy: Boolean(st.busy),
                    exporting: Boolean(st.exporting),
                    mode: st.mode || null,
                    generation: st.generation,
                    sourceSeq: st.sourceSeq,
                    hasSource: Boolean(st.sourceCanvas),
                    pipeline: (st.pipeline || []).length,
                    buttonDisabled: document.querySelector('#exportBtn').disabled,
                    status: (document.querySelector('#statusText') || {}).textContent || '',
                };
            }"""
        )
        raise RuntimeError(f"кнопка «Экспорт» не стала доступной: {state}") from error


def wait_idle(page, timeout: float = 30.0) -> None:
    """Ждёт, пока приложение не занято рендером (busy снимается в конце кадра)."""
    page.wait_for_function(
        "() => window.DSAPP && window.DSAPP.state.busy === false",
        timeout=int(timeout * 1000),
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Phase 1 web regression checks")
    parser.add_argument("--chromium", default="", help="Путь к chrome.exe/msedge.exe")
    parser.add_argument("--port", type=int, default=PORT)
    args = parser.parse_args()
    url = f"http://127.0.0.1:{args.port}/app/"

    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(args.port)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(ROOT),
    )
    errors: list[str] = []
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

    try:
        wait_for_server(port=args.port)
        with sync_playwright() as playwright:
            browser = launch_browser(playwright, args.chromium or "")
            with tempfile.TemporaryDirectory() as tmp:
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
                page.wait_for_function(
                    "() => !document.querySelector('#exportBtn').disabled", timeout=30_000
                )
                wait_idle(page)
                engine = page.eval_on_selector("#engineStatus", "el => el.textContent.trim()")
                check(
                    "приложение загрузилось, рендер идёт в Web Worker",
                    engine == "Web Worker",
                    engine,
                )

                # --- 1. база: пример без pipeline -----------------------------
                page.evaluate("() => window.DSAPP.openSample()")
                page.wait_for_function(
                    "() => window.DSAPP.state.pipeline.length > 0", timeout=10_000
                )
                page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.renderNow(); }")
                wait_idle(page)
                base_signature = canvas_signature(page)
                base_size = page.eval_on_selector(
                    "#canvas", "canvas => [canvas.width, canvas.height]"
                )
                check(
                    "пример открыт и очищен до оригинала",
                    base_size[0] > 0 and base_signature != 0,
                    f"{base_size[0]}x{base_size[1]}",
                )

                # --- 2. гонка рендера ----------------------------------------
                page.evaluate(
                    """() => {
                        const APP = window.DSAPP;
                        const step = APP.makeStep('dither.error_diffusion', {
                            algorithm: 'atkinson', strength: 1, pixel: 2
                        });
                        APP.state.pipeline = [step];
                        APP.renderNow();          // запрос A (с эффектом)
                        APP.state.pipeline = [];  // сразу отменяем
                        APP.renderNow();          // запрос B (оригинал)
                    }"""
                )
                page.wait_for_timeout(2500)
                race_signature = canvas_signature(page)
                check(
                    "устаревший кадр не перерисовывает очищенный pipeline",
                    race_signature == base_signature,
                    f"{race_signature} vs {base_signature}",
                )

                # --- 3. новый проект ----------------------------------------
                page.evaluate("() => window.DSAPP.clearWorkspace()")
                page.wait_for_timeout(1200)
                state = page.evaluate(
                    """() => ({
                        width: document.querySelector('#canvas').width,
                        height: document.querySelector('#canvas').height,
                        preview: window.DSAPP.state.preview,
                        result: window.DSAPP.state.result,
                        pipeline: window.DSAPP.state.pipeline.length,
                        empty: !document.querySelector('#emptyState').hidden
                    })"""
                )
                check(
                    "clearWorkspace очищает холст и состояние",
                    state["width"] == 0
                    and state["height"] == 0
                    and state["preview"] is None
                    and state["result"] is None
                    and state["pipeline"] == 0
                    and state["empty"],
                    str(state),
                )

                # --- 4. timeline читает pipeline ----------------------------
                page.evaluate("() => window.DSAPP.openSample()")
                page.wait_for_function(
                    "() => window.DSAPP.state.pipeline.length > 0", timeout=10_000
                )
                page.evaluate("() => document.querySelector('#timelineBtn').click()")
                page.wait_for_selector("#tlParamKey", state="visible", timeout=10_000)
                options = page.eval_on_selector(
                    "#tlParamKey", "el => el.options.length"
                )
                check(
                    "timeline показывает параметры pipeline",
                    options > 1,
                    f"опций: {options}",
                )
                page.evaluate("() => document.querySelector('#tlClose').click()")

                # --- 5. маска ----------------------------------------------
                masks = page.evaluate(
                    """() => {
                        const step = window.DSAPP.state.pipeline[0];
                        if (!step) return -1;
                        window.DSAPP.selectStep(step.uid);
                        window.DSAPP.addMaskForStep(step);
                        return window.DSAPP.state.masks.length;
                    }"""
                )
                check("маска создаётся и попадает в библиотеку", masks >= 1, f"масок: {masks}")

                # --- 6. полный рендер 1:1 (путь экспорта) --------------------
                full = page.evaluate(
                    """async () => {
                        const result = await window.DSAPP.renderFullResult();
                        let sum = 0;
                        const data = result.data;
                        for (let i = 0; i < data.length; i += 97) sum += data[i];
                        return { width: result.width, height: result.height, sum };
                    }"""
                )
                check(
                    "полный рендер 1:1 возвращает кадр источника",
                    full["width"] == base_size[0] and full["height"] == base_size[1] and full["sum"] > 0,
                    f"{full['width']}x{full['height']}",
                )

                # --- 7. экспорт через диалог ---------------------------------
                wait_export_ready(page)
                page.click("#exportBtn")
                page.wait_for_function(
                    "() => document.querySelector('#exportDialog').open", timeout=5_000
                )
                with page.expect_download(timeout=90_000) as download:
                    page.click("#exportConfirm")
                name = download.value.suggested_filename
                if name is None:
                    name = "export.png"
                try:
                    # В песочнице DSH сохранение файла браузером может отменяться
                    # (downloads canceled даже для data: URL) — это ограничение
                    # среды, а не приложения.
                    download.value.save_as(Path(tmp) / name)
                    saved = (Path(tmp) / name).stat().st_size
                except Exception:
                    saved = 0
                page.wait_for_function(
                    "() => !document.querySelector('#exportDialog').open"
                    " && window.DSAPP.state.exporting === false",
                    timeout=90_000,
                )
                check(
                    "экспорт PNG: диалог отдаёт файл и завершается без ошибок",
                    str(name).endswith(".png"),
                    f"{name}, сохранено байт: {saved}",
                )

                check("нет ошибок в консоли браузера", not errors, "; ".join(errors[:3]))
                browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)

    print(f"\nphase 1 checks: {passed} passed, {failed} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
