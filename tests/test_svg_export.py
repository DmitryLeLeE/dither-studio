"""Vector export: geometry, colours, structure, limits and the CLI entry point."""

from __future__ import annotations

import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import pytest

from ditherstudio.core.image import ImageData, load_image
from ditherstudio.core.pipeline import Pipeline, Step
from ditherstudio.core.renderer import export_svg
from ditherstudio.core.vector import (
    VectorError,
    VectorOptions,
    image_to_svg,
    write_svg,
)

ROOT = Path(__file__).resolve().parents[1]
SVG_NS = "{http://www.w3.org/2000/svg}"


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #
def _solid(width: int, height: int, colour=(1.0, 1.0, 1.0)) -> ImageData:
    rgb = np.zeros((height, width, 3), dtype=np.float32)
    rgb[:, :] = colour
    return ImageData(rgb=rgb, alpha=None, meta={})


def _rect_on_white(width, height, box, colour=(0.0, 0.0, 0.0)) -> ImageData:
    image = _solid(width, height)
    x0, y0, x1, y1 = box
    image.rgb[y0:y1, x0:x1] = colour
    return image


def _subpaths(d: str) -> list[list[tuple[float, float]]]:
    """Разобрать ``d`` на замкнутые контуры (M … L … Z)."""

    loops: list[list[tuple[float, float]]] = []
    current: list[tuple[float, float]] = []
    pending: list[float] = []
    for command, number in re.findall(r"([MLZ])|(-?\d+(?:\.\d+)?)", d):
        if command in ("M", "Z"):
            if current:
                loops.append(current)
            current = []
            pending = []
        elif command == "L":
            pending = []
        else:
            pending.append(float(number))
            if len(pending) == 2:
                current.append((pending[0], pending[1]))
                pending = []
    if current:
        loops.append(current)
    return loops


def _area(loop: list[tuple[float, float]]) -> float:
    total = 0.0
    for index in range(len(loop)):
        x1, y1 = loop[index]
        x2, y2 = loop[(index + 1) % len(loop)]
        total += x1 * y2 - x2 * y1
    return total / 2.0


def _path_areas(svg: str) -> dict[str, list[float]]:
    result: dict[str, list[float]] = {}
    for match in re.finditer(
        r'<path fill="(#[0-9a-f]{6})" fill-rule="evenodd" d="([^"]+)"', svg
    ):
        result.setdefault(match.group(1), []).extend(
            _area(loop) for loop in _subpaths(match.group(2))
        )
    return result


# --------------------------------------------------------------------------- #
# geometry
# --------------------------------------------------------------------------- #
def test_region_geometry_matches_pixels_exactly():
    image = _rect_on_white(24, 16, (4, 2, 20, 12))
    result = image_to_svg(
        image,
        VectorOptions(mode="region", background=None, tolerance=1, min_region=1, simplify=0),
    )
    areas = _path_areas(result.svg)
    black = sum(areas["#000000"])
    white = sum(areas["#ffffff"])
    assert black == pytest.approx(16 * 10, abs=0.001)
    assert white == pytest.approx(24 * 16 - 16 * 10, abs=0.001)


def test_region_hole_is_even_odd():
    image = _solid(20, 20)
    image.rgb[4:16, 4:16] = 0.0
    image.rgb[7:13, 7:13] = 1.0
    result = image_to_svg(
        image,
        VectorOptions(mode="region", background=None, tolerance=1, min_region=1, simplify=0),
    )
    assert 'fill-rule="evenodd"' in result.svg
    areas = _path_areas(result.svg)
    # Черный: внешний контур 12x12=144 и дырка 6x6=36 с обратным знаком.
    black = sorted(areas["#000000"], key=abs)
    assert [round(abs(a)) for a in black] == [36, 144]
    assert sum(black) == pytest.approx(108, abs=0.001)
    # Белое кольцо вокруг рамки плюс внутренний квадрат: 400 - 144 + 36.
    assert sum(areas["#ffffff"]) == pytest.approx(20 * 20 - 108, abs=0.001)


def test_pixel_mode_merges_runs_and_counts_area():
    image = _solid(40, 6)
    image.rgb[:, 10:30] = 0.0
    result = image_to_svg(
        image,
        VectorOptions(mode="pixel", background=None, tolerance=1, min_region=1),
    )
    rectangles = re.findall(
        r'<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/>',
        result.svg,
    )
    # Два прямоугольника: чёрная полоса и белая подложка вокруг неё.
    assert len(rectangles) == 3
    area = sum(float(w) * float(h) for _x, _y, w, h in rectangles)
    assert area == pytest.approx(40 * 6, abs=0.001)
    assert 'shape-rendering="crispEdges"' in result.svg


def test_min_region_drops_small_islands():
    image = _solid(32, 32)
    image.rgb[2, 2] = 0.0  # одиночный пиксель
    image.rgb[10:20, 10:20] = 0.0  # 100 пикселей
    result = image_to_svg(
        image,
        VectorOptions(mode="region", background=None, tolerance=1, min_region=4, simplify=0),
    )
    areas = _path_areas(result.svg)
    black = [round(abs(a)) for a in areas.get("#000000", [])]
    assert black == [100]


def test_shape_mode_uses_circles_for_dots():
    image = _solid(60, 60)
    for cy in (15, 45):
        for cx in (15, 45):
            image.rgb[cy - 4 : cy + 4, cx - 4 : cx + 4] = 0.0
    result = image_to_svg(
        image,
        VectorOptions(mode="shape", background=None, tolerance=1, min_region=1, simplify=0),
    )
    circles = re.findall(r'<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/>', result.svg)
    assert len(circles) == 4
    assert all(float(r) > 1.0 for _cx, _cy, r in circles)
    assert result.methods == "shape"


def test_simplification_reduces_points_but_keeps_bounds():
    image = _rect_on_white(80, 80, (10, 10, 70, 70))
    plain = image_to_svg(
        image, VectorOptions(mode="region", background=None, tolerance=1, min_region=1, simplify=0)
    )
    simplified = image_to_svg(
        image, VectorOptions(mode="region", background=None, tolerance=1, min_region=1, simplify=2)
    )
    assert simplified.size_bytes <= plain.size_bytes
    assert simplified.elements == plain.elements
    assert "viewBox=\"0 0 80 80\"" in simplified.svg


# --------------------------------------------------------------------------- #
# structure and colours
# --------------------------------------------------------------------------- #
def test_svg_is_valid_xml_with_physical_size():
    image = _rect_on_white(200, 100, (10, 10, 60, 60))
    result = image_to_svg(image, VectorOptions(mode="region", dpi=300.0))
    root = ET.fromstring(result.svg)
    assert root.tag == f"{SVG_NS}svg"
    assert root.get("viewBox") == "0 0 200 100"
    width = root.get("width")
    assert width.endswith("mm")
    expected = 200 / 300.0 * 25.4
    assert float(width[:-2]) == pytest.approx(expected, abs=0.01)
    assert result.width == 200 and result.height == 100


def test_transparent_background_has_no_backdrop_rect():
    image = _rect_on_white(20, 20, (5, 5, 15, 15))
    opaque = image_to_svg(image, VectorOptions(mode="region", background="#ffffff"))
    clear = image_to_svg(image, VectorOptions(mode="region", background=None))
    assert 'fill="#ffffff"/>' in opaque.svg
    assert "<rect" not in clear.svg.split("</title>", 1)[1]


def test_colour_limit_quantises_and_reports():
    width = height = 60
    rgb = np.zeros((height, width, 3), dtype=np.float32)
    rgb[:, :, 0] = np.linspace(0, 1, width, dtype=np.float32)[None, :]
    rgb[:, :, 1] = np.linspace(0, 1, height, dtype=np.float32)[:, None]
    rgb[:, :, 2] = 0.4
    result = image_to_svg(
        ImageData(rgb=rgb, alpha=None, meta={}),
        VectorOptions(mode="pixel", background=None, tolerance=1, max_colors=6, min_region=1),
    )
    assert result.colors <= 6
    assert len(set(re.findall(r"#[0-9a-f]{6}", result.svg))) >= 2


def test_no_raster_payload_is_embedded():
    image = _rect_on_white(40, 40, (5, 5, 35, 35))
    result = image_to_svg(image, VectorOptions(mode="region"))
    assert "<image" not in result.svg
    assert "data:" not in result.svg
    assert "base64" not in result.svg


def test_alpha_pixels_below_floor_are_transparent():
    rgb = np.ones((20, 20, 3), dtype=np.float32)
    alpha = np.zeros((20, 20), dtype=np.float32)
    alpha[10:, :] = 1.0
    result = image_to_svg(
        ImageData(rgb=rgb, alpha=alpha, meta={}),
        VectorOptions(mode="region", background=None, tolerance=1, min_region=1, simplify=0),
    )
    areas = _path_areas(result.svg)
    assert sum(abs(a) for a in areas["#ffffff"]) == pytest.approx(200, abs=0.001)


# --------------------------------------------------------------------------- #
# errors and limits
# --------------------------------------------------------------------------- #
@pytest.mark.parametrize(
    "options",
    [
        VectorOptions(mode="magic"),
        VectorOptions(tolerance=0),
        VectorOptions(tolerance=99),
        VectorOptions(simplify=-1),
        VectorOptions(min_region=-2),
        VectorOptions(max_colors=1),
        VectorOptions(scale=0.0),
        VectorOptions(background="white"),
        VectorOptions(dpi=0.0),
    ],
)
def test_options_are_validated(options):
    with pytest.raises(VectorError):
        image_to_svg(_solid(8, 8), options)


def test_loop_budget_reports_actionable_error(monkeypatch):
    import ditherstudio.core.vector as vector

    image = _solid(60, 60)
    image.rgb[::2, ::2] = 0.0  # шахматка из одиночных пикселей
    monkeypatch.setattr(vector, "MAX_LOOPS_PER_COLOR", 10)
    with pytest.raises(VectorError) as info:
        image_to_svg(
            image,
            VectorOptions(mode="region", background=None, tolerance=1, min_region=1),
        )
    assert "pixel" in str(info.value)


def test_write_svg_refuses_overwrite_and_leaves_no_temp(tmp_path):
    target = tmp_path / "art.svg"
    write_svg("<svg/>", target)
    with pytest.raises(VectorError):
        write_svg("<svg/>", target)
    write_svg("<svg/>", target, overwrite=True)
    assert target.read_text(encoding="utf-8") == "<svg/>"
    assert [p.name for p in tmp_path.iterdir()] == ["art.svg"]


# --------------------------------------------------------------------------- #
# pipeline integration
# --------------------------------------------------------------------------- #
def test_export_svg_applies_pipeline_and_writes_report_data(tmp_path):
    source = ROOT / "tests" / "fixtures" / "control_photo.png"
    image = load_image(source)
    pipeline = Pipeline([Step("color.grayscale"), Step("dither.ordered")])
    target = tmp_path / "out.svg"
    result = export_svg(
        image,
        pipeline,
        target,
        options=VectorOptions(mode="region", background="#FFFFFF", tolerance=1, min_region=1),
    )
    assert target.exists() and target.stat().st_size > 1000
    assert result.size == (image.width, image.height)
    assert result.paths >= 2
    assert result.colors <= 24
    text = target.read_text(encoding="utf-8")
    assert text.startswith("<?xml")
    assert "<path" in text


def test_export_svg_honours_canvas_mask(tmp_path):
    from ditherstudio.core.mask import StepMask

    image = _solid(40, 20, colour=(1.0, 0.0, 0.0))
    pipeline = Pipeline([Step("color.grayscale")])
    mask = StepMask(x=0.0, y=0.0, w=0.5, h=1.0)
    target = tmp_path / "masked.svg"
    export_svg(
        image,
        pipeline,
        target,
        options=VectorOptions(mode="region", background=None, tolerance=1, min_region=1),
        global_mask=mask,
    )
    text = target.read_text(encoding="utf-8")
    colours = set(re.findall(r'fill="(#[0-9a-f]{6})"', text))
    # Слева серый результат, справа исходный красный — маска сработала.
    assert "#ff0000" in colours
    assert len(colours) == 2
    assert 'd="M20 0L40 0L40 20L20 20Z"' in text


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #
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
        timeout=180,
    )


def test_cli_svg_writes_document_and_report(tmp_path):
    target = tmp_path / "cli.svg"
    report = tmp_path / "cli.json"
    result = _run(
        "svg",
        "-i",
        str(ROOT / "tests" / "fixtures" / "control_photo.png"),
        "-o",
        str(target),
        "--preset",
        "gameboy_camera",
        "--method",
        "region",
        "--min-region",
        "1",
        "--report",
        str(report),
    )
    assert result.returncode == 0, result.stderr
    assert "Готово" in result.stdout
    assert target.exists() and target.stat().st_size > 500
    payload = report.read_text(encoding="utf-8")
    assert '"method": "region"' in payload
    assert '"paths"' in payload


def test_cli_svg_rejects_unknown_preset_and_existing_file(tmp_path):
    bad = _run(
        "svg",
        "-i",
        str(ROOT / "tests" / "fixtures" / "control_photo.png"),
        "-o",
        str(tmp_path / "x.svg"),
        "--preset",
        "no_such_preset",
    )
    assert bad.returncode == 2
    target = tmp_path / "exists.svg"
    target.write_text("<svg/>", encoding="utf-8")
    guarded = _run(
        "svg",
        "-i",
        str(ROOT / "tests" / "fixtures" / "control_photo.png"),
        "-o",
        str(target),
    )
    assert guarded.returncode == 2
    assert "уже существует" in guarded.stderr
