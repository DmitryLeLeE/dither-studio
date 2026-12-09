"""Аудит доступности веб-версии: axe-core + русский текст в EN-режиме.

Открывает редактор с демо-проектом на десктопе и телефоне (локаль en-US),
по очереди открывает Look Lab, Smart Palette Lab, Brush Mask Studio, снимки,
Showcase и палитру команд и после каждого шага:
  * запускает axe-core (WCAG 2.x A/AA + best-practice);
  * ищет кириллицу в видимом тексте и в aria-label/title/placeholder —
    в английском режиме её быть не должно.

axe-core в репозиторий не входит. Поставьте его рядом одной командой:

    npm install --no-save axe-core
    python tools/web_a11y_check.py

или укажите путь к axe.min.js: AXE_PATH=/путь/axe.min.js. Скрипт не входит в CI:
он ставит зависимость из сети. Код выхода 1 — есть нарушения вне списка
известных (KNOWN ниже).
"""

from __future__ import annotations

import functools
import http.server
import json
import os
import re
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
AXE_CANDIDATES = [
    os.environ.get("AXE_PATH", ""),
    str(ROOT / "node_modules" / "axe-core" / "axe.min.js"),
]

# Известные и принятые отклонения: (правило axe, часть селектора).
KNOWN = {
    # Холст кисти — pointer-only поверхность поверх страницы, вне ориентиров.
    ("region", "#maskBrushOverlay"),
}

MODULES = [
    ("Look Lab", "DSA_LOOKLAB"),
    ("Smart Palette Lab", "DSA_PALETTE_LAB"),
    ("Brush Mask Studio", "DSA_MASK_BRUSH"),
    ("Снимки", "DSA_SNAPSHOTS"),
    ("Showcase", "DSA_SHOWCASE"),
    ("Command Palette", "DSA_CMDPAL"),
]
VIEWPORTS = [("desktop", 1440, 900), ("mobile", 390, 844)]
CYRILLIC = re.compile(r"[А-Яа-яЁё]")

AXE_RUN = """async () => {
  const r = await axe.run(document, {runOnly: {type: 'tag',
    values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice']}});
  return r.violations.map((v) => ({id: v.id, impact: v.impact,
    targets: v.nodes.map((n) => n.target.join(' '))}));
}"""

RU_SCAN = """() => {
  const text = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode; const value = node.nodeValue.trim();
    const el = node.parentElement;
    if (!value || !el || ['SCRIPT', 'STYLE'].includes(el.tagName)) continue;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    if (/[А-Яа-яЁё]/.test(value)) text.add(value.slice(0, 80));
  }
  const attrs = new Set();
  document.querySelectorAll('[aria-label],[title],[placeholder]').forEach((el) => {
    for (const name of ['aria-label', 'title', 'placeholder']) {
      const value = el.getAttribute(name);
      if (value && /[А-Яа-яЁё]/.test(value)) attrs.add(name + ': ' + value.slice(0, 70));
    }
  });
  return {text: [...text], attrs: [...attrs]};
}"""


def find_axe() -> str:
    for candidate in AXE_CANDIDATES:
        if candidate and Path(candidate).is_file():
            return Path(candidate).read_text(encoding="utf-8")
    sys.exit("axe-core не найден: выполните `npm install --no-save axe-core` или задайте AXE_PATH")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:  # noqa: A002 — сигнатура базового класса
        pass


def serve() -> tuple[http.server.ThreadingHTTPServer, str]:
    handler = functools.partial(QuietHandler, directory=str(DOCS))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}/app/index.html"


def audit(page, axe_source: str, label: str, failures: list[str]) -> None:
    page.evaluate(axe_source)
    for violation in page.evaluate(AXE_RUN):
        fresh = [t for t in violation["targets"] if not any(
            violation["id"] == rule and part in t for rule, part in KNOWN)]
        if fresh:
            failures.append(f"{label}: axe {violation['id']} ({violation['impact']}) → {fresh[:2]}")
    leaks = page.evaluate(RU_SCAN)
    for item in leaks["text"][:5]:
        failures.append(f"{label}: русский текст в EN-режиме: {item}")
    for item in leaks["attrs"][:5]:
        failures.append(f"{label}: русский атрибут в EN-режиме: {item}")


def main() -> int:
    axe_source = find_axe()
    server, url = serve()
    failures: list[str] = []
    try:
        with sync_playwright() as playwright:
            try:
                browser = playwright.chromium.launch()
            except Exception:
                browser = playwright.chromium.launch(channel="msedge")
            for name, width, height in VIEWPORTS:
                context = browser.new_context(viewport={"width": width, "height": height}, locale="en-US")
                page = context.new_page()
                page.on("pageerror", lambda error, n=name: failures.append(f"{n}: pageerror {error}"))
                page.goto(url)
                page.wait_for_timeout(1500)
                page.locator(".ss-demo").first.click()
                page.wait_for_timeout(1500)
                audit(page, axe_source, f"{name}/редактор", failures)
                for title, api in MODULES:
                    try:
                        page.evaluate(f"() => window.{api}.open()")
                        page.wait_for_timeout(1200)
                        audit(page, axe_source, f"{name}/{title}", failures)
                    except Exception as error:  # noqa: BLE001 — модуль не открылся: это тоже находка
                        failures.append(f"{name}/{title}: не открылся — {str(error)[:120]}")
                    page.keyboard.press("Escape")
                    page.wait_for_timeout(250)
                context.close()
            browser.close()
    finally:
        server.shutdown()

    unique = list(dict.fromkeys(failures))
    print(json.dumps({"failures": unique}, ensure_ascii=False, indent=1) if unique else "a11y: OK")
    return 1 if unique else 0


if __name__ == "__main__":
    raise SystemExit(main())
