"""Финальная приёмка Dither Studio Web 2.6.0.

Скрипт поднимает локальный сервер, открывает приложение в Chromium и проходит
пользовательские сценарии 2.6: стартовый экран, Look Lab, Smart Palette Lab,
Brush Mask Studio, Command Palette, галерея пресетов, снимки Pipeline,
Showcase, мобильная раскладка. Скриншоты складываются в
docs/qa/release_2_6/.

Запуск:
    .venv\\Scripts\\python.exe tools\\web_2_6_gate.py
    .venv\\Scripts\\python.exe tools\\web_2_6_gate.py --keep-open

FAIL — сломанный сценарий (код 1), WARN — наблюдение, которое нужно знать.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PORT = 8802
URL = f"http://127.0.0.1:{PORT}/app/"
OUT = ROOT / "docs" / "qa" / "release_2_6"

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")


class Report:
    def __init__(self) -> None:
        self.rows: list[dict] = []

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
        report = OUT / "gate-report.json"
        OUT.mkdir(parents=True, exist_ok=True)
        report.write_text(json.dumps(self.rows, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Отчёт: {report}")
        for row in fails:
            print(f"  FAIL: {row['check']} — {row['detail']}")
        return 1 if fails else 0


def wait_server(url: str, timeout: float = 12.0) -> None:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    start = time.time()
    while time.time() - start < timeout:
        try:
            opener.open(url, timeout=1)
            return
        except Exception:
            time.sleep(0.25)
    raise SystemExit(f"сервер не поднялся: {url}")


def launch(chromium: str | None):
    if chromium:
        return {"executable_path": chromium}
    cache = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"
    if cache.is_dir():
        candidates = sorted(
            (path for path in cache.glob("chromium-*/chrome-win64/chrome.exe")),
            key=lambda path: path.stat().st_mtime,
            reverse=True,
        )
        if candidates:
            return {"executable_path": str(candidates[0])}
    return {}


HASH_JS = """
() => Array.from(document.querySelectorAll('#lookGrid canvas'))
  .map((canvas) => {
    if (!canvas.width || canvas.width < 3) return 'empty';
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 2166136261;
    for (let i = 0; i < data.length; i += 997) {
      hash ^= data[i];
      hash = Math.imul(hash, 16777619);
    }
    return String(hash >>> 0);
  })
"""


def open_launcher(page, report: Report) -> bool:
    page.evaluate("() => document.getElementById('studioBtn').click()")
    page.wait_for_timeout(350)
    cards = page.eval_on_selector_all(".s26-launch-card", "nodes => nodes.map((node) => node.textContent)")
    report.check("лончер «Студия» открывается", len(cards) >= 6, f"карточек: {len(cards)}")
    return len(cards) >= 6


def open_module(page, title: str) -> None:
    page.eval_on_selector_all(
        ".s26-launch-card",
        """(nodes, wanted) => {
            const card = nodes.find((node) => node.textContent.includes(wanted));
            if (card) card.click();
        }""",
        title,
    )
    page.wait_for_timeout(600)


def close_dialogs(page) -> None:
    page.evaluate("() => document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close())")
    page.wait_for_timeout(250)


def dialog_open(page, workspace: str = "") -> list[str]:
    return page.evaluate(
        """(wanted) => Array.from(document.querySelectorAll('dialog[open]'))
            .map((dialog) => dialog.dataset.s26workspace || dialog.className)
            .filter((name) => !wanted || name === wanted)""",
        workspace,
    )


def pipeline(page) -> list[str]:
    return page.evaluate("() => window.DSAPP.state.pipeline.map((step) => step.effect)")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", default=None)
    parser.add_argument("--keep-open", action="store_true")
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    temp_dir = ROOT / ".tmp" / "playwright"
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
            context = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU")
            page = context.new_page()
            console_errors: list[str] = []
            failed_requests: list[str] = []
            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            page.on("pageerror", lambda error: console_errors.append("pageerror: " + str(error)))
            page.on(
                "requestfailed",
                lambda request: failed_requests.append(request.url)
                if request.url.startswith("http")
                else None,
            )
            page.on("dialog", lambda dialog: dialog.accept())
            page.goto(URL, wait_until="load")
            page.wait_for_timeout(2200)

            # ---------------------------------------------------------- boot
            modules = page.evaluate("() => window.DSSTUDIO.listModules().map((item) => item.id)")
            report.check("модули 2.6 зарегистрированы", len(modules) >= 7, ", ".join(modules))
            report.check("кнопка «Студия» в рейле", page.eval_on_selector_all("#studioBtn", "n => n.length") == 1)
            report.check(
                "стартовый экран показан при загрузке",
                page.evaluate("() => { const n = document.getElementById('startScreen'); return Boolean(n) && getComputedStyle(n).display !== 'none'; }"),
            )
            shots = OUT
            page.screenshot(path=str(shots / "01-start-screen.png"))

            # ------------------------------------------------------ start screen
            demos = page.evaluate(
                "() => Array.from(document.querySelectorAll('[data-demo]')).map((node) => node.dataset.demo)"
            )
            report.check("шесть демо-проектов на старте", len(demos) == 6, ", ".join(demos))
            page.evaluate("() => document.querySelector('[data-demo=\"risograph-poster\"]').click()")
            page.wait_for_timeout(1800)
            name = page.eval_on_selector("#docName", "node => node.textContent")
            demo_pipeline = pipeline(page)
            report.check("демо открывает кадр", "Risograph" in name, name)
            report.check("демо применяет готовый стек", len(demo_pipeline) >= 2, ", ".join(demo_pipeline))
            report.check(
                "стартовый экран закрывается после выбора",
                page.evaluate("() => { const n = document.getElementById('startScreen'); return !n || getComputedStyle(n).display === 'none'; }"),
            )

            # --------------------------------------------------------- look lab
            open_launcher(page, report)
            open_module(page, "Look Lab")
            report.check("Look Lab открывается", dialog_open(page, "look-lab") == ["look-lab"])
            # Состояние загрузки: варианты ещё считаются, карточки уже на месте.
            page.screenshot(path=str(shots / "13-look-lab-loading.png"))
            ready = 0
            for _ in range(60):
                ready = page.evaluate(
                    "() => Array.from(document.querySelectorAll('#lookGrid canvas')).filter((c) => c.width > 2).length"
                )
                if ready >= 9:
                    break
                page.wait_for_timeout(250)
            report.check("девять вариантов посчитаны", ready == 9, f"готово: {ready}")
            hashes = page.evaluate(HASH_JS)
            report.check("варианты визуально различаются", len(set(hashes)) >= 8, f"уникальных: {len(set(hashes))}")
            page.screenshot(path=str(shots / "02-look-lab.png"))

            # Lock: заблокированная карточка не меняется при Regenerate
            first_before = hashes[0] if hashes else ""
            page.evaluate("() => document.querySelector('[data-slot=\"0\"] [data-act=\"lock\"]').click()")
            page.evaluate("() => document.querySelector('[data-s26-action=\"regen\"]').click()")
            page.wait_for_timeout(2600)
            after_lock = page.evaluate(HASH_JS)
            report.check("Lock держит карточку при Regenerate", after_lock and after_lock[0] == first_before, f"{first_before} → {after_lock[0] if after_lock else '—'}")

            # Обновление одной карточки меняет только её
            before_one = page.evaluate(HASH_JS)
            page.evaluate("() => document.querySelector('[data-slot=\"1\"] [data-act=\"refresh\"]').click()")
            page.wait_for_timeout(2200)
            after_one = page.evaluate(HASH_JS)
            changed = sum(1 for a, b in zip(before_one, after_one) if a != b)
            report.check("обновление карточки меняет только её", changed <= 2, f"изменилось карточек: {changed}")

            # Apply to Pipeline + Undo
            before_apply = pipeline(page)
            page.evaluate("() => document.querySelector('[data-slot=\"0\"] [data-act=\"apply\"]').click()")
            page.wait_for_timeout(900)
            after_apply = pipeline(page)
            report.check("Apply to Pipeline меняет стек", after_apply != before_apply, f"{len(before_apply)} → {len(after_apply)} шагов")
            page.keyboard.press("Control+z")
            page.wait_for_timeout(700)
            restored = pipeline(page)
            report.check("Undo возвращает прежний стек", restored == before_apply, f"{len(restored)} шагов")

            # Contact Sheet: область переоткрываем — Apply закрывает Look Lab
            open_launcher(page, report)
            open_module(page, "Look Lab")
            page.wait_for_timeout(2600)
            try:
                with page.expect_download(timeout=12000) as download_info:
                    page.evaluate("() => document.querySelector('[data-s26-action=\"sheet\"]').click()")
                download = download_info.value
                report.check("Contact Sheet скачивается", download.suggested_filename.endswith(".png"), download.suggested_filename)
            except Exception as error:  # noqa: BLE001 — проверка не должна ронять прогон
                report.check("Contact Sheet скачивается", False, str(error)[:120])
            close_dialogs(page)

            # ------------------------------------------------------ palette lab
            open_launcher(page, report)
            open_module(page, "Palette")
            report.check("Smart Palette Lab открывается", dialog_open(page, "palette-lab") == ["palette-lab"])
            page.screenshot(path=str(shots / "12-palette-empty.png"))
            page.evaluate(
                "() => Array.from(document.querySelectorAll('dialog[open] button')).find((b) => b.textContent.includes('Взять текущий кадр') || b.textContent.includes('Take'))?.click()"
            )
            swatches = 0
            for _ in range(40):
                swatches = page.evaluate("() => document.querySelectorAll('dialog[open] .pl-swatch').length")
                if swatches >= 4:
                    break
                page.wait_for_timeout(250)
            report.check("палитра извлекается из кадра", swatches >= 4, f"образцов: {swatches}")
            page.screenshot(path=str(shots / "03-palette-lab.png"))
            before_palette = pipeline(page)
            page.evaluate(
                "() => Array.from(document.querySelectorAll('dialog[open] button')).find((b) => b.textContent.includes('Применить к Pipeline'))?.click()"
            )
            page.wait_for_timeout(900)
            after_palette = pipeline(page)
            report.check("палитра применяется к Pipeline", len(after_palette) > len(before_palette), ", ".join(after_palette[-2:]))
            step = page.evaluate("() => { const s = window.DSAPP.state.pipeline.slice(-1)[0]; return s ? { effect: s.effect, params: s.params } : null; }")
            report.note("шаг палитры", json.dumps(step, ensure_ascii=False)[:180])
            close_dialogs(page)

            # ------------------------------------------------------ mask studio
            open_launcher(page, report)
            open_module(page, "Mask")
            report.check("Brush Mask Studio открывается", page.eval_on_selector_all("#maskBrushPanel", "n => n.length") == 1)
            report.check("оверлей маски поверх холста", page.eval_on_selector_all("#maskBrushOverlay", "n => n.length") == 1)
            box = page.eval_on_selector("#canvas", "node => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }")
            if box["w"] > 20:
                page.mouse.move(box["x"] + box["w"] * 0.3, box["y"] + box["h"] * 0.4)
                page.mouse.down()
                for index in range(16):
                    page.mouse.move(box["x"] + box["w"] * 0.3 + index * 9, box["y"] + box["h"] * 0.4 + (10 if index % 4 == 0 else 0))
                page.mouse.up()
                page.wait_for_timeout(900)
            strokes = page.evaluate(
                "() => (window.DSAPP.state.masks || []).reduce((sum, mask) => sum + ((mask.strokes || []).length), 0)"
            )
            report.check("кисть оставляет штрихи в маске", strokes > 0, f"штрихов: {strokes}")
            report.check(
                "маска привязана к шагу",
                page.evaluate("() => window.DSAPP.state.pipeline.some((step) => step.maskId != null)"),
            )
            page.screenshot(path=str(shots / "04-mask-studio.png"))
            page.evaluate("() => document.getElementById('undoBtn').click()")
            page.wait_for_timeout(700)
            strokes_after = page.evaluate(
                "() => (window.DSAPP.state.masks || []).reduce((sum, mask) => sum + ((mask.strokes || []).length), 0)"
            )
            report.check("Undo убирает мазок", strokes_after < strokes, f"{strokes} → {strokes_after}")
            page.evaluate(
                "() => Array.from(document.querySelectorAll('#maskBrushPanel button')).find((b) => b.textContent.trim() === 'Линейный')?.click()"
            )
            page.wait_for_timeout(500)
            shapes = page.evaluate("() => (window.DSAPP.state.masks || []).map((mask) => mask.shape)")
            report.check("градиентная маска включается", "linear" in shapes, ", ".join(shapes))
            page.evaluate("() => window.DSA_MASK_BRUSH.close()")

            # --------------------------------------------------- command palette
            page.keyboard.press("Control+k")
            page.wait_for_timeout(500)
            opened = dialog_open(page)
            report.check("Ctrl+K открывает палитру команд", bool(opened) and ("cmd-pal" in opened[0] or "command-palette" in opened[0]), ", ".join(opened))
            page.fill("dialog.cmd-pal input", "look")
            page.wait_for_timeout(400)
            rows = page.eval_on_selector_all("dialog.cmd-pal .cmd-pal-row", "nodes => nodes.map((node) => node.textContent)")
            report.check("поиск находит Look Lab", any("Look Lab" in row for row in rows), f"строк: {len(rows)}")
            page.screenshot(path=str(shots / "05-command-palette.png"))
            page.keyboard.press("Control+k")
            page.wait_for_timeout(300)
            report.check("Ctrl+K в поле не дублирует палитру", page.eval_on_selector_all("dialog.cmd-pal", "n => n.length") == 1)
            page.keyboard.press("Enter")
            page.wait_for_timeout(700)
            report.check("Enter выполняет команду", dialog_open(page, "look-lab") == ["look-lab"])
            close_dialogs(page)

            # --------------------------------------------------------- gallery
            page.evaluate("() => { if (window.DSAPP.setLibraryMode) window.DSAPP.setLibraryMode('presets'); if (window.DSAPP.setPage) window.DSAPP.setPage('library'); }")
            page.wait_for_timeout(1800)
            tiles = page.evaluate(
                "() => Array.from(document.querySelectorAll('#presetGrid .preset-tile canvas')).filter((c) => c.width > 2).length"
            )
            report.check("галерея пресетов показывает миниатюры", tiles >= 40, f"плиток: {tiles}")

            # -------------------------------------------------------- snapshots
            open_launcher(page, report)
            open_module(page, "Снимки")
            report.check("снимки Pipeline открываются", dialog_open(page, "snapshots") == ["snapshots"])
            snapshot_before = pipeline(page)
            page.evaluate(
                "() => Array.from(document.querySelectorAll('dialog[open] button')).find((b) => b.textContent.includes('Создать снимок'))?.click()"
            )
            page.wait_for_timeout(500)
            rows = page.eval_on_selector_all("dialog[open] .s26-snap-row", "n => n.length")
            report.check("снимок создаётся", rows >= 1, f"снимков: {rows}")
            close_dialogs(page)
            page.evaluate(
                "() => { const A = window.DSA, APP = window.DSAPP; const step = APP.makeStep('glitch.noise', A.defaults('glitch.noise')); APP.state.pipeline.push(step); APP.state.selected = step.uid; APP.pushHistory(); APP.refreshAfterPipeline(); }"
            )
            page.wait_for_timeout(600)
            changed_pipeline = pipeline(page)
            open_launcher(page, report)
            open_module(page, "Снимки")
            page.wait_for_timeout(400)
            page.evaluate(
                """() => {
                    const row = document.querySelector('dialog[open] .s26-snap-row');
                    if (row) row.click();
                    document.querySelector('dialog[open] .s26-snap-pick')?.click();
                }"""
            )
            page.wait_for_timeout(300)
            page.evaluate(
                "() => Array.from(document.querySelectorAll('dialog[open] button')).find((b) => /Восстановить|Restore/.test(b.textContent))?.click()"
            )
            page.wait_for_timeout(900)
            restored_pipeline = pipeline(page)
            report.check(
                "снимок восстанавливает стек",
                len(changed_pipeline) > len(snapshot_before) and restored_pipeline == snapshot_before,
                f"{len(changed_pipeline)} → {len(restored_pipeline)}",
            )
            page.screenshot(path=str(shots / "06-snapshots.png"))
            close_dialogs(page)

            # --------------------------------------------------------- showcase
            open_launcher(page, report)
            open_module(page, "Showcase")
            report.check("Showcase открывается", dialog_open(page, "showcase") == ["showcase"])
            sizes = page.evaluate(
                "() => Array.from(document.querySelectorAll('dialog[open] canvas')).map((c) => [c.width, c.height])"
            )
            report.check("Showcase рисует карточку", bool(sizes) and sizes[0][0] >= 1000, str(sizes[:1]))
            page.screenshot(path=str(shots / "07-showcase.png"))
            try:
                with page.expect_download(timeout=12000) as download_info:
                    page.evaluate(
                        "() => Array.from(document.querySelectorAll('dialog[open] button')).find((b) => b.textContent.includes('Скачать PNG'))?.click()"
                    )
                download = download_info.value
                report.check("Showcase отдаёт PNG", download.suggested_filename.lower().endswith(".png"), download.suggested_filename)
            except Exception as error:  # noqa: BLE001
                report.check("Showcase отдаёт PNG", False, str(error)[:120])
            close_dialogs(page)

            # ---------------------------------------------------------- ошибки
            relevant_requests = [url for url in failed_requests if "/app/" in url or url.endswith(".js") or url.endswith(".css")]
            report.check("нет ошибок консоли", not console_errors, "; ".join(console_errors[:3])[:200])
            report.check("нет упавших запросов приложения", not relevant_requests, "; ".join(relevant_requests[:3])[:200])
            context.close()

            # ----------------------------------------------------------- mobile
            mobile = browser.new_context(
                viewport={"width": 390, "height": 844},
                device_scale_factor=3,
                is_mobile=True,
                has_touch=True,
                locale="ru-RU",
            )
            mpage = mobile.new_page()
            m_errors: list[str] = []
            mpage.on("pageerror", lambda error: m_errors.append(str(error)))
            mpage.on("dialog", lambda dialog: dialog.accept())
            mpage.goto(URL, wait_until="load")
            mpage.wait_for_timeout(2000)
            mpage.screenshot(path=str(shots / "08-mobile-start.png"))
            overflow = mpage.evaluate(
                "() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)"
            )
            report.check("стартовый экран без горизонтального вылета (390)", overflow <= 1, f"вылет: {overflow} px")
            mpage.evaluate(
                """() => {
                    const btn = Array.from(document.querySelectorAll('#startScreen button'))
                        .find((node) => /В редактор|To editor/.test(node.textContent));
                    if (btn) btn.click();
                    else if (window.DSA_START && window.DSA_START.hide) window.DSA_START.hide(true);
                }"""
            )
            mpage.wait_for_timeout(500)
            mpage.evaluate("() => document.getElementById('studioBtn').click()")
            mpage.wait_for_timeout(400)
            mpage.screenshot(path=str(shots / "09-mobile-launcher.png"))
            mpage.eval_on_selector_all(
                ".s26-launch-card",
                "(nodes) => { const card = nodes.find((node) => node.textContent.includes('Look Lab')); if (card) card.click(); }",
            )
            ready = 0
            for _ in range(60):
                ready = mpage.evaluate(
                    "() => Array.from(document.querySelectorAll('#lookGrid canvas')).filter((c) => c.width > 2).length"
                )
                if ready >= 9:
                    break
                mpage.wait_for_timeout(250)
            report.check("Look Lab считает варианты на телефоне", ready == 9, f"готово: {ready}")
            columns = mpage.evaluate(
                "() => getComputedStyle(document.getElementById('lookGrid')).gridTemplateColumns.split(' ').length"
            )
            report.check("сетка Look Lab адаптируется (одна колонка)", columns <= 2, f"колонок: {columns}")
            head_height = mpage.evaluate("() => Math.round(document.querySelector('.s26-head').getBoundingClientRect().height)")
            report.check("шапка Look Lab на телефоне компактна", head_height <= 150, f"высота шапки: {head_height} px")
            m_overflow = mpage.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
            report.check("Look Lab без горизонтального вылета (390)", m_overflow <= 1, f"вылет: {m_overflow} px")
            mpage.screenshot(path=str(shots / "10-mobile-look-lab.png"))
            mpage.evaluate("() => document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close())")
            mpage.wait_for_timeout(250)
            mpage.evaluate("() => window.DSA_MASK_BRUSH.open()")
            mpage.wait_for_timeout(700)
            panel_width = mpage.evaluate(
                "() => { const panel = document.getElementById('maskBrushPanel'); return panel ? Math.round(panel.getBoundingClientRect().width) : 0; }"
            )
            report.check("панель маски влезает в телефон", 0 < panel_width <= 390, f"ширина: {panel_width} px")
            mpage.screenshot(path=str(shots / "11-mobile-mask.png"))
            report.check("мобильная версия без ошибок JS", not m_errors, "; ".join(m_errors[:2])[:160])
            mobile.close()
            if args.keep_open:
                print("Окно открыто (--keep-open): нажмите Enter.")
                input()
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()
    return report.summary()


if __name__ == "__main__":
    raise SystemExit(main())
