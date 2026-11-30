"""High-level rendering entry points used by the GUI, CLI and benchmarks.

Previews are scaled for display only; ``export_image`` always renders the full
resolution source and never reuses a preview buffer.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Sequence

import numpy as np
from PIL import Image

from .errors import ImageSaveError
from .image import ImageData, resize_image, save_image
from .mask import StepMask
from .pipeline import Pipeline, RenderCache
from .tint import Tint, apply_tint
from .effects.base import RenderContext

ProgressCallback = Callable[[float, str], None]


@dataclass
class RenderResult:
    image: ImageData
    original: ImageData
    scale: float
    elapsed: float
    full: bool = False

    @property
    def width(self) -> int:
        return self.image.width

    @property
    def height(self) -> int:
        return self.image.height


@dataclass
class ExportResult:
    path: Path
    elapsed: float
    render_elapsed: float
    size: tuple[int, int]


def new_cancel_flag() -> np.ndarray:
    return np.zeros(1, dtype=np.int32)


def preview_scale(width: int, height: int, max_dim: int) -> float:
    if max_dim < 8:
        raise ValueError("max_dim слишком мал")
    longest = max(int(width), int(height))
    if longest <= max_dim:
        return 1.0
    return float(max_dim) / float(longest)


def _resize_for_preview(image: ImageData, max_dim: int) -> tuple[ImageData, float]:
    scale = preview_scale(image.width, image.height, max_dim)
    if scale >= 1.0:
        return image, 1.0
    width = max(1, int(round(image.width * scale)))
    height = max(1, int(round(image.height * scale)))
    return resize_image(image, (width, height), resample=Image.Resampling.LANCZOS), scale


def render_preview(
    image: ImageData,
    pipeline: Pipeline,
    *,
    max_dim: int = 1600,
    cancel: np.ndarray | None = None,
    progress: ProgressCallback | None = None,
    seed: int = 0,
    tint: Tint | None = None,
    cache: RenderCache | None = None,
    global_mask: StepMask | None = None,
) -> RenderResult:
    started = time.perf_counter()
    working, scale = _resize_for_preview(image, max_dim)
    original = working.copy()
    ctx = RenderContext(scale=scale, seed=seed, cancel=cancel, progress=progress, stage="Превью")
    result = pipeline.render(working, ctx, cache, global_mask=global_mask)
    result = apply_tint(result, tint)
    return RenderResult(result, original, scale, time.perf_counter() - started)


def render_full(
    image: ImageData,
    pipeline: Pipeline,
    *,
    cancel: np.ndarray | None = None,
    progress: ProgressCallback | None = None,
    seed: int = 0,
    stage: str = "Экспорт",
    tint: Tint | None = None,
    cache: RenderCache | None = None,
    global_mask: StepMask | None = None,
) -> RenderResult:
    started = time.perf_counter()
    ctx = RenderContext(scale=1.0, seed=seed, cancel=cancel, progress=progress, stage=stage)
    result = pipeline.render(image, ctx, cache, global_mask=global_mask)
    result = apply_tint(result, tint)
    return RenderResult(result, image, 1.0, time.perf_counter() - started, full=True)


def export_image(
    image: ImageData,
    pipeline: Pipeline,
    path: str | Path,
    *,
    quality: int = 95,
    background: str = "#FFFFFF",
    overwrite: bool = False,
    cancel: np.ndarray | None = None,
    progress: ProgressCallback | None = None,
    tint: Tint | None = None,
    bit_depth: int = 8,
    dpi: Sequence[float] | float | None = None,
    icc_profile: bytes | str | None = "srgb",
    exif: bytes | None = None,
    keep_alpha: bool = True,
    output_size: tuple[int, int] | None = None,
    png_compress: int = 6,
    global_mask: StepMask | None = None,
) -> ExportResult:
    """Render at full resolution and write the result.

    Overwriting is refused unless the caller explicitly allows it after a
    confirmation; the GUI's Save dialog handles that confirmation.  ``dpi=None``
    keeps the source resolution; ``output_size`` resamples after processing and
    is therefore reported separately from the render size.
    """

    started = time.perf_counter()

    def _progress(frac: float, message: str) -> None:
        if progress is not None:
            progress(min(0.96, frac * 0.96), message)

    rendered = render_full(
        image, pipeline, cancel=cancel, progress=_progress, tint=tint, global_mask=global_mask
    )
    output = rendered.image
    if output_size is not None:
        width, height = int(output_size[0]), int(output_size[1])
        if width <= 0 or height <= 0:
            raise ImageSaveError("Размер экспорта должен быть положительным")
        if width * height > 50_000_000:
            raise ImageSaveError("Размер экспорта превышает 50 Мп")
        if (width, height) != output.size:
            output = resize_image(output, (width, height))
    if progress is not None:
        progress(0.98, "Запись файла")
    save_image(
        output,
        path,
        quality=quality,
        background=background,
        overwrite=overwrite,
        bit_depth=bit_depth,
        dpi=dpi if dpi is not None else output.meta.get("dpi"),
        icc_profile=icc_profile,
        exif=exif,
        keep_alpha=keep_alpha,
        png_compress=png_compress,
    )
    if progress is not None:
        progress(1.0, "Готово")
    return ExportResult(
        path=Path(path),
        elapsed=time.perf_counter() - started,
        render_elapsed=rendered.elapsed,
        size=output.size,
    )


@dataclass
class SvgExportResult:
    path: Path
    elapsed: float
    render_elapsed: float
    size: tuple[int, int]
    paths: int
    elements: int
    colors: int
    bytes_written: int


def export_svg(
    image: ImageData,
    pipeline: Pipeline,
    path: str | Path,
    *,
    options=None,
    cancel: np.ndarray | None = None,
    progress: ProgressCallback | None = None,
    tint: Tint | None = None,
    global_mask: StepMask | None = None,
    overwrite: bool = False,
) -> SvgExportResult:
    """Render at full resolution and write a real vector document.

    ``options`` is a :class:`ditherstudio.core.vector.VectorOptions`; the import
    stays local so the raster path never pays for the vector module.
    """

    from .vector import VectorOptions, image_to_svg, write_svg

    started = time.perf_counter()

    def _progress(fraction: float, message: str) -> None:
        if progress is not None:
            progress(min(0.9, fraction * 0.9), message)

    rendered = render_full(
        image,
        pipeline,
        cancel=cancel,
        progress=_progress,
        tint=tint,
        global_mask=global_mask,
    )
    if progress is not None:
        progress(0.92, "Векторизация")
    result = image_to_svg(rendered.image, options or VectorOptions())
    if progress is not None:
        progress(0.98, "Запись SVG")
    target = write_svg(result.svg, path, overwrite=overwrite)
    if progress is not None:
        progress(1.0, "Готово")
    return SvgExportResult(
        path=target,
        elapsed=time.perf_counter() - started,
        render_elapsed=rendered.elapsed,
        size=(result.width, result.height),
        paths=result.paths,
        elements=result.elements,
        colors=result.colors,
        bytes_written=result.size_bytes,
    )


def convert_for_display(image: ImageData) -> tuple[np.ndarray, bool]:
    """Return 8-bit RGBA/RGB data for a Qt/HTML preview."""

    return image.to_uint8(background=None)