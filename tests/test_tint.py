"""Global tint: validation, blending, renderer/export and project round-trip."""

from __future__ import annotations

import numpy as np
import pytest

from ditherstudio.core.errors import ParamError, ProjectError
from ditherstudio.core.image import ImageData, load_image, save_image
from ditherstudio.core.pipeline import Pipeline
from ditherstudio.core.project import Project
from ditherstudio.core.renderer import export_image, render_full, render_preview
from ditherstudio.core.tint import Tint, apply_tint, tint_from_values


def _grey(value: float = 0.5) -> ImageData:
    return ImageData(np.full((4, 6, 3), value, dtype=np.float32))


def test_tint_validation():
    with pytest.raises(ParamError, match="режим"):
        Tint(mode="nope")
    with pytest.raises(ParamError, match="непрозрачность"):
        Tint(opacity=1.5)
    with pytest.raises(ParamError, match="цвет"):
        Tint(color="not-a-color")
    tint = Tint(color="#0f0", opacity="0.5")
    assert tint.color == "#00FF00"
    assert tint.opacity == 0.5
    assert tint.active is False  # disabled by default
    assert Tint(enabled=True, opacity=0.0).active is False
    assert Tint(enabled=True).active is True


def test_tint_from_values_rejects_unknown_keys():
    with pytest.raises(ParamError, match="неизвестные"):
        tint_from_values({"enabled": True, "colour": "#fff"})
    tint = tint_from_values({"enabled": True, "color": "#FF0000", "mode": "multiply", "opacity": 0.25})
    assert tint.mode == "multiply"


def test_apply_tint_is_noop_when_disabled():
    image = _grey()
    assert apply_tint(image, None) is image
    assert apply_tint(image, Tint()) is image


def test_multiply_blend_and_opacity():
    image = _grey(0.5)
    tint = Tint(enabled=True, color="#FF0000", mode="multiply", opacity=1.0)
    result = apply_tint(image, tint).rgb
    assert result[0, 0, 0] == pytest.approx(0.5)
    assert result[0, 0, 1] == pytest.approx(0.0)
    assert result[0, 0, 2] == pytest.approx(0.0)
    half = apply_tint(image, Tint(enabled=True, color="#FF0000", mode="multiply", opacity=0.5)).rgb
    assert half[0, 0, 1] == pytest.approx(0.25)


def test_color_mode_keeps_luminance_and_adds_colour():
    image = _grey(0.4)
    tinted = apply_tint(image, Tint(enabled=True, color="#00D5FF", mode="color", opacity=1.0)).rgb
    before = 0.2126 * 0.4 + 0.7152 * 0.4 + 0.0722 * 0.4
    after = 0.2126 * tinted[0, 0, 0] + 0.7152 * tinted[0, 0, 1] + 0.0722 * tinted[0, 0, 2]
    assert after == pytest.approx(before, abs=5e-3)
    assert tinted[0, 0, 2] > tinted[0, 0, 0]


def test_alpha_is_preserved():
    rgb = np.full((3, 4, 3), 0.5, dtype=np.float32)
    alpha = np.full((3, 4), 0.3, dtype=np.float32)
    image = ImageData(rgb, alpha)
    tinted = apply_tint(image, Tint(enabled=True, color="#FFAA00", opacity=0.7))
    assert tinted.has_alpha
    assert np.allclose(tinted.alpha, 0.3)


def test_project_roundtrip_with_tint(tmp_path):
    project = Project(tint=Tint(enabled=True, color="#DE5A96", mode="soft", opacity=0.42))
    path = tmp_path / "tint.dstudio"
    project.save(path)
    loaded = Project.load(path)
    assert loaded.tint == project.tint


def test_project_rejects_bad_tint(tmp_path):
    path = tmp_path / "bad-tint.dstudio"
    path.write_text(
        '{"format": "ditherstudio.project", "version": 1, "pipeline": null, "tint": {"mode": "x"}}',
        encoding="utf-8",
    )
    with pytest.raises(ProjectError, match="тон"):
        Project.load(path)


def test_render_preview_and_full_apply_tint():
    image = _grey(0.5)
    pipeline = Pipeline()
    tint = Tint(enabled=True, color="#FF0000", mode="multiply", opacity=1.0)
    preview = render_preview(image, pipeline, max_dim=64, tint=tint)
    assert preview.image.rgb[0, 0, 1] == pytest.approx(0.0)
    full = render_full(image, pipeline, tint=tint)
    assert full.image.rgb[0, 0, 1] == pytest.approx(0.0)


def test_export_writes_tinted_pixels(tmp_path):
    image = _grey(0.5)
    target = tmp_path / "tint.png"
    export_image(image, Pipeline(), target, tint=Tint(enabled=True, color="#FF0000", mode="multiply", opacity=1.0))
    loaded = load_image(target)
    assert loaded.rgb[0, 0, 0] == pytest.approx(0.498, abs=0.01)
    assert loaded.rgb[0, 0, 1] == pytest.approx(0.0, abs=0.01)


def test_export_without_tint_is_unchanged(tmp_path):
    image = _grey(0.5)
    target = tmp_path / "plain.png"
    export_image(image, Pipeline(), target)
    loaded = load_image(target)
    assert loaded.rgb[0, 0, 0] == pytest.approx(0.5, abs=0.01)
    assert loaded.rgb[0, 0, 1] == pytest.approx(0.5, abs=0.01)


@pytest.mark.parametrize("suffix", [".png", ".jpg", ".tif", ".webp", ".bmp"])
def test_export_every_format_applies_tint(tmp_path, suffix):
    image = _grey(0.5)
    target = tmp_path / f"out{suffix}"
    export_image(
        image,
        Pipeline(),
        target,
        tint=Tint(enabled=True, color="#FF0000", mode="multiply", opacity=1.0),
    )
    loaded = load_image(target)
    assert loaded.rgb[0, 0, 1] == pytest.approx(0.0, abs=0.06)
    assert loaded.rgb[0, 0, 0] == pytest.approx(0.5, abs=0.06)


def test_batch_applies_tint(tmp_path):
    from ditherstudio.core.batch import BatchOptions, run_batch

    source = tmp_path / "in"
    source.mkdir()
    save_image(_grey(0.5), source / "photo.png")
    output = tmp_path / "out"
    report = run_batch(
        source,
        Pipeline(),
        BatchOptions(output_dir=output, fmt="png"),
        tint=Tint(enabled=True, color="#FF0000", mode="multiply", opacity=1.0),
    )
    assert report.ok == 1
    result = next(output.glob("*.png"))
    loaded = load_image(result)
    assert loaded.rgb[0, 0, 1] == pytest.approx(0.0, abs=0.02)
