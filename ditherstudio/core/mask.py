"""Per-step region masks.

A mask is stored in normalised image coordinates, so it survives preview
scaling and full-resolution export.  The renderer uses the same alpha field for
both, which keeps the interactive rectangle aligned with the final image.

Three shapes are supported: an axis-aligned rectangle, an ellipse and a free
polygon (the lasso / arbitrary shape tool).  A polygon keeps its outline in
``points`` while ``x/y/w/h`` is the derived bounding box, so the numeric fields
and the transform handles keep working the same way for all shapes.

A fourth shape, ``group``, is a union of several masks: the web build's
«объединить маски» puts one effect over all selected areas.  Its alpha is the
pixel-wise maximum of the parts, so overlapping areas are not applied twice.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Mapping

import numpy as np

_SHAPES = {"rect", "ellipse", "poly", "group"}
_MIN_SIZE = 0.001


def _clamp(value: float, low: float, high: float) -> float:
    return float(min(high, max(low, value)))


def _clean_points(raw: Any) -> list[tuple[float, float]]:
    """Accept ``[[x, y], ...]`` from JSON and keep only finite, in-range pairs."""

    if not isinstance(raw, (list, tuple)):
        return []
    points: list[tuple[float, float]] = []
    for item in raw:
        if not isinstance(item, (list, tuple)) or len(item) < 2:
            continue
        try:
            x = float(item[0])
            y = float(item[1])
        except (TypeError, ValueError):
            continue
        if not (np.isfinite(x) and np.isfinite(y)):
            continue
        points.append((_clamp(x, 0.0, 1.0), _clamp(y, 0.0, 1.0)))
    return points


def _rect_polygon(x: float, y: float, w: float, h: float) -> list[tuple[float, float]]:
    x1 = _clamp(x + w, 0.0, 1.0)
    y1 = _clamp(y + h, 0.0, 1.0)
    return [(x, y), (x1, y), (x1, y1), (x, y1)]


@dataclass
class StepMask:
    shape: str = "rect"
    x: float = 0.1
    y: float = 0.1
    w: float = 0.8
    h: float = 0.8
    feather: float = 0.0
    invert: bool = False
    points: list[tuple[float, float]] = field(default_factory=list)
    #: Объединённая маска: несколько областей, эффект действует во всех сразу.
    #: Альфа такой маски — максимум по частям (см. alpha()).
    parts: list["StepMask"] = field(default_factory=list)

    def __post_init__(self) -> None:
        if self.shape not in _SHAPES:
            self.shape = "rect"
        self.x = _clamp(float(self.x), 0.0, 0.999)
        self.y = _clamp(float(self.y), 0.0, 0.999)
        self.w = _clamp(float(self.w), _MIN_SIZE, 1.0 - self.x)
        self.h = _clamp(float(self.h), _MIN_SIZE, 1.0 - self.y)
        self.feather = _clamp(float(self.feather), 0.0, 1.0)
        self.invert = bool(self.invert)
        if self.shape == "group":
            cleaned: list[StepMask] = []
            for part in self.parts or []:
                if isinstance(part, StepMask):
                    cleaned.append(part)
                elif isinstance(part, Mapping):
                    parsed = StepMask.from_dict(part)
                    if parsed is not None:
                        cleaned.append(parsed)
            self.parts = cleaned
            if not self.parts:
                # Пустая группа не имеет смысла — вырождаемся в рамку.
                self.shape = "rect"
                self.points = []
            else:
                self.points = []
                self._sync_parts_bbox()
            return
        self.parts = []
        if self.shape == "poly":
            self.points = _clean_points(self.points)
            if len(self.points) < 3:
                self.points = _rect_polygon(self.x, self.y, self.w, self.h)
            self._sync_bbox()
        else:
            self.points = []

    def _sync_parts_bbox(self) -> None:
        xs0 = [part.x for part in self.parts]
        ys0 = [part.y for part in self.parts]
        xs1 = [min(1.0, part.x + part.w) for part in self.parts]
        ys1 = [min(1.0, part.y + part.h) for part in self.parts]
        x0 = _clamp(min(xs0), 0.0, 0.999)
        y0 = _clamp(min(ys0), 0.0, 0.999)
        x1 = _clamp(max(xs1), 0.0, 1.0)
        y1 = _clamp(max(ys1), 0.0, 1.0)
        self.x = x0
        self.y = y0
        self.w = _clamp(x1 - x0, _MIN_SIZE, 1.0 - x0)
        self.h = _clamp(y1 - y0, _MIN_SIZE, 1.0 - y0)

    # -- geometry ---------------------------------------------------------
    def _sync_bbox(self) -> None:
        xs = [point[0] for point in self.points]
        ys = [point[1] for point in self.points]
        x0 = _clamp(min(xs), 0.0, 0.999)
        y0 = _clamp(min(ys), 0.0, 0.999)
        x1 = _clamp(max(xs), 0.0, 1.0)
        y1 = _clamp(max(ys), 0.0, 1.0)
        self.x = x0
        self.y = y0
        self.w = _clamp(x1 - x0, _MIN_SIZE, 1.0 - x0)
        self.h = _clamp(y1 - y0, _MIN_SIZE, 1.0 - y0)

    def scaled_points(self, x: float, y: float, w: float, h: float) -> list[tuple[float, float]]:
        """Map the current outline into a new bounding box."""

        if not self.points:
            return _rect_polygon(x, y, w, h)
        old_w = max(_MIN_SIZE, self.w)
        old_h = max(_MIN_SIZE, self.h)
        return [
            (
                _clamp(x + (px - self.x) / old_w * w, 0.0, 1.0),
                _clamp(y + (py - self.y) / old_h * h, 0.0, 1.0),
            )
            for px, py in self.points
        ]

    @property
    def x1(self) -> float:
        return min(1.0, self.x + self.w)

    @property
    def y1(self) -> float:
        return min(1.0, self.y + self.h)

    # -- serialisation ----------------------------------------------------
    def to_dict(self) -> dict[str, Any]:
        data: dict[str, Any] = {
            "shape": self.shape,
            "x": round(self.x, 6),
            "y": round(self.y, 6),
            "w": round(self.w, 6),
            "h": round(self.h, 6),
            "feather": round(self.feather, 6),
            "invert": self.invert,
        }
        if self.shape == "poly":
            data["points"] = [[round(px, 6), round(py, 6)] for px, py in self.points]
        if self.shape == "group":
            data["parts"] = [part.to_dict() for part in self.parts]
        return data

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> "StepMask | None":
        if data is None:
            return None
        if not isinstance(data, Mapping):
            raise ValueError("Маска шага должна быть объектом")
        allowed = {"shape", "x", "y", "w", "h", "feather", "invert", "points", "parts"}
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
            points=_clean_points(data.get("points")),
            parts=list(data.get("parts") or []),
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
            points=list(self.points),
            parts=[part.copy() for part in self.parts],
        )

    # -- alpha field ------------------------------------------------------
    def alpha(self, width: int, height: int) -> np.ndarray:
        """Return a float32 (H, W) alpha field with a soft optional edge."""

        width = max(1, int(width))
        height = max(1, int(height))
        if self.shape == "group" and self.parts:
            alpha = np.zeros((height, width), dtype=np.float32)
            for part in self.parts:
                np.maximum(alpha, part.alpha(width, height), out=alpha)
            if self.invert:
                alpha = 1.0 - alpha
            return alpha.astype(np.float32, copy=False)
        if self.shape == "poly":
            alpha = self._polygon_alpha(width, height)
        else:
            alpha = self._shape_alpha(width, height)
        if self.invert:
            alpha = 1.0 - alpha
        return alpha.astype(np.float32, copy=False)

    def _shape_alpha(self, width: int, height: int) -> np.ndarray:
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
        return alpha

    def _polygon_alpha(self, width: int, height: int) -> np.ndarray:
        """Rasterise the outline with Pillow, then blur it for a soft edge."""

        from PIL import Image, ImageDraw, ImageFilter

        canvas = Image.new("L", (width, height), 0)
        coordinates = [(px * width, py * height) for px, py in self.points]
        if len(coordinates) >= 3:
            ImageDraw.Draw(canvas).polygon(coordinates, fill=255)
        feather_px = self.feather * min(width, height) * 0.5
        if feather_px >= 0.5:
            canvas = canvas.filter(ImageFilter.GaussianBlur(float(feather_px)))
        return np.asarray(canvas, dtype=np.float32) / 255.0
