"""Palette Studio: color conversions, harmonies, sorting, gradients and JSON I/O."""

from __future__ import annotations

import colorsys
import json
import random
from typing import Iterable

import numpy as np

from .image import ImageData


def hex_to_rgb(value: str) -> tuple[int, int, int]:
    cleaned = value.strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(ch * 2 for ch in cleaned)
    if len(cleaned) != 6:
        raise ValueError(f"Некорректный HEX-цвет: {value}")
    return int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16)


def rgb_to_hex(r: int, g: int, b: int) -> str:
    return f"#{max(0, min(255, int(r))):02X}{max(0, min(255, int(g))):02X}{max(0, min(255, int(b))):02X}"


def rgb_to_hsl(r: int, g: int, b: int) -> tuple[float, float, float]:
    h, l, s = colorsys.rgb_to_hls(r / 255.0, g / 255.0, b / 255.0)
    return round(h * 360.0, 2), round(s * 100.0, 2), round(l * 100.0, 2)


def hsl_to_rgb(h: float, s: float, l: float) -> tuple[int, int, int]:
    r, g, b = colorsys.hls_to_rgb((h % 360.0) / 360.0, max(0.0, min(100.0, l)) / 100.0, max(0.0, min(100.0, s)) / 100.0)
    return int(round(r * 255)), int(round(g * 255)), int(round(b * 255))


def generate_harmony(base_hex: str, kind: str) -> list[str]:
    """Generate color harmony from a base HEX color."""
    r, g, b = hex_to_rgb(base_hex)
    h, s, l = rgb_to_hsl(r, g, b)
    offsets_map = {
        "complementary": (0.0, 180.0),
        "analogous": (-30.0, 0.0, 30.0),
        "triadic": (0.0, 120.0, 240.0),
        "split_complementary": (0.0, 150.0, 210.0),
        "tetradic": (0.0, 90.0, 180.0, 270.0),
    }
    offsets = offsets_map.get(kind, (0.0, 180.0))
    return [rgb_to_hex(*hsl_to_rgb(h + off, s, l)) for off in offsets]


def generate_random_palette(count: int = 5, seed: int | None = None) -> list[str]:
    rng = random.Random(seed)
    base_h = rng.uniform(0.0, 360.0)
    colors: list[str] = []
    for i in range(max(1, int(count))):
        h = (base_h + i * (360.0 / max(1, count)) + rng.uniform(-18.0, 18.0)) % 360.0
        s = rng.uniform(35.0, 90.0)
        l = rng.uniform(20.0, 82.0)
        colors.append(rgb_to_hex(*hsl_to_rgb(h, s, l)))
    return colors


def sort_palette(colors: Iterable[str], by: str = "luminance") -> list[str]:
    items = list(colors)

    def _key(hex_color: str) -> float:
        r, g, b = hex_to_rgb(hex_color)
        if by == "hue":
            return rgb_to_hsl(r, g, b)[0]
        if by == "saturation":
            return rgb_to_hsl(r, g, b)[1]
        return 0.2126 * r + 0.7152 * g + 0.0722 * b

    return sorted(items, key=_key)


def build_gradient_image(colors: Iterable[str], width: int = 1920, height: int = 1080) -> ImageData:
    """Render a smooth horizontal gradient (supports up to 4K+ resolutions)."""
    palette = [np.array(hex_to_rgb(c), dtype=np.float32) / 255.0 for c in colors]
    if not palette:
        palette = [np.array([0.0, 0.0, 0.0], dtype=np.float32), np.array([1.0, 1.0, 1.0], dtype=np.float32)]
    if len(palette) == 1:
        palette = [palette[0], palette[0]]

    w = max(1, int(width))
    h = max(1, int(height))
    t = np.linspace(0.0, len(palette) - 1, w, dtype=np.float32)
    idx = np.clip(np.floor(t).astype(np.int32), 0, len(palette) - 2)
    frac = (t - idx)[:, None]
    pal_arr = np.stack(palette, axis=0)
    row = pal_arr[idx] * (1.0 - frac) + pal_arr[idx + 1] * frac
    rgb = np.broadcast_to(row[None, :, :], (h, w, 3)).copy()
    return ImageData(rgb=rgb, alpha=None)


def export_palette_json(name: str, colors: Iterable[str]) -> str:
    return json.dumps({"name": name, "colors": list(colors)}, ensure_ascii=False, indent=2)


def import_palette_json(payload: str) -> tuple[str, list[str]]:
    data = json.loads(payload)
    name = str(data.get("name", "Пользовательская палитра"))
    colors = [rgb_to_hex(*hex_to_rgb(c)) for c in data.get("colors", [])]
    return name, colors
