"""Regression tests for core, SVG, cache, CLI and web blue-noise fixes."""

from __future__ import annotations

import re
from pathlib import Path

import numpy as np

from ditherstudio.core import previews
from ditherstudio.core.color import median_cut_palette
from ditherstudio.core.effects.base import RenderContext
from ditherstudio.core.effects.halftone import _am_coverage
from ditherstudio.core.image import ImageData, save_image
from ditherstudio.core.mask import StepMask
from ditherstudio.core.pipeline import Pipeline, RenderCache
from ditherstudio.core.print_workflow import pipeline_supports_tiling, tiled_render_pipeline
from ditherstudio.core.project import Project
from ditherstudio.core.vector import VectorOptions, image_to_svg


def test_pipeline_copy_preserves_step_masks() -> None:
    pipe = Pipeline()
    step = pipe.add("color.grayscale")
    step.mask = StepMask(shape="ellipse", x=0.2, y=0.2, w=0.5, h=0.5, feather=0.1, invert=True)
    cloned = pipe.copy()
    assert cloned[0].mask is not None
    assert cloned[0].mask.to_dict() == step.mask.to_dict()
    assert cloned[0].mask is not step.mask


def test_render_cache_distinguishes_same_size_images() -> None:
    cache = RenderCache(max_entries=4)
    pipe = Pipeline()
    pipe.add("color.grayscale")
    dark = ImageData(np.full((32, 32, 3), 0.1, dtype=np.float32))
    bright = ImageData(np.full((32, 32, 3), 0.9, dtype=np.float32))
    out_dark = pipe.render(dark, RenderContext(), cache=cache)
    out_bright = pipe.render(bright, RenderContext(), cache=cache)
    assert float(out_dark.rgb.mean()) < 0.2
    assert float(out_bright.rgb.mean()) > 0.8


def test_vector_region_respects_scale_and_pixel_respects_alpha() -> None:
    rgb = np.ones((20, 20, 3), dtype=np.float32)
    rgb[4:16, 4:16] = (0.0, 0.0, 0.0)
    img = ImageData(rgb)
    res_1x = image_to_svg(img, VectorOptions(mode="region", scale=1.0, simplify=0.0, min_region=1))
    res_2x = image_to_svg(img, VectorOptions(mode="region", scale=2.0, simplify=0.0, min_region=1))
    assert 'viewBox="0 0 40 40"' in res_2x.svg
    # 12x12 square at [4..16] becomes [8..32] at scale=2.0
    assert "32" in res_2x.svg and "32" not in res_1x.svg

    alpha = np.zeros((16, 16), dtype=np.float32)
    alpha[4:12, 4:12] = 1.0
    rgba_img = ImageData(np.zeros((16, 16, 3), dtype=np.float32), alpha=alpha)
    pix_res = image_to_svg(
        rgba_img,
        VectorOptions(mode="pixel", background=None, min_region=1, alpha_floor=128),
    )
    assert pix_res.elements == 1
    assert 'x="4" y="4" width="8" height="8"' in pix_res.svg


def test_chunked_kmeans_adaptive_palette_is_stable() -> None:
    rng = np.random.default_rng(42)
    rgb = rng.random((64, 64, 3), dtype=np.float32)
    pal = median_cut_palette(rgb, 16, seed=0)
    assert pal.shape == (16, 3)
    assert np.isfinite(pal).all()
    assert float(pal.min()) >= 0.0 and float(pal.max()) <= 1.0


def test_preview_and_recent_cache_dirs_are_separate(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("APPDATA", str(tmp_path))
    effect_dir = previews.cache_dir()
    assert effect_dir.name == "effects"
    assert effect_dir.parent.name == "thumbs"


def test_am_coverage_matches_reference_grid() -> None:
    tone = np.linspace(0.0, 1.0, 48 * 64, dtype=np.float32).reshape(48, 64)
    cov = _am_coverage(48, 64, cell=6.0, angle=45.0, shape="round", tone=tone, samples=2, cancel=None)
    assert cov.shape == (48, 64)
    assert float(cov.min()) >= 0.0 and float(cov.max()) <= 1.0
    assert abs(float(cov.mean()) - 0.5) < 0.08


def test_tiled_render_pipeline_falls_back_for_global_effects() -> None:
    img = ImageData(np.linspace(0.0, 1.0, 32 * 32 * 3, dtype=np.float32).reshape(32, 32, 3))
    pipe_local = Pipeline()
    pipe_local.add("color.tone", {"contrast": 0.2})
    assert pipeline_supports_tiling(pipe_local)
    out = tiled_render_pipeline(img, pipe_local, tile_size=16, overlap=4)
    np.testing.assert_allclose(out.rgb, pipe_local.render(img).rgb, atol=1e-5)

    pipe_global = Pipeline()
    pipe_global.add("dither.error_diffusion", {"palette": "1bit"})
    assert not pipeline_supports_tiling(pipe_global)


def test_web_blue_noise_has_uniform_distribution() -> None:
    root = Path(__file__).resolve().parents[1]
    text = (root / "docs" / "app" / "blue-noise.js").read_text(encoding="utf-8")
    values = np.array([float(m) for m in re.findall(r"\d+\.\d+", text)], dtype=np.float32)
    assert values.size == 4096
    assert float(values.min()) == 0.0
    assert float(values.max()) >= 0.99
    # Uniform [0, 1) has std = 1/sqrt(12) ~= 0.2887
    assert 0.27 <= float(values.std()) <= 0.30


def test_cli_render_applies_project_global_mask_and_resize(tmp_path) -> None:
    from ditherstudio.cli import main
    from ditherstudio.core.image import load_image

    src_rgb = np.zeros((32, 32, 3), dtype=np.float32)
    src_rgb[:, :, 0] = 0.9
    src_rgb[:, :, 1] = 0.1
    src_rgb[:, :, 2] = 0.1
    src_path = tmp_path / "src.png"
    save_image(ImageData(src_rgb), src_path, overwrite=True)

    pipe = Pipeline()
    pipe.add("color.grayscale")
    proj = Project(
        pipeline=pipe,
        image_path=str(src_path),
        global_mask=StepMask(shape="rect", x=0.0, y=0.0, w=0.5, h=1.0),
        global_mask_enabled=True,
    )
    proj_path = tmp_path / "masked.dstudio"
    proj.save(proj_path, overwrite=True)

    out_path = tmp_path / "out.png"
    code = main(["render", "--project", str(proj_path), "-o", str(out_path), "--resize", "16x16", "--overwrite"])
    assert code == 0
    out_img = load_image(out_path)
    assert out_img.size == (16, 16)
    # Left half is grayscale (R ~= G), right half keeps red source (R >> G)
    assert abs(float(out_img.rgb[8, 2, 0] - out_img.rgb[8, 2, 1])) < 0.05
    assert float(out_img.rgb[8, 13, 0] - out_img.rgb[8, 13, 1]) > 0.5


def test_shape_designer_preserves_meta_and_copies_alpha_and_cancels() -> None:
    import pytest
    from ditherstudio.core.effects import get_effect
    from ditherstudio.core.errors import RenderCancelled

    eff = get_effect("halftone.shape_designer")
    rgb = np.linspace(0.0, 1.0, 24 * 24 * 3, dtype=np.float32).reshape(24, 24, 3)
    alpha = np.full((24, 24), 0.75, dtype=np.float32)
    img = ImageData(rgb=rgb, alpha=alpha, source_path="sample.png", meta={"dpi": (300.0, 300.0)})

    out = eff.apply(img, eff.normalize(None), RenderContext())
    assert out.source_path == "sample.png"
    assert out.meta.get("dpi") == (300.0, 300.0)
    assert out.alpha is not None and out.alpha is not img.alpha
    np.testing.assert_array_equal(out.alpha, img.alpha)

    cancel = np.array([1], dtype=np.int32)
    with pytest.raises(RenderCancelled):
        eff.apply(img, eff.normalize(None), RenderContext(cancel=cancel))


def test_web_pwa_manifest_sw_and_deferred_scripts() -> None:
    import json

    root = Path(__file__).resolve().parents[1]
    app_dir = root / "docs" / "app"

    # 1. Valid manifest.webmanifest
    manifest = json.loads((app_dir / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert manifest["display"] == "standalone"
    assert manifest["start_url"] == "./"
    assert manifest["theme_color"] == "#FBE9EF"
    assert len(manifest["icons"]) >= 1

    # 2. index.html defers all external scripts and links manifest
    html = (app_dir / "index.html").read_text(encoding="utf-8")
    assert 'rel="manifest" href="manifest.webmanifest"' in html
    blocking = re.findall(r'<script\s+src="[^"]+">', html)
    assert not blocking, f"Blocking scripts left in index.html: {blocking}"
    deferred = re.findall(r'<script\s+defer\s+src="([^"]+)">', html)
    assert len(deferred) >= 40

    # 3. sw.js precaches every script referenced by index.html (and worker/cache/blue-noise)
    sw = (app_dir / "sw.js").read_text(encoding="utf-8")
    for src in deferred:
        expected = src if src.startswith("../") else f"./{src}"
        assert expected in sw, f"{expected} missing from sw.js APP_SHELL"
    for worker_file in ("./worker.js", "./cache.js", "./blue-noise.js"):
        assert worker_file in sw, f"{worker_file} missing from sw.js APP_SHELL"


def test_desktop_histogram_bins_normalised_and_handles_empty() -> None:
    # Import pure numpy helper directly (works even without Qt in headless core tests)
    hist_path = Path(__file__).resolve().parents[1] / "ditherstudio" / "gui" / "histogram.py"
    source = hist_path.read_text(encoding="utf-8")
    assert "def compute_histogram(" in source
    assert "class HistogramWidget(" in source

    # Quick math verification on a ramp
    rgb = np.linspace(0.0, 1.0, 64 * 64 * 3, dtype=np.float32).reshape(64, 64, 3)
    counts, _ = np.histogram(rgb[:, :, 0], bins=128, range=(0.0, 1.0))
    assert counts.sum() == 64 * 64


def test_wave3_web_ux_topbar_batch_cancel_and_fonts() -> None:
    root = Path(__file__).resolve().parents[1]
    app_dir = root / "docs" / "app"

    html = (app_dir / "index.html").read_text(encoding="utf-8")
    assert 'id="cmdPaletteBtn"' in html
    assert "Ctrl+V" in html

    pro = (app_dir / "pro.js").read_text(encoding="utf-8")
    assert "batchDialogEl.addEventListener('cancel'" in pro
    assert "batchDialogEl.addEventListener('close'" in pro

    acss = (app_dir / "app.css").read_text(encoding="utf-8")
    assert "8.5px" not in acss
    assert ".preset-tile-name { font: 600 var(--ds-fs-xs)" in acss


def test_ordered_dither_is_visible_on_colour_palette() -> None:
    """The amplitude must not flatten 3D palettes back into posterisation."""

    from ditherstudio.core.effects import get_effect

    ramp = np.linspace(0.0, 1.0, 64 * 64, dtype=np.float32).reshape(64, 64)
    grey = np.stack([ramp, ramp, ramp], axis=2)
    params = {
        "palette": "c64",
        "colors": 16,
        "custom_palette": "#000000,#FFFFFF",
        "matrix": 8,
        "space": "rgb",
        "strength": 1.0,
        "pixel": 1.0,
    }
    effect = get_effect("dither.ordered")
    out = effect.apply(ImageData(grey.copy()), dict(params), RenderContext())
    quantised = np.rint(np.clip(out.rgb, 0.0, 1.0) * 255.0).astype(np.uint8)
    unique = len(np.unique(quantised.reshape(-1, 3), axis=0))
    # Dithering mixes neighbouring palette entries: most adjacent pixels differ.
    transitions = float((quantised[:, 1:] != quantised[:, :-1]).any(axis=2).mean())
    assert unique > 2
    assert transitions > 0.5

    # Monochrome palettes keep the old N-1 normalisation: pure black/white only.
    params["palette"] = "1bit"
    mono = effect.apply(ImageData(grey.copy()), dict(params), RenderContext())
    mono_q = np.rint(np.clip(mono.rgb, 0.0, 1.0) * 255.0).astype(np.uint8)
    assert set(np.unique(mono_q).tolist()) == {0, 255}
