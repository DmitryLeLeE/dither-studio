"""Colour science, palette matching, adaptive palettes and blue noise."""

from __future__ import annotations

import numpy as np
import pytest

from ditherstudio.core.bluenoise import load_blue_noise, tile_noise
from ditherstudio.core.color import (
    color_to_hex,
    linear_to_srgb,
    luminance,
    map_to_palette,
    median_cut_palette,
    nearest_palette_index,
    oklab_to_rgb,
    parse_hex_color,
    parse_hex_palette,
    rgb_to_oklab,
    srgb_to_linear,
)
from ditherstudio.core.palettes import PALETTES, PALETTE_CHOICES, get_palette, resolve_palette
from ditherstudio.core.errors import ParamError


def test_srgb_linear_roundtrip():
    values = np.linspace(0, 1, 101, dtype=np.float32)
    np.testing.assert_allclose(linear_to_srgb(srgb_to_linear(values)), values, atol=1e-5)
    assert srgb_to_linear(0.0) == pytest.approx(0.0)
    assert srgb_to_linear(1.0) == pytest.approx(1.0)


def test_oklab_roundtrip():
    rng = np.random.default_rng(1)
    rgb = rng.random((100, 3), dtype=np.float32)
    np.testing.assert_allclose(oklab_to_rgb(rgb_to_oklab(rgb)), rgb, atol=2e-3)
    white = rgb_to_oklab(np.ones((1, 3), dtype=np.float32))[0]
    assert white[0] == pytest.approx(1.0, abs=1e-4)
    assert abs(float(white[1])) < 1e-4
    assert abs(float(white[2])) < 1e-4


def test_hex_parsing():
    assert parse_hex_color("#000000") == pytest.approx((0.0, 0.0, 0.0))
    assert parse_hex_color("fff") == pytest.approx((1.0, 1.0, 1.0))
    assert parse_hex_color("#FF8000") == pytest.approx((1.0, 128 / 255, 0.0))
    assert color_to_hex((1.0, 0.5, 0.0)) == "#FF8000"
    with pytest.raises(ValueError):
        parse_hex_color("#12")
    with pytest.raises(ValueError):
        parse_hex_palette("")


def test_hex_palette():
    palette = parse_hex_palette("#000, #fff\n#FF0000")
    assert palette.shape == (3, 3)
    np.testing.assert_allclose(palette[1], [1, 1, 1])


def test_luminance():
    assert luminance(np.array([[[1.0, 1.0, 1.0]]]))[0, 0] == pytest.approx(1.0)
    assert luminance(np.array([[[0.0, 0.0, 0.0]]]))[0, 0] == 0.0
    assert luminance(np.array([[[1.0, 0.0, 0.0]]]))[0, 0] == pytest.approx(0.2126)


def test_nearest_palette_rgb_and_oklab():
    palette = get_palette("1bit")
    pixels = np.array([[[0.1, 0.1, 0.1], [0.9, 0.9, 0.9]]], dtype=np.float32)
    indices = nearest_palette_index(pixels, palette, space="rgb")
    assert indices.tolist() == [[0, 1]]
    indices_lab = nearest_palette_index(pixels, palette, space="oklab")
    assert indices_lab.tolist() == [[0, 1]]
    mapped = map_to_palette(pixels, palette)
    np.testing.assert_allclose(mapped, [[[0, 0, 0], [1, 1, 1]]])


def test_median_cut_two_clusters():
    rng = np.random.default_rng(2)
    dark = rng.normal(0.1, 0.01, (1000, 3))
    light = rng.normal(0.9, 0.01, (1000, 3))
    rgb = np.clip(np.concatenate([dark, light]), 0, 1).reshape(40, 50, 3).astype(np.float32)
    palette = median_cut_palette(rgb, 2, seed=4)
    assert palette.shape[0] == 2
    lum = np.sort(luminance(palette))
    assert lum[0] < 0.2
    assert lum[1] > 0.8
    again = median_cut_palette(rgb, 2, seed=4)
    np.testing.assert_allclose(palette, again)


def test_median_cut_color_count_and_range():
    rng = np.random.default_rng(3)
    rgb = rng.random((80, 80, 3), dtype=np.float32)
    palette = median_cut_palette(rgb, 12)
    assert 2 <= palette.shape[0] <= 12
    assert float(palette.min()) >= 0.0
    assert float(palette.max()) <= 1.0
    with pytest.raises(ValueError):
        median_cut_palette(rgb, 1)
    with pytest.raises(ValueError):
        median_cut_palette(rgb, 257)


def test_all_builtin_palettes_valid():
    assert "1bit" in PALETTES
    assert get_palette("1bit").shape == (2, 3)
    for key, info in PALETTES.items():
        palette = info.array()
        assert palette.shape[0] == len(info.colors)
        assert palette.shape[1] == 3
        assert float(palette.min()) >= 0.0 and float(palette.max()) <= 1.0
        assert len({tuple(row) for row in palette}) == palette.shape[0], key
    assert PALETTE_CHOICES[-2][0] == "adaptive"
    assert PALETTE_CHOICES[-1][0] == "custom"


def test_resolve_palette_paths():
    source = np.full((8, 8, 3), 0.5, dtype=np.float32)
    assert resolve_palette("gameboy", source_rgb=source).shape == (4, 3)
    custom = resolve_palette("custom", custom="#000000,#FFFFFF", source_rgb=source)
    assert custom.shape == (2, 3)
    adaptive = resolve_palette("adaptive", colors=5, source_rgb=source)
    assert adaptive.shape[0] <= 5
    with pytest.raises(ParamError):
        resolve_palette("nope", source_rgb=source)
    with pytest.raises(ParamError):
        resolve_palette("custom", custom="zz", source_rgb=source)


def test_blue_noise_spectrum_and_tiling():
    mask = load_blue_noise()
    assert mask.shape == (256, 256)
    assert 0.0 <= float(mask.min()) <= float(mask.max()) <= 1.0
    tiled = tile_noise(mask, 300, 400)
    assert tiled.shape == (300, 400)
    np.testing.assert_allclose(tiled[:256, :256], mask)
    # Low-frequency energy must be far below white noise.
    def low_energy(values: np.ndarray) -> float:
        spectrum = np.abs(np.fft.fftshift(np.fft.fft2(values - values.mean()))) ** 2
        yy, xx = np.mgrid[0 : values.shape[0], 0 : values.shape[1]]
        cy, cx = (np.array(values.shape) - 1) / 2
        radius = np.sqrt(
            ((yy - cy) / values.shape[0]) ** 2 + ((xx - cx) / values.shape[1]) ** 2
        )
        return float(spectrum[radius < 0.1].mean())

    white = np.random.default_rng(7).random(mask.shape).astype(np.float32)
    assert low_energy(mask) < low_energy(white) * 0.5
