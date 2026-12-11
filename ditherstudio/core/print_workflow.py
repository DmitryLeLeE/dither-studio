"""Professional processing: tiled rendering, ICC color management and print ink coverage."""

from __future__ import annotations

import io
from typing import Callable

import numpy as np

from .image import ImageData


def tiled_apply(
    image: ImageData,
    fn: Callable[[ImageData], ImageData],
    *,
    tile_size: int = 1024,
    overlap: int = 32,
) -> ImageData:
    """Process a large image in overlapping tiles and stitch without border seams."""
    h, w = image.rgb.shape[:2]
    tile = max(64, int(tile_size))
    pad = max(0, int(overlap))
    if h <= tile and w <= tile:
        return fn(image)

    out_rgb = np.empty_like(image.rgb)
    out_alpha = np.empty_like(image.alpha) if image.alpha is not None else None

    for y0 in range(0, h, tile):
        y1 = min(h, y0 + tile)
        sy0 = max(0, y0 - pad)
        sy1 = min(h, y1 + pad)
        for x0 in range(0, w, tile):
            x1 = min(w, x0 + tile)
            sx0 = max(0, x0 - pad)
            sx1 = min(w, x1 + pad)

            sub_alpha = image.alpha[sy0:sy1, sx0:sx1] if image.alpha is not None else None
            sub_meta = dict(image.meta)
            sub_meta["tile_origin"] = (sx0, sy0)
            sub_meta["full_size"] = (w, h)
            sub_img = ImageData(
                rgb=image.rgb[sy0:sy1, sx0:sx1],
                alpha=sub_alpha,
                source_path=image.source_path,
                meta=sub_meta,
            )
            res = fn(sub_img)

            cy0 = y0 - sy0
            cy1 = cy0 + (y1 - y0)
            cx0 = x0 - sx0
            cx1 = cx0 + (x1 - x0)

            out_rgb[y0:y1, x0:x1] = res.rgb[cy0:cy1, cx0:cx1]
            if out_alpha is not None and res.alpha is not None:
                out_alpha[y0:y1, x0:x1] = res.alpha[cy0:cy1, cx0:cx1]

    return ImageData(
        rgb=out_rgb,
        alpha=out_alpha,
        source_path=image.source_path,
        meta=dict(image.meta),
    )


def pipeline_supports_tiling(pipeline) -> bool:
    """Return False when any enabled step depends on whole-image data or global coordinates."""

    global_effects = {
        "dither.error_diffusion",
        "distort.wave",
        "glitch.pixel_sort",
        "glitch.datamosh",
    }
    for step in pipeline:
        if not step.enabled:
            continue
        if step.effect in global_effects or step.mask is not None:
            return False
        if step.params.get("palette") == "adaptive":
            return False
    return True


def tiled_render_pipeline(
    image: ImageData,
    pipeline,
    *,
    tile_size: int = 1024,
    overlap: int = 32,
    ctx=None,
) -> ImageData:
    """Render ``pipeline`` in overlapping tiles when safe, else fall back to full-frame."""

    from .effects.base import RenderContext

    base_ctx = ctx or RenderContext()
    if not pipeline_supports_tiling(pipeline) or (
        image.height <= tile_size and image.width <= tile_size
    ):
        return pipeline.render(image, base_ctx)

    def _run_tile(sub: ImageData) -> ImageData:
        ox, oy = sub.meta.get("tile_origin", (0, 0))
        fw, fh = sub.meta.get("full_size", (image.width, image.height))
        tile_ctx = RenderContext(
            scale=base_ctx.scale,
            seed=base_ctx.seed,
            cancel=base_ctx.cancel,
            origin_x=ox,
            origin_y=oy,
            full_width=fw,
            full_height=fh,
        )
        return pipeline.render(sub, tile_ctx)

    return tiled_apply(image, _run_tile, tile_size=tile_size, overlap=overlap)


def compute_ink_coverage(rgb: np.ndarray, tac_limit: float = 300.0) -> dict[str, float]:
    """Compute naive CMYK separation coverage (%) and Total Area Coverage (TAC) metrics."""
    arr = np.clip(rgb, 0.0, 1.0).astype(np.float32)
    k = 1.0 - np.max(arr, axis=2)
    denom = np.maximum(1.0 - k, 1e-6)
    c = np.where(k < 1.0 - 1e-6, (1.0 - arr[..., 0] - k) / denom, 0.0)
    m = np.where(k < 1.0 - 1e-6, (1.0 - arr[..., 1] - k) / denom, 0.0)
    y = np.where(k < 1.0 - 1e-6, (1.0 - arr[..., 2] - k) / denom, 0.0)

    tac = (c + m + y + k) * 100.0
    over_limit = float(np.mean(tac > float(tac_limit)) * 100.0)
    return {
        "mean_c": float(np.mean(c) * 100.0),
        "mean_m": float(np.mean(m) * 100.0),
        "mean_y": float(np.mean(y) * 100.0),
        "mean_k": float(np.mean(k) * 100.0),
        "max_tac": float(np.max(tac)),
        "mean_tac": float(np.mean(tac)),
        "over_limit_pct": over_limit,
    }


def icc_convert_profile(
    rgb: np.ndarray,
    *,
    src_profile_bytes: bytes | None = None,
    dst_profile_bytes: bytes | None = None,
    intent: int = 0,
) -> np.ndarray:
    """Convert RGB image using real ICC profiles via PIL.ImageCms."""
    try:
        from PIL import Image, ImageCms
    except Exception as exc:
        raise RuntimeError(f"PIL.ImageCms недоступен в текущем окружении: {exc}") from exc

    src_prof = (
        ImageCms.ImageCmsProfile(io.BytesIO(src_profile_bytes))
        if src_profile_bytes
        else ImageCms.createProfile("sRGB")
    )
    dst_prof = (
        ImageCms.ImageCmsProfile(io.BytesIO(dst_profile_bytes))
        if dst_profile_bytes
        else ImageCms.createProfile("sRGB")
    )
    u8 = np.clip(rgb * 255.0 + 0.5, 0, 255).astype(np.uint8)
    pil_img = Image.fromarray(u8, mode="RGB")
    converted = ImageCms.profileToProfile(
        pil_img,
        src_prof,
        dst_prof,
        renderingIntent=int(intent),
        outputMode="RGB",
    )
    return np.asarray(converted, dtype=np.float32) / 255.0
