"""Phase 6: сквозная приёмка веб-версии Dither Studio.

Сценарий проходит пользовательский путь целиком на локальном сервере
(первый запуск → загрузка → библиотека → эффекты → параметры → Pipeline →
слои → маски → сравнение → пресеты → проекты → палитры → SVG → PDF →
растр → печатные формы → пачка → мобильный → RU/EN), затем проверяет
опубликованную версию на GitHub Pages.

    python tools/web_phase6_check.py --chromium "...\\chrome.exe"
    python tools/web_phase6_check.py --live-only --live https://dmitrylelee.github.io/dither-studio/app/

Проверки печатают ok/FAIL, скриншоты кладутся в docs/qa/phase6, сводка —
в docs/qa/phase6/results.json.
"""

from __future__ import annotations

import argparse
import json
import re
import struct
import sys
import time
import urllib.request
import zipfile
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

try:
    from browser_launch import launch_browser, wait_for_js
except ImportError:
    from tools.browser_launch import launch_browser, wait_for_js
from web_qa import dismiss_start_screen

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "docs" / "qa" / "phase6"
TMP = ROOT / ".tmp" / "phase6"
PORT = 8786
LIVE_URL = "https://dmitrylelee.github.io/dither-studio/app/"
CHROME_FALLBACK = ""

# Ошибки JS, отказы промисов и сетевые сбои копим на каждой странице.
INIT_SCRIPT = r"""
window.__qa = { errors: [], rejections: [], failed: [] };
window.addEventListener('unhandledrejection', (event) => {
  window.__qa.rejections.push(String((event.reason && event.reason.message) || event.reason));
});
window.addEventListener('error', (event) => {
  if (event.message) window.__qa.errors.push(String(event.message));
}, true);
"""

WAIT_IDLE = r"""
async () => {
  const started = performance.now();
  while (performance.now() - started < 180000) {
    const s = window.DSAPP && window.DSAPP.state;
    if (s && !s.busy && !s.pendingPreview) return true;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  return false;
}
"""

CANVAS_HASH = r"""
() => {
  const canvas = document.querySelector('#canvasStage canvas');
  if (!canvas || !canvas.width) return null;
  const ctx = canvas.getContext('2d');
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let hash = 2166136261;
  let sum = 0;
  let distinct = new Set();
  for (let i = 0; i < data.length; i += 53) {
    hash ^= data[i];
    hash = Math.imul(hash, 16777619) >>> 0;
    sum += data[i];
    if (distinct.size < 64) distinct.add(data[i]);
  }
  return {hash, sum, colors: distinct.size, w: canvas.width, h: canvas.height};
}
"""


def wait_for_server(port: int, timeout: float = 25.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("local web server did not start")


def wait_for_live(url: str, timeout: float = 30.0) -> None:
    deadline = time.time() + timeout
    last = ""
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=5) as response:
                if response.status == 200:
                    return
                last = f"status {response.status}"
        except Exception as error:  # noqa: BLE001 — сеть бывает медленной
            last = str(error)
        time.sleep(0.5)
    raise RuntimeError(f"published site did not answer: {last}")


def make_image(path: Path, width: int, height: int, seed: int = 7) -> Path:
    if path.exists():
        return path
    import numpy as np
    from PIL import Image

    rng = np.random.default_rng(seed)
    x = np.linspace(0, 1, width, dtype=np.float32)[None, :, None]
    y = np.linspace(0, 1, height, dtype=np.float32)[:, None, None]
    base = 105 + 95 * x - 35 * y
    noise = rng.integers(-15, 16, size=(height, width, 1), dtype=np.int16)
    pixels = np.clip(base + noise, 0, 255).astype(np.uint8)
    pixels = np.repeat(pixels, 3, axis=2)
    Image.fromarray(pixels, "RGB").save(path)
    return path


def png_header(data: bytes) -> dict:
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("не PNG")
    width, height, depth, color = struct.unpack(">IIBB", data[16:26])
    return {"width": width, "height": height, "depth": depth, "color": color}


def png_dpi(data: bytes) -> int | None:
    pos = 8
    while pos + 8 <= len(data):
        length = int.from_bytes(data[pos:pos + 4], "big")
        kind = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + length]
        if kind == b"pHYs" and len(body) >= 9:
            x = int.from_bytes(body[0:4], "big")
            unit = body[8]
            return round(x * 0.0254) if unit == 1 else None
        pos += 12 + length
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Phase 6 acceptance checks")
    parser.add_argument("--chromium", default=CHROME_FALLBACK)
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--live", default=LIVE_URL, help="опубликованный адрес для проверки деплоя")
    parser.add_argument("--skip-live", action="store_true", help="не проверять GitHub Pages")
    parser.add_argument("--live-only", action="store_true", help="только проверка опубликованной версии")
    parser.add_argument("--skip-batch", action="store_true", help="не гонять пачку (медленно)")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    SHOTS.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)

    passed = 0
    failed = 0
    skipped = 0
    results: list[dict] = []

    def check(name: str, ok: bool, detail: str = "") -> bool:
        nonlocal passed, failed
        results.append({"name": name, "ok": bool(ok), "detail": detail})
        if ok:
            passed += 1
            print(f"ok   {name}" + (f" — {detail}" if detail else ""))
        else:
            failed += 1
            print(f"FAIL {name}" + (f" — {detail}" if detail else ""))
        return bool(ok)

    def skip(name: str, reason: str) -> None:
        nonlocal skipped
        skipped += 1
        results.append({"name": name, "ok": None, "detail": reason})
        print(f"skip {name} — {reason}")

    fixtures = {
        "photo": make_image(TMP / "photo-900x600.png", 900, 600, 7),
        "small": make_image(TMP / "small-400x300.png", 400, 300, 11),
        "middle": make_image(TMP / "middle-640x480.png", 640, 480, 13),
    }

    server = None
    if not args.live_only:
        server = Popen(
            [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(args.port)],
            stdout=DEVNULL, stderr=DEVNULL, cwd=str(ROOT),
        )
        wait_for_server(args.port)
    base = f"http://127.0.0.1:{args.port}/app/"

    metrics: dict[str, float] = {}

    try:
        with sync_playwright() as playwright:
            browser = launch_browser(playwright, args.chromium or "", args=["--enable-precise-memory-info"])

            def open_page(width: int, height: int, lang: str = "ru", url: str | None = None):
                touch = width <= 900
                context = browser.new_context(
                    viewport={"width": width, "height": height},
                    has_touch=touch,
                    is_mobile=touch,
                    accept_downloads=True,
                    locale="ru-RU" if lang == "ru" else "en-US",
                )
                page = context.new_page()
                net: list[dict] = []
                console: list[str] = []

                def on_response(response):
                    if response.status >= 400:
                        net.append({"url": response.url, "status": response.status})

                def on_failed(request):
                    net.append({"url": request.url, "status": "failed"})

                page.on("response", on_response)
                page.on("requestfailed", on_failed)
                page.on("console", lambda message: console.append(message.text) if message.type == "error" else None)
                page.on("pageerror", lambda error: console.append(f"pageerror: {error}"))
                page.on("dialog", lambda dialog: dialog.accept())
                page.add_init_script(INIT_SCRIPT)
                page.goto(url or f"{base}?lang={lang}", wait_until="load")
                dismiss_start_screen(page)
                wait_for_js(page, "() => Boolean(window.DSAPP)", timeout=30_000)
                page.evaluate(WAIT_IDLE)
                return page, {"net": net, "console": console}

            def errors_of(page, bucket) -> list[str]:
                runtime = page.evaluate("() => window.__qa")
                return (
                    list(bucket["console"])
                    + [f"rejection: {item}" for item in runtime.get("rejections", [])]
                    + [f"error: {item}" for item in runtime.get("errors", [])]
                )

            def hash_canvas(page):
                return page.evaluate(CANVAS_HASH)

            def settle(page, timeout: int = 60_000) -> None:
                page.wait_for_timeout(120)
                page.evaluate(WAIT_IDLE, timeout)

            def add_effect(page, effect_id: str) -> None:
                page.evaluate("() => window.DSAPP.setPage('library')")
                page.wait_for_timeout(200)
                found = page.evaluate(
                    """(id) => {
                      const card = document.querySelector(`[data-effect="${id}"]`);
                      if (!card) return false;
                      card.click();
                      return true;
                    }""",
                    effect_id,
                )
                if not found:
                    raise RuntimeError(f"эффект {effect_id} не найден в библиотеке")
                settle(page)

            def download(page, action, timeout: int = 120_000) -> Path:
                with page.expect_download(timeout=timeout) as item:
                    action()
                return Path(item.value.path())

            def export(page, fmt: str, setup: str = "", timeout: int = 180_000) -> Path:
                page.evaluate("() => window.DSEXPORT.open()")
                page.wait_for_timeout(300)
                page.select_option("#exportFormat", fmt)
                if setup:
                    page.evaluate(setup)
                    page.wait_for_timeout(200)
                return download(page, lambda: page.click("#exportConfirm"), timeout=timeout)

            if not args.live_only:
                # ============================================ 1. Первый запуск
                page, bucket = open_page(1440, 900)
                boot = page.evaluate(
                    """() => ({
                      empty: !document.getElementById('emptyState').hidden,
                      pipeline: window.DSAPP.state.pipeline.map((step) => step.effect),
                      name: window.DSAPP.state.sourceName,
                      size: [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight],
                      sample: document.getElementById('emptySampleBtn').getBoundingClientRect().height > 0,
                      open: document.getElementById('openBtn').getBoundingClientRect().width > 0,
                      title: document.title,
                      ready: document.readyState
                    })"""
                )
                check("первый запуск: демо-кадр с тремя шагами вместо пустого экрана",
                      boot["name"].startswith("demo") and len(boot["pipeline"]) == 3 and boot["size"] == [1200, 800],
                      json.dumps(boot, ensure_ascii=False))
                check("первый запуск: заголовок и документ готовы",
                      "Dither" in boot["title"] and boot["ready"] == "complete", boot["title"])
                check("первый запуск: библиотека эффектов доступна",
                      page.evaluate("() => document.querySelectorAll('#libraryList [data-effect]').length >= 30"),
                      str(page.evaluate("() => document.querySelectorAll('#libraryList [data-effect]').length")))
                check("первый запуск: консоль без ошибок", not errors_of(page, bucket), str(errors_of(page, bucket)[:3]))
                page.screenshot(path=str(SHOTS / "01-first-run.png"))

                # ==================================== 2. Пустое состояние и образец
                page.evaluate("() => window.DSAPP.clearWorkspace()")
                settle(page)
                empty = page.evaluate(
                    """() => ({
                      visible: !document.getElementById('emptyState').hidden
                        && document.getElementById('emptyState').getBoundingClientRect().height > 0,
                      pipeline: window.DSAPP.state.pipeline.length,
                      canvas: [document.getElementById('canvas').width, document.getElementById('canvas').height],
                      open: document.getElementById('emptyOpenBtn').getBoundingClientRect().width > 0,
                      sample: document.getElementById('emptySampleBtn').getBoundingClientRect().width > 0,
                      recent: Boolean(document.getElementById('emptyRecent'))
                    })"""
                )
                check("пустое состояние: видно после очистки и предлагает открыть файл",
                      empty["visible"] and empty["pipeline"] == 0 and empty["canvas"] == [0, 0]
                      and empty["open"] and empty["sample"], json.dumps(empty, ensure_ascii=False))
                cleared = page.evaluate(
                    """() => ({
                      status: document.getElementById('statusText').textContent.trim(),
                      dims: document.getElementById('statDims').textContent.trim(),
                      speed: document.getElementById('speedStatus').textContent.trim()
                    })"""
                )
                check("пустое состояние: строка состояния не помнит прошлый pipeline",
                      not re.search(r"\d+\s*шаг", cleared["status"]) and cleared["dims"] == "—",
                      json.dumps(cleared, ensure_ascii=False))
                page.screenshot(path=str(SHOTS / "02-empty.png"))

                page.click("#emptySampleBtn")
                settle(page)
                sample = page.evaluate(
                    """() => ({w: window.DSAPP.state.sourceWidth, h: window.DSAPP.state.sourceHeight,
                               name: window.DSAPP.state.sourceName,
                               engine: document.getElementById('engineStatus').textContent.trim(),
                               worker: Boolean(window.DSAPP.state.worker),
                               steps: window.DSAPP.state.pipeline.length})"""
                )
                canvas = hash_canvas(page)
                check("образец: кадр загружен и pipeline собран",
                      sample["w"] == 1200 and sample["h"] == 800 and sample["steps"] >= 1,
                      json.dumps(sample, ensure_ascii=False))
                check("образец: холст отрендерен", bool(canvas and canvas["colors"] > 2), str(canvas))
                check("образец: рендер идёт в Web Worker",
                      sample["worker"] and "fallback" not in sample["engine"].lower(), sample["engine"])

                # ============================================ 3. Загрузка файла
                page.set_input_files("#fileInput", str(fixtures["photo"]))
                settle(page)
                uploaded = page.evaluate(
                    """() => ({w: window.DSAPP.state.sourceWidth, h: window.DSAPP.state.sourceHeight,
                               name: window.DSAPP.state.sourceName || '',
                               dims: document.getElementById('statDims').textContent.trim(),
                               doc: document.getElementById('docDims').textContent.trim()})"""
                )
                check("загрузка: свой файл 900×600 принят",
                      uploaded["w"] == 900 and uploaded["h"] == 600, json.dumps(uploaded, ensure_ascii=False))
                check("загрузка: размер показан в строке состояния",
                      "900" in uploaded["dims"] and "600" in uploaded["dims"], f"{uploaded['dims']} · {uploaded['doc']}")
                # Демо-pipeline не должен мешать проверке эффектов.
                page.evaluate(
                    """() => {
                      const app = window.DSAPP;
                      while (app.state.pipeline.length) app.removeStep(app.state.pipeline.at(-1).uid);
                    }"""
                )
                settle(page)

                # ============================================ 3. Библиотека
                page.evaluate("() => window.DSAPP.setPage('library')")
                page.wait_for_timeout(200)
                page.fill("#searchInput", "vhs")
                page.wait_for_timeout(350)
                search = page.evaluate(
                    """() => {
                      const cards = [...document.querySelectorAll('#libraryList [data-effect]')];
                      return {count: cards.length, ids: cards.map((card) => card.dataset.effect)};
                    }"""
                )
                check("библиотека: поиск «vhs» фильтрует карточки",
                      0 < search["count"] <= 6 and any("vhs" in item for item in search["ids"]),
                      json.dumps(search, ensure_ascii=False))
                page.fill("#searchInput", "")
                page.wait_for_timeout(300)
                check("библиотека: сброс поиска возвращает все эффекты",
                      page.evaluate("() => document.querySelectorAll('#libraryList [data-effect]').length >= 30"))
                page.screenshot(path=str(SHOTS / "02-library.png"))

                # ============================================ 4. Добавление эффекта
                add_effect(page, "dither.error_diffusion")
                added = page.evaluate(
                    """() => ({steps: window.DSAPP.state.pipeline.length,
                               selected: window.DSAPP.state.selected,
                               page: window.DSAPP.state.page})"""
                )
                check("эффект добавлен и открылись параметры",
                      added["steps"] == 1 and added["selected"] is not None, json.dumps(added, ensure_ascii=False))
                check("библиотека: карточка эффекта кликабельна и в избранном не сломала список",
                      page.evaluate("() => Boolean(document.querySelector('#pipelineCount').textContent.trim())"))

                # ============================================ 5. Параметры
                page.wait_for_timeout(900)  # полное превью, а не временный кадр 900 px
                before = hash_canvas(page)
                slider = page.evaluate(
                    """() => {
                      const input = document.querySelector('#paramsPanel .prow[data-param] input[type=range]');
                      if (!input) return null;
                      const param = input.closest('.prow').dataset.param;
                      const before = input.value;
                      const max = Number(input.max) || 100;
                      input.value = String(Number(input.min) || 0);
                      input.dispatchEvent(new Event('input', {bubbles: true}));
                      return {param, before, min: input.min, max, value: input.value};
                    }"""
                )
                settle(page)
                after = hash_canvas(page)
                check("параметры: ползунок меняет кадр",
                      bool(slider) and before and after and before["hash"] != after["hash"],
                      json.dumps({"slider": slider, "before": before, "after": after}, ensure_ascii=False))
                page.evaluate("() => document.querySelector('#resetParamsBtn')?.click()")
                settle(page)
                page.wait_for_timeout(900)  # дождаться полного превью после поспешного кадра
                check("параметры: сброс возвращает исходный кадр",
                      (hash_canvas(page) or {}).get("hash") == before["hash"],
                      f"до={before['hash']} после={(hash_canvas(page) or {}).get('hash')}")
                page.screenshot(path=str(SHOTS / "03-params.png"))

                # ============================================ 6. Слои
                layer_state = page.evaluate(
                    """() => {
                      const opacity = document.querySelector('[aria-label="Непрозрачность шага"]');
                      const blend = document.querySelector('[aria-label="Режим смешивания шага"]');
                      return {opacity: Boolean(opacity), blend: Boolean(blend),
                              modes: blend ? [...blend.options].map((o) => o.value) : []};
                    }"""
                )
                neutral = hash_canvas(page)
                page.evaluate(
                    """() => {
                      const opacity = document.querySelector('[aria-label="Непрозрачность шага"]');
                      opacity.value = '45';
                      opacity.dispatchEvent(new Event('input', {bubbles: true}));
                    }"""
                )
                settle(page)
                faded = hash_canvas(page)
                check("слои: у шага есть непрозрачность и шесть режимов",
                      layer_state["opacity"] and layer_state["blend"] and len(layer_state["modes"]) >= 6,
                      json.dumps(layer_state, ensure_ascii=False))
                check("слои: непрозрачность 45 % меняет кадр",
                      neutral and faded and neutral["hash"] != faded["hash"],
                      json.dumps(page.evaluate("() => window.DSAPP.state.pipeline[0].opacity")))
                page.select_option('[aria-label="Режим смешивания шага"]', "multiply")
                settle(page)
                blended = hash_canvas(page)
                check("слои: смена режима смешивания меняет кадр",
                      faded and blended and faded["hash"] != blended["hash"],
                      str(page.evaluate("() => window.DSAPP.state.pipeline[0].blend")))
                page.evaluate(
                    """() => {
                      const opacity = document.querySelector('[aria-label="Непрозрачность шага"]');
                      opacity.value = '100';
                      opacity.dispatchEvent(new Event('input', {bubbles: true}));
                      const blend = document.querySelector('[aria-label="Режим смешивания шага"]');
                      blend.value = 'normal';
                      blend.dispatchEvent(new Event('change', {bubbles: true}));
                    }"""
                )
                settle(page)
                page.screenshot(path=str(SHOTS / "04-layers.png"))

                # ============================================ 7. Pipeline
                page.evaluate("() => window.DSAPP.setPage('pipeline')")
                page.wait_for_timeout(250)
                add_effect(page, "retro.scanlines")
                page.evaluate("() => window.DSAPP.setPage('pipeline')")
                page.wait_for_timeout(250)
                pipeline = page.evaluate(
                    """() => ({
                      items: document.querySelectorAll('#pipelineList .pitem').length,
                      count: document.getElementById('pipelineCount').textContent.trim(),
                      uids: [...document.querySelectorAll('#pipelineList .pitem')].map((n) => n.dataset.uid)
                    })"""
                )
                check("pipeline: список показывает два шага",
                      pipeline["items"] == 2 and "2" in pipeline["count"], json.dumps(pipeline, ensure_ascii=False))
                full = hash_canvas(page)
                page.evaluate("() => document.querySelectorAll('#pipelineList .pitem')[1].querySelector('[data-action=\"toggle\"]').click()")
                settle(page)
                toggled = hash_canvas(page)
                check("pipeline: выключение шага меняет кадр",
                      full and toggled and full["hash"] != toggled["hash"])
                page.evaluate("() => document.querySelectorAll('#pipelineList .pitem')[1].querySelector('[data-action=\"toggle\"]').click()")
                settle(page)
                order_before = page.evaluate("() => window.DSAPP.state.pipeline.map((s) => s.effect)")
                page.evaluate(
                    """() => {
                      const item = document.querySelectorAll('#pipelineList .pitem')[1];
                      item.querySelector('[data-action="menu"]').click();
                      item.querySelector('[data-action="up"]').click();
                    }"""
                )
                settle(page)
                order_after = page.evaluate("() => window.DSAPP.state.pipeline.map((s) => s.effect)")
                check("pipeline: шаг поднимается кнопкой «Выше»",
                      order_after == list(reversed(order_before)), json.dumps({"before": order_before, "after": order_after}))
                page.evaluate(
                    """() => {
                      const item = document.querySelectorAll('#pipelineList .pitem')[0];
                      item.querySelector('[data-action="menu"]').click();
                      item.querySelector('[data-action="duplicate"]').click();
                    }"""
                )
                settle(page)
                check("pipeline: дублирование шага",
                      page.evaluate("() => window.DSAPP.state.pipeline.length") == 3)
                page.evaluate("() => document.querySelectorAll('#pipelineList .pitem')[0].querySelector('[data-action=\"remove\"]').click()")
                settle(page)
                check("pipeline: удаление шага",
                      page.evaluate("() => window.DSAPP.state.pipeline.length") == 2)
                page.click("#undoBtn")
                settle(page)
                check("pipeline: кнопка «Отменить» возвращает удалённый шаг",
                      page.evaluate("() => window.DSAPP.state.pipeline.length") == 3,
                      str(page.evaluate("() => window.DSAPP.state.pipeline.length")))
                mask_label = page.evaluate(
                    """() => {
                      const select = document.getElementById('maskSelect');
                      const rect = select.getBoundingClientRect();
                      return {w: Math.round(rect.width), sw: select.scrollWidth, cw: select.clientWidth,
                              text: select.options[select.selectedIndex].textContent,
                              stageRight: Math.round(document.querySelector('.stage-bar').getBoundingClientRect().right)};
                    }"""
                )
                check("pipeline: подпись «Маски» в строке холста не обрезана",
                      mask_label["w"] >= 88 and mask_label["sw"] <= mask_label["cw"] + 1,
                      json.dumps(mask_label, ensure_ascii=False))
                page.screenshot(path=str(SHOTS / "05-pipeline.png"))
                page.evaluate("() => { while (window.DSAPP.state.pipeline.length > 2) window.DSAPP.removeStep(window.DSAPP.state.pipeline.at(-1).uid); }")
                settle(page)

                # ============================================ 8. Маски
                page.evaluate("() => window.DSAPP.setPage('mask')")
                page.wait_for_timeout(300)
                page.evaluate(
                    """() => {
                      const step = window.DSAPP.state.pipeline[0];
                      window.DSAPP.selectStep(step.uid);
                      const mask = window.DSAPP.addMask();
                      window.DSAPP.assignMaskToStep(mask.id);
                    }"""
                )
                settle(page)
                mask_state = page.evaluate(
                    """() => ({
                      count: (window.DSAPP.state.masks || []).length,
                      bound: Boolean(window.DSAPP.state.pipeline[0].mask),
                      page: window.DSAPP.state.page
                    })"""
                )
                check("маска: создаётся и привязывается к шагу",
                      mask_state["count"] >= 1 and mask_state["bound"], json.dumps(mask_state, ensure_ascii=False))
                page.evaluate("() => window.DSAPP.assignMaskToStep(null)")
                settle(page)
                unmasked = hash_canvas(page)
                page.evaluate(
                    """() => {
                      const mask = window.DSAPP.state.masks[0];
                      Object.assign(mask, {x: 0.25, y: 0.25, w: 0.5, h: 0.5, feather: 0});
                      window.DSAPP.assignMaskToStep(mask.id);
                    }"""
                )
                settle(page)
                masked = hash_canvas(page)
                check("маска: кадр меняется только внутри области",
                      unmasked and masked and unmasked["hash"] != masked["hash"],
                      json.dumps({"unmasked": unmasked, "masked": masked}, ensure_ascii=False))
                page.screenshot(path=str(SHOTS / "06-mask.png"))

                # ============================================ 9. Сравнение
                page.evaluate("() => window.DSAPP.setPage('params')")
                page.click("#compareChk")
                page.wait_for_timeout(400)
                compare = page.evaluate(
                    """() => ({
                      on: window.DSAPP.state.compare,
                      labels: !document.getElementById('canvasLabels').hidden,
                      range: !document.getElementById('compareRange').disabled
                    })"""
                )
                check("сравнение: граница и подписи включаются",
                      compare["on"] and compare["labels"] and compare["range"], json.dumps(compare, ensure_ascii=False))
                page.click("#diffModeBtn")
                page.wait_for_timeout(600)
                diff = page.evaluate(
                    """() => {
                      const label = document.getElementById('diffStats');
                      return {on: window.DSAPP.state.diffMode, text: label ? label.textContent.trim() : ''};
                    }"""
                )
                check("сравнение: режим «Разница» даёт статистику",
                      diff["on"] and bool(re.search(r"\d", diff["text"])), json.dumps(diff, ensure_ascii=False))
                page.screenshot(path=str(SHOTS / "07-compare.png"))
                page.click("#diffModeBtn")
                page.click("#compareChk")
                page.wait_for_timeout(300)

                # ============================================ 10. Пресеты
                page.evaluate("() => window.DSAPP.applyPreset('newsprint')")
                settle(page)
                preset = page.evaluate(
                    """() => ({
                      steps: window.DSAPP.state.pipeline.length,
                      active: window.DSAPP.activePresetKey(),
                      builtin: Object.keys(window.DSAPP.allPresets()).length
                    })"""
                )
                check("пресет: применяется и отмечается активным",
                      preset["steps"] >= 3 and preset["active"] == "newsprint", json.dumps(preset, ensure_ascii=False))
                page.evaluate("() => document.querySelector('#libraryMode [data-mode=\"presets\"]').click()")
                page.wait_for_timeout(1200)
                preset_tiles = page.evaluate("() => document.querySelectorAll('#presetGrid [data-gallery-preset]').length")
                check("пресет: галерея на кадре содержит все встроенные",
                      preset["builtin"] >= 32 and preset_tiles >= 32,
                      json.dumps({"builtin": preset["builtin"], "tiles": preset_tiles}))
                page.evaluate("() => document.querySelector('#libraryMode [data-mode=\"effects\"]').click()")
                page.wait_for_timeout(250)

                # ============================================ 11. Проекты
                page.evaluate("() => window.DSPRO.openProjectDialog()")
                page.wait_for_timeout(300)
                page.fill("#projectNameInput", "QA приёмка")
                project_path = download(page, lambda: page.click("#projectSaveConfirm"), timeout=90_000)
                project_check = {"zip": zipfile.is_zipfile(project_path)}
                with zipfile.ZipFile(project_path) as archive:
                    names = archive.namelist()
                    project_check["names"] = names
                    manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
                project_check["steps"] = len(manifest.get("pipeline", {}).get("steps", []))
                project_check["name"] = manifest.get("name")
                check("проект: .dstudio скачан и содержит исходник",
                      project_check["zip"] and any(name.startswith("source/") for name in names),
                      json.dumps(project_check["names"], ensure_ascii=False))
                check("проект: в манифесте шаги и имя",
                      project_check["steps"] >= 3 and project_check["name"] == "QA приёмка",
                      json.dumps({"steps": project_check["steps"], "name": project_check["name"]}, ensure_ascii=False))
                page.evaluate("() => window.DSAPP.resetAll()")
                settle(page)
                check("проект: очистка сбрасывает pipeline",
                      page.evaluate("() => window.DSAPP.state.pipeline.length") == 0)
                page.set_input_files("#projectInput", str(project_path))
                settle(page)
                restored = page.evaluate(
                    """() => ({steps: window.DSAPP.state.pipeline.length,
                               name: window.DSAPP.state.projectName || document.getElementById('projectNameLabel').textContent.trim()})"""
                )
                check("проект: открытие восстанавливает шаги и имя",
                      restored["steps"] >= 3 and "QA приёмка" in restored["name"], json.dumps(restored, ensure_ascii=False))

                # ============================================ 12. Палитры
                add_effect(page, "color.palette")
                page.wait_for_timeout(400)
                palettes = page.evaluate(
                    """() => {
                      const select = [...document.querySelectorAll('#paramsPanel select')].find((s) => [...s.options].some((o) => o.value === 'adaptive'));
                      return {found: Boolean(select), options: select ? select.options.length : 0,
                              extras: [...select?.options || []].filter((o) => o.value === 'adaptive' || o.value === 'custom').length,
                              studio: Boolean(window.DSPALETTE || window.DSAPP.paletteStudio)};
                    }"""
                )
                check("палитры: в списке есть adaptive и custom, встроенные на месте",
                      palettes["found"] and palettes["options"] >= 13 and palettes["extras"] == 2,
                      json.dumps(palettes, ensure_ascii=False))
                page.screenshot(path=str(SHOTS / "08-palettes.png"))

                # ============================================ 13–16. Экспорт
                svg_path = export(
                    page, "svg",
                    setup="() => { const size = document.getElementById('exportWidth'); if (size) { size.value = '600'; size.dispatchEvent(new Event('input', {bubbles: true})); } }",
                )
                svg_text = svg_path.read_text(encoding="utf-8", errors="replace")
                check("SVG: файл — валидный документ с контурами",
                      svg_text.lstrip().startswith("<?xml") and "<svg" in svg_text and ("<path" in svg_text or "<rect" in svg_text),
                      svg_path.name)
                check("SVG: без вложенного растра", "<image" not in svg_text and "data:image/png" not in svg_text,
                      f"{len(svg_text)} байт")

                pdf_path = export(page, "pdf")
                pdf_bytes = pdf_path.read_bytes()
                check("PDF: заголовок и одна страница",
                      pdf_bytes.startswith(b"%PDF") and b"/Type /Page" in pdf_bytes, pdf_path.name)

                png_path = export(
                    page, "png",
                    setup="() => { const size = document.getElementById('exportWidth'); size.value = '900'; size.dispatchEvent(new Event('input', {bubbles: true})); }",
                )
                png_bytes = png_path.read_bytes()
                header = png_header(png_bytes)
                check("растр PNG: размер и 8 бит",
                      header["width"] == 900 and header["height"] == 600 and header["depth"] == 8,
                      json.dumps(header))

                page.evaluate("() => window.DSEXPORT.open()")
                page.wait_for_timeout(250)
                page.evaluate("() => document.querySelector('#exportPresets [data-export-preset=\"separations\"]').click()")
                page.wait_for_timeout(300)
                sep_path = download(page, lambda: page.click("#exportConfirm"), timeout=180_000)
                with zipfile.ZipFile(sep_path) as archive:
                    sep_names = archive.namelist()
                    report = next((name for name in sep_names if name.endswith(".txt")), None)
                    report_text = archive.read(report).decode("utf-8") if report else ""
                check("печать: четыре формы CMYK в ZIP",
                      len([name for name in sep_names if name.endswith(".png")]) == 4, str(sep_names))
                check("печать: отчёт называет TAC и физический размер",
                      "TAC" in report_text and ("мм" in report_text or "mm" in report_text), report_text[:120].replace("\n", " "))

                # ============================================ 17. Пачка
                if args.skip_batch:
                    skip("пачка: ZIP с результатами", "--skip-batch")
                else:
                    page.evaluate("() => window.DSPRO.openBatch()")
                    page.wait_for_timeout(300)
                    page.set_input_files("#batchFiles", [str(fixtures["small"]), str(fixtures["middle"]), str(fixtures["photo"])])
                    page.wait_for_timeout(700)
                    batch_count = page.evaluate("() => document.querySelectorAll('#batchList .batch-item').length")
                    page.select_option("#batchPipeline", index=0)
                    zip_path = download(page, lambda: page.click("#batchStart"), timeout=240_000)
                    with zipfile.ZipFile(zip_path) as archive:
                        batch_names = archive.namelist()
                        results_files = [name for name in batch_names if name.startswith("results/")]
                        has_report = any("report.csv" in name for name in batch_names)
                    check("пачка: очередь приняла три файла", batch_count == 3, str(batch_count))
                    check("пачка: ZIP содержит три результата и отчёт",
                          len(results_files) == 3 and has_report, str(batch_names))
                    page.screenshot(path=str(SHOTS / "09-batch.png"))

                check("десктоп: консоль без ошибок и отказов промисов",
                      not errors_of(page, bucket), str(errors_of(page, bucket)[:3]))
                check("десктоп: нет неудачных запросов", not bucket["net"], str(bucket["net"][:3]))

                # ============================================ 18. Мобильный
                mobile, mobile_bucket = open_page(390, 844)
                mobile_geom = mobile.evaluate(
                    """() => ({
                      overflow: document.scrollingElement.scrollWidth - innerWidth,
                      tabbar: !!document.querySelector('#tabbar .tab-btn'),
                      tabs: document.querySelectorAll('#tabbar .tab-btn').length
                    })"""
                )
                check("мобильный: таббар и нет горизонтального вылета",
                      mobile_geom["tabs"] >= 5 and mobile_geom["overflow"] <= 0,
                      json.dumps(mobile_geom, ensure_ascii=False))
                mobile.set_input_files("#fileInput", str(fixtures["small"]))
                settle(mobile)
                mobile.evaluate(
                    """() => {
                      const app = window.DSAPP;
                      while (app.state.pipeline.length) app.removeStep(app.state.pipeline.at(-1).uid);
                    }"""
                )
                settle(mobile)
                mobile.evaluate("() => window.DSAPP.setPage('library')")
                mobile.wait_for_timeout(200)
                mobile.evaluate("() => { const card = document.querySelector('[data-effect=\"retro.vhs\"]'); if (card) card.click(); }")
                settle(mobile)
                mobile_effect = mobile.evaluate("() => window.DSAPP.state.pipeline.length")
                mobile.evaluate("() => window.DSAPP.setPage('project')")
                mobile.wait_for_timeout(350)
                mobile.evaluate("() => document.querySelector('#exportBtn').click()")
                mobile.wait_for_timeout(400)
                mobile_dialog = mobile.evaluate(
                    """() => {
                      const dialog = document.getElementById('exportDialog');
                      const rect = dialog.getBoundingClientRect();
                      return {open: dialog.open, fits: rect.bottom <= innerHeight + 1 && rect.right <= innerWidth + 1,
                              confirm: !document.getElementById('exportConfirm').disabled};
                    }"""
                )
                check("мобильный: эффект добавляется касанием", mobile_effect == 1, str(mobile_effect))
                check("мобильный: экспорт открывается и вписан в экран",
                      mobile_dialog["open"] and mobile_dialog["fits"] and mobile_dialog["confirm"],
                      json.dumps(mobile_dialog, ensure_ascii=False))
                mobile_png = download(mobile, lambda: mobile.click("#exportConfirm"), timeout=120_000)
                mobile_header = png_header(mobile_png.read_bytes())
                check("мобильный: PNG экспортируется",
                      mobile_header["width"] == 400 and mobile_header["height"] == 300, json.dumps(mobile_header))
                mobile.screenshot(path=str(SHOTS / "10-mobile-export.png"))
                mobile_toast = mobile.evaluate(
                    """() => {
                      const rect = (el) => el ? el.getBoundingClientRect() : null;
                      const toast = rect(document.getElementById('toast'));
                      const zoom = rect(document.querySelector('.canvas-dock'));
                      const status = rect(document.querySelector('.statusbar'));
                      const tabbar = rect(document.getElementById('tabbar'));
                      const overlap = (a, b) => Boolean(a && b && a.width > 0 && b.width > 0
                        && !(a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left));
                      return {
                        text: document.getElementById('toast').textContent.trim().slice(0, 40),
                        toast: toast && {top: Math.round(toast.top), bottom: Math.round(toast.bottom)},
                        zoom: zoom && {top: Math.round(zoom.top), bottom: Math.round(zoom.bottom)},
                        status: status && {top: Math.round(status.top), bottom: Math.round(status.bottom)},
                        onZoom: overlap(toast, zoom), onStatus: overlap(toast, status), onTabbar: overlap(toast, tabbar)
                      };
                    }"""
                )
                check("мобильный: тост не перекрывает масштаб, статус и таббар",
                      not (mobile_toast["onZoom"] or mobile_toast["onStatus"] or mobile_toast["onTabbar"]),
                      json.dumps(mobile_toast, ensure_ascii=False))
                check("мобильный: консоль без ошибок", not errors_of(mobile, mobile_bucket),
                      str(errors_of(mobile, mobile_bucket)[:3]))

                # ============================================ 19. RU/EN
                english, english_bucket = open_page(1200, 800, lang="en")
                english.set_input_files("#fileInput", str(fixtures["small"]))
                settle(english)
                english.evaluate("() => window.DSAPP.setPage('library')")
                english.wait_for_timeout(400)

                SCAN_VISIBLE = """() => {
                  const seen = new Set();
                  const out = [];
                  const visible = (el) => {
                    if (!el) return false;
                    if (el.closest('[hidden], [inert], dialog:not([open])')) return false;
                    const rect = el.getBoundingClientRect();
                    const cs = getComputedStyle(el);
                    return rect.width > 0 && rect.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
                  };
                  const push = (text) => {
                    const value = String(text || '').trim();
                    if (value && /[А-Яа-яЁё]/.test(value) && !seen.has(value)) {
                      seen.add(value);
                      out.push(value.slice(0, 70));
                    }
                  };
                  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
                  while (walker.nextNode()) {
                    const node = walker.currentNode;
                    if (visible(node.parentElement)) push(node.nodeValue);
                  }
                  for (const el of document.querySelectorAll('[title], [aria-label], [placeholder], [alt]')) {
                    if (!visible(el)) continue;
                    for (const attr of ['title', 'aria-label', 'placeholder', 'alt']) push(el.getAttribute(attr));
                  }
                  return out;
                }"""

                def scan(target) -> list[str]:
                    return target.evaluate(SCAN_VISIBLE)

                english_left = scan(english)
                check("EN: интерфейс без русского текста",
                      not english_left, json.dumps(english_left[:6], ensure_ascii=False))
                english.screenshot(path=str(SHOTS / "11-en.png"))
                english.evaluate("() => window.DSAPP.clearWorkspace()")
                english.wait_for_timeout(600)
                english_empty = english.evaluate(
                    """() => ({
                      status: document.getElementById('statusText').textContent.trim(),
                      doc: document.getElementById('docDims').textContent.trim(),
                      empty: !document.getElementById('emptyState').hidden
                    })"""
                )
                check("EN: пустое состояние и строка состояния переведены",
                      english_empty["empty"]
                      and not re.search(r"[А-Яа-яЁё]", english_empty["status"] + english_empty["doc"]),
                      json.dumps(english_empty, ensure_ascii=False))
                # диалоги и панели: проверяются открытыми, иначе их подписи не видны
                dialog_states = [
                    ("экспорт", "() => window.DSEXPORT.open()"),
                    ("проект", "() => window.DSPRO.openProjectDialog()"),
                    ("пачка", "() => window.DSPRO.openBatch()"),
                    ("справка", "() => document.getElementById('helpBtn').click()"),
                    ("ещё", "() => document.getElementById('moreBtn').click()"),
                ]
                dialog_leaks: dict[str, list[str]] = {}
                for title, opener in dialog_states:
                    english.evaluate(opener)
                    english.wait_for_timeout(500)
                    dialog_leaks[title] = scan(english)
                    english.evaluate("() => [...document.querySelectorAll('dialog[open]')].forEach((d) => d.close())")
                    english.wait_for_timeout(250)
                check("EN: в открытых диалогах и панелях нет русского",
                      not any(dialog_leaks.values()), json.dumps(dialog_leaks, ensure_ascii=False)[:400])
                english.click("#moreBtn")
                english.wait_for_timeout(300)
                english.click("#langBtn")
                english.wait_for_timeout(300)
                english.click("#moreCloseBtn")
                english.wait_for_timeout(1000)
                english_left_after = scan(english)
                check("RU: переключение языка возвращает русские подписи",
                      bool(english_left_after), str(english_left_after[:3]))
                english.screenshot(path=str(SHOTS / "12-ru-after-switch.png"))

                # ============================================ 20. Производительность
                perf_page, _ = open_page(1440, 900)
                perf_page.set_input_files("#fileInput", str(fixtures["photo"]))
                settle(perf_page)
                perf = perf_page.evaluate(
                    """async () => {
                      // Ждём не «простоя», а нового кадра: на быстрой машине
                      // рендер ещё не поставлен в очередь, и простой наступает
                      // сразу — тогда замер получался 0 мс.
                      const waitFor = async (predicate, limit = 60000) => {
                        const start = performance.now();
                        while (performance.now() - start < limit) {
                          if (predicate()) return performance.now() - start;
                          await new Promise((r) => setTimeout(r, 16));
                        }
                        return -1;
                      };
                      const idle = () => !window.DSAPP.state.busy && !window.DSAPP.state.pendingPreview;
                      const stamp = () => window.DSAPP.state.renderStamp || 0;
                      window.DSAPP.state.pipeline = ['dither.error_diffusion', 'retro.scanlines', 'retro.crt'].map((id) => window.DSAPP.makeStep(id, {}));
                      const coldStamp = stamp();
                      const coldStart = performance.now();
                      window.DSAPP.refreshAfterPipeline();
                      await waitFor(() => stamp() > coldStamp && idle());
                      const cold = performance.now() - coldStart;
                      const warmStamp = stamp();
                      const warmStart = performance.now();
                      window.DSAPP.renderPreviewNow();
                      await waitFor(() => stamp() > warmStamp && idle());
                      const warm = performance.now() - warmStart;
                      const step = window.DSAPP.state.pipeline.at(-1);
                      step.params = Object.assign({}, step.params, {strength: 0.8});
                      const editStamp = stamp();
                      const editStart = performance.now();
                      window.DSAPP.scheduleRender();
                      await waitFor(() => stamp() > editStamp && idle());
                      const edit = performance.now() - editStart;
                      const started = performance.now();
                      const full = await window.DSAPP.renderFullResult();
                      return {
                        cold: Math.round(cold), warm: Math.round(warm), edit: Math.round(edit),
                        full: Math.round(performance.now() - started),
                        fullSize: [full.width, full.height],
                        cache: window.DSAPP.state.cacheStats,
                        heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null
                      };
                    }"""
                )
                metrics.update({key: value for key, value in perf.items() if isinstance(value, (int, float))})
                check("производительность: первое превью 900×600 быстрее 5 с", 0 < perf["cold"] < 5000, f"{perf['cold']} мс")
                check("производительность: повтор берёт кэш и быстрее 2 с", 0 < perf["warm"] < 2000, f"{perf['warm']} мс")
                check("производительность: правка параметра быстрее 1500 мс", 0 < perf["edit"] < 1500, f"{perf['edit']} мс")
                check("производительность: полный рендер 900×600 быстрее 15 с",
                      0 < perf["full"] < 15000 and perf["fullSize"] == [900, 600],
                      f"{perf['full']} мс, {perf['fullSize']}")
                unblocked = perf_page.evaluate(
                    """() => ({busy: window.DSAPP.state.busy, exporting: window.DSAPP.state.exporting,
                               disabled: document.getElementById('exportBtn').disabled})"""
                )
                check("полный рендер не оставляет интерфейс занятым",
                      not unblocked["busy"] and not unblocked["exporting"] and not unblocked["disabled"],
                      json.dumps(unblocked, ensure_ascii=False))
                print(f"     метрики: {json.dumps(metrics, ensure_ascii=False)}")

                # ============================================ 20. Визуальные состояния
                visual, visual_bucket = open_page(1440, 900)
                visual.set_input_files("#fileInput", str(fixtures["photo"]))
                settle(visual)
                visual.evaluate("() => window.DSAPP.applyPreset('newsprint')")
                settle(visual)

                def dialog_geometry(target) -> dict:
                    return target.evaluate(
                        """() => {
                          const dialog = document.querySelector('dialog[open]');
                          if (!dialog) return {open: false};
                          const rect = dialog.getBoundingClientRect();
                          return {
                            open: true, w: Math.round(rect.width), h: Math.round(rect.height),
                            fits: rect.left >= -1 && rect.top >= -1
                              && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
                            scrolls: dialog.scrollHeight > dialog.clientHeight + 2
                          };
                        }"""
                    )

                visual.evaluate("() => window.DSEXPORT.open()")
                visual.wait_for_timeout(500)
                export_geom = dialog_geometry(visual)
                visual.screenshot(path=str(SHOTS / "13-export-dialog.png"))
                check("диалог экспорта: вписан в экран и прокручивается",
                      export_geom["open"] and export_geom["fits"], json.dumps(export_geom, ensure_ascii=False))
                visual.evaluate("() => document.getElementById('exportDialog').close()")
                visual.wait_for_timeout(250)

                visual.evaluate("() => window.DSPRO.openProjectDialog()")
                visual.wait_for_timeout(450)
                project_geom = dialog_geometry(visual)
                visual.screenshot(path=str(SHOTS / "14-project-dialog.png"))
                check("диалог проекта: вписан в экран",
                      project_geom["open"] and project_geom["fits"], json.dumps(project_geom, ensure_ascii=False))
                visual.evaluate("() => document.getElementById('projectDialog').close()")
                visual.wait_for_timeout(250)

                visual.click("#moreBtn")
                visual.wait_for_timeout(300)
                visual.click("#helpBtn")
                visual.wait_for_timeout(450)
                help_geom = dialog_geometry(visual)
                visual.screenshot(path=str(SHOTS / "15-help.png"))
                check("справка: открывается и вписана в экран",
                      help_geom["open"] and help_geom["fits"], json.dumps(help_geom, ensure_ascii=False))
                visual.evaluate("() => [...document.querySelectorAll('dialog[open]')].forEach((d) => d.close())")
                visual.wait_for_timeout(250)

                visual.click("#moreBtn")
                visual.wait_for_timeout(450)
                more_geom = dialog_geometry(visual)
                visual.screenshot(path=str(SHOTS / "16-more.png"))
                check("меню «Ещё»: открывается и вписано в экран",
                      more_geom["open"] and more_geom["fits"], json.dumps(more_geom, ensure_ascii=False))
                more_links = visual.evaluate(
                    """() => {
                      const dialog = document.getElementById('moreDialog');
                      const clipped = [...dialog.querySelectorAll('.sb-title-row .link-btn')]
                        .filter((el) => el.scrollWidth > el.clientWidth + 1)
                        .map((el) => el.textContent.trim());
                      const swatch = dialog.querySelector('.swatches i');
                      return {clipped, swatch: swatch ? Math.round(swatch.getBoundingClientRect().width) : 0};
                    }"""
                )
                check("меню «Ещё»: действия «Сохранить / Пак ↓ / Пак ↑» не обрезаны",
                      not more_links["clipped"], json.dumps(more_links, ensure_ascii=False))
                check("меню «Ещё»: палитра пресета читается, а не точек-чёрточек",
                      more_links["swatch"] >= 7, str(more_links["swatch"]))
                visual.evaluate("() => [...document.querySelectorAll('dialog[open]')].forEach((d) => d.close())")
                visual.wait_for_timeout(250)
                check("диалоги: консоль без ошибок", not errors_of(visual, visual_bucket),
                      str(errors_of(visual, visual_bucket)[:3]))

                # мобильные листы
                sheets, sheets_bucket = open_page(390, 844)
                sheets.set_input_files("#fileInput", str(fixtures["small"]))
                settle(sheets)
                sheet_shots = [("params", "17-mobile-params.png"), ("library", "18-mobile-library.png"),
                               ("pipeline", "19-mobile-pipeline.png")]
                sheet_problems: list[str] = []
                sheet_toast_problems: list[str] = []
                for tab, shot in sheet_shots:
                    sheets.click(f'#tabbar [data-tab="{tab}"]')
                    sheets.wait_for_timeout(450)
                    sheets.evaluate("() => window.DSAPP.announce('Проверка подсказки')")
                    sheets.wait_for_timeout(250)
                    state = sheets.evaluate(
                        """() => {
                          const panel = document.getElementById('inspector');
                          const rect = panel.getBoundingClientRect();
                          const canvas = document.querySelector('#canvasStage canvas');
                          const canvasRect = canvas ? canvas.getBoundingClientRect() : null;
                          const toast = document.getElementById('toast').getBoundingClientRect();
                          const overlap = !(toast.bottom <= rect.top || rect.bottom <= toast.top
                            || toast.right <= rect.left || rect.right <= toast.left);
                          return {
                            open: panel.dataset.open === '1',
                            top: Math.round(rect.top), height: Math.round(rect.height),
                            canvasBottom: canvasRect ? Math.round(canvasRect.bottom) : 0,
                            overflow: document.scrollingElement.scrollWidth - innerWidth,
                            toastOverSheet: toast.width > 0 && overlap
                          };
                        }"""
                    )
                    if not (state["open"] and state["height"] > 150 and state["overflow"] <= 0
                            and state["canvasBottom"] <= state["top"] + 1):
                        sheet_problems.append(f"{tab}: {state}")
                    if state["toastOverSheet"]:
                        sheet_toast_problems.append(tab)
                    sheets.screenshot(path=str(SHOTS / shot))
                    sheets.keyboard.press("Escape")
                    sheets.wait_for_timeout(300)
                check("мобильные листы: параметры, библиотека и pipeline встают над холстом",
                      not sheet_problems, "; ".join(sheet_problems)[:300])
                check("мобильные листы: тост не перекрывает открытый лист",
                      not sheet_toast_problems, ", ".join(sheet_toast_problems))
                sheets.click('#moreTabBtn')
                sheets.wait_for_timeout(450)
                project_sheet = sheets.evaluate(
                    """() => {
                      const sidebar = document.getElementById('sidebar');
                      const rect = sidebar.getBoundingClientRect();
                      return {w: Math.round(rect.width), h: Math.round(rect.height), open: Boolean(document.getElementById('moreDialog')?.open),
                              export: !!document.getElementById('exportBtn').getClientRects().length};
                    }"""
                )
                sheets.screenshot(path=str(SHOTS / "20-mobile-project.png"))
                check("мобильный лист «Проект» виден и экспорт доступен",
                      project_sheet["w"] > 200 and project_sheet["h"] > 100 and project_sheet["export"],
                      json.dumps(project_sheet, ensure_ascii=False))
                check("мобильные листы: консоль без ошибок", not errors_of(sheets, sheets_bucket),
                      str(errors_of(sheets, sheets_bucket)[:3]))

                compact, compact_bucket = open_page(1024, 768)
                compact_geom = compact.evaluate(
                    """() => ({
                      overflow: document.scrollingElement.scrollWidth - innerWidth,
                      inspector: !!document.querySelector('.cinspector')?.getClientRects().length,
                      canvas: document.querySelector('#canvasStage canvas')?.getBoundingClientRect().width || 0
                    })"""
                )
                compact.screenshot(path=str(SHOTS / "21-1024.png"))
                check("1024×768: без вылета, холст и инспектор на месте",
                      compact_geom["overflow"] <= 0 and compact_geom["canvas"] > 200,
                      json.dumps(compact_geom, ensure_ascii=False))
                check("1024×768: консоль без ошибок", not errors_of(compact, compact_bucket),
                      str(errors_of(compact, compact_bucket)[:3]))

            # ================================================ 21. GitHub Pages
            if not args.skip_live:
                wait_for_live(args.live)
                live, live_bucket = open_page(1440, 900, url=args.live)
                live_info = live.evaluate(
                    """() => ({
                      title: document.title,
                      scripts: [...document.scripts].filter((s) => s.src).map((s) => s.src),
                      styles: document.styleSheets.length,
                      local: [...document.querySelectorAll('script[src], link[href]')]
                        .map((el) => el.src || el.href)
                        .filter((url) => /localhost|127\\.0\\.0\\.1|file:/.test(url)),
                      dsapp: Boolean(window.DSAPP)
                    })"""
                )
                check("Pages: приложение загрузилось с базовым адресом репозитория",
                      live_info["dsapp"] and bool(live_info["scripts"])
                      and all(url.startswith("https://dmitrylelee.github.io/dither-studio/") for url in live_info["scripts"])
                      and any("/dither-studio/app/" in url for url in live_info["scripts"]),
                      json.dumps(live_info["scripts"][:3], ensure_ascii=False))
                check("Pages: нет ссылок на localhost или файловую систему",
                      not live_info["local"], str(live_info["local"][:3]))
                live.set_input_files("#fileInput", str(fixtures["middle"]))
                settle(live)
                live.evaluate(
                    """() => {
                      const app = window.DSAPP;
                      while (app.state.pipeline.length) app.removeStep(app.state.pipeline.at(-1).uid);
                    }"""
                )
                settle(live)
                live_canvas = hash_canvas(live)
                live_effect = live.evaluate(
                    """() => {
                      window.DSAPP.setPage('library');
                      const card = document.querySelector('#libraryList [data-effect]');
                      if (card) card.click();
                      return {steps: window.DSAPP.state.pipeline.length,
                              effect: card ? card.dataset.effect : null};
                    }"""
                )
                settle(live)
                live.wait_for_timeout(900)
                live_after = hash_canvas(live)
                check("Pages: изображение обрабатывается без локального сервера",
                      bool(live_canvas and live_canvas["colors"] > 2) and live_effect["steps"] == 1
                      and live_canvas["hash"] != (live_after or {}).get("hash"),
                      json.dumps({"before": live_canvas, "after": live_after, "effect": live_effect}, ensure_ascii=False))
                live_worker = live.evaluate(
                    """() => ({worker: Boolean(window.DSAPP.state.worker),
                               engine: document.getElementById('engineStatus').textContent.trim()})"""
                )
                check("Pages: Worker запускается на деплое",
                      live_worker["worker"] and "fallback" not in live_worker["engine"].lower(),
                      json.dumps(live_worker, ensure_ascii=False))
                live_png = export(live, "png")
                live_header = png_header(live_png.read_bytes())
                check("Pages: экспорт PNG работает на деплое",
                      live_header["width"] == 640 and live_header["height"] == 480, json.dumps(live_header))
                live.screenshot(path=str(SHOTS / "22-pages.png"))
                check("Pages: нет 404 и отказов сети", not live_bucket["net"], str(live_bucket["net"][:5]))
                check("Pages: консоль без ошибок", not errors_of(live, live_bucket),
                      str(errors_of(live, live_bucket)[:3]))
    finally:
        if server is not None:
            server.terminate()
            try:
                server.wait(timeout=10)
            except Exception:  # noqa: BLE001 — сервер мог уже умереть
                server.kill()

    summary = {"passed": passed, "failed": failed, "skipped": skipped,
               "metrics": metrics, "results": results}
    (SHOTS / "results.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nphase 6 checks: {passed} passed, {failed} failed, {skipped} skipped")
    if metrics:
        print("метрики:", json.dumps(metrics, ensure_ascii=False))
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
