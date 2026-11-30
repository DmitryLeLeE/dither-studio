"""Visual check of the SVG export in a real browser.

Renders a fixture through a pipeline, exports both PNG and SVG, opens the SVG in
Chromium and compares the pixels against the raster result.  A real vector
document must reproduce the processed image; the only allowed difference is
anti-aliasing on shape edges.

Usage:
    .\\.venv\\Scripts\\python.exe tools\\svg_visual_check.py
    .\\.venv\\Scripts\\python.exe tools\\svg_visual_check.py --method shape --threshold 5
"""

from __future__ import annotations

import argparse
import pathlib
import sys
import tempfile

import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ditherstudio.core.image import load_image, save_image  # noqa: E402
from ditherstudio.core.pipeline import Pipeline, Step  # noqa: E402
from ditherstudio.core.vector import VectorOptions, image_to_svg  # noqa: E402


def _chromium() -> str | None:
    """Chromium path: bundled Playwright build on Windows, default on CI/Linux."""

    import os

    if os.name != "nt":
        return None
    base = pathlib.Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"
    candidates = sorted(base.glob("chromium-*/chrome-win64/chrome.exe"))
    return str(candidates[-1]) if candidates else None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--method", default="region", choices=("region", "pixel", "shape"))
    parser.add_argument(
        "--simplify",
        type=float,
        default=0.6,
        help="Упрощение контура, px (0 — без упрощения, точное совпадение)",
    )
    parser.add_argument(
        "--threshold",
        type=float,
        default=1.0,
        help="Допустимая доля пикселей с отличием больше 24 (в процентах)",
    )
    parser.add_argument("--keep", type=pathlib.Path, help="Куда сохранить артефакты")
    args = parser.parse_args()

    from playwright.sync_api import sync_playwright

    with tempfile.TemporaryDirectory() as tmp:
        work = args.keep or pathlib.Path(tmp)
        work.mkdir(parents=True, exist_ok=True)

        source = load_image(ROOT / "tests" / "fixtures" / "control_photo.png")
        pipeline = Pipeline(
            [Step("color.grayscale"), Step("dither.ordered", {"matrix": 8, "palette": "1bit"})]
        )
        rendered = pipeline.render(source)
        png_path = work / "raster.png"
        save_image(rendered, png_path, overwrite=True)
        reference = np.asarray(Image.open(png_path).convert("RGB"), dtype=np.int16)
        height, width = reference.shape[:2]

        result = image_to_svg(
            rendered,
            VectorOptions(
                mode=args.method,
                background="#FFFFFF",
                tolerance=1,
                min_region=1,
                max_colors=8,
                simplify=args.simplify,
            ),
        )
        svg_path = work / "vector.svg"
        svg_path.write_text(result.svg, encoding="utf-8")
        print(f"SVG: {width}x{height}, цветов {result.colors}, путей {result.paths}, "
              f"элементов {result.elements}, {result.size_bytes / 1024:.1f} КБ")

        with sync_playwright() as playwright:
            executable = _chromium()
            launch = {"headless": True}
            if executable:
                launch["executable_path"] = executable
            browser = playwright.chromium.launch(**launch)
            page = browser.new_page(
                viewport={"width": width, "height": height}, device_scale_factor=1
            )
            errors: list[str] = []
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.goto(svg_path.as_uri(), wait_until="load")
            page.wait_for_timeout(300)
            shot = work / "rendered.png"
            page.screenshot(
                path=str(shot), clip={"x": 0, "y": 0, "width": width, "height": height}
            )
            browser.close()

        pixels = np.asarray(Image.open(shot).convert("RGB"), dtype=np.int16)
        if pixels.shape[:2] != (height, width):
            print(f"FAIL: браузер отрисовал {pixels.shape[1]}x{pixels.shape[0]}")
            return 1
        diff = np.abs(pixels - reference).max(axis=2)
        bad = float((diff > 24).mean() * 100.0)
        mae = float(np.abs(pixels - reference).mean())
        print(f"Отличие от растра: {bad:.2f} % пикселей, MAE {mae:.2f}")
        if errors:
            print("Ошибки консоли:", errors)
            return 1
        if bad > args.threshold:
            print(f"FAIL: {bad:.2f} % > порога {args.threshold:.2f} %")
            return 1
    print("svg visual check: OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
