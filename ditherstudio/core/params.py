"""Declarative effect parameters with strict validation.

Each effect publishes a tuple of :class:`Param` objects.  The GUI builds its
controls from that description and the loader validates user/project values
against it, so a new effect never needs hand-written UI code.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Iterable, Mapping, Sequence

import numpy as np

from .color import color_to_hex, parse_hex_color
from .errors import ParamError
from .palettes import PALETTES

PARAM_KINDS = {
    "int",
    "float",
    "bool",
    "choice",
    "palette",
    "color",
    "text",
    "seed",
}


@dataclass(frozen=True)
class Param:
    key: str
    label: str
    kind: str
    default: Any
    minimum: float | int | None = None
    maximum: float | int | None = None
    step: float | int | None = None
    choices: tuple[tuple[Any, str], ...] = ()
    help: str = ""
    suffix: str = ""
    visible_if: tuple[str, Any] | None = None

    def __post_init__(self) -> None:
        if self.kind not in PARAM_KINDS:
            raise ValueError(f"Неизвестный тип параметра: {self.kind}")
        if self.kind == "choice" and not self.choices:
            raise ValueError(f"Для choice-параметра {self.key} нужны варианты")
        if self.kind in {"int", "float", "seed"} and self.minimum is None:
            raise ValueError(f"Для {self.kind}-параметра {self.key} нужен minimum")


def _is_int(value: Any) -> bool:
    return isinstance(value, (int, np.integer)) and not isinstance(value, (bool, np.bool_))


def _label(param: Param) -> str:
    return param.label or param.key


def validate_value(param: Param, value: Any) -> Any:
    """Validate and normalise one value.  Raises :class:`ParamError`."""

    kind = param.kind
    if kind in {"int", "seed"}:
        if not _is_int(value):
            raise ParamError(f"«{_label(param)}»: ожидается целое число, получено {value!r}")
        value = int(value)
        if param.minimum is not None and value < param.minimum:
            raise ParamError(f"«{_label(param)}»: минимум {param.minimum}, получено {value}")
        if param.maximum is not None and value > param.maximum:
            raise ParamError(f"«{_label(param)}»: максимум {param.maximum}, получено {value}")
        return value
    if kind == "float":
        if isinstance(value, (bool, np.bool_)) or not isinstance(value, (int, float, np.floating)):
            raise ParamError(f"«{_label(param)}»: ожидается число, получено {value!r}")
        value = float(value)
        if not math.isfinite(value):
            raise ParamError(f"«{_label(param)}»: значение должно быть конечным")
        if param.minimum is not None and value < param.minimum:
            raise ParamError(f"«{_label(param)}»: минимум {param.minimum}, получено {value}")
        if param.maximum is not None and value > param.maximum:
            raise ParamError(f"«{_label(param)}»: максимум {param.maximum}, получено {value}")
        return value
    if kind == "bool":
        if not isinstance(value, (bool, np.bool_)):
            raise ParamError(f"«{_label(param)}»: ожидается true/false, получено {value!r}")
        return bool(value)
    if kind == "choice":
        allowed = [choice for choice, _ in param.choices]
        if value not in allowed:
            raise ParamError(
                f"«{_label(param)}»: недопустимое значение {value!r}. "
                f"Разрешено: {', '.join(map(str, allowed))}"
            )
        return value
    if kind == "palette":
        if not isinstance(value, str):
            raise ParamError(f"«{_label(param)}»: ожидается имя палитры")
        if value not in PALETTES and value not in {"adaptive", "custom"}:
            raise ParamError(f"«{_label(param)}»: неизвестная палитра {value!r}")
        return value
    if kind == "color":
        if not isinstance(value, str):
            raise ParamError(f"«{_label(param)}»: ожидается цвет #RRGGBB")
        try:
            rgb = parse_hex_color(value)
        except ValueError as exc:
            raise ParamError(f"«{_label(param)}»: {exc}") from exc
        return color_to_hex(rgb)
    if kind == "text":
        if not isinstance(value, str):
            raise ParamError(f"«{_label(param)}»: ожидается строка")
        if len(value) > 4096:
            raise ParamError(f"«{_label(param)}»: строка длиннее 4096 символов")
        return value
    raise ParamError(f"«{_label(param)}»: неподдерживаемый тип {kind}")


def normalize_params(
    params: Sequence[Param], values: Mapping[str, Any] | None, *, effect_name: str = "эффект"
) -> dict[str, Any]:
    """Merge values with defaults, rejecting unknown keys and bad values.

    Missing keys are filled with defaults (this is the project upgrade path);
    unknown keys raise, because a silently ignored parameter usually means a
    typo or an effect removed from a newer pipeline.
    """

    if values is None:
        values = {}
    if not isinstance(values, Mapping):
        raise ParamError(f"{effect_name}: параметры должны быть объектом")
    known = {param.key for param in params}
    unknown = sorted(set(values) - known)
    if unknown:
        raise ParamError(f"{effect_name}: неизвестные параметры: {', '.join(unknown)}")
    result: dict[str, Any] = {}
    for param in params:
        raw = values.get(param.key, param.default)
        try:
            result[param.key] = validate_value(param, raw)
        except ParamError as exc:
            raise ParamError(f"{effect_name}: {exc}") from exc
    return result


def default_params(params: Sequence[Param]) -> dict[str, Any]:
    return {param.key: param.default for param in params}
