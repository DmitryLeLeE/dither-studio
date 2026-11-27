"""Real performance benchmark for Dither Studio.

Measures wall-clock time and peak RSS for:
  * full-resolution processing (render only),
  * preview generation at the configured preview size,
  * export (full render + encode + write).

Results are written to ``benchmarks/results/`` as CSV and JSON.  No numbers
are hard-coded: every row comes from the run on this machine.
"""

from __future__ import annotations

import argparse
import csv
import gc
import json
import platform
import sys
import tempfile
import threading
import time
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import numpy as np
import psutil

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ditherstudio.core.accelerate import HAS_NUMBA, acceleration_label  # noqa: E402
from ditherstudio.core.image import ImageData  # noqa: E402
from ditherstudio.core.presets import get_preset  # noqa: E402
from ditherstudio.core.renderer import export_image, render_full, render_preview  # noqa: E402
from ditherstudio.version import __version__  # noqa: E402


def make_image(width: int, height: int) -> ImageData:
    """Deterministic, detailed image without spending time on I/O."""

    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    nx = x / max(1, width - 1)
    ny = y / max(1, height - 1)
    rgb = np.stack(
        [
            0.5 + 0.32 * np.sin(nx * 21.0 + ny * 7.0),
            0.5 + 0.32 * np.cos(nx * 11.0 - ny * 19.0),
            0.5 + 0.28 * np.sin((nx + ny) * 27.0),
        ],
        axis=2,
    )
    # High-frequency detail + a few large shapes to exercise every branch.
    rgb += (0.06 * np.sin(x * 0.9) * np.cos(y * 0.7))[:, :, None]
    disc = ((nx - 0.35) ** 2 + (ny - 0.4) ** 2) < 0.08
    rgb[disc] *= 0.55
    return ImageData(np.clip(rgb, 0.0, 1.0))


class PeakRSS:
    """Sample process RSS while a block runs and report the peak delta."""

    def __init__(self, interval: float = 0.005) -> None:
        self.interval = interval
        self.process = psutil.Process()
        self.baseline = 0
        self.peak = 0
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def __enter__(self):
        gc.collect()
        self.baseline = self.process.memory_info().rss
        self.peak = self.baseline
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()
        return self

    def _run(self) -> None:
        while not self._stop.wait(self.interval):
            try:
                self.peak = max(self.peak, self.process.memory_info().rss)
            except psutil.Error:
                break

    def __exit__(self, exc_type, exc, tb):
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=1.0)
        self.peak = max(self.peak, self.process.memory_info().rss)
        return False

    @property
    def peak_mb(self) -> float:
        return (self.peak - self.baseline) / (1024 * 1024)


@dataclass
class Row:
    width: int
    height: int
    preset: str
    processing_s: float
    preview_s: float
    export_s: float
    peak_mb: float
    preview_peak_mb: float
    output_bytes: int
    preview_scale: float


def _timed(fn):
    started = time.perf_counter()
    value = fn()
    return value, time.perf_counter() - started


def run_one(
    width: int,
    height: int,
    preset_key: str,
    *,
    preview_max: int,
    output_dir: Path,
) -> Row:
    image = make_image(width, height)
    pipeline = get_preset(preset_key).pipeline()

    # Warm up JIT and CPU caches on a small crop; excluded from measurements.
    warm = ImageData(image.rgb[:64, :64].copy())
    render_full(warm, pipeline)

    gc.collect()
    with PeakRSS() as preview_mem:
        preview, preview_s = _timed(
            lambda: render_preview(image, pipeline, max_dim=preview_max)
        )
    preview_scale = preview.scale
    del preview
    gc.collect()

    with PeakRSS() as full_mem:
        rendered, processing_s = _timed(lambda: render_full(image, pipeline))
    del rendered
    gc.collect()

    target = output_dir / f"{preset_key}_{width}x{height}.png"
    if target.exists():
        target.unlink()
    with PeakRSS():
        result, export_s = _timed(
            lambda: export_image(
                image,
                pipeline,
                target,
                overwrite=True,
                progress=None,
            )
        )
    output_bytes = target.stat().st_size
    print(
        f"  {preset_key:<16} {width}x{height}: "
        f"process {processing_s:6.2f} s  preview {preview_s:5.2f} s  "
        f"export {export_s:6.2f} s  peak {full_mem.peak_mb:6.1f} MB",
        flush=True,
    )
    return Row(
        width=width,
        height=height,
        preset=preset_key,
        processing_s=processing_s,
        preview_s=preview_s,
        export_s=export_s,
        peak_mb=full_mem.peak_mb,
        preview_peak_mb=preview_mem.peak_mb,
        output_bytes=output_bytes,
        preview_scale=preview_scale,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Dither Studio benchmark")
    parser.add_argument(
        "--sizes",
        default="1280x720,1920x1080,3840x2160",
        help="Comma-separated WxH list",
    )
    parser.add_argument(
        "--presets",
        default="gameboy_camera,cmyk_press",
        help="Comma-separated preset keys",
    )
    parser.add_argument("--preview-max", type=int, default=1600)
    parser.add_argument("--output", type=Path, default=ROOT / "benchmarks" / "results")
    args = parser.parse_args(argv)

    sizes = []
    for token in args.sizes.split(","):
        width, height = token.lower().split("x")
        sizes.append((int(width), int(height)))
    presets = [item.strip() for item in args.presets.split(",") if item.strip()]

    args.output.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H%M%S")
    csv_path = args.output / f"benchmark_{stamp}.csv"
    json_path = args.output / f"benchmark_{stamp}.json"
    temp_dir = Path(tempfile.mkdtemp(prefix="dither-bench-"))
    rows: list[Row] = []

    print(f"Dither Studio {__version__} · {acceleration_label()}")
    print(f"CPU: {platform.processor() or platform.machine()} · cores {psutil.cpu_count(logical=True)}")
    print(f"RAM: {psutil.virtual_memory().total / (1024**3):.1f} GB")
    for width, height in sizes:
        for preset in presets:
            rows.append(
                run_one(
                    width,
                    height,
                    preset,
                    preview_max=args.preview_max,
                    output_dir=temp_dir,
                )
            )

    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "timestamp",
                "width",
                "height",
                "preset",
                "processing_s",
                "preview_s",
                "export_s",
                "peak_memory_mb",
                "preview_peak_memory_mb",
                "output_bytes",
                "preview_scale",
            ]
        )
        for row in rows:
            writer.writerow(
                [
                    datetime.now().isoformat(timespec="seconds"),
                    row.width,
                    row.height,
                    row.preset,
                    f"{row.processing_s:.4f}",
                    f"{row.preview_s:.4f}",
                    f"{row.export_s:.4f}",
                    f"{row.peak_mb:.1f}",
                    f"{row.preview_peak_mb:.1f}",
                    row.output_bytes,
                    f"{row.preview_scale:.4f}",
                ]
            )

    payload = {
        "app_version": __version__,
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "backend": acceleration_label(),
        "numba": HAS_NUMBA,
        "platform": platform.platform(),
        "processor": platform.processor(),
        "cpu_count": psutil.cpu_count(logical=True),
        "ram_gb": round(psutil.virtual_memory().total / (1024**3), 1),
        "python": sys.version,
        "numpy": np.__version__,
        "preview_max": args.preview_max,
        "rows": [row.__dict__ for row in rows],
        "csv": csv_path.name,
    }
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"\nCSV:  {csv_path}")
    print(f"JSON: {json_path}")
    print(f"Temp exports: {temp_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
