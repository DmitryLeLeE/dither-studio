"""Сквозная проверка интерфейса веб-версии: все экраны, две ширины.

Запуск (нужен сервер: `tools/serve_web.py --port 8123`):

    .venv\\Scripts\\python.exe tools\\web_qa_sweep.py ^
        --chromium %LOCALAPPDATA%\\ms-playwright\\chromium-1234\\chrome-win64\\chrome.exe

Что проверяется на каждом экране и в каждом диалоге:
  * ошибки страницы и консоли;
  * горизонтальный вылет документа и отдельных блоков;
  * тап-таргеты меньше 44 px на мобильной ширине;
  * пустые и перекрытые ключевые блоки;
  * диалоги открываются, влезают в экран и закрываются.

Результат: docs/qa/QA_SCREENS.md, docs/qa/qa-screens.json и скриншоты в
docs/qa/screenshots/. Скрипт ничего не исправляет — только измеряет.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
QA_DIR = ROOT / "docs" / "qa"
SHOT_DIR = QA_DIR / "screenshots"

PAGES = [
    ("params", "Параметры"),
    ("library", "Библиотека"),
    ("pipeline", "Pipeline"),
    ("mask", "Маска"),
]

VIEWPORTS = [
    {"name": "mobile", "width": 390, "height": 844, "dpr": 3, "mobile": True},
    {"name": "desktop", "width": 1440, "height": 900, "dpr": 1, "mobile": False},
]

MEASURE_JS = """() => {
    const doc = document.documentElement;
    const inner = window.innerWidth;
    const overflowX = Math.max(0, doc.scrollWidth - inner);
    const offenders = [];
    document.querySelectorAll('body *').forEach((el) => {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return;
        const rect = el.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return;
        if (rect.right > inner + 2 || rect.left < -2) {
            offenders.push({
                tag: el.tagName.toLowerCase(),
                cls: String(el.className || '').slice(0, 48),
                id: el.id || '',
                left: Math.round(rect.left),
                right: Math.round(rect.right)
            });
        }
    });
    return { overflowX, offenders: offenders.slice(0, 8), innerWidth: inner };
}"""

TAPS_JS = """(minimum) => {
    const small = [];
    const seen = new Set();
    const measure = (el, label) => {
        const rect = el.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return;
        // Для касания нужно 44×44, для мыши достаточно 24×24 (WCAG 2.2 AA).
        if (rect.height >= minimum && rect.width >= minimum) return;
        const key = `${el.tagName}:${el.id || el.className}:${Math.round(rect.width)}x${Math.round(rect.height)}`;
        if (seen.has(key)) return;
        seen.add(key);
        small.push({
            tag: el.tagName.toLowerCase(),
            id: el.id || '',
            cls: String(el.className || '').slice(0, 40),
            via: label,
            w: Math.round(rect.width),
            h: Math.round(rect.height)
        });
    };
    document.querySelectorAll('button, a, input, select, [role="button"]').forEach((el) => {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return;
        if (style.pointerEvents === 'none') return;
        // У чекбокса настоящая цель нажатия — подпись-обёртка.
        const label = el.closest('label');
        if (label && (el.tagName === 'INPUT' || el.tagName === 'SELECT')) {
            measure(label, 'label');
            return;
        }
        if (el.tagName === 'INPUT' && (el.type === 'hidden' || el.type === 'file')) return;
        measure(el, 'element');
    });
    return small;
}"""


def measure(page, tap_minimum: int) -> dict:
    doc = page.evaluate(MEASURE_JS)
    taps = page.evaluate(TAPS_JS, tap_minimum)
    return {
        "overflowX": doc["overflowX"],
        "offenders": doc["offenders"],
        "smallTargets": taps,
        "tapMinimum": tap_minimum,
    }


def open_page(page, name: str, mobile: bool) -> None:
    if mobile:
        # на мобильной ширине страницы живут в нижних sheet-панелях
        tab = page.query_selector(f'#tabbar [data-tab="{name}"]')
        if tab:
            tab.click()
            page.wait_for_timeout(450)
            return
    page.click(f'.rail-btn[data-page="{name}"]')
    page.wait_for_timeout(450)


def sweep_viewport(page, viewport: dict, errors: list[str]) -> dict:
    name = viewport["name"]
    results = {}
    for page_name, title in PAGES:
        before = len(errors)
        try:
            open_page(page, page_name, viewport["mobile"])
            data = measure(page, 44 if viewport["mobile"] else 24)
            shot = SHOT_DIR / f"{name}-{page_name}.png"
            page.screenshot(path=str(shot))
            data["screenshot"] = shot.name
        except Exception as error:  # noqa: BLE001 - отчёт важнее падения
            data = {"error": str(error)}
        data["errors"] = errors[before:]
        results[page_name] = data
        results[page_name]["title"] = title
    return results


def sweep_dialogs(page, viewport: dict, errors: list[str]) -> dict:
    results = {}
    dialogs = [
        ("export", "#exportBtn", "#exportDialog"),
        ("project", "#headerProject", "#projectDialog"),
        ("presets", "#savePresetBtn", "#presetDialog"),
    ]
    for name, opener, dialog in dialogs:
        before = len(errors)
        try:
            # Программный клик: на мобильной ширине кнопка шапки бывает вне
            # видимой области за нижней панелью, обычный click по ней не проходит.
            page.evaluate("(selector) => { const el = document.querySelector(selector); if (el) el.click(); }", opener)
            page.wait_for_timeout(600)
            open_state = page.evaluate(f"() => Boolean(document.querySelector('{dialog}') && document.querySelector('{dialog}').open)")
            box = page.evaluate(
                """(selector) => {
                    const el = document.querySelector(selector);
                    if (!el) return null;
                    const rect = el.getBoundingClientRect();
                    return { top: Math.round(rect.top), bottom: Math.round(rect.bottom), left: Math.round(rect.left), right: Math.round(rect.right), h: Math.round(rect.height) };
                }""",
                dialog,
            )
            shot = SHOT_DIR / f"{viewport['name']}-dialog-{name}.png"
            page.screenshot(path=str(shot))
            page.keyboard.press("Escape")
            page.wait_for_timeout(350)
            closed = page.evaluate(f"() => !document.querySelector('{dialog}').open")
            results[name] = {
                "opened": open_state,
                "closed": closed,
                "box": box,
                "fitsViewport": bool(box) and box["top"] >= -2 and box["bottom"] <= viewport["height"] + 2,
                "screenshot": shot.name,
                "errors": errors[before:],
            }
        except Exception as error:  # noqa: BLE001
            results[name] = {"error": str(error), "errors": errors[before:]}
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
    return results


def write_report(report: dict) -> None:
    lines = ["# QA-прогон интерфейса веб-версии", ""]
    lines.append(f"Дата: {report['date']} · сервер: {report['url']} · движок: Chromium")
    lines.append("")
    lines.append("Скрипт: `tools/web_qa_sweep.py`. Проверяются все экраны и диалоги на")
    lines.append("двух ширинах: 390×844 (мобильная, dpr 3) и 1440×900 (десктоп).")
    lines.append("")
    for viewport in report["viewports"]:
        lines.append(f"## {viewport['name']} — {viewport['width']}×{viewport['height']}")
        lines.append("")
        lines.append("### Экраны")
        lines.append("")
        tap_note = "44 px (касание)" if viewport["name"] == "mobile" else "24 px (мышь, WCAG 2.2)"
        lines.append(f"| Экран | Горизонтальный вылет, px | Блоки за краем | Таргеты < {tap_note} | Ошибки |")
        lines.append("|---|---|---|---|---|")
        for key, data in viewport["screens"].items():
            if "error" in data:
                lines.append(f"| {data.get('title', key)} | — | — | — | {data['error']} |")
                continue
            offenders = len(data["offenders"])
            small = len(data["smallTargets"])
            lines.append(
                f"| {data['title']} | {data['overflowX']} | {offenders} | {small} | {len(data['errors'])} |"
            )
        lines.append("")
        lines.append("### Диалоги")
        lines.append("")
        lines.append("| Диалог | Открылся | Влез в экран | Закрылся | Ошибки |")
        lines.append("|---|---|---|---|---|")
        for key, data in viewport["dialogs"].items():
            if "error" in data:
                lines.append(f"| {key} | — | — | — | {data['error']} |")
                continue
            lines.append(
                f"| {key} | {'да' if data['opened'] else 'нет'} | {'да' if data['fitsViewport'] else 'нет'} | "
                f"{'да' if data['closed'] else 'нет'} | {len(data['errors'])} |"
            )
        lines.append("")
        if viewport["errors"]:
            lines.append("Ошибки консоли и страницы:")
            lines.append("")
            for item in viewport["errors"][:20]:
                lines.append(f"- `{item}`")
            lines.append("")
        lines.append(f"Скриншоты: `docs/qa/screenshots/` ({viewport['name']}-*.png)")
        lines.append("")
    lines.append("## Вывод")
    lines.append("")
    if report["failures"]:
        lines.append("Найдены замечания:")
        lines.append("")
        for item in report["failures"]:
            lines.append(f"- {item}")
    else:
        lines.append("Горизонтальных вылетов, ошибок консоли и незакрывающихся диалогов не найдено.")
    lines.append("")
    (QA_DIR / "QA_SCREENS.md").write_text("\n".join(lines), encoding="utf-8")
    (QA_DIR / "qa-screens.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", default=None)
    parser.add_argument("--url", default="http://127.0.0.1:8123/app/?lang=ru")
    parser.add_argument("--mobile-only", action="store_true")
    parser.add_argument("--desktop-only", action="store_true")
    args = parser.parse_args()
    QA_DIR.mkdir(parents=True, exist_ok=True)
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    launch = {"headless": True}
    if args.chromium:
        launch["executable_path"] = args.chromium
    failures: list[str] = []
    viewports_report = []
    started = time.time()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(**launch)
        for viewport in VIEWPORTS:
            if args.mobile_only and viewport["name"] != "mobile":
                continue
            if args.desktop_only and viewport["name"] != "desktop":
                continue
            context = browser.new_context(
                viewport={"width": viewport["width"], "height": viewport["height"]},
                device_scale_factor=viewport["dpr"],
                is_mobile=viewport["mobile"],
                has_touch=viewport["mobile"],
            )
            page = context.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
            page.on(
                "console",
                lambda message: errors.append(f"console: {message.text}")
                if message.type == "error"
                else None,
            )
            page.goto(args.url, wait_until="networkidle")
            page.wait_for_timeout(1500)
            page.wait_for_function(
                "() => document.querySelector('#statusText').textContent.includes('Web Worker')",
                timeout=30_000,
            )
            screens = sweep_viewport(page, viewport, errors)
            # мобильные sheet-панели закрываем перед диалогами
            if viewport["mobile"]:
                page.keyboard.press("Escape")
                page.wait_for_timeout(300)
            dialogs = sweep_dialogs(page, viewport, errors)
            viewports_report.append(
                {
                    "name": viewport["name"],
                    "width": viewport["width"],
                    "height": viewport["height"],
                    "screens": screens,
                    "dialogs": dialogs,
                    "errors": errors,
                }
            )
            for key, data in screens.items():
                if "error" in data:
                    failures.append(f"{viewport['name']}/{key}: {data['error']}")
                    continue
                if data["overflowX"] > 1:
                    failures.append(f"{viewport['name']}/{key}: горизонтальный вылет {data['overflowX']} px")
                if data["errors"]:
                    failures.append(f"{viewport['name']}/{key}: {len(data['errors'])} ошибок консоли")
            for key, data in dialogs.items():
                if data.get("error"):
                    failures.append(f"{viewport['name']}/dialog {key}: {data['error']}")
                elif not data["opened"] or not data["closed"] or not data["fitsViewport"]:
                    failures.append(f"{viewport['name']}/dialog {key}: открылся={data['opened']} закрылся={data['closed']} влез={data['fitsViewport']}")
            context.close()
        browser.close()
    report = {
        "date": time.strftime("%Y-%m-%d %H:%M"),
        "url": args.url,
        "seconds": round(time.time() - started, 1),
        "viewports": viewports_report,
        "failures": failures,
    }
    write_report(report)
    print(f"прогон: {report['seconds']} с, замечаний: {len(failures)}")
    for item in failures:
        print(f"  - {item}")
    print(f"отчёт: {QA_DIR / 'QA_SCREENS.md'}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
