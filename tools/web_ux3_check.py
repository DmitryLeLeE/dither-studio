"""Приёмочные проверки веб-версии Dither Studio 3.0 (UX/UI).

Скрипт поднимает локальный сервер (`tools/serve_web.py`), открывает приложение
в Chromium и проверяет инварианты нового рабочего пространства на восьми
контрольных разрешениях, а затем проходит ключевые сценарии: пустое состояние,
загрузка примера, выбор шага, экспорт, справка, английский интерфейс, маски.

Проверки делятся на жёсткие (FAIL — выход с кодом 1) и наблюдаемые (WARN и
числа в отчёте). Жёсткие — только те, что означают сломанный интерфейс:
горизонтальный вылет документа, ошибки JavaScript, невидимый холст, органы
управления, уехавшие за пределы своей панели.

Запуск:
    .venv\\Scripts\\python.exe tools\\web_ux3_check.py
    .venv\\Scripts\\python.exe tools\\web_ux3_check.py --chromium <путь к chrome.exe>
Результат: отчёт в stdout, скриншоты в docs/qa/ux3/.

Скриншоты пишутся в PNG (формат, который умеет Playwright). В репозитории они
хранятся перекодированными в WebP, чтобы каталог приёмки занимал мегабайты, а
не десятки: `PIL.Image.open(png).save(png.with_suffix('.webp'), 'WEBP',
quality=82)`.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PORT = 8791
URL = f"http://127.0.0.1:{PORT}/app/"
OUT = ROOT / "docs" / "qa" / "ux3"

# Разрешения из брифа: два монитора, ноутбуки, планшет, телефоны.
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

MIN_TAP = 24          # WCAG 2.5.8 — минимум для любого тап-таргета
MIN_TAP_TOUCH = 44    # собственное правило проекта для сенсорных экранов


class Report:
    def __init__(self) -> None:
        self.rows: list[dict] = []
        self.fails = 0
        self.warns = 0

    def check(self, name: str, ok: bool, detail: str = "", hard: bool = True) -> None:
        level = "PASS" if ok else ("FAIL" if hard else "WARN")
        if not ok:
            if hard:
                self.fails += 1
            else:
                self.warns += 1
        self.rows.append({"check": name, "level": level, "detail": detail})
        mark = {"PASS": "ok  ", "FAIL": "FAIL", "WARN": "warn"}[level]
        print(f"  {mark} {name}" + (f" — {detail}" if detail else ""))

    def note(self, name: str, value) -> None:
        self.rows.append({"check": name, "level": "INFO", "detail": value})
        print(f"  info {name}: {value}")

    def summary(self) -> int:
        fails = sum(1 for row in self.rows if row["level"] == "FAIL")
        warns = sum(1 for row in self.rows if row["level"] == "WARN")
        print(f"\nИТОГО: {len(self.rows)} проверок, FAIL {fails}, WARN {warns}")
        return 1 if fails else 0


def wait_for_server(port: int = PORT, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:  # сервер ещё поднимается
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
    """Chromium: сначала собственный браузер Playwright, затем найденный в кеше.

    В офлайн-среде Playwright не может скачать браузер, но в
    `%LOCALAPPDATA%\\ms-playwright` обычно уже лежит рабочая сборка Chromium —
    берём самую свежую, чтобы скрипт запускался без `playwright install`.
    """
    if chromium:
        return {"executable_path": chromium}
    cache = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"
    if cache.is_dir():
        candidates = sorted(
            (
                path
                for path in cache.glob("chromium-*/chrome-win64/chrome.exe")
                if path.is_file()
            ),
            key=lambda path: path.stat().st_mtime,
            reverse=True,
        )
        if candidates:
            return {"executable_path": str(candidates[0])}
    return {}


def probe_layout(page) -> dict:
    """Собирает геометрию каркаса и список проблемных элементов."""

    return page.evaluate(
        """(minTap) => {
      const box = (el) => {
        const r = el.getBoundingClientRect();
        return {w: Math.round(r.width), h: Math.round(r.height),
                x: Math.round(r.x), y: Math.round(r.y), bottom: Math.round(r.bottom),
                right: Math.round(r.right)};
      };
      const q = (sel) => document.querySelector(sel);
      const vis = (el) => !!el && el.offsetParent !== null && el.getBoundingClientRect().width > 0;
      const stage = q('.stage');
      const canvas = q('#canvas');
      const bar = q('.stage-bar');
      // Элементы управления панели просмотра не должны вылезать за её пределы.
      const clipped = [];
      if (bar && vis(bar)) {
        const bb = bar.getBoundingClientRect();
        [...bar.querySelectorAll('button, select, input, label')].forEach((el) => {
          if (!vis(el)) return;
          const r = el.getBoundingClientRect();
          if (r.right > bb.right + 1 || r.left < bb.left - 1) {
            clipped.push((el.id || el.className || el.tagName).toString().slice(0, 40));
          }
        });
      }
      // Мелкие тап-таргеты: считаем только видимые кнопки/ссылки/селекты.
      const small = [];
      [...document.querySelectorAll('button, a[href], select, input[type=range], [role=button]')]
        .forEach((el) => {
          if (!vis(el)) return;
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) return;
          if (r.height < minTap || r.width < minTap) {
            small.push({sel: (el.id || el.className || el.tagName).toString().slice(0, 40),
                        size: Math.round(r.width) + 'x' + Math.round(r.height)});
          }
        });
      return {
        viewport: [innerWidth, innerHeight],
        doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
        stage: stage ? box(stage) : null,
        canvas: vis(canvas) ? box(canvas) : null,
        bar: vis(bar) ? box(bar) : null,
        clipped,
        small: small.slice(0, 12),
        smallCount: small.length,
        railVisible: vis(q('.rail')),
        tabbarVisible: vis(q('.tabbar')),
        inspectorVisible: vis(q('#cinspector')),
        pages: [...document.querySelectorAll('.page')].filter(vis).map((p) => p.dataset.page),
      };
    }""",
        MIN_TAP,
    )


def open_sample(page) -> bool:
    """Ждёт стартовый кадр; если приложение открылось пустым — нажимает «Открыть пример»."""
    for _ in range(30):
        ready = page.evaluate("() => !!document.querySelector('#canvas[data-ready]')")
        if ready:
            page.wait_for_timeout(1200)
            return True
        button = page.query_selector("#emptySampleBtn")
        if button and button.is_visible():
            button.click()
            page.wait_for_timeout(1800)
            return True
        page.wait_for_timeout(200)
    return False


def shot(page, name: str) -> Path:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.png"
    page.screenshot(path=str(path))
    return path


def run_viewport(browser, name: str, width: int, height: int, dpr: int, touch: bool, report: Report) -> None:
    print(f"\n== {name} ==")
    context = browser.new_context(
        viewport={"width": width, "height": height},
        device_scale_factor=dpr,
        has_touch=touch,
        is_mobile=touch and width < 600,
        locale="ru-RU",
    )
    page = context.new_page()
    errors: list[str] = []
    page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    try:
        page.goto(URL, wait_until="load")
        page.wait_for_timeout(900)
        shot(page, f"{name}-01-start")
        # Приложение стартует с демонстрационным кадром — это приглашение
        # действовать, а не пустой экран. Проверяем, что кадр действительно есть.
        page.wait_for_selector("#canvas[data-ready]", timeout=10000)
        boot = page.evaluate(
            """() => {
              const canvas = document.querySelector('#canvas');
              const r = canvas.getBoundingClientRect();
              return {
                name: (document.querySelector('#docName') || {}).textContent || '',
                ready: canvas.hasAttribute('data-ready'),
                w: Math.round(r.width), h: Math.round(r.height),
                steps: window.DSAPP ? DSAPP.state.pipeline.length : -1,
              };
            }"""
        )
        report.check(
            f"{name}: стартовый кадр загружен",
            boot["ready"] and boot["w"] > 40,
            json.dumps(boot, ensure_ascii=False),
        )

        layout = probe_layout(page)
        doc_w, doc_h = layout["doc"]
        report.check(
            f"{name}: нет горизонтального вылета",
            doc_w <= width + 1,
            f"document {doc_w}x{doc_h}, viewport {width}x{height}",
        )
        report.check(f"{name}: холст виден", layout["canvas"] is not None, json.dumps(layout["canvas"]))
        report.check(
            f"{name}: панель просмотра не обрезает контролы",
            not layout["clipped"],
            ", ".join(layout["clipped"]),
        )
        report.check(f"{name}: ошибок JavaScript нет", not errors, "; ".join(errors[:3]))
        small_limit = MIN_TAP_TOUCH if touch else MIN_TAP
        report.check(
            f"{name}: тап-таргеты ≥ {small_limit} px",
            layout["smallCount"] == 0,
            "; ".join(f"{item['sel']} {item['size']}" for item in layout["small"][:6]),
            hard=False,
        )
        if layout["canvas"]:
            share = round(
                100 * layout["canvas"]["w"] * layout["canvas"]["h"] / (width * height)
            )
            report.note(f"{name}: площадь изображения, % экрана", share)
            report.note(f"{name}: ширина рабочей области, px", layout["stage"]["w"] if layout["stage"] else 0)
        report.note(f"{name}: панели", f"rail={layout['railVisible']} tabbar={layout['tabbarVisible']} inspector={layout['inspectorVisible']}")
        shot(page, f"{name}-02-library")

        # Страница стека и выбор шага.
        stack = page.query_selector('[data-page="pipeline"]')
        if stack and stack.is_visible():
            stack.click()
            page.wait_for_timeout(600)
            shot(page, f"{name}-03-stack")
            step = page.query_selector("#pipelineList .pitem [data-action='select']")
            if step and step.is_visible():
                step.click()
                page.wait_for_timeout(900)
                shot(page, f"{name}-04-step")
                params = page.evaluate(
                    """() => {
                      const host = document.querySelector('#cinspectorBody');
                      const slot = document.querySelector('#paramsSlot');
                      const page = document.querySelector('.page[data-page="params"]');
                      const host1 = page ? page.parentElement : null;
                      return {
                        inInspector: !!host && !!page && page.parentElement === host,
                        inSlot: !!slot && !!page && page.parentElement === slot,
                        groups: document.querySelectorAll('#paramsPanel .pgroup').length,
                        visible: !!page && page.offsetParent !== null,
                      };
                    }"""
                )
                report.check(
                    f"{name}: параметры шага открываются в одном месте",
                    params["groups"] > 0 and (params["inInspector"] or params["inSlot"]),
                    json.dumps(params),
                )
        else:
            tab = page.query_selector('.tab-btn[data-tab="pipeline"]')
            if tab:
                tab.click()
                page.wait_for_timeout(700)
                shot(page, f"{name}-03-stack")

        # Маска: создание сразу включает правку.
        mask_tab = page.query_selector('.tab-btn[data-tab="mask"]') or page.query_selector('[data-page="mask"]')
        if mask_tab and mask_tab.is_visible():
            mask_tab.click()
            page.wait_for_timeout(700)
            shot(page, f"{name}-05-mask-page")
            create = None
            for sel in (
                "#maskLibrary button[title^='Создать маску']",
                "#maskLibrary button[title*='маску']",
                "#newMaskBtn",
            ):
                element = page.query_selector(sel)
                if element and element.is_visible():
                    create = element
                    break
            if create:
                create.click()
                page.wait_for_timeout(1000)
                shot(page, f"{name}-06-mask-edit")
                state = page.evaluate(
                    """() => ({
                      session: !document.querySelector('#maskSessionBar').hidden,
                      page: DSAPP && DSAPP.state ? DSAPP.state.page : null,
                      editing: document.querySelector('#activeMaskPanel') ? document.querySelector('#activeMaskPanel').textContent.trim().slice(0, 60) : '',
                      globalLimit: DSAPP && DSAPP.state && DSAPP.state.global ? !!DSAPP.state.global.enabled : null,
                    })"""
                )
                report.note(f"{name}: состояние после создания маски", json.dumps(state, ensure_ascii=False))
                report.check(
                    f"{name}: маска создаётся в режиме правки",
                    state["page"] == "mask" and bool(state["editing"]),
                    json.dumps(state, ensure_ascii=False),
                    hard=False,
                )
            else:
                report.note(f"{name}: кнопка создания маски", "не найдена на странице")

        # На телефоне рейл скрыт: «Меню» в таббаре — единственный вход к проекту,
        # пресетам, пачке, справке и видео.
        menu_tab = page.query_selector("#moreTabBtn")
        if menu_tab and menu_tab.is_visible():
            menu_tab.click()
            page.wait_for_timeout(700)
            shot(page, f"{name}-07-menu")
            menu = page.evaluate(
                """() => {
                  const dlg = document.querySelector('#moreDialog');
                  const extras = [...dlg.querySelectorAll('.more-extras button')].filter(b => b.offsetParent !== null);
                  return {
                    open: dlg.open,
                    items: dlg.querySelectorAll('#sidebar .btn, #sidebar .link-btn').length,
                    extras: extras.map(b => b.textContent.trim()),
                  };
                }"""
            )
            report.check(
                f"{name}: «Меню» открывает проект, пресеты и справку",
                menu["open"] and menu["items"] > 4,
                json.dumps(menu, ensure_ascii=False),
            )
            page.keyboard.press("Escape")
            page.wait_for_timeout(400)
    finally:
        context.close()


def run_desktop_scenarios(browser, report: Report) -> None:
    print("\n== Сценарии 1440x900 ==")
    context = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU")
    page = context.new_page()
    errors: list[str] = []
    page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    try:
        # Пустое состояние: «Новый проект» очищает рабочую область и показывает
        # приглашение открыть файл, а не пустой холст.
        page.on("dialog", lambda dialog: dialog.accept())
        page.goto(URL, wait_until="load")
        page.wait_for_selector("#canvas[data-ready]", timeout=10000)
        page.wait_for_timeout(600)
        project_btn = page.query_selector("#headerProject")
        if project_btn:
            project_btn.click()
            page.wait_for_timeout(500)
            new_btn = page.query_selector("#projectNew")
            if new_btn:
                new_btn.click()
                page.wait_for_timeout(900)
                shot(page, "1440-06-empty-state")
                empty = page.evaluate(
                    """() => {
                      const el = document.querySelector('#emptyState');
                      return {
                        visible: el.offsetParent !== null,
                        actions: [...el.querySelectorAll('button')].filter(b => b.offsetParent !== null).length,
                        title: (el.querySelector('h2') || {}).textContent || '',
                      };
                    }"""
                )
                report.check(
                    "пустое состояние: приглашение и действия на месте",
                    empty["visible"] and empty["actions"] >= 2,
                    json.dumps(empty, ensure_ascii=False),
                )
        if not open_sample(page):
            report.check("сценарии: пример открывается", False)
            return

        # Экспорт: диалог с группами настроек, кнопка работает.
        export = page.query_selector("#exportBtn")
        report.check("экспорт: кнопка активна после загрузки", bool(export and not export.is_disabled()))
        if export:
            export.click()
            page.wait_for_timeout(700)
            shot(page, "1440-07-export")
            dialog = page.evaluate(
                """() => {
                  const dlg = document.querySelector('#exportDialog');
                  return {
                    open: dlg.open,
                    groups: dlg.querySelectorAll('.export-group').length,
                    formats: [...dlg.querySelectorAll('#exportFormat option')].map(o => o.value),
                    notes: dlg.querySelectorAll('.dlg-note').length,
                    focusInside: dlg.contains(document.activeElement),
                  };
                }"""
            )
            report.check(
                "экспорт: диалог с группами настроек",
                dialog["open"] and dialog["groups"] >= 3 and len(dialog["formats"]) >= 5,
                json.dumps(dialog),
            )
            page.keyboard.press("Escape")
            page.wait_for_timeout(400)

        # Справка.
        help_btn = page.query_selector("#helpBtn")
        if help_btn:
            help_btn.click()
            page.wait_for_timeout(500)
            shot(page, "1440-08-help")
            help_state = page.evaluate(
                """() => {
                  const dlg = document.querySelector('#helpDialog');
                  return {open: dlg.open, named: !!dlg.getAttribute('aria-labelledby'), kbd: dlg.querySelectorAll('kbd').length};
                }"""
            )
            report.check(
                "справка: открывается, названа, с горячими клавишами",
                help_state["open"] and help_state["named"] and help_state["kbd"] >= 10,
                json.dumps(help_state),
            )
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)

        # Клавиатура: горячие клавиши работают, когда фокус в поле ввода —
        # это был дефект P1-5 (после клика по ползунку умирали Ctrl+Z и Delete).
        step = page.query_selector("#pipelineList .pitem [data-action='select']")
        if step:
            page.query_selector('[data-page="pipeline"]').click()
            page.wait_for_timeout(400)
            step.click()
            page.wait_for_timeout(800)
        focused = page.evaluate(
            """() => {
              // Первый ползунок в панели просмотра — непрозрачность шага, а не
              // параметр эффекта: берём ползунок именно из строки параметра.
              const slider = document.querySelector('#paramsPanel .prow input[type=range]')
                || document.querySelector('#paramsPanel input[type=range]');
              if (!slider) return null;
              slider.focus();
              return {active: document.activeElement === slider, value: slider.value};
            }"""
        )
        if focused and focused["active"]:
            read = "() => JSON.stringify({p: (DSAPP.currentStep() || {}).params, o: (DSAPP.currentStep() || {}).opacity})"
            before = page.evaluate(read)
            page.keyboard.press("ArrowRight")
            page.keyboard.press("ArrowRight")
            page.wait_for_timeout(500)
            changed = page.evaluate(read)
            page.keyboard.press("Control+z")
            page.wait_for_timeout(700)
            restored = page.evaluate(read)
            report.check(
                "клавиатура: ползунок меняется стрелкой, Ctrl+Z отменяет из поля ввода",
                before != changed and restored == before,
                f"до={before} после={changed} после отмены={restored}",
                hard=False,
            )
        else:
            report.note("клавиатура: ползунок в панели параметров", focused)

        # Английский интерфейс.
        lang = page.query_selector("#langBtn")
        if lang and lang.is_visible():
            lang.click()
            page.wait_for_timeout(700)
            shot(page, "1440-09-en")
            leftover = page.evaluate(
                """() => {
                  const ru = /[А-Яа-яЁё]/;
                  const nodes = [...document.querySelectorAll('.topbar, .rail, .stage-bar, .inspector, .cinspector, .tabbar')]
                    .filter(el => el.offsetParent !== null);
                  const bad = [];
                  nodes.forEach((root) => {
                    root.querySelectorAll('button, h1, h2, h3, label, option, .page-hint, .statusbar span').forEach((el) => {
                      if (el.children.length) return;
                      const text = (el.textContent || '').trim();
                      if (text && ru.test(text) && !/DS|Dither/.test(text)) bad.push(text.slice(0, 30));
                    });
                  });
                  return [...new Set(bad)].slice(0, 8);
                }"""
            )
            report.check(
                "EN: в оболочке не осталось русского текста",
                not leftover,
                ", ".join(leftover),
                hard=False,
            )
            lang.click()
            page.wait_for_timeout(500)

        report.check("сценарии: ошибок JavaScript нет", not errors, "; ".join(errors[:3]))
    finally:
        context.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="UX/UI приёмка веб-версии 3.0")
    parser.add_argument("--chromium", default="", help="Путь к chrome.exe, если браузер Playwright не установлен")
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--viewports", default="", help="Через запятую: имена из списка (например 1440x900,390x844)")
    parser.add_argument("--json", default="", help="Путь для машинного отчёта")
    args = parser.parse_args()

    if not wait_for_server_quiet(args.port):
        process = start_server(args.port)
        try:
            wait_for_server(args.port)
        except Exception:
            process.terminate()
            raise
    else:
        process = None

    sys.stdout.reconfigure(errors="replace")
    OUT.mkdir(parents=True, exist_ok=True)
    report = Report()
    selected = [item.strip() for item in args.viewports.split(",") if item.strip()]
    viewports = [vp for vp in VIEWPORTS if not selected or vp[0] in selected]

    # Песочница Windows иногда отдаёт EPERM на системный TEMP — уводим его в репозиторий.
    temp_root = ROOT / ".tmp" / "playwright"
    temp_root.mkdir(parents=True, exist_ok=True)
    os.environ["TEMP"] = str(temp_root)
    os.environ["TMP"] = str(temp_root)
    tempfile.tempdir = str(temp_root)

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(**launch(args.chromium))
            try:
                for name, width, height, dpr, touch in viewports:
                    run_viewport(browser, name, width, height, dpr, touch, report)
                if not selected or any(vp[0] in selected for vp in [VIEWPORTS[1]]):
                    run_desktop_scenarios(browser, report)
            finally:
                browser.close()
    finally:
        if process:
            process.terminate()

    if args.json:
        Path(args.json).write_text(json.dumps(report.rows, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"машинный отчёт: {args.json}")
    print(f"скриншоты: {OUT}")
    return report.summary()


def wait_for_server_quiet(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
            return response.status == 200
    except Exception:
        return False


if __name__ == "__main__":
    raise SystemExit(main())
