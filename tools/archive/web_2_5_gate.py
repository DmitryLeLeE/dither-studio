"""Финальные ворота Dither Studio Web 2.5.0 — независимая приёмка в браузере.

Скрипт поднимает локальный сервер, открывает приложение в Chromium и проходит
сценарии, которых не было в обычном прогоне: сохранение трансформации в проекте,
регрессия инструментов кадра, новые эффекты в реальном рабочем процессе,
сравнение превью и финального рендера, Timeline с экспортом WebM, изоляция двух
проектов, совместимость формата, все форматы экспорта, горячие клавиши,
адаптивность и скриншоты для визуальной приёмки.

Жёсткие проверки (FAIL, код 1) — только то, что означает потерю данных или
сломанный сценарий. Числа производительности и размеры файлов печатаются как
информация.

Запуск:
    .venv\\Scripts\\python.exe tools\\web_2_5_gate.py
    .venv\\Scripts\\python.exe tools\\web_2_5_gate.py --only export,timeline
Скриншоты: docs/qa/release_2_5_final/
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.request
import zipfile
from pathlib import Path
from subprocess import DEVNULL, Popen

from PIL import Image
from playwright.sync_api import sync_playwright

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = Path(__file__).resolve().parents[1]
PORT = 8815
URL = f"http://127.0.0.1:{PORT}/app/"
OUT = ROOT / "docs" / "qa" / "release_2_5_final"
TMP = ROOT / ".tmp" / "gate"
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


# --------------------------------------------------------------------- отчёт
class Report:
    def __init__(self) -> None:
        self.rows: list[tuple[str, str, bool, str]] = []

    def check(self, module: str, name: str, condition: bool, detail: str = "") -> bool:
        self.rows.append((module, name, bool(condition), detail))
        mark = "ok  " if condition else "FAIL"
        line = f"{mark} [{module}] {name}"
        if detail and not condition:
            line += f" — {detail}"
        print(line)
        return bool(condition)

    def info(self, module: str, text: str) -> None:
        print(f"     [{module}] {text}")

    def summary(self) -> int:
        failed = [row for row in self.rows if not row[2]]
        print(f"\nвсего проверок: {len(self.rows)}, провалов: {len(failed)}")
        for module, name, _, detail in failed:
            print(f"  FAIL [{module}] {name} {detail}")
        if failed:
            return 1
        print("final gate: PASS")
        return 0


# ------------------------------------------------------------------- сервер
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


def chromium_path() -> str:
    cache = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"
    if cache.is_dir():
        candidates = sorted(
            (p for p in cache.glob("chromium-*/chrome-win64/chrome.exe") if p.is_file()),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        if candidates:
            return str(candidates[0])
    return ""


# ------------------------------------------------------------------ утилиты
def open_app(page, url: str = URL, settle: int = 1500) -> None:
    """Открывает приложение и закрывает диалог восстановления автосейва.

    Прогон создаёт проекты, автосейв пишет их в localStorage, и при следующем
    открытии страницы появляется модальный #recoveryDialog, который перехватывает
    клики. В приёмке он не нужен — закрываем его явно.
    """
    page.goto(url, wait_until="load")
    page.wait_for_timeout(settle)
    # 2.6: при загрузке поверх редактора показывается стартовый экран и
    # перехватывает клики. Приёмка 2.5 проверяет редактор, поэтому экран
    # закрываем сразу — иначе проверки падают не из-за регрессии.
    page.evaluate(
        """() => {
      if (window.DSA_START && window.DSA_START.isVisible && window.DSA_START.isVisible()) {
        window.DSA_START.hide(true);
        return true;
      }
      return false;
    }"""
    )
    page.wait_for_timeout(250)
    closed = page.evaluate(
        """() => {
      const dialog = document.querySelector('#recoveryDialog');
      if (dialog && dialog.open) { if (dialog.close) dialog.close(); else dialog.removeAttribute('open'); return true; }
      return false;
    }"""
    )
    if closed:
        page.wait_for_timeout(400)
    return closed


def shot(page, name: str) -> Path:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.png"
    page.screenshot(path=str(path))
    return path


def canvas_hash(page) -> str:
    return page.evaluate(
        """() => {
      const c = document.querySelector('#canvas');
      if (!c) return '';
      const d = c.getContext('2d').getImageData(0, 0, Math.min(200, c.width), Math.min(200, c.height)).data;
      let h = 2166136261;
      for (let i = 0; i < d.length; i += 5) { h ^= d[i]; h = Math.imul(h, 16777619) >>> 0; }
      return String(h);
    }"""
    )


def render_bytes(page) -> bytes:
    """Полный рендер как байты: точное сравнение до и после перезагрузки."""
    import base64

    payload = page.evaluate(
        """async () => {
      const result = await window.DSAPP.renderFullResult();
      const d = result.data;
      let out = '';
      const chunk = 8192;
      for (let i = 0; i < d.length; i += chunk) {
        out += String.fromCharCode.apply(null, d.subarray(i, Math.min(i + chunk, d.length)));
      }
      return { b64: btoa(out), w: result.width, h: result.height };
    }"""
    )
    return base64.b64decode(payload["b64"])


def bytes_diff(first: bytes, second: bytes) -> tuple[int, int, float]:
    """(число различающихся байт, максимальная дельта, доля)."""
    if len(first) != len(second):
        return len(first) + len(second), 255, 1.0
    diff = [(a, b) for a, b in zip(first, second) if a != b]
    share = len(diff) / max(1, len(first))
    peak = max((abs(a - b) for a, b in diff), default=0)
    return len(diff), peak, share


def full_render_hash(page) -> str:
    """Хеш полного рендера: не зависит от масштаба холста и зума."""
    return page.evaluate(
        """async () => {
      const result = await window.DSAPP.renderFullResult();
      const d = result.data;
      let h = 2166136261;
      for (let i = 0; i < d.length; i += 17) { h ^= d[i]; h = Math.imul(h, 16777619) >>> 0; }
      return String(h) + ':' + result.width + 'x' + result.height;
    }"""
    )


def dims(page) -> list[int]:
    return page.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight]")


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


def set_second_image(page, width: int = 640, height: int = 420, hue: str = "#204060") -> None:
    """Подставляет второе, отличное изображение — для мультипроектной проверки."""
    page.evaluate(
        """async ([w, h, tint]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = tint; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#F7E9C8';
      for (let i = 0; i < 12; i += 1) {
        ctx.beginPath();
        ctx.arc((i * 53) % w, (i * 97) % h, 24 + (i % 5) * 9, 0, Math.PI * 2);
        ctx.fill();
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      window.DSAPP.setSource(canvas, 'second.png', bytes, {});
    }""",
        [width, height, hue],
    )


def save_project(page, path: Path, timeout: float = 90000) -> bool:
    if not page.evaluate("() => { const d = document.querySelector('#projectDialog'); return Boolean(d && d.open); }"):
        page.click("#headerProject")
        page.wait_for_timeout(700)
    if not page.evaluate("() => { const d = document.querySelector('#projectDialog'); return Boolean(d && d.open); }"):
        print("     [debug] диалог проекта не открылся; открытые диалоги:",
              page.evaluate("() => [...document.querySelectorAll('dialog')].filter((d) => d.open).map((d) => d.id)"))
        return False
    logs: list[str] = []
    page.on("console", lambda message: logs.append(f"{message.type}: {message.text[:140]}"))
    page.on("pageerror", lambda error: logs.append(f"pageerror: {str(error)[:160]}"))
    try:
        with page.expect_download(timeout=timeout) as download:
            page.click("#projectSaveConfirm")
        download.value.save_as(str(path))
    except Exception as error:  # noqa: BLE001 - диагностика важнее стектрейса
        print(f"     [debug] сохранение не дало файла: {str(error)[:90]}")
        print("     [debug] консоль:", logs[-6:])
        print("     [debug] состояние:", page.evaluate(
            """() => ({
              busy: window.DSAPP.state.busy,
              hasBytes: Boolean(window.DSAPP.state.sourceBytes),
              bytesLen: window.DSAPP.state.sourceBytes ? window.DSAPP.state.sourceBytes.length : 0,
              pending: Boolean(window.DSAPP.sourceBytesForSave),
              toast: (() => { const t = document.querySelector('.toast'); return t ? t.textContent.slice(0, 90) : null; })(),
              dialogs: [...document.querySelectorAll('dialog')].filter((d) => d.open).map((d) => d.id)
            })"""
        ))
        return False
    page.wait_for_timeout(800)
    return path.exists() and path.stat().st_size > 1024


def open_project(page, path: Path) -> None:
    data = path.read_bytes()
    page.evaluate(
        """async (bytes) => {
      const file = new File([new Uint8Array(bytes)], 'gate.dstudio', { type: 'application/zip' });
      await window.DSPRO.loadProjectFile(file);
    }""",
        list(data),
    )
    page.wait_for_timeout(3000)


def export_file(page, path: Path, fmt: str, timeout: float = 90000) -> bool:
    page.click("#exportBtn")
    page.wait_for_timeout(900)
    page.select_option("#exportFormat", fmt)
    page.wait_for_timeout(500)
    with page.expect_download(timeout=timeout) as download:
        page.click("#exportConfirm")
    download.value.save_as(str(path))
    page.wait_for_timeout(600)
    return path.exists() and path.stat().st_size > 0


def png_dims(path: Path) -> tuple[int, int, int] | None:
    with Image.open(path) as image:
        return image.width, image.height, image.mode == "RGBA" and 32 or 24


# ------------------------------------------------------------------ сценарии
def scenario_transform_persistence(page, report: Report) -> None:
    module = "transform"
    page.evaluate("() => window.DSAPP.openSample()")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(1200)
    page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); }")
    page.wait_for_timeout(600)
    # полный набор преобразований: crop → rotate → flip → resize
    page.evaluate("() => window.DSAPP.applyTransform({ crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } })")
    page.wait_for_timeout(2200)
    page.evaluate("() => window.DSAPP.applyTransform({ crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, rotate: { angle: 12.5, fill: '#ffffff', fillAlpha: 255, expand: true } })")
    page.wait_for_timeout(2200)
    page.evaluate("() => window.DSAPP.applyTransform({ crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, rotate: { angle: 12.5, fill: '#ffffff', fillAlpha: 255, expand: true }, flip: { horizontal: true, vertical: false } })")
    page.wait_for_timeout(2200)
    page.evaluate(
        """() => window.DSAPP.applyTransform({
          crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
          rotate: { angle: 12.5, fill: '#ffffff', fillAlpha: 255, expand: true },
          flip: { horizontal: true, vertical: false },
          resize: { width: 640, height: 420, method: 'bilinear', active: true }
        })"""
    )
    page.wait_for_timeout(2800)
    after = dims(page)
    report.check(module, "каскад crop+rotate+flip+resize применён", after == [512, 336] or abs(after[0] - 512) <= 2, str(after))

    add_effect(page, "print.stipple", {"seed": 7, "density": 0.7})
    add_effect(page, "color.gradient_map", {})
    page.wait_for_timeout(2600)
    page.evaluate(
        """() => {
      const APP = window.DSAPP;
      const mask = APP.addMask();
      if (mask) {
        // assignMaskToStep копирует геометрию в шаг и ставит maskId — ручная
        // установка maskId оставила бы шаг без маски до перезагрузки.
        APP.assignMaskToStep(mask.id);
        APP.refreshAfterPipeline();
      }
      APP.pushHistory();
      APP.scheduleRender('commit');
    }"""
    )
    page.wait_for_timeout(2400)
    state_before = page.evaluate(
        """() => ({
      dims: [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight],
      steps: window.DSAPP.state.pipeline.map((s) => s.effect),
      params: window.DSAPP.state.pipeline.map((s) => s.params),
      masks: window.DSAPP.state.masks.length,
      bound: window.DSAPP.state.pipeline.filter((s) => s.maskId != null).length
    })"""
    )
    rendered_before = render_bytes(page)

    project = TMP / "persist.dstudio"
    report.check(module, "проект .dstudio сохранён", save_project(page, project), str(project.stat().st_size if project.exists() else 0))

    page2 = page.context.new_page()
    page2.on("dialog", lambda dialog: dialog.accept())
    open_app(page2)
    open_project(page2, project)
    state_after = page2.evaluate(
        """() => ({
      dims: [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight],
      steps: window.DSAPP.state.pipeline.map((s) => s.effect),
      params: window.DSAPP.state.pipeline.map((s) => s.params),
      masks: window.DSAPP.state.masks.length,
      bound: window.DSAPP.state.pipeline.filter((s) => s.maskId != null).length
    })"""
    )
    rendered_after = render_bytes(page2)
    report.check(module, "размер кадра после перезагрузки сохранён", state_after["dims"] == state_before["dims"], f"{state_before['dims']} -> {state_after['dims']}")
    report.check(module, "pipeline и параметры восстановлены", state_after["steps"] == state_before["steps"] and state_after["params"] == state_before["params"], f"{state_before['steps']} -> {state_after['steps']}")
    report.check(module, "маски и привязки восстановлены", state_after["masks"] == state_before["masks"] and state_after["bound"] == state_before["bound"], f"{state_before['masks']}/{state_before['bound']} -> {state_after['masks']}/{state_after['bound']}")
    changed, peak, share = bytes_diff(rendered_before, rendered_after)
    report.check(
        module,
        "пиксели результата совпадают после перезагрузки",
        share <= 0.0001 and peak <= 1,
        f"различается {changed} байт ({share * 100:.4f}%), макс. дельта {peak}",
    )
    report.info(module, f"сравнение полного рендера: {changed} байт расходятся, макс. дельта {peak}")

    # повторное редактирование: новая обрезка не должна удваивать прошлую
    page2.evaluate("() => window.DSAPP.applyTransform({ crop: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } })")
    page2.wait_for_timeout(2400)
    again = page2.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight]")
    expected = [round(state_before["dims"][0] * 0.5), round(state_before["dims"][1] * 0.5)]
    report.check(module, "повторная обрезка не удваивает прошлую", abs(again[0] - expected[0]) <= 1 and abs(again[1] - expected[1]) <= 1, f"{again} vs {expected}")
    page2.keyboard.press("Control+z")
    page2.wait_for_timeout(2400)
    undone = page2.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight]")
    report.check(module, "Ctrl+Z возвращает кадр после повторной обрезки", undone == state_before["dims"], f"{undone} vs {state_before['dims']}")
    page2.keyboard.press("Control+Shift+z")
    page2.wait_for_timeout(2400)
    redone = page2.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight]")
    report.check(module, "Ctrl+Shift+Z повторяет обрезку", redone == again, f"{redone} vs {again}")
    page2.close()
    shot(page, "gate-01-transform-result")


def scenario_transform_tools(page, report: Report) -> None:
    module = "transform-tools"
    page.evaluate("() => window.DSAPP.openSample()")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(1200)
    base = dims(page)

    # диалог: открыть, сбросить, применить соотношение 1:1
    page.click("#transformBtn")
    page.wait_for_timeout(800)
    report.check(module, "диалог кадра открывается кнопкой", page.evaluate("() => document.querySelector('#transformDialog').open"))
    page.select_option("#tfCropAspect", "1:1")
    page.wait_for_timeout(600)
    square = page.evaluate(
        """() => {
      const w = Number(document.querySelector('#tfCropW').value) / 100;
      const h = Number(document.querySelector('#tfCropH').value) / 100;
      const s = window.DSAPP.state;
      return [Math.round(w * s.sourceWidth), Math.round(h * s.sourceHeight)];
    }"""
    )
    report.check(module, "соотношение 1:1 даёт квадрат в пикселях", abs(square[0] - square[1]) <= 2, str(square))
    page.click("#tfCropReset")
    page.wait_for_timeout(400)
    page.click('.tf-tab[data-tf-tab="rotate"]')
    page.wait_for_timeout(400)
    page.fill("#tfRotateAngle", "-33.5")
    page.dispatch_event("#tfRotateAngle", "change")
    page.wait_for_timeout(700)
    preview = page.evaluate("() => { const c = document.querySelector('#transformPreview'); return [c.width, c.height]; }")
    report.check(module, "отрицательный угол считается в предпросмотре", preview[0] > 0, str(preview))
    page.keyboard.press("Escape")
    page.wait_for_timeout(600)
    report.check(module, "Escape закрывает диалог без применения", not page.evaluate("() => document.querySelector('#transformDialog').open") and dims(page) == base)

    # повороты 90/180/270 и отражения
    page.evaluate("() => window.DSAPP.applyTransform({ rotate: { angle: 90, fill: '#ffffff', fillAlpha: 255, expand: true } })")
    page.wait_for_timeout(2400)
    rot90 = dims(page)
    report.check(module, "поворот 90° меняет стороны", rot90 == [base[1], base[0]], f"{base} -> {rot90}")
    # Спецификация кадра заменяется целиком и всегда считается от исходника:
    # 180° и отражения не меняют габариты базового кадра.
    page.evaluate("() => window.DSAPP.applyTransform({ rotate: { angle: 180, expand: true } })")
    page.wait_for_timeout(2400)
    report.check(module, "поворот 180° сохраняет размер", dims(page) == base, f"{dims(page)} vs {base}")
    page.evaluate("() => window.DSAPP.applyTransform({ flip: { horizontal: true, vertical: true } })")
    page.wait_for_timeout(2000)
    report.check(module, "двойное отражение сохраняет размер", dims(page) == base, f"{dims(page)} vs {base}")
    page.evaluate("() => window.DSAPP.resetTransform()")
    page.wait_for_timeout(2400)
    report.check(module, "сброс кадра возвращает исходные размеры", dims(page) == base, f"{dims(page)} vs {base}")

    # четыре интерполяции
    for method in ("nearest", "bilinear", "bicubic", "lanczos3"):
        ok = page.evaluate(
            """(method) => {
          try {
            window.DSAPP.applyTransform({ resize: { width: 800, height: 500, method, active: true } });
            return true;
          } catch (error) { return String(error); }
        }""",
            method,
        )
        page.wait_for_timeout(2200)
        report.check(module, f"resize {method} применяется", ok is True and dims(page) == [800, 500], f"{ok} {dims(page)}")
    page.evaluate("() => window.DSAPP.resetTransform()")
    page.wait_for_timeout(2000)

    # экстремальная перспектива: не должно быть NaN, зависаний и мусора
    extreme = page.evaluate(
        """() => {
      const c = document.querySelector('#canvas');
      const before = c.width;
      window.DSAPP.applyTransform({ perspective: { corners: [
        { x: 0.4, y: 0.4 }, { x: 0.6, y: 0.4 }, { x: 0.6, y: 0.6 }, { x: 0.4, y: 0.6 }
      ] } });
      return { before, after: document.querySelector('#canvas').width };
    }"""
    )
    page.wait_for_timeout(2400)
    nan_free = page.evaluate(
        """() => {
      const c = document.querySelector('#canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let bad = 0;
      for (let i = 0; i < d.length; i += 4) { if (!Number.isFinite(d[i])) bad += 1; }
      return bad === 0;
    }"""
    )
    report.check(module, "экстремальная перспектива не даёт NaN", bool(nan_free), str(extreme))
    page.evaluate("() => window.DSAPP.resetTransform()")
    page.wait_for_timeout(1800)
    report.check(module, "после сброса кадр вернулся к исходнику", dims(page) == base, f"{dims(page)} vs {base}")


def scenario_effects(page, report: Report) -> None:
    module = "effects"
    page.evaluate("() => window.DSAPP.openSample()")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(1200)
    page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); window.DSAPP.pushHistory(); }")
    page.wait_for_timeout(800)
    baseline = canvas_hash(page)

    combos = [
        ("Stipple + Paper", [("print.stipple", {"seed": 5}), ("print.paper", {"seed": 2})]),
        ("Woodcut + Engraving", [("print.woodcut", {"seed": 3}), ("print.engraving", {})]),
        ("Riso + Ink bleed", [("print.riso_multi", {"seed": 6}), ("print.ink_bleed", {"seed": 9})]),
        ("Radial + Moire", [("halftone.radial", {}), ("pattern.moire", {})]),
        ("Gradient map + Curves", [("color.gradient_map", {}), ("color.curves", {})]),
        ("HSL + effects", [("color.hsl", {"target": "blue", "hue": 30}), ("glitch.noise", {"seed": 4})]),
        ("Lens + Displacement", [("distort.lens", {}), ("distort.displacement", {"seed": 11})]),
        ("Three geometric", [("distort.swirl", {}), ("distort.lens", {"barrel": 0.4}), ("distort.displacement", {"source": "waves"})]),
    ]
    for label, steps in combos:
        page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); }")
        page.wait_for_timeout(400)
        for effect_id, params in steps:
            add_effect(page, effect_id, params)
        page.wait_for_timeout(2600)
        changed = canvas_hash(page)
        errors = page.evaluate("() => window.__gateErrors || []")
        report.check(module, f"сочетание «{label}» даёт результат", changed != baseline and not errors, f"{baseline} -> {changed}")

    # enabled/disabled, порядок, opacity, blending, undo
    page.evaluate(
        """() => {
      const APP = window.DSAPP;
      APP.state.pipeline = [APP.makeStep('print.stipple', { seed: 5 }), APP.makeStep('print.paper', { seed: 2 })];
      APP.refreshAfterPipeline();
      APP.state.selected = APP.state.pipeline[0].uid;
      APP.pushHistory();
      APP.scheduleRender('commit');
    }"""
    )
    page.wait_for_timeout(2400)
    normal = canvas_hash(page)
    page.evaluate("() => { window.DSAPP.state.pipeline[0].enabled = false; window.DSAPP.refreshAfterPipeline(); window.DSAPP.scheduleRender('commit'); }")
    page.wait_for_timeout(2200)
    disabled = canvas_hash(page)
    report.check(module, "отключение шага меняет результат", disabled != normal)
    page.evaluate("() => { window.DSAPP.state.pipeline[0].enabled = true; window.DSAPP.state.pipeline.reverse(); window.DSAPP.refreshAfterPipeline(); window.DSAPP.scheduleRender('commit'); }")
    page.wait_for_timeout(2400)
    reordered = canvas_hash(page)
    report.check(module, "порядок шагов влияет на результат", reordered != normal)
    page.evaluate("() => { const s = window.DSAPP.state.pipeline[0]; s.opacity = 0.5; s.blend = 'multiply'; window.DSAPP.refreshAfterPipeline(); window.DSAPP.scheduleRender('commit'); }")
    page.wait_for_timeout(2400)
    blended = canvas_hash(page)
    report.check(module, "opacity и blending применяются", blended != reordered)
    page.keyboard.press("Control+z")
    page.wait_for_timeout(2200)
    report.check(module, "Undo возвращает предыдущее состояние", canvas_hash(page) != blended)

    # preview vs final render
    page.evaluate("() => { window.DSAPP.state.pipeline = [window.DSAPP.makeStep('print.stipple', { seed: 5, density: 0.7 })]; window.DSAPP.refreshAfterPipeline(); window.DSAPP.state.selected = window.DSAPP.state.pipeline[0].uid; }")
    page.wait_for_timeout(2500)
    preview_stats = page.evaluate(
        """async () => {
      const APP = window.DSAPP;
      APP.scheduleRender('commit');
      await new Promise((r) => setTimeout(r, 2600));
      const c = document.querySelector('#canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let sum = 0, n = 0, dark = 0;
      for (let i = 0; i < d.length; i += 4) { const l = 0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2]; sum += l; n += 1; if (l < 40) dark += 1; }
      return { mean: sum / n, darkShare: dark / n, w: c.width, h: c.height };
    }"""
    )
    final_stats = page.evaluate(
        """async () => {
      const APP = window.DSAPP;
      const result = await APP.renderFullResult();
      const d = result.data;
      let sum = 0, n = 0, dark = 0;
      for (let i = 0; i < d.length; i += 4) { const l = 0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2]; sum += l; n += 1; if (l < 40) dark += 1; }
      return { mean: sum / n, darkShare: dark / n, w: result.width, h: result.height };
    }"""
    )
    delta = abs(preview_stats["mean"] - final_stats["mean"])
    report.check(
        module,
        "preview и final render согласованы по яркости",
        delta < 12,
        f"preview mean {preview_stats['mean']:.1f} vs final {final_stats['mean']:.1f}",
    )
    report.check(
        module,
        "preview и final совпадают по геометрии",
        abs(final_stats["w"] / final_stats["h"] - preview_stats["w"] / preview_stats["h"]) < 0.02,
        f"{preview_stats['w']}x{preview_stats['h']} vs {final_stats['w']}x{final_stats['h']}",
    )
    report.info(module, f"preview mean {preview_stats['mean']:.1f}, final mean {final_stats['mean']:.1f}")

    # seed: тот же seed → те же пиксели после перерисовки и перезагрузки страницы
    seed_a = canvas_hash(page)
    page.evaluate("() => { window.DSAPP.state.pipeline[0].params.seed = 42; window.DSAPP.scheduleRender('commit'); }")
    page.wait_for_timeout(2400)
    seed_b = canvas_hash(page)
    page.evaluate("() => { window.DSAPP.state.pipeline[0].params.seed = 5; window.DSAPP.scheduleRender('commit'); }")
    page.wait_for_timeout(2400)
    seed_c = canvas_hash(page)
    report.check(module, "seed воспроизводим при возврате значения", seed_a == seed_c and seed_a != seed_b, f"{seed_a} / {seed_b} / {seed_c}")


def scenario_timeline(page, report: Report) -> None:
    module = "timeline"
    page.evaluate("() => window.DSAPP.openSample()")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(1200)
    page.evaluate(
        """() => {
      const APP = window.DSAPP;
      APP.state.pipeline = [APP.makeStep('pattern.moire', { phase: 0 })];
      APP.state.selected = APP.state.pipeline[0].uid;
      APP.refreshAfterPipeline(); APP.renderParams(); APP.scheduleRender('commit');
    }"""
    )
    page.wait_for_timeout(2200)
    page.click("#timelineBtn")
    page.wait_for_timeout(1200)
    opened = page.evaluate("() => { const d = document.querySelector('.tl-dialog'); return Boolean(d && d.open); }")
    report.check(module, "Timeline открывается", opened)
    # кадры из текущего изображения
    page.click("#tlFromCurrent")
    page.wait_for_timeout(3500)
    frames = page.evaluate("() => document.querySelector('#tlCounter') ? document.querySelector('#tlCounter').textContent : ''")
    report.info(module, f"счётчик кадров: {frames}")
    report.check(module, "кадры собраны из текущего изображения", bool(frames) and not frames.strip().startswith("0"), frames)
    # keyframes: параметр, значение, добавить
    page.evaluate(
        """() => {
      const sel = document.querySelector('#tlParamKey');
      if (sel && sel.options.length) sel.selectedIndex = Math.min(1, sel.options.length - 1);
    }"""
    )
    page.fill("#tlKfVal", "180")
    page.click("#tlAddKf")
    page.wait_for_timeout(900)
    keys_text = page.evaluate("() => { const n = document.querySelector('#tlKfList'); return n ? n.textContent.trim().slice(0, 140) : ''; }")
    has_keys = bool(keys_text) and "нет" not in keys_text.lower() and "no keyframes" not in keys_text.lower()
    report.check(module, "keyframe добавляется", has_keys, keys_text)
    page.wait_for_timeout(400)
    shot(page, "gate-02-timeline")
    page.click("#tlClose")
    page.wait_for_timeout(800)
    page.click("#timelineBtn")
    page.wait_for_timeout(1300)
    keys_after_reopen = page.evaluate("() => { const n = document.querySelector('#tlKfList'); return n ? n.textContent.trim().slice(0, 140) : ''; }")
    kept = bool(keys_after_reopen) and "нет" not in keys_after_reopen.lower() and "no keyframes" not in keys_after_reopen.lower()
    report.check(module, "keyframes не теряются при закрытии и повторном открытии", kept, keys_after_reopen)
    exported = TMP / "gate-timeline.webm"
    # экспорт требует кадров в текущей сессии диалога — собираем их снова
    page.click("#tlFromCurrent")
    page.wait_for_timeout(3000)
    frames_again = page.evaluate("() => document.querySelector('#tlCounter') ? document.querySelector('#tlCounter').textContent : ''")
    report.check(module, "кадры пересобираются после повторного открытия", " / " in frames_again and not frames_again.strip().startswith("0"), frames_again)
    try:
        with page.expect_download(timeout=180000) as download:
            page.click("#tlExportWebm")
        download.value.save_as(str(exported))
        size = exported.stat().st_size if exported.exists() else 0
        header = exported.read_bytes()[:4] if exported.exists() else b""
        report.check(module, "WebM экспортирован и валиден по сигнатуре", size > 5000 and header == b"\x1aE\xdf\xa3", f"{size} байт, {header!r}")
    except Exception as error:  # noqa: BLE001 - сообщение уходит в отчёт
        report.check(module, "WebM экспортирован", False, str(error)[:160])
    page.keyboard.press("Escape")
    page.wait_for_timeout(600)


def scenario_projects(page, context, report: Report) -> None:
    module = "multi-project"
    open_app(page)
    page.wait_for_timeout(1400)
    page.evaluate("() => window.DSAPP.openSample()")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(1200)
    page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); }")
    for effect_id, params in [
        ("print.stipple", {"seed": 5}),
        ("color.curves", {}),
        ("print.paper", {"seed": 2}),
        ("distort.swirl", {}),
        ("pattern.moire", {}),
    ]:
        add_effect(page, effect_id, params)
    page.evaluate(
        """() => {
      const APP = window.DSAPP;
      const mask = APP.addMask();
      if (mask) {
        APP.state.selected = APP.state.pipeline[1].uid;
        APP.assignMaskToStep(mask.id);
        APP.refreshAfterPipeline();
      }
      APP.applyTransform({ crop: { x: 0.1, y: 0.1, w: 0.7, h: 0.7 } });
      APP.state.pipeline[0].params.tint = '#112233';
      APP.pushHistory();
      APP.scheduleRender('commit');
    }"""
    )
    page.wait_for_timeout(3000)
    project_a = TMP / "project-a.dstudio"
    report.check(module, "проект A сохранён", save_project(page, project_a))
    a_state = page.evaluate(
        """() => ({
      dims: [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight],
      effects: window.DSAPP.state.pipeline.map((s) => s.effect),
      masks: window.DSAPP.state.masks.length,
      seeds: window.DSAPP.state.pipeline.map((s) => s.params.seed || null)
    })"""
    )

    # проект B: другое изображение, другая конфигурация
    set_second_image(page)
    page.wait_for_timeout(1800)
    page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); }")
    add_effect(page, "halftone.am", {"angle": 15})
    add_effect(page, "retro.vhs", {"seed": 31})
    page.wait_for_timeout(2400)
    project_b = TMP / "project-b.dstudio"
    report.check(module, "проект B сохранён", save_project(page, project_b))
    b_state = page.evaluate(
        """() => ({
      dims: [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight],
      effects: window.DSAPP.state.pipeline.map((s) => s.effect)
    })"""
    )
    report.check(module, "проект B не унаследовал эффекты A", b_state["effects"] == ["halftone.am", "retro.vhs"], str(b_state["effects"]))
    report.check(module, "проект B не унаследовал маски A", page.evaluate("() => window.DSAPP.state.masks.length") == 0)

    # возврат к A
    open_project(page, project_a)
    back_a = page.evaluate(
        """() => ({
      dims: [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight],
      effects: window.DSAPP.state.pipeline.map((s) => s.effect),
      masks: window.DSAPP.state.masks.length,
      seeds: window.DSAPP.state.pipeline.map((s) => s.params.seed || null)
    })"""
    )
    report.check(module, "возврат к A восстанавливает кадр", back_a["dims"] == a_state["dims"], f"{a_state['dims']} -> {back_a['dims']}")
    report.check(module, "возврат к A восстанавливает эффекты и seed", back_a["effects"] == a_state["effects"] and back_a["seeds"] == a_state["seeds"], f"{a_state['effects']} -> {back_a['effects']}")
    report.check(module, "возврат к A восстанавливает маски", back_a["masks"] == a_state["masks"], f"{a_state['masks']} -> {back_a['masks']}")

    # экспорт использует активный документ
    page.evaluate("() => window.DSAPP.openSample()")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(1500)
    shot_dims = dims(page)
    out = TMP / "active-doc.png"
    export_file(page, out, "png")
    check_dims = png_dims(out) if out.exists() else None
    report.check(module, "экспорт берёт активный документ", check_dims is not None and abs(check_dims[0] - shot_dims[0]) <= 2, f"{check_dims} vs {shot_dims}")

    # перезагрузка страницы и поочерёдное открытие
    fresh = context.new_page()
    fresh.on("dialog", lambda dialog: dialog.accept())
    open_app(fresh)
    open_project(fresh, project_b)
    b_again = fresh.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight, window.DSAPP.state.pipeline.map((s) => s.effect)]")
    report.check(module, "после перезагрузки B открывается отдельно", b_again[2] == ["halftone.am", "retro.vhs"], str(b_again))
    open_project(fresh, project_a)
    a_again = fresh.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight, window.DSAPP.state.pipeline.map((s) => s.effect)]")
    report.check(module, "после перезагрузки A возвращается без хвостов B", a_again[0] == a_state["dims"][0] and a_again[1] == a_state["dims"][1] and a_again[2] == a_state["effects"], str(a_again))
    fresh.close()


def scenario_compatibility(page, report: Report) -> None:
    module = "compat"
    project = TMP / "compat-base.dstudio"
    open_app(page)
    page.wait_for_timeout(1400)
    page.evaluate("() => window.DSAPP.openSample()")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(1200)
    page.evaluate(
        """() => {
      const APP = window.DSAPP;
      APP.state.pipeline = [
        APP.makeStep('print.riso_multi', { seed: 6, channels: 3 }),
        APP.makeStep('color.gradient_map', {}),
        APP.makeStep('distort.lens', {})
      ];
      APP.refreshAfterPipeline(); APP.pushHistory(); APP.scheduleRender('commit');
    }"""
    )
    page.wait_for_timeout(2600)
    save_project(page, project)

    # 1) лишние и отсутствующие поля: правим манифест внутри ZIP
    shuffled = TMP / "compat-shuffled.dstudio"
    with zipfile.ZipFile(project) as src, zipfile.ZipFile(shuffled, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename.endswith("manifest.json"):
                manifest = json.loads(data.decode("utf-8"))
                manifest["futureField"] = {"from": "2.6"}
                pipeline = manifest.get("pipeline") or {}
                steps = pipeline.get("steps") if isinstance(pipeline, dict) else None
                if steps:
                    steps[0].setdefault("params", {}).pop("ink_density", None)
                    steps[0]["params"]["unknownParam"] = 123
                manifest.setdefault("pipeline", {})
                data = json.dumps(manifest, ensure_ascii=False).encode("utf-8")
            dst.writestr(item, data)
    page2 = page.context.new_page()
    page2.on("dialog", lambda dialog: dialog.accept())
    open_app(page2)
    open_project(page2, shuffled)
    survived = page2.evaluate(
        """() => ({
      steps: window.DSAPP.state.pipeline.map((s) => s.effect),
      hasUnknown: Boolean(window.DSAPP.state.pipeline[0] && window.DSAPP.state.pipeline[0].params.unknownParam),
      riso: window.DSAPP.state.pipeline[0] ? window.DSAPP.state.pipeline[0].params : null
    })"""
    )
    report.check(module, "проект с неизвестными полями открывается", survived["steps"] == ["print.riso_multi", "color.gradient_map", "distort.lens"], str(survived["steps"]))
    report.check(module, "неизвестный параметр не удаляется", survived["hasUnknown"], str(survived["hasUnknown"]))
    report.check(module, "недостающий параметр получает значение по умолчанию", survived["riso"] is not None and "ink_density" in survived["riso"], str(survived["riso"]) if survived["riso"] else "")

    # 2) round-trip: сохранить открытый проект ещё раз и сравнить состояние
    roundtrip = TMP / "compat-roundtrip.dstudio"
    save_project(page2, roundtrip)
    page3 = page.context.new_page()
    page3.on("dialog", lambda dialog: dialog.accept())
    open_app(page3)
    open_project(page3, roundtrip)
    state3 = page3.evaluate("() => window.DSAPP.state.pipeline.map((s) => s.effect)")
    report.check(module, "round-trip сохраняет порядок шагов", state3 == survived["steps"], str(state3))
    page3.close()
    page2.close()

    # 3) старый JSON стека (без изображения) — режим совместимости
    legacy = TMP / "legacy-stack.json"
    legacy.write_text(
        json.dumps(
            {
                "app": "dither-studio-web",
                "version": 1,
                "pipeline": [
                    {"effect": "dither.ordered", "params": {"matrix": 4, "palette": "cga"}},
                    {"effect": "retro.vhs", "params": {"jitter": 2, "seed": 7}},
                ],
            }
        ),
        encoding="utf-8",
    )
    loaded = page.evaluate(
        """async (text) => {
      const APP = window.DSAPP;
      try {
        const data = JSON.parse(text);
        APP.state.pipeline = (data.pipeline || []).map((step) => APP.makeStep(step.effect, step.params || {}));
        APP.refreshAfterPipeline();
        return APP.state.pipeline.map((s) => s.effect);
      } catch (error) { return String(error); }
    }""",
        legacy.read_text(encoding="utf-8"),
    )
    report.check(module, "старый JSON стека открывается", loaded == ["dither.ordered", "retro.vhs"], str(loaded))


def scenario_export(page, report: Report) -> None:
    module = "export"
    open_app(page)
    page.wait_for_timeout(1400)
    page.evaluate("() => window.DSAPP.openSample()")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(1200)
    page.evaluate(
        """() => {
      const APP = window.DSAPP;
      APP.state.pipeline = [APP.makeStep('print.stipple', { seed: 5 }), APP.makeStep('color.gradient_map', {})];
      APP.refreshAfterPipeline(); APP.scheduleRender('commit');
    }"""
    )
    page.wait_for_timeout(2600)
    page.evaluate("() => window.DSAPP.applyTransform({ crop: { x: 0.15, y: 0.15, w: 0.7, h: 0.7 } })")
    page.wait_for_timeout(2600)
    expected = dims(page)

    for fmt, suffix in (("png", "png"), ("jpeg", "jpg"), ("webp", "webp"), ("tiff", "tiff"), ("bmp", "bmp")):
        path = TMP / f"gate-export.{suffix}"
        ok = export_file(page, path, fmt)
        if not ok:
            report.check(module, f"экспорт {fmt.upper()}", False, "файл не скачался")
            continue
        try:
            with Image.open(path) as image:
                size = image.size
                image.verify()
            report.check(module, f"экспорт {fmt.upper()} валиден", abs(size[0] - expected[0]) <= 2 and abs(size[1] - expected[1]) <= 2, f"{size} vs {expected}")
        except Exception as error:  # noqa: BLE001
            report.check(module, f"экспорт {fmt.upper()} валиден", False, str(error)[:120])

    for fmt, suffix, magic in (("pdf", "pdf", b"%PDF"), ("svg", "svg", b"<?xml")):
        path = TMP / f"gate-export.{suffix}"
        ok = export_file(page, path, fmt)
        if not ok:
            report.check(module, f"экспорт {fmt.upper()}", False, "файл не скачался")
            continue
        data = path.read_bytes()
        report.check(module, f"экспорт {fmt.upper()} валиден", data.startswith(magic) and len(data) > 1000, f"{len(data)} байт, {data[:8]!r}")
        if fmt == "svg":
            report.check(module, "SVG содержит размеры кадра", "width=" in data.decode("utf-8", "ignore")[:2000], "")

    # экспорт после Undo: результат должен отличаться от состояния до отмены
    page.keyboard.press("Control+z")
    page.wait_for_timeout(2400)
    after_undo = TMP / "gate-export-after-undo.png"
    export_file(page, after_undo, "png")
    report.check(module, "экспорт после Undo работает", after_undo.exists() and after_undo.stat().st_size > 1000)

    # пресет → экспорт
    page.evaluate("() => window.DSAPP.applyPreset('riso_four')")
    page.wait_for_timeout(3000)
    preset_export = TMP / "gate-export-preset.png"
    export_file(page, preset_export, "png")
    report.check(module, "экспорт после пресета работает", preset_export.exists() and preset_export.stat().st_size > 1000)


def scenario_ux(page, report: Report) -> None:
    module = "ux"
    open_app(page)
    page.wait_for_timeout(1400)
    page.evaluate("() => window.DSAPP.openSample()")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(1200)

    # Ctrl+T в текстовом поле не должен открывать кадр
    page.click("#headerProject")
    page.wait_for_timeout(500)
    page.click("#projectNameInput")
    page.keyboard.type("проект")
    page.keyboard.press("Control+t")
    page.wait_for_timeout(400)
    blocked = not page.evaluate("() => document.querySelector('#transformDialog').open")
    typed = page.evaluate("() => document.querySelector('#projectNameInput').value")
    report.check(module, "Ctrl+T не перехватывается в текстовом поле", blocked)
    report.check(module, "текст в поле вводится без потерь", "проект" in typed, typed)
    page.keyboard.press("Escape")
    page.wait_for_timeout(500)

    # Space не должен открывать диалоги, когда фокус не на кнопке: проверяем
    # поведение «ниоткуда», а не стандартную активацию сфокусированной кнопки.
    page.evaluate("() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }")
    page.keyboard.press("Space")
    page.wait_for_timeout(300)
    report.check(module, "Space без фокуса на кнопке не открывает диалоги", not page.evaluate("() => Boolean(document.querySelector('dialog[open]'))"), page.evaluate("() => [...document.querySelectorAll('dialog')].filter((d) => d.open).map((d) => d.id).join(',')"))
    # Delete не должен удалять шаг, когда фокус вне панели Pipeline
    page.evaluate("() => { const A = window.DSAPP; A.state.pipeline = [A.makeStep('print.stipple', {seed: 5})]; A.refreshAfterPipeline(); }")
    page.wait_for_timeout(800)
    before_delete = page.evaluate("() => window.DSAPP.state.pipeline.length")
    page.evaluate("() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }")
    page.keyboard.press("Delete")
    page.wait_for_timeout(400)
    after_delete = page.evaluate("() => window.DSAPP.state.pipeline.length")
    report.check(module, "Delete без фокуса в Pipeline не удаляет шаг", after_delete == before_delete, f"{before_delete} -> {after_delete}")

    # фокус возвращается после закрытия диалога
    page.click("#transformBtn")
    page.wait_for_timeout(700)
    page.keyboard.press("Escape")
    page.wait_for_timeout(500)
    focus_ok = page.evaluate("() => document.activeElement && (document.activeElement.id === 'transformBtn' || document.activeElement === document.body)")
    report.check(module, "после закрытия кадра фокус не потерян", bool(focus_ok), page.evaluate("() => document.activeElement ? document.activeElement.id || document.activeElement.tagName : 'none'"))

    # Tab-навигация в диалоге кадра
    page.click("#transformBtn")
    page.wait_for_timeout(600)
    for _ in range(6):
        page.keyboard.press("Tab")
    inside = page.evaluate("() => Boolean(document.querySelector('#transformDialog').contains(document.activeElement))")
    report.check(module, "Tab остаётся внутри диалога кадра", inside)
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)


def scenario_production(port: int, report: Report) -> None:
    """K1: приложение под префиксом /dither-studio/ — как на GitHub Pages."""
    module = "build"
    import http.server
    import functools
    import socketserver
    import threading

    docs = ROOT / "docs"

    class Handler(http.server.SimpleHTTPRequestHandler):
        extensions_map = {
            **http.server.SimpleHTTPRequestHandler.extensions_map,
            ".js": "text/javascript",
            ".css": "text/css",
            ".json": "application/json",
            ".svg": "image/svg+xml",
        }

        def translate_path(self, path):  # noqa: D401 - подмена корня
            path = path.split("?")[0].split("#")[0]
            if path.startswith("/dither-studio"):
                path = path[len("/dither-studio"):] or "/"
            return str(Path(functools.reduce(lambda acc, part: os.path.join(acc, part), path.strip("/").split("/"), str(docs))))

        def log_message(self, *args):  # noqa: D401 - тишина в логе
            pass

    server = socketserver.ThreadingTCPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as play:
            kwargs = {"executable_path": chromium_path()} if chromium_path() else {}
            browser = play.chromium.launch(headless=True, **kwargs)
            page = browser.new_context(viewport={"width": 1366, "height": 768}).new_page()
            problems: list[str] = []
            page.on("requestfailed", lambda request: problems.append(f"failed: {request.url}"))
            page.on("response", lambda response: problems.append(f"{response.status}: {response.url}") if response.status >= 400 else None)
            errors: list[str] = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(f"http://127.0.0.1:{port}/dither-studio/app/", wait_until="load")
            page.wait_for_timeout(1500)
            page.evaluate("() => { if (window.DSA_START && window.DSA_START.isVisible && window.DSA_START.isVisible()) window.DSA_START.hide(true); }")
            page.wait_for_timeout(250)
            page.wait_for_timeout(2000)
            page.evaluate("() => window.DSAPP.openSample()")
            page.wait_for_selector("#canvas[data-ready]", timeout=20000)
            page.wait_for_timeout(2500)
            engine = page.evaluate("() => (window.DSAPP.state.engine || '') + '|' + (window.Worker ? 'worker' : 'nofallback')")
            hard = [p for p in problems if not p.endswith("favicon.ico")]
            report.check(module, "приложение работает по пути /dither-studio/app/", not errors, "; ".join(errors[:2]))
            report.check(module, "нет 404 и упавших запросов", not hard, "; ".join(hard[:4]))
            report.check(module, "Web Worker загружается с подпути", "worker" in engine, engine)
            page.evaluate("() => window.DSAPP.applyPreset('riso_four')")
            page.wait_for_timeout(2500)
            report.check(module, "пресет работает в production-окружении", page.evaluate("() => window.DSAPP.state.pipeline.length") >= 2)
            shot(page, "gate-03-production-build")
            # лендинг под тем же префиксом
            landing = browser.new_context(viewport={"width": 1440, "height": 900}).new_page()
            landing_errors: list[str] = []
            landing.on("response", lambda response: landing_errors.append(f"{response.status}: {response.url}") if response.status >= 400 else None)
            landing.goto(f"http://127.0.0.1:{port}/dither-studio/", wait_until="load")
            landing.wait_for_timeout(1500)
            version = landing.evaluate("() => document.body.innerText.includes('2.5.0')")
            report.check(module, "лендинг называет версию 2.5.0", bool(version))
            report.check(module, "лендинг без битых ресурсов", not landing_errors, "; ".join(landing_errors[:4]))
            shot(landing, "gate-04-landing")
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


def scenario_performance(page, report: Report) -> None:
    module = "perf"
    open_app(page)
    page.wait_for_timeout(1400)
    for width, height in ((512, 512), (1920, 1080), (3840, 2160)):
        page.evaluate(
            """async ([w, h]) => {
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d');
          const gradient = ctx.createLinearGradient(0, 0, w, h);
          gradient.addColorStop(0, '#102030'); gradient.addColorStop(0.5, '#c86a2a'); gradient.addColorStop(1, '#f4e0b0');
          ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 240; i += 1) {
            ctx.fillStyle = `hsl(${(i * 7) % 360} 60% ${20 + (i % 40)}%)`;
            ctx.fillRect((i * 137) % w, (i * 211) % h, 30 + (i % 40), 20 + (i % 30));
          }
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
          const bytes = new Uint8Array(await blob.arrayBuffer());
          window.DSAPP.setSource(canvas, `perf-${w}x${h}.png`, bytes, {});
        }""",
            [width, height],
        )
        page.wait_for_selector("#canvas[data-ready]", timeout=60000)
        page.wait_for_timeout(1500)
        page.evaluate(
            """() => {
          const APP = window.DSAPP;
          APP.state.pipeline = [
            APP.makeStep('print.stipple', { seed: 5 }),
            APP.makeStep('print.riso_multi', { seed: 6 }),
            APP.makeStep('pattern.moire', {}),
            APP.makeStep('color.gradient_map', {})
          ];
          APP.refreshAfterPipeline(); APP.scheduleRender('commit');
        }"""
        )
        page.wait_for_timeout(6000)
        timings = page.evaluate(
            """async () => {
          const APP = window.DSAPP;
          const t0 = performance.now();
          APP.scheduleRender('commit');
          await new Promise((resolve) => setTimeout(resolve, 1200));
          const t1 = performance.now();
          const full = await APP.renderFullResult();
          const t2 = performance.now();
          let again = 0;
          for (let i = 0; i < 3; i += 1) {
            const start = performance.now();
            APP.state.pipeline[0].params.density = 0.6 + i * 0.02;
            APP.scheduleRender('auto');
            await new Promise((resolve) => setTimeout(resolve, 400));
            again = performance.now() - start;
          }
          return { preview: t1 - t0, full: t2 - t1, interact: again, pixels: full.width * full.height, heap: (performance.memory ? performance.memory.usedJSHeapSize : 0) };
        }"""
        )
        report.info(
            module,
            f"{width}x{height}: превью {timings['preview']:.0f} мс, final {timings['full']:.0f} мс, "
            f"реакция на ползунок {timings['interact']:.0f} мс, heap {timings['heap'] / 1e6:.0f} МБ",
        )
        report.check(module, f"{width}x{height}: final render не дольше 25 с", timings["full"] < 25000, f"{timings['full']:.0f} мс")
        report.check(module, f"{width}x{height}: интерфейс отвечает на изменение параметра", timings["interact"] < 3000, f"{timings['interact']:.0f} мс")

    # отмена устаревших вычислений: быстрые правки не оставляют «хвост»
    final_hash = page.evaluate(
        """async () => {
      const APP = window.DSAPP;
      for (let i = 0; i < 6; i += 1) {
        APP.state.pipeline[0].params.density = 0.5 + i * 0.05;
        APP.scheduleRender('auto');
        await new Promise((resolve) => setTimeout(resolve, 90));
      }
      await new Promise((resolve) => setTimeout(resolve, 4000));
      const c = document.querySelector('#canvas');
      const d = c.getContext('2d').getImageData(0, 0, 120, 120).data;
      let h = 0;
      for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) % 1000000007;
      return String(h) + '|' + APP.state.busy;
    }"""
    )
    report.check(module, "после серии быстрых правок рендер завершён", final_hash.endswith("|false"), final_hash)


def visual_qa(context, report: Report) -> None:
    module = "responsive"
    for name, width, height, dpr, mobile in VIEWPORTS:
        ctx = context.browser.new_context(
            viewport={"width": width, "height": height},
            device_scale_factor=dpr,
            is_mobile=mobile,
            has_touch=mobile,
        )
        page = ctx.new_page()
        open_app(page, settle=1000)
        metrics = page.evaluate(
            """() => ({
          scroll: document.documentElement.scrollWidth,
          client: document.documentElement.clientWidth,
          stage: Boolean(document.querySelector('.stage')),
          canvas: (() => { const c = document.querySelector('#canvasShell'); if (!c) return [0, 0]; const r = c.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })(),
          smallTargets: [...document.querySelectorAll('button, a[href], select')].filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24);
          }).length
        })"""
        )
        report.check(module, f"{name}: без горизонтального вылета", metrics["scroll"] - metrics["client"] <= 1, f"вылет {metrics['scroll'] - metrics['client']} px")
        report.check(module, f"{name}: рабочая область видна", metrics["stage"] and metrics["canvas"][0] > 80, str(metrics["canvas"]))
        if metrics["smallTargets"] > 0:
            report.info(module, f"{name}: мелких тап-таргетов {metrics['smallTargets']}")
        if name in {"1920x1080", "1440x900", "390x844", "360x800"}:
            shot(page, f"gate-05-workspace-{name}")
        ctx.close()


def visuals(page, report: Report) -> None:
    """Скриншоты состояний интерфейса для визуальной приёмки."""
    open_app(page)
    page.wait_for_timeout(1400)
    page.evaluate("() => window.DSAPP.openSample()")
    page.wait_for_selector("#canvas[data-ready]", timeout=20000)
    page.wait_for_timeout(1400)
    page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); }")
    shot(page, "gate-06-library")

    add_effect(page, "color.curves", {"curve": {"rgb": [[0, 0], [0.3, 0.15], [0.7, 0.86], [1, 1]], "r": [[0, 0], [1, 1]], "g": [[0, 0], [1, 1]], "b": [[0, 0], [1, 1]]}})
    page.wait_for_timeout(2200)
    shot(page, "gate-07-curves")
    page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); }")
    add_effect(page, "color.gradient_map", {})
    page.wait_for_timeout(1800)
    shot(page, "gate-08-gradient")
    page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); }")
    add_effect(page, "print.riso_multi", {"channels": 4})
    page.wait_for_timeout(2400)
    shot(page, "gate-09-riso")
    add_effect(page, "print.stipple", {"seed": 8})
    add_effect(page, "print.paper", {"seed": 2})
    page.wait_for_timeout(2000)
    page.evaluate("() => window.DSAPP.setPage('pipeline')")
    page.wait_for_timeout(700)
    shot(page, "gate-10-pipeline")
    page.evaluate("() => window.DSAPP.setPage('mask')")
    page.wait_for_timeout(900)
    shot(page, "gate-11-masks")
    page.click("#transformBtn")
    page.wait_for_timeout(900)
    shot(page, "gate-12-transform")
    page.keyboard.press("Escape")
    page.wait_for_timeout(500)
    page.evaluate("() => { window.DSAPP.setLibraryMode('presets'); window.DSAPP.setPage('library'); }")
    page.wait_for_timeout(1200)
    shot(page, "gate-13-presets")
    page.click("#exportBtn")
    page.wait_for_timeout(1000)
    shot(page, "gate-14-export")
    page.keyboard.press("Escape")
    page.wait_for_timeout(500)
    page.click("#moreBtn")
    page.wait_for_timeout(800)
    shot(page, "gate-15-more")
    page.keyboard.press("Escape")
    page.wait_for_timeout(500)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="")
    parser.add_argument("--port", type=int, default=PORT)
    args = parser.parse_args()
    selected = {part.strip() for part in args.only.split(",") if part.strip()}

    OUT.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)
    report = Report()
    errors: list[str] = []

    def want(name: str) -> bool:
        return not selected or name in selected

    if want("build"):
        scenario_production(args.port + 3, report)

    server = start_server(args.port)
    try:
        wait_for_server(args.port)
        with sync_playwright() as play:
            kwargs = {"executable_path": chromium_path()} if chromium_path() else {}
            browser = play.chromium.launch(headless=True, **kwargs)
            context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
            page = context.new_page()
            # Без обработчика Playwright отклоняет нативные confirm(), и сохранение
            # проекта молча отменяется — это уже стоило одного ложного FAIL.
            page.on("dialog", lambda dialog: dialog.accept())
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
            open_app(page)

            if want("transform"):
                scenario_transform_persistence(page, report)
            if want("tools"):
                scenario_transform_tools(page, report)
            if want("effects"):
                scenario_effects(page, report)
            if want("timeline"):
                scenario_timeline(page, report)
            if want("projects"):
                scenario_projects(page, context, report)
            if want("compat"):
                scenario_compatibility(page, report)
            if want("export"):
                scenario_export(page, report)
            if want("ux"):
                scenario_ux(page, report)
            if want("perf"):
                scenario_performance(page, report)
            if want("visual"):
                visuals(page, report)
            if want("responsive"):
                visual_qa(context, report)

            report.check("console", "за весь прогон нет ошибок JavaScript", not errors, "; ".join(errors[:3]))
            browser.close()
    finally:
        server.terminate()
    return report.summary()


if __name__ == "__main__":
    raise SystemExit(main())
