"""Effect base class and render context."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Mapping

import numpy as np

from ..errors import ParamError, RenderCancelled
from ..image import ImageData
from ..params import Param, normalize_params

ProgressCallback = Callable[[float, str], None]


@dataclass
class RenderContext:
    """Per-render state shared by every effect.

    ``scale`` is the preview/export ratio.  Effects that use pixel units call
    :meth:`px` so that a downscaled preview has the same visual density as the
    full-resolution export.  ``cancel`` is a one-element int32 array shared
    with background workers and also read by the Numba kernels.
    """

    scale: float = 1.0
    seed: int = 0
    cancel: np.ndarray | None = None
    progress: ProgressCallback | None = None
    progress_lo: float = 0.0
    progress_hi: float = 1.0
    stage: str = ""
    origin_x: int = 0
    origin_y: int = 0
    full_width: int = 0
    full_height: int = 0

    def check_cancel(self) -> None:
        if self.cancel is not None and self.cancel[0]:
            raise RenderCancelled

    def report(self, fraction: float, message: str | None = None) -> None:
        if self.progress is None:
            return
        fraction = float(min(1.0, max(0.0, fraction)))
        value = self.progress_lo + (self.progress_hi - self.progress_lo) * fraction
        self.progress(min(1.0, max(0.0, value)), message or self.stage)

    def child(self, lo: float, hi: float, stage: str) -> "RenderContext":
        return RenderContext(
            scale=self.scale,
            seed=self.seed,
            cancel=self.cancel,
            progress=self.progress,
            progress_lo=lo,
            progress_hi=hi,
            stage=stage,
            origin_x=self.origin_x,
            origin_y=self.origin_y,
            full_width=self.full_width,
            full_height=self.full_height,
        )

    def px(self, value: float, minimum: int = 1) -> int:
        return max(minimum, int(round(float(value) * float(self.scale))))

    def px_float(self, value: float, minimum: float = 0.0) -> float:
        return max(minimum, float(value) * float(self.scale))

    def unit_seed(self, extra: int = 0) -> int:
        return (int(self.seed) * 1_000_003 + int(extra) * 7919) & 0x7FFFFFFF


@dataclass(frozen=True)
class EffectInfo:
    type_id: str
    name: str
    category: str
    description: str
    params: tuple[Param, ...]


class Effect:
    """Base class for all processing steps."""

    type_id: str = ""
    name: str = ""
    category: str = "Other"
    description: str = ""
    params: tuple[Param, ...] = ()

    def normalize(self, values: Mapping[str, Any] | None) -> dict[str, Any]:
        return normalize_params(self.params, values, effect_name=self.name)

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        raise NotImplementedError

    # -- helpers ----------------------------------------------------------
    def _result(self, image: ImageData, rgb: np.ndarray) -> ImageData:
        return ImageData(
            np.clip(rgb, 0.0, 1.0),
            None if image.alpha is None else image.alpha.copy(),
            image.source_path,
            dict(image.meta),
        )


def require_alpha(image: ImageData) -> np.ndarray | None:
    return image.alpha


def color_param_to_rgb(text: str) -> np.ndarray:
    from ..color import parse_hex_color

    return np.asarray(parse_hex_color(text), dtype=np.float32)


def blend(a: np.ndarray, b: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Linear blend between two RGB arrays using a mask in [0,1]."""

    m = np.asarray(mask, dtype=np.float32)[..., None]
    return a.astype(np.float32) * (1.0 - m) + b.astype(np.float32) * m


def validate_effect_palette(name: str) -> None:
    from ..palettes import PALETTES

    if name not in PALETTES and name not in {"adaptive", "custom"}:
        raise ParamError(f"Неизвестная палитра: {name}")
