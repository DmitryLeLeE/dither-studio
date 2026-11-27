"""Parameter schema validation and effect defaults."""

from __future__ import annotations

import pytest

from ditherstudio.core.effects import list_effects
from ditherstudio.core.errors import ParamError
from ditherstudio.core.params import Param, default_params, normalize_params, validate_value


def test_defaults_fill_missing():
    infos = EffectParams.params
    values = normalize_params(infos, None)
    assert values["level"] == 3
    assert values["mode"] == "a"
    assert normalize_params(infos, {"level": 7})["level"] == 7


def test_unknown_key_rejected():
    with pytest.raises(ParamError, match="неизвестные"):
        normalize_params(EffectParams.params, {"nope": 1})


def test_wrong_types_rejected():
    with pytest.raises(ParamError):
        normalize_params(EffectParams.params, {"level": 3.5})
    with pytest.raises(ParamError):
        normalize_params(EffectParams.params, {"level": True})
    with pytest.raises(ParamError):
        normalize_params(EffectParams.params, {"ratio": "1"})
    with pytest.raises(ParamError):
        normalize_params(EffectParams.params, {"enabled": 1})
    with pytest.raises(ParamError):
        normalize_params(EffectParams.params, {"mode": "zzz"})


def test_range_validation():
    with pytest.raises(ParamError, match="минимум"):
        normalize_params(EffectParams.params, {"level": 0})
    with pytest.raises(ParamError, match="максимум"):
        normalize_params(EffectParams.params, {"level": 99})
    with pytest.raises(ParamError):
        normalize_params(EffectParams.params, {"ratio": float("nan")})


def test_color_and_palette_normalisation():
    infos = EffectParams.params
    values = normalize_params(infos, {"color": "#ff8000", "palette": "c64"})
    assert values["color"] == "#FF8000"
    with pytest.raises(ParamError):
        normalize_params(infos, {"color": "orange"})
    with pytest.raises(ParamError):
        normalize_params(infos, {"palette": "unknown"})
    with pytest.raises(ParamError):
        normalize_params(infos, {"text": "x" * 5000})


def test_boolean_is_not_integer():
    param = Param("n", "N", "int", 1, 0, 10)
    with pytest.raises(ParamError):
        validate_value(param, True)
    assert validate_value(param, 5) == 5


def test_every_effect_has_valid_defaults():
    for effect in list_effects():
        values = effect.normalize(None)
        assert set(values) == {param.key for param in effect.params}
        assert values == default_params(effect.params)
        assert effect.type_id
        assert effect.name
        assert effect.category


def test_visible_if_references_existing_key():
    for effect in list_effects():
        keys = {param.key for param in effect.params}
        for param in effect.params:
            if param.visible_if is not None:
                assert param.visible_if[0] in keys


class EffectParams:
    params = (
        Param("level", "Уровень", "int", 3, 1, 9),
        Param("ratio", "Доля", "float", 0.5, 0.0, 1.0, 0.05),
        Param("enabled", "Вкл", "bool", True),
        Param("mode", "Режим", "choice", "a", choices=(("a", "A"), ("b", "B"))),
        Param("color", "Цвет", "color", "#000000"),
        Param("palette", "Палитра", "palette", "1bit"),
        Param("text", "Текст", "text", ""),
        Param("seed", "Зерно", "seed", 1, 0, 2_147_483_647),
    )
