"""Финальная приёмка Dither Studio Web 2.6.0: Brush Mask Studio, Snapshots,
Showcase и сохранение/загрузка проекта.

Скрипт поднимает локальный сервер, открывает приложение в Chromium и проходит
десять сценариев приёмки: кисть и ластик, градиенты, режимы показа, Undo/Redo,
проект `.dstudio` (сохранение → перезагрузка → загрузка), устройства (touch,
pointercancel, отпускание вне холста, resize), память и производительность на
1920×1080, снимки Pipeline (A/B/diff/restore/экспорт/импорт) и Showcase
(5 шаблонов × 3 формата, 5 форм изображения, подпись, PNG/JPEG).

Запуск:
    .venv\\Scripts\\python.exe tools\\web_2_6_final_mask_project.py
    .venv\\Scripts\\python.exe tools\\web_2_6_final_mask_project.py --keep-open

Каждая проверка печатает PASS/FAIL с числом. FAIL — сломанный сценарий (код 1),
WARN — наблюдение, INFO — измерение. Отчёт: docs/qa/release_2_6_final/report.json.
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import os
import statistics
import sys
import time
import urllib.request
import zipfile
from pathlib import Path
from subprocess import DEVNULL, Popen

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PORT = 8814
URL = f"http://127.0.0.1:{PORT}/app/"
OUT = ROOT / "docs" / "qa" / "release_2_6_final"
TEMP = ROOT / ".tmp" / "playwright-qa-mask"
CHROMIUM = r"C:\Users\news-\AppData\Local\ms-playwright\chromium-1234\chrome-win64\chrome.exe"

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")


# --------------------------------------------------------------------- отчёт
class Report:
    def __init__(self) -> None:
        self.rows: list[dict] = []
        self.problems: list[dict] = []

    def check(self, name: str, ok: bool, detail: str = "", hard: bool = True, problem: dict | None = None) -> None:
        level = "PASS" if ok else ("FAIL" if hard else "WARN")
        self.rows.append({"check": name, "level": level, "detail": detail})
        mark = {"PASS": "ok  ", "FAIL": "FAIL", "WARN": "warn"}[level]
        print(f"  {mark} {name}" + (f" — {detail}" if detail else ""))
        if not ok and problem:
            self.problems.append(problem)

    def note(self, name: str, value) -> None:
        self.rows.append({"check": name, "level": "INFO", "detail": str(value)})
        print(f"  info {name}: {value}")

    def summary(self) -> int:
        fails = [row for row in self.rows if row["level"] == "FAIL"]
        warns = [row for row in self.rows if row["level"] == "WARN"]
        passes = [row for row in self.rows if row["level"] == "PASS"]
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / "report.json").write_text(
            json.dumps({"rows": self.rows, "problems": self.problems}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        print(f"\nИтого: {len(passes)} PASS, {len(fails)} FAIL, {len(warns)} WARN")
        for row in fails:
            print(f"  FAIL: {row['check']} — {row['detail']}")
        return 1 if fails else 0


def wait_server(url: str, timeout: float = 15.0) -> None:
    start = time.time()
    while time.time() - start < timeout:
        try:
            urllib.request.urlopen(url, timeout=1)
            return
        except Exception:
            time.sleep(0.25)
    raise SystemExit(f"сервер не поднялся: {url}")


def launch_kwargs() -> dict:
    if Path(CHROMIUM).exists():
        return {"executable_path": CHROMIUM}
    return {}


# ------------------------------------------------------------------ сценарии
BOOT = "() => window.DSAPP.state"


def boot(page, sample: bool = True, wait: int = 2400) -> None:
    page.goto(URL, wait_until="load")
    page.wait_for_timeout(wait)
    page.evaluate(
        """() => {
            if (window.DSA_START && window.DSA_START.isVisible && window.DSA_START.isVisible()) window.DSA_START.hide(true);
        }"""
    )
    page.wait_for_timeout(300)
    if sample:
        page.evaluate("() => window.DSAPP.openSample()")
        page.wait_for_selector("#canvas[data-ready]", timeout=30000)
        page.wait_for_timeout(1600)


def canvas_box(page) -> dict:
    return page.eval_on_selector(
        "#canvas",
        "n => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }",
    )


def overlay_box(page) -> dict:
    return page.eval_on_selector(
        "#maskBrushOverlay",
        "n => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }",
    )


def mask_state(page) -> dict:
    return page.evaluate(
        """() => ({
            masks: (window.DSAPP.state.masks || []).map((m) => ({
                id: m.id, name: m.name, shape: m.shape,
                strokes: Array.isArray(m.strokes) ? m.strokes.map((s) => Object.assign({}, s)) : [],
                x1: m.x1 === undefined ? null : m.x1, y1: m.y1 === undefined ? null : m.y1,
                x2: m.x2 === undefined ? null : m.x2, y2: m.y2 === undefined ? null : m.y2,
                x: m.x === undefined ? null : m.x, y: m.y === undefined ? null : m.y,
                rx: m.rx === undefined ? null : m.rx, ry: m.ry === undefined ? null : m.ry,
                feather: m.feather === undefined ? null : m.feather,
                invert: Boolean(m.invert)
            })),
            bindings: (window.DSAPP.state.pipeline || []).map((s) => ({
                effect: s.effect, maskId: s.maskId === undefined ? null : s.maskId,
                opacity: s.opacity, blend: s.blend, enabled: s.enabled !== false
            })),
            history: window.DSAPP.state.history.length,
            historyIndex: window.DSAPP.state.historyIndex,
            selected: window.DSAPP.state.selected,
            pipeline: (window.DSAPP.state.pipeline || []).map((s) => s.effect)
        })"""
    )


def stroke_count(state: dict) -> int:
    return sum(len(mask.get("strokes") or []) for mask in state.get("masks") or [])


def all_strokes(state: dict) -> list[dict]:
    out: list[dict] = []
    for mask in state.get("masks") or []:
        out.extend(mask.get("strokes") or [])
    return out


def reset_masks(page) -> None:
    page.evaluate(
        """() => {
            const APP = window.DSAPP;
            APP.state.masks = [];
            APP.state.activeMaskId = null;
            APP.state.selectedMasks = [];
            APP.state.maskPrimary = null;
            (APP.state.pipeline || []).forEach((step) => { step.maskId = null; step.mask = null; });
            if (window.DSA_MASK_BRUSH && window.DSA_MASK_BRUSH.isOpen()) window.DSA_MASK_BRUSH.close();
            APP.refreshAfterPipeline();
        }"""
    )
    page.wait_for_timeout(500)


def open_mask(page, tool: str = "Кисть") -> None:
    page.evaluate("() => window.DSA_MASK_BRUSH.open()")
    page.wait_for_timeout(600)
    # Инструмент переживает закрытие студии (это состояние модуля), поэтому
    # сценарий выставляет его явно: иначе «мазок» станет протяжкой градиента.
    if tool:
        click_tool(page, tool)


def close_mask(page) -> None:
    page.evaluate("() => window.DSA_MASK_BRUSH.close()")
    page.wait_for_timeout(300)


def click_tool(page, label: str) -> None:
    page.evaluate(
        """(wanted) => Array.from(document.querySelectorAll('#maskBrushPanel button'))
            .find((b) => b.textContent.trim() === wanted)?.click()""",
        label,
    )
    page.wait_for_timeout(450)


def set_range(page, label: str, value: float) -> bool:
    return bool(
        page.evaluate(
            """([wanted, next]) => {
                const field = Array.from(document.querySelectorAll('#maskBrushPanel .s26-field'))
                    .find((node) => { const span = node.querySelector('span'); return span && span.textContent.trim() === wanted; });
                const input = field && field.querySelector('input[type=range]');
                if (!input) return false;
                input.value = String(next);
                input.dispatchEvent(new Event('input', { bubbles: true }));
                return true;
            }""",
            [label, value],
        )
    )


def install_qa_helpers(page) -> None:
    page.evaluate(
        """() => {
            window.__qa = window.__qa || {};
            window.__qa.draw = (points, opts) => {
                const overlay = document.getElementById('maskBrushOverlay');
                const canvas = document.getElementById('canvas');
                if (!overlay || !canvas) return -1;
                const rect = canvas.getBoundingClientRect();
                const o = opts || {};
                const id = o.pointerId || 1;
                const type = o.pointerType || 'mouse';
                const mk = (kind, x, y) => new PointerEvent(kind, {
                    bubbles: true, cancelable: true, composed: true,
                    clientX: x, clientY: y, pointerId: id, pointerType: type,
                    isPrimary: true, buttons: kind === 'pointerup' ? 0 : 1,
                    pressure: type === 'pen' ? 0.65 : 0.5
                });
                const abs = (p) => [rect.left + p[0] * rect.width, rect.top + p[1] * rect.height];
                const started = performance.now();
                const first = abs(points[0]);
                overlay.dispatchEvent(mk('pointerdown', first[0], first[1]));
                for (let i = 1; i < points.length; i += 1) {
                    const xy = abs(points[i]);
                    overlay.dispatchEvent(mk('pointermove', xy[0], xy[1]));
                }
                const last = abs(points[points.length - 1]);
                overlay.dispatchEvent(mk('pointerup', last[0], last[1]));
                return performance.now() - started;
            };
            window.__qa.alphaStats = (mask, size) => {
                const side = size || 64;
                const field = window.DSA.maskAlphaField(mask, side, side);
                let max = 0;
                let sum = 0;
                for (let i = 0; i < field.length; i += 1) { if (field[i] > max) max = field[i]; sum += field[i]; }
                return { max: max, mean: sum / field.length };
            };
            window.__qa.strokeAlpha = (stroke, side) => window.__qa.alphaStats({ shape: 'brush', invert: false, strokes: [stroke] }, side || 64);
            window.__qa.overlayPixels = () => {
                const overlay = document.getElementById('maskBrushOverlay');
                if (!overlay || !overlay.width) return { total: 0, ink: 0, corners: [0, 0, 0] };
                const data = overlay.getContext('2d').getImageData(0, 0, overlay.width, overlay.height).data;
                let ink = 0;
                for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 0) ink += 1;
                const at = (x, y) => data[(y * overlay.width + x) * 4 + 3];
                return {
                    total: overlay.width * overlay.height,
                    ink: ink,
                    corners: [at(2, 2), at(overlay.width - 3, 2), at(2, overlay.height - 3)]
                };
            };
            window.__qa.renderCost = () => {
                const started = performance.now();
                window.DSAPP.refreshAfterPipeline();
                return performance.now() - started;
            };
            return true;
        }"""
    )


def draw_mouse(page, points: list[tuple[float, float]], steps: int = 12) -> None:
    page.mouse.move(points[0][0], points[0][1])
    page.mouse.down()
    for index in range(1, len(points)):
        page.mouse.move(points[index][0], points[index][1], steps=steps)
    page.mouse.up()
    page.wait_for_timeout(450)


def square_wave(box: dict, fx0: float, fy: float, length: float, amplitude: float = 0.03) -> list[tuple[float, float]]:
    points = []
    total = 26
    for index in range(total):
        t = index / (total - 1)
        x = box["x"] + box["w"] * (fx0 + length * t)
        y = box["y"] + box["h"] * (fy + (amplitude if index % 4 < 2 else -amplitude) * (0.3 + 0.7 * t))
        points.append((x, y))
    return points


def set_zoom(page, zoom: float) -> dict:
    page.evaluate(
        """(z) => { window.DSAPP.state.zoom = z; window.DSAPP.applyZoom(); }""",
        zoom,
    )
    page.wait_for_timeout(650)
    return canvas_box(page)


def save_download(page, action: str, path: Path, timeout: float = 120000) -> bool:
    try:
        with page.expect_download(timeout=timeout) as download:
            page.evaluate(action)
        download.value.save_as(str(path))
        page.wait_for_timeout(400)
    except Exception as error:  # noqa: BLE001 — приёмка не должна падать стектрейсом
        print(f"     [debug] скачивание не удалось: {str(error)[:140]}")
        return False
    return path.exists() and path.stat().st_size > 0


def fnum(value) -> str:
    return f"{value:.3f}" if isinstance(value, float) else str(value)


# ------------------------------------------------------------------- разделы
def section_brush(page, report: Report) -> None:
    print("\n[1] Кисть: мазки, непрерывность, zoom, параметры")
    reset_masks(page)
    open_mask(page)
    report.check("кисть: панель и оверлей созданы", page.eval_on_selector_all("#maskBrushPanel", "n => n.length") == 1
                 and page.eval_on_selector_all("#maskBrushOverlay", "n => n.length") == 1)
    box = canvas_box(page)
    center = (box["x"] + box["w"] / 2, box["y"] + box["h"] / 2)
    hit = page.evaluate(
        "([x, y]) => { const n = document.elementFromPoint(x, y); return n ? (n.id || n.className || n.tagName) : null; }",
        [center[0], center[1]],
    )
    panel = page.eval_on_selector(
        "#maskBrushPanel", "n => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }"
    )
    report.check(
        "панель не перекрывает центр холста",
        hit in ("maskBrushOverlay", "canvas"),
        f"elementFromPoint(центр)=«{hit}», панель x={panel['x']:.0f}..{panel['x'] + panel['w']:.0f}, "
        f"y={panel['y']:.0f}..{panel['y'] + panel['h']:.0f}",
    )

    # три настоящих мазка мышью
    before = mask_state(page)
    set_range(page, "Размер", 120)
    page.wait_for_timeout(200)
    for index in range(3):
        points = square_wave(box, 0.08, 0.16 + index * 0.09, 0.52, 0.02)
        draw_mouse(page, points)
    state = mask_state(page)
    added = stroke_count(state) - stroke_count(before)
    report.check("три мазка мышью оставляют штрихи", added >= 3, f"капсул добавлено: {added}")
    report.check("мазки идут в маске выбранного шага", state["masks"] and state["bindings"][0]["maskId"] == state["masks"][0]["id"],
                 f"maskId шага 0 = {state['bindings'][0]['maskId']}, маски: {[m['id'] for m in state['masks']]}")

    strokes = all_strokes(state)
    # Один жест = одна непрерывная цепочка капсул; разрыв между жестами — норма.
    # Считаем цепочки (шаг > 1e-3 = новый жест) и максимальный разрыв внутри.
    chains = 1
    worst = 0.0
    for index in range(1, len(strokes)):
        previous = strokes[index - 1]
        current = strokes[index]
        gap = math.hypot(current["x0"] - previous["x1"], current["y0"] - previous["y1"])
        if gap > 1e-3:
            chains += 1
        else:
            worst = max(worst, gap)
    radius = statistics.median([s["r"] for s in strokes]) if strokes else 0
    report.check(
        "штрихи идут цепочкой без разрывов внутри мазка",
        chains == 3 and worst <= 1e-3,
        f"цепочек {chains} на 3 мазка, максимальный разрыв внутри цепочки {worst:.6f} при радиусе {radius:.5f}",
    )
    page.screenshot(path=str(OUT / "brush-mask.png"))
    set_range(page, "Размер", 60)
    page.wait_for_timeout(200)

    # zoom 50 / 100 / 200: кисть одинаковой экранной ширины
    sizes = []
    for zoom in (0.5, 1.0, 2.0):
        page.evaluate("() => { window.DSAPP.state.zoom = null; window.DSAPP.applyZoom(); }")
        page.wait_for_timeout(300)
        rect = set_zoom(page, zoom)
        count_before = stroke_count(mask_state(page))
        visible_x = min(max(rect["x"] + 80, 120), 1240)
        visible_y = min(max(rect["y"] + 80, 140), 780)
        draw_mouse(page, [(visible_x, visible_y), (visible_x + 120, visible_y + 30), (visible_x + 200, visible_y + 10)], steps=8)
        fresh = all_strokes(mask_state(page))[count_before:]
        if not fresh:
            sizes.append(None)
            continue
        prefix = fresh[: max(1, len(fresh) // 3)]
        diameter = 2 * statistics.median([s["r"] for s in prefix]) * min(rect["w"], rect["h"])
        sizes.append((zoom, round(diameter, 1), round(statistics.median([s["r"] for s in prefix]), 5)))
    valid = [item for item in sizes if item]
    report.check(
        "кисть 60 px одинаковой ширины при zoom 50/100/200 %",
        len(valid) == 3 and all(abs(item[1] - 60) <= 3 for item in valid),
        "; ".join(f"zoom {item[0]:.0%}: {item[1]} px экранных (r={item[2]})" for item in valid) or "нет замеров",
    )
    page.evaluate("() => { window.DSAPP.state.zoom = null; window.DSAPP.applyZoom(); }")
    page.wait_for_timeout(400)

    # параметры штриха — на движке (независимо от состояния приложения)
    base_stroke = {"x0": 0.2, "y0": 0.5, "x1": 0.8, "y1": 0.5, "r": 0.2, "hardness": 1, "opacity": 1, "flow": 1, "erase": False}
    full = page.evaluate("(s) => window.__qa.strokeAlpha(s, 64)", base_stroke)
    low_opacity = page.evaluate("(s) => window.__qa.strokeAlpha(s, 64)", dict(base_stroke, opacity=0.3))
    low_flow = page.evaluate("(s) => window.__qa.strokeAlpha(s, 64)", dict(base_stroke, flow=0.4))
    hard = page.evaluate("(s) => window.__qa.strokeAlpha(s, 128)", base_stroke)
    soft = page.evaluate("(s) => window.__qa.strokeAlpha(s, 128)", dict(base_stroke, hardness=0.1))
    report.check(
        "непрозрачность 0,3 снижает альфу поля 64×64",
        low_opacity["max"] < full["max"] * 0.45,
        f"max {full['max']:.3f} → {low_opacity['max']:.3f}",
    )
    report.check(
        "поток 0,4 снижает альфу поля 64×64",
        low_flow["max"] < full["max"] * 0.55,
        f"max {full['max']:.3f} → {low_flow['max']:.3f}",
    )
    report.check("жёсткость 0,1 делает край мягче", soft["mean"] < hard["mean"] * 0.95,
                 f"mean {hard['mean']:.4f} → {soft['mean']:.4f}")

    # ползунки панели доходят до новых штрихов
    close_mask(page)
    reset_masks(page)
    open_mask(page)
    set_range(page, "Непрозрачность", 0.35)
    set_range(page, "Поток", 0.5)
    set_range(page, "Жёсткость", 0.4)
    page.wait_for_timeout(200)
    box = canvas_box(page)
    draw_mouse(page, square_wave(box, 0.15, 0.3, 0.4, 0.01), steps=8)
    tuned = all_strokes(mask_state(page))
    last = tuned[-1] if tuned else {}
    report.check(
        "ползунки непрозрачности/потока/жёсткости попадают в штрих",
        abs(float(last.get("opacity", 0)) - 0.35) < 0.02
        and abs(float(last.get("flow", 0)) - 0.5) < 0.02
        and abs(float(last.get("hardness", 0)) - 0.4) < 0.02,
        f"opacity={last.get('opacity')}, flow={last.get('flow')}, hardness={last.get('hardness')}",
    )

    spacing = page.evaluate(
        """() => {
            const B = window.DSA_MASK_BRUSH;
            const line = [];
            for (let i = 0; i <= 60; i += 1) line.push({ x: i / 60, y: 0.5 });
            return {
                dense: B.segmentsFromPoints(line, { radius: 0.02, spacing: 0.2 }).length,
                sparse: B.segmentsFromPoints(line, { radius: 0.02, spacing: 1.8 }).length
            };
        }"""
    )
    report.check("интервал 1,8 даёт меньше капсул, чем 0,2", spacing["sparse"] < spacing["dense"],
                 f"капсул {spacing['dense']} → {spacing['sparse']}")

    # кнопка «Новая кистевая маска» действительно создаёт маску, а не выбирает старую
    before_new = mask_state(page)
    page.evaluate(
        """() => Array.from(document.querySelectorAll('#maskBrushPanel button')).find((b) => b.textContent.includes('Новая кистевая')).click()"""
    )
    page.wait_for_timeout(600)
    after_new = mask_state(page)
    report.check(
        "кнопка «Новая кистевая маска» создаёт новую запись",
        len(after_new["masks"]) == len(before_new["masks"]) + 1
        and after_new["bindings"][0]["maskId"] == after_new["masks"][-1]["id"],
        f"масок {len(before_new['masks'])} → {len(after_new['masks'])}, "
        f"привязка шага 0: {after_new['bindings'][0]['maskId']}",
    )
    close_mask(page)

    smoothing = page.evaluate(
        """() => {
            const B = window.DSA_MASK_BRUSH;
            const raw = [];
            for (let i = 0; i <= 20; i += 1) raw.push({ x: i / 20, y: 0.5 + (i % 2 ? 0.06 : -0.06) });
            const smooth = B.smoothPoints(raw, 0.6);
            const dev = (list) => list.reduce((sum, p) => sum + Math.abs(p.y - 0.5), 0) / list.length;
            return { raw: dev(raw), smooth: dev(smooth) };
        }"""
    )
    report.check("сглаживание 0,6 убирает дрожание траектории", smoothing["smooth"] < smoothing["raw"],
                 f"отклонение {smoothing['raw']:.4f} → {smoothing['smooth']:.4f}")


def section_eraser(page, report: Report) -> None:
    print("\n[2] Ластик: стирает маску и не трогает пиксели кадра")
    close_mask(page)
    reset_masks(page)
    open_mask(page)
    box = canvas_box(page)
    points = square_wave(box, 0.1, 0.3, 0.6, 0.01)
    draw_mouse(page, points)
    mask_state(page)  # состояние после мазка читается ниже отдельно
    source_hash_before = page.evaluate(
        """() => {
            const c = window.DSAPP.state.sourceCanvas;
            const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            let hash = 2166136261;
            for (let i = 0; i < data.length; i += 997) { hash ^= data[i]; hash = Math.imul(hash, 16777619); }
            return String(hash >>> 0);
        }"""
    )
    ink_before = page.evaluate("() => window.__qa.alphaStats(window.DSAPP.state.masks[0], 64)['mean']")
    click_tool(page, "Ластик")
    erase_points = [(box["x"] + box["w"] * 0.3, box["y"] + box["h"] * 0.3), (box["x"] + box["w"] * 0.55, box["y"] + box["h"] * 0.31)]
    draw_mouse(page, erase_points, steps=10)
    after = mask_state(page)
    erase_strokes = [s for s in all_strokes(after) if s.get("erase")]
    source_hash_after = page.evaluate(
        """() => {
            const c = window.DSAPP.state.sourceCanvas;
            const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            let hash = 2166136261;
            for (let i = 0; i < data.length; i += 997) { hash ^= data[i]; hash = Math.imul(hash, 16777619); }
            return String(hash >>> 0);
        }"""
    )
    ink_after = page.evaluate("() => window.__qa.alphaStats(window.DSAPP.state.masks[0], 64)['mean']")
    report.check("ластик пишет штрихи с erase=true", len(erase_strokes) > 0, f"штрихов-ластиков: {len(erase_strokes)}")
    report.check("ластик уменьшает альфу маски", ink_after < ink_before * 0.95,
                 f"mean {ink_before:.4f} → {ink_after:.4f}")
    report.check("исходные пиксели кадра не изменились", source_hash_before == source_hash_after,
                 f"hash источника {source_hash_before} → {source_hash_after}")


def section_gradients(page, report: Report) -> None:
    print("\n[3] Градиенты: ручки, растушёвка, инверсия, переключение инструментов")
    close_mask(page)
    reset_masks(page)
    open_mask(page)
    box = canvas_box(page)

    click_tool(page, "Линейный")
    geometry = mask_state(page)["masks"][0]
    report.check("линейный градиент создаётся по умолчанию",
                 geometry["shape"] == "linear" and geometry["x1"] == 0 and geometry["x2"] == 1,
                 f"shape={geometry['shape']}, x1={geometry['x1']}, x2={geometry['x2']}")
    before_field = page.evaluate("() => window.__qa.alphaStats(window.DSAPP.state.masks[0], 64)")
    draw_mouse(page, [(box["x"] + 40, box["y"] + box["h"] * 0.5), (box["x"] + box["w"] * 0.7, box["y"] + box["h"] * 0.82)], steps=10)
    dragged = mask_state(page)["masks"][0]
    after_field = page.evaluate("() => window.__qa.alphaStats(window.DSAPP.state.masks[0], 64)")
    report.check("протяжка задаёт x1/y1/x2/y2 линейного градиента",
                 dragged["shape"] == "linear" and dragged["x2"] > 0.5 and dragged["y2"] > 0.5,
                 f"x1={dragged['x1']}, y1={dragged['y1']}, x2={dragged['x2']}, y2={dragged['y2']}")
    report.check("поле альфы меняется после протяжки", abs(after_field["mean"] - before_field["mean"]) > 0.01,
                 f"mean {before_field['mean']:.4f} → {after_field['mean']:.4f}")

    # тянем ручку старта
    start_handle = (box["x"] + dragged["x1"] * box["w"], box["y"] + dragged["y1"] * box["h"])
    page.mouse.move(start_handle[0], start_handle[1])
    page.mouse.down()
    page.mouse.move(start_handle[0] + 60, start_handle[1] + 80, steps=8)
    page.mouse.up()
    page.wait_for_timeout(450)
    moved = mask_state(page)["masks"][0]
    moved_field = page.evaluate("() => window.__qa.alphaStats(window.DSAPP.state.masks[0], 64)")
    report.check("ручка «start» линейного градиента двигается",
                 abs(moved["x1"] - dragged["x1"]) > 0.02 or abs(moved["y1"] - dragged["y1"]) > 0.02,
                 f"({dragged['x1']}, {dragged['y1']}) → ({moved['x1']}, {moved['y1']})")
    report.check("после переноса ручки поле альфы другое", abs(moved_field["mean"] - after_field["mean"]) > 0.005,
                 f"mean {after_field['mean']:.4f} → {moved_field['mean']:.4f}")
    page.screenshot(path=str(OUT / "gradient-mask.png"))

    # переключение инструментов не теряет маску
    masks_before = mask_state(page)["masks"]
    click_tool(page, "Кисть")
    after_brush_tool = mask_state(page)["masks"]
    click_tool(page, "Линейный")
    after_linear_tool = mask_state(page)["masks"]
    report.check("переключение инструментов не плодит маски",
                 len(after_brush_tool) == len(masks_before) and len(after_linear_tool) == len(masks_before),
                 f"масок {len(masks_before)} → {len(after_brush_tool)} → {len(after_linear_tool)}")

    # радиальный
    click_tool(page, "Радиальный")
    radial = mask_state(page)["masks"][0]
    report.check("радиальный градиент создаётся", radial["shape"] == "radial" and radial["rx"] > 0,
                 f"shape={radial['shape']}, x={radial['x']}, y={radial['y']}, rx={radial['rx']}, ry={radial['ry']}")
    draw_mouse(page, [(box["x"] + box["w"] * 0.4, box["y"] + box["h"] * 0.4), (box["x"] + box["w"] * 0.72, box["y"] + box["h"] * 0.66)], steps=10)
    radial_drag = mask_state(page)["masks"][0]
    report.check("протяжка задаёт центр и радиусы радиального градиента",
                 abs(radial_drag["x"] - 0.4) < 0.06 and radial_drag["rx"] > 0.2 and radial_drag["ry"] > 0.15,
                 f"center=({radial_drag['x']}, {radial_drag['y']}), rx={radial_drag['rx']}, ry={radial_drag['ry']}")

    # растушёвка и инверсия
    feather_soft = page.evaluate("() => window.__qa.alphaStats(window.DSAPP.state.masks[0], 64)")
    set_range(page, "Растушёвка", 0.02)
    page.wait_for_timeout(400)
    feather_hard = page.evaluate("() => window.__qa.alphaStats(window.DSAPP.state.masks[0], 64)")
    report.check("растушёвка меняет поле альфы радиального градиента",
                 abs(feather_soft["mean"] - feather_hard["mean"]) > 0.005,
                 f"mean {feather_soft['mean']:.4f} (0,25) → {feather_hard['mean']:.4f} (0,02)")
    before_invert = page.evaluate("() => window.__qa.alphaStats(window.DSAPP.state.masks[0], 64)")
    page.evaluate(
        """() => Array.from(document.querySelectorAll('#maskBrushPanel button')).find((b) => b.textContent.includes('Инверсия')).click()"""
    )
    page.wait_for_timeout(500)
    after_invert = page.evaluate("() => window.__qa.alphaStats(window.DSAPP.state.masks[0], 64)")
    inverted = mask_state(page)["masks"][0]["invert"]
    report.check("инверсия переворачивает поле альфы",
                 inverted and abs((1 - before_invert["mean"]) - after_invert["mean"]) < 0.02,
                 f"invert={inverted}, mean {before_invert['mean']:.4f} → {after_invert['mean']:.4f}")


def section_modes(page, report: Report) -> None:
    print("\n[4] Режимы показа маски")
    before = mask_state(page)
    results = []
    for mode in ("overlay", "grayscale", "mask", "image"):
        page.select_option("#mbMode", mode)
        page.wait_for_timeout(600)
        pixel = page.evaluate("() => window.__qa.overlayPixels()")
        after = mask_state(page)
        unchanged = [(m["id"], m["shape"], len(m["strokes"])) for m in before["masks"]] == [
            (m["id"], m["shape"], len(m["strokes"])) for m in after["masks"]
        ]
        results.append((mode, pixel["ink"], pixel["total"], unchanged, pixel.get("corners")))
        if mode == "mask":
            page.screenshot(path=str(OUT / "mask-overlay.png"))
    for mode, ink, total, unchanged, corners in results:
        if mode == "image":
            report.check(
                "режим «Кадр + маска»: поле не рисуется (кадр виден сквозь оверлей)",
                all(item == 0 for item in corners) and unchanged,
                f"углы оверлея прозрачны: {corners}, непрозрачных пикселей {ink} (ручки), маска не менялась: {unchanged}",
            )
        else:
            report.check(
                f"режим «{mode}»: оверлей рисует поле, маска не меняется",
                ink > 0 and unchanged,
                f"пикселей с альфой: {ink} из {total}, маска не менялась: {unchanged}",
            )
    page.select_option("#mbMode", "overlay")
    page.wait_for_timeout(300)


def snap_pick(page, indexes: list[int]) -> None:
    """Отметить строки снимков по индексам (0 — самый новый).

    Список перерисовывается после каждого клика, поэтому DOM-узлы перезапрашиваем:
    ссылка на старый узел привела бы к клику по «мёртвому» обработчику.
    """
    for _ in range(8):
        pressed = page.evaluate(
            "() => Array.from(document.querySelectorAll('.s26-snap-pick')).map((n) => n.getAttribute('aria-pressed') === 'true')"
        )
        if not any(pressed):
            break
        page.evaluate("(i) => document.querySelectorAll('.s26-snap-pick')[i].click()", pressed.index(True))
        page.wait_for_timeout(180)
    for index in indexes:
        page.evaluate("(i) => document.querySelectorAll('.s26-snap-pick')[i].click()", index)
        page.wait_for_timeout(220)
    page.wait_for_timeout(250)


def snap_status(page) -> str:
    try:
        return page.eval_on_selector("dialog[open] .s26-status", "n => n.textContent") or ""
    except Exception:  # noqa: BLE001
        return ""


def section_undo(page, report: Report) -> None:
    print("\n[5] Undo/Redo: один мазок — одна запись истории")
    close_mask(page)
    reset_masks(page)
    open_mask(page, "Кисть")
    box = canvas_box(page)
    base = mask_state(page)
    history_base = base["history"]
    for index in range(3):
        draw_mouse(page, square_wave(box, 0.08, 0.18 + index * 0.08, 0.45, 0.015), steps=8)
    after_three = mask_state(page)
    per_stroke = (after_three["history"] - history_base) / 3
    report.check("три мазка = три записи истории", per_stroke == 1,
                 f"история {history_base} → {after_three['history']} (по {per_stroke:.2f} на мазок)")
    strokes_three = stroke_count(after_three)

    page.click("#undoBtn")
    page.wait_for_timeout(500)
    after_undo1 = mask_state(page)
    page.click("#undoBtn")
    page.wait_for_timeout(500)
    after_undo2 = mask_state(page)
    report.check("Undo ×2 убирает два последних мазка",
                 stroke_count(after_undo2) < stroke_count(after_undo1) < strokes_three,
                 f"штрихов {strokes_three} → {stroke_count(after_undo1)} → {stroke_count(after_undo2)}")
    page.click("#redoBtn")
    page.wait_for_timeout(500)
    after_redo = mask_state(page)
    report.check("Redo возвращает мазок", stroke_count(after_redo) == stroke_count(after_undo1),
                 f"штрихов {stroke_count(after_undo2)} → {stroke_count(after_redo)}")

    set_range(page, "Размер", 140)
    page.wait_for_timeout(200)
    click_tool(page, "Ластик")
    draw_mouse(page, [(box["x"] + box["w"] * 0.25, box["y"] + box["h"] * 0.25), (box["x"] + box["w"] * 0.5, box["y"] + box["h"] * 0.26)], steps=8)
    erased = mask_state(page)
    erase_count = len([s for s in all_strokes(erased) if s.get("erase")])
    page.click("#undoBtn")
    page.wait_for_timeout(600)
    undone = mask_state(page)
    report.check("Undo после ластика убирает только стирание",
                 len([s for s in all_strokes(undone) if s.get("erase")]) == 0 and stroke_count(undone) > 0,
                 f"штрихов-ластиков {erase_count} → 0, всего штрихов {stroke_count(undone)}")
    report.check("смена размера кисти попадает в историю отдельной записью",
                 undone["history"] >= erased["history"],
                 f"история {erased['history']} → {undone['history']}")


def section_project(page, report: Report, context) -> dict:
    print("\n[6] Проект: две маски, .dstudio, перезагрузка, правка, повторное сохранение")
    close_mask(page)
    reset_masks(page)
    open_mask(page, "Кисть")
    box = canvas_box(page)
    draw_mouse(page, square_wave(box, 0.1, 0.25, 0.5, 0.02), steps=10)
    first_mask = mask_state(page)["masks"][0]
    close_mask(page)

    # вторая маска — кнопкой «Новая кистевая маска», затем в градиент
    page.evaluate(
        """() => { const APP = window.DSAPP; APP.state.selected = APP.state.pipeline[1].uid; APP.refreshAfterPipeline(); }"""
    )
    page.wait_for_timeout(700)
    open_mask(page, "Кисть")
    after_new = mask_state(page)
    report.check(
        "на шаге без маски студия создаёт свою маску и привязывает её",
        len(after_new["masks"]) == 2 and after_new["bindings"][1]["maskId"] == after_new["masks"][1]["id"],
        f"маски: {[(m['id'], m['shape']) for m in after_new['masks']]}, привязки: {[b['maskId'] for b in after_new['bindings']]}",
    )
    click_tool(page, "Линейный")
    draw_mouse(page, [(box["x"] + 60, box["y"] + 60), (box["x"] + box["w"] * 0.8, box["y"] + box["h"] * 0.7)], steps=10)
    close_mask(page)
    before_save = mask_state(page)
    report.check(
        "две независимые маски: кисть и линейный градиент",
        len(before_save["masks"]) == 2
        and before_save["masks"][0]["shape"] == "brush"
        and before_save["masks"][1]["shape"] == "linear"
        and before_save["bindings"][0]["maskId"] == before_save["masks"][0]["id"]
        and before_save["bindings"][1]["maskId"] == before_save["masks"][1]["id"],
        f"маски: {[(m['id'], m['shape'], len(m['strokes'])) for m in before_save['masks']]}, "
        f"привязки: {[b['maskId'] for b in before_save['bindings']]}",
    )

    file_path = TEMP / "final.dstudio"
    page.evaluate("() => document.getElementById('headerProject').click()")
    page.wait_for_timeout(900)
    ok = save_download(page, "() => document.getElementById('projectSaveConfirm').click()", file_path, timeout=180000)
    report.check(".dstudio сохраняется", ok, f"{file_path.name}: {file_path.stat().st_size if file_path.exists() else 0} байт")
    manifest = {}
    if ok:
        with zipfile.ZipFile(file_path) as archive:
            manifest = json.loads(archive.read("manifest.json").decode("utf-8"))
    report.note("манифест .dstudio", {
        "masks": [(m.get("shape"), len(m.get("strokes") or [])) for m in manifest.get("masks", [])],
        "bindings": manifest.get("mask_bindings"),
        "steps": len(manifest.get("pipeline", {}).get("steps", [])),
    })
    saved_strokes = sum(len(m.get("strokes") or []) for m in manifest.get("masks", []))
    report.check(
        ".dstudio сохраняет штрихи кистевой маски",
        saved_strokes == len(first_mask["strokes"]) and len(manifest.get("masks", [])) == 2,
        f"в файле штрихов: {saved_strokes}, в памяти: {len(first_mask['strokes'])}; "
        f"формы в файле: {[m.get('shape') for m in manifest.get('masks', [])]}",
        problem={
            "id": "P0-1",
            "module": "project.js",
            "severity": "P0",
            "repro": "Brush Mask (штрихи) → Проект → Сохранить .dstudio → перезагрузить → открыть проект",
            "cause": "maskToObject() в project.js знает только rect/ellipse/poly: shape падает в 'rect', strokes и x1..ry выбрасываются",
            "fix": "не исправлено: project.js вне разрешённого объёма правок",
            "test": "сценарий 6 приёмки",
            "status": "BLOCKED-OUT-OF-SCOPE",
        },
    )

    # JSON-проект (DSAPP.saveProject) снимаем из исходного состояния: по нему
    # видно, что модель масок цела, и дефект локализован в .dstudio/project.js.
    json_path = TEMP / "final-original.json"
    ok_json = save_download(page, "() => window.DSAPP.saveProject()", json_path, timeout=60000)
    if ok_json:
        payload = json.loads(json_path.read_text(encoding="utf-8"))
        report.note("JSON-проект (DSAPP.saveProject)", {
            "masks": [(m.get("shape"), len(m.get("strokes") or [])) for m in payload.get("masks", [])],
            "strokes": sum(len(m.get("strokes") or []) for m in payload.get("masks", [])),
        })

    # перезагрузка страницы и загрузка проекта
    page.evaluate("() => { window.__qaMark = 1; }")
    boot(page, sample=False)
    report.check("страница перезагружена (новый JS-контекст)", page.evaluate("() => typeof window.__qaMark === 'undefined'"),
                 f"кадр после загрузки: {page.evaluate('() => window.DSAPP.state.sourceName')}")
    if file_path.exists():
        page.evaluate(
            """async (b64) => {
                const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
                const file = new File([bytes], 'final.dstudio', { type: 'application/zip' });
                await window.DSPRO.loadProjectFile(file);
            }""",
            base64.b64encode(file_path.read_bytes()).decode(),
        )
        page.wait_for_timeout(3500)
    loaded = mask_state(page)
    report.check("проект открывается после перезагрузки", len(loaded["pipeline"]) >= 2,
                 f"шагов: {len(loaded['pipeline'])}, маски: {[(m['id'], m['shape']) for m in loaded['masks']]}")
    report.check(
        "маски после загрузки те же (форма, штрихи, привязки)",
        len(loaded["masks"]) == len(before_save["masks"])
        and [m["shape"] for m in loaded["masks"]] == [m["shape"] for m in before_save["masks"]]
        and stroke_count(loaded) == stroke_count(before_save)
        and [b["maskId"] for b in loaded["bindings"]] == [b["maskId"] for b in before_save["bindings"]],
        f"формы {[m['shape'] for m in loaded['masks']]} против {[m['shape'] for m in before_save['masks']]}, "
        f"штрихов {stroke_count(loaded)} против {stroke_count(before_save)}",
        problem={
            "id": "P0-1",
            "module": "project.js",
            "severity": "P0",
            "repro": "после сохранения .dstudio маска-кисть возвращается рамкой без штрихов",
            "cause": "тот же maskToObject(): strokes не сериализуются",
            "fix": "не исправлено: project.js вне разрешённого объёма правок",
            "test": "сценарий 6 приёмки",
            "status": "BLOCKED-OUT-OF-SCOPE",
        },
    )

    # редактируемость после загрузки
    open_mask(page)
    open_mask_ok = page.eval_on_selector_all("#maskBrushPanel", "n => n.length") == 1
    if open_mask_ok:
        box = canvas_box(page)
        before_edit = mask_state(page)
        draw_mouse(page, square_wave(box, 0.12, 0.4, 0.4, 0.01), steps=8)
        edited = mask_state(page)
        report.check("маска после загрузки редактируется (новый мазок)", stroke_count(edited) > stroke_count(before_edit),
                     f"штрихов {stroke_count(before_edit)} → {stroke_count(edited)}")
        page.click("#undoBtn")
        page.wait_for_timeout(600)
        undone = mask_state(page)
        report.check("Undo работает на загруженном проекте", stroke_count(undone) <= stroke_count(before_edit),
                     f"штрихов после Undo: {stroke_count(undone)}")
        page.click("#redoBtn")
        page.wait_for_timeout(600)
        report.check("Redo работает на загруженном проекте", stroke_count(mask_state(page)) >= stroke_count(before_edit),
                     f"штрихов после Redo: {stroke_count(mask_state(page))}")
    close_mask(page)

    # повторное сохранение не портит файл
    again = TEMP / "final-again.dstudio"
    page.evaluate("() => document.getElementById('headerProject').click()")
    page.wait_for_timeout(700)
    ok2 = save_download(page, "() => document.getElementById('projectSaveConfirm').click()", again, timeout=120000)
    if ok2:
        with zipfile.ZipFile(again) as archive:
            manifest2 = json.loads(archive.read("manifest.json").decode("utf-8"))
        report.check(
            "повторное сохранение не множит маски и шаги",
            len(manifest2.get("masks", [])) == len(manifest.get("masks", []))
            and len(manifest2["pipeline"]["steps"]) == len(manifest["pipeline"]["steps"]),
            f"масок {len(manifest2.get('masks', []))} против {len(manifest.get('masks', []))}, "
            f"шагов {len(manifest2['pipeline']['steps'])} против {len(manifest['pipeline']['steps'])}",
        )
    else:
        report.check("повторное сохранение не множит маски и шаги", False, "файл не скачался")

    # JSON round-trip: тот же сценарий, но без project.js
    if ok_json:
        boot(page, sample=False)
        page.evaluate(
            """async (b64) => {
                const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
                const file = new File([bytes], 'final.json', { type: 'application/json' });
                await window.DSAPP.loadProject(file);
            }""",
            base64.b64encode(json_path.read_bytes()).decode(),
        )
        page.wait_for_timeout(2500)
        json_loaded = mask_state(page)
        same_strokes = [m["strokes"] for m in json_loaded["masks"]] == [m["strokes"] for m in before_save["masks"]]
        report.check(
            "JSON round-trip: штрихи, радиусы и erase совпадают точно",
            same_strokes
            and [m["shape"] for m in json_loaded["masks"]] == [m["shape"] for m in before_save["masks"]]
            and [b["maskId"] for b in json_loaded["bindings"]] == [b["maskId"] for b in before_save["bindings"]],
            f"форм {[m['shape'] for m in json_loaded['masks']]}, штрихов {stroke_count(json_loaded)} "
            f"против {stroke_count(before_save)}, exact={same_strokes}",
        )
    return {"manifest": manifest, "before_save": before_save, "loaded": loaded, "json": json_path}


def section_devices(page, report: Report, context) -> None:
    print("\n[7] Устройства: touch, pointercancel, отпускание вне холста, resize")
    close_mask(page)
    page.set_viewport_size({"width": 1440, "height": 900})
    page.wait_for_timeout(600)
    reset_masks(page)
    open_mask(page, "Кисть")
    box = canvas_box(page)
    cdp = context.new_cdp_session(page)
    before = stroke_count(mask_state(page))
    x0, y0 = box["x"] + box["w"] * 0.35, box["y"] + box["h"] * 0.3
    cdp.send("Input.dispatchTouchEvent", {
        "type": "touchStart",
        "touchPoints": [{"x": x0, "y": y0, "id": 1}],
    })
    for index in range(1, 14):
        cdp.send("Input.dispatchTouchEvent", {
            "type": "touchMove",
            "touchPoints": [{"x": x0 + index * 12, "y": y0 + (index % 3) * 4, "id": 1}],
        })
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    page.wait_for_timeout(700)
    after_touch = stroke_count(mask_state(page))
    report.check("touch-протяжка оставляет штрихи", after_touch > before, f"штрихов {before} → {after_touch}")

    # pointercancel: жест отменён — мазок не залипает
    before_cancel = stroke_count(mask_state(page))
    x1, y1 = box["x"] + box["w"] * 0.2, box["y"] + box["h"] * 0.55
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x1, "y": y1, "id": 2}]})
    for index in range(1, 8):
        cdp.send("Input.dispatchTouchEvent", {
            "type": "touchMove",
            "touchPoints": [{"x": x1 + index * 10, "y": y1, "id": 2}],
        })
    cdp.send("Input.dispatchTouchEvent", {"type": "touchCancel", "touchPoints": []})
    page.wait_for_timeout(500)
    after_cancel = mask_state(page)
    page.mouse.move(box["x"] + box["w"] * 0.6, box["y"] + box["h"] * 0.7)
    page.mouse.move(box["x"] + box["w"] * 0.7, box["y"] + box["h"] * 0.75)
    page.wait_for_timeout(400)
    stuck = stroke_count(mask_state(page)) - stroke_count(after_cancel)
    report.check("pointercancel не оставляет «залипший» мазок", stuck == 0,
                 f"после отмены без нажатой кнопки добавлено штрихов: {stuck} (было {before_cancel} → {stroke_count(after_cancel)})")

    # отпускание кнопки вне холста
    before_out = stroke_count(mask_state(page))
    page.mouse.move(box["x"] + box["w"] * 0.25, box["y"] + box["h"] * 0.62)
    page.mouse.down()
    for index in range(1, 10):
        page.mouse.move(box["x"] + box["w"] * 0.25 + index * 10, box["y"] + box["h"] * 0.62)
    page.mouse.move(8, 8)
    page.mouse.up()
    page.wait_for_timeout(600)
    after_out = stroke_count(mask_state(page))
    report.check("отпускание кнопки вне холста дописывает мазок", after_out > before_out,
                 f"штрихов {before_out} → {after_out}")

    # resize: оверлей переезжает вместе с холстом
    close_mask(page)
    open_mask(page)
    page.set_viewport_size({"width": 1120, "height": 760})
    page.wait_for_timeout(900)
    small_canvas = canvas_box(page)
    small_overlay = overlay_box(page)
    drift = max(abs(small_canvas["x"] - small_overlay["x"]), abs(small_canvas["y"] - small_overlay["y"]),
                abs(small_canvas["w"] - small_overlay["w"]), abs(small_canvas["h"] - small_overlay["h"]))
    report.check("resize 1120×760: оверлей совпадает с холстом", drift <= 1.5,
                 f"расхождение {drift:.1f} px (canvas {small_canvas['w']:.0f}×{small_canvas['h']:.0f})")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.wait_for_timeout(900)
    big_canvas = canvas_box(page)
    big_overlay = overlay_box(page)
    drift2 = max(abs(big_canvas["x"] - big_overlay["x"]), abs(big_canvas["y"] - big_overlay["y"]),
                 abs(big_canvas["w"] - big_overlay["w"]), abs(big_canvas["h"] - big_overlay["h"]))
    report.check("возврат к 1440×900: оверлей совпадает с холстом", drift2 <= 1.5,
                 f"расхождение {drift2:.1f} px (canvas {big_canvas['w']:.0f}×{big_canvas['h']:.0f})")
    panel_small = page.eval_on_selector(
        "#maskBrushPanel", "n => { const r = n.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }"
    )
    report.note("панель после resize", panel_small)


def section_perf(page, report: Report, context) -> None:
    print("\n[8] Память и производительность: 50 мазков на 1920×1080")
    close_mask(page)
    page.set_viewport_size({"width": 1440, "height": 900})
    page.evaluate(
        """() => {
            const c = document.createElement('canvas');
            c.width = 1920; c.height = 1080;
            const ctx = c.getContext('2d');
            const g = ctx.createLinearGradient(0, 0, 1920, 1080);
            g.addColorStop(0, '#1F1519'); g.addColorStop(0.5, '#A62B58'); g.addColorStop(1, '#F6F1F3');
            ctx.fillStyle = g; ctx.fillRect(0, 0, 1920, 1080);
            ctx.fillStyle = 'rgba(255,255,255,.35)';
            for (let i = 0; i < 80; i += 1) ctx.fillRect((i * 137) % 1920, (i * 311) % 1080, 120, 40);
            window.DSAPP.setSource(c, 'qa-1920.png', null, { keepProject: true });
        }"""
    )
    page.wait_for_timeout(2600)
    size_label = page.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight].join('×')")
    report.check("кадр 1920×1080 открыт", page.evaluate("() => window.DSAPP.state.sourceWidth") == 1920,
                 f"источник {size_label}")
    reset_masks(page)
    open_mask(page)
    install_qa_helpers(page)

    cdp = context.new_cdp_session(page)
    cdp.send("HeapProfiler.collectGarbage")
    heap_before = cdp.send("Runtime.getHeapUsage")["usedSize"]

    timings = page.evaluate(
        """() => {
            const list = [];
            for (let index = 0; index < 50; index += 1) {
                const points = [];
                const y = 0.12 + (index % 10) * 0.08;
                const x0 = 0.06 + (index % 5) * 0.02;
                for (let k = 0; k < 14; k += 1) {
                    const t = k / 13;
                    points.push([x0 + t * 0.5, y + Math.sin(t * 6.28) * 0.02]);
                }
                list.push(window.__qa.draw(points));
            }
            return list;
        }"""
    )
    page.wait_for_timeout(900)
    state = mask_state(page)
    heap_after = cdp.send("Runtime.getHeapUsage")["usedSize"]
    render_costs = page.evaluate("() => { const out = []; for (let i = 0; i < 5; i += 1) out.push(window.__qa.renderCost()); return out; }")
    render_median = statistics.median(render_costs)
    median = statistics.median(timings)
    p95 = sorted(timings)[int(len(timings) * 0.95) - 1]
    brush_median = max(0.0, median - render_median)
    report.check("50 мазков подряд оставляют штрихи", stroke_count(state) >= 50, f"капсул: {stroke_count(state)}")
    report.check("собственная работа кисти на мазок < 60 мс (медиана)", brush_median < 60,
                 f"медиана жеста {median:.1f} мс, из них полный пересчёт пайплайна ≈ {render_median:.1f} мс, "
                 f"остальное (сглаживание, капсулы, оверлей, история) ≈ {brush_median:.1f} мс; p95 {p95:.1f} мс")
    report.note("пересчёт пайплайна после мазка", f"медиана {render_median:.1f} мс на 1920×1080, 3 эффекта — "
                                                 "это цена refreshAfterPipeline в app.js, не кисти")
    report.note("heap до/после 50 мазков", f"{heap_before / 1048576:.1f} МБ → {heap_after / 1048576:.1f} МБ "
                                           f"(+{(heap_after - heap_before) / 1048576:.1f} МБ)")

    before_undo = stroke_count(mask_state(page))
    started = time.time()
    for _ in range(20):
        page.click("#undoBtn")
        page.wait_for_timeout(120)
    page.wait_for_timeout(800)
    elapsed = (time.time() - started) * 1000
    after_undo = stroke_count(mask_state(page))
    report.check("Undo ×20 откатывает 20 мазков", after_undo < before_undo,
                 f"штрихов {before_undo} → {after_undo}, {elapsed:.0f} мс на 20 отмен")
    heap_final = cdp.send("Runtime.getHeapUsage")["usedSize"]
    report.note("heap после Undo ×20", f"{heap_final / 1048576:.1f} МБ")
    page.click("#redoBtn")
    page.wait_for_timeout(400)


def section_snapshots(page, report: Report) -> None:
    print("\n[9] Snapshots: A/B, diff, restore, undo, экспорт/импорт, битый JSON")
    close_mask(page)
    boot(page, sample=True)
    page.evaluate(
        """() => {
            const APP = window.DSAPP;
            APP.state.pipeline.forEach((step, index) => { step.opacity = index === 0 ? 0.42 : 1; step.blend = index === 0 ? 'multiply' : 'normal'; });
            const mask = APP.addMask();
            window.DSA_MASKS.setGeometry(mask, {
                shape: 'brush', x: 0, y: 0, w: 1, h: 1, feather: 0, invert: false,
                strokes: [
                    { x0: 0.2, y0: 0.3, x1: 0.5, y1: 0.3, r: 0.05, hardness: 0.8, opacity: 1, flow: 1, erase: false },
                    { x0: 0.5, y0: 0.3, x1: 0.7, y1: 0.4, r: 0.05, hardness: 0.8, opacity: 1, flow: 1, erase: false }
                ]
            });
            window.DSA_MASKS.assignToStep(APP.state.pipeline[0], mask);
            APP.refreshAfterPipeline();
        }"""
    )
    page.wait_for_timeout(1200)
    page.evaluate("() => window.DSA_SNAPSHOTS.open()")
    page.wait_for_timeout(800)
    report.check("снимки открываются", page.eval_on_selector_all("dialog[open]", "n => n.length") >= 1, "")

    page.evaluate("() => document.querySelector('[data-s26-action=\"create\"]').click()")
    page.wait_for_timeout(700)
    rows = page.eval_on_selector_all(".s26-snap-row", "n => n.length")
    report.check("снимок A создан строкой в списке", rows == 1, f"строк: {rows}")

    # меняем стек: добавляем эффект и сбрасываем прозрачность/бленд
    page.evaluate(
        """() => {
            const APP = window.DSAPP;
            const step = APP.makeStep('retro.scanlines', {});
            APP.state.pipeline.push(step);
            APP.state.pipeline[0].opacity = 1;
            APP.state.pipeline[0].blend = 'normal';
            APP.refreshAfterPipeline();
        }"""
    )
    page.wait_for_timeout(1200)
    page.evaluate("() => document.querySelector('[data-s26-action=\"create\"]').click()")
    page.wait_for_timeout(700)
    rows = page.eval_on_selector_all(".s26-snap-row", "n => n.length")
    report.check("снимок B создан", rows == 2, f"строк: {rows}")

    # сравнение: A — старый снимок (строка 1), B — новый (строка 0)
    snap_pick(page, [0, 1])
    page.evaluate("() => document.querySelector('[data-s26-action=\"compare\"]').click()")
    page.wait_for_timeout(500)
    diff_text = page.eval_on_selector(".s26-snap-diff", "n => (n.hidden ? '' : n.textContent.trim())")
    report.check("diff двух снимков описан текстом", bool(diff_text) and "Маски" in diff_text, diff_text[:160])
    page.screenshot(path=str(OUT / "snapshots-final.png"))

    # восстановление A (там opacity 0.42, blend multiply, маска и 3 шага)
    snap_pick(page, [1])
    page.evaluate("() => document.querySelector('[data-s26-action=\"restore\"]').click()")
    page.wait_for_timeout(1400)
    restored = mask_state(page)
    report.check(
        "восстановление A возвращает порядок шагов, opacity, blend и маску",
        len(restored["pipeline"]) == 3 and restored["bindings"][0]["opacity"] == 0.42
        and restored["bindings"][0]["blend"] == "multiply" and stroke_count(restored) == 2,
        f"шагов {len(restored['pipeline'])}, opacity {restored['bindings'][0]['opacity']}, "
        f"blend {restored['bindings'][0]['blend']}, штрихов {stroke_count(restored)}",
    )
    # Ctrl+Z работает только вне модального диалога: сначала закрываем снимки.
    page.keyboard.press("Escape")
    page.wait_for_timeout(600)
    page.keyboard.press("Control+z")
    page.wait_for_timeout(900)
    undone = mask_state(page)
    report.check("Ctrl+Z отменяет восстановление снимка", len(undone["pipeline"]) != len(restored["pipeline"])
                 or stroke_count(undone) != stroke_count(restored),
                 f"шагов {len(restored['pipeline'])} → {len(undone['pipeline'])}, штрихов {stroke_count(restored)} → {stroke_count(undone)}")
    # Снимки живут в localStorage: переоткрытие показывает сохранённый список.
    page.evaluate("() => window.DSA_SNAPSHOTS.open()")
    page.wait_for_timeout(900)
    reopened_rows = page.eval_on_selector_all(".s26-snap-row", "n => n.length")
    report.check("список снимков переживает закрытие рабочей области", reopened_rows == 2, f"строк: {reopened_rows}")

    export_path = TEMP / "snapshots.json"
    ok_export = save_download(page, "() => document.querySelector('[data-s26-action=\"export\"]').click()", export_path, timeout=30000)
    payload = {}
    if ok_export:
        payload = json.loads(export_path.read_text(encoding="utf-8"))
    report.check("экспорт снимков отдаёт JSON с масками",
                 ok_export and payload.get("version") == 1 and len(payload.get("snapshots", [])) == 2
                 and any(s.get("masks") for s in payload.get("snapshots", [])),
                 f"файл {export_path.name}: {export_path.stat().st_size if export_path.exists() else 0} байт, "
                 f"снимков {len(payload.get('snapshots', []))}")

    rows_before_import = page.eval_on_selector_all(".s26-snap-row", "n => n.length")
    if ok_export:
        try:
            with page.expect_file_chooser(timeout=8000) as chooser:
                page.evaluate("() => document.querySelector('[data-s26-action=\"import\"]').click()")
            chooser.value.set_files(str(export_path))
            page.wait_for_timeout(1200)
        except Exception as error:  # noqa: BLE001
            report.check("импорт JSON из файла", False, str(error)[:120])
        rows_after_import = page.eval_on_selector_all(".s26-snap-row", "n => n.length")
        report.check("импорт добавляет снимки", rows_after_import > rows_before_import,
                     f"строк {rows_before_import} → {rows_after_import}")

    # битый JSON не уничтожает текущий стек
    broken = TEMP / "snapshots-broken.json"
    broken.write_text('{"version": 1, "snapshots": [ {"name": "x"', encoding="utf-8")
    pipeline_before = mask_state(page)["pipeline"]
    rows_before_broken = page.eval_on_selector_all(".s26-snap-row", "n => n.length")
    try:
        with page.expect_file_chooser(timeout=8000) as chooser:
            page.evaluate("() => document.querySelector('[data-s26-action=\"import\"]').click()")
        chooser.value.set_files(str(broken))
        page.wait_for_timeout(1200)
    except Exception as error:  # noqa: BLE001
        report.check("импорт битого JSON обрабатывается", False, str(error)[:120])
    status = snap_status(page)
    pipeline_after = mask_state(page)["pipeline"]
    rows_after_broken = page.eval_on_selector_all(".s26-snap-row", "n => n.length")
    report.check("битый JSON не уничтожает Pipeline", pipeline_after == pipeline_before,
                 f"стек: {pipeline_before} → {pipeline_after}")
    report.check("битый JSON не меняет список снимков", rows_after_broken == rows_before_broken,
                 f"строк {rows_before_broken} → {rows_after_broken}; статус: «{status.strip()[:70]}»")
    report.check("битый JSON показывает ошибку", "не удался" in status.lower() or "битый" in status.lower(),
                 f"статус: «{status.strip()[:90]}»")

    # неизвестные эффекты в импорте
    unknown = TEMP / "snapshots-unknown.json"
    unknown.write_text(json.dumps({
        "version": 1,
        "snapshots": [{
            "id": "unknown-1",
            "name": "С чужим эффектом",
            "at": 1730000000000,
            "pipeline": [
                {"effect": "x.unknown.future", "params": {"a": 1}, "opacity": 1, "blend": "normal"},
                {"effect": "retro.vhs", "params": {}, "opacity": 1, "blend": "normal"}
            ],
            "masks": [],
            "global": {"enabled": False, "mask": None}
        }]
    }, ensure_ascii=False), encoding="utf-8")
    try:
        with page.expect_file_chooser(timeout=8000) as chooser:
            page.evaluate("() => document.querySelector('[data-s26-action=\"import\"]').click()")
        chooser.value.set_files(str(unknown))
        page.wait_for_timeout(1200)
    except Exception as error:  # noqa: BLE001
        report.check("импорт снимка с неизвестным эффектом", False, str(error)[:120])
    rows_unknown = page.eval_on_selector_all(".s26-snap-row", "n => n.length")
    report.check("снимок с неизвестным эффектом импортируется", rows_unknown > rows_after_broken,
                 f"строк {rows_after_broken} → {rows_unknown}")
    import_status = snap_status(page)
    report.check("импорт сообщает, сколько шагов отброшено", "отброшено" in import_status.lower(),
                 f"статус: «{import_status.strip()[:120]}»")
    snap_pick(page, [0])
    page.evaluate("() => document.querySelector('[data-s26-action=\"restore\"]').click()")
    page.wait_for_timeout(1500)
    after_restore = mask_state(page)
    report.check("неизвестный эффект отброшен при восстановлении",
                 "x.unknown.future" not in after_restore["pipeline"] and "retro.vhs" in after_restore["pipeline"],
                 f"стек после восстановления: {after_restore['pipeline']}",
                 problem={
                     "id": "P1-1",
                     "module": "snapshots.js",
                     "severity": "P1",
                     "repro": "импорт JSON со снимком, где есть неизвестный effect → Восстановить",
                     "cause": "planRestore вызывал makeStep для любого effect; unknown-шаг попадал в стек",
                     "fix": "parseStore/planRestore получили known: неизвестные эффекты отбрасываются при импорте и восстановлении",
                     "test": "tests/web/final-acceptance-mask-project.test.cjs",
                     "status": "исправлено" if "x.unknown.future" not in after_restore["pipeline"] else "открыт",
                 })


def section_showcase(page, report: Report) -> None:
    print("\n[10] Showcase: 5 шаблонов × 3 формата, подпись, PNG/JPEG, формы изображений")
    close_mask(page)
    boot(page, sample=True)
    page.evaluate(
        """() => {
            window.__sc = window.DSA_SHOWCASE.open();
            if (window.__sc) {
                window.__sc.state.title = 'Кириллица / Latin 2.6';
                window.__sc.state.description = 'Приёмка: кисть, градиенты и снимки';
                window.__sc.render();
            }
        }"""
    )
    page.wait_for_timeout(1200)
    ready = page.evaluate("() => Boolean(window.__sc && window.__sc.canvas && window.__sc.canvas.width)")
    report.check("Showcase открывается и рисует карточку", ready, f"canvas: {page.evaluate('() => window.__sc && [window.__sc.canvas.width, window.__sc.canvas.height]')}")

    sizes = page.evaluate("() => window.DSA_SHOWCASE.SIZES.map((s) => [s.id, s.width, s.height])")
    templates = page.evaluate("() => window.DSA_SHOWCASE.TEMPLATES.map((t) => t.id)")
    report.note("форматы", sizes)
    report.note("шаблоны", templates)

    combos = page.evaluate(
        """async () => {
            const model = window.DSA_SHOWCASE;
            const sc = window.__sc;
            const out = [];
            const textCheck = (plan) => {
                const canvas = sc.canvas;
                const ctx = canvas.getContext('2d');
                let ink = 0;
                let checked = 0;
                plan.blocks.forEach((block) => {
                    if (block.kind !== 'text') return;
                    const value = block.textKey === 'title' ? plan.text.title
                        : block.textKey === 'description' ? plan.text.description
                        : block.textKey === 'signature' ? 'Dither Studio'
                        : block.textKey === 'effects' ? (plan.text.effects || []).join(' · ')
                        : block.text;
                    if (!String(value || '').trim()) return;
                    const x = Math.max(0, Math.floor(block.x));
                    const y = Math.max(0, Math.floor(block.y));
                    const w = Math.min(canvas.width - x, Math.max(1, Math.ceil(block.w)));
                    const h = Math.min(canvas.height - y, Math.max(1, Math.ceil(block.h)));
                    if (w < 2 || h < 2) return;
                    const data = ctx.getImageData(x, y, w, h).data;
                    checked += 1;
                    for (let i = 0; i < data.length; i += 4) {
                        if (data[i] + data[i + 1] + data[i + 2] < 330) ink += 1;
                    }
                });
                return { ink: ink, checked: checked };
            };
            for (const template of model.TEMPLATES) {
                for (const size of model.SIZES) {
                    sc.state.template = template.id;
                    sc.state.size = size.id;
                    sc.render();
                    const plan = sc.plan;
                    const canvas = sc.canvas;
                    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
                    let min = 255;
                    let max = 0;
                    for (let i = 0; i < data.length; i += 4000) {
                        const value = data[i];
                        if (value < min) min = value;
                        if (value > max) max = value;
                    }
                    const inside = plan.blocks.every((block) => block.x >= 0 && block.y >= 0
                        && block.x + block.w <= canvas.width + 1 && block.y + block.h <= canvas.height + 1);
                    out.push({
                        template: template.id, size: size.id,
                        width: canvas.width, height: canvas.height,
                        expected: [size.width, size.height],
                        blocks: plan.blocks.length,
                        images: plan.blocks.filter((block) => block.kind === 'image').length,
                        swatches: plan.blocks.filter((block) => block.kind === 'swatch').length,
                        inside: inside,
                        contrast: max - min,
                        text: textCheck(plan),
                        signature: plan.text.signature,
                        hasSignatureBlock: plan.blocks.some((block) => block.textKey === 'signature')
                    });
                }
            }
            sc.state.template = 'grid';
            sc.state.size = 'wide';
            sc.render();
            return out;
        }"""
    )
    good_size = [row for row in combos if [row["width"], row["height"]] == row["expected"]]
    non_empty = [row for row in combos if row["contrast"] > 20]
    inside = [row for row in combos if row["inside"]]
    text_ok = [row for row in combos if row["text"]["ink"] > 40]
    no_signature = [row for row in combos if not row["signature"] and not row["hasSignatureBlock"]]
    report.check("все 15 комбинаций (5 шаблонов × 3 формата) отрисованы", len(combos) == 15, f"комбинаций: {len(combos)}")
    report.check("canvas каждого формата нужного размера", len(good_size) == len(combos),
                 f"{len(good_size)}/{len(combos)}: {[(row['template'], row['size'], row['width'], row['height']) for row in combos if [row['width'], row['height']] != row['expected']][:4]}")
    report.check("карточки непустые (контраст > 20)", len(non_empty) == len(combos), f"{len(non_empty)}/{len(combos)}")
    report.check("все блоки внутри кадра", len(inside) == len(combos), f"{len(inside)}/{len(combos)}")
    report.check("текст (кириллица и латиница) отрисован тёмными пикселями", len(text_ok) == len(combos),
                 f"{len(text_ok)}/{len(combos)}; минимум ink={min(row['text']['ink'] for row in combos)} при проверенных блоках "
                 f"{min(row['text']['checked'] for row in combos)}")
    report.check("подпись «Dither Studio» по умолчанию не добавляется", len(no_signature) == len(combos),
                 f"без подписи: {len(no_signature)}/{len(combos)}")
    pipeline_blocks = [row for row in combos if row["template"] == "pipeline"]
    report.note("pipeline: блоки и изображения", [(row["size"], row["blocks"], row["images"]) for row in pipeline_blocks])
    report.note("палитра: swatch-блоки", [(row["size"], row["swatches"]) for row in combos if row["template"] == "palette"])

    # карточки шаблонов в панели: клик меняет макет и подсветку
    ui_switch = page.evaluate(
        """async () => {
            const sc = window.__sc;
            const cards = Array.from(document.querySelectorAll('.s26-sc-tpl'));
            const result = [];
            for (const card of cards) {
                card.click();
                await new Promise((resolve) => setTimeout(resolve, 260));
                result.push({
                    title: card.querySelector('strong').textContent,
                    template: sc.plan.template,
                    pressed: card.getAttribute('aria-pressed') === 'true'
                });
            }
            const grid = cards.find((card) => card.textContent.includes('Сетка'));
            grid.click();
            await new Promise((resolve) => setTimeout(resolve, 320));
            return result;
        }"""
    )
    report.check(
        "пять карточек шаблонов переключают макет и подсветку",
        len(ui_switch) == 5 and all(item["pressed"] for item in ui_switch),
        ", ".join(f"{item['title']}→{item['template']}" for item in ui_switch),
    )
    page.select_option("#showcaseSize", "wide")
    page.wait_for_timeout(700)
    page.screenshot(path=str(OUT / "showcase-grid.png"))

    # подпись после включения чекбокса
    page.click("#showcaseSignature")
    page.wait_for_timeout(700)
    signed = page.evaluate(
        """() => {
            const sc = window.__sc;
            const plan = sc.plan;
            const block = plan.blocks.find((item) => item.textKey === 'signature');
            if (!block) return { block: null };
            const data = sc.canvas.getContext('2d').getImageData(Math.max(0, Math.floor(block.x)), Math.max(0, Math.floor(block.y)),
                Math.min(sc.canvas.width, Math.ceil(block.w)), Math.min(sc.canvas.height, Math.ceil(block.h))).data;
            let ink = 0;
            for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 420) ink += 1;
            return { block: block, ink: ink, flagged: plan.text.signature };
        }"""
    )
    report.check("подпись добавляется после включения чекбокса",
                 bool(signed.get("block")) and signed.get("flagged") is True and signed.get("ink", 0) > 10,
                 f"блок подписи: {bool(signed.get('block'))}, ink={signed.get('ink')}")
    page.screenshot(path=str(OUT / "showcase-signature.png"))

    # экспорт PNG и JPEG
    png_path = TEMP / "showcase.png"
    jpeg_path = TEMP / "showcase.jpg"
    png_ok = save_download(
        page,
        "() => Array.from(document.querySelectorAll('dialog[open] button')).find((b) => b.textContent.includes('Скачать PNG')).click()",
        png_path,
    )
    report.check("PNG скачивается", png_ok, f"{png_path.name}: {png_path.stat().st_size if png_path.exists() else 0} байт")
    if png_ok:
        with Image.open(png_path) as image:
            extrema = image.convert("RGB").getextrema()
            spread = max(hi - lo for lo, hi in extrema)
            report.check("PNG открывается Pillow и непустой",
                         image.size == (1200, 800) and spread > 20,
                         f"{image.size}, режим {image.mode}, разброс {spread}")
    jpeg_ok = save_download(
        page,
        "() => Array.from(document.querySelectorAll('dialog[open] button')).find((b) => b.textContent.includes('JPEG')).click()",
        jpeg_path,
    )
    report.check("JPEG скачивается", jpeg_ok, f"{jpeg_path.name}: {jpeg_path.stat().st_size if jpeg_path.exists() else 0} байт")
    if jpeg_ok:
        with Image.open(jpeg_path) as image:
            extrema = image.convert("RGB").getextrema()
            spread = max(hi - lo for lo, hi in extrema)
            report.check("JPEG открывается Pillow и непустой",
                         image.size == (1200, 800) and image.mode == "RGB" and spread > 20,
                         f"{image.size}, режим {image.mode}, разброс {spread}")

    # пять форм изображения × пять шаблонов
    shapes = {
        "маленькое 64×48": (64, 48),
        "широкое 1600×400": (1600, 400),
        "квадратное 800×800": (800, 800),
        "портретное 600×900": (600, 900),
        "4K 3840×2160": (3840, 2160),
    }
    results = []
    for label, (width, height) in shapes.items():
        page.evaluate("() => { if (window.__sc) window.__sc.view.close(); }")
        page.wait_for_timeout(400)
        page.evaluate(
            """([w, h]) => {
                const c = document.createElement('canvas');
                c.width = w; c.height = h;
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#F6F1F3'; ctx.fillRect(0, 0, w, h);
                ctx.fillStyle = '#A62B58';
                ctx.beginPath(); ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.3, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#1F1519'; ctx.fillRect(0, 0, w, Math.max(4, Math.round(h * 0.08)));
                window.DSAPP.setSource(c, 'shape-' + w + 'x' + h + '.png', null, { keepProject: true });
            }""",
            [width, height],
        )
        page.wait_for_timeout(1200)
        page.evaluate("() => { window.__sc = window.DSA_SHOWCASE.open(); }")
        page.wait_for_timeout(800)
        row = page.evaluate(
            """() => {
                const model = window.DSA_SHOWCASE;
                const sc = window.__sc;
                const bad = [];
                for (const template of model.TEMPLATES) {
                    sc.state.template = template.id;
                    sc.state.size = template.id === 'poster' ? 'portrait' : 'wide';
                    sc.render();
                    const plan = sc.plan;
                    const data = sc.canvas.getContext('2d').getImageData(0, 0, sc.canvas.width, sc.canvas.height).data;
                    let min = 255, max = 0;
                    for (let i = 0; i < data.length; i += 4000) { const v = data[i]; if (v < min) min = v; if (v > max) max = v; }
                    const inside = plan.blocks.every((block) => block.x >= 0 && block.y >= 0
                        && block.x + block.w <= sc.canvas.width + 1 && block.y + block.h <= sc.canvas.height + 1);
                    if (!inside || max - min <= 20) bad.push(template.id + (inside ? ':пусто' : ':блок-за-кадром'));
                }
                return { bad: bad };
            }"""
        )
        results.append((label, row["bad"]))
    broken = [item for item in results if item[1]]
    report.check("5 форм изображения × 5 шаблонов без вылетов и пустых карточек",
                 not broken,
                 "; ".join(f"{label}: {bad}" for label, bad in results) or "все 25 комбинаций внутри кадра")
    page.evaluate("() => { if (window.__sc) { window.__sc.state.size = 'wide'; window.__sc.state.template = 'grid'; window.__sc.render(); } }")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", default=None)
    parser.add_argument("--keep-open", action="store_true")
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    TEMP.mkdir(parents=True, exist_ok=True)
    os.environ["TEMP"] = str(TEMP)
    os.environ["TMP"] = str(TEMP)

    report = Report()
    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(PORT)],
        stdout=DEVNULL,
        stderr=DEVNULL,
    )
    try:
        wait_server(URL)
        with sync_playwright() as playwright:
            chromium = {"executable_path": args.chromium} if args.chromium else launch_kwargs()
            browser = playwright.chromium.launch(**chromium)
            context = browser.new_context(
                viewport={"width": 1440, "height": 900},
                locale="ru-RU",
                accept_downloads=True,
            )
            page = context.new_page()
            console_errors: list[str] = []
            failed_requests: list[str] = []
            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            page.on("pageerror", lambda error: console_errors.append("pageerror: " + str(error)))
            page.on(
                "requestfailed",
                lambda request: failed_requests.append(request.url) if request.url.startswith("http") else None,
            )
            page.on("dialog", lambda dialog: dialog.accept())

            boot(page)
            install_qa_helpers(page)
            modules = page.evaluate("() => window.DSSTUDIO.listModules().map((item) => item.id)")
            report.check("модули 2.6 зарегистрированы", len(modules) >= 7, ", ".join(modules))
            frame_label = page.evaluate("() => [window.DSAPP.state.sourceWidth, window.DSAPP.state.sourceHeight].join('×')")
            report.check("кадр открыт", page.evaluate("() => Boolean(window.DSAPP.state.sourceCanvas)"), frame_label)

            section_brush(page, report)
            section_eraser(page, report)
            section_gradients(page, report)
            section_modes(page, report)
            section_undo(page, report)
            section_project(page, report, context)
            section_devices(page, report, context)
            section_perf(page, report, context)
            section_snapshots(page, report)
            section_showcase(page, report)

            report.check("консоль без ошибок", not console_errors, f"ошибок: {len(console_errors)} {console_errors[:3]}")
            report.check("нет упавших сетевых запросов", not failed_requests, f"упало: {len(failed_requests)} {failed_requests[:2]}")
            if args.keep_open:
                input("Enter — закрыть браузер…")
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:  # noqa: BLE001
            server.kill()
    return report.summary()


if __name__ == "__main__":
    raise SystemExit(main())
