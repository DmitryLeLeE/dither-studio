"""Per-step region masks.

A mask is stored in normalised image coordinates, so it survives preview
scaling and full-resolution export.  The renderer uses the same alpha field for
both, which keeps the interactive rectangle aligned with the final image.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Mapping

import numpy as np

_SHAPES = {"rect", "ellipse"}


@dataclass
class StepMask:
    shape: str = "rect"
    x: float = 0.1
    y: float = 0.1
    w: float = 0.8
    h: float = 0.8
    feather: float = 0.0
    invert: bool = False

    def __post_init__(self) -> None:
        if self.shape not in _SHAPES:
            self.shape = "rect"
        self.x = float(min(0.999, max(0.0, float(self.x))))
        self.y = float(min(0.999, max(0.0, float(self.y))))
        self.w = float(min(1.0 - self.x, max(0.001, float(self.w))))
        self.h = float(min(1.0 - self.y, max(0.001, float(self.h))))
        self.feather = float(min(1.0, max(0.0, float(self.feather))))
        self.invert = bool(self.invert)

    @property
    def x1(self) -> float:
        return min(1.0, self.x + self.w)

    @property
    def y1(self) -> float:
        return min(1.0, self.y + self.h)

    def to_dict(self) -> dict[str, Any]:
        return {
            "shape": self.shape,
            "x": round(self.x, 6),
            "y": round(self.y, 6),
            "w": round(self.w, 6),
            "h": round(self.h, 6),
            "feather": round(self.feather, 6),
            "invert": self.invert,
        }

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> "StepMask | None":
        if data is None:
            return None
        if not isinstance(data, Mapping):
            raise ValueError("Маска шага должна быть объектом")
        allowed = {"shape", "x", "y", "w", "h", "feather", "invert"}
        unknown = set(data) - allowed
        if unknown:
            raise ValueError(f"Неизвестные поля маски: {', '.join(sorted(unknown))}")
        return cls(
            shape=str(data.get("shape", "rect")),
            x=data.get("x", 0.1),
            y=data.get("y", 0.1),
            w=data.get("w", 0.8),
            h=data.get("h", 0.8),
            feather=data.get("feather", 0.0),
            invert=data.get("invert", False),
        )

    def copy(self) -> "StepMask":
        return StepMask(
            shape=self.shape,
            x=self.x,
            y=self.y,
            w=self.w,
            h=self.h,
            feather=self.feather,
            invert=self.invert,
        )

    def alpha(self, width: int, height: int) -> np.ndarray:
        """Return a float32 (H, W) alpha field with a soft optional edge."""

        width = max(1, int(width))
        height = max(1, int(height))
        yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
        nx = (xx + 0.5) / width
        ny = (yy + 0.5) / height
        if self.shape == "ellipse":
            cx = self.x + self.w / 2.0
            cy = self.y + self.h / 2.0
            rx = max(0.0005, self.w / 2.0)
            ry = max(0.0005, self.h / 2.0)
            radius = np.sqrt(((nx - cx) / rx) ** 2 + ((ny - cy) / ry) ** 2)
            edge_px = (1.0 - radius) * min(rx * width, ry * height)
        else:
            edge = np.minimum(
                np.minimum(nx - self.x, self.x1 - nx),
                np.minimum(ny - self.y, self.y1 - ny),
            )
            edge_px = edge * min(width, height)
        feather_px = self.feather * min(width, height) * 0.5
        if feather_px <= 0.0:
            alpha = (edge_px >= 0.0).astype(np.float32)
        else:
            alpha = np.clip(edge_px / feather_px, 0.0, 1.0).astype(np.float32)
            alpha = alpha * alpha * (3.0 - 2.0 * alpha)
        if self.invert:
            alpha = 1.0 - alpha
        return alpha.astype(np.float32, copy=False)
