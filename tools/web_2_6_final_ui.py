"""Финальная UI/UX-приёмка Dither Studio Web 2.6.0 (Start Screen, Command Palette,
адаптивная раскладка всех модулей 2.6).

Скрипт поднимает локальный сервер на 8814, открывает приложение в Chromium,
проходит сценарии 1–11 приёмки и складывает скриншоты в
docs/qa/release_2_6_final/. Каждая проверка печатается как PASS/FAIL/WARN с
числами; итоговый JSON — final-ui-report.json.

Запуск:
    .venv\\Scripts\\python.exe tools\\web_2_6_final_ui.py
    .venv\\Scripts\\python.exe tools\\web_2_6_final_ui.py --keep-open
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PORT = 8814
URL = f"http://127.0.0.1:{PORT}/app/"
OUT = ROOT / "docs" / "qa" / "release_2_6_final"
CHROME_DEFAULT = Path(
    r"C:\Users\news-\AppData\Local\ms-playwright\chromium-1234\chrome-win64\chrome.exe"
)
VIEWPORTS = [
    (1920, 1080),
    (1440, 900),
    (1366, 768),
    (1024, 768),
    (768, 1024),
    (430, 932),
    (390, 844),
    (360, 800),
]
MODULES = ["look-lab", "palette-lab", "mask-studio", "command-palette", "snapshots", "showcase"]
HEAD_ACTIONS = "dialog[open] .s26-head-acts .btn, dialog[open] .s26-head > .icon-btn"
KEY_SELECTORS = {
    "start": "#ssCreateBtn, #ssOpenBtn, #ssProjectBtn, #ssEditorBtn, #ssHintsBtn",
    "look-lab": HEAD_ACTIONS,
    "palette-lab": HEAD_ACTIONS,
    "mask-studio": "#mbClose, #maskBrushPanel .btn",
    "command-palette": ".cmd-pal-input, .cmd-pal-row",
    "snapshots": HEAD_ACTIONS,
    "showcase": HEAD_ACTIONS,
}
TAP_SELECTORS = [
    "dialog[open] .s26-head-acts .btn",
    "dialog[open] .s26-head > .icon-btn",
    "dialog[open] .s26-chip",
    "dialog[open] .s26-toolbar .btn",
    "dialog[open] .s26-field input",
    "dialog[open] .s26-field select",
    "#maskBrushPanel .btn",
    "#maskBrushPanel .icon-btn",
    "#maskBrushPanel input",
    "#maskBrushPanel select",
    ".cmd-pal-row",
    ".cmd-pal-input",
    "#startScreen .btn",
    ".ss-demo",
    ".ss-recent-item",
    ".ss-explore-card",
]

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")


class Report:
    def __init__(self) -> None:
        self.rows: list[dict] = []
        self.metrics: dict = {}

    def check(self, name: str, ok: bool, detail: str = "", hard: bool = True) -> None:
        level = "PASS" if ok else ("FAIL" if hard else "WARN")
        self.rows.append({"check": name, "level": level, "detail": detail})
        mark = {"PASS": "ok  ", "FAIL": "FAIL", "WARN": "warn"}[level]
        print(f"  {mark} {name}" + (f" — {detail}" if detail else ""))

    def note(self, name: str, value) -> None:
        self.rows.append({"check": name, "level": "INFO", "detail": str(value)})
        print(f"  info {name}: {value}")

    def summary(self) -> int:
        fails = [row for row in self.rows if row["level"] == "FAIL"]
        warns = [row for row in self.rows if row["level"] == "WARN"]
        passes = [row for row in self.rows if row["level"] == "PASS"]
        print(f"\nИтого: {len(passes)} PASS, {len(fails)} FAIL, {len(warns)} WARN")
        OUT.mkdir(parents=True, exist_ok=True)
        payload = {"rows": self.rows, "metrics": self.metrics}
        (OUT / "final-ui-report.json").write_text(
            json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        for row in fails:
            print(f"  FAIL: {row['check']} — {row['detail']}")
        return 1 if fails else 0


def wait_server(url: str, timeout: float = 20.0) -> None:
    start = time.time()
    while time.time() - start < timeout:
        try:
            urllib.request.urlopen(url, timeout=1)
            return
        except Exception:
            time.sleep(0.2)
    raise SystemExit(f"сервер не поднялся: {url}")


def launch(chromium: str | None):
    if chromium:
        return {"executable_path": chromium}
    if CHROME_DEFAULT.is_file():
        return {"executable_path": str(CHROME_DEFAULT)}
    return {}


class App:
    """Одна страница приложения с удобными переходами."""

    def __init__(self, page, report: Report) -> None:
        self.page = page
        self.report = report

    def js(self, script: str, *args):
        return self.page.evaluate(script, *args)

    def start_visible(self) -> bool:
        return self.js(
            """() => { const n = document.getElementById('startScreen');
                 return Boolean(n) && !n.hidden && getComputedStyle(n).display !== 'none'; }"""
        )

    def show_start(self) -> None:
        self.js("() => window.DSA_START.show()")
        self.page.wait_for_timeout(250)

    def close_start(self) -> None:
        self.js("() => window.DSA_START.hide(true)")
        self.page.wait_for_timeout(150)

    def close_extra(self) -> None:
        self.js(
            """() => document.querySelectorAll('dialog[open]')
                 .forEach((dialog) => { if (dialog.dataset.s26workspace !== 'command-palette') dialog.close(); })"""
        )
        self.page.wait_for_timeout(200)

    def close_all(self) -> None:
        self.js("() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())")
        self.page.wait_for_timeout(200)

    def open_module(self, module_id: str, wait: int = 800) -> None:
        self.js("(id) => window.DSSTUDIO.openModule(id)", module_id)
        for _ in range(30):
            if self.js("(id) => Boolean(document.querySelector(`dialog[open][data-s26workspace=\"${id}\"]`))", module_id):
                break
            self.page.wait_for_timeout(100)
        self.page.wait_for_timeout(wait)

    def doc(self) -> dict:
        return self.js(
            """() => { const s = window.DSAPP.state;
                 return { name: document.getElementById('docName').textContent,
                          projectName: s.projectName || '',
                          pipeline: s.pipeline.map((step) => step.effect),
                          sourceName: s.sourceName || '',
                          hasDocument: Boolean(s.sourceCanvas),
                          docToken: [s.sourceName, s.sourceWidth, s.sourceHeight,
                                     s.sourceBytes ? s.sourceBytes.length : 0].join('|') }; }"""
        )

    def open_demo(self, demo_id: str, wait: int = 1600) -> dict:
        self.js("(id) => document.querySelector(`[data-demo=\"${id}\"]`).click()", demo_id)
        self.page.wait_for_timeout(wait)
        return self.demo_state()

    def demo_state(self) -> dict:
        return self.js(
            """() => {
              const A = window.DSA;
              const S = window.DSAPP.state;
              const bad = [];
              S.pipeline.forEach((step) => {
                const def = A.effects[step.effect];
                if (!def) { bad.push('нет эффекта ' + step.effect); return; }
                const params = step.params || {};
                (def.params || []).forEach((p) => { if (!(p.key in params)) bad.push(step.effect + '.' + p.key); });
              });
              const img = S.preview;
              let std = null, mean = null;
              if (img && img.data) {
                const d = img.data; let sum = 0, sumSq = 0, n = 0;
                for (let i = 0; i < d.length; i += 4) {
                  if (d[i + 3] === 0) continue;
                  const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
                  sum += l; sumSq += l * l; n += 1;
                }
                if (n) { mean = sum / n; std = Math.sqrt(Math.max(0, sumSq / n - mean * mean)); }
              }
              return { name: document.getElementById('docName').textContent,
                       sourceName: S.sourceName || '',
                       effects: S.pipeline.map((step) => step.effect),
                       steps: S.pipeline.length, bad,
                       previewStd: std, previewMean: mean,
                       width: S.sourceWidth, height: S.sourceHeight };
            }"""
        )


# ---------------------------------------------------------------- JS-фрагменты
VISIBLE_JS = """
(selector) => {
  const nodes = Array.from(document.querySelectorAll(selector));
  if (!nodes.length) return { present: false, visible: 0, samples: [] };
  let visible = 0;
  const samples = [];
  nodes.forEach((node) => {
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const onScreen = rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden'
      && style.display !== 'none' && rect.bottom > 0 && rect.right > 0
      && rect.top < innerHeight && rect.left < innerWidth;
    if (!onScreen) return;
    const x = Math.min(innerWidth - 2, Math.max(1, rect.left + rect.width / 2));
    const y = Math.min(innerHeight - 2, Math.max(1, rect.top + rect.height / 2));
    const hit = document.elementFromPoint(x, y);
    const covered = !hit || !(node === hit || node.contains(hit) || hit.contains(node));
    if (!covered) visible += 1;
    else if (samples.length < 3) samples.push((node.className || node.id) + ' перекрыт ' + (hit && hit.className));
  });
  return { present: true, visible, samples };
}
"""

OVERFLOW_JS = """
() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth,
         bodyScroll: document.body.scrollWidth, scrollHeight: document.documentElement.scrollHeight })
"""

TAP_JS = """
(selectors) => {
  const out = [];
  const seen = new Set();
  selectors.forEach((selector) => {
    document.querySelectorAll(selector).forEach((node) => {
      if (seen.has(node)) return;
      seen.add(node);
      const style = getComputedStyle(node);
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return;
      const type = String(node.getAttribute('type') || '');
      let target = node;
      // Тап-таргет чекбокса — его <label>, если она есть.
      if ((type === 'checkbox' || type === 'radio') && node.labels && node.labels.length) target = node.labels[0];
      const rect = target.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const text = (node.textContent || '').trim();
      const aria = String(node.getAttribute('aria-label') || node.getAttribute('title') || '').trim();
      out.push({ selector, tag: node.tagName.toLowerCase(), cls: String(node.className || '').slice(0, 40),
                 type, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10,
                 hasText: text.length > 0, hasLabel: aria.length > 0,
                 html: node.outerHTML.slice(0, 90),
                 label: (aria || text).slice(0, 28) });
    });
  });
  return out;
}
"""

TOKENS_JS = """
() => {
  const style = getComputedStyle(document.documentElement);
  const names = ['--ds-paper', '--ds-paper-2', '--ds-paper-3', '--ds-mat', '--ds-rose',
                 '--ds-rose-soft', '--ds-ink', '--ds-ink-2', '--ds-line', '--ds-line-soft',
                 '--ds-line-hover', '--ds-line-control', '--ds-danger', '--ds-warning',
                 '--ds-r-xs', '--ds-r-sm', '--ds-r-md', '--ds-r-lg', '--ds-r-pill'];
  const values = {};
  names.forEach((name) => { values[name] = style.getPropertyValue(name).trim(); });
  return values;
}
"""

STYLE_SAMPLE_JS = """
(selectors) => {
  const out = [];
  selectors.forEach((selector) => {
    document.querySelectorAll(selector).forEach((node) => {
      const rect = node.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const style = getComputedStyle(node);
      out.push({ selector, cls: String(node.className || '').slice(0, 36),
                 bg: style.backgroundColor, radius: style.borderTopLeftRadius,
                 h: Math.round(rect.height * 10) / 10, w: Math.round(rect.width * 10) / 10 });
    });
  });
  return out;
}
"""


# --------------------------------------------------------------------- сценарии
def check_boot(app: App, report: Report) -> None:
    page = app.page
    print("\n[1] Стартовый экран: загрузка, сеть, Esc")
    report.check("стартовый экран показан сам при загрузке", app.start_visible())
    requests = app.js("() => performance.getEntriesByType('resource').map((e) => e.name)")
    host = urllib.parse.urlparse(URL).netloc
    external = [url for url in requests if urllib.parse.urlparse(url).netloc not in ("", host)]
    report.check(
        "стартовый экран не требует сетевой загрузки",
        not external,
        f"ресурсов {len(requests)}, внешних {len(external)}" + (f": {external[:3]}" if external else ""),
    )
    before = app.doc()
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    after = app.doc()
    report.check("Esc закрывает стартовый экран", not app.start_visible())
    report.check(
        "Esc не теряет документ",
        before["name"] == after["name"] and before["pipeline"] == after["pipeline"],
        f"{after['name']} · шагов {len(after['pipeline'])}",
    )
    app.show_start()
    app.js("() => document.getElementById('ssEditorBtn').click()")
    page.wait_for_timeout(400)
    after2 = app.doc()
    report.check(
        "«В редактор» закрывает экран и сохраняет документ",
        (not app.start_visible()) and after2["name"] == before["name"] and after2["pipeline"] == before["pipeline"],
        f"{after2['name']} · шагов {len(after2['pipeline'])}",
    )


def check_demos(app: App, report: Report) -> None:
    page = app.page
    print("\n[2] Шесть демо: кадр, стек, контраст, повтор, round-trip")
    demos = app.js("() => window.DSA_START.DEMOS.map((d) => ({ id: d.id, title: d.title, steps: d.steps.map((s) => s.effect) }))")
    report.check("в модели шесть демо", len(demos) == 6, ", ".join(d["title"] for d in demos))
    cards = app.js("() => Array.from(document.querySelectorAll('[data-demo]')).map((n) => n.dataset.demo)")
    report.check("на экране шесть карточек демо", len(cards) == 6, ", ".join(cards))

    problems: list[str] = []
    for demo in demos:
        app.show_start()
        app.open_demo(demo["id"])
        state = app.demo_state()
        ok = (
            demo["title"] in state["name"]
            and state["steps"] == len(demo["steps"])
            and state["effects"] == demo["steps"]
            and not state["bad"]
            and state["previewStd"] is not None
            and state["previewStd"] > 5
        )
        if not ok:
            problems.append(
                f"{demo['id']}: name={state['name']!r} steps={state['steps']}/{len(demo['steps'])} "
                f"bad={state['bad'][:2]} std={state['previewStd']}"
            )
        report.note(
            f"демо {demo['id']}",
            f"{state['name']} · {state['width']}×{state['height']} · шагов {state['steps']} · контраст {state['previewStd']:.1f}",
        )
    report.check("все шесть демо открывают кадр, валидный стек и непустое изображение", not problems, "; ".join(problems))

    # повторное открытие того же демо
    app.show_start()
    app.open_demo("engraving-landscape")
    first = app.demo_state()
    app.show_start()
    app.open_demo("engraving-landscape")
    second = app.demo_state()
    report.check(
        "повторное открытие демо работает",
        second["steps"] == first["steps"] and second["effects"] == first["effects"] and second["previewStd"] > 5,
        f"шагов {second['steps']}, контраст {second['previewStd']:.1f}",
    )

    # сохранение демо в проект + download/upload round-trip
    app.show_start()
    app.open_demo("risograph-poster")
    saved_pipeline = app.demo_state()["effects"]
    app.show_start()
    app.js("() => document.getElementById('ssProjectBtn').click()")
    page.wait_for_timeout(600)
    target = ROOT / ".tmp" / "playwright-qa-ui" / "roundtrip.dstudio"
    target.parent.mkdir(parents=True, exist_ok=True)
    download_ok = False
    try:
        with page.expect_download(timeout=20000) as info:
            app.js(
                """() => { const input = document.getElementById('projectNameInput');
                     if (input) input.value = 'QA 2.6 roundtrip';
                     document.getElementById('projectSaveConfirm').click(); }"""
            )
        download = info.value
        download.save_as(str(target))
        download_ok = True
        report.note("скачан проект", f"{download.suggested_filename} → {target.name}")
    except Exception as error:  # noqa: BLE001
        report.check("демо сохраняется в .dstudio", False, str(error)[:160])
    if download_ok:
        report.check("демо сохраняется в .dstudio", target.is_file() and target.stat().st_size > 1000,
                     f"{target.stat().st_size} байт")
        app.close_all()
        app.js("() => window.DSAPP.clearWorkspace()")
        page.wait_for_timeout(500)
        cleared = app.doc()
        page.set_input_files("#projectInput", str(target))
        page.wait_for_timeout(2600)
        restored = app.doc()
        report.check(
            "быстрый round-trip .dstudio: download + upload",
            restored["projectName"] == "QA 2.6 roundtrip" and restored["pipeline"] == saved_pipeline,
            f"после очистки {cleared['name']!r} → проект {restored['projectName']!r}, "
            f"кадр {restored['name']!r}, шагов {len(restored['pipeline'])}",
        )


def check_recent(app: App, report: Report) -> None:
    page = app.page
    print("\n[3] Недавние проекты")
    fresh = app.js(
        """async () => { const store = window.DSSTORE;
             if (!store || typeof store.listProjects !== 'function') return null;
             const rows = await store.listProjects(8);
             return rows.map((row) => ({ id: row.id, name: row.name, steps: row.steps })); }"""
    )
    report.note("проекты в IndexedDB", fresh)
    app.show_start()
    page.wait_for_timeout(700)
    items = app.js("() => Array.from(document.querySelectorAll('.ss-recent-item')).map((n) => n.textContent.trim())")
    empty = app.js("() => Array.from(document.querySelectorAll('.ss-empty')).map((n) => n.textContent.trim())")
    if not fresh:
        report.check("пустой список недавних честно объяснён", len(items) == 0 and bool(empty), empty[:1])
    else:
        report.check("сохранённый проект появился в недавних", len(items) >= 1, "; ".join(items[:3]))
        app.js("() => window.DSAPP.clearWorkspace()")
        page.wait_for_timeout(600)
        cleared = app.doc()
        app.show_start()
        page.wait_for_timeout(700)
        app.js("() => document.querySelector('.ss-recent-item').click()")
        page.wait_for_timeout(2800)
        after = app.doc()
        report.check(
            "клик по недавнему открывает проект",
            after["projectName"] == "QA 2.6 roundtrip" and after["hasDocument"] and after["pipeline"],
            f"до клика {cleared['name']!r} → проект {after['projectName']!r}, "
            f"кадр {after['name']!r}, шагов {len(after['pipeline'])}",
        )
    # Стартовый экран должен оставаться открытым и при открытом документе (повторный показ из UI).
    app.show_start()
    page.wait_for_timeout(1300)
    report.check(
        "повторно открытый стартовый экран не закрывается сам при открытом документе",
        app.start_visible(),
        f"документ: {app.doc()['name']!r}",
    )


def check_onboarding(app: App, report: Report) -> None:
    page = app.page
    print("\n[4] Онбординг: пять шагов, закрытие, localStorage, повторный вход")
    app.show_start()
    page.wait_for_timeout(400)
    cards = app.js("() => Array.from(document.querySelectorAll('.ss-explore-card')).map((n) => n.textContent.trim())")
    report.check("Explore показывает подключённые модули 2.6", len(cards) >= 6, f"карточек: {len(cards)} — {cards}")
    app.js(
        """() => { const card = Array.from(document.querySelectorAll('.ss-explore-card'))
              .find((node) => node.textContent.includes('Palette'));
            if (card) card.click(); }"""
    )
    page.wait_for_timeout(900)
    opened = app.js(
        "() => Array.from(document.querySelectorAll('dialog[open]')).map((d) => d.dataset.s26workspace)"
    )
    report.check("карточка Smart Palette Lab открывает модуль palette-lab 2.6", "palette-lab" in opened, str(opened))
    app.close_all()
    app.js("() => localStorage.removeItem('ds.onboarding.done')")
    app.show_start()
    page.wait_for_timeout(300)
    panel_hidden = app.js("() => document.getElementById('ssOnboard').hidden")
    report.check("подсказки показываются при первом заходе", panel_hidden is False)
    steps = []
    for _ in range(5):
        steps.append(
            app.js(
                """() => ({ label: document.querySelector('#ssOnboard .ss-step').textContent,
                            title: document.querySelector('#ssOnboard .ss-onboard-title').textContent,
                            next: document.querySelector('#ssOnboard .btn.accent').textContent })"""
            )
        )
        if len(steps) < 5:
            app.js("() => document.querySelector('#ssOnboard .btn.accent').click()")
            page.wait_for_timeout(150)
    labels = [step["label"] for step in steps]
    report.note("шаги онбординга", labels)
    report.check(
        "онбординг — пять шагов с нумерацией и кнопкой «Понятно» на последнем",
        labels == [f"Шаг {i} из 5" for i in range(1, 6)] and steps[-1]["next"] in ("Понятно", "Got it"),
        f"{labels} · кнопка {steps[-1]['next']!r}",
    )
    app.js("() => document.querySelector('#ssOnboard .btn.accent').click()")
    page.wait_for_timeout(250)
    stored = app.js("() => localStorage.getItem('ds.onboarding.done')")
    hidden = app.js("() => document.getElementById('ssOnboard').hidden")
    report.check("завершение пишет ds.onboarding.done и прячет панель", stored == "1" and hidden is True,
                 f"localStorage={stored!r}, hidden={hidden}")
    app.close_start()
    app.show_start()
    page.wait_for_timeout(300)
    report.check("после завершения подсказки не появляются снова",
                 app.js("() => document.getElementById('ssOnboard').hidden") is True)
    reopen = app.js("() => Boolean(document.getElementById('ssHintsBtn'))")
    report.check("есть кнопка «Показать подсказки» для повторного открытия", reopen)
    if reopen:
        app.js("() => document.getElementById('ssHintsBtn').click()")
        page.wait_for_timeout(300)
        shown = app.js("() => !document.getElementById('ssOnboard').hidden")
        label = app.js("() => document.querySelector('#ssOnboard .ss-step').textContent")
        report.check("кнопка возвращает подсказки на первый шаг", shown and label.endswith("1 из 5"),
                     f"hidden={not shown}, {label!r}")
    # «Пропустить» закрывает и фиксирует состояние
    app.js("() => localStorage.removeItem('ds.onboarding.done')")
    app.close_start()
    app.show_start()
    page.wait_for_timeout(250)
    app.js("() => document.querySelectorAll('#ssOnboard .btn.ghost')[0].click()")
    page.wait_for_timeout(250)
    report.check(
        "«Пропустить» закрывает подсказки и пишет состояние",
        app.js("() => document.getElementById('ssOnboard').hidden") is True
        and app.js("() => localStorage.getItem('ds.onboarding.done')") == "1",
    )


def read_palette(app: App) -> dict:
    return app.js(
        """() => {
          const dialog = document.querySelector('dialog.cmd-pal[open]');
          if (!dialog) return { open: false };
          return {
            open: true,
            count: (dialog.querySelector('.cmd-pal-count') || {}).textContent || '',
            rows: Array.from(dialog.querySelectorAll('.cmd-pal-row')).map((row) => ({
              name: (row.querySelector('.cmd-pal-name') || {}).textContent || '',
              cat: (row.querySelector('.cmd-pal-cat') || {}).textContent || '',
              why: (row.querySelector('.cmd-pal-why') || {}).textContent || '',
              off: row.classList.contains('is-off'),
              active: row.classList.contains('is-active')
            })),
            empty: !dialog.querySelector('.cmd-pal-empty').hidden,
            emptyText: (dialog.querySelector('.cmd-pal-empty') || {}).textContent || '',
            activeId: document.activeElement && document.activeElement.id
          };
        }"""
    )


def search(app: App, query: str, wait: int = 260) -> dict:
    app.page.fill("input.cmd-pal-input", query)
    app.page.wait_for_timeout(wait)
    return read_palette(app)


def check_palette(app: App, report: Report) -> None:
    page = app.page
    print("\n[5] Command Palette: Ctrl+K, поля ввода, Esc и фокус")
    app.close_start()
    page.evaluate(
        """() => { window.__ck = null;
             document.addEventListener('keydown', (event) => {
               if ((event.ctrlKey || event.metaKey) && String(event.key || '').toLowerCase() === 'k') {
                 window.__ck = { prevented: event.defaultPrevented,
                                 target: (event.target && (event.target.id || event.target.tagName)) || '' };
               }
             }); }"""
    )
    page.keyboard.press("Control+k")
    page.wait_for_timeout(450)
    report.check("Ctrl+K открывает палитру", read_palette(app)["open"])
    page.keyboard.press("Escape")
    page.wait_for_timeout(350)
    report.check("Esc закрывает палитру", not read_palette(app)["open"])

    app.js("() => document.getElementById('searchInput').focus()")
    page.keyboard.press("Control+k")
    page.wait_for_timeout(350)
    ck = page.evaluate("() => window.__ck")
    report.check(
        "Ctrl+K в текстовом поле не перехватывается",
        (not read_palette(app)["open"]) and ck is not None and ck["prevented"] is False,
        f"target={ck and ck['target']}, prevented={ck and ck['prevented']}",
    )
    app.js("() => document.getElementById('searchInput').blur()")
    app.js("() => document.getElementById('openBtn').focus()")
    app.js("() => window.DSSTUDIO.openModule('command-palette')")
    page.wait_for_timeout(450)
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    focus_back = page.evaluate("() => document.activeElement && document.activeElement.id")
    report.check("Esc возвращает фокус на элемент, с которого открыли", focus_back == "openBtn", f"фокус: {focus_back!r}")

    # Палитра поверх стартового экрана: ровно один модальный слой, старт не
    # закрывается сам и после Esc возвращается.
    app.show_start()
    page.wait_for_timeout(300)
    page.evaluate("() => document.getElementById('ssTitle').focus()")
    page.keyboard.press("Control+k")
    page.wait_for_timeout(1200)
    layering = app.js(
        """() => {
          const dialog = document.querySelector('dialog.cmd-pal[open]');
          const input = dialog && dialog.querySelector('.cmd-pal-input');
          const start = document.getElementById('startScreen');
          let onTop = false;
          if (input) {
            const rect = input.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            onTop = Boolean(hit && (hit === input || input.contains(hit) || (dialog.contains(hit))));
          }
          return { dialogs: document.querySelectorAll('dialog[open]').length,
                   startVisible: Boolean(start) && !start.hidden,
                   onTop };
        }"""
    )
    report.check(
        "палитра открывается поверх стартового экрана и не плодит слои",
        layering["dialogs"] == 1 and layering["startVisible"] and layering["onTop"],
        str(layering),
    )
    page.keyboard.press("Escape")
    page.wait_for_timeout(500)
    report.check("после Esc стартовый экран остаётся на месте", app.start_visible())
    app.close_start()

    print("\n[6] Поиск RU и EN, состояние «ничего не найдено»")
    expected_ru = {
        "look": ("module:look-lab", "Look Lab"),
        "палитра": ("module:palette-lab", "Palette Lab"),
        "маск": ("module:mask-studio", "Brush Mask Studio"),
        "снимк": ("module:snapshots", "Снимки"),
        "экспорт": ("doc.export", "Экспорт"),
    }
    app.open_module("command-palette", wait=500)
    for query, (_, label) in expected_ru.items():
        state = search(app, query)
        rows = state["rows"]
        top = rows[0]["name"] if rows else "—"
        hit = any(label in row["name"] for row in rows)
        report.check(f"поиск RU «{query}» находит {label}", hit, f"первым: {top}; строк {len(rows)}")
    state = search(app, "ъъъъъ")
    report.check(
        "not-found: пустое состояние вместо пустого списка",
        state["empty"] and not state["rows"] and state["count"] == "0",
        f"count={state['count']!r}, empty={state['empty']}",
    )
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)

    app.js("() => window.DS_I18N.setLanguage('en')")
    page.wait_for_timeout(600)
    app.open_module("command-palette", wait=500)
    expected_en = {"look": "Look Lab", "palette": "Palette Lab", "mask": "Mask", "snapshot": "Snapshots", "export": "Export"}
    for query, label in expected_en.items():
        state = search(app, query)
        names = [row["name"] for row in state["rows"]]
        report.check(f"поиск EN «{query}» находит {label}", any(label.lower() in name.lower() for name in names),
                     f"строки: {names[:4]}")
    app.js("() => window.DS_I18N.setLanguage('ru')")
    page.wait_for_timeout(500)
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)

    print("\n[7] Контекст: без документа команды недоступны с причиной")
    app.js("() => window.DSAPP.clearWorkspace()")
    page.wait_for_timeout(700)
    doc = app.doc()
    report.check("рабочая область очищена", not doc["hasDocument"], f"документ: {doc['name']!r}")
    app.open_module("command-palette", wait=500)
    state = search(app, "экспорт")
    export_row = next((row for row in state["rows"] if "Экспорт" in row["name"]), None)
    report.check(
        "без документа «Экспорт» недоступен с причиной",
        export_row is not None and export_row["off"] and bool(export_row["why"]),
        f"строка: {export_row}",
    )
    before = app.doc()
    page.keyboard.press("Enter")
    page.wait_for_timeout(500)
    after = app.doc()
    still_open = read_palette(app)["open"]
    report.check(
        "Enter на недоступной команде не выполняет её",
        still_open and after["pipeline"] == before["pipeline"] and not after["hasDocument"],
        f"палитра открыта={still_open}, шагов {len(after['pipeline'])}",
    )
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)

    print("\n[8] Клавиатура и клик по строке")
    app.show_start()
    app.open_demo("gameboy-portrait")
    app.open_module("command-palette", wait=500)
    page.fill("input.cmd-pal-input", "")
    page.wait_for_timeout(300)
    state = read_palette(app)
    report.note("строк при пустом запросе", len(state["rows"]))
    report.check("фокус в поле поиска сразу после открытия", state["activeId"] == "cmdPalInput", state["activeId"])
    page.keyboard.press("ArrowDown")
    page.wait_for_timeout(150)
    down = read_palette(app)
    page.keyboard.press("ArrowUp")
    page.wait_for_timeout(150)
    up = read_palette(app)
    report.check(
        "ArrowDown/ArrowUp двигают активную строку",
        down["rows"][1]["active"] and up["rows"][1]["active"] is False and up["rows"][0]["active"],
        f"после ↓ активна {[i for i, r in enumerate(down['rows']) if r['active']]}, "
        f"после ↑ — {[i for i, r in enumerate(up['rows']) if r['active']]}",
    )
    page.keyboard.press("End")
    page.wait_for_timeout(150)
    end = read_palette(app)
    page.keyboard.press("Home")
    page.wait_for_timeout(150)
    home = read_palette(app)
    report.check(
        "Home/End прыгают в начало и конец",
        end["rows"][-1]["active"] and home["rows"][0]["active"],
        f"End → {[i for i, r in enumerate(end['rows']) if r['active']]}, Home → {[i for i, r in enumerate(home['rows']) if r['active']]}",
    )
    page.keyboard.press("Tab")
    page.wait_for_timeout(150)
    tab = read_palette(app)
    report.check(
        "Tab листает строки и не уводит фокус из поля",
        tab["activeId"] == "cmdPalInput" and tab["rows"][1]["active"],
        f"фокус={tab['activeId']}, активна {[i for i, r in enumerate(tab['rows']) if r['active']]}",
    )
    page.fill("input.cmd-pal-input", "снимк")
    page.wait_for_timeout(350)
    page.evaluate("() => document.querySelector('.cmd-pal-row').click()")
    page.wait_for_timeout(900)
    opened = app.js(
        "() => Array.from(document.querySelectorAll('dialog[open]')).map((d) => d.dataset.s26workspace || d.className)"
    )
    report.check("клик по строке выполняет команду", "snapshots" in opened, f"открыто: {opened}")
    app.close_all()

    print("\n[9] Согласованность счётчика и реестра команд")
    info = app.js(
        """() => {
          const P = window.DSA_CMDPAL;
          const ctx = P.contextFromApp(window.DSAPP.state);
          ctx.recent = [];
          const commands = P.buildCommands(ctx);
          const byCategory = {};
          commands.forEach((command) => { byCategory[command.category] = (byCategory[command.category] || 0) + 1; });
          const ids = commands.map((command) => command.id);
          const uniqueIds = new Set(ids);
          const titles = new Map();
          const duplicates = [];
          commands.forEach((command) => {
            const key = command.title + '|' + String(command.run);
            if (titles.has(key)) duplicates.push([titles.get(key), command.id]);
            else titles.set(key, command.id);
          });
          const noCategory = commands.filter((command) => !command.category).map((command) => command.id);
          const noTitle = commands.filter((command) => !command.title).map((command) => command.id);
          const effects = commands.filter((command) => command.category === 'Эффекты').length;
          const presets = commands.filter((command) => command.category === 'Пресеты').length;
          const appPresets = Object.keys(window.DSAPP.allPresets() || {}).length;
          const effectIds = window.DSA && window.DSA.effectIds ? window.DSA.effectIds.length : 0;
          const modules = window.DSSTUDIO.listModules().map((module) => module.id);
          const moduleCommands = commands.filter((command) => command.category === 'Модули').map((command) => command.id);
          return { total: commands.length, unique: uniqueIds.size, byCategory, duplicates, noCategory, noTitle,
                   effects, presets, appPresets, effectIds, modules, moduleCommands };
        }"""
    )
    report.note("команд всего", info["total"])
    report.note("по категориям", info["byCategory"])
    report.note("эффектов в реестре", info["effectIds"])
    report.note("пресетов в реестре", info["appPresets"])
    report.note("модули на экране", info["modules"])
    report.note("команды модулей", info["moduleCommands"])
    report.check("id команд уникальны", info["unique"] == info["total"], f"{info['unique']} / {info['total']}")
    report.check("нет дублей «название + действие»", not info["duplicates"], str(info["duplicates"][:4]))
    report.check("у каждой команды есть категория и название", not info["noCategory"] and not info["noTitle"],
                 f"без категории: {info['noCategory'][:4]}, без названия: {info['noTitle'][:4]}")
    report.check("число эффектов-команд равно реестру", info["effects"] == info["effectIds"],
                 f"{info['effects']} / {info['effectIds']}")
    report.check("число пресетов-команд равно реестру", info["presets"] == info["appPresets"],
                 f"{info['presets']} / {info['appPresets']}")
    # Сама палитра не открывает себя через команду — исключение осмысленное.
    required = [module for module in info["modules"] if module != "command-palette"]
    covered = set(info["moduleCommands"])
    missing = [
        module for module in required
        if not any(command == "module:" + module for command in covered)
    ]
    ghosts = [command for command in covered
              if command.replace("module:", "") not in info["modules"] and command != "module:studio"]
    report.check(
        "каждый подключённый модуль имеет команду в категории «Модули»",
        not missing,
        f"нет команд для: {missing}; есть: {sorted(covered)}",
    )
    report.check("в палитре нет команд несуществующих модулей", not ghosts, str(ghosts))
    report.metrics["commands"] = info
    # Счётчик в подвале палитры совпадает с числом строк и реестром
    app.open_module("command-palette", wait=500)
    page.fill("input.cmd-pal-input", "")
    page.wait_for_timeout(300)
    counter = read_palette(app)["count"]
    report.check(
        "счётчик в подвале считает строки и реестр, а не константу",
        counter.startswith(str(len(read_palette(app)["rows"]))) and f"из {info['total']}" in counter,
        f"счётчик: {counter!r}, строк {len(read_palette(app)['rows'])}",
    )
    page.keyboard.press("Escape")
    page.wait_for_timeout(250)


def check_adaptive(browser, report: Report) -> None:
    print("\n[10–11] Адаптивная раскладка и токены")
    table = []
    for width, height in VIEWPORTS:
        context = browser.new_context(
            viewport={"width": width, "height": height},
            locale="ru-RU",
            device_scale_factor=1,
        )
        page = context.new_page()
        page.on("dialog", lambda dialog: dialog.accept())
        page.goto(URL, wait_until="load")
        page.wait_for_timeout(1600)
        app = App(page, report)
        app.show_start()
        page.wait_for_timeout(300)
        row = {"viewport": f"{width}×{height}", "overflow": {}, "tap": {}, "layers": {}, "visible": {}}

        def measure(name: str, row=row, app=app) -> None:
            over = app.js(OVERFLOW_JS)
            row["overflow"][name] = over["scrollWidth"] - over["innerWidth"]
            row["layers"][name] = app.js("() => document.querySelectorAll('dialog[open]').length")
            row["visible"][name] = app.js(VISIBLE_JS, KEY_SELECTORS[name])

        measure("start")
        start_over = row["overflow"]["start"]
        start_visible = app.js(VISIBLE_JS, KEY_SELECTORS["start"])
        row["startButtons"] = start_visible
        app.js("() => document.querySelector('[data-demo=\"risograph-poster\"]').click()")
        page.wait_for_timeout(1400)
        for module in MODULES:
            app.open_module(module, wait=900 if module not in ("look-lab", "palette-lab") else 1600)
            measure(module)
            if module == "command-palette":
                page.fill("input.cmd-pal-input", "")
                page.wait_for_timeout(200)
            if width <= 430:
                samples = app.js(TAP_JS, TAP_SELECTORS)
                small = [
                    s for s in samples
                    if s["h"] < 43.5 or (s["w"] < 43.5 and not s["hasText"] and not s["hasLabel"])
                ]
                row["tap"][module] = {
                    "count": len(samples),
                    "small": len(small),
                    "worst": sorted(small, key=lambda s: s["h"])[:4],
                }
            app.close_all()
            page.wait_for_timeout(250)
        # Отдельно — строки палитры на телефоне
        if width <= 430:
            app.open_module("command-palette", wait=700)
            rows = app.js(TAP_JS, [".cmd-pal-row", ".cmd-pal-input"])
            app.close_all()
            row["tap"]["command-palette-rows"] = {
                "count": len(rows),
                "small": len([s for s in rows if s["h"] < 43.5]),
                "min": min((s["h"] for s in rows), default=0),
            }
        page.screenshot(path=str(OUT / f"layout-{width}x{height}.png"))
        context.close()
        table.append(row)
        print(
            f"  {width}×{height}: вылет старт {start_over}px, "
            f"макс вылет модулей {max(row['overflow'].values())}px, "
            f"кнопки старта видны {start_visible['visible']}/{start_visible['present']}"
        )

    worst = [(row["viewport"], name, value) for row in table for name, value in row["overflow"].items() if value > 1]
    report.check(
        "нет горизонтального вылета ни на одном размере и экране",
        not worst,
        f"вылетов: {len(worst)}" + (f", напр. {worst[:3]}" if worst else ""),
    )
    report.metrics["layout"] = table

    hidden = [
        (row["viewport"], name, info)
        for row in table for name, info in row["visible"].items()
        if (not info.get("present")) or info.get("visible", 0) < 1
    ]
    report.check("ключевые кнопки видны и не перекрыты на всех размерах", not hidden, str(hidden[:3]))
    layered = [(row["viewport"], name, count) for row in table for name, count in row["layers"].items() if count > 1]
    report.check("нет наложения модальных слоёв", not layered, f"наложений: {len(layered)} {layered[:3]}")

    taps = []
    for row in table:
        if not row["viewport"].startswith(("430", "390", "360")):
            continue
        for module, info in row["tap"].items():
            if info.get("small"):
                taps.append((row["viewport"], module, info["small"], info["worst"]))
            if module == "command-palette-rows" and info.get("min", 44) < 43.5:
                taps.append((row["viewport"], module, 1, info))
    report.check(
        "тап-таргеты ≥44 px на ширине ≤430",
        not taps,
        f"нарушений: {len(taps)}" + (f", напр. {taps[:2]}" if taps else ""),
    )
    if taps:
        report.metrics["smallTargets"] = taps[:12]


def check_tokens(browser, report: Report) -> None:
    print("\n[11] Токены Rose Quartz и высота кнопок в шапках")
    context = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", device_scale_factor=1)
    page = context.new_page()
    page.on("dialog", lambda dialog: dialog.accept())
    page.goto(URL, wait_until="load")
    page.wait_for_timeout(1600)
    app = App(page, report)
    app.show_start()
    app.js("() => document.querySelector('[data-demo=\"vintage-newspaper\"]').click()")
    page.wait_for_timeout(1400)
    tokens = app.js(TOKENS_JS)
    report.note("токены", {key: value for key, value in tokens.items() if key.startswith("--ds-r-")})
    heights: dict[str, list[float]] = {}
    style_samples = []
    for module in MODULES:
        app.open_module(module, wait=900)
        measures = app.js(
            """() => {
              const dialog = document.querySelector('dialog[open]');
              if (!dialog) return null;
              const buttons = Array.from(dialog.querySelectorAll('.s26-head-acts .btn, .s26-head > .icon-btn'));
              return buttons.map((node) => {
                const rect = node.getBoundingClientRect();
                const style = getComputedStyle(node);
                return { label: (node.textContent || node.getAttribute('aria-label') || '').trim().slice(0, 20),
                         h: Math.round(rect.height * 10) / 10, w: Math.round(rect.width * 10) / 10,
                         radius: style.borderTopLeftRadius, bg: style.backgroundColor };
              });
            }"""
        )
        heights[module] = [item["h"] for item in (measures or [])]
        style_samples.extend(
            app.js(STYLE_SAMPLE_JS, [
                "dialog[open] .btn", "dialog[open] .s26-head", "dialog[open] .s26-body",
                "dialog[open] .s26-card", "dialog[open] .s26-chip", "dialog[open] .s26-toolbar",
            ]) or []
        )
        report.note(f"кнопки шапки {module}", [(item["label"], item["h"]) for item in (measures or [])])
        app.close_all()
        page.wait_for_timeout(200)
    flat = [value for values in heights.values() for value in values]
    distinct = sorted(set(flat))
    report.check(
        "высота кнопок в шапках модулей одинаковая",
        len(distinct) <= 1,
        f"высоты: {distinct} (по модулям {heights})",
    )
    # Токены: фоны интерактивных элементов — из набора --ds-*, без «чужих» цветов
    def color_key(color: str) -> str:
        value = str(color).strip().lower().replace(" ", "")
        if value.startswith("#"):
            digits = value[1:]
            if len(digits) == 3:
                digits = "".join(ch * 2 for ch in digits)
            if len(digits) == 6:
                red, green, blue = (int(digits[index:index + 2], 16) for index in (0, 2, 4))
                return f"rgb({red},{green},{blue})"
        if value.startswith("rgba(") and value.endswith(",1)"):
            value = "rgb(" + value[len("rgba("):-3] + ")"
        return value

    allowed_colors = {color_key(value) for value in tokens.values() if value}
    allowed_colors |= {"rgba(0,0,0,0)", "transparent", "rgb(0,0,0)", "rgba(255,255,255,0)"}
    off_token = []
    for sample in style_samples:
        bg = color_key(sample["bg"])
        if bg in allowed_colors or bg in ("rgba(0,0,0,0)", "transparent"):
            continue
        off_token.append(sample)
    report.check(
        "фоны кнопок и панелей — из набора токенов --ds-*",
        not off_token,
        f"вне токенов: {[(s['cls'], s['bg']) for s in off_token[:5]]}",
    )
    radii = {color_key(str(sample["radius"])) for sample in style_samples if sample["radius"]}
    allowed_radii = {color_key(value) for value in tokens.values() if value.endswith("px") or value.endswith("rem")}
    allowed_radii |= {"0px", "50%", "0"}
    strange_radii = sorted(radii - allowed_radii)
    report.check(
        "радиусы берутся из токенов --ds-r-*",
        not strange_radii,
        f"вне токенов: {strange_radii}",
    )
    context.close()


def screenshots(browser, report: Report) -> None:
    print("\nСкриншоты")
    OUT.mkdir(parents=True, exist_ok=True)
    context = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", device_scale_factor=1)
    page = context.new_page()
    page.on("dialog", lambda dialog: dialog.accept())
    page.goto(URL, wait_until="load")
    page.wait_for_timeout(1800)
    app = App(page, report)
    app.js("() => window.DS_I18N.setLanguage('ru')")
    app.show_start()
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUT / "start-ru.png"))
    app.js("() => window.DS_I18N.setLanguage('en')")
    page.wait_for_timeout(900)
    page.screenshot(path=str(OUT / "start-en.png"))
    app.js("() => window.DS_I18N.setLanguage('ru')")
    page.wait_for_timeout(600)
    app.close_start()

    page.evaluate("() => document.querySelector('[data-demo=\"experimental-glitch\"]').click()")
    page.wait_for_timeout(1600)
    app.open_module("command-palette", wait=600)
    page.fill("input.cmd-pal-input", "маск")
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / "cmd-palette-ru.png"))
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)
    app.js("() => window.DS_I18N.setLanguage('en')")
    page.wait_for_timeout(700)
    app.open_module("command-palette", wait=600)
    page.fill("input.cmd-pal-input", "export")
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / "cmd-palette-en.png"))
    page.keyboard.press("Escape")
    app.js("() => window.DS_I18N.setLanguage('ru')")
    page.wait_for_timeout(500)
    app.close_all()
    context.close()

    # Телефон 390×844
    mobile = browser.new_context(
        viewport={"width": 390, "height": 844}, locale="ru-RU", device_scale_factor=1, is_mobile=True, has_touch=True
    )
    page = mobile.new_page()
    page.on("dialog", lambda dialog: dialog.accept())
    page.goto(URL, wait_until="load")
    page.wait_for_timeout(1800)
    app = App(page, report)
    app.show_start()
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / "mobile-start.png"))
    app.js("() => document.querySelector('[data-demo=\"stipple-illustration\"]').click()")
    page.wait_for_timeout(1600)
    page.screenshot(path=str(OUT / "mobile-workspace.png"))
    app.open_module("look-lab", wait=1200)
    # Ждём все девять вариантов: на телефоне они считаются дольше, и снимок
    # «в процессе» показывал бы карточку в промежуточной раскладке.
    for _ in range(60):
        ready = app.js("() => Array.from(document.querySelectorAll('#lookGrid canvas')).filter((c) => c.width > 2).length")
        if ready >= 9:
            break
        page.wait_for_timeout(250)
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / "mobile-looklab.png"))
    app.close_all()
    app.open_module("mask-studio", wait=1200)
    page.screenshot(path=str(OUT / "mobile-mask.png"))
    app.close_all()
    mobile.close()

    tablet = browser.new_context(viewport={"width": 768, "height": 1024}, locale="ru-RU", device_scale_factor=1)
    page = tablet.new_page()
    page.on("dialog", lambda dialog: dialog.accept())
    page.goto(URL, wait_until="load")
    page.wait_for_timeout(1800)
    app = App(page, report)
    app.show_start()
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUT / "tablet-768.png"))
    tablet.close()
    for name in ["start-ru", "start-en", "cmd-palette-ru", "cmd-palette-en", "mobile-workspace",
                 "mobile-looklab", "mobile-mask", "tablet-768"]:
        path = OUT / f"{name}.png"
        report.check(f"скриншот {name}.png", path.is_file() and path.stat().st_size > 8000,
                     f"{path.stat().st_size} байт" if path.is_file() else "нет файла")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", default=None)
    parser.add_argument("--keep-open", action="store_true")
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    temp_dir = ROOT / ".tmp" / "playwright-qa-ui"
    temp_dir.mkdir(parents=True, exist_ok=True)
    os.environ["TEMP"] = str(temp_dir)
    os.environ["TMP"] = str(temp_dir)

    report = Report()
    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(PORT)],
        stdout=DEVNULL,
        stderr=DEVNULL,
    )
    try:
        wait_server(URL)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(**launch(args.chromium))
            context = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", device_scale_factor=1)
            page = context.new_page()
            console_errors: list[str] = []
            failed_requests: list[str] = []
            page.on("console", lambda msg: console_errors.append(msg.text[:200]) if msg.type == "error" else None)
            page.on("pageerror", lambda error: console_errors.append("pageerror: " + str(error)[:200]))
            page.on(
                "requestfailed",
                lambda request: failed_requests.append(request.url)
                if request.url.startswith("http") and "favicon" not in request.url
                else None,
            )
            page.on("dialog", lambda dialog: dialog.accept())
            page.goto(URL, wait_until="load")
            page.wait_for_timeout(2400)
            app = App(page, report)

            check_boot(app, report)
            check_demos(app, report)
            check_recent(app, report)
            check_onboarding(app, report)
            check_palette(app, report)

            report.check("консоль без ошибок", not console_errors, "; ".join(console_errors[:4]))
            report.check("нет упавших запросов", not failed_requests, "; ".join(failed_requests[:4]))
            context.close()

            check_adaptive(browser, report)
            check_tokens(browser, report)
            screenshots(browser, report)
            if args.keep_open:
                print("\n--keep-open: браузер закрывается, сценарии пройдены")
            browser.close()
    finally:
        server.terminate()
    return report.summary()


if __name__ == "__main__":
    sys.exit(main())
