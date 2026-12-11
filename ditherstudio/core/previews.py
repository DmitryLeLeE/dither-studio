"""Thumbnails and demo renderings for the effect explorer.

Every effect is previewed on the *same* synthetic image, so the gallery compares
like with like instead of "different photo per card".  Thumbnails are cached on
disk with a key that covers the effect defaults, the app version and the demo
image itself: when an effect changes, its thumbnail is regenerated instead of
silently going stale.

No Qt here — the GUI wraps this in a background worker.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from typing import Callable, Iterable, Mapping

import numpy as np
from PIL import Image

from .effects import EFFECTS
from .effects.base import RenderContext
from .errors import DitherStudioError
from .image import ImageData, resize_image

#: Bump when the demo picture changes so every cached thumbnail is rebuilt.
DEMO_VERSION = 3
THUMB_SIZE = 96
PREVIEW_MAX = 260

ProgressCallback = Callable[[int, int, str], None]


class PreviewError(DitherStudioError):
    """Thumbnail could not be produced."""


# --------------------------------------------------------------------------- #
# demo image
# --------------------------------------------------------------------------- #
def demo_image(width: int = 256, height: int = 192) -> ImageData:
    """Deterministic test picture: gradient, circles, bars and a soft wave.

    It contains smooth gradients (для дизеринга), крупные плашки (для палитр),
    мелкие детали и тонкие полосы (для шума, глитча и растров), поэтому отличие
    эффектов видно сразу.
    """

    width = max(8, int(width))
    height = max(8, int(height))
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    u = x / float(width - 1)
    v = y / float(height - 1)

    rgb = np.empty((height, width, 3), dtype=np.float32)
    rgb[..., 0] = 0.16 + 0.82 * u
    rgb[..., 1] = 0.14 + 0.84 * v
    rgb[..., 2] = np.clip(
        0.34 + 0.34 * np.sin(u * 6.2832 * 2.0) * np.cos(v * 6.2832 * 1.5) + 0.18 * u,
        0.0,
        1.0,
    )

    shapes = (
        (0.26, 0.30, 0.15, (0.97, 0.86, 0.18)),
        (0.70, 0.62, 0.19, (0.18, 0.48, 0.92)),
        (0.52, 0.16, 0.07, (0.92, 0.22, 0.28)),
        (0.84, 0.24, 0.06, (0.15, 0.85, 0.55)),
    )
    for cx, cy, radius, colour in shapes:
        inside = ((u - cx) ** 2 + (v - cy) ** 2) <= radius * radius
        rgb[inside] = colour

    # Полосы шириной 1 px: показывают шум, скан-линии и растры.
    rgb[:, ::24] *= 0.55
    rgb[::24, :] *= 0.72

    # Мягкая тень по нижнему краю — проверка градиентов и растра.
    rgb *= (0.82 + 0.18 * (1.0 - v))[:, :, None]
    return ImageData(rgb=np.clip(rgb, 0.0, 1.0).astype(np.float32), alpha=None, meta={})


# --------------------------------------------------------------------------- #
# cache
# --------------------------------------------------------------------------- #
def cache_dir() -> Path:
    """``%APPDATA%/DitherStudio/thumbs/effects`` (или ``~/.ditherstudio/thumbs/effects``)."""

    root = os.environ.get("APPDATA")
    candidates = []
    if root:
        candidates.append(Path(root) / "DitherStudio" / "thumbs" / "effects")
    candidates.append(Path.home() / ".ditherstudio" / "thumbs" / "effects")
    for path in candidates:
        try:
            path.mkdir(parents=True, exist_ok=True)
            return path
        except OSError:
            continue
    return Path.cwd() / ".ditherstudio-thumbs"


def _version() -> str:
    from ..version import __version__

    return __version__


def cache_key(type_id: str, size: int = THUMB_SIZE) -> str:
    """Hash of everything that changes the picture of a thumbnail."""

    try:
        effect = EFFECTS[type_id]
    except KeyError:
        raise PreviewError(f"Неизвестный эффект: {type_id}") from None
    payload = {
        "effect": type_id,
        "defaults": effect.normalize(None),
        "size": int(size),
        "demo": DEMO_VERSION,
        "app": _version(),
    }
    digest = hashlib.sha1(
        json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str).encode("utf-8")
    ).hexdigest()
    return f"{type_id.replace('.', '_')}-{size}-{digest[:12]}"


def cache_path(type_id: str, size: int = THUMB_SIZE, *, directory: Path | None = None) -> Path:
    folder = Path(directory) if directory is not None else cache_dir()
    return folder / f"{cache_key(type_id, size)}.png"


def load_cached(
    type_id: str, size: int = THUMB_SIZE, *, directory: Path | None = None
) -> np.ndarray | None:
    path = cache_path(type_id, size, directory=directory)
    try:
        with Image.open(path) as image:
            return np.asarray(image.convert("RGB"), dtype=np.uint8)
    except (OSError, ValueError):
        return None


def store_cached(
    type_id: str,
    array: np.ndarray,
    size: int = THUMB_SIZE,
    *,
    directory: Path | None = None,
) -> Path:
    path = cache_path(type_id, size, directory=directory)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_name(path.name + ".tmp")
        Image.fromarray(array).save(temporary, "PNG")
        os.replace(temporary, path)
    except OSError as exc:
        raise PreviewError(f"Не удалось сохранить миниатюру: {exc}") from exc
    return path


def clear_cache(*, directory: Path | None = None) -> int:
    folder = Path(directory) if directory is not None else cache_dir()
    removed = 0
    for path in folder.glob("*.png"):
        try:
            path.unlink()
            removed += 1
        except OSError:
            continue
    return removed


# --------------------------------------------------------------------------- #
# rendering
# --------------------------------------------------------------------------- #
def render_effect(
    effect_id: str,
    source: ImageData,
    *,
    params: Mapping[str, object] | None = None,
    max_dim: int | None = None,
) -> ImageData:
    """Apply one effect (defaults when ``params`` is None) to an image."""

    effect = EFFECTS.get(effect_id)
    if effect is None:
        raise PreviewError(f"Неизвестный эффект: {effect_id}")
    working = source
    if max_dim is not None:
        longest = max(source.width, source.height)
        if longest > max_dim:
            factor = max_dim / float(longest)
            working = resize_image(
                source,
                (max(1, round(source.width * factor)), max(1, round(source.height * factor))),
            )
    values = effect.normalize(dict(params) if params else None)
    result = effect.apply(working, values, RenderContext())
    if not isinstance(result, ImageData):
        raise PreviewError(f"Эффект {effect.type_id} вернул не ImageData")
    return result


def thumbnail(
    effect_id: str,
    size: int = THUMB_SIZE,
    *,
    demo: ImageData | None = None,
) -> np.ndarray:
    """Square thumbnail of an effect on the shared demo picture."""

    base = demo if demo is not None else demo_image()
    rendered = render_effect(effect_id, base)
    target = (max(8, int(size)), max(8, int(size)))
    scaled = resize_image(rendered, target, resample=Image.Resampling.LANCZOS)
    data, _alpha = scaled.to_uint8(background=(1.0, 1.0, 1.0))
    return np.ascontiguousarray(data)


def preview(
    effect_id: str,
    source: ImageData,
    *,
    max_dim: int = PREVIEW_MAX,
) -> np.ndarray:
    """Effect applied to the user's image, small enough for an inline preview."""

    rendered = render_effect(effect_id, source, max_dim=max_dim)
    data, _alpha = rendered.to_uint8(background=None)
    return np.ascontiguousarray(data)


def ensure_thumbnails(
    type_ids: Iterable[str] | None = None,
    *,
    size: int = THUMB_SIZE,
    directory: Path | None = None,
    progress: ProgressCallback | None = None,
    refresh: bool = False,
) -> dict[str, np.ndarray]:
    """Make sure every requested effect has a cached thumbnail.

    Missing (or stale) thumbnails are rendered and written; existing ones are
    read from disk.  Returns a mapping ``type_id -> array``.
    """

    ids = list(type_ids) if type_ids is not None else list(EFFECTS)
    unknown = [type_id for type_id in ids if type_id not in EFFECTS]
    if unknown:
        raise PreviewError(f"Неизвестные эффекты: {', '.join(sorted(unknown))}")
    demo = demo_image()
    result: dict[str, np.ndarray] = {}
    total = len(ids)
    for index, type_id in enumerate(ids, start=1):
        array = None if refresh else load_cached(type_id, size, directory=directory)
        if array is None:
            array = thumbnail(type_id, size, demo=demo)
            try:
                store_cached(type_id, array, size, directory=directory)
            except PreviewError:
                pass  # кэш не критичен: превью уже есть в памяти
        result[type_id] = array
        if progress is not None:
            progress(index, total, type_id)
    return result
