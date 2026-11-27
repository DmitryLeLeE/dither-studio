"""Built-in palettes and palette resolution for effect parameters."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

import numpy as np

from .color import median_cut_palette, parse_hex_palette, validate_palette
from .errors import ParamError


@dataclass(frozen=True)
class PaletteInfo:
    key: str
    name: str
    colors: tuple[str, ...]
    note: str = ""

    def array(self) -> np.ndarray:
        return validate_palette(parse_hex_palette(",".join(self.colors)))


PALETTES: dict[str, PaletteInfo] = {}


def _register(key: str, name: str, colors: Iterable[str], note: str = "") -> None:
    PALETTES[key] = PaletteInfo(key=key, name=name, colors=tuple(colors), note=note)


_register("1bit", "1-Bit (чёрный/белый)", ["#000000", "#FFFFFF"], "Классическая однобитная печать")
_register(
    "gameboy",
    "Game Boy DMG",
    ["#0F380F", "#306230", "#8BAC0F", "#9BBC0F"],
    "Четыре оттенка оригинального DMG",
)
_register(
    "c64",
    "Commodore 64",
    [
        "#000000", "#FFFFFF", "#883932", "#67B6BD", "#8B3F96", "#55A049", "#40318D", "#BFCE72",
        "#8B5429", "#574200", "#B86962", "#505050", "#787878", "#94E089", "#7869C4", "#9F9F9F",
    ],
    "Палитра Pepto",
)
_register(
    "cga",
    "IBM CGA 16",
    [
        "#000000", "#0000AA", "#00AA00", "#00AAAA", "#AA0000", "#AA00AA", "#AA5500", "#AAAAAA",
        "#555555", "#5555FF", "#55FF55", "#55FFFF", "#FF5555", "#FF55FF", "#FFFF55", "#FFFFFF",
    ],
    "Стандартные 16 цветов CGA/EGA",
)
_register(
    "pico8",
    "PICO-8",
    [
        "#000000", "#1D2B53", "#7E2553", "#008751", "#AB5236", "#5F574F", "#C2C3C7", "#FFF1E8",
        "#FF004D", "#FFA300", "#FFEC27", "#00E436", "#29ADFF", "#83769C", "#FF77A8", "#FFCCAA",
    ],
    "Фэнтези-консоль",
)
_register(
    "zx",
    "ZX Spectrum",
    [
        "#000000", "#0000D7", "#D70000", "#D700D7", "#00D700", "#00D7D7", "#D7D700", "#D7D7D7",
        "#0000FF", "#FF0000", "#FF00FF", "#00FF00", "#00FFFF", "#FFFF00", "#FFFFFF",
    ],
    "15 цветов, включая bright",
)
_register(
    "nes",
    "NES (54 цвета)",
    [
        "#7C7C7C", "#0000FC", "#0000BC", "#4428BC", "#940084", "#A80020", "#A81000", "#881400",
        "#503000", "#007800", "#006800", "#005800", "#004058", "#000000", "#BCBCBC", "#0078F8",
        "#0058F8", "#6844FC", "#D800CC", "#E40058", "#F83800", "#E45C10", "#AC7C00", "#00B800",
        "#00A800", "#00A844", "#008888", "#F8F8F8", "#3CBCFC", "#6888FC", "#9878F8", "#F878F8",
        "#F85898", "#F87858", "#FCA044", "#F8B800", "#B8F818", "#58D854", "#58F898", "#00E8D8",
        "#787878", "#FCFCFC", "#A4E4FC", "#B8B8F8", "#D8B8F8", "#F8B8F8", "#F8A4C0", "#F0D0B0",
        "#FCE0A8", "#F8D878", "#D8F878", "#B8F8B8", "#B8F8D8", "#00FCFC", "#F8D8F8",
    ],
    "Палитра 2C02",
)
_register(
    "teletext",
    "Teletext",
    ["#000000", "#FF0000", "#00FF00", "#FFFF00", "#0000FF", "#FF00FF", "#00FFFF", "#FFFFFF"],
    "Восемь цветов телетекста",
)
_register("amber", "Amber CRT", ["#120A00", "#4A2C00", "#B36B00", "#FFB000"], "Янтарный терминал")
_register("green", "Green CRT", ["#001200", "#004400", "#00A000", "#33FF33"], "Зелёный терминал")
_register("gray4", "Grayscale 4", ["#000000", "#555555", "#AAAAAA", "#FFFFFF"])
_register(
    "gray8",
    "Grayscale 8",
    [f"#{v:02X}{v:02X}{v:02X}" for v in (0, 36, 73, 109, 146, 182, 219, 255)],
)
_register(
    "gray16",
    "Grayscale 16",
    [f"#{v:02X}{v:02X}{v:02X}" for v in range(0, 256, 17)],
)

#: Choices offered by the GUI and accepted by the parameter validator.
PALETTE_CHOICES: tuple[tuple[str, str], ...] = (
    tuple((info.key, info.name) for info in PALETTES.values())
    + (("adaptive", "Адаптивная (из изображения)"), ("custom", "Своя палитра"))
)


def palette_names() -> list[str]:
    return [info.name for info in PALETTES.values()]


def get_palette(key: str) -> np.ndarray:
    info = PALETTES.get(key)
    if info is None:
        raise ParamError(f"Неизвестная палитра: {key}")
    return info.array()


def resolve_palette(
    name: str,
    *,
    custom: str = "",
    colors: int = 16,
    source_rgb: np.ndarray | None = None,
    seed: int = 0,
) -> np.ndarray:
    """Resolve the ``palette`` parameter of a dither effect.

    ``name`` is a built-in key, ``adaptive`` (median cut of the current
    image) or ``custom`` (hex list in ``custom``).
    """

    if name in PALETTES:
        return get_palette(name)
    if name == "custom":
        try:
            palette = parse_hex_palette(custom)
        except ValueError as exc:
            raise ParamError(f"Ошибка в своей палитре: {exc}") from exc
        if palette.shape[0] > 256:
            raise ParamError("Своя палитра не может содержать больше 256 цветов")
        return validate_palette(palette)
    if name == "adaptive":
        if source_rgb is None:
            raise ParamError("Для адаптивной палитры нужно изображение")
        return median_cut_palette(source_rgb, int(colors), seed=seed)
    raise ParamError(f"Неизвестная палитра: {name}")
