"""Image container and file I/O.

Pixels are kept as ``float32`` sRGB values in ``[0, 1]``.  The loading and
saving layer is the only place that deals with 8/16-bit integer buffers, so
the processing code never has to think about integer rounding.
"""

from __future__ import annotations

import io
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np
from PIL import Image, ImageCms, ImageOps, UnidentifiedImageError

from .errors import ImageLoadError, ImageSaveError
from .formats import write_png16, write_tiff16

#: Refuse to load images above this pixel count.  50 MP is roughly 8600x5800;
#: a float32 RGB buffer of that size is 600 MB, which is already close to the
#: practical limit for a 32-bit-friendly desktop workload with copies.
MAX_PIXELS = 50_000_000

_SRGB_BYTES: bytes | None = None


def srgb_profile_bytes() -> bytes:
    """A real littleCMS sRGB profile, embedded on export by default."""

    global _SRGB_BYTES
    if _SRGB_BYTES is None:
        _SRGB_BYTES = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    return _SRGB_BYTES


def _resolve_icc(value: bytes | str | None) -> bytes | None:
    if value is None or value is False:
        return None
    if isinstance(value, bytes):
        return value
    if str(value).lower() in {"srgb", "default"}:
        return srgb_profile_bytes()
    raise ImageSaveError(f"Неизвестный цветовой профиль: {value!r}")


def _normalise_dpi(value) -> tuple[float, float] | None:
    if value is None:
        return None
    try:
        if isinstance(value, (int, float)):
            dpi = (float(value), float(value))
        else:
            dpi = (float(value[0]), float(value[1]))
    except (TypeError, ValueError, IndexError) as exc:
        raise ImageSaveError("DPI должен быть числом или парой чисел") from exc
    if dpi[0] <= 0 or dpi[1] <= 0 or dpi[0] > 100_000 or dpi[1] > 100_000:
        raise ImageSaveError("DPI должен быть положительным и разумным")
    return dpi

_FORMATS = {
    ".png": "PNG",
    ".jpg": "JPEG",
    ".jpeg": "JPEG",
    ".tif": "TIFF",
    ".tiff": "TIFF",
    ".webp": "WEBP",
    ".bmp": "BMP",
}

_ALPHA_FREE_FORMATS = {"JPEG", "BMP"}


def _apply_icc(image: Image.Image, icc: bytes | None) -> Image.Image:
    """Convert an RGB image to sRGB when an embedded ICC profile is present.

    Broken or unsupported profiles are ignored instead of failing the whole
    import: keeping the original pixels is more useful than refusing a file.
    """

    if not icc:
        return image
    try:
        source = ImageCms.ImageCmsProfile(io.BytesIO(icc))
        target = ImageCms.createProfile("sRGB")
        return ImageCms.profileToProfile(image, source, target, outputMode="RGB")
    except Exception:
        return image


def _uint16_to_float(im: Image.Image) -> np.ndarray:
    arr = np.asarray(im)
    if arr.dtype == np.uint16:
        return arr.astype(np.float32) / 65535.0
    # Pillow can hand back int32 for some 16-bit PNG variants.
    maximum = float(arr.max()) if arr.size else 255.0
    divisor = 65535.0 if maximum > 255.0 else 255.0
    return np.clip(arr.astype(np.float32) / divisor, 0.0, 1.0)


@dataclass
class ImageData:
    """An sRGB image with an optional straight alpha channel.

    ``rgb`` has shape ``(H, W, 3)`` and ``alpha`` has shape ``(H, W)``.
    Values are expected to be finite and inside ``[0, 1]``; the constructor
    rejects grossly out-of-range results so algorithm bugs surface in tests
    instead of being silently clipped.
    """

    rgb: np.ndarray
    alpha: np.ndarray | None = None
    source_path: str | None = None
    meta: dict = field(default_factory=dict)

    def __post_init__(self) -> None:
        rgb = np.asarray(self.rgb)
        if rgb.ndim == 2:
            rgb = np.repeat(rgb[:, :, None], 3, axis=2)
        if rgb.ndim != 3 or rgb.shape[2] not in (3, 4):
            raise ValueError(f"rgb должен иметь форму (H, W, 3), получено {rgb.shape}")
        if rgb.shape[2] == 4:
            if self.alpha is None:
                self.alpha = rgb[:, :, 3]
            rgb = rgb[:, :, :3]
        rgb = np.ascontiguousarray(rgb, dtype=np.float32)
        if rgb.size and not np.isfinite(rgb).all():
            raise ValueError("rgb содержит NaN или бесконечность")
        if rgb.size and (rgb.min() < -0.001 or rgb.max() > 1.001):
            raise ValueError(
                f"rgb вне диапазона [0,1]: min={float(rgb.min()):.4f}, max={float(rgb.max()):.4f}"
            )
        self.rgb = rgb
        if self.alpha is not None:
            alpha = np.asarray(self.alpha, dtype=np.float32)
            if alpha.shape != rgb.shape[:2]:
                raise ValueError(f"alpha должна иметь форму {rgb.shape[:2]}, получено {alpha.shape}")
            if alpha.size and (not np.isfinite(alpha).all() or alpha.min() < -0.001 or alpha.max() > 1.001):
                raise ValueError("alpha вне диапазона [0,1]")
            self.alpha = np.ascontiguousarray(alpha)

    # -- basic properties -------------------------------------------------
    @property
    def width(self) -> int:
        return int(self.rgb.shape[1])

    @property
    def height(self) -> int:
        return int(self.rgb.shape[0])

    @property
    def size(self) -> tuple[int, int]:
        return self.width, self.height

    @property
    def has_alpha(self) -> bool:
        return self.alpha is not None

    def copy(self) -> "ImageData":
        return ImageData(
            self.rgb.copy(),
            None if self.alpha is None else self.alpha.copy(),
            self.source_path,
            dict(self.meta),
        )

    def with_rgb(self, rgb: np.ndarray) -> "ImageData":
        """Return a new image with replaced RGB and the same alpha/metadata."""

        return ImageData(
            rgb,
            None if self.alpha is None else self.alpha.copy(),
            self.source_path,
            dict(self.meta),
        )

    def to_uint8(self, background: Sequence[float] | None = None) -> tuple[np.ndarray, bool]:
        """Convert to 8-bit sRGB.

        Returns ``(array, has_alpha)``.  When ``background`` is given (or the
        image has no alpha), the result is opaque RGB composited over that
        colour, otherwise RGBA is returned.
        """

        rgb = np.clip(self.rgb, 0.0, 1.0)
        if self.alpha is None:
            data = np.rint(rgb * 255.0).astype(np.uint8)
            return data, False

        alpha = np.clip(self.alpha, 0.0, 1.0)
        if background is None:
            data = np.empty((*rgb.shape[:2], 4), dtype=np.uint8)
            data[:, :, :3] = np.rint(rgb * 255.0).astype(np.uint8)
            data[:, :, 3] = np.rint(alpha * 255.0).astype(np.uint8)
            return data, True

        bg = np.asarray(background, dtype=np.float32).reshape(1, 1, 3)
        composed = rgb * alpha[:, :, None] + bg * (1.0 - alpha[:, :, None])
        data = np.rint(np.clip(composed, 0.0, 1.0) * 255.0).astype(np.uint8)
        return data, False

    def to_uint16(self, background: Sequence[float] | None = None) -> tuple[np.ndarray, bool]:
        """Convert to 16-bit samples for the PNG/TIFF writers.

        Same contract as :meth:`to_uint8`: with ``background`` the result is
        opaque RGB composited over that colour, otherwise RGBA is returned
        when the image has alpha.
        """

        rgb = np.rint(np.clip(self.rgb, 0.0, 1.0) * 65535.0).astype(np.uint16)
        if self.alpha is None:
            return rgb, False
        alpha = np.rint(np.clip(self.alpha, 0.0, 1.0) * 65535.0).astype(np.uint16)
        if background is None:
            data = np.empty((*rgb.shape[:2], 4), dtype=np.uint16)
            data[:, :, :3] = rgb
            data[:, :, 3] = alpha
            return data, True
        bg = np.rint(
            np.asarray(background, dtype=np.float32).reshape(1, 1, 3) * 65535.0
        ).astype(np.uint16)
        alpha_f = alpha.astype(np.float32)[:, :, None] / 65535.0
        composed = rgb.astype(np.float32) * alpha_f + bg.astype(np.float32) * (1.0 - alpha_f)
        return np.rint(np.clip(composed, 0.0, 65535.0)).astype(np.uint16), False


def load_image(path: str | Path, *, max_pixels: int = MAX_PIXELS) -> ImageData:
    """Load an image from disk into :class:`ImageData`.

    EXIF orientation is applied, embedded ICC profiles are converted to sRGB,
    alpha is preserved, grayscale is replicated to RGB and 16-bit data is
    scaled to floats.  Corrupted or unsupported files raise
    :class:`ImageLoadError`.
    """

    p = Path(path)
    if not p.is_file():
        raise ImageLoadError(f"Файл не найден: {p}")
    try:
        with Image.open(p) as opened:
            opened.load()
            return _from_pillow(opened, source_path=str(p), max_pixels=max_pixels)
    except ImageLoadError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
        raise ImageLoadError(f"Не удалось прочитать изображение {p.name}: {exc}") from exc


def load_image_bytes(
    data: bytes, *, name: str = "image", max_pixels: int = MAX_PIXELS
) -> ImageData:
    """Load an image from memory (used for images embedded in ``.dstudio``)."""

    if not data:
        raise ImageLoadError("Встроенное изображение пустое")
    try:
        with Image.open(io.BytesIO(data)) as opened:
            opened.load()
            image = _from_pillow(opened, source_path=None, max_pixels=max_pixels)
    except ImageLoadError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
        raise ImageLoadError(f"Не удалось прочитать встроенное изображение {name}: {exc}") from exc
    image.meta["embedded"] = True
    image.meta["name"] = name
    return image


def _from_pillow(opened: Image.Image, *, source_path: str | None, max_pixels: int) -> ImageData:
    im = ImageOps.exif_transpose(opened)
    width, height = im.size
    if width <= 0 or height <= 0:
        raise ImageLoadError("Изображение пустое")
    if width * height > max_pixels:
        raise ImageLoadError(
            f"Изображение {width}x{height} ({width * height / 1e6:.1f} Мп) превышает "
            f"лимит {max_pixels / 1e6:.0f} Мп. Уменьшите файл перед открытием."
        )
    icc = opened.info.get("icc_profile")
    mode = im.mode

    if mode in ("RGBA", "LA") or (mode == "P" and "transparency" in opened.info):
        rgba = im.convert("RGBA")
        arr = np.asarray(rgba, dtype=np.uint8)
        rgb = arr[:, :, :3].astype(np.float32) / 255.0
        alpha = arr[:, :, 3].astype(np.float32) / 255.0
        if icc:
            rgb_im = _apply_icc(Image.fromarray(arr[:, :, :3], "RGB"), icc)
            rgb = np.asarray(rgb_im, dtype=np.float32) / 255.0
    elif mode in ("I;16", "I;16B", "I;16L", "I;16N", "I"):
        gray = _uint16_to_float(im)
        rgb = np.repeat(gray[:, :, None], 3, axis=2)
        alpha = None
    else:
        rgb_im = im.convert("RGB")
        if icc:
            rgb_im = _apply_icc(rgb_im, icc)
        arr = np.asarray(rgb_im, dtype=np.uint8)
        rgb = arr.astype(np.float32) / 255.0
        alpha = None

    exif_bytes: bytes | None = None
    try:
        exif = opened.getexif()
        if len(exif):
            # Pixels were already transposed by exif_transpose, so keeping the
            # original orientation would rotate the exported image twice.
            exif[274] = 1
            exif_bytes = exif.tobytes()
    except Exception:
        exif_bytes = None
    meta = {
        "format": opened.format,
        "original_mode": mode,
        "icc": bool(icc),
        "dpi": opened.info.get("dpi"),
        "source_size": (width, height),
        "exif": exif_bytes,
    }
    return ImageData(rgb, alpha, source_path, meta)


def resize_image(
    image: ImageData,
    size: tuple[int, int],
    *,
    resample: int = Image.Resampling.LANCZOS,
) -> ImageData:
    """Resize an image using Pillow's float-mode resampling.

    The alpha channel is resized independently, which preserves straight-alpha
    edges better than premultiplying and un-premultiplying in 8 bit.
    """

    width, height = int(size[0]), int(size[1])
    if width <= 0 or height <= 0:
        raise ValueError("Размер должен быть положительным")
    if (width, height) == image.size:
        return image.copy()

    def _resize_plane(plane: np.ndarray) -> np.ndarray:
        pil = Image.fromarray(np.ascontiguousarray(plane, dtype=np.float32), mode="F")
        out = pil.resize((width, height), resample=resample)
        return np.clip(np.asarray(out, dtype=np.float32), 0.0, 1.0)

    channels = [_resize_plane(image.rgb[:, :, c]) for c in range(3)]
    rgb = np.stack(channels, axis=2)
    alpha = _resize_plane(image.alpha) if image.alpha is not None else None
    return ImageData(rgb, alpha, image.source_path, dict(image.meta))


def _parse_background(value: Sequence[float] | str) -> tuple[float, float, float]:
    if isinstance(value, str):
        text = value.strip().lstrip("#")
        if len(text) != 6:
            raise ImageSaveError("Цвет фона должен быть в формате #RRGGBB")
        try:
            return tuple(int(text[i : i + 2], 16) / 255.0 for i in (0, 2, 4))  # type: ignore[return-value]
        except ValueError as exc:
            raise ImageSaveError("Цвет фона должен быть в формате #RRGGBB") from exc
    values = tuple(float(v) for v in value)
    if len(values) != 3:
        raise ImageSaveError("Цвет фона должен содержать три компонента")
    return values  # type: ignore[return-value]


def save_image(
    image: ImageData,
    path: str | Path,
    *,
    quality: int = 95,
    background: Sequence[float] | str = (1.0, 1.0, 1.0),
    overwrite: bool = False,
    bit_depth: int = 8,
    dpi: Sequence[float] | float | None = None,
    icc_profile: bytes | str | None = None,
    exif: bytes | None = None,
    keep_alpha: bool = True,
    png_compress: int = 6,
) -> Path:
    """Write an image, refusing to overwrite existing files by default.

    The file is written to a temporary name in the target directory and then
    atomically moved into place, so a failed export never leaves a truncated
    image behind.

    ``bit_depth=16`` is supported for PNG (RGB/RGBA) and TIFF (RGB, no alpha)
    through the writers in :mod:`ditherstudio.core.formats`; every other format
    and the default path stay 8-bit.  ``icc_profile="srgb"`` embeds a real
    littleCMS sRGB profile.  ``exif`` is copied to JPEG/PNG/TIFF as-is; callers
    must reset the orientation tag because pixels are already transposed.
    """

    p = Path(path)
    fmt = _FORMATS.get(p.suffix.lower())
    if fmt is None:
        raise ImageSaveError(
            f"Неподдерживаемый формат «{p.suffix}». Доступны: PNG, JPEG, TIFF, WebP, BMP."
        )
    if not 1 <= int(quality) <= 100:
        raise ImageSaveError("Качество должно быть от 1 до 100")
    if bit_depth not in (8, 16):
        raise ImageSaveError("Глубина цвета должна быть 8 или 16 бит")
    if bit_depth == 16 and fmt not in {"PNG", "TIFF"}:
        raise ImageSaveError("16-битный экспорт поддерживают только PNG и TIFF")
    if not 0 <= int(png_compress) <= 9:
        raise ImageSaveError("Уровень сжатия PNG должен быть от 0 до 9")
    if p.exists() and not overwrite:
        raise ImageSaveError(f"Файл уже существует и не будет перезаписан: {p}")
    parent = p.parent
    if not parent.is_dir():
        raise ImageSaveError(f"Папка не существует: {parent}")

    dpi_value = _normalise_dpi(dpi)
    icc_bytes = _resolve_icc(icc_profile)
    background_rgb = _parse_background(background)
    use_alpha = keep_alpha and image.alpha is not None and fmt not in _ALPHA_FREE_FORMATS
    tmp = parent / f".{p.name}.tmp-{os.getpid()}"

    try:
        if bit_depth == 16:
            if fmt == "TIFF":
                # 16-bit TIFF is written without an alpha channel, so
                # transparency must be composited here, not silently dropped.
                data16, _ = image.to_uint16(background=background_rgb)
                write_tiff16(tmp, data16, dpi=dpi_value, icc=icc_bytes)
            else:
                data16, has_alpha = image.to_uint16(
                    background=None if use_alpha else background_rgb
                )
                alpha16 = data16[:, :, 3] if has_alpha else None
                write_png16(
                    tmp,
                    data16[:, :, :3],
                    alpha16,
                    dpi=dpi_value,
                    icc=icc_bytes,
                    exif=exif,
                    compress_level=int(png_compress),
                )
        else:
            if use_alpha:
                data, has_alpha = image.to_uint8(background=None)
                mode = "RGBA" if has_alpha else "RGB"
            else:
                data, _ = image.to_uint8(background=background_rgb)
                mode = "RGB"
            pil = Image.fromarray(data, mode)
            kwargs: dict = {}
            if fmt == "JPEG":
                kwargs.update(quality=int(quality), subsampling=0, optimize=True)
            elif fmt == "WEBP":
                kwargs.update(quality=int(quality), method=4)
            elif fmt == "PNG":
                kwargs.update(compress_level=int(png_compress))
            elif fmt == "TIFF":
                kwargs.update(compression="tiff_lzw")
            if dpi_value:
                kwargs["dpi"] = dpi_value
            if icc_bytes:
                kwargs["icc_profile"] = icc_bytes
            if exif and fmt in {"PNG", "JPEG", "TIFF"}:
                kwargs["exif"] = exif
            try:
                pil.save(tmp, format=fmt, **kwargs)
            except OSError:
                # Pillow 13 can fail with "broken data stream" for JPEG when
                # both optimize and subsampling=0 are set; the pixels are fine,
                # so retry without the optional optimisation pass.
                if fmt == "JPEG" and kwargs.pop("optimize", False):
                    pil.save(tmp, format=fmt, **kwargs)
                else:
                    raise
        os.replace(tmp, p)
    except Exception as exc:
        try:
            tmp.unlink(missing_ok=True)
        except OSError:
            pass
        if isinstance(exc, ImageSaveError):
            raise
        raise ImageSaveError(f"Не удалось сохранить {p.name}: {exc}") from exc
    return p


def iter_rgb(image: ImageData) -> Iterable[np.ndarray]:
    """Yield RGB rows; a small convenience for effect implementations."""

    yield from image.rgb
