"""Batch folder processing: collection, naming, skip/overwrite, reports, cancel."""

from __future__ import annotations

import csv
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

from ditherstudio.core.batch import (
    BatchOptions,
    collect_images,
    output_path_for,
    run_batch,
)
from ditherstudio.core.errors import BatchError
from ditherstudio.core.image import ImageData, save_image
from ditherstudio.core.pipeline import Pipeline

ROOT = Path(__file__).resolve().parents[1]


def _write_image(path: Path, value: float = 0.4, size: tuple[int, int] = (24, 32)) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image = ImageData(np.full((size[1], size[0], 3), value, dtype=np.float32))
    save_image(image, path)


def _source_tree(tmp_path: Path) -> Path:
    root = tmp_path / "src"
    _write_image(root / "a.png", 0.2)
    _write_image(root / "b.jpg", 0.8)
    _write_image(root / "nested" / "c.png", 0.5)
    (root / "ignore.txt").write_text("not an image", encoding="utf-8")
    return root


def _pipeline() -> Pipeline:
    pipeline = Pipeline()
    pipeline.add("retro.posterize", {"levels": 3})
    return pipeline


def test_collect_images_flat_and_recursive(tmp_path):
    root = _source_tree(tmp_path)
    flat = collect_images(root)
    assert [path.name for path in flat] == ["a.png", "b.jpg"]
    recursive = collect_images(root, recursive=True)
    assert [path.name for path in recursive] == ["a.png", "b.jpg", "c.png"]
    assert collect_images(root / "a.png") == [root / "a.png"]
    with pytest.raises(BatchError):
        collect_images(root / "missing")
    with pytest.raises(BatchError):
        collect_images(root / "ignore.txt")


def test_output_path_template_and_relative_dirs(tmp_path):
    root = _source_tree(tmp_path)
    output = tmp_path / "out"
    options = BatchOptions(output, fmt="png", recursive=True, template="{stem}_x{index:02d}")
    source = root / "nested" / "c.png"
    target = output_path_for(source, root, options, index=7)
    assert target == output / "nested" / "c_x07.png"
    options2 = BatchOptions(output, fmt="jpg", recursive=False, template="{name}")
    target2 = output_path_for(source, root, options2, index=1)
    assert target2 == output / "c.png.jpg"


def test_output_cannot_be_source(tmp_path):
    root = _source_tree(tmp_path)
    options = BatchOptions(root, fmt="png", template="{stem}")
    with pytest.raises(BatchError, match="совпадает"):
        output_path_for(root / "a.png", root, options, index=1)


def test_bad_options(tmp_path):
    root = _source_tree(tmp_path)
    with pytest.raises(BatchError):
        BatchOptions(tmp_path / "out", fmt="gif").validate()
    with pytest.raises(BatchError):
        BatchOptions(tmp_path / "out", quality=0).validate()
    with pytest.raises(BatchError):
        BatchOptions(tmp_path / "out", template="  ").validate()
    with pytest.raises(BatchError):
        BatchOptions(root / "a.png").validate()


def test_run_batch_writes_results_and_report(tmp_path):
    root = _source_tree(tmp_path)
    output = tmp_path / "out"
    options = BatchOptions(output, fmt="png", recursive=True)
    report = run_batch(root, _pipeline(), options)
    assert report.ok == 3
    assert report.errors == 0
    assert report.skipped == 0
    assert (output / "a_dither.png").is_file()
    assert (output / "b_dither.png").is_file()
    assert (output / "nested" / "c_dither.png").is_file()
    assert report.results[0].status == "ok"
    report_path = report.write_csv(tmp_path / "report.csv")
    with report_path.open(encoding="utf-8-sig") as handle:
        rows = list(csv.reader(handle))
    assert rows[0][0] == "#"
    assert len(rows) == 4


def test_run_batch_skips_existing_without_overwrite(tmp_path):
    root = _source_tree(tmp_path)
    output = tmp_path / "out"
    options = BatchOptions(output, recursive=False)
    first = run_batch(root, _pipeline(), options)
    assert first.ok == 2
    second = run_batch(root, _pipeline(), options)
    assert second.skipped == 2
    assert second.ok == 0


def test_run_batch_overwrites_when_asked(tmp_path):
    root = _source_tree(tmp_path)
    output = tmp_path / "out"
    options = BatchOptions(output, recursive=False)
    run_batch(root, _pipeline(), options)
    target = output / "a_dither.png"
    mtime = target.stat().st_mtime_ns
    overwrite = BatchOptions(output, recursive=False, overwrite=True)
    report = run_batch(root, _pipeline(), overwrite)
    assert report.ok == 2
    assert target.stat().st_mtime_ns >= mtime


def test_run_batch_continues_after_corrupt_file(tmp_path):
    root = _source_tree(tmp_path)
    (root / "broken.png").write_bytes(b"not an image")
    output = tmp_path / "out"
    options = BatchOptions(output)
    report = run_batch(root, _pipeline(), options)
    assert report.ok == 2
    assert report.errors == 1
    assert any("broken" in str(item.source) for item in report.results if item.status == "error")


def test_run_batch_cancel(tmp_path):
    root = _source_tree(tmp_path)
    output = tmp_path / "out"
    cancel = np.zeros(1, dtype=np.int32)
    cancel[0] = 1
    report = run_batch(root, _pipeline(), BatchOptions(output), cancel=cancel)
    assert report.cancelled is True
    assert report.ok == 0
    assert report.results == []


def _run_cli(*args: str) -> subprocess.CompletedProcess:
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


def test_cli_batch_dry_run_and_render(tmp_path):
    root = _source_tree(tmp_path)
    output = tmp_path / "cli_out"
    report_path = tmp_path / "cli_report.csv"
    dry = _run_cli(
        "batch", "-i", str(root), "-o", str(output), "--preset", "onebit_ink", "--recursive", "--dry-run"
    )
    assert dry.returncode == 0, dry.stderr
    assert "План" in dry.stdout
    assert not output.exists()
    result = _run_cli(
        "batch",
        "-i",
        str(root),
        "-o",
        str(output),
        "--preset",
        "onebit_ink",
        "--recursive",
        "--report",
        str(report_path),
    )
    assert result.returncode == 0, result.stderr
    assert report_path.is_file()
    assert (output / "a_dither.png").is_file()
    second = _run_cli(
        "batch", "-i", str(root), "-o", str(output), "--preset", "onebit_ink", "--recursive"
    )
    assert second.returncode == 0
    assert "пропущено" in second.stdout
