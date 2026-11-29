"""Measure the preview render-cache speedup.

The GUI re-renders the preview on every parameter change.  With the prefix
cache, editing the last step reuses all previous results.  This script measures
the cold render, the cached render and a last-step edit, both with and without
the cache, and writes a JSON/CSV record next to the other benchmark results.

    .\\.venv\\Scripts\\python.exe benchmarks\\preview_cache.py
"""

from __future__ import annotations

import csv
import json
import platform
import sys
import time
from datetime import datetime
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ditherstudio.core.image import ImageData  # noqa: E402
from ditherstudio.core.pipeline import Pipeline, RenderCache  # noqa: E402
from ditherstudio.core.renderer import render_preview  # noqa: E402
from ditherstudio.version import __version__  # noqa: E402


def make_image(width: int = 1600, height: int = 1067) -> ImageData:
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    nx = x / max(1, width - 1)
    ny = y / max(1, height - 1)
    rgb = np.stack(
        [
            0.5 + 0.3 * np.sin(nx * 18.0 + ny * 5.0),
            0.5 + 0.3 * np.cos(nx * 9.0 - ny * 17.0),
            0.5 + 0.25 * np.sin((nx + ny) * 23.0),
        ],
        axis=2,
    )
    return ImageData(np.clip(rgb, 0.0, 1.0))


def build_pipeline() -> Pipeline:
    pipeline = Pipeline()
    pipeline.add("color.grayscale", {})
    pipeline.add("dither.ordered", {"matrix": 8, "palette": "gameboy", "pixel": 1.0})
    pipeline.add("retro.scanlines", {})
    return pipeline


def timed(image: ImageData, pipeline: Pipeline, cache: RenderCache | None) -> float:
    started = time.perf_counter()
    render_preview(image, pipeline, max_dim=1600, cache=cache)
    return time.perf_counter() - started


def main() -> int:
    image = make_image()
    pipeline = build_pipeline()
    sink = ROOT / "benchmarks" / "results"
    sink.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H%M%S")

    cold = timed(image, pipeline, None)
    warm = timed(image, pipeline, None)
    pipeline[-1].params = dict(pipeline[-1].params)
    pipeline[-1].opacity = 0.98
    edit_cold = timed(image, pipeline, None)

    cached_pipeline = build_pipeline()
    cache = RenderCache()
    cached_cold = timed(image, cached_pipeline, cache)
    cached_warm = timed(image, cached_pipeline, cache)
    cached_pipeline[-1].params = dict(cached_pipeline[-1].params)
    cached_pipeline[-1].opacity = 0.99
    edit_cached = timed(image, cached_pipeline, cache)

    rows = [
        ("no cache: cold render", cold),
        ("no cache: repeated render", warm),
        ("no cache: edit last step", edit_cold),
        ("cache: cold render", cached_cold),
        ("cache: repeated render", cached_warm),
        ("cache: edit last step", edit_cached),
    ]
    for label, seconds in rows:
        print(f"{label:<30} {seconds:6.3f} s")

    speedup = edit_cold / max(edit_cached, 1e-9)
    print(f"\nLast-step edit speedup: {speedup:.2f}x")
    payload = {
        "app_version": __version__,
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "platform": platform.platform(),
        "image": [image.width, image.height],
        "preview_max": 1600,
        "steps": len(pipeline),
        "speedup_edit_last_step": round(speedup, 2),
        "rows": [{"case": label, "seconds": round(seconds, 4)} for label, seconds in rows],
    }
    json_path = sink / f"preview_cache_{stamp}.json"
    csv_path = sink / f"preview_cache_{stamp}.csv"
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["case", "seconds"])
        for label, seconds in rows:
            writer.writerow([label, f"{seconds:.4f}"])
    print(f"JSON: {json_path}")
    print(f"CSV:  {csv_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
