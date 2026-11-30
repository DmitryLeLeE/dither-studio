"""Объединённая маска: одна маска из нескольких областей (один эффект на все).

Веб-версия собирает такие маски кнопкой «Объединить», а рендер обеих версий
понимает shape="group": альфа — максимум по частям, поэтому пересечения не
складываются и эффект не применяется дважды.
"""

from __future__ import annotations

import numpy as np
import pytest

from ditherstudio.core.mask import StepMask


def rect(x: float, y: float = 0.0, w: float = 0.3, h: float = 1.0) -> StepMask:
    return StepMask(shape="rect", x=x, y=y, w=w, h=h, feather=0.0, invert=False)


def test_group_alpha_is_max_of_parts() -> None:
    left = rect(0.0)
    right = rect(0.7)
    group = StepMask(shape="group", parts=[left, right])
    width, height = 24, 12
    union = group.alpha(width, height)
    a = left.alpha(width, height)
    b = right.alpha(width, height)
    assert union.shape == (height, width)
    assert np.array_equal(union, np.maximum(a, b))
    assert union.max() <= 1.0
    # Между областями эффект не действует.
    assert union[6, 12] == 0.0


def test_group_invert_flips_whole_union() -> None:
    group = StepMask(shape="group", parts=[rect(0.0), rect(0.7)], invert=True)
    plain = StepMask(shape="group", parts=[rect(0.0), rect(0.7)])
    width, height = 20, 10
    np.testing.assert_allclose(group.alpha(width, height), 1.0 - plain.alpha(width, height))


def test_group_parts_keep_their_own_invert_and_feather() -> None:
    inverted_part = StepMask(shape="rect", x=0.0, y=0.0, w=0.5, h=1.0, feather=0.0, invert=True)
    group = StepMask(shape="group", parts=[inverted_part, rect(0.7)])
    alpha = group.alpha(20, 10)
    # Инвертированная часть покрывает всё, кроме своей половины.
    assert alpha[5, 18] > 0.0
    assert alpha[5, 2] == 0.0


def test_group_roundtrip_preserves_parts_and_box() -> None:
    group = StepMask(shape="group", parts=[rect(0.1, 0.2), rect(0.6, 0.5)])
    data = group.to_dict()
    assert data["shape"] == "group"
    assert len(data["parts"]) == 2
    assert data["parts"][0]["shape"] == "rect"
    restored = StepMask.from_dict(data)
    assert restored is not None
    assert restored.shape == "group"
    assert len(restored.parts) == 2
    assert restored.x == pytest.approx(0.1, abs=1e-6)
    assert restored.y == pytest.approx(0.2, abs=1e-6)
    assert restored.w == pytest.approx(0.8, abs=1e-6)


def test_group_without_parts_degrades_to_rect() -> None:
    mask = StepMask(shape="group", parts=[], x=0.2, y=0.3, w=0.4, h=0.5)
    assert mask.shape == "rect"
    assert mask.parts == []


def test_unknown_mask_fields_still_rejected() -> None:
    with pytest.raises(ValueError):
        StepMask.from_dict({"shape": "rect", "x": 0.1, "y": 0.1, "w": 0.2, "h": 0.2, "blob": 1})


def test_copy_of_group_does_not_share_parts() -> None:
    group = StepMask(shape="group", parts=[rect(0.1), rect(0.6)])
    clone = group.copy()
    clone.parts[0].x = 0.9
    assert group.parts[0].x == pytest.approx(0.1)
