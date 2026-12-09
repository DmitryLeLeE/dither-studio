"""Галерея эффектов и пресетов 2.5.0: честные скриншоты на одном изображении.

Скрипт открывает веб-версию, загружает встроенный пример и по очереди применяет
каждый новый эффект (с параметрами по умолчанию) и каждый новый пресет. Кадр
снимается с холста, поэтому на снимке именно то, что считает движок.

Собирает два контактных листа (PIL) — по ним видно, различаются ли результаты.

Запуск:
    .venv\\Scripts\\python.exe tools\\web_2_5_gallery.py
Результат: docs/qa/release_2_5/fx-*.png, preset-*.png, sheet-effects.png,
sheet-presets.png.
"""

from __future__ import annotations

import os
import sys
import time
import urllib.request
from pathlib import Path
from subprocess import DEVNULL, Popen

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = Path(__file__).resolve().parents[1]
PORT = 8797
URL = f"http://127.0.0.1:{PORT}/app/"
OUT = ROOT / "docs" / "qa" / "release_2_5"

NEW_EFFECTS = [
    ("print.stipple", "Стипплинг"),
    ("print.woodcut", "Ксилография"),
    ("print.engraving", "Гравировка"),
    ("halftone.radial", "Радиальный растр"),
    ("print.riso_multi", "Ризография"),
    ("pattern.moire", "Мурэ"),
    ("print.paper", "Фактура бумаги"),
    ("print.ink_bleed", "Растекание краски"),
    ("color.gradient_map", "Карта градиента"),
    ("color.curves", "Кривые"),
    ("color.hsl", "Выборочный цвет"),
    ("distort.lens", "Дисторсия"),
    ("distort.swirl", "Закручивание"),
    ("distort.displacement", "Смещение"),
]

NEW_PRESETS = [
    "stipple_portrait", "stipple_news", "woodcut_ink", "woodcut_red",
    "engraving_classic", "engraving_banknote", "radial_print", "radial_rays",
    "riso_four", "riso_teal", "paper_zine", "ink_bleed_press",
    "moire_silk", "moire_chroma", "displace_smear", "swirl_grain",
    "gradient_duotone", "gradient_magma", "curves_contrast",
    "selective_teal", "selective_warm",
]

# Эффекты, у которых значения по умолчанию тождественны, получают рабочие
# параметры — иначе снимок показывал бы исходник и ничего не доказывал.
PARAMS = {
    "color.curves": {
        "curve": {
            "rgb": [[0, 0], [0.25, 0.15], [0.75, 0.85], [1, 1]],
            "r": [[0, 0], [1, 1]], "g": [[0, 0], [1, 1]], "b": [[0, 0], [1, 1]],
        }
    },
    "color.hsl": {"target": "blue", "hue": 26, "saturation": 0.35, "range_width": 0.45},
    "color.gradient_map": {
        "gradient": [
            {"pos": 0, "color": "#0b0f1a"},
            {"pos": 0.55, "color": "#3e6e8e"},
            {"pos": 1, "color": "#f3e2c0"},
        ]
    },
}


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
            (path for path in cache.glob("chromium-*/chrome-win64/chrome.exe") if path.is_file()),
            key=lambda path: path.stat().st_mtime,
            reverse=True,
        )
        if candidates:
            return str(candidates[0])
    return ""


def sheet(entries: list[tuple[Path, str]], target: Path, columns: int = 5) -> None:
    """Контактный лист: подпись + миниатюра кадра."""
    if not entries:
        return
    thumb_w, thumb_h, pad, label_h = 260, 174, 8, 20
    rows = (len(entries) + columns - 1) // columns
    width = columns * (thumb_w + pad) + pad
    height = rows * (thumb_h + label_h + pad) + pad
    canvas = Image.new("RGB", (width, height), (247, 243, 245))
    draw = ImageDraw.Draw(canvas)
    font = None
    for candidate in (Path("C:/Windows/Fonts/segoeui.ttf"), Path("C:/Windows/Fonts/arial.ttf")):
        if candidate.is_file():
            try:
                font = ImageFont.truetype(str(candidate), 13)
            except Exception:
                font = None
            break
    for index, (path, label) in enumerate(entries):
        column = index % columns
        row = index // columns
        x = pad + column * (thumb_w + pad)
        y = pad + row * (thumb_h + label_h + pad)
        with Image.open(path) as image:
            thumb = image.convert("RGB")
            thumb.thumbnail((thumb_w, thumb_h))
            canvas.paste(thumb, (x + (thumb_w - thumb.width) // 2, y))
        draw.text((x, y + thumb_h + 3), label[:34], fill=(31, 21, 25), font=font)
    canvas.save(target, "PNG")
    print(f"лист: {target.relative_to(ROOT)} ({len(entries)} кадров)")


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    server = start_server()
    effects_entries: list[tuple[Path, str]] = []
    presets_entries: list[tuple[Path, str]] = []
    try:
        wait_for_server()
        with sync_playwright() as play:
            kwargs = {"executable_path": chromium_path()} if chromium_path() else {}
            browser = play.chromium.launch(headless=True, **kwargs)
            page = browser.new_context(viewport={"width": 1440, "height": 900}).new_page()
            # applyPreset спрашивает подтверждение при непустом стеке — принимаем.
            page.on("dialog", lambda dialog: dialog.accept())
            page.goto(URL, wait_until="load")
            page.wait_for_timeout(1200)
            page.evaluate("() => window.DSAPP.openSample()")
            page.wait_for_selector("#canvas[data-ready]", timeout=20000)
            page.wait_for_timeout(1200)

            canvas = page.locator("#canvas")

            for effect_id, label in NEW_EFFECTS:
                page.evaluate(
                    """([id, params]) => {
                  const APP = window.DSAPP;
                  const step = APP.makeStep(id, params || {});
                  APP.state.pipeline = [step];
                  APP.state.selected = step.uid;
                  APP.refreshAfterPipeline();
                  APP.renderParams();
                  APP.scheduleRender('commit');
                }""",
                    [effect_id, PARAMS.get(effect_id, {})],
                )
                page.wait_for_timeout(2600)
                path = OUT / f"fx-{effect_id.replace('.', '-')}.png"
                canvas.screenshot(path=str(path))
                effects_entries.append((path, label))
                print(f"эффект {effect_id} -> {path.name}")

            for key in NEW_PRESETS:
                page.evaluate("() => { window.DSAPP.state.pipeline = []; window.DSAPP.refreshAfterPipeline(); }")
                page.wait_for_timeout(300)
                applied = page.evaluate(
                    "(key) => { const APP = window.DSAPP; APP.applyPreset(key); return APP.allPresets()[key] ? APP.allPresets()[key].label : key; }",
                    key,
                )
                page.wait_for_timeout(2800)
                path = OUT / f"preset-{key}.png"
                canvas.screenshot(path=str(path))
                presets_entries.append((path, str(applied) if applied else key))
                print(f"пресет {key} -> {path.name}")

            browser.close()
    finally:
        server.terminate()

    sheet(effects_entries, OUT / "sheet-effects.png", columns=5)
    sheet(presets_entries, OUT / "sheet-presets.png", columns=5)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
