"""Batch processing: apply one pipeline to a file or a folder tree.

The engine is intentionally GUI-free and processes one image at a time, so a
100-file batch never holds 100 decoded images in RAM.  Existing outputs are
skipped unless ``overwrite`` is explicitly enabled, and the source file is
never a valid output target.
"""

from __future__ import annotations

import csv
import os
import re
import time
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Callable, Iterable

import numpy as np

from .errors import BatchError, DitherStudioError, ImageSaveError, RenderCancelled
from .image import load_image
from .pipeline import Pipeline
from .renderer import export_image

SUPPORTED_SUFFIXES = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".webp", ".bmp"}
_FORMATS = {"png", "jpg", "jpeg", "tif", "tiff", "webp", "bmp"}
_INVALID_NAME = re.compile(r'[<>:"/\\|?*\x00-\x1f]')

ProgressCallback = Callable[[float, str], None]
ResultCallback = Callable[["BatchResult"], None]


@dataclass
class BatchOptions:
    output_dir: Path
    fmt: str = "png"
    quality: int = 95
    background: str = "#FFFFFF"
    template: str = "{stem}_dither"
    recursive: bool = False
    overwrite: bool = False

    def validate(self) -> None:
        if self.fmt.lower() not in _FORMATS:
            raise BatchError(
                f"Неподдерживаемый формат «{self.fmt}». "
                "Доступны: PNG, JPEG, TIFF, WebP, BMP."
            )
        if not 1 <= int(self.quality) <= 100:
            raise BatchError("Качество должно быть от 1 до 100")
        if not str(self.template).strip():
            raise BatchError("Шаблон имени не может быть пустым")
        output = Path(self.output_dir)
        if output.exists() and not output.is_dir():
            raise BatchError(f"Выходной путь не является папкой: {output}")


@dataclass
class BatchResult:
    source: Path
    output: Path | None
    status: str  # ok | skipped | error | cancelled
    message: str = ""
    elapsed: float = 0.0


@dataclass
class BatchReport:
    results: list[BatchResult] = field(default_factory=list)
    started: str = field(default_factory=lambda: datetime.now().isoformat(timespec="seconds"))
    finished: str = ""
    cancelled: bool = False

    @property
    def ok(self) -> int:
        return sum(1 for item in self.results if item.status == "ok")

    @property
    def skipped(self) -> int:
        return sum(1 for item in self.results if item.status == "skipped")

    @property
    def errors(self) -> int:
        return sum(1 for item in self.results if item.status == "error")

    @property
    def cancelled_count(self) -> int:
        return sum(1 for item in self.results if item.status == "cancelled")

    def write_csv(self, path: str | Path, *, overwrite: bool = False) -> Path:
        target = Path(path)
        if target.exists() and not overwrite:
            raise ImageSaveError(f"Файл отчёта уже существует: {target}")
        if not target.parent.is_dir():
            raise BatchError(f"Папка для отчёта не существует: {target.parent}")
        rows = [
            [
                index,
                str(item.source),
                str(item.output) if item.output else "",
                item.status,
                item.message,
                f"{item.elapsed:.3f}",
            ]
            for index, item in enumerate(self.results, start=1)
        ]
        tmp = target.parent / f".{target.name}.tmp-{os.getpid()}"
        try:
            # utf-8-sig opens cleanly in Excel with Cyrillic paths.
            with tmp.open("w", newline="", encoding="utf-8-sig") as handle:
                writer = csv.writer(handle)
                writer.writerow(["#", "source", "output", "status", "message", "elapsed_s"])
                writer.writerows(rows)
            os.replace(tmp, target)
        except OSError as exc:
            try:
                tmp.unlink(missing_ok=True)
            except OSError:
                pass
            raise BatchError(f"Не удалось записать отчёт: {exc}") from exc
        return target


def collect_images(source: str | Path, *, recursive: bool = False) -> list[Path]:
    """Return supported image files in deterministic order."""

    root = Path(source)
    if not root.exists():
        raise BatchError(f"Источник не найден: {root}")
    if root.is_file():
        if root.suffix.lower() not in SUPPORTED_SUFFIXES:
            raise BatchError(f"Неподдерживаемый формат файла: {root.suffix}")
        return [root]
    if not root.is_dir():
        raise BatchError(f"Источник не является файлом или папкой: {root}")
    iterator: Iterable[Path] = root.rglob("*") if recursive else root.glob("*")
    files = [
        path
        for path in iterator
        if path.is_file() and path.suffix.lower() in SUPPORTED_SUFFIXES
    ]
    return sorted(files, key=lambda path: str(path).lower())


def _format_stem(template: str, source: Path, index: int, preset_name: str) -> str:
    values = {
        "stem": source.stem,
        "name": source.name,
        "ext": source.suffix.lstrip("."),
        "index": index,
        "preset": preset_name,
    }
    try:
        stem = str(template).format(**values)
    except (KeyError, IndexError, ValueError) as exc:
        raise BatchError(
            f"Ошибка в шаблоне имени «{template}»: используйте {{stem}}, {{name}}, "
            "{ext}, {index}, {preset}"
        ) from exc
    stem = _INVALID_NAME.sub("-", stem.strip())
    if not stem or stem in {".", ".."}:
        raise BatchError("Шаблон дал пустое имя файла")
    return stem


def output_path_for(
    source: str | Path,
    root: str | Path,
    options: BatchOptions,
    *,
    index: int = 1,
    preset_name: str = "",
) -> Path:
    source_path = Path(source)
    root_path = Path(root)
    stem = _format_stem(options.template, source_path, index, preset_name)
    suffix = f".{options.fmt.lower()}"
    if source_path.is_file() and root_path.is_dir():
        try:
            relative = source_path.relative_to(root_path)
        except ValueError:
            relative = Path(source_path.name)
        if not options.recursive:
            relative = Path(source_path.name)
        output = Path(options.output_dir) / relative.parent / f"{stem}{suffix}"
    else:
        output = Path(options.output_dir) / f"{stem}{suffix}"
    try:
        source_resolved = source_path.resolve()
        output_resolved = output.resolve()
        output_root = Path(options.output_dir).resolve()
        output_resolved.relative_to(output_root)
    except (ValueError, OSError) as exc:
        raise BatchError(f"Выходной путь вне папки результата: {output}") from exc
    if output_resolved == source_resolved:
        raise BatchError(f"Выходной файл совпадает с исходным: {output}")
    return output


def _is_cancelled(cancel: np.ndarray | None) -> bool:
    return bool(cancel is not None and cancel[0])


def run_batch(
    source: str | Path,
    pipeline: Pipeline,
    options: BatchOptions,
    *,
    preset_name: str = "",
    progress: ProgressCallback | None = None,
    cancel: np.ndarray | None = None,
    on_result: ResultCallback | None = None,
    tint=None,
    global_mask=None,
) -> BatchReport:
    """Process all matching files.  Per-file failures do not abort the batch."""

    options.validate()
    source_path = Path(source)
    files = collect_images(source_path, recursive=options.recursive)
    if not files:
        raise BatchError("В источнике не найдено поддерживаемых изображений")
    output_dir = Path(options.output_dir)
    try:
        output_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise BatchError(f"Не удалось создать папку результата: {exc}") from exc

    report = BatchReport()
    total = len(files)
    for index, input_path in enumerate(files, start=1):
        if _is_cancelled(cancel):
            report.cancelled = True
            break
        started = time.perf_counter()
        result: BatchResult
        output: Path | None = None
        try:
            output = output_path_for(
                input_path,
                source_path,
                options,
                index=index,
                preset_name=preset_name,
            )
            if output.exists() and not options.overwrite:
                result = BatchResult(input_path, output, "skipped", "Файл уже существует")
            else:
                output.parent.mkdir(parents=True, exist_ok=True)
                if progress is not None:
                    progress(
                        (index - 1) / total,
                        f"[{index}/{total}] {input_path.name}",
                    )
                image = load_image(input_path)

                def _file_progress(
                    fraction: float,
                    message: str,
                    _index: int = index,
                    _name: str = input_path.name,
                ) -> None:
                    if progress is not None:
                        progress(
                            ((_index - 1) + min(1.0, max(0.0, fraction))) / total,
                            f"[{_index}/{total}] {_name}: {message}",
                        )

                exported = export_image(
                    image,
                    pipeline,
                    output,
                    quality=options.quality,
                    background=options.background,
                    overwrite=options.overwrite,
                    cancel=cancel,
                    progress=_file_progress,
                    tint=tint,
                    global_mask=global_mask,
                )
                result = BatchResult(
                    input_path,
                    exported.path,
                    "ok",
                    f"{exported.size[0]}x{exported.size[1]}",
                    time.perf_counter() - started,
                )
                del image
        except RenderCancelled:
            report.cancelled = True
            result = BatchResult(input_path, output, "cancelled", "Отменено", time.perf_counter() - started)
            report.results.append(result)
            if on_result is not None:
                on_result(result)
            break
        except (DitherStudioError, OSError) as exc:
            result = BatchResult(input_path, output, "error", str(exc), time.perf_counter() - started)
        except Exception as exc:  # keep the batch alive on unexpected engine bugs
            result = BatchResult(
                input_path, output, "error", f"Внутренняя ошибка: {exc}", time.perf_counter() - started
            )
        if result.status == "ok":
            result.elapsed = time.perf_counter() - started
        report.results.append(result)
        if on_result is not None:
            on_result(result)
        if progress is not None:
            progress(index / total, f"[{index}/{total}] {result.status}")
    report.finished = datetime.now().isoformat(timespec="seconds")
    return report
