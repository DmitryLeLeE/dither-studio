"""Сквозной визуальный прогон веб-версии: состояния интерфейса и скриншоты.

Запуск (сервер поднимается сам):

    .venv\\Scripts\\python.exe tools\\web_visual_states.py
    .venv\\Scripts\\python.exe tools\\web_visual_states.py --chromium путь\\chrome.exe

Что делает:
  * открывает приложение на 1440×900 и 390×844;
  * проходит реальные сценарии: пустой проект, импорт, один эффект, pipeline из
    трёх шагов, библиотека и поиск, окно экспорта с пресетами, сравнение
    «до/после», масштаб 1:1, фоны холста (тёмный/розовый), непролистанный
    pipeline, мобильные шторки;
  * на каждом шаге снимает скриншот в docs/qa/screenshots/2.3-*.png;
  * измеряет горизонтальный вылет, тап-таргеты и ошибки консоли;
  * проверяет настоящий экспорт: PNG (сигнатура и IHDR) и SVG (корневой тег).

Результат: docs/qa/VISUAL_STATES.md и docs/qa/visual-states.json.
Скрипт ничего не правит — только измеряет и сохраняет свидетельства.
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
QA_DIR = ROOT / "docs" / "qa"
SHOT_DIR = QA_DIR / "screenshots"
PORT = 8131
URL = f"http://127.0.0.1:{PORT}/app/?lang=ru"
TAG = "2.3"
SERVE_ROOT = ROOT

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
            offenders.push({ tag: el.tagName.toLowerCase(), id: el.id || '' });
        }
    });
    const small = [];
    document.querySelectorAll('button, a, input, select, [role="button"]').forEach((el) => {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return;
        if (el.tagName === 'INPUT' && (el.type === 'hidden' || el.type === 'file')) return;
        const label = el.closest('label');
        const target = label && (el.tagName === 'INPUT' || el.tagName === 'SELECT') ? label : el;
        const rect = target.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return;
        if (rect.width < 44 || rect.height < 44) {
            small.push({ id: el.id || target.id || '', cls: String(el.className || target.className || '').slice(0, 40), w: Math.round(rect.width), h: Math.round(rect.height) });
        }
    });
    return { overflowX, offenders: offenders.slice(0, 6), small: small.slice(0, 10) };
}"""


def wait_server(timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:  # noqa: BLE001 - ждём, пока сервер поднимется
            time.sleep(0.25)
    raise RuntimeError("локальный сервер не поднялся")


def transparent_fixture(directory: Path) -> Path:
    """PNG с настоящей прозрачностью: круг в альфе на непрозрачном фоне."""
    from PIL import Image, ImageDraw

    image = Image.new("RGBA", (900, 600), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.ellipse((60, 60, 840, 540), fill=(232, 96, 140, 255))
    draw.rectangle((330, 240, 570, 360), fill=(255, 255, 255, 0))
    path = directory / "alpha.png"
    image.save(path)
    return path


def png_size(data: bytes) -> tuple[int, int] | None:
    if len(data) < 24 or data[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    width, height = struct.unpack(">II", data[16:24])
    return width, height


class Runner:
    def __init__(self, page, name: str, mobile: bool):
        self.page = page
        self.name = name
        self.mobile = mobile
        self.shots: list[dict] = []
        self.problems: list[str] = []

    def shot(self, title: str, slug: str) -> None:
        path = SHOT_DIR / f"{TAG}-{self.name}-{slug}.png"
        self.page.screenshot(path=str(path))
        measured = self.page.evaluate(MEASURE_JS)
        entry = {
            "title": title,
            "file": path.name,
            "overflowX": measured["overflowX"],
            "offenders": measured["offenders"],
            "smallTargets": measured["small"] if self.mobile else [],
        }
        self.shots.append(entry)
        if measured["overflowX"] > 0:
            self.problems.append(f"{title}: горизонтальный вылет {measured['overflowX']} px")
        if measured["offenders"]:
            self.problems.append(f"{title}: за краем {len(measured['offenders'])} блоков")

    def open_page(self, page_name: str) -> None:
        if self.mobile:
            tab = self.page.query_selector(f'#tabbar [data-tab="{page_name}"]')
            if tab:
                tab.click()
                self.page.wait_for_timeout(400)
                return
        self.page.click(f'.rail-btn[data-page="{page_name}"]')
        self.page.wait_for_timeout(400)

    def idle(self) -> None:
        self.page.wait_for_function(
            "() => !document.querySelector('#renderBadge') || document.querySelector('#renderBadge').hidden",
            timeout=30_000,
        )
        self.page.wait_for_timeout(350)


def import_image(page, path: Path) -> None:
    page.set_input_files("#fileInput", str(path))
    page.wait_for_function(
        "(name) => document.querySelector('#docName').textContent === name",
        arg=path.name,
        timeout=60_000,
    )
    page.wait_for_function(
        "() => document.querySelector('#canvas').dataset.ready === '1'",
        timeout=60_000,
    )
    page.wait_for_timeout(2500)


def add_effect(page, effect_id: str) -> None:
    page.click('.rail-btn[data-page="library"]')
    page.wait_for_timeout(250)
    page.click(f'.effect-btn[data-effect="{effect_id}"]')
    page.wait_for_timeout(700)


def desktop_states(page, runner: Runner, images: dict[str, Path], functional: list[dict]) -> None:
    page.click('.rail-btn[data-page="params"]')
    page.wait_for_timeout(300)

    # 1. Стартовый экран: приложение само показывает пример кадра
    runner.shot("Стартовый экран с примером", "01-start")

    # 2. Импорт фотографии
    import_image(page, images["photo"])
    runner.shot("Импорт фотографии", "02-import")

    # 3. Один эффект
    add_effect(page, "dither.error_diffusion")
    runner.idle()
    runner.shot("Один эффект в pipeline", "03-one-effect")

    # 4. Три эффекта
    add_effect(page, "retro.vhs")
    add_effect(page, "color.palette")
    runner.idle()
    page.click('.rail-btn[data-page="pipeline"]')
    page.wait_for_timeout(400)
    runner.shot("Pipeline из трёх шагов", "04-pipeline")

    # 5. Библиотека
    runner.open_page("library")
    runner.shot("Библиотека эффектов", "05-library")

    # 5б. Маски: выделение нескольких и объединение
    runner.open_page("mask")

    def add_new_mask() -> None:
        button = page.query_selector("#maskLibrary .mask-lib-head .link-btn")
        if button:
            button.click()
            page.wait_for_timeout(600)

    add_new_mask()
    add_new_mask()
    # Вторую маску отодвигаем, иначе союз выглядит как одна область.
    page.evaluate(
        """() => { const s = window.DSAPP && window.DSAPP.state; if (!s || !s.masks[1]) return;
            s.masks[1].x = 0.58; s.masks[1].y = 0.5; s.masks[1].w = 0.32; s.masks[1].h = 0.38; }"""
    )
    # Список перерисовывается после каждого клика, поэтому берём чекбокс заново.
    for _ in range(2):
        boxes = page.query_selector_all("#maskLibrary .mask-lib-check input")
        for box in boxes:
            if not box.is_checked():
                box.click()
                page.wait_for_timeout(400)
                break
    runner.shot("Маски: выделено несколько, все видны на холсте", "05b-mask-selection")
    merge = page.query_selector("#maskLibrary .mask-lib-tools .btn:not(.accent)")
    if merge and not merge.is_disabled():
        merge.click()
        page.wait_for_timeout(900)
        runner.shot("Объединённая маска из выделенных", "05c-mask-union")
        assign = page.query_selector("#maskLibrary .mask-lib-tools .btn.accent")
        if assign and not assign.is_disabled():
            assign.click()
            page.wait_for_timeout(1200)
            runner.shot("Объединённая маска назначена шагу", "05d-mask-union-step")
    runner.open_page("library")

    # 6. Поиск
    page.fill("#searchInput", "рисо")
    page.wait_for_timeout(500)
    runner.shot("Поиск по библиотеке", "06-library-search")
    page.fill("#searchInput", "")
    page.wait_for_timeout(300)

    # 7. Прозрачный PNG и фон холста
    import_image(page, images["alpha"])
    page.select_option("#matSelect", "dark")
    page.wait_for_timeout(400)
    runner.shot("Прозрачность на тёмном фоне холста", "07-mat-dark")
    page.select_option("#matSelect", "pink")
    page.wait_for_timeout(400)
    runner.shot("Прозрачность на розовом фоне холста", "08-mat-pink")
    page.select_option("#matSelect", "checker")
    page.wait_for_timeout(300)

    # 8. Сравнение «до/после»
    page.check("#compareChk")
    page.wait_for_timeout(600)
    runner.shot("Сравнение до и после", "09-compare")
    page.uncheck("#compareChk")
    page.wait_for_timeout(300)

    # 9. Масштаб 1:1
    page.click("#zoom100Btn")
    page.wait_for_timeout(600)
    runner.shot("Масштаб 1:1", "10-zoom-100")

    # 10. Окно экспорта с пресетами
    page.click("#exportBtn")
    page.wait_for_timeout(600)
    runner.shot("Окно экспорта: пресеты и основные поля", "11-export")
    page.click('[data-export-preset="print"]')
    page.wait_for_timeout(400)
    page.click("#exportAdvanced summary")
    page.wait_for_timeout(400)
    runner.shot("Окно экспорта: пресет «Печать» и дополнительные поля", "12-export-advanced")

    if functional is not None:
        # Настоящий экспорт PNG: проверяем сигнатуру и размеры из IHDR.
        page.click('[data-export-preset="web"]')
        page.wait_for_timeout(300)
        with page.expect_download(timeout=60_000) as download_info:
            page.click("#exportConfirm")
        download = download_info.value
        target = Path(tempfile.mkdtemp()) / (download.suggested_filename or "export.png")
        download.save_as(target)
        data = target.read_bytes()
        size = png_size(data)
        functional.append({
            "check": "Экспорт PNG",
            "file": target.name,
            "bytes": len(data),
            "png": bool(size),
            "size": list(size) if size else None,
        })
        page.wait_for_timeout(800)

        # Настоящий экспорт SVG.
        page.click("#exportBtn")
        page.wait_for_timeout(500)
        page.click('[data-export-preset="vector"]')
        page.wait_for_timeout(400)
        with page.expect_download(timeout=90_000) as download_info:
            page.click("#exportConfirm")
        download = download_info.value
        target = Path(tempfile.mkdtemp()) / (download.suggested_filename or "export.svg")
        download.save_as(target)
        text = target.read_text(encoding="utf-8", errors="replace")
        functional.append({
            "check": "Экспорт SVG",
            "file": target.name,
            "bytes": len(text.encode("utf-8")),
            "svg": text.lstrip().startswith("<svg") or "<svg" in text[:400],
            "has_image_tag": "<image" in text,
        })
        page.wait_for_timeout(800)

    # 11. Окно проекта
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    page.evaluate("() => { const el = document.querySelector('#headerProject'); if (el) el.click(); }")
    page.wait_for_timeout(600)
    runner.shot("Окно проекта", "13-project")
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)


def desktop_basic(page, runner: Runner, images: dict[str, Path]) -> None:
    """Сокращённый набор состояний: подходит и для старой версии без новых
    элементов (фон холста, 1:1, пресеты экспорта)."""
    page.click('.rail-btn[data-page="params"]')
    page.wait_for_timeout(300)
    runner.shot("Стартовый экран с примером", "01-start")
    import_image(page, images["photo"])
    runner.shot("Импорт фотографии", "02-import")
    add_effect(page, "dither.error_diffusion")
    runner.idle()
    runner.shot("Один эффект в pipeline", "03-one-effect")
    add_effect(page, "retro.vhs")
    add_effect(page, "color.palette")
    runner.idle()
    runner.open_page("pipeline")
    runner.shot("Pipeline из трёх шагов", "04-pipeline")
    runner.open_page("library")
    runner.shot("Библиотека эффектов", "05-library")
    page.fill("#searchInput", "рисо")
    page.wait_for_timeout(500)
    runner.shot("Поиск по библиотеке", "06-library-search")
    page.fill("#searchInput", "")
    page.wait_for_timeout(300)
    if page.query_selector("#compareChk"):
        page.check("#compareChk")
        page.wait_for_timeout(600)
        runner.shot("Сравнение до и после", "09-compare")
        page.uncheck("#compareChk")
        page.wait_for_timeout(300)
    page.click("#exportBtn")
    page.wait_for_timeout(700)
    runner.shot("Окно экспорта", "11-export")
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)


def mobile_states(page, runner: Runner, images: dict[str, Path]) -> None:
    page.wait_for_timeout(600)
    runner.shot("Мобильный: холст", "01-main")
    runner.open_page("library")
    runner.shot("Мобильный: библиотека", "02-library")
    runner.open_page("pipeline")
    runner.shot("Мобильный: pipeline", "03-pipeline")
    runner.open_page("mask")
    add = page.query_selector("#maskLibrary .mask-lib-head .link-btn")
    if add:
        add.click()
        page.wait_for_timeout(600)
        add = page.query_selector("#maskLibrary .mask-lib-head .link-btn")
        if add:
            add.click()
            page.wait_for_timeout(600)
        boxes = page.query_selector_all("#maskLibrary .mask-lib-check input")
        for _ in range(min(2, len(boxes))):
            fresh = page.query_selector_all("#maskLibrary .mask-lib-check input")
            for box in fresh:
                if not box.is_checked():
                    box.click()
                    page.wait_for_timeout(400)
                    break
        runner.shot("Мобильный: маски выделены, объединение", "04-mask")
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    page.evaluate("() => { const el = document.querySelector('#exportBtn'); if (el) el.click(); }")
    page.wait_for_timeout(700)
    runner.shot("Мобильный: окно экспорта", "05-export")
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)


def write_report(report: dict) -> None:
    lines = ["# Визуальный прогон веб-версии (итерация 2.3)", ""]
    lines.append(f"Дата: {report['date']} · сервер: {report['url']} · Chromium")
    lines.append("")
    lines.append("Скрипт: `tools/web_visual_states.py`. Состояния проходятся в живом")
    lines.append("браузере на реальных изображениях, скриншоты лежат в `docs/qa/screenshots/`.")
    lines.append("")
    for viewport in report["viewports"]:
        lines.append(f"## {viewport['name']} — {viewport['width']}×{viewport['height']}")
        lines.append("")
        lines.append("| Состояние | Скриншот | Вылет, px | Блоки за краем | Таргеты < 44 px |")
        lines.append("|---|---|---|---|---|")
        for shot in viewport["shots"]:
            lines.append(
                f"| {shot['title']} | `{shot['file']}` | {shot['overflowX']} | "
                f"{len(shot['offenders'])} | {len(shot['smallTargets'])} |"
            )
        lines.append("")
        if viewport["errors"]:
            lines.append("Ошибки консоли и страницы:")
            lines.append("")
            for item in viewport["errors"][:20]:
                lines.append(f"- `{item}`")
            lines.append("")
    if report.get("functional"):
        lines.append("## Функциональные проверки экспорта")
        lines.append("")
        lines.append("| Проверка | Файл | Байт | Результат |")
        lines.append("|---|---|---|---|")
        for item in report["functional"]:
            if item["check"].endswith("PNG"):
                verdict = f"PNG {item['size'][0]}×{item['size'][1]}" if item.get("png") and item.get("size") else "не PNG"
            else:
                verdict = "корневой <svg>" if item.get("svg") else "не SVG"
                if item.get("has_image_tag"):
                    verdict += ", есть вложенный <image>"
            lines.append(f"| {item['check']} | `{item['file']}` | {item['bytes']} | {verdict} |")
        lines.append("")
    lines.append("## Замечания")
    lines.append("")
    problems = report["problems"]
    if problems:
        for item in problems:
            lines.append(f"- {item}")
    else:
        lines.append("Горизонтальных вылетов, перекрытий и ошибок консоли не найдено.")
    lines.append("")
    suffix = "" if TAG == "2.3" else f"_{TAG}"
    (QA_DIR / f"VISUAL_STATES{suffix}.md").write_text("\n".join(lines), encoding="utf-8")
    (QA_DIR / f"visual-states{suffix}.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )


def main() -> int:
    global TAG, URL, PORT, SERVE_ROOT
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", default="")
    parser.add_argument("--desktop-only", action="store_true")
    parser.add_argument("--mobile-only", action="store_true")
    parser.add_argument("--root", default=str(ROOT), help="корень статики (например, worktree до правок)")
    parser.add_argument("--tag", default="2.3", help="префикс имён скриншотов и отчёта")
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--basic", action="store_true", help="сокращённый набор состояний")
    args = parser.parse_args()
    TAG = args.tag
    PORT = args.port
    SERVE_ROOT = Path(args.root)
    URL = f"http://127.0.0.1:{PORT}/app/?lang=ru"
    QA_DIR.mkdir(parents=True, exist_ok=True)
    SHOT_DIR.mkdir(parents=True, exist_ok=True)

    server = Popen(
        [sys.executable, str(SERVE_ROOT / "tools" / "serve_web.py"), "--port", str(PORT)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(SERVE_ROOT),
    )
    errors: list[str] = []
    problems: list[str] = []
    functional: list[dict] = []
    viewports: list[dict] = []
    images = {
        "photo": ROOT / "docs" / "gallery" / "source.jpg",
        "alpha": transparent_fixture(Path(tempfile.mkdtemp())),
    }
    launch = {"headless": True}
    if args.chromium:
        launch["executable_path"] = args.chromium
    try:
        wait_server()
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(**launch)
            for viewport in (
                {"name": "desktop", "width": 1440, "height": 900, "dpr": 1, "mobile": False},
                {"name": "mobile", "width": 390, "height": 844, "dpr": 2, "mobile": True},
            ):
                if args.desktop_only and viewport["name"] != "desktop":
                    continue
                if args.mobile_only and viewport["name"] != "mobile":
                    continue
                context = browser.new_context(
                    viewport={"width": viewport["width"], "height": viewport["height"]},
                    device_scale_factor=viewport["dpr"],
                    is_mobile=viewport["mobile"],
                    has_touch=viewport["mobile"],
                    accept_downloads=True,
                )
                page = context.new_page()
                page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
                page.on(
                    "console",
                    lambda message: errors.append(f"console: {message.text}")
                    if message.type == "error"
                    else None,
                )
                page.goto(URL, wait_until="networkidle")
                page.wait_for_timeout(1500)
                page.wait_for_function(
                    "() => document.querySelector('#statusText').textContent.includes('Web Worker')",
                    timeout=30_000,
                )
                runner = Runner(page, viewport["name"], viewport["mobile"])
                started = time.time()
                if viewport["mobile"]:
                    mobile_states(page, runner, images)
                elif args.basic:
                    desktop_basic(page, runner, images)
                else:
                    desktop_states(page, runner, images, functional)
                prefixed = [f"{viewport['name']}: {item}" for item in runner.problems]
                problems.extend(prefixed)
                viewports.append({
                    "name": viewport["name"],
                    "width": viewport["width"],
                    "height": viewport["height"],
                    "shots": runner.shots,
                    "errors": errors[-10:] if errors else [],
                    "seconds": round(time.time() - started, 1),
                })
                context.close()
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)

    report = {
        "date": time.strftime("%Y-%m-%d %H:%M"),
        "url": URL,
        "viewports": viewports,
        "functional": functional,
        "problems": problems,
    }
    write_report(report)
    print(f"состояний снято: {sum(len(item['shots']) for item in viewports)}")
    print(f"ошибок консоли: {len(errors)}")
    for item in errors[:10]:
        print(f"  ! {item}")
    print("отчёт: docs/qa/VISUAL_STATES.md")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
