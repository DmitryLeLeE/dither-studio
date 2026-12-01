"""Effect registry.

Importing this package is the single place that pulls every effect module in.
The GUI and the pipeline only ever talk to the registry, so adding an effect
means adding it to the tuple at the bottom of its module and nothing else.
"""

from __future__ import annotations

from . import colorops, distort, dither, glitch, halftone, retro, shapes
from .base import Effect

CATEGORY_ORDER = ("Dithering", "Halftone", "Retro", "Glitch", "Distort", "Color")
CATEGORY_LABELS = {
    "Dithering": "Дизеринг",
    "Halftone": "Растр",
    "Retro": "Retro",
    "Glitch": "Glitch",
    "Distort": "Искажение",
    "Color": "Цвет",
}

_MODULES = (dither, halftone, shapes, retro, glitch, distort, colorops)

EFFECTS: dict[str, Effect] = {}
for _module in _MODULES:
    for _effect in _module.EFFECTS:
        if not _effect.type_id:
            raise RuntimeError(f"Эффект {_effect.__class__.__name__} без type_id")
        if _effect.type_id in EFFECTS:
            raise RuntimeError(f"Повторяющийся type_id: {_effect.type_id}")
        EFFECTS[_effect.type_id] = _effect


def get_effect(type_id: str) -> Effect:
    try:
        return EFFECTS[type_id]
    except KeyError:
        raise KeyError(f"Неизвестный эффект: {type_id}") from None


def list_effects(category: str | None = None) -> list[Effect]:
    items = list(EFFECTS.values())
    if category is not None:
        items = [effect for effect in items if effect.category == category]
    order = {name: index for index, name in enumerate(CATEGORY_ORDER)}
    return sorted(items, key=lambda effect: (order.get(effect.category, 99), effect.name))


def grouped_effects() -> list[tuple[str, str, list[Effect]]]:
    result = []
    for category in CATEGORY_ORDER:
        items = list_effects(category)
        if items:
            result.append((category, CATEGORY_LABELS.get(category, category), items))
    return result


__all__ = [
    "CATEGORY_LABELS",
    "CATEGORY_ORDER",
    "EFFECTS",
    "Effect",
    "get_effect",
    "grouped_effects",
    "list_effects",
]
