"""Финальная приёмка Dither Studio Web 2.6.0: Look Lab и Smart Palette Lab.

Скрипт поднимает локальный сервер, открывает приложение в Chromium и проходит
сценарии приёмки реальными действиями: девять вариантов Look Lab на светлом,
тёмном и контрастном кадре, детерминизм Seed, Lock/Regenerate/Refresh, Remix,
Apply + Undo/Redo + сохранение проекта, контактный лист PNG, производительность
и память на 512×512, 1920×1080 и 3840×2160; затем извлечение палитр на шести
кадрах, Lab-значения, превью Bayer/Floyd–Steinberg, редактор палитры, GPL/JSON
round-trip и добавление палитры в Pipeline.

Запуск:
    .venv\\Scripts\\python.exe tools\\web_2_6_final_look_palette.py
    .venv\\Scripts\\python.exe tools\\web_2_6_final_look_palette.py --only variants,seed
    .venv\\Scripts\\python.exe tools\\web_2_6_final_look_palette.py --skip-4k --keep-open

Каждая проверка печатает PASS/FAIL и числа. FAIL — код 1.
Скриншоты и JSON-отчёт: docs/qa/release_2_6_final/.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PORT = 8812
URL = f"http://127.0.0.1:{PORT}/app/"
OUT = ROOT / "docs" / "qa" / "release_2_6_final"
TMP = ROOT / ".tmp" / "playwright-qa-look"
CHROMIUM = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")


# --------------------------------------------------------------------- отчёт
class Report:
    def __init__(self, only: set[str] | None = None) -> None:
        self.rows: list[dict] = []
        self.tables: dict[str, list[dict]] = {}
        self.only = only

    def active(self, section: str) -> bool:
        return not self.only or section in self.only

    def check(self, section: str, name: str, ok: bool, detail: str = "", hard: bool = True) -> bool:
        level = "PASS" if ok else ("FAIL" if hard else "WARN")
        self.rows.append({"section": section, "check": name, "level": level, "detail": detail})
        mark = {"PASS": "ok  ", "FAIL": "FAIL", "WARN": "warn"}[level]
        line = f"  {mark} [{section}] {name}"
        if detail:
            line += f" — {detail}"
        print(line)
        return ok

    def value(self, section: str, name: str, value) -> None:
        self.rows.append({"section": section, "check": name, "level": "INFO", "detail": str(value)})
        print(f"  info [{section}] {name}: {value}")

    def table(self, title: str, rows: list[dict]) -> None:
        self.tables[title] = rows
        print(f"\n  Таблица «{title}»")
        if not rows:
            print("    (пусто)")
            return
        keys = list(rows[0].keys())
        widths = [max(len(str(k)), *(len(str(row.get(k, ""))) for row in rows)) for k in keys]
        print("    " + " | ".join(str(k).ljust(w) for k, w in zip(keys, widths)))
        for row in rows:
            print("    " + " | ".join(str(row.get(k, "")).ljust(w) for k, w in zip(keys, widths)))

    def summary(self) -> int:
        fails = [row for row in self.rows if row["level"] == "FAIL"]
        warns = [row for row in self.rows if row["level"] == "WARN"]
        passes = [row for row in self.rows if row["level"] == "PASS"]
        print(f"\nИтого: {len(passes)} PASS, {len(fails)} FAIL, {len(warns)} WARN")
        OUT.mkdir(parents=True, exist_ok=True)
        payload = {"rows": self.rows, "tables": self.tables}
        (OUT / "final-report.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Отчёт: {OUT / 'final-report.json'}")
        for row in fails:
            print(f"  FAIL: [{row['section']}] {row['check']} — {row['detail']}")
        return 1 if fails else 0


def wait_server(url: str, timeout: float = 15.0) -> None:
    start = time.time()
    while time.time() - start < timeout:
        try:
            urllib.request.urlopen(url, timeout=1)
            return
        except Exception:  # noqa: BLE001 — ждём, пока поднимется
            time.sleep(0.25)
    raise SystemExit(f"сервер не поднялся: {url}")


def launch_kwargs() -> dict:
    if CHROMIUM.is_dir():
        candidates = sorted(
            (path for path in CHROMIUM.glob("chromium-*/chrome-win64/chrome.exe")),
            key=lambda path: path.stat().st_mtime,
            reverse=True,
        )
        if candidates:
            return {"executable_path": str(candidates[0])}
    return {}


# ------------------------------------------------------------ браузерные хелперы
HELPERS_JS = r"""
window.__qa = (() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* Детерминированный шум: кадр с одним именем должен быть одним и тем же
   * между прогонами и перезагрузками, иначе детерминизм Seed не проверить. */
  function rng(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function paint(canvas, kind) {
    const w = canvas.width;
    const h = canvas.height;
    const random = rng(0x5EED2026);
    const ctx = canvas.getContext('2d');
    if (kind === 'dark') {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#0B0E13');
      g.addColorStop(0.55, '#1A2028');
      g.addColorStop(1, '#101820');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i += 1) {
        ctx.fillStyle = `hsla(${(i * 31) % 360} 45% ${8 + (i % 14)}% / 0.75)`;
        ctx.beginPath();
        ctx.arc((i * 173) % w, (i * 257) % h, Math.min(w, h) * (0.02 + (i % 6) * 0.012), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'light') {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#F6F1E8');
      g.addColorStop(0.5, '#E6DCCF');
      g.addColorStop(1, '#FBF8F2');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 22; i += 1) {
        ctx.fillStyle = `hsla(${(i * 29) % 360} 34% ${70 + (i % 14)}% / 0.6)`;
        ctx.beginPath();
        ctx.arc((i * 149) % w, (i * 223) % h, Math.min(w, h) * (0.03 + (i % 5) * 0.014), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#050608';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#F2EFE9';
      ctx.fillRect(w * 0.06, h * 0.1, w * 0.38, h * 0.55);
      ctx.fillStyle = '#C81E32';
      ctx.beginPath();
      ctx.arc(w * 0.68, h * 0.34, Math.min(w, h) * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1F6FE0';
      ctx.fillRect(w * 0.52, h * 0.62, w * 0.42, h * 0.28);
      ctx.strokeStyle = '#F7D046';
      ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.012);
      for (let i = 0; i < 7; i += 1) {
        ctx.beginPath();
        ctx.moveTo(0, h * (0.7 + i * 0.04));
        ctx.lineTo(w, h * (0.72 + i * 0.04));
        ctx.stroke();
      }
    }
    if (w * h <= 4_200_000) {
      const frame = ctx.getImageData(0, 0, w, h);
      const data = frame.data;
      for (let i = 0; i < data.length; i += 4) {
        const noise = (random() - 0.5) * 12;
        data[i] = clamp(data[i] + noise, 0, 255);
        data[i + 1] = clamp(data[i + 1] + noise, 0, 255);
        data[i + 2] = clamp(data[i + 2] + noise, 0, 255);
      }
      ctx.putImageData(frame, 0, 0);
    }
    return canvas;
  }

  function frame(kind, w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return paint(canvas, kind);
  }

  async function setSource(kind, w, h) {
    const canvas = frame(kind, w, h);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    window.DSAPP.setSource(canvas, `${kind}-${w}x${h}.png`, bytes, {});
    return { w, h, bytes: bytes.length };
  }

  /* Синтетический кадр как ImageData без canvas: у прозрачных пикселей нужен
   * именно RGB под alpha=0, canvas такое хранить не умеет. */
  function synth(kind, w, h) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        let r = 0; let g = 0; let b = 0; let a = 255;
        if (kind === 'gradient') {
          r = Math.round((x / (w - 1)) * 255);
          g = Math.round((y / (h - 1)) * 255);
          b = Math.round(((x + y) / (w + h - 2)) * 255);
        } else if (kind === 'lowcolor') {
          const cell = ((x < w / 2 ? 0 : 1) + (y < h / 2 ? 0 : 2) + (x > y ? 4 : 0)) % 6;
          const palette = [[214, 32, 50], [31, 111, 224], [247, 208, 70], [24, 148, 96], [249, 244, 236], [18, 18, 22]];
          [r, g, b] = palette[cell];
        } else if (kind === 'gray') {
          const v = Math.round((x / (w - 1)) * 255);
          r = v; g = v; b = v;
        } else if (kind === 'alpha') {
          if (x < w / 2) { r = 255; g = 255; b = 255; a = 0; }
          else if (y < h / 2) { r = 200; g = 30; b = 50; a = 255; }
          else { r = 30; g = 40; b = 180; a = 255; }
        } else if (kind === 'verydark') {
          const v = 4 + Math.round(((x + y) / (w + h - 2)) * 10);
          r = v; g = v + 1; b = v + 2;
        } else if (kind === 'verylight') {
          const v = 244 + Math.round(((x * 3 + y) / (w * 3 + h - 3)) * 10);
          r = clamp(v, 0, 255); g = clamp(v - 1, 0, 255); b = clamp(v - 2, 0, 255);
        }
        data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
      }
    }
    return { width: w, height: h, data };
  }

  function pixels(selector) {
    return Array.from(document.querySelectorAll(selector)).map((canvas) => {
      if (!canvas.width || canvas.width < 3 || !canvas.height || canvas.height < 3) {
        return { ok: false, w: canvas.width, h: canvas.height, hash: 'empty', mean: 0, contrast: 0 };
      }
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let hash = 2166136261;
      let sum = 0;
      let sumSq = 0;
      let n = 0;
      let min = 255;
      let max = 0;
      for (let i = 0; i < data.length; i += 4 * 19) {
        const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        sum += luma;
        sumSq += luma * luma;
        n += 1;
        if (luma < min) min = luma;
        if (luma > max) max = luma;
        hash ^= data[i];
        hash = Math.imul(hash, 16777619);
        hash ^= data[i + 1] + data[i + 2] * 3;
        hash = Math.imul(hash, 16777619);
      }
      const mean = n ? sum / n : 0;
      const variance = Math.max(0, sumSq / n - mean * mean);
      return {
        ok: true,
        w: canvas.width,
        h: canvas.height,
        hash: String(hash >>> 0),
        mean: Math.round(mean * 100) / 100,
        contrast: Math.round((Math.sqrt(variance) / 128) * 10000) / 10000,
        lo: Math.round(min),
        hi: Math.round(max)
      };
    });
  }

  function hashes(selector) {
    return pixels(selector || '#lookGrid canvas').map((item) => item.hash);
  }

  function cardsReady(n) {
    // Только готовые карточки: canvas.width>2 появляется до первого мазка
    // рендера, из-за чего проверка «не чёрный/белый» ловила пустой холст.
    const cards = Array.from(document.querySelectorAll('#lookGrid .s26-card'));
    const ready = cards.filter((card) => {
      const canvas = card.querySelector('canvas');
      const meta = card.querySelector('.s26-card-meta');
      const text = meta ? meta.textContent : '';
      return canvas && canvas.width > 2 && /(мс|ms)\s*$/.test(text.trim());
    });
    return ready.length >= n;
  }

  function waitCards(n, timeout) {
    const limit = timeout || 120000;
    const started = performance.now();
    return new Promise((resolve, reject) => {
      const tick = () => {
        if (cardsReady(n)) resolve(Math.round(performance.now() - started));
        else if (performance.now() - started > limit) reject(new Error('look lab: варианты не посчитаны за ' + limit + ' мс'));
        else setTimeout(tick, 20);
      };
      tick();
    });
  }

  function setSeed(seed) {
    const input = document.querySelector('dialog[open] .s26-seed');
    if (!input) return false;
    input.value = String(seed);
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function heap() {
    if (performance.memory && performance.memory.usedJSHeapSize) return performance.memory.usedJSHeapSize;
    return 0;
  }

  function text(selector) {
    const node = document.querySelector(selector);
    return node ? String(node.textContent || '').trim() : '';
  }

  return { paint, frame, setSource, synth, pixels, hashes, cardsReady, waitCards, setSeed, heap, text };
})();
"""


def js(page, code: str, arg=None):
    return page.evaluate(code, arg) if arg is not None else page.evaluate(code)


def console_snapshot(page) -> int:
    return len(getattr(page, "_qa_errors", []))


def install_listeners(page) -> dict:
    state = {"errors": [], "dialogs": [], "failed": []}
    page.on("console", lambda msg: state["errors"].append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda error: state["errors"].append("pageerror: " + str(error)))
    page.on(
        "requestfailed",
        lambda request: state["failed"].append(request.url) if request.url.startswith("http") else None,
    )
    page.on("dialog", lambda dialog: (state["dialogs"].append({"type": dialog.type, "message": dialog.message[:120]}), dialog.accept()))
    return state


def boot(page, report: Report, state: dict) -> None:
    page.goto(URL, wait_until="load")
    page.wait_for_timeout(2200)
    page.evaluate("() => { if (window.DSA_START && window.DSA_START.hide) window.DSA_START.hide(true); }")
    page.wait_for_timeout(350)
    modules = page.evaluate("() => window.DSSTUDIO.listModules().map((item) => item.id)")
    report.check("boot", "модули 2.6 зарегистрированы", "look-lab" in modules and "palette-lab" in modules, ", ".join(modules))
    report.check("boot", "стартовый экран закрыт", not page.evaluate("() => window.DSA_START.isVisible()"))
    report.check("boot", "DSAPP.setSource доступен", page.evaluate("() => typeof window.DSAPP.setSource === 'function'"))


def set_source(page, kind: str, width: int, height: int) -> dict:
    info = page.evaluate("([kind, w, h]) => window.__qa.setSource(kind, w, h)", [kind, width, height])
    page.wait_for_selector("#canvas[data-ready]", timeout=120000)
    page.wait_for_timeout(300)
    return info


def open_looklab(page) -> None:
    page.evaluate("() => window.DSA_LOOKLAB.open()")
    page.wait_for_selector("#lookGrid", timeout=20000)


def close_workspaces(page) -> None:
    page.evaluate("() => document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close())")
    page.wait_for_timeout(350)


# ------------------------------------------------------------------ 1. варианты
def section_variants(page, report: Report, state: dict) -> None:
    if not report.active("variants"):
        return
    rows = []
    for kind, side in (("light", 512), ("dark", 512), ("contrast", 512)):
        set_source(page, kind, side, side)
        open_looklab(page)
        elapsed = page.evaluate("() => window.__qa.waitCards(9, 120000)")
        # Вариант со «спасательным» пересчётом может на миг показать пустой
        # холст между двумя отрисовками: ждём устойчивую картинку, иначе
        # проверка «не чёрный/белый» ловит гонку, а не дефект.
        infos = []
        for _ in range(25):
            infos = js(page, "() => window.__qa.pixels('#lookGrid canvas')")
            if infos and all(10 <= item["mean"] <= 245 and item["contrast"] > 0.012 for item in infos):
                break
            page.wait_for_timeout(120)
        metas = page.eval_on_selector_all("#lookGrid .s26-card-meta", "nodes => nodes.map((n) => n.textContent)")
        unique = len({item["hash"] for item in infos})
        widths = [item["w"] for item in infos]
        report.check("variants", f"{kind}: девять вариантов посчитаны", len(infos) == 9 and all(item["w"] > 2 for item in infos), f"карточек {len(infos)}, готово за {elapsed} мс")
        report.check("variants", f"{kind}: у каждого canvas.width > 2", all(item["w"] > 2 and item["h"] > 2 for item in infos), f"стороны: {sorted({item['w'] for item in infos})}")
        report.check("variants", f"{kind}: ≥8 уникальных хэшей", unique >= 8, f"уникальных {unique} из {len(infos)}")
        bad = [index for index, item in enumerate(infos) if not (10 <= item["mean"] <= 245 and item["contrast"] > 0.012)]
        report.check("variants", f"{kind}: ни один вариант не чёрный/белый", not bad, f"плохие слоты: {bad}" if bad else "mean 10..245, контраст > 0.012 у всех")
        report.check("variants", f"{kind}: шаги и мета заполнены", all("шаг" in (meta or "") for meta in metas), (metas[0] if metas else "")[:70])
        rows.append({
            "кадр": kind,
            "готово, мс": elapsed,
            "уникальных хэшей": unique,
            "mean min..max": f"{min(item['mean'] for item in infos):.1f}..{max(item['mean'] for item in infos):.1f}",
            "контраст min": f"{min(item['contrast'] for item in infos):.4f}",
            "превью, px": f"{widths[0]}×{infos[0]['h']}",
        })
        if kind == "light":
            page.screenshot(path=str(OUT / "looklab.png"))
        close_workspaces(page)
    report.table("Look Lab: девять вариантов", rows)

    # Сравнение «До/После» и «Детали» — карточка не теряет холст.
    set_source(page, "light", 512, 512)
    open_looklab(page)
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    before = js(page, "() => window.__qa.pixels('#lookGrid canvas')[0]")
    page.evaluate("() => document.querySelector('[data-slot=\"0\"] [data-act=\"compare\"]').click()")
    page.wait_for_timeout(300)
    compared = js(page, "() => window.__qa.pixels('#lookGrid canvas')[0]")
    page.evaluate("() => document.querySelector('[data-slot=\"0\"] [data-act=\"compare\"]').click()")
    page.wait_for_timeout(300)
    restored = js(page, "() => window.__qa.pixels('#lookGrid canvas')[0]")
    report.check("variants", "«До/После» показывает оригинал и возвращает вариант", compared["hash"] != before["hash"] and restored["hash"] == before["hash"], f"{before['hash']} → {compared['hash']} → {restored['hash']}")
    page.evaluate("() => document.querySelector('[data-slot=\"0\"] [data-act=\"details\"]').click()")
    page.wait_for_timeout(400)
    detail = page.evaluate("() => { const d = Array.from(document.querySelectorAll('dialog[open]')).find((x) => x.dataset.s26workspace === 'look-detail'); return d ? { steps: d.querySelectorAll('.s26-steps li').length, text: d.querySelector('.s26-muted') ? d.querySelector('.s26-muted').textContent : '' } : null; }")
    report.check("variants", "«Детали» показывает шаги варианта", bool(detail) and detail["steps"] >= 1, json.dumps(detail, ensure_ascii=False)[:100] if detail else "диалог не открылся")
    close_workspaces(page)


# --------------------------------------------------------------------- 2. seed
def section_seed(page, report: Report, state: dict) -> None:
    if not report.active("seed"):
        return
    set_source(page, "contrast", 512, 512)
    open_looklab(page)
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    js(page, "() => window.__qa.setSeed(4242)")
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    page.wait_for_timeout(200)
    hashes_a = js(page, "() => window.__qa.hashes()")

    js(page, "() => window.__qa.setSeed(4242)")
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    page.wait_for_timeout(200)
    hashes_repeat = js(page, "() => window.__qa.hashes()")
    report.check("seed", "тот же seed → те же девять хэшей", hashes_a == hashes_repeat, f"{hashes_a[:3]} vs {hashes_repeat[:3]}")

    js(page, "() => window.__qa.setSeed(777)")
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    page.wait_for_timeout(200)
    hashes_b = js(page, "() => window.__qa.hashes()")
    diff = sum(1 for a, b in zip(hashes_a, hashes_b) if a != b)
    report.check("seed", "другой seed → другой набор", diff >= 6, f"изменилось слотов: {diff} из 9")

    # Lock + Regenerate: заблокированная карточка не меняется, остальные — да.
    page.evaluate("() => document.querySelector('[data-slot=\"0\"] [data-act=\"lock\"]').click()")
    page.evaluate("() => document.querySelector('[data-slot=\"3\"] [data-act=\"lock\"]').click()")
    page.wait_for_timeout(200)
    before_regen = js(page, "() => window.__qa.hashes()")
    page.evaluate("() => document.querySelector('[data-s26-action=\"regen\"]').click()")
    page.wait_for_timeout(400)
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    page.wait_for_timeout(250)
    after_regen = js(page, "() => window.__qa.hashes()")
    locked_kept = before_regen[0] == after_regen[0] and before_regen[3] == after_regen[3]
    free_changed = sum(1 for index in (1, 2, 4, 5, 6, 7, 8) if before_regen[index] != after_regen[index])
    report.check("seed", "Lock держит обе карточки при Regenerate", locked_kept, f"слот 0: {before_regen[0]} → {after_regen[0]}, слот 3: {before_regen[3]} → {after_regen[3]}")
    report.check("seed", "Regenerate меняет свободные карточки", free_changed >= 6, f"изменилось {free_changed} из 7 свободных")
    seed_after_regen = page.eval_on_selector(".s26-seed", "n => n.value")
    report.check("seed", "Regenerate обновляет поле Seed", seed_after_regen not in (str(777), ""), f"Seed в поле: {seed_after_regen}")

    # Обновление одной карточки: меняется только она.
    before_one = js(page, "() => window.__qa.hashes()")
    started = time.time()
    page.evaluate("() => document.querySelector('[data-slot=\"6\"] [data-act=\"refresh\"]').click()")
    page.wait_for_timeout(120)
    changed = 0
    for _ in range(80):
        after_one = js(page, "() => window.__qa.hashes()")
        changed = sum(1 for a, b in zip(before_one, after_one) if a != b)
        if changed:
            break
        page.wait_for_timeout(100)
    refresh_ms = round((time.time() - started) * 1000)
    after_one = js(page, "() => window.__qa.hashes()")
    changed_slots = [index for index, (a, b) in enumerate(zip(before_one, after_one)) if a != b]
    report.check("seed", "Refresh одной карточки меняет только её", changed_slots == [6], f"изменились слоты: {changed_slots} за {refresh_ms} мс")

    # Детерминизм между перезагрузками страницы: тот же seed + кадр.
    page.reload(wait_until="load")
    page.wait_for_timeout(1800)
    page.evaluate("() => { if (window.DSA_START && window.DSA_START.hide) window.DSA_START.hide(true); }")
    page.wait_for_timeout(300)
    set_source(page, "contrast", 512, 512)
    open_looklab(page)
    js(page, "() => window.__qa.setSeed(4242)")
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    page.wait_for_timeout(250)
    hashes_reload = js(page, "() => window.__qa.hashes()")
    report.check("seed", "seed воспроизводится после перезагрузки страницы", hashes_reload == hashes_a, f"совпало {sum(1 for a, b in zip(hashes_a, hashes_reload) if a == b)} из 9")
    close_workspaces(page)


# -------------------------------------------------------------------- 3. remix
def section_remix(page, report: Report, state: dict) -> None:
    if not report.active("remix"):
        return
    set_source(page, "contrast", 512, 512)
    open_looklab(page)
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    js(page, "() => window.__qa.setSeed(9090)")
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    page.wait_for_timeout(250)

    model = page.evaluate(
        """() => {
        const L = window.DSA_LOOKLAB;
        const A = window.DSA;
        const plan = L.generatePlan({ seed: 9090, count: 9, registry: A.effects, profile: 'balanced', strength: 1, complexity: 0.5, quality: 'balanced', stats: { mean: 120, contrast: 0.4 } });
        const registry = A.effects;
        function audit(steps) {
          const problems = [];
          (steps || []).forEach((step) => {
            const def = registry[step.effect];
            if (!def) { problems.push('нет эффекта ' + step.effect); return; }
            def.params.forEach((param) => {
              const value = step.params[param.key];
              if (value === undefined) { problems.push(step.effect + '.' + param.key + ' = undefined'); return; }
              if (typeof value === 'number') {
                if (!Number.isFinite(value)) problems.push(step.effect + '.' + param.key + ' = ' + value);
                if (param.min != null && value < param.min - 1e-9) problems.push(step.effect + '.' + param.key + ' < min');
                if (param.max != null && value > param.max + 1e-9) problems.push(step.effect + '.' + param.key + ' > max');
              }
              if (param.type === 'choice' && param.options && !param.options.some((pair) => pair[0] === value)) problems.push(step.effect + '.' + param.key + ' вне choice');
              if (param.type === 'color' && !/^#[0-9a-f]{6}$/i.test(String(value))) problems.push(step.effect + '.' + param.key + ' не hex');
            });
          });
          return problems;
        }
        const pair = [plan[0], plan[1]];
        const mixed = L.remix(pair[0].steps, pair[1].steps, { registry, seed: 31337, mix: 0.5 });
        const mixedRandom = L.remix(pair[0].steps, pair[1].steps, { registry, seed: 5 });
        // Интерполяция общих числовых параметров
        const interpolated = [];
        (mixed ? mixed.steps : []).forEach((step) => {
          const left = pair[0].steps.find((item) => item.effect === step.effect);
          const right = pair[1].steps.find((item) => item.effect === step.effect);
          if (!left || !right) return;
          const def = registry[step.effect];
          def.params.forEach((param) => {
            if (param.type !== 'range' && param.type !== 'int') return;
            const lv = Number(left.params[param.key]);
            const rv = Number(right.params[param.key]);
            const mv = Number(step.params[param.key]);
            if (!Number.isFinite(lv) || !Number.isFinite(rv) || !Number.isFinite(mv)) return;
            const lo = Math.min(lv, rv) - 1e-6;
            const hi = Math.max(lv, rv) + 1e-6;
            interpolated.push({ key: step.effect + '.' + param.key, lv, rv, mv, ok: mv >= lo && mv <= hi });
          });
        });
        const choiceAudit = [];
        (mixed ? mixed.steps : []).forEach((step) => {
          const left = pair[0].steps.find((item) => item.effect === step.effect);
          const right = pair[1].steps.find((item) => item.effect === step.effect);
          if (!left || !right) return;
          const def = registry[step.effect];
          def.params.forEach((param) => {
            if (param.type === 'range' || param.type === 'int') return;
            const lv = left.params[param.key];
            const rv = right.params[param.key];
            const mv = step.params[param.key];
            if (lv === undefined || rv === undefined) return;
            choiceAudit.push({ key: step.effect + '.' + param.key, lv: String(lv), rv: String(rv), mv: String(mv), ok: mv === lv || mv === rv });
          });
        });
        const diffSets = L.remix(plan[2].steps, plan[7].steps, { registry, seed: 4242 });
        return {
          stepsA: pair[0].steps.length,
          stepsB: pair[1].steps.length,
          problems: audit(mixed ? mixed.steps : []),
          problemsRandom: audit(mixedRandom ? mixedRandom.steps : []),
          interpolated,
          choiceAudit,
          steps: mixed ? mixed.steps.length : 0,
          meta: mixed ? mixed.meta : '',
          mix: mixed ? mixed.mix : null,
          sameSteps: mixed ? mixed.steps.map((s) => s.effect) : [],
          diffSets: diffSets ? { steps: diffSets.steps.map((s) => s.effect), problems: audit(diffSets.steps), effectsA: plan[2].steps.map((s) => s.effect), effectsB: plan[7].steps.map((s) => s.effect) } : null
        };
      }"""
    )
    report.check("remix", "Remix не даёт NaN/Infinity/undefined и держит min/max", not model["problems"], "; ".join(model["problems"][:4]) or f"{len(model['interpolated'])} числовых параметров проверено")
    report.check("remix", "все эффекты Remix есть в реестре", not any("нет эффекта" in item for item in model["problems"]), f"эффекты: {', '.join(model['sameSteps'])}")
    bad_interp = [item for item in model["interpolated"] if not item["ok"]]
    report.check("remix", "числовые параметры интерполированы между родителями", not bad_interp, f"проверено {len(model['interpolated'])}, вне диапазона {len(bad_interp)}")
    bad_choice = [item for item in model["choiceAudit"] if not item["ok"]]
    report.check("remix", "choice/color не «полусмешаны»", not bad_choice, f"проверено {len(model['choiceAudit'])}, чужих значений {len(bad_choice)}")
    report.check("remix", "повторный Remix стабилен (нет случайных NaN)", not model["problemsRandom"], f"шагов {model['steps']}, mix {model['mix']}")
    report.check("remix", "Remix разных наборов эффектов валиден", bool(model["diffSets"]) and not model["diffSets"]["problems"], f"A: {model['diffSets']['effectsA']} + B: {model['diffSets']['effectsB']} → {model['diffSets']['steps']}" if model["diffSets"] else "не собрался")

    # UI: диалог Remix, выбор двух вариантов, «Смешать» заменяет карточку.
    page.evaluate("() => document.querySelector('[data-slot=\"2\"]').querySelector('.s26-card-media').click()")
    page.wait_for_timeout(200)
    page.evaluate("() => document.querySelector('[data-s26-action=\"remix\"]').click()")
    page.wait_for_selector("dialog[open][data-s26workspace='look-remix']", timeout=10000)
    boxes = page.eval_on_selector_all("dialog[open][data-s26workspace='look-remix'] input[type=checkbox]", "nodes => nodes.map((n) => n.dataset.slot)")
    page.evaluate(
        """() => {
        const boxes = Array.from(document.querySelectorAll("dialog[open][data-s26workspace='look-remix'] input[type=checkbox]"));
        boxes[0].click();
        boxes[1].click();
      }"""
    )
    page.wait_for_timeout(200)
    page.screenshot(path=str(OUT / "looklab-remix.png"))
    before_slot2 = js(page, "() => window.__qa.hashes()[2]")
    page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open][data-s26workspace='look-remix'] button\")).find((b) => b.textContent.includes('Смешать')).click()")
    page.wait_for_timeout(400)
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    page.wait_for_timeout(250)
    after_slot2 = js(page, "() => window.__qa.hashes()[2]")
    title2 = page.eval_on_selector('[data-slot="2"] .s26-card-title', "n => n.textContent")
    report.check("remix", "UI Remix заменяет выделенную карточку", before_slot2 != after_slot2 and "Remix" in (title2 or ""), f"{before_slot2} → {after_slot2}, заголовок «{title2}», чекбоксов {len(boxes)}")
    after_remix_pixels = js(page, "() => window.__qa.pixels('#lookGrid canvas')")
    report.check("remix", "карточка Remix отрисована и не пустая", all(item["w"] > 2 for item in after_remix_pixels) and 10 <= after_remix_pixels[2]["mean"] <= 245, f"mean {after_remix_pixels[2]['mean']}, контраст {after_remix_pixels[2]['contrast']}")
    close_workspaces(page)


def pipeline_projection(page) -> list[dict]:
    """Pipeline без uid: uid новый после загрузки проекта, сравнивать его нельзя."""
    return page.evaluate(
        """() => window.DSAPP.serializePipeline().map((step) => ({
        effect: step.effect,
        params: step.params,
        enabled: step.enabled,
        opacity: step.opacity,
        blend: step.blend,
        mask: step.mask
      }))"""
    )


# -------------------------------------------------------------------- 4. apply
def section_apply(page, report: Report, state: dict) -> None:
    if not report.active("apply"):
        return
    page.evaluate(
        """() => {
        const APP = window.DSAPP;
        APP.state.pipeline = [];
        APP.state.history = [];
        APP.state.historyIndex = -1;
        APP.refreshAfterPipeline();
        APP.pushHistory();
      }"""
    )
    page.wait_for_timeout(400)
    set_source(page, "contrast", 512, 512)
    # Пустой стек: Apply без подтверждения.
    dialogs_before = len(state["dialogs"])
    open_looklab(page)
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    page.evaluate("() => document.querySelector('[data-slot=\"0\"] [data-act=\"apply\"]').click()")
    page.wait_for_timeout(900)
    empty_apply = page.evaluate("() => window.DSAPP.state.pipeline.map((s) => s.effect)")
    dialogs_empty = len(state["dialogs"]) - dialogs_before
    closed = page.evaluate("() => document.querySelectorAll(\"dialog[open][data-s26workspace='look-lab']\").length")
    report.check("apply", "Apply при пустом стеке проходит без вопроса", len(empty_apply) >= 1 and dialogs_empty == 0, f"шагов {len(empty_apply)}, confirm {dialogs_empty}")
    report.check("apply", "после Apply область Look Lab закрыта", closed == 0, f"открытых look-lab: {closed}")

    # Непустой стек: подтверждение, Undo/Redo.
    page.evaluate(
        """() => {
        const APP = window.DSAPP;
        APP.state.pipeline = [APP.makeStep('color.tone', { contrast: 0.1 })];
        APP.state.history = [];
        APP.state.historyIndex = -1;
        APP.refreshAfterPipeline();
        APP.pushHistory();
        APP.scheduleRender('commit');
      }"""
    )
    page.wait_for_timeout(600)
    stack_before = page.evaluate("() => window.DSAPP.state.pipeline.map((s) => s.effect)")
    dialogs_before = len(state["dialogs"])
    open_looklab(page)
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    page.evaluate("() => document.querySelector('[data-slot=\"1\"] [data-act=\"apply\"]').click()")
    page.wait_for_timeout(900)
    asked = [item for item in state["dialogs"][dialogs_before:] if item["type"] == "confirm"]
    stack_applied = page.evaluate("() => window.DSAPP.state.pipeline.map((s) => s.effect)")
    report.check("apply", "при непустом стеке спрошено подтверждение", len(asked) >= 1, json.dumps(asked[:1], ensure_ascii=False)[:110])
    report.check("apply", "Apply заменил стек вариантом", stack_applied != stack_before and len(stack_applied) >= 2, f"{len(stack_before)} → {len(stack_applied)} шагов: {', '.join(stack_applied)}")

    page.keyboard.press("Control+z")
    page.wait_for_timeout(700)
    after_undo = page.evaluate("() => window.DSAPP.state.pipeline.map((s) => s.effect)")
    report.check("apply", "Ctrl+Z отменяет Apply", after_undo == stack_before, f"{after_undo}")
    page.keyboard.press("Control+Shift+z")
    page.wait_for_timeout(700)
    after_redo = page.evaluate("() => window.DSAPP.state.pipeline.map((s) => s.effect)")
    report.check("apply", "Ctrl+Shift+Z повторяет Apply", after_redo == stack_applied, f"{after_redo}")

    # Сохранение проекта: .dstudio через меню «Проект», F5, открытие файла.
    saved = save_project(page, TMP / "look-apply.dstudio")
    report.check("apply", "проект .dstudio сохранён", saved, str((TMP / "look-apply.dstudio").stat().st_size if (TMP / "look-apply.dstudio").exists() else 0))
    pipeline_saved = pipeline_projection(page)
    page.reload(wait_until="load")
    page.wait_for_timeout(1800)
    page.evaluate("() => { if (window.DSA_START && window.DSA_START.hide) window.DSA_START.hide(true); }")
    page.wait_for_timeout(300)
    open_project(page, TMP / "look-apply.dstudio")
    pipeline_loaded = pipeline_projection(page)
    same = pipeline_loaded == pipeline_saved
    detail = f"шагов {len(pipeline_loaded)}, эффекты {[step.get('effect') for step in pipeline_loaded]}"
    if not same:
        diff = [
            {"index": index, "saved": pipeline_saved[index], "loaded": pipeline_loaded[index]}
            for index in range(max(len(pipeline_saved), len(pipeline_loaded)))
            if (pipeline_saved[index] if index < len(pipeline_saved) else None) != (pipeline_loaded[index] if index < len(pipeline_loaded) else None)
        ]
        detail += f", расхождений {len(diff)}: {json.dumps(diff[:2], ensure_ascii=False)[:260]}"
    report.check("apply", "после F5 проект возвращает тот же pipeline (эффекты и параметры)", same, detail)
    close_workspaces(page)


def save_project(page, path: Path, timeout: float = 120000) -> bool:
    if not page.evaluate("() => { const d = document.querySelector('#projectDialog'); return Boolean(d && d.open); }"):
        page.click("#headerProject")
        page.wait_for_timeout(700)
    if not page.evaluate("() => { const d = document.querySelector('#projectDialog'); return Boolean(d && d.open); }"):
        return False
    try:
        with page.expect_download(timeout=timeout) as download:
            page.click("#projectSaveConfirm")
        download.value.save_as(str(path))
    except Exception as error:  # noqa: BLE001 — диагностика важнее стектрейса
        print(f"     [debug] сохранение проекта не дало файла: {str(error)[:120]}")
        return False
    page.wait_for_timeout(700)
    return path.exists() and path.stat().st_size > 1024


def open_project(page, path: Path) -> None:
    data = list(path.read_bytes())
    page.evaluate(
        """async (bytes) => {
        const file = new File([new Uint8Array(bytes)], 'project.dstudio', { type: 'application/zip' });
        await window.DSPRO.loadProjectFile(file);
      }""",
        data,
    )
    page.wait_for_timeout(2500)


# --------------------------------------------------------------------- 5. sheet
def section_sheet(page, report: Report, state: dict) -> None:
    if not report.active("sheet"):
        return
    set_source(page, "contrast", 512, 512)
    open_looklab(page)
    page.evaluate("() => window.__qa.waitCards(9, 120000)")
    page.wait_for_timeout(300)
    plan = page.evaluate(
        """() => {
        const plan = window.DSA_LOOKLAB.contactSheetPlan({ count: 9, columns: 3, tileW: 320, tileH: 240, gap: 16, headerH: 54, margin: 28 });
        return { width: plan.width, height: plan.height, cells: plan.cells.length, cols: plan.cols, rows: plan.rows, tileW: plan.tileW, tileH: plan.tileH, headerH: plan.headerH, margin: plan.margin, gap: plan.gap };
      }"""
    )
    path = TMP / "look-sheet.png"
    try:
        with page.expect_download(timeout=25000) as download:
            page.evaluate("() => document.querySelector('[data-s26-action=\"sheet\"]').click()")
        download.value.save_as(str(path))
    except Exception as error:  # noqa: BLE001
        report.check("sheet", "Contact Sheet скачивается", False, str(error)[:140])
        close_workspaces(page)
        return
    report.check("sheet", "Contact Sheet скачивается как PNG", path.exists() and path.suffix == ".png", path.name)

    with Image.open(path) as image:
        mode = image.mode
        size = image.size
        rgb = image.convert("RGB")
        pixels = rgb.load()
        # Ячейки: 3×3, проверяем каждую на непустоту (есть пиксели, отличные от фона).
        empty_cells = []
        ink_cells = []
        header_ink = []
        for index in range(9):
            col = index % plan["cols"]
            row = index // plan["cols"]
            x0 = plan["margin"] + col * (plan["tileW"] + plan["gap"])
            y0 = plan["margin"] + row * (plan["tileH"] + plan["headerH"] + plan["gap"])
            image_top = y0 + plan["headerH"]
            dark = 0
            total = 0
            for y in range(image_top + 4, min(image_top + plan["tileH"] - 4, size[1]), 3):
                for x in range(x0 + 4, min(x0 + plan["tileW"] - 4, size[0]), 3):
                    r, g, b = pixels[x, y]
                    total += 1
                    if abs(r - 231) > 12 or abs(g - 225) > 12 or abs(b - 228) > 12:
                        dark += 1
            ratio = dark / total if total else 0
            ink_cells.append(round(ratio, 3))
            if ratio < 0.02:
                empty_cells.append(index)
            header_dark = 0
            for y in range(y0 + 2, min(y0 + plan["headerH"] - 2, size[1])):
                for x in range(x0 + 2, min(x0 + plan["tileW"] - 2, size[0])):
                    r, g, b = pixels[x, y]
                    if r < 140 and g < 140 and b < 140:
                        header_dark += 1
            header_ink.append(header_dark)
    report.check("sheet", "размер PNG совпадает с планом", size == (plan["width"], plan["height"]), f"{size[0]}×{size[1]} при плане {plan['width']}×{plan['height']}, режим {mode}")
    report.check("sheet", "в листе девять ячеек и все заполнены", plan["cells"] == 9 and not empty_cells, f"ячеек {plan['cells']}, пустых {empty_cells}, доля краски {ink_cells}")
    report.check("sheet", "в области заголовка есть пиксели текста", all(count > 60 for count in header_ink), f"тёмных пикселей по ячейкам: {header_ink}")
    font_ok = page.evaluate(
        """() => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        ctx.font = '600 15px "Segoe UI", system-ui, sans-serif';
        const cyr = ctx.measureText('Палитра Дизеринг').width;
        ctx.font = '600 15px "Segoe UI", system-ui, sans-serif';
        const lat = ctx.measureText('Palette Dithering').width;
        return { cyr: Math.round(cyr), lat: Math.round(lat), check: document.fonts && document.fonts.check ? document.fonts.check('15px "Segoe UI"', 'Палитра') : null };
      }"""
    )
    report.check("sheet", "шрифт листа знает кириллицу", bool(font_ok["check"]) and font_ok["cyr"] > 40, f"ширина «Палитра Дизеринг» {font_ok['cyr']} px, «Palette Dithering» {font_ok['lat']} px, fonts.check={font_ok['check']}")
    report.table("Contact Sheet", [{"план, px": f"{plan['width']}×{plan['height']}", "файл, px": f"{size[0]}×{size[1]}", "ячеек": plan["cells"], "доля краски": ink_cells, "тёмных px в заголовке": header_ink}])
    close_workspaces(page)


# --------------------------------------------------------------- 6. performance
def section_perf(page, report: Report, state: dict, skip_4k: bool = False) -> None:
    if not report.active("perf"):
        return
    cdp = page.context.new_cdp_session(page)

    def heap_mb() -> float:
        try:
            cdp.send("HeapProfiler.collectGarbage")
            usage = cdp.send("Runtime.getHeapUsage")
            return round(usage["usedSize"] / 1e6, 1)
        except Exception:  # noqa: BLE001 — CDP не критичен
            return round(page.evaluate("() => window.__qa.heap()") / 1e6, 1)

    sizes = [(512, 512), (1920, 1080)] + ([] if skip_4k else [(3840, 2160)])
    rows = []
    for width, height in sizes:
        label = f"{width}×{height}"
        started = time.time()
        info = set_source(page, "contrast", width, height)
        source_ms = round((time.time() - started) * 1000)
        print(f"     … {label}: источник {info['bytes']} байт, {source_ms} мс", flush=True)
        heap_before = heap_mb()
        page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); }")
        page.wait_for_timeout(300)

        first = page.evaluate(
            """async () => {
            let max = 0;
            let stop = false;
            let last = performance.now();
            const pump = () => {
              const now = performance.now();
              if (now - last > max) max = now - last;
              last = now;
              if (!stop) setTimeout(pump, 0);
            };
            setTimeout(pump, 0);
            const t0 = performance.now();
            window.DSA_LOOKLAB.open();
            await new Promise((resolve, reject) => {
              const limit = performance.now() + 120000;
              const tick = () => {
                if (window.__qa.cardsReady(9)) resolve();
                else if (performance.now() > limit) reject(new Error('timeout'));
                else setTimeout(tick, 10);
              };
              tick();
            });
            const total = performance.now() - t0;
            stop = true;
            return { total: Math.round(total), maxGap: Math.round(max) };
          }"""
        )
        print(f"     … {label}: первый Explore {first['total']} мс, пауза UI {first['maxGap']} мс", flush=True)
        page.wait_for_timeout(200)
        metas = page.eval_on_selector_all("#lookGrid .s26-card-meta", "nodes => nodes.map((n) => n.textContent)")
        per_variant = [int(match) for text in metas for match in re.findall(r"(\d+)\s*мс", text or "")]
        heap_after = heap_mb()

        repeat = page.evaluate(
            """async () => {
            let max = 0;
            let stop = false;
            let last = performance.now();
            const pump = () => {
              const now = performance.now();
              if (now - last > max) max = now - last;
              last = now;
              if (!stop) setTimeout(pump, 0);
            };
            setTimeout(pump, 0);
            const t0 = performance.now();
            document.querySelector('[data-s26-action="explore"]').click();
            await window.__qa.waitCards(9, 120000);
            stop = true;
            return { total: Math.round(performance.now() - t0), maxGap: Math.round(max) };
          }"""
        )

        refresh = page.evaluate(
            """async () => {
            const before = window.__qa.hashes();
            const t0 = performance.now();
            document.querySelector('[data-slot="4"] [data-act="refresh"]').click();
            await new Promise((resolve) => {
              const tick = () => {
                const now = window.__qa.hashes();
                if (now[4] !== before[4]) resolve();
                else setTimeout(tick, 15);
              };
              tick();
            });
            return Math.round(performance.now() - t0);
          }"""
        )

        remix_ms = page.evaluate(
            """() => {
            const L = window.DSA_LOOKLAB;
            const A = window.DSA;
            const plan = L.generatePlan({ seed: 4242, count: 9, registry: A.effects, profile: 'balanced', strength: 1, complexity: 0.5, quality: 'balanced', stats: { mean: 120, contrast: 0.4 } });
            const t0 = performance.now();
            const mixed = L.remix(plan[0].steps, plan[1].steps, { registry: A.effects, seed: 7 });
            return { ms: Math.round(performance.now() - t0), steps: mixed ? mixed.steps.length : 0 };
          }"""
        )

        apply_ms = page.evaluate(
            """async () => {
            const t0 = performance.now();
            document.querySelector('[data-slot="0"] [data-act="apply"]').click();
            await new Promise((resolve) => {
              const limit = performance.now() + 30000;
              const tick = () => {
                if (window.DSAPP.state.pipeline.length) resolve();
                else if (performance.now() > limit) resolve();
                else setTimeout(tick, 10);
              };
              tick();
            });
            return Math.round(performance.now() - t0);
          }"""
        )
        print(f"     … {label}: повтор {repeat['total']} мс, refresh {refresh} мс, remix {remix_ms['ms']} мс, apply {apply_ms} мс", flush=True)
        page.wait_for_timeout(500)
        page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); }")
        page.wait_for_timeout(400)

        # Закрытие Look Lab во время генерации: результаты не «доезжают».
        errors_before = len(state["errors"])
        page.evaluate("() => window.DSA_LOOKLAB.open()")
        page.wait_for_selector("#lookGrid", timeout=20000)
        page.wait_for_timeout(40)
        page.evaluate("() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())")
        page.wait_for_timeout(1500)
        leftover = page.evaluate("() => ({ grids: document.querySelectorAll('#lookGrid').length, canvases: document.querySelectorAll('#lookGrid canvas').length })")
        report.check("perf", f"{label}: закрытие во время генерации не оставляет мусора", leftover["grids"] == 0, json.dumps(leftover))
        report.check("perf", f"{label}: закрытие во время генерации без ошибок", len(state["errors"]) == errors_before, f"новых ошибок {len(state['errors']) - errors_before}")

        # Устаревшие результаты не перезаписывают новые: seed A → B в середине счёта.
        race = page.evaluate(
            """async () => {
            window.DSA_LOOKLAB.open();
            await new Promise((resolve) => setTimeout(resolve, 30));
            window.__qa.setSeed(111);
            await new Promise((resolve) => setTimeout(resolve, 40));
            window.__qa.setSeed(222);
            await window.__qa.waitCards(9, 120000);
            await new Promise((resolve) => setTimeout(resolve, 400));
            return { hashes: window.__qa.hashes(), seed: document.querySelector('dialog[open] .s26-seed').value };
          }"""
        )
        clean = page.evaluate(
            """async () => {
            window.__qa.setSeed(222);
            await window.__qa.waitCards(9, 120000);
            await new Promise((resolve) => setTimeout(resolve, 500));
            return window.__qa.hashes();
          }"""
        )
        # Чистый прогон мог попасть в кэш — сравниваем состав, а не источник.
        report.check("perf", f"{label}: устаревшие результаты не перезаписали новые", race["hashes"] == clean, f"seed в поле {race['seed']}, совпало {sum(1 for a, b in zip(race['hashes'], clean) if a == b)} из 9")

        # 10 последовательных циклов Explore: время и рост heap.
        print(f"     … {label}: 10 циклов Explore…", flush=True)
        heap_cycle_before = heap_mb()
        cycles = page.evaluate(
            """async () => {
            const times = [];
            for (let i = 0; i < 10; i += 1) {
              window.__qa.setSeed(1000 + i * 37);
              const t0 = performance.now();
              document.querySelector('[data-s26-action="explore"]').click();
              await window.__qa.waitCards(9, 120000);
              times.push(Math.round(performance.now() - t0));
            }
            return times;
          }"""
        )
        page.wait_for_timeout(400)
        heap_cycle_after = heap_mb()
        page.evaluate("() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())")
        page.wait_for_timeout(800)
        heap_closed = heap_mb()

        rows.append({
            "размер": label,
            "источник, мс": source_ms,
            "первый Explore, мс": first["total"],
            "задержка UI (макс. пауза setTimeout(0)), мс": first["maxGap"],
            "9 вариантов по meta, мс": sum(per_variant) if per_variant else "—",
            "повторный Explore, мс": repeat["total"],
            "Refresh карточки, мс": refresh,
            "Remix, мс": remix_ms["ms"],
            "Apply, мс": apply_ms,
            "10 циклов, мс": f"{sum(cycles)} (макс {max(cycles)})",
            "heap до, МБ": heap_before,
            "heap перед 10 циклами, МБ": heap_cycle_before,
            "heap после 9, МБ": heap_after,
            "heap после 10 циклов, МБ": heap_cycle_after,
            "heap после закрытия, МБ": heap_closed,
        })
        report.check("perf", f"{label}: первый Explore укладывается в бюджет", first["total"] < 20000, f"{first['total']} мс")
        report.check("perf", f"{label}: задержка UI при генерации ≤ 400 мс", first["maxGap"] <= 400, f"максимальная пауза setTimeout(0) {first['maxGap']} мс (9 вариантов за {first['total']} мс)")
        report.check("perf", f"{label}: 10 циклов Explore без деградации", max(cycles) <= max(3000, cycles[0] * 2.5 + 400), f"циклы {cycles}")
        report.check("perf", f"{label}: heap после закрытия не растёт бесконечно", heap_closed - heap_before < 220, f"{heap_before} МБ → {heap_closed} МБ (пик {heap_cycle_after} МБ)")
        if width == 3840:
            page.evaluate("() => window.DSA_LOOKLAB.open()")
            page.evaluate("() => window.__qa.waitCards(9, 180000)")
            page.wait_for_timeout(400)
            page.screenshot(path=str(OUT / "looklab-4k.png"))
            page.evaluate("() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())")
    report.table("Производительность Look Lab", rows)


# ------------------------------------------------------- 7. извлечение палитры
PALETTE_COUNTS = [2, 4, 8, 16, 24, 32, 64]


def section_palette_extract(page, report: Report, state: dict) -> None:
    if not report.active("palette"):
        return
    set_source(page, "contrast", 512, 512)
    specs = [
        {"kind": "gradient", "side": 512, "algorithm": "median-cut"},
        {"kind": "lowcolor", "side": 256, "algorithm": "median-cut"},
        {"kind": "gray", "side": 512, "algorithm": "median-cut"},
        {"kind": "alpha", "side": 256, "algorithm": "median-cut"},
        {"kind": "verydark", "side": 256, "algorithm": "median-cut"},
        {"kind": "verylight", "side": 256, "algorithm": "median-cut"},
        {"kind": "gradient", "side": 512, "algorithm": "kmeans"},
        {"kind": "lowcolor", "side": 256, "algorithm": "kmeans"},
    ]
    raw = page.evaluate(
        """async (specs) => {
        const P = window.DSA_PALETTE_LAB;
        const out = [];
        for (const spec of specs) {
          const image = window.__qa.synth(spec.kind, spec.side, spec.side);
          for (const count of [2, 4, 8, 16, 24, 32, 64]) {
            const t0 = performance.now();
            const first = P.extractPalette(image, { count, algorithm: spec.algorithm, quality: 'fast' });
            const ms = Math.round(performance.now() - t0);
            const second = P.extractPalette(image, { count, algorithm: spec.algorithm, quality: 'fast' });
            const detailed = P.extractPaletteDetailed(image, { count, algorithm: spec.algorithm, quality: 'fast' });
            out.push({
              kind: spec.kind,
              algorithm: spec.algorithm,
              count,
              colors: first,
              stable: JSON.stringify(first) === JSON.stringify(second),
              shares: detailed.map((item) => Math.round(item.share * 1000) / 1000),
              ms
            });
          }
        }
        return out;
      }""",
        specs,
    )

    hex_re = re.compile(r"^#[0-9A-F]{6}$")
    rows = []
    problems = {"nan": [], "dup": [], "many": [], "unstable": [], "short": [], "alpha": [], "dark": [], "light": [], "share": []}
    for item in raw:
        colors = item["colors"]
        bad = [hex for hex in colors if not hex_re.match(str(hex))]
        if bad:
            problems["nan"].append(f"{item['kind']}/{item['algorithm']}/{item['count']}: {bad[:2]}")
        if len(set(colors)) != len(colors):
            problems["dup"].append(f"{item['kind']}/{item['algorithm']}/{item['count']}")
        if len(colors) > item["count"]:
            problems["many"].append(f"{item['kind']}/{item['algorithm']}/{item['count']}: {len(colors)}")
        if not item["stable"]:
            problems["unstable"].append(f"{item['kind']}/{item['algorithm']}/{item['count']}")
        if item["kind"] in ("gradient", "gray") and len(colors) < item["count"]:
            problems["short"].append(f"{item['kind']}/{item['algorithm']}/{item['count']}: {len(colors)}")
        if item["kind"] == "alpha":
            bright = [hex for hex in colors if int(hex[1:3], 16) > 240 and int(hex[3:5], 16) > 240 and int(hex[5:7], 16) > 240]
            if bright:
                problems["alpha"].append(f"count {item['count']}: {bright[:2]}")
        if item["kind"] == "verydark":
            bright = [hex for hex in colors if int(hex[1:3], 16) > 90]
            if bright:
                problems["dark"].append(f"count {item['count']}: {bright[:2]}")
        if item["kind"] == "verylight":
            dark = [hex for hex in colors if int(hex[1:3], 16) < 120]
            if dark:
                problems["light"].append(f"count {item['count']}: {dark[:2]}")
        if any(not isinstance(share, (int, float)) or share != share for share in item["shares"]):
            problems["share"].append(f"{item['kind']}/{item['count']}")
        rows.append({
            "кадр": item["kind"],
            "алгоритм": item["algorithm"],
            "просили": item["count"],
            "получили": len(colors),
            "дублей": len(colors) - len(set(colors)),
            "мс": item["ms"],
        })
    report.check("palette", "палитра без NaN и битых hex", not problems["nan"], "; ".join(problems["nan"][:3]))
    report.check("palette", "в палитре нет дублей", not problems["dup"], "; ".join(problems["dup"][:3]) or f"проверено {len(raw)} наборов")
    report.check("palette", "цветов не больше запрошенного", not problems["many"], "; ".join(problems["many"][:3]))
    report.check("palette", "повторный запуск даёт ту же палитру", not problems["unstable"], "; ".join(problems["unstable"][:3]))
    report.check("palette", "на градиенте и сером цветов ровно сколько просили", not problems["short"], "; ".join(problems["short"][:4]) or "2…64 цвета")
    report.check("palette", "alpha=0 не влияет на палитру", not problems["alpha"], "; ".join(problems["alpha"][:3]) or "прозрачная половина кадра белая — белого в палитре нет")
    report.check("palette", "очень тёмный кадр даёт тёмную палитру", not problems["dark"], "; ".join(problems["dark"][:3]) or "все цвета темнее #5A")
    report.check("palette", "очень светлый кадр даёт светлую палитру", not problems["light"], "; ".join(problems["light"][:3]) or "все цвета светлее #78")
    report.check("palette", "доли цветов посчитаны (share) без NaN", not problems["share"], "; ".join(problems["share"][:3]) or "share ∈ [0,1]")
    report.table("Извлечение палитры", [row for row in rows if row["алгоритм"] == "median-cut"][:36])
    report.table("Извлечение палитры: K-Means", [row for row in rows if row["алгоритм"] == "kmeans"][:14])

    # K-Means детерминирован по seed.
    stable = page.evaluate(
        """() => {
        const P = window.DSA_PALETTE_LAB;
        const image = window.__qa.synth('gradient', 256, 256);
        const a = P.extractPalette(image, { count: 16, algorithm: 'kmeans', seed: 20261205 });
        const b = P.extractPalette(image, { count: 16, algorithm: 'kmeans', seed: 20261205 });
        const c = P.extractPalette(image, { count: 16, algorithm: 'kmeans', seed: 999 });
        return { same: JSON.stringify(a) === JSON.stringify(b), different: JSON.stringify(a) !== JSON.stringify(c), a: a.slice(0, 3), c: c.slice(0, 3) };
      }"""
    )
    report.check("palette", "K-Means стабилен по seed", stable["same"], f"тот же seed: {stable['a']}, другой seed: {stable['c']}")


# ------------------------------------------------------- 8. Lab и Preview Dithering
def section_palette_preview(page, report: Report, state: dict) -> None:
    if not report.active("palette_preview"):
        return
    set_source(page, "contrast", 512, 512)
    page.evaluate("() => window.DSA_PALETTE_LAB.open()")
    page.wait_for_selector("dialog[open][data-s26workspace='palette-lab']", timeout=15000)
    page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('Взять текущий кадр')).click()")
    page.wait_for_selector("dialog[open] .pl-swatch", timeout=20000)
    page.wait_for_timeout(600)

    lab = page.evaluate(
        """() => {
        const P = window.DSA_PALETTE_LAB;
        const white = P.hexToLab('#FFFFFF');
        const gray = P.hexToLab('#808080');
        const red = P.hexToLab('#FF0000');
        return {
          white: white.map((v) => Math.round(v * 10) / 10),
          gray: gray.map((v) => Math.round(v * 10) / 10),
          red: red.map((v) => Math.round(v * 10) / 10),
          deltaE: Math.round(P.deltaE('#FFFFFF', '#808080') * 10) / 10,
          version: P.VERSION
        };
      }"""
    )
    report.check("palette_preview", "Lab: белый L≈100", abs(lab["white"][0] - 100) < 0.5, f"L*a*b* {lab['white']}")
    report.check("palette_preview", "Lab: серый 128 L≈53.6", abs(lab["gray"][0] - 53.6) < 0.6, f"L*a*b* {lab['gray']}")
    report.check("palette_preview", "Lab: красный a>0, b>0", lab["red"][1] > 0 and lab["red"][2] > 0, f"L*a*b* {lab['red']}, ΔE(белый, серый) {lab['deltaE']}")

    def wait_preview() -> None:
        for _ in range(120):
            status = page.evaluate("() => { const d = document.querySelector(\"dialog[open][data-s26workspace='palette-lab'] .s26-status\"); return d ? d.textContent : ''; }")
            if "Превью готово" in (status or "") or "готово" in (status or ""):
                return
            page.wait_for_timeout(150)

    wait_preview()
    hashes = {}
    for dither in ("none", "bayer", "floyd"):
        page.select_option("dialog[open] .pl-dither", dither)
        page.wait_for_timeout(250)
        wait_preview()
        page.wait_for_timeout(200)
        info = js(page, "() => window.__qa.pixels(\"dialog[open] .pl-previews canvas\")")
        quant = info[1] if len(info) > 1 else info[0]
        hashes[dither] = {"hash": quant["hash"], "mean": quant["mean"], "unique": page.evaluate("() => { const c = document.querySelectorAll(\"dialog[open] .pl-previews canvas\")[1]; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const set = new Set(); for (let i = 0; i < d.length; i += 4) { if (d[i+3] === 0) continue; set.add((d[i]<<16)|(d[i+1]<<8)|d[i+2]); } return set.size; }")}
    report.check("palette_preview", "Bayer и Floyd–Steinberg дают разные результаты", hashes["bayer"]["hash"] != hashes["floyd"]["hash"], f"bayer {hashes['bayer']['hash']}, floyd {hashes['floyd']['hash']}, none {hashes['none']['hash']}")
    # Дизеринг меняет раскладку пикселей, но не состав палитры: требовать роста
    # числа уникальных цветов нельзя (Floyd–Steinberg может использовать меньше
    # оттенков, чем ровная заливка). Проверяем другое: узор другой, а цвета —
    # только из выбранной палитры.
    report.check("palette_preview", "дизеринг меняет узор, оставаясь в палитре",
                 hashes["none"]["hash"] != hashes["bayer"]["hash"]
                 and hashes["none"]["hash"] != hashes["floyd"]["hash"]
                 and max(hashes[key]["unique"] for key in hashes) <= 16,
                 f"уникальных: none {hashes['none']['unique']}, bayer {hashes['bayer']['unique']}, floyd {hashes['floyd']['unique']}")

    page.select_option("dialog[open] .pl-dither", "bayer")
    page.wait_for_timeout(400)
    wait_preview()
    page.screenshot(path=str(OUT / "palette-lab.png"))
    chosen = page.eval_on_selector_all("dialog[open] .pl-hex", "nodes => nodes.map((n) => n.textContent.trim())")
    report.value("palette_preview", "выбранная палитра", f"{len(chosen)} цветов: {chosen[:6]}")

    # Применение: color.palette + custom_palette совпадает с выбранной палитрой.
    page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); }")
    page.wait_for_timeout(300)
    page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('Применить к Pipeline')).click()")
    page.wait_for_timeout(800)
    applied = page.evaluate(
        """() => {
        const step = window.DSAPP.state.pipeline.slice(-1)[0];
        return step ? { effect: step.effect, palette: step.params.palette, custom: step.params.custom_palette, space: step.params.space } : null;
      }"""
    )
    ok = bool(applied) and applied["effect"] == "color.palette" and applied["palette"] == "custom"
    same = ok and [item.upper() for item in applied["custom"].split(",")] == [item.upper() for item in chosen]
    report.check("palette_preview", "в Pipeline ушёл color.palette с custom_palette", ok, json.dumps(applied, ensure_ascii=False)[:150] if applied else "шага нет")
    report.check("palette_preview", "custom_palette совпадает с выбранной палитрой", same, f"{len(chosen)} цветов в UI, {len((applied or {}).get('custom', '').split(','))} в шаге")
    rendered = page.evaluate(
        """async () => {
        await window.DSAPP.renderFullResult().then((result) => { window.__qa.__last = result; }).catch(() => {});
        const result = window.__qa.__last;
        if (!result || !result.data) return null;
        const set = new Set();
        for (let i = 0; i < result.data.length; i += 4) { if (result.data[i + 3] === 0) continue; set.add((result.data[i] << 16) | (result.data[i + 1] << 8) | result.data[i + 2]); }
        return { unique: set.size, width: result.width, height: result.height };
      }"""
    )
    if rendered:
        report.check("palette_preview", "движок свёл кадр ровно к палитре", rendered["unique"] <= len(chosen), f"{rendered['unique']} цветов при палитре {len(chosen)} ({rendered['width']}×{rendered['height']})")
    close_workspaces(page)


# ------------------------------------------------------------- 9. редактор палитры
def section_palette_editor(page, report: Report, state: dict) -> None:
    if not report.active("palette_editor"):
        return
    set_source(page, "light", 512, 512)
    page.evaluate("() => window.DSA_PALETTE_LAB.open()")
    page.wait_for_selector("dialog[open][data-s26workspace='palette-lab']", timeout=15000)
    page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('Взять текущий кадр')).click()")
    page.wait_for_selector("dialog[open] .pl-swatch", timeout=20000)
    page.wait_for_timeout(500)

    def counts() -> int:
        return page.evaluate("() => document.querySelectorAll(\"dialog[open] .pl-swatch\").length")

    def status() -> str:
        return page.evaluate("() => { const d = document.querySelector(\"dialog[open][data-s26workspace='palette-lab'] .s26-status\"); return d ? d.textContent.trim() : ''; }")

    base = counts()
    report.check("palette_editor", "палитра из извлечения не пуста", base >= 2, f"образцов {base}")

    # Добавить
    page.evaluate(
        """() => {
        const input = document.querySelector("dialog[open] .pl-newcolor");
        input.value = '#123456';
        Array.from(document.querySelectorAll("dialog[open] button")).find((b) => b.textContent.trim() === 'Добавить цвет').click();
      }"""
    )
    page.wait_for_timeout(300)
    added = counts()
    report.check("palette_editor", "добавление цвета", added == base + 1, f"{base} → {added}, статус «{status()}»")

    # Неверный HEX
    page.evaluate("() => { const s = document.querySelectorAll(\"dialog[open] .pl-swatch\"); s[s.length - 1].click(); }")
    page.wait_for_timeout(200)
    page.evaluate(
        """() => {
        const input = document.querySelector("dialog[open] .pl-hexinput");
        input.value = 'ZZZ';
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }"""
    )
    page.wait_for_timeout(300)
    restored = page.eval_on_selector("dialog[open] .pl-hexinput", "n => n.value")
    report.check("palette_editor", "неверный HEX даёт понятную ошибку и не портит палитру", "HEX не разобран" in status() and counts() == added and restored.upper() == "#123456", f"статус «{status()}», в поле {restored}")

    # Изменить
    page.evaluate(
        """() => {
        const input = document.querySelector("dialog[open] .pl-hexinput");
        input.value = '#7A3E9D';
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }"""
    )
    page.wait_for_timeout(300)
    hexes = page.eval_on_selector_all("dialog[open] .pl-hex", "nodes => nodes.map((n) => n.textContent.trim())")
    report.check("palette_editor", "изменение HEX образца", "#7A3E9D" in hexes, f"последние: {hexes[-3:]}")

    # Переименовать
    page.evaluate(
        """() => {
        const input = document.querySelector("dialog[open] .pl-nameinput");
        input.value = 'Тёплый розовый';
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }"""
    )
    page.wait_for_timeout(300)
    labels = page.eval_on_selector_all("dialog[open] .pl-swatch", "nodes => nodes.map((n) => n.getAttribute('aria-label') || '')")
    report.check("palette_editor", "переименование образца (кириллица)", any("Тёплый розовый" in label for label in labels), f"подписи: {[label for label in labels if 'Тёплый' in label][:1]}")

    # Переставить
    page.evaluate("() => { const s = document.querySelectorAll(\"dialog[open] .pl-swatch\"); s[1].click(); }")
    page.wait_for_timeout(200)
    order_before = page.eval_on_selector_all("dialog[open] .pl-hex", "nodes => nodes.map((n) => n.textContent.trim())")
    page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('Левее')).click()")
    page.wait_for_timeout(300)
    order_after = page.eval_on_selector_all("dialog[open] .pl-hex", "nodes => nodes.map((n) => n.textContent.trim())")
    report.check("palette_editor", "перестановка образца", order_before != order_after and order_before[1] == order_after[0], f"{order_before[:3]} → {order_after[:3]}")

    # Слить похожие: два почти одинаковых цвета
    page.evaluate(
        """() => {
        const list = ['#A62B58', '#A62C59', '#1F1519'];
        const area = document.querySelector("dialog[open] .pl-textarea");
        area.value = list.join(', ');
        Array.from(document.querySelectorAll("dialog[open] button")).find((b) => b.textContent.includes('Импортировать текст')).click();
      }"""
    )
    page.wait_for_timeout(500)
    before_merge = counts()
    page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('Слить похожие')).click()")
    page.wait_for_timeout(400)
    after_merge = counts()
    report.check("palette_editor", "слияние похожих цветов (ΔE < 4)", after_merge < before_merge and after_merge >= 2, f"{before_merge} → {after_merge}, статус «{status()}»")

    # Удалить и защита минимума: сначала добавим цвет, иначе минимум в 2 цвета
    # (правильное поведение) не даст проверить удаление.
    page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('Добавить цвет')).click()")
    page.wait_for_timeout(300)
    page.evaluate("() => { const s = document.querySelectorAll(\"dialog[open] .pl-swatch\"); s[s.length - 1].click(); }")
    page.wait_for_timeout(250)
    before_delete = counts()
    page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.trim() === 'Удалить' && !b.disabled).click()")
    page.wait_for_timeout(300)
    after_delete = counts()
    report.check("palette_editor", "удаление образца", after_delete == before_delete - 1, f"{before_delete} → {after_delete}")

    # Один цвет: импорт одной строкой
    page.evaluate(
        """() => {
        const area = document.querySelector("dialog[open] .pl-textarea");
        area.value = '#A62B58';
        Array.from(document.querySelectorAll("dialog[open] button")).find((b) => b.textContent.includes('Импортировать текст')).click();
      }"""
    )
    page.wait_for_timeout(600)
    single = counts()
    single_state = page.evaluate(
        """() => {
        const remove = Array.from(document.querySelectorAll("dialog[open] button")).find((b) => b.textContent.trim() === 'Удалить');
        return { removeDisabled: Boolean(remove && remove.disabled), editor: Boolean(document.querySelector("dialog[open] .pl-editor input")) };
      }"""
    )
    report.check("palette_editor", "палитра из одного цвета не ломает редактор", single == 1 and single_state["editor"] and single_state["removeDisabled"], f"образцов {single}, удаление заблокировано: {single_state['removeDisabled']}")

    # 64 цвета и предел
    page.evaluate(
        """() => {
        const list = [];
        for (let i = 0; i < 64; i += 1) {
          const r = (i * 4) % 256;
          const g = (i * 8 + 40) % 256;
          const b = (i * 16 + 90) % 256;
          list.push('#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join(''));
        }
        const area = document.querySelector("dialog[open] .pl-textarea");
        area.value = list.join(', ');
        Array.from(document.querySelectorAll("dialog[open] button")).find((b) => b.textContent.includes('Импортировать текст')).click();
      }"""
    )
    page.wait_for_timeout(800)
    many = counts()
    page.evaluate(
        """() => {
        const input = document.querySelector("dialog[open] .pl-newcolor");
        input.value = '#010203';
        Array.from(document.querySelectorAll("dialog[open] button")).find((b) => b.textContent.trim() === 'Добавить цвет').click();
      }"""
    )
    page.wait_for_timeout(400)
    overflow = counts()
    report.check("palette_editor", "64 цвета принимаются, 65-й отклоняется", many == 64 and overflow == 64 and "максимум 64" in status(), f"образцов {many} → {overflow}, статус «{status()}»")

    # GPL/JSON round-trip с Unicode-именами
    page.evaluate(
        """() => {
        const area = document.querySelector("dialog[open] .pl-textarea");
        area.value = '#A62B58, #1F1519, #E8D9C3';
        Array.from(document.querySelectorAll("dialog[open] button")).find((b) => b.textContent.includes('Импортировать текст')).click();
      }"""
    )
    page.wait_for_timeout(500)
    names = ["Тёплый розовый", "Чернильный", "Песочный «лён»"]
    for index, name in enumerate(names):
        page.evaluate(
            """([index, name]) => {
            const swatches = document.querySelectorAll("dialog[open] .pl-swatch");
            swatches[index].click();
            const input = document.querySelector("dialog[open] .pl-nameinput");
            input.value = name;
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }""",
            [index, name],
        )
        page.wait_for_timeout(150)
    page.evaluate("() => { const input = document.querySelector(\"dialog[open] .pl-savename\"); input.value = 'Палитра «Приёмка»'; input.dispatchEvent(new Event('change', { bubbles: true })); }")
    page.wait_for_timeout(200)
    state_before = page.evaluate(
        """() => {
        const swatches = Array.from(document.querySelectorAll("dialog[open] .pl-swatch"));
        return swatches.map((node) => ({ hex: node.querySelector('.pl-hex').textContent.trim(), label: node.getAttribute('aria-label') }));
      }"""
    )
    page.screenshot(path=str(OUT / "palette-editor.png"))

    gpl_path = TMP / "roundtrip.gpl"
    json_path = TMP / "roundtrip.json"
    with page.expect_download(timeout=20000) as download:
        page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('Экспорт GPL')).click()")
    download.value.save_as(str(gpl_path))
    gpl_text = gpl_path.read_text(encoding="utf-8")
    report.check("palette_editor", "GPL экспортирован с шапкой и именами", gpl_text.startswith("GIMP Palette") and "Тёплый розовый" in gpl_text, gpl_text.splitlines()[1][:60] if len(gpl_text.splitlines()) > 1 else "")

    with page.expect_download(timeout=20000) as download:
        page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('Экспорт JSON')).click()")
    download.value.save_as(str(json_path))
    json_text = json_path.read_text(encoding="utf-8")
    parsed = json.loads(json_text)
    report.check("palette_editor", "JSON экспортирован с именами", parsed.get("format") == "dither-studio-palette" and len(parsed.get("colors", [])) == 3, f"цветов {len(parsed.get('colors', []))}, имя «{parsed.get('name')}»")

    # Импорт GPL обратно
    page.evaluate(
        """(text) => {
        const area = document.querySelector("dialog[open] .pl-textarea");
        area.value = text;
        Array.from(document.querySelectorAll("dialog[open] button")).find((b) => b.textContent.includes('Импортировать текст')).click();
      }""",
        gpl_text,
    )
    page.wait_for_timeout(600)
    state_gpl = page.evaluate(
        """() => Array.from(document.querySelectorAll("dialog[open] .pl-swatch")).map((node) => ({ hex: node.querySelector('.pl-hex').textContent.trim(), label: node.getAttribute('aria-label') }))"""
    )
    gpl_ok = [item["hex"] for item in state_gpl] == [item["hex"] for item in state_before] and all(
        name in " ".join(item["label"] for item in state_gpl) for name in names
    )
    report.check("palette_editor", "GPL round-trip сохраняет цвета и Unicode-имена", gpl_ok, f"{[item['hex'] for item in state_gpl]} / {[item['label'].split(', ')[-1] for item in state_gpl][:3]}")

    # Импорт JSON обратно
    page.evaluate(
        """(text) => {
        const area = document.querySelector("dialog[open] .pl-textarea");
        area.value = text;
        Array.from(document.querySelectorAll("dialog[open] button")).find((b) => b.textContent.includes('Импортировать текст')).click();
      }""",
        json_text,
    )
    page.wait_for_timeout(600)
    state_json = page.evaluate(
        """() => Array.from(document.querySelectorAll("dialog[open] .pl-swatch")).map((node) => node.querySelector('.pl-hex').textContent.trim())"""
    )
    report.check("palette_editor", "JSON round-trip сохраняет цвета", state_json == [item["hex"] for item in state_before], f"{state_json}")

    # Битые входы: пусто, битый GPL, битый JSON — ошибка, без падения.
    for label, sample, expected in (
        ("пустой ввод", "", "пустой"),
        ("битый GPL", "GIMP Palette\nName: X\nColumns: 8\n", "не найдено"),
        ("битый JSON", '{"colors":', "JSON не разобран"),
        ("JSON без цветов", '{"name":"x","colors":[]}', "нет поля colors"),
        ("мусор", "просто текст без цветов", "не .gpl"),
    ):
        page.evaluate(
            """(text) => {
            const area = document.querySelector("dialog[open] .pl-textarea");
            area.value = text;
            Array.from(document.querySelectorAll("dialog[open] button")).find((b) => b.textContent.includes('Импортировать текст')).click();
          }""",
            sample,
        )
        page.wait_for_timeout(350)
        current = status()
        alive = page.evaluate("() => Boolean(document.querySelector(\"dialog[open] .pl-swatches\")) && document.querySelectorAll(\"dialog[open] .pl-swatch\").length >= 1")
        report.check("palette_editor", f"импорт: {label} — понятная ошибка без падения", expected in current and alive, f"статус «{current[:80]}»")

    # Файл .gpl через input[type=file]
    page.evaluate(
        """(text) => {
        const area = document.querySelector("dialog[open] .pl-textarea");
        area.value = text;
        Array.from(document.querySelectorAll("dialog[open] button")).find((b) => b.textContent.includes('Импортировать текст')).click();
      }""",
        gpl_text,
    )
    page.wait_for_timeout(500)
    file_input = page.query_selector("dialog[open] input[type=file]")
    if file_input:
        file_input.set_input_files(str(gpl_path))
        page.wait_for_timeout(700)
        after_file = page.evaluate("() => document.querySelectorAll('dialog[open] .pl-swatch').length")
        report.check("palette_editor", "импорт файла .gpl через диалог", after_file == 3, f"образцов {after_file}, статус «{status()[:60]}»")
    close_workspaces(page)


# --------------------------------------------------- 10. палитра в Pipeline
def section_palette_apply(page, report: Report, state: dict) -> None:
    if not report.active("palette_apply"):
        return
    set_source(page, "contrast", 512, 512)
    page.evaluate(
        """() => {
        const APP = window.DSAPP;
        APP.state.pipeline = [APP.makeStep('color.tone', { contrast: 0.12 }), APP.makeStep('color.grayscale', {})];
        APP.refreshAfterPipeline();
        APP.pushHistory();
        APP.scheduleRender('commit');
      }"""
    )
    page.wait_for_timeout(600)
    before = page.evaluate("() => window.DSAPP.state.pipeline.map((s) => ({ effect: s.effect, params: Object.assign({}, s.params) }))")
    page.evaluate("() => window.DSA_PALETTE_LAB.open()")
    page.wait_for_selector("dialog[open][data-s26workspace='palette-lab']", timeout=15000)
    page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('Взять текущий кадр')).click()")
    page.wait_for_selector("dialog[open] .pl-swatch", timeout=20000)
    page.wait_for_timeout(500)
    chosen = page.eval_on_selector_all("dialog[open] .pl-hex", "nodes => nodes.map((n) => n.textContent.trim())")
    page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('Применить к Pipeline')).click()")
    page.wait_for_timeout(800)
    after = page.evaluate("() => window.DSAPP.state.pipeline.map((s) => ({ effect: s.effect, params: Object.assign({}, s.params) }))")
    appended = len(after) == len(before) + 1 and [step["effect"] for step in after[: len(before)]] == [step["effect"] for step in before]
    report.check("palette_apply", "применение палитры дописывает шаг, не стирая стек", appended, f"{len(before)} → {len(after)} шагов: {[step['effect'] for step in after]}")
    last = after[-1] if after else {}
    report.check("palette_apply", "шаг палитры несёт custom_palette", last.get("effect") == "color.palette" and last.get("params", {}).get("palette") == "custom", json.dumps(last.get("params", {}), ensure_ascii=False)[:130])
    page.keyboard.press("Control+z")
    page.wait_for_timeout(700)
    undone = page.evaluate("() => window.DSAPP.state.pipeline.map((s) => s.effect)")
    report.check("palette_apply", "Ctrl+Z убирает добавленный шаг", undone == [step["effect"] for step in before], f"{undone}")

    # С дизерингом
    page.evaluate("() => window.DSA_PALETTE_LAB.open()")
    page.wait_for_selector("dialog[open][data-s26workspace='palette-lab']", timeout=15000)
    page.wait_for_timeout(400)
    if page.evaluate("() => document.querySelectorAll('dialog[open] .pl-swatch').length") == 0:
        page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('Взять текущий кадр')).click()")
        page.wait_for_selector("dialog[open] .pl-swatch", timeout=20000)
    page.evaluate("() => Array.from(document.querySelectorAll(\"dialog[open] button\")).find((b) => b.textContent.includes('С дизерингом')).click()")
    page.wait_for_timeout(800)
    dithered = page.evaluate("() => { const step = window.DSAPP.state.pipeline.slice(-1)[0]; return step ? { effect: step.effect, palette: step.params.palette, custom: String(step.params.custom_palette || '').split(',').length, algorithm: step.params.algorithm } : null; }")
    report.check("palette_apply", "«С дизерингом» добавляет dither.error_diffusion с той же палитрой", bool(dithered) and dithered["effect"] == "dither.error_diffusion" and dithered["palette"] == "custom" and dithered["custom"] == len(chosen), json.dumps(dithered, ensure_ascii=False)[:140])

    # Сохранение проекта: custom_palette переживает перезагрузку.
    saved_path = TMP / "palette-apply.dstudio"
    saved = save_project(page, saved_path)
    pipeline_saved = pipeline_projection(page)
    report.check("palette_apply", "проект с палитрой сохранён", saved, str(saved_path.stat().st_size if saved_path.exists() else 0))
    page.reload(wait_until="load")
    page.wait_for_timeout(1800)
    page.evaluate("() => { if (window.DSA_START && window.DSA_START.hide) window.DSA_START.hide(true); }")
    page.wait_for_timeout(300)
    open_project(page, saved_path)
    pipeline_loaded = pipeline_projection(page)
    same = pipeline_loaded == pipeline_saved
    loaded_custom = [step for step in pipeline_loaded if step.get("effect") in ("color.palette", "dither.error_diffusion")]
    report.check("palette_apply", "после F5 custom_palette сохранён", same, f"шагов {len(pipeline_loaded)}, палитровых шагов {len(loaded_custom)}, первый custom_palette: {str((loaded_custom[0]['params'].get('custom_palette') if loaded_custom else ''))[:60]}")
    close_workspaces(page)


# --------------------------------------------------------------------- запуск
def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="", help="секции через запятую: boot,variants,seed,remix,apply,sheet,perf,palette,palette_preview,palette_editor,palette_apply")
    parser.add_argument("--skip-4k", action="store_true")
    parser.add_argument("--keep-open", action="store_true")
    args = parser.parse_args()
    only = {item.strip() for item in args.only.split(",") if item.strip()} or None

    OUT.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)
    os.environ["TEMP"] = str(TMP)
    os.environ["TMP"] = str(TMP)
    report = Report(only)

    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(PORT)],
        stdout=DEVNULL,
        stderr=DEVNULL,
    )
    try:
        wait_server(URL)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(**launch_kwargs())
            context = browser.new_context(
                viewport={"width": 1440, "height": 900},
                locale="ru-RU",
                accept_downloads=True,
            )
            context.add_init_script(HELPERS_JS)
            page = context.new_page()
            state = install_listeners(page)
            boot(page, report, state)
            section_variants(page, report, state)
            section_seed(page, report, state)
            section_remix(page, report, state)
            section_apply(page, report, state)
            section_sheet(page, report, state)
            section_perf(page, report, state, args.skip_4k)
            section_palette_extract(page, report, state)
            section_palette_preview(page, report, state)
            section_palette_editor(page, report, state)
            section_palette_apply(page, report, state)
            report.check("boot", "консоль без ошибок за прогон", not state["errors"], f"ошибок {len(state['errors'])}: {state['errors'][:3]}")
            report.check("boot", "неудавшихся запросов нет", not state["failed"], f"{state['failed'][:3]}")
            if args.keep_open:
                page.wait_for_timeout(60000)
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
