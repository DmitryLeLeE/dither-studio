"""Design tokens, contrast and stylesheet invariants."""

from __future__ import annotations

import pytest

from ditherstudio.gui.theme import (
    COLORS,
    CONTRAST_PAIRS,
    THEMES,
    contrast_failures,
    contrast_ratio,
    relative_luminance,
    stylesheet,
)


def test_every_theme_has_the_full_token_set() -> None:
    required = {
        "bg",
        "surface",
        "surface_2",
        "surface_3",
        "line",
        "line_soft",
        "text",
        "muted",
        "faint",
        "accent",
        "accent_hover",
        "accent_soft",
        "on_accent",
        "danger",
        "warning",
        "success",
        "focus",
        "canvas",
        "surface_elevated",
        "surface_overlay",
        "border",
        "border_soft",
        "text_primary",
        "text_secondary",
        "text_muted",
        "selection",
        "error",
    }
    for name, tokens in THEMES.items():
        missing = required - set(tokens)
        assert not missing, f"{name}: missing tokens {sorted(missing)}"
        for key in required:
            assert tokens[key].startswith("#") and len(tokens[key]) == 7, (name, key)


def test_semantic_aliases_point_at_legacy_tokens() -> None:
    assert set(THEMES) == {"pink"}, "тёмная и кремовая темы должны быть удалены"
    assert COLORS["text_primary"] == COLORS["text"]
    assert COLORS["border"] == COLORS["line"]
    assert COLORS["error"] == COLORS["danger"]
    assert COLORS["selection"] == COLORS["accent_soft"]


@pytest.mark.parametrize("theme", sorted(THEMES))
def test_contrast_meets_wcag_aa(theme: str) -> None:
    failures = contrast_failures(theme)
    detail = ", ".join(f"{fg}/{bg}={ratio:.2f}<{minimum}" for fg, bg, ratio, minimum in failures)
    assert not failures, f"{theme}: {detail}"


def test_contrast_helper_matches_known_values() -> None:
    # Black on white is the maximum possible contrast.
    assert contrast_ratio("#000000", "#FFFFFF") == pytest.approx(21.0, abs=0.01)
    assert contrast_ratio("#FFFFFF", "#FFFFFF") == pytest.approx(1.0)
    assert relative_luminance("#FFFFFF") == pytest.approx(1.0)


def test_contrast_pairs_cover_muted_and_faint_text() -> None:
    pairs = {(fg, bg) for fg, bg, _minimum in CONTRAST_PAIRS}
    assert ("faint", "bg") in pairs
    assert ("muted", "surface_2") in pairs


@pytest.mark.parametrize("theme", sorted(THEMES))
def test_stylesheet_uses_theme_assets_and_pixel_typography(theme: str) -> None:
    qss = stylesheet(THEMES[theme])
    assert f"arrow_down_{theme}.png" in qss
    assert f"check_{theme}.png" in qss
    assert "__ARROW" not in qss
    assert "font-size: 14px" in qss
    # Point sizes were the source of the "too small on 125 % scaling" problem.
    assert "font-size: 9.5pt" not in qss
