"""Phase 5 checks: responsive, performance, worker, memory, accessibility, i18n.

Все проверки идут в реальном Chromium на локальном сервере:

    python tools/web_phase5_check.py --chromium "...\\chrome.exe"

Сценарий печатает ok/FAIL по каждой проверке, сохраняет скриншоты в
docs/qa/phase5 и сводку в docs/qa/phase5/results.json. Замеры производительности
делаются по state.renderStamp и тексту статус-бара, а не по предположениям.
"""

from __future__ import annotations

import argparse
import base64
import json
import re
import sys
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
SHOTS = ROOT / "docs" / "qa" / "phase5"
TMP = ROOT / ".tmp" / "phase5"
PORT = 8785
CHROME_FALLBACK = ""

VIEWPORTS = [
    ("1920x1080", 1920, 1080),
    ("1600x900", 1600, 900),
    ("1366x768", 1366, 768),
    ("1024x768", 1024, 768),
    ("768x1024", 768, 1024),
    ("430x932", 430, 932),
    ("390x844", 390, 844),
    ("375x812", 375, 812),
]

LONG_TASK_INIT = r"""
window.__longTasks = [];
try {
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__longTasks.push(Math.round(e.duration));
  }).observe({entryTypes: ['longtask']});
} catch (error) { /* не все браузеры умеют longtask */ }
window.__urlStats = { created: 0, revoked: 0 };
const __create = URL.createObjectURL.bind(URL);
const __revoke = URL.revokeObjectURL.bind(URL);
URL.createObjectURL = (blob) => { window.__urlStats.created += 1; return __create(blob); };
URL.revokeObjectURL = (url) => { window.__urlStats.revoked += 1; return __revoke(url); };
"""

MEASURE = r"""
() => {
  const vw = innerWidth, vh = innerHeight;
  const doc = document.scrollingElement;
  const R = (selector) => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
            right: Math.round(r.right), bottom: Math.round(r.bottom),
            display: cs.display, visibility: cs.visibility};
  };
  const canvas = document.querySelector('#canvasStage canvas');
  const canvasRect = canvas ? canvas.getBoundingClientRect() : null;
  const out = {
    vw, vh,
    scrollWidth: doc.scrollWidth,
    scrollHeight: doc.scrollHeight,
    canvas: R('#canvasStage canvas'),
    canvasShell: R('#canvasShell'),
    tabbar: R('#tabbar'),
    statusbar: R('.statusbar'),
    inspector: R('#inspector'),
    sidebar: R('#sidebar'),
    exportBtn: R('#exportBtn'),
    overflow: 0,
    clipped: 0,
    smallTargets: 0,
    canvasVisible: 0
  };
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    if (r.right > vw + 2 || r.left < -2) {
      const scroller = el.closest('#canvasScroll');
      if (scroller) continue;
      // Элемент, вылезший за край внутри обрезающего контейнера, который сам
      // помещается в экран, не создаёт ни прокрутки страницы, ни видимого
      // переполнения. Иначе проверка ловит разницу шрифтовых метрик между
      // Windows и Linux (например, лишние 2 px у строки состояния).
      let clippedByAncestor = false;
      for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
        const outer = getComputedStyle(node);
        if (outer.overflowX === 'hidden' || outer.overflowX === 'clip') {
          const box = node.getBoundingClientRect();
          if (box.left >= -2 && box.right <= vw + 2) { clippedByAncestor = true; break; }
        }
      }
      if (clippedByAncestor) continue;
      out.overflow += 1;
    }
  }
  for (const el of document.querySelectorAll('button, .chip, .tab-btn, .rail-btn, .stat, .prow-label, .seg-btn, .pval, label')) {
    if (!el.getClientRects().length) continue;
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 2 && (cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis' || cs.overflowX === 'hidden')) {
      out.clipped += 1;
    }
  }
  const smallTargets = [];
  for (const el of document.querySelectorAll('button, [role="button"], a[href], input, select, [tabindex="0"]')) {
    if (el.closest('#canvasScroll') || el.closest('dialog:not([open])')) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (cs.display === 'none' || cs.visibility === 'hidden' || r.width < 1 || r.height < 1) continue;
    if (r.width < 24 || r.height < 24) {
      smallTargets.push({tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 30), w: Math.round(r.width), h: Math.round(r.height)});
    }
  }
  out.smallTargets = smallTargets.length;
  out.smallTargetList = smallTargets.slice(0, 5);
  if (canvasRect) {
    let total = 0, visible = 0;
    for (let gy = 1; gy <= 6; gy++) {
      for (let gx = 1; gx <= 6; gx++) {
        const x = canvasRect.x + canvasRect.width * gx / 7;
        const y = canvasRect.y + canvasRect.height * gy / 7;
        total += 1;
        if (x < 0 || y < 0 || x >= vw || y >= vh) continue;
        const hit = document.elementFromPoint(x, y);
        // Подложка модального листа лишь затемняет холст — геометрию проверяем
        // отдельно, поэтому её не считаем перекрытием.
        if (hit && (hit.closest('#canvasStage') || hit.closest('#sheetBackdrop'))) visible += 1;
      }
    }
    out.canvasVisible = +(visible / total).toFixed(2);
    out.sheetTop = null;
    const openSheet = document.querySelector('#inspector[data-open="1"], #sidebar[data-open="1"]');
    if (openSheet) out.sheetTop = Math.round(openSheet.getBoundingClientRect().top);
    out.canvasBottom = Math.round(canvasRect.bottom);
    out.canvasTop = Math.round(canvasRect.top);
  }
  return out;
}
"""

WAIT_IDLE = r"""
async () => {
  const started = performance.now();
  while (document.body.classList.contains('is-busy') && performance.now() - started < 60000) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return Math.round(performance.now() - started);
}
"""

RENDER_WAIT = r"""
async (mode) => {
  const app = window.DSAPP;
  const before = app.state.renderStamp;
  const started = performance.now();
  if (mode === 'preview') app.renderPreviewNow(); else app.renderNow();
  while (app.state.renderStamp <= before) {
    await new Promise((resolve) => setTimeout(resolve, 4));
    if (performance.now() - started > 120000) return {timeout: true};
  }
  return {ms: Math.round(performance.now() - started)};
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


def make_image(path: Path, width: int, height: int, seed: int = 3) -> Path:
    if path.exists():
        return path
    import numpy as np
    from PIL import Image

    rng = np.random.default_rng(seed)
    x = np.linspace(0, 1, width, dtype=np.float32)[None, :, None]
    y = np.linspace(0, 1, height, dtype=np.float32)[:, None, None]
    base = 110 + 90 * x - 30 * y
    noise = rng.integers(-16, 17, size=(height, width, 1), dtype=np.int16)
    pixels = np.clip(base + noise, 0, 255).astype(np.uint8)
    pixels = np.repeat(pixels, 3, axis=2)
    Image.fromarray(pixels, "RGB").save(path)
    return path


def main() -> int:
    parser = argparse.ArgumentParser(description="Phase 5 UI checks")
    parser.add_argument("--chromium", default=CHROME_FALLBACK)
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--skip-large", action="store_true", help="не гонять изображение 4000×3000")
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

    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(args.port)],
        stdout=DEVNULL, stderr=DEVNULL,
    )
    try:
        wait_for_server(args.port)
        base = f"http://127.0.0.1:{args.port}/app/"
        with sync_playwright() as pw:
            # --expose-gc нужен, чтобы замер памяти не зависел от того, когда
            # сборщик мусора решит отработать: на общем раннере CI проверка
            # «переключение изображений не растит heap» один раз дала +83 МБ
            # при пороге 80 и уронила релизный коммит без регрессии в коде.
            browser = launch_browser(pw, args.chromium or "", args=["--enable-precise-memory-info", "--js-flags=--expose-gc"])

            def new_page(width: int, height: int, lang: str = "ru", mobile: bool | None = None):
                touch = width <= 900 if mobile is None else mobile
                page = browser.new_page(
                    viewport={"width": width, "height": height},
                    has_touch=touch,
                    is_mobile=touch,
                )
                errors: list[str] = []
                page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.on("dialog", lambda dialog: dialog.accept())
                page.add_init_script(LONG_TASK_INIT)
                page.goto(f"{base}?lang={lang}", wait_until="load")
                dismiss_start_screen(page)
                page.wait_for_timeout(1500)
                page.evaluate(WAIT_IDLE)
                return page, errors

            # ---------------------------------------------------- 1. адаптивность
            responsive: dict[str, dict] = {}
            for name, width, height in VIEWPORTS:
                page, errors = new_page(width, height)
                info = page.evaluate(MEASURE)
                responsive[name] = info
                check(f"{name}: нет горизонтального переполнения", info["overflow"] == 0, f"overflow={info['overflow']} scrollWidth={info['scrollWidth']}/{info['vw']}")
                check(f"{name}: холст виден и не обрезан", info["canvas"] is not None and info["canvasVisible"] >= 0.95, f"visible={info['canvasVisible']} canvas={info['canvas']}")
                check(f"{name}: подписи не обрезаны", info["clipped"] == 0, f"clipped={info['clipped']}")
                check(f"{name}: тап-таргеты ≥ 24 px", info["smallTargets"] == 0, f"small={info['smallTargets']} {info.get('smallTargetList')}")
                if width <= 900:
                    tabbar = info["tabbar"]
                    check(f"{name}: нижний таббар на месте", bool(tabbar and tabbar["h"] >= 44), str(tabbar))
                    page.click('#tabbar [data-tab="params"]')
                    page.wait_for_timeout(450)
                    sheet = page.evaluate(MEASURE)
                    inspector = sheet["inspector"] or {}
                    check(f"{name}: лист «Параметры» открылся", inspector.get("h", 0) > 200 and inspector.get("y", 0) < height, str(inspector))
                    above = sheet["canvasBottom"] <= (sheet["sheetTop"] or 0) + 1 and sheet["canvasTop"] >= 0
                    check(f"{name}: холст целиком выше листа", above and sheet["canvasVisible"] >= 0.95,
                          f"canvasBottom={sheet['canvasBottom']} sheetTop={sheet['sheetTop']} visible={sheet['canvasVisible']} canvas={sheet['canvas']}")
                    check(f"{name}: открытый лист — dialog", page.evaluate("() => document.querySelector('#inspector').getAttribute('role') === 'dialog' && document.querySelector('#inspector').getAttribute('aria-modal') === 'true'"))
                    for _ in range(12):
                        page.keyboard.press("Tab")
                    trapped = page.evaluate("() => Boolean(document.activeElement.closest('#inspector'))")
                    check(f"{name}: фокус не выходит из открытого листа", trapped)
                    page.keyboard.press("Escape")
                    page.wait_for_timeout(300)
                    check(f"{name}: Escape закрывает лист и возвращает фокус", page.evaluate("() => !document.querySelector('#inspector').dataset.open && document.activeElement.closest('#tabbar') !== null"))
                    page.click('#moreTabBtn')
                    page.wait_for_timeout(450)
                    sidebar = page.evaluate(MEASURE)["sidebar"] or {}
                    check(f"{name}: лист «Проект» виден", sidebar.get("w", 0) > 200 and sidebar.get("h", 0) > 100, str(sidebar))
                    page.screenshot(path=str(SHOTS / f"{name}-sheet.png"))
                    page.keyboard.press("Escape")
                    page.wait_for_timeout(300)
                    check(f"{name}: закрытые листы inert и не держат Tab",
                          page.evaluate("() => document.querySelector('#inspector').inert === true && (document.querySelector('#sidebar').inert === true || !document.querySelector('#moreDialog')?.open)"))
                    # pinch zoom двумя касаниями
                    pinch = page.evaluate(r"""
                    () => {
                      const area = document.querySelector('#canvasScroll');
                      const rect = area.getBoundingClientRect();
                      const cx = rect.left + rect.width / 2;
                      const cy = rect.top + rect.height / 2;
                      const before = window.DSAPP.state.effectiveScale;
                      const fire = (type, id, x, y) => area.dispatchEvent(new PointerEvent(type, {
                        pointerId: id, pointerType: 'touch', clientX: x, clientY: y,
                        bubbles: true, cancelable: true, isPrimary: id === 1
                      }));
                      fire('pointerdown', 1, cx - 20, cy);
                      fire('pointerdown', 2, cx + 20, cy);
                      for (let step = 1; step <= 8; step += 1) {
                        fire('pointermove', 1, cx - 20 - step * 8, cy);
                        fire('pointermove', 2, cx + 20 + step * 8, cy);
                      }
                      fire('pointerup', 1, cx - 84, cy);
                      fire('pointerup', 2, cx + 84, cy);
                      return {before, after: window.DSAPP.state.effectiveScale};
                    }""")
                    check(f"{name}: pinch zoom увеличивает масштаб", pinch["after"] > pinch["before"] * 1.5, str(pinch))
                    # маска доступна из таббара
                    page.click('#tabbar [data-tab="mask"]')
                    page.wait_for_timeout(500)
                    mask_state = page.evaluate("""() => {
                      const panel = document.querySelector('#inspector');
                      const maskPage = panel && panel.querySelector('.page[data-page="mask"]');
                      const visibleButtons = maskPage
                        ? [...maskPage.querySelectorAll('button')].filter((btn) => btn.getClientRects().length).length
                        : 0;
                      return {
                        open: panel.dataset.open === '1',
                        tools: visibleButtons,
                        visible: panel.getBoundingClientRect().height > 100,
                        active: maskPage ? maskPage.hasAttribute('data-active') : false
                      };
                    }""")
                    check(f"{name}: маска открывается и инструменты на месте",
                          mask_state["open"] and mask_state["tools"] >= 2 and mask_state["visible"] and mask_state["active"],
                          str(mask_state))
                    page.keyboard.press("Escape")
                    page.wait_for_timeout(250)
                    page.click("#exportBtn")
                    page.wait_for_timeout(450)
                    export_state = page.evaluate("""() => {
                      const dialog = document.querySelector('#exportDialog');
                      const confirm = document.querySelector('#exportConfirm');
                      return {open: dialog.open, confirm: confirm && !confirm.disabled, fits: dialog.getBoundingClientRect().bottom <= innerHeight + 1};
                    }""")
                    check(f"{name}: экспорт доступен с телефона", export_state["open"] and export_state["confirm"] and export_state["fits"], str(export_state))
                    page.evaluate("() => [...document.querySelectorAll('dialog[open]')].forEach((d) => d.close())")
                else:
                    check(f"{name}: кнопки «Экспорт» и «Открыть» видны", bool(info["exportBtn"] and info["exportBtn"]["w"] > 40), str(info["exportBtn"]))
                page.evaluate("() => document.querySelector('#exportBtn').click()")
                page.wait_for_timeout(450)
                dialog = page.evaluate("""() => {
                  const el = document.querySelector('#exportDialog');
                  if (!el || !el.open) return null;
                  const r = el.getBoundingClientRect();
                  return {x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
                          right: Math.round(r.right), bottom: Math.round(r.bottom),
                          fits: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
                          scrolls: el.scrollHeight > el.clientHeight + 2};
                }""")
                check(f"{name}: диалог экспорта вписан в экран", bool(dialog and dialog["fits"]), str(dialog))
                page.screenshot(path=str(SHOTS / f"{name}-export.png"))
                page.evaluate("() => [...document.querySelectorAll('dialog[open]')].forEach((d) => d.close())")
                check(f"{name}: консоль без ошибок", not errors, str(errors[:3]))
                page.close()

            # ------------------------------------------------- доступность (A11y)
            page, errors = new_page(1440, 900)
            dialogs = page.evaluate("""() => ['exportDialog','projectDialog','batchDialog','presetDialog','recoveryDialog'].map((id) => {
              const el = document.getElementById(id);
              const label = el && el.getAttribute('aria-labelledby');
              const target = label ? document.getElementById(label) : null;
              return {id, label, resolved: Boolean(target && target.textContent.trim())};
            })""")
            check("A11y: у диалогов есть доступные имена", all(item["resolved"] for item in dialogs), json.dumps(dialogs, ensure_ascii=False))

            page.evaluate("() => DSAPP.setPage('params')")
            page.wait_for_timeout(300)
            live = page.evaluate("""() => {
              const status = document.getElementById('statusText');
              const progress = document.getElementById('progress');
              return {
                live: status.getAttribute('aria-live'),
                role: status.getAttribute('role'),
                progressRole: progress.getAttribute('role'),
                progressMin: progress.getAttribute('aria-valuemin'),
                progressMax: progress.getAttribute('aria-valuemax')
              };
            }""")
            check("A11y: статус — live-регион, прогресс — progressbar",
                  live["live"] == "polite" and live["role"] == "status" and live["progressRole"] == "progressbar",
                  json.dumps(live, ensure_ascii=False))
            page.evaluate("() => { DSAPP.announce('Проверка', true); }")
            page.wait_for_timeout(200)
            check("A11y: ошибка объявляется assertive", page.evaluate("() => document.getElementById('toast').getAttribute('aria-live') === 'assertive'"))

            ranges = page.evaluate("""() => {
              const inputs = [...document.querySelectorAll('#paramsPanel input[type=range]')];
              return inputs.slice(0, 6).map((input) => {
                const row = input.closest('.prow, .opt-row');
                const shown = row ? (row.querySelector('.pval') || row.querySelector('.opt-value'))?.textContent.trim() : null;
                return {label: input.getAttribute('aria-label'), valueText: input.getAttribute('aria-valuetext'), shown};
              });
            }""")
            ranges_ok = bool(ranges) and all(
                item["valueText"] and item["shown"] and item["valueText"].replace(" ", "").startswith(item["shown"].replace(" ", ""))
                for item in ranges
            )
            check("A11y: у ползунков aria-valuetext совпадает с экраном", ranges_ok, json.dumps(ranges[:3], ensure_ascii=False))

            splitter = page.evaluate("""() => {
              const el = document.getElementById('sideSplitter');
              if (!el) return null;
              const rect = el.getBoundingClientRect();
              return {w: Math.round(rect.width), now: el.getAttribute('aria-valuenow'), min: el.getAttribute('aria-valuemin'), max: el.getAttribute('aria-valuemax')};
            }""")
            check("A11y: у сплиттера есть значение и зона нажатия",
                  bool(splitter and splitter["now"] and splitter["min"] and splitter["max"] and splitter["w"] >= 24),
                  str(splitter))

            # Клавиатурное кольцо проверяем по CSS: после закрытия мобильных
            # страниц окно headless-браузера теряет фокус, и Tab не перемещает
            # activeElement. Смысл проверки — что кольцо вообще определено для
            # :focus-visible и не «none».
            ring_rule = page.evaluate("""() => {
              const found = [];
              for (const sheet of Array.from(document.styleSheets)) {
                let rules = [];
                try { rules = Array.from(sheet.cssRules || []); } catch (error) { continue; }
                for (const rule of rules) {
                  if (!rule.selectorText || !rule.selectorText.includes(':focus-visible')) continue;
                  const style = rule.style;
                  found.push({
                    selector: rule.selectorText,
                    outline: style.outlineStyle || style.outline || '',
                    shadow: style.boxShadow || ''
                  });
                }
              }
              return found;
            }""")
            visible_ring = [item for item in ring_rule if (item["outline"] and item["outline"] != "none") or item["shadow"]]
            check("A11y: фокус видим с клавиатуры (правило :focus-visible)",
                  bool(visible_ring), str(visible_ring[:3]) if visible_ring else str(ring_rule[:3]))

            border = page.evaluate("""() => {
              const el = document.querySelector('#searchInput') || document.querySelector('#paramsPanel input[type=range]');
              const cs = getComputedStyle(el);
              return {border: cs.borderColor, background: cs.backgroundColor};
            }""")
            check("A11y: граница поля ввода задана (3:1 проверяется статически)", bool(border and border["border"]), str(border))

            # ------------------------------------------- i18n: EN не оставляет RU
            en_page, en_errors = new_page(1440, 900, lang="en")
            def cyrillic_visible(page_obj) -> list[str]:
                return page_obj.evaluate(r"""() => {
                  const cyr = /[А-Яа-яЁё]/;
                  const found = [];
                  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
                  let node;
                  while ((node = walker.nextNode())) {
                    const text = (node.textContent || '').trim();
                    if (!text || !cyr.test(text)) continue;
                    const el = node.parentElement;
                    if (!el || el.closest('script, style, [hidden], [aria-hidden="true"]')) continue;
                    const r = el.getBoundingClientRect();
                    const cs = getComputedStyle(el);
                    if (r.width < 1 || r.height < 1 || cs.display === 'none' || cs.visibility === 'hidden') continue;
                    found.push(text.slice(0, 80));
                  }
                  for (const el of document.querySelectorAll('[title], [aria-label], [placeholder], [alt]')) {
                    if (el.closest('script, style, [hidden], [aria-hidden="true"]')) continue;
                    const r = el.getBoundingClientRect();
                    if (r.width < 1 || r.height < 1) continue;
                    for (const name of ['title', 'aria-label', 'placeholder', 'alt']) {
                      const value = el.getAttribute(name);
                      if (value && cyr.test(value)) found.push(value.slice(0, 80));
                    }
                  }
                  return found;
                }""")
            en_states = {}
            en_states["main"] = cyrillic_visible(en_page)
            for tab in ["params", "library", "pipeline", "mask"]:
                en_page.evaluate(f"() => document.querySelector('.rail-btn[data-page=\"{tab}\"]')?.click()")
                en_page.wait_for_timeout(350)
                en_states[tab] = cyrillic_visible(en_page)
            en_page.evaluate("() => document.querySelector('#exportBtn').click()")
            en_page.wait_for_timeout(450)
            en_states["export"] = cyrillic_visible(en_page)
            en_page.evaluate("() => [...document.querySelectorAll('dialog[open]')].forEach((d) => d.close())")
            en_page.evaluate("() => document.querySelector('#moreBtn').click()")
            en_page.wait_for_timeout(450)
            en_states["more"] = cyrillic_visible(en_page)
            en_page.evaluate("() => [...document.querySelectorAll('dialog[open]')].forEach((d) => d.close())")
            en_bad = {key: value[:5] for key, value in en_states.items() if value}
            check("i18n: в EN нет русского текста и подписей", not en_bad, json.dumps(en_bad, ensure_ascii=False)[:600])

            en_mobile, _ = new_page(390, 844, lang="en")
            en_mobile.click('#tabbar [data-tab="params"]')
            en_mobile.wait_for_timeout(400)
            mobile_ru = cyrillic_visible(en_mobile)
            check("i18n: мобильный лист в EN без русского", not mobile_ru, str(mobile_ru[:5]))
            mobile_clip = en_mobile.evaluate("""() => [...document.querySelectorAll('.tab-btn span, .rail-btn, .chip, .seg-btn')]
              .filter((el) => el.getClientRects().length && el.scrollWidth > el.clientWidth + 2).length""")
            check("i18n: EN-подписи не обрезаны на 390 px", mobile_clip == 0, f"clipped={mobile_clip}")
            en_page.close()
            en_mobile.close()

            # ------------------------------------------------- производительность
            page, errors = new_page(1440, 900)
            page.evaluate("() => DSAPP.setPage('params')")
            page.wait_for_timeout(300)
            initial_status = page.inner_text(".statusbar")
            found = re.search(r"(\d+) мс", initial_status)
            initial_ms = int(found.group(1)) if found else 0
            check("Perf: первое превью посчитано worker'ом", "Web Worker" in initial_status and initial_ms > 0, initial_status.replace("\n", " | "))

            repeat = page.evaluate(RENDER_WAIT, "preview")
            repeat_status = page.inner_text(".statusbar")
            check("Perf: повторный рендер берёт весь кэш", "кэш: 3 из 3" in repeat_status, repeat_status.replace("\n", " | "))
            check("Perf: повторный рендер быстрее 120 мс", repeat.get("ms", 9999) < 120, str(repeat))

            change_status = page.evaluate(r"""
            async () => {
              const app = window.DSAPP;
              const step = app.state.pipeline[app.state.pipeline.length - 1];
              const key = Object.keys(step.params)[0];
              step.params[key] = Number(step.params[key]) + 0.01;
              app.renderPreviewNow();
              const started = performance.now();
              while (document.body.classList.contains('is-busy') && performance.now() - started < 15000) {
                await new Promise((resolve) => setTimeout(resolve, 10));
              }
              return document.getElementById('statusText').textContent;
            }""")
            check("Perf: правка последнего параметра считает только хвост", "кэш: 2 из 3" in change_status, change_status)

            burst = page.evaluate(r"""
            async () => {
              const app = window.DSAPP;
              const stampBefore = app.state.renderStamp;
              const started = performance.now();
              for (let i = 0; i < 6; i += 1) {
                const step = app.state.pipeline[app.state.pipeline.length - 1];
                const key = Object.keys(step.params)[0];
                step.params[key] = Number(step.params[key]) + 0.02;
                app.renderPreviewNow();
              }
              while (document.body.classList.contains('is-busy') && performance.now() - started < 20000) {
                await new Promise((resolve) => setTimeout(resolve, 10));
              }
              return {elapsed: Math.round(performance.now() - started), stamps: app.state.renderStamp - stampBefore};
            }""")
            check("Worker: шесть быстрых правок не считают шесть кадров", burst["elapsed"] < 4000 and burst["stamps"] <= 3, str(burst))

            drag = page.evaluate(r"""
            async () => {
              const app = window.DSAPP;
              const input = document.querySelector('#paramsPanel input[type=range]');
              if (!input) return {error: 'no range'};
              const before = app.state.renderStamp;
              let last = before;
              let renders = 0;
              const min = Number(input.min);
              const max = Number(input.max);
              for (let i = 0; i < 36; i += 1) {
                input.value = String(min + (max - min) * (0.15 + 0.6 * Math.abs(Math.sin(i / 6))));
                input.dispatchEvent(new Event('input', {bubbles: true}));
                await new Promise((resolve) => setTimeout(resolve, 25));
                if (app.state.renderStamp !== last) { renders += 1; last = app.state.renderStamp; }
              }
              input.dispatchEvent(new Event('change', {bubbles: true}));
              const started = performance.now();
              while (document.body.classList.contains('is-busy') && performance.now() - started < 30000) {
                await new Promise((resolve) => setTimeout(resolve, 10));
              }
              return {renders, settle: Math.round(performance.now() - started)};
            }""")
            check("Perf: во время перетаскивания кадр обновляется", drag.get("renders", 0) >= 2, str(drag))

            page.evaluate("""() => {
              DSAPP.state.global = {uid: 'global', enabled: true, mask: {shape: 'rect', x: 0.1, y: 0.1, w: 0.5, h: 0.5}};
              DSAPP.state.pipeline = ['dither.error_diffusion', 'retro.scanlines', 'retro.crt', 'retro.vhs'].map((id) => DSAPP.makeStep(id, {}));
              DSAPP.refreshAfterPipeline();
            }""")
            page.wait_for_timeout(300)
            # Даём первому рендеру с маской закончиться и наполнить кэш префиксов:
            # иначе замеряем холодный проход, а не работу кэша.
            page.evaluate(WAIT_IDLE)
            page.wait_for_timeout(200)
            # Явно прогреваем кэш полноразмерным кадром: перед этим тестом могли
            # остаться временные быстрые кадры 900 px, и их ключи не совпадают с
            # полноразмерными. Без прогрева замерялся бы холодный проход.
            page.evaluate("""async () => {
              window.DSAPP.renderPreviewNow({quality: true});
              const started = performance.now();
              while (document.body.classList.contains('is-busy') && performance.now() - started < 30000) {
                await new Promise((resolve) => setTimeout(resolve, 10));
              }
            }""")
            page.evaluate(WAIT_IDLE)
            page.wait_for_timeout(150)
            warm_state = page.evaluate("""() => ({
              status: document.getElementById('statusText').textContent,
              cache: window.DSAPP.state.cacheStats,
              mode: window.DSAPP.state.mode,
              worker: Boolean(window.DSAPP.state.worker),
              steps: window.DSAPP.state.pipeline.length,
              mask: Boolean(window.DSAPP.state.global && window.DSAPP.state.global.mask)
            })""")
            masked = page.evaluate(r"""
            async () => {
              const app = window.DSAPP;
              const step = app.state.pipeline[app.state.pipeline.length - 1];
              const key = Object.keys(step.params)[0];
              const started = performance.now();
              step.params[key] = Number(step.params[key]) + 0.01;
              app.renderPreviewNow();
              while (document.body.classList.contains('is-busy') && performance.now() - started < 30000) {
                await new Promise((resolve) => setTimeout(resolve, 10));
              }
              return {status: document.getElementById('statusText').textContent, ms: Math.round(performance.now() - started)};
            }""")
            check("Perf: кэш работает и с глобальной маской", "кэш: 3 из 4" in masked["status"], f"{masked['status']} | warm={warm_state}")
            found = re.search(r"(\d+) мс", masked["status"])
            worker_ms = int(found.group(1)) if found else 0
            check("Perf: правка при маске быстрее 600 мс (время worker'а)", 0 < worker_ms < 600, f"worker {worker_ms} мс, всего {masked['ms']} мс")

            page.evaluate("""() => {
              DSAPP.state.global = {uid: 'global', enabled: false, mask: null};
              document.querySelector('#histCollapseBtn').click();
              window.__longTasks = [];
            }""")
            page.wait_for_timeout(200)
            page.evaluate(r"""
            async () => {
              for (let i = 0; i < 5; i += 1) {
                const step = window.DSAPP.state.pipeline[window.DSAPP.state.pipeline.length - 1];
                const key = Object.keys(step.params)[0];
                step.params[key] = Number(step.params[key]) + 0.01;
                window.DSAPP.renderPreviewNow();
                await new Promise((resolve) => setTimeout(resolve, 500));
              }
            }""")
            collapsed_tasks = page.evaluate("() => window.__longTasks.slice()")
            check("Perf: свёрнутая гистограмма не блокирует главный поток", all(value < 120 for value in collapsed_tasks), f"longtasks={collapsed_tasks}")

            # -------------------------------------------- большие изображения
            if args.skip_large:
                skip("Большое изображение 4000×3000", "флаг --skip-large")
                skip("Полный рендер 12 Мп", "флаг --skip-large")
            else:
                big = make_image(TMP / "big4000.png", 4000, 3000)
                b64 = base64.b64encode(big.read_bytes()).decode()
                large = page.evaluate(r"""
                async (b64) => {
                  const bin = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
                  const started = performance.now();
                  await DSAPP.loadFile(new File([bin], 'big4000.png', {type: 'image/png'}));
                  while (document.body.classList.contains('is-busy') && performance.now() - started < 120000) {
                    await new Promise((resolve) => setTimeout(resolve, 20));
                  }
                  return {
                    ms: Math.round(performance.now() - started),
                    source: [DSAPP.state.sourceWidth, DSAPP.state.sourceHeight],
                    preview: [DSAPP.state.preview.width, DSAPP.state.preview.height],
                    heap: performance.memory ? performance.memory.usedJSHeapSize : null
                  };
                }""", b64)
                check("Large: 4000×3000 открывается и даёт превью", large["source"] == [4000, 3000] and large["preview"] == [1600, 1200], str(large))
                check("Large: открытие и первое превью быстрее 8 с", large["ms"] < 8000, f"{large['ms']} мс")
                heap_ok = large["heap"] is None or large["heap"] < 800 * 1024 * 1024
                check("Large: пик JS-heap ниже 800 МБ", heap_ok, f"{round((large['heap'] or 0) / 1048576)} МБ")

                page.evaluate("""() => {
                  DSAPP.state.pipeline = ['retro.vhs', 'retro.scanlines', 'dither.error_diffusion'].map((id) => DSAPP.makeStep(id, {}));
                  DSAPP.refreshAfterPipeline();
                }""")
                page.wait_for_timeout(300)
                full = page.evaluate(r"""
                async () => {
                  const started = performance.now();
                  const result = await DSAPP.renderFullResult();
                  return {ms: Math.round(performance.now() - started), size: [result.width, result.height]};
                }""")
                check("Large: полный рендер 12 Мп завершается", full["size"] == [4000, 3000] and full["ms"] < 30000, str(full))

                growing = []
                for _ in range(4):
                    page.evaluate("""() => {
                      const canvas = document.createElement('canvas');
                      canvas.width = 1200;
                      canvas.height = 800;
                      const context = canvas.getContext('2d');
                      context.fillStyle = '#345';
                      context.fillRect(0, 0, 1200, 800);
                      DSAPP.setSource(canvas, 'switch');
                    }""")
                    page.wait_for_timeout(500)
                    # Принудительная сборка перед замером: считаем живую память,
                    # а не мусор, который ещё не успел собраться.
                    page.evaluate("() => { if (typeof window.gc === 'function') window.gc(); }")
                    page.wait_for_timeout(150)
                    growing.append(page.evaluate("() => performance.memory ? performance.memory.usedJSHeapSize : null"))
                have_memory = all(value is not None for value in growing)
                if have_memory:
                    growth = (growing[-1] - growing[0]) / 1048576
                    check("Memory: переключение изображений не растит heap", growth < 80, f"рост {round(growth)} МБ")
                else:
                    skip("Memory: переключение изображений", "performance.memory недоступен")

                page.evaluate("() => window.__urlStats = {created: 0, revoked: 0}")
                page.evaluate("() => DSAPP.state.pipeline = ['retro.vhs'].map((id) => DSAPP.makeStep(id, {}))")
                page.evaluate("() => window.DSAPP.openSample()")
                page.wait_for_timeout(600)
                page.evaluate(WAIT_IDLE)
                page.evaluate("() => [...document.querySelectorAll('dialog[open]')].forEach((d) => d.close())")
                page.evaluate("() => document.querySelector('#exportBtn').click()")
                page.wait_for_timeout(500)
                if not page.evaluate("() => Boolean(document.querySelector('#exportDialog')?.open)"):
                    page.evaluate(WAIT_IDLE)
                    page.evaluate("() => document.querySelector('#exportBtn').click()")
                    page.wait_for_timeout(500)
                with page.expect_download(timeout=60000):
                    page.click("#exportConfirm")
                page.wait_for_timeout(4500)
                urls = page.evaluate("() => window.__urlStats")
                check("Memory: Blob URL освобождаются после экспорта", urls["created"] - urls["revoked"] <= 1, str(urls))

            # ------------------------------------------- worker: фолбэк и очистка
            broken, broken_errors = new_page(1440, 900)
            broken.route("**/worker.js", lambda route: route.abort())
            broken.reload(wait_until="load")
            dismiss_start_screen(broken)
            broken.wait_for_timeout(2500)
            fallback_status = broken.inner_text(".statusbar")
            check("Worker: без worker.js приложение считает в JS-фолбэке",
                  "JS fallback" in fallback_status and "is-busy" not in broken.evaluate("() => document.body.className"),
                  fallback_status.replace("\n", " | "))
            broken.evaluate("() => DSAPP.clearWorkspace()")
            broken.wait_for_timeout(300)
            check("Worker: очистка проекта гасит воркер и холст",
                  broken.evaluate("() => DSAPP.state.worker === null && document.querySelector('#canvas').width === 0"),
                  str(broken.evaluate("() => DSAPP.state.worker")))
            broken.close()

            # ------------------------------------------------- визуальные снимки
            page, errors = new_page(1440, 900)
            page.screenshot(path=str(SHOTS / "desktop-main.png"))
            page.click("#moreBtn")
            page.wait_for_timeout(500)
            page.screenshot(path=str(SHOTS / "desktop-more.png"))
            page.evaluate("() => [...document.querySelectorAll('dialog[open]')].forEach((d) => d.close())")
            page.click("#moreBtn")
            page.wait_for_timeout(300)
            page.click("#helpBtn")
            page.wait_for_timeout(500)
            page.screenshot(path=str(SHOTS / "desktop-help.png"))
            page.evaluate("() => [...document.querySelectorAll('dialog[open]')].forEach((d) => d.close())")
            page.close()

            mob, _ = new_page(390, 844)
            mob.click('#tabbar [data-tab="library"]')
            mob.wait_for_timeout(500)
            mob.screenshot(path=str(SHOTS / "mobile-library.png"))
            mob.evaluate("() => window.DSPRO.closeSheet(true)")
            mob.wait_for_timeout(250)
            mob.click("#exportBtn")
            mob.wait_for_timeout(500)
            mob.screenshot(path=str(SHOTS / "mobile-export.png"))
            mob.close()

            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()

    summary = {
        "passed": passed,
        "failed": failed,
        "skipped": skipped,
        "checks": results,
        "viewports": responsive,
    }
    (SHOTS / "results.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nИтог: {passed} ok, {failed} FAIL, {skipped} skip")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())


