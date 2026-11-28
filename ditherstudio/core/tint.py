"""Global tint: a colour wash applied after the whole pipeline.

The reference UI keeps a tint block next to the presets: enable it, pick a
colour, a blend mode and an opacity.  It is a *post-process* on purpose — the
tint colours the final result, including dithered black-and-white images, and
never participates in dithering decisions.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Mapping

import numpy as np

from .color import color_to_hex, luminance, parse_hex_color
from .errors import ParamError
from .image import ImageData

TINT_MODES: tuple[tuple[str, str], ...] = (
    ("multiply", "Умножение"),
    ("screen", "Экран"),
    ("overlay", "Перекрытие"),
    ("soft", "Мягкий свет"),
    ("color", "Цвет"),
)
TINT_MODE_LABELS = dict(TINT_MODES)
DEFAULT_TINT_COLOR = "#00D5FF"


@dataclass(frozen=True)
class Tint:
    """Colour wash settings; ``enabled=False`` means "no tint at all"."""

    enabled: bool = False
    color: str = DEFAULT_TINT_COLOR
    mode: str = "color"
    opacity: float = 0.35

    def __post_init__(self) -> None:
        if not isinstance(self.enabled, bool):
            raise ParamError("Тон: enabled должно быть true/false")
        if self.mode not in TINT_MODE_LABELS:
            allowed = ", ".join(TINT_MODE_LABELS)
            raise ParamError(f"Тон: недопустимый режим {self.mode!r}. Разрешено: {allowed}")
        try:
            rgb = parse_hex_color(self.color)
        except ValueError as exc:
            raise ParamError(f"Тон: {exc}") from exc
        if not all(math.isfinite(channel) for channel in rgb):
            raise ParamError("Тон: цвет должен быть конечным")
        try:
            opacity = float(self.opacity)
        except (TypeError, ValueError) as exc:
            raise ParamError("Тон: непрозрачность должна быть числом") from exc
        if not math.isfinite(opacity) or not 0.0 <= opacity <= 1.0:
            raise ParamError("Тон: непрозрачность должна быть от 0 до 1")
        object.__setattr__(self, "opacity", opacity)
        object.__setattr__(self, "color", color_to_hex(parse_hex_color(self.color)))

    @property
    def active(self) -> bool:
        return bool(self.enabled and self.opacity > 0.0)

    def to_dict(self) -> dict[str, Any]:
        return {
            "enabled": self.enabled,
            "color": self.color,
            "mode": self.mode,
            "opacity": round(float(self.opacity), 4),
        }

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> "Tint":
        if not data:
            return cls()
        if not isinstance(data, Mapping):
            raise ParamError("Тон: ожидается объект")
        unknown = set(data) - {"enabled", "color", "mode", "opacity"}
        if unknown:
            raise ParamError(f"Тон: неизвестные поля: {', '.join(sorted(unknown))}")
        return cls(
            enabled=bool(data.get("enabled", False)),
            color=str(data.get("color", DEFAULT_TINT_COLOR)),
            mode=str(data.get("mode", "color")),
            opacity=float(data.get("opacity", 0.35)),
        )


def _soft_light(base: np.ndarray, blend: np.ndarray) -> np.ndarray:
    low = 16.0 * base - 12.0
    d = np.where(base <= 0.25, ((low * base + 4.0) * base), np.sqrt(np.maximum(base, 0.0)))
    return np.where(
        blend <= 0.5,
        base - (1.0 - 2.0 * blend) * base * (1.0 - base),
        base + (2.0 * blend - 1.0) * (d - base),
    )


def apply_tint(image: ImageData, tint: Tint | None) -> ImageData:
    """Return a tinted copy (or the same image when the tint is inactive)."""

    if tint is None or not tint.active:
        return image
    base = np.clip(np.asarray(image.rgb, dtype=np.float32), 0.0, 1.0)
    colour = np.asarray(parse_hex_color(tint.color), dtype=np.float32).reshape(1, 1, 3)
    mode = tint.mode
    if mode == "multiply":
        blended = base * colour
    elif mode == "screen":
        blended = 1.0 - (1.0 - base) * (1.0 - colour)
    elif mode == "overlay":
        blended = np.where(base <= 0.5, 2.0 * base * colour, 1.0 - 2.0 * (1.0 - base) * (1.0 - colour))
    elif mode == "soft":
        blended = _soft_light(base, np.broadcast_to(colour, base.shape))
    else:  # "color": keep the luminance of the result, take the hue of the tint
        grey = luminance(base)[..., None]
        target_luma = max(float(luminance(colour.reshape(1, 1, 3))[0, 0]), 1e-4)
        blended = np.clip(colour * (grey / target_luma), 0.0, 1.0)
    amount = float(tint.opacity)
    result = np.clip(base * (1.0 - amount) + blended.astype(np.float32) * amount, 0.0, 1.0)
    return image.with_rgb(result.astype(np.float32))


def tint_from_values(values: Mapping[str, Any]) -> Tint:
    """Build a :class:`Tint` from loose UI values (unknown keys rejected)."""

    known = {"enabled", "color", "mode", "opacity"}
    unknown = set(values) - known
    if unknown:
        raise ParamError(f"Тон: неизвестные поля: {', '.join(sorted(unknown))}")
    return Tint(
        enabled=bool(values.get("enabled", False)),
        color=str(values.get("color", DEFAULT_TINT_COLOR)),
        mode=str(values.get("mode", "color")),
        opacity=float(values.get("opacity", 0.35)),
    )
