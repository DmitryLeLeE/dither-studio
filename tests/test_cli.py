"""CLI smoke tests through a real subprocess."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


def _run(*args: str) -> subprocess.CompletedProcess:
    env = dict(os.environ)
    env["PYTHONIOENCODING"] = "utf-8"
    return subprocess.run(
        [sys.executable, "-m", "ditherstudio", *args],
        cwd=str(ROOT),
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=120,
    )


def test_cli_version():
    result = _run("--version")
    assert result.returncode == 0
    assert "Dither Studio" in result.stdout


def test_cli_lists_effects_and_presets():
    effects = _run("effects")
    assert effects.returncode == 0
    assert "dither.error_diffusion" in effects.stdout
    presets = _run("presets")
    assert presets.returncode == 0
    assert "newsprint" in presets.stdout


def test_cli_render_and_overwrite_guard(tmp_path):
    source = ROOT / "tests" / "fixtures" / "control_photo.png"
    assert source.is_file()
    target = tmp_path / "out.png"
    first = _run("render", "-i", str(source), "-o", str(target), "--preset", "newsprint")
    assert first.returncode == 0, first.stderr
    assert target.is_file()
    second = _run("render", "-i", str(source), "-o", str(target), "--preset", "newsprint")
    assert second.returncode == 1
    assert "существует" in second.stderr
    third = _run(
        "render", "-i", str(source), "-o", str(target), "--preset", "newsprint", "--overwrite"
    )
    assert third.returncode == 0, third.stderr


def test_cli_requires_input(tmp_path):
    result = _run("render", "-o", str(tmp_path / "x.png"), "--preset", "newsprint")
    assert result.returncode == 2
    assert "input" in result.stderr.lower() or "вход" in result.stderr.lower()


def test_cli_render_honours_project_tint(tmp_path):
    from ditherstudio.core.image import load_image
    from ditherstudio.core.project import Project
    from ditherstudio.core.tint import Tint

    source = ROOT / "tests" / "fixtures" / "control_photo.png"
    project = Project(
        image_path=str(source),
        tint=Tint(enabled=True, color="#FF0000", mode="multiply", opacity=1.0),
    )
    project_path = tmp_path / "tint.dstudio"
    project.save(project_path)
    target = tmp_path / "out.png"
    result = _run("render", "--project", str(project_path), "-o", str(target))
    assert result.returncode == 0, result.stderr
    loaded = load_image(target)
    assert float(loaded.rgb[..., 1].max()) < 0.02


def test_cli_selftest(tmp_path):
    from ditherstudio.core.image import load_image

    target = tmp_path / "selftest.png"
    result = _run("selftest", "-o", str(target))
    assert result.returncode == 0, result.stderr
    assert target.is_file()
    image = load_image(target)
    assert image.size == (128, 96)
    assert "selftest OK" in result.stdout
