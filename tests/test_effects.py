"""Effect behaviour tests: every registered effect plus algorithm-specific checks."""

from __future__ import annotations

import numpy as np
import pytest

from ditherstudio.core.color import luminance
from ditherstudio.core.effects import get_effect, list_effects
from ditherstudio.core.effects.base import RenderContext
from ditherstudio.core.effects.dither import bayer_matrix
from ditherstudio.core.image import ImageData
from ditherstudio.core.palettes import resolve_palette
from tests.conftest import assert_valid_image, make_alpha, make_gradient

ALL_EFFECTS = list_effects()
EFFECT_IDS = [effect.type_id for effect in ALL_EFFECTS]


@pytest.mark.parametrize("effect", ALL_EFFECTS, ids=EFFECT_IDS)
def test_default_effect_preserves_shape_and_range(effect):
    image = make_gradient(29, 37)
    params = effect.normalize(None)
    out = effect.apply(image, params, RenderContext())
    assert_valid_image(out, 29, 37)
    assert out.alpha is None


@pytest.mark.parametrize("effect", ALL_EFFECTS, ids=EFFECT_IDS)
def test_effect_is_deterministic(effect):
    image = make_gradient(23, 31)
    params = effect.normalize(None)
    first = effect.apply(image, params, RenderContext())
    second = effect.apply(image, params, RenderContext())
    np.testing.assert_array_equal(first.rgb, second.rgb)


@pytest.mark.parametrize("effect", ALL_EFFECTS, ids=EFFECT_IDS)
def test_one_by_one_image(effect):
    image = ImageData(np.full((1, 1, 3), 0.4, dtype=np.float32))
    out = effect.apply(image, effect.normalize(None), RenderContext())
    assert out.rgb.shape == (1, 1, 3)
    assert np.isfinite(out.rgb).all()


@pytest.mark.parametrize("effect", ALL_EFFECTS, ids=EFFECT_IDS)
def test_alpha_is_preserved(effect):
    image = make_alpha(19, 23)
    out = effect.apply(image, effect.normalize(None), RenderContext())
    assert out.alpha is not None
    np.testing.assert_array_equal(out.alpha, image.alpha)


@pytest.mark.parametrize("algorithm", [name for name in (
    "floyd_steinberg", "jarvis", "stucki", "burkes", "sierra3", "sierra2", "sierra_lite", "atkinson",
    "riemersma",
)])
def test_error_diffusion_uses_only_palette(algorithm, gradient):
    effect = get_effect("dither.error_diffusion")
    params = effect.normalize({"algorithm": algorithm, "palette": "1bit"})
    out = effect.apply(gradient, params, RenderContext())
    unique = np.unique(out.rgb)
    assert set(np.round(unique, 5)).issubset({0.0, 1.0})
    assert len(unique) <= 2


def test_riemersma_tiny_and_alpha():
    effect = get_effect("dither.error_diffusion")
    for height, width in ((1, 1), (17, 1), (1, 17), (2, 3), (29, 37)):
        image = make_alpha(height, width)
        out = effect.apply(
            image,
            effect.normalize({"algorithm": "riemersma", "palette": "1bit"}),
            RenderContext(),
        )
        assert out.size == (width, height)
        assert np.isfinite(out.rgb).all()
        np.testing.assert_array_equal(out.alpha, image.alpha)


def test_riemersma_python_reference_matches_numba():
    from ditherstudio.core.accelerate import HAS_NUMBA, _riemersma_python, riemersma

    if not HAS_NUMBA:
        pytest.skip("Numba отсутствует")
    image = make_gradient(24, 32)
    palette = resolve_palette("gameboy", source_rgb=image.rgb)
    fast, done_fast = riemersma(image.rgb, palette, queue=16)
    slow, done_slow = _riemersma_python(
        image.rgb,
        palette,
        queue=16,
        use_lab=False,
        strength=1.0,
        cancel=None,
    )
    assert done_fast and done_slow
    np.testing.assert_array_equal(fast, slow)


def test_error_diffusion_serpentine_changes_result(gradient):
    effect = get_effect("dither.error_diffusion")
    straight = effect.apply(gradient, effect.normalize({"serpentine": False}), RenderContext())
    snake = effect.apply(gradient, effect.normalize({"serpentine": True}), RenderContext())
    assert not np.array_equal(straight.rgb, snake.rgb)


def test_error_diffusion_adaptive_and_custom(gradient):
    effect = get_effect("dither.error_diffusion")
    adaptive = effect.apply(
        gradient, effect.normalize({"palette": "adaptive", "colors": 5}), RenderContext()
    )
    assert len(np.unique(adaptive.rgb.reshape(-1, 3), axis=0)) <= 5
    custom = effect.apply(
        gradient,
        effect.normalize({"palette": "custom", "custom_palette": "#000000,#FF0000"}),
        RenderContext(),
    )
    unique = np.unique(custom.rgb.reshape(-1, 3), axis=0)
    assert len(unique) <= 2
    assert any(row[0] > 0.9 and row[1] < 0.1 for row in unique)


def test_bayer_matrices():
    for size in (2, 4, 8, 16):
        matrix = bayer_matrix(size)
        assert matrix.shape == (size, size)
        assert len(np.unique(matrix)) == size * size
        assert float(matrix.min()) >= -0.5
        assert float(matrix.max()) < 0.5
    with pytest.raises(ValueError):
        bayer_matrix(3)


def test_ordered_uses_palette(gradient):
    effect = get_effect("dither.ordered")
    for size in (2, 4, 8, 16):
        out = effect.apply(gradient, effect.normalize({"matrix": size, "palette": "gray4"}), RenderContext())
        unique = np.unique(out.rgb.reshape(-1, 3), axis=0)
        assert len(unique) <= 4


def test_threshold_is_binary_and_soft(gradient):
    effect = get_effect("dither.threshold")
    hard = effect.apply(gradient, effect.normalize({"softness": 0.0}), RenderContext())
    unique = np.unique(hard.rgb)
    assert set(np.round(unique, 5)).issubset({0.0, 1.0})
    soft = effect.apply(gradient, effect.normalize({"softness": 0.3}), RenderContext())
    assert len(np.unique(soft.rgb)) > 2


def test_am_halftone_tone_reproduction():
    effect = get_effect("halftone.am")
    params = effect.normalize(
        {
            "cell": 8.0,
            "samples": 1,
            "dot_gain": 0.0,
            "ink": "#000000",
            "paper": "#FFFFFF",
            "shape": "round",
        }
    )
    for tone in (0.25, 0.5, 0.75):
        image = ImageData(np.full((128, 128, 3), 1.0 - tone, dtype=np.float32))
        out = effect.apply(image, params, RenderContext())
        coverage = 1.0 - float(out.rgb.mean())
        assert coverage == pytest.approx(tone, abs=0.015)
        unique = np.unique(out.rgb)
        assert set(np.round(unique, 4)).issubset({0.0, 1.0})


def test_am_halftone_angle_and_shape_change_pattern(gradient):
    effect = get_effect("halftone.am")
    base = effect.apply(gradient, effect.normalize({"samples": 1}), RenderContext())
    angled = effect.apply(gradient, effect.normalize({"samples": 1, "angle": 15.0}), RenderContext())
    line = effect.apply(gradient, effect.normalize({"samples": 1, "shape": "line"}), RenderContext())
    assert not np.array_equal(base.rgb, angled.rgb)
    assert not np.array_equal(base.rgb, line.rgb)


def test_am_antialiasing_adds_intermediate_values(gradient):
    effect = get_effect("halftone.am")
    hard = effect.apply(gradient, effect.normalize({"samples": 1}), RenderContext())
    smooth = effect.apply(gradient, effect.normalize({"samples": 2}), RenderContext())
    assert len(np.unique(smooth.rgb)) > len(np.unique(hard.rgb))


def test_cmyk_halftone_produces_colour(photo):
    effect = get_effect("halftone.cmyk")
    out = effect.apply(photo, effect.normalize({"samples": 2}), RenderContext())
    unique = np.unique(out.rgb.reshape(-1, 3), axis=0)
    assert len(unique) > 16
    assert np.isfinite(out.rgb).all()
    assert out.rgb.min() >= 0.0 and out.rgb.max() <= 1.0


def test_fm_halftone_is_binary(gradient):
    effect = get_effect("halftone.fm")
    out = effect.apply(
        gradient,
        effect.normalize({"ink": "#000000", "paper": "#FFFFFF", "dot_gain": 0.0}),
        RenderContext(),
    )
    unique = np.unique(out.rgb)
    assert set(np.round(unique, 5)).issubset({0.0, 1.0})


def test_scanlines_pattern_and_period():
    image = ImageData(np.full((32, 4, 3), 0.5, dtype=np.float32))
    effect = get_effect("retro.scanlines")
    params = effect.normalize(
        {"spacing": 4.0, "thickness": 0.5, "opacity": 1.0, "softness": 0.0, "phase": 0.0}
    )
    out = effect.apply(image, params, RenderContext())
    rows = out.rgb[:, 0, 0]
    assert rows[0] == pytest.approx(0.0)
    assert rows[2] == pytest.approx(0.5)
    assert rows[4] == pytest.approx(0.0)
    assert rows[6] == pytest.approx(0.5)


def test_pixelate_blocks():
    image = make_gradient(64, 64)
    effect = get_effect("retro.pixelate")
    out = effect.apply(image, effect.normalize({"block": 8, "mode": "average"}), RenderContext())
    block = out.rgb[8:16, 8:16]
    assert np.allclose(block, block[0, 0])


def test_posterize_levels(gradient):
    effect = get_effect("retro.posterize")
    out = effect.apply(gradient, effect.normalize({"levels": 4, "dither": 0.0}), RenderContext())
    values = np.unique(np.round(out.rgb * 3))
    assert set(values.tolist()).issubset({0.0, 1.0, 2.0, 3.0})


def test_duotone_endpoints():
    image = ImageData(np.array([[[0, 0, 0], [1, 1, 1]]], dtype=np.float32))
    effect = get_effect("retro.duotone")
    out = effect.apply(
        image,
        effect.normalize({"shadow": "#102030", "highlight": "#F0E0C0", "contrast": 1.0, "gamma": 1.0}),
        RenderContext(),
    )
    assert out.rgb[0, 0, 0] == pytest.approx(0x10 / 255, abs=2 / 255)
    assert out.rgb[0, 1, 0] == pytest.approx(0xF0 / 255, abs=2 / 255)


def test_grayscale_channels_equal(gradient):
    effect = get_effect("color.grayscale")
    out = effect.apply(gradient, effect.normalize(None), RenderContext())
    np.testing.assert_allclose(out.rgb[:, :, 0], out.rgb[:, :, 1])
    np.testing.assert_allclose(out.rgb[:, :, 1], out.rgb[:, :, 2])


def test_tone_exposure_brightens(gradient):
    effect = get_effect("color.tone")
    base = effect.apply(gradient, effect.normalize({"exposure": 0.0}), RenderContext())
    bright = effect.apply(gradient, effect.normalize({"exposure": 1.0}), RenderContext())
    assert float(bright.rgb.mean()) > float(base.rgb.mean())


def test_palette_map_limits_colours(gradient):
    effect = get_effect("color.palette")
    out = effect.apply(gradient, effect.normalize({"palette": "cga"}), RenderContext())
    unique = np.unique(out.rgb.reshape(-1, 3), axis=0)
    assert len(unique) <= 16


def test_chromatic_shift_moves_red_channel():
    image = ImageData(np.zeros((8, 40, 3), dtype=np.float32))
    image.rgb[:, 20:, 0] = 1.0
    image.rgb[:, :, 1] = 0.4
    effect = get_effect("retro.chromatic")
    out = effect.apply(image, effect.normalize({"mode": "shift", "offset": 5, "angle": 0.0}), RenderContext())
    assert out.rgb[0, 20, 0] < 0.1
    assert out.rgb[0, 25, 0] == pytest.approx(1.0)


def test_crt_curvature_darkens_corners():
    image = ImageData(np.full((64, 64, 3), 0.8, dtype=np.float32))
    effect = get_effect("retro.crt")
    out = effect.apply(image, effect.normalize({"curvature": 1.0, "bloom": 0.0, "vignette": 0.0}), RenderContext())
    assert out.rgb[0, 0, 0] < 0.05
    assert out.rgb[32, 32, 0] > 0.5


def test_vhs_is_deterministic_and_changes(photo):
    effect = get_effect("retro.vhs")
    params = effect.normalize({"seed": 11})
    first = effect.apply(photo, params, RenderContext())
    second = effect.apply(photo, params, RenderContext())
    np.testing.assert_array_equal(first.rgb, second.rgb)
    assert not np.array_equal(first.rgb, photo.rgb)


def test_slice_glitch_wraps():
    image = ImageData(np.tile(np.arange(64, dtype=np.float32)[None, :, None] / 63, (16, 1, 3)))
    effect = get_effect("glitch.slice")
    params = effect.normalize({"count": 3, "thickness": 8, "offset": 10, "wrap": True, "seed": 5})
    out = effect.apply(image, params, RenderContext())
    assert not np.array_equal(out.rgb, image.rgb)


def test_block_displace_changes(photo):
    effect = get_effect("glitch.block_displace")
    out = effect.apply(photo, effect.normalize({"count": 5, "block_size": 32, "seed": 9}), RenderContext())
    assert not np.array_equal(out.rgb, photo.rgb)


def test_pixel_sort_preserves_row_multiset():
    image = make_gradient(17, 32)
    effect = get_effect("glitch.pixel_sort")
    params = effect.normalize(
        {"direction": "horizontal", "low": 0.0, "high": 1.0, "max_length": 64, "reverse": False}
    )
    out = effect.apply(image, params, RenderContext())
    for row in range(image.height):
        np.testing.assert_allclose(
            np.sort(out.rgb[row, :, 0]), np.sort(image.rgb[row, :, 0]), atol=1e-6
        )
    keys = luminance(out.rgb[0])
    assert np.all(np.diff(keys) >= -1e-6)


def test_noise_monochrome_keeps_channel_differences():
    image = ImageData(np.full((16, 16, 3), 0.5, dtype=np.float32))
    effect = get_effect("glitch.noise")
    out = effect.apply(image, effect.normalize({"monochrome": True, "amount": 0.1}), RenderContext())
    np.testing.assert_allclose(out.rgb[:, :, 0] - out.rgb[:, :, 1], 0.0, atol=1e-6)


def test_jpeg_damage_runs_and_changes(photo):
    effect = get_effect("glitch.jpeg")
    params = effect.normalize({"quality": 40, "corruption": 0.01, "seed": 8})
    first = effect.apply(photo, params, RenderContext())
    second = effect.apply(photo, params, RenderContext())
    np.testing.assert_array_equal(first.rgb, second.rgb)
    assert first.rgb.shape == photo.rgb.shape


def test_repeated_application_is_valid(photo):
    effect = get_effect("dither.ordered")
    params = effect.normalize({"palette": "gameboy"})
    first = effect.apply(photo, params, RenderContext())
    second = effect.apply(first, params, RenderContext())
    assert_valid_image(second, photo.height, photo.width)


def test_spatial_parameters_scale_with_image_size():
    from ditherstudio.core.effects._utils import px, size_unit

    assert size_unit(1000, 500) == pytest.approx(1.0)
    assert size_unit(2000, 1000) == pytest.approx(2.0)
    assert px(10, 1000, 500) == pytest.approx(10.0)
    assert px(10, 2000, 1000) == pytest.approx(20.0)
    assert px(0.1, 100, 100, minimum=2.0) == pytest.approx(2.0)


def test_am_coverage_is_size_independent():
    effect = get_effect("halftone.am")
    params = effect.normalize({"cell": 10.0, "samples": 1, "dot_gain": 0.0})
    for size in (128, 512):
        image = ImageData(np.full((size, size, 3), 0.5, dtype=np.float32))
        out = effect.apply(image, params, RenderContext())
        coverage = 1.0 - float(out.rgb.mean())
        assert coverage == pytest.approx(0.5, abs=0.02)


def test_cmyk_gcr_and_ink_limit_change_output():
    effect = get_effect("halftone.cmyk")
    photo = ImageData(np.full((64, 64, 3), 0.5, dtype=np.float32))
    neutral = effect.apply(photo, effect.normalize({"samples": 1, "black": 1.0}), RenderContext())
    assert np.isfinite(neutral.rgb).all()
    # A neutral input must stay neutral after GCR separations.
    spread = neutral.rgb.max(axis=2) - neutral.rgb.min(axis=2)
    assert float(spread.mean()) < 0.03
    cmy = effect.apply(photo, effect.normalize({"samples": 1, "black": 0.0}), RenderContext())
    assert not np.array_equal(cmy.rgb, neutral.rgb)
    red = ImageData(np.tile(np.array([1.0, 0.0, 0.0], dtype=np.float32), (32, 32, 1)))
    low_limit = effect.apply(
        red, effect.normalize({"samples": 1, "black": 0.0, "ink_limit": 100.0}), RenderContext()
    )
    high_limit = effect.apply(
        red, effect.normalize({"samples": 1, "black": 0.0, "ink_limit": 300.0}), RenderContext()
    )
    assert float(low_limit.rgb.mean()) > float(high_limit.rgb.mean())


def test_riso_keeps_paper_white_and_prints_black():
    effect = get_effect("halftone.riso")
    params = effect.normalize(
        {"grain": 0.0, "paper": "#F5EFE2", "dot_gain": 0.0, "second_density": 1.0}
    )
    white = ImageData(np.ones((64, 64, 3), dtype=np.float32))
    paper = effect.apply(white, params, RenderContext())
    np.testing.assert_allclose(
        paper.rgb[0, 0], np.array([0.9608, 0.9373, 0.8863], dtype=np.float32), atol=0.01
    )
    black = ImageData(np.zeros((64, 64, 3), dtype=np.float32))
    ink = effect.apply(black, params, RenderContext())
    assert float(ink.rgb.mean()) < 0.2
    assert float(ink.rgb.mean()) < float(paper.rgb.mean())


def test_riso_is_deterministic_and_bounded(photo):
    effect = get_effect("halftone.riso")
    params = effect.normalize({"cell": 8.0, "grain": 0.3, "misregistration": 2.0})
    first = effect.apply(photo, params, RenderContext())
    second = effect.apply(photo, params, RenderContext())
    np.testing.assert_array_equal(first.rgb, second.rgb)
    assert_valid_image(first, photo.height, photo.width)


def test_lcd_quantizes_to_dmg_palette():
    effect = get_effect("retro.lcd")
    params = effect.normalize({"block": 4.0, "grid": 0.0, "ghost": 0.0, "glow": 0.0})
    gradient = np.repeat(
        np.linspace(0.0, 1.0, 64, dtype=np.float32)[None, :, None], 64, axis=0
    ).repeat(3, axis=2)
    image = ImageData(gradient)
    out = effect.apply(image, params, RenderContext())
    unique = np.unique(np.round(out.rgb.reshape(-1, 3), 3), axis=0)
    assert len(unique) <= 4
    palette = {tuple(row) for row in np.round(effect._DMG, 3)}
    assert {tuple(row) for row in unique}.issubset(palette)


def test_lcd_deterministic_and_bounded(photo):
    effect = get_effect("retro.lcd")
    params = effect.normalize({"block": 6.0, "grid": 0.3, "ghost": 0.2, "glow": 0.4})
    first = effect.apply(photo, params, RenderContext())
    second = effect.apply(photo, params, RenderContext())
    np.testing.assert_array_equal(first.rgb, second.rgb)
    assert_valid_image(first, photo.height, photo.width)


def test_vhs_head_switch_band_is_noisier(photo):
    effect = get_effect("retro.vhs")
    params = effect.normalize({"jitter": 0.0, "chroma_bleed": 0.0, "tracking": 0.0, "noise": 0.0, "dropout": 1.0, "seed": 5})
    out = effect.apply(photo, params, RenderContext())
    base = float(np.abs(out.rgb - photo.rgb).mean())
    assert base > 0.0
    quiet = effect.apply(
        photo,
        effect.normalize({"jitter": 0.0, "chroma_bleed": 0.0, "tracking": 0.0, "noise": 0.0, "dropout": 0.0, "seed": 5}),
        RenderContext(),
    )
    assert float(np.abs(out.rgb - quiet.rgb).mean()) > 0.0002
    assert float(np.abs(out.rgb - quiet.rgb).max()) > 0.05


def test_datamosh_is_deterministic_and_moves_blocks(photo):
    effect = get_effect("glitch.datamosh")
    params = effect.normalize({"block": 24.0, "intensity": 1.0, "smear": 0.6, "seed": 9})
    first = effect.apply(photo, params, RenderContext())
    second = effect.apply(photo, params, RenderContext())
    np.testing.assert_array_equal(first.rgb, second.rgb)
    assert_valid_image(first, photo.height, photo.width)
    assert float(np.abs(first.rgb - photo.rgb).mean()) > 0.01
    quiet = effect.apply(photo, effect.normalize({"intensity": 0.0, "smear": 0.0}), RenderContext())
    assert float(np.abs(first.rgb - quiet.rgb).mean()) > 0.005


def test_datamosh_vertical_direction(photo):
    effect = get_effect("glitch.datamosh")
    out = effect.apply(
        photo,
        effect.normalize({"direction": "vertical", "block": 30.0, "seed": 2}),
        RenderContext(),
    )
    assert_valid_image(out, photo.height, photo.width)
