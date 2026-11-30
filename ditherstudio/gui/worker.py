"""Background workers: preview, full-resolution export and image loading.

Qt must never process a 4K image on the GUI thread.  Every long operation runs
in a ``QThreadPool``; stale results are discarded by generation counters and
running previews are cancelled through a shared int32 flag.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
from PySide6.QtCore import QObject, QRunnable, QThreadPool, QTimer, Signal

from ..core.errors import DitherStudioError, RenderCancelled
from ..core.image import ImageData, load_image, load_image_bytes
from ..core.pipeline import Pipeline
from ..core.batch import BatchOptions, run_batch
from ..core.renderer import (
    ExportResult,
    RenderResult,
    export_image,
    new_cancel_flag,
    render_full,
    render_preview,
)


class _PreviewSignals(QObject):
    finished = Signal(int, object)
    failed = Signal(int, str)
    progress = Signal(int, int, str)
    cancelled = Signal(int)


class _PreviewTask(QRunnable):
    def __init__(
        self,
        generation: int,
        image: ImageData,
        pipeline: Pipeline,
        max_dim: int,
        full: bool = False,
        tint=None,
        cache=None,
        global_mask=None,
    ) -> None:
        super().__init__()
        self.generation = generation
        self.image = image
        self.pipeline = pipeline
        self.max_dim = max_dim
        self.full = full
        self.tint = tint
        self.cache = cache
        self.global_mask = global_mask
        self.cancel = new_cancel_flag()
        self.signals = _PreviewSignals()
        self.setAutoDelete(True)

    def run(self) -> None:
        if self.cancel[0]:
            self.signals.cancelled.emit(self.generation)
            return

        def progress(fraction: float, message: str) -> None:
            self.signals.progress.emit(self.generation, int(round(fraction * 100)), message)

        try:
            if self.full:
                result = render_full(
                    self.image,
                    self.pipeline,
                    cancel=self.cancel,
                    progress=progress,
                    stage="Полный просмотр",
                    tint=self.tint,
                    global_mask=self.global_mask,
                )
            else:
                result = render_preview(
                    self.image,
                    self.pipeline,
                    max_dim=self.max_dim,
                    cancel=self.cancel,
                    progress=progress,
                    tint=self.tint,
                    cache=self.cache,
                    global_mask=self.global_mask,
                )
            self.signals.finished.emit(self.generation, result)
        except RenderCancelled:
            self.signals.cancelled.emit(self.generation)
        except DitherStudioError as exc:
            self.signals.failed.emit(self.generation, str(exc))
        except Exception as exc:  # keep the GUI alive on engine bugs
            self.signals.failed.emit(self.generation, f"Внутренняя ошибка рендера: {exc}")


class PreviewManager(QObject):
    finished = Signal(int, object)
    failed = Signal(int, str)
    progress = Signal(int, int, str)

    def __init__(self, parent: QObject | None = None) -> None:
        super().__init__(parent)
        self._pool = QThreadPool(self)
        self._pool.setMaxThreadCount(1)
        self._timer = QTimer(self)
        self._timer.setSingleShot(True)
        self._timer.setInterval(110)
        self._timer.timeout.connect(self._start)
        self._pending: tuple[ImageData, Pipeline, int, bool, object, object, object] | None = None
        self._generation = 0
        self._active_generation = -1
        self._task: _PreviewTask | None = None
        self._tasks: dict[int, _PreviewTask] = {}

    def request(
        self,
        image: ImageData,
        pipeline: Pipeline,
        max_dim: int,
        *,
        full: bool = False,
        tint=None,
        cache=None,
        global_mask=None,
    ) -> None:
        if self._task is not None:
            self._task.cancel[0] = 1
        self._active_generation = -1
        self._generation += 1
        self._pending = (image, pipeline, int(max_dim), bool(full), tint, cache, global_mask)
        self._timer.start()

    def _start(self) -> None:
        if self._pending is None:
            return
        image, pipeline, max_dim, full, tint, cache, global_mask = self._pending
        self._pending = None
        self._generation += 1
        generation = self._generation
        self._active_generation = generation
        task = _PreviewTask(
            generation, image, pipeline, max_dim, full, tint, cache, global_mask
        )
        task.signals.finished.connect(self._on_finished)
        task.signals.failed.connect(self._on_failed)
        task.signals.progress.connect(self._on_progress)
        task.signals.cancelled.connect(self._on_cancelled)
        self._task = task
        self._tasks[generation] = task
        self._pool.start(task)

    def _on_finished(self, generation: int, result: RenderResult) -> None:
        self._tasks.pop(generation, None)
        if generation != self._active_generation:
            return
        self.finished.emit(generation, result)

    def _on_failed(self, generation: int, message: str) -> None:
        self._tasks.pop(generation, None)
        if generation != self._active_generation:
            return
        self.failed.emit(generation, message)

    def _on_progress(self, generation: int, percent: int, message: str) -> None:
        if generation != self._active_generation:
            return
        self.progress.emit(generation, percent, message)

    def _on_cancelled(self, generation: int) -> None:
        self._tasks.pop(generation, None)

    def cancel(self) -> None:
        self._timer.stop()
        self._pending = None
        self._active_generation = -1
        if self._task is not None:
            self._task.cancel[0] = 1

    def shutdown(self) -> None:
        self.cancel()
        self._pool.clear()
        self._pool.waitForDone(3000)


class _ExportSignals(QObject):
    finished = Signal(int, object)
    failed = Signal(int, str)
    progress = Signal(int, int, str)


class _ExportTask(QRunnable):
    def __init__(
        self,
        generation: int,
        image: ImageData,
        pipeline: Pipeline,
        path: Path,
        options: dict,
        tint=None,
        global_mask=None,
    ) -> None:
        super().__init__()
        self.generation = generation
        self.image = image
        self.pipeline = pipeline
        self.path = path
        self.options = dict(options)
        self.tint = tint
        self.global_mask = global_mask
        self.cancel = new_cancel_flag()
        self.signals = _ExportSignals()

    def run(self) -> None:
        def progress(fraction: float, message: str) -> None:
            self.signals.progress.emit(self.generation, int(round(fraction * 100)), message)

        try:
            result = export_image(
                self.image,
                self.pipeline,
                self.path,
                cancel=self.cancel,
                progress=progress,
                tint=self.tint,
                global_mask=self.global_mask,
                **self.options,
            )
            self.signals.finished.emit(self.generation, result)
        except RenderCancelled:
            self.signals.failed.emit(self.generation, "Экспорт отменён")
        except DitherStudioError as exc:
            self.signals.failed.emit(self.generation, str(exc))
        except Exception as exc:
            self.signals.failed.emit(self.generation, f"Внутренняя ошибка экспорта: {exc}")


class ExportManager(QObject):
    finished = Signal(int, object)
    failed = Signal(int, str)
    progress = Signal(int, int, str)

    def __init__(self, parent: QObject | None = None) -> None:
        super().__init__(parent)
        self._pool = QThreadPool(self)
        self._pool.setMaxThreadCount(1)
        self._generation = 0
        self._task: _ExportTask | None = None

    def start(
        self,
        image: ImageData,
        pipeline: Pipeline,
        path: Path,
        *,
        quality: int = 95,
        background: str = "#FFFFFF",
        overwrite: bool = False,
        tint=None,
        options: dict | None = None,
        global_mask=None,
    ) -> int:
        if self._task is not None:
            self._task.cancel[0] = 1
        self._generation += 1
        generation = self._generation
        export_options = {
            "quality": int(quality),
            "background": background,
            "overwrite": bool(overwrite),
        }
        if options:
            export_options.update(options)
        task = _ExportTask(generation, image, pipeline, path, export_options, tint, global_mask)
        task.signals.finished.connect(self._on_finished)
        task.signals.failed.connect(self._on_failed)
        task.signals.progress.connect(self.progress.emit)
        self._task = task
        self._pool.start(task)
        return generation

    def _on_finished(self, generation: int, result: ExportResult) -> None:
        if generation == self._generation:
            self._task = None
            self.finished.emit(generation, result)

    def _on_failed(self, generation: int, message: str) -> None:
        if generation == self._generation:
            self._task = None
            self.failed.emit(generation, message)

    def cancel(self) -> None:
        if self._task is not None:
            self._task.cancel[0] = 1

    def shutdown(self) -> None:
        self.cancel()
        self._pool.clear()
        self._pool.waitForDone(3000)


class _SvgTask(QRunnable):
    """Render the pipeline and write a vector document without blocking the UI."""

    def __init__(
        self,
        generation: int,
        image: ImageData,
        pipeline: Pipeline,
        path: Path,
        options,
        tint=None,
        global_mask=None,
        overwrite: bool = False,
    ) -> None:
        super().__init__()
        self.generation = generation
        self.image = image
        self.pipeline = pipeline
        self.path = path
        self.options = options
        self.tint = tint
        self.global_mask = global_mask
        self.overwrite = overwrite
        self.cancel = new_cancel_flag()
        self.signals = _ExportSignals()
        self.setAutoDelete(True)

    def run(self) -> None:
        from ..core.renderer import export_svg

        def progress(fraction: float, message: str) -> None:
            self.signals.progress.emit(self.generation, int(round(fraction * 100)), message)

        try:
            result = export_svg(
                self.image,
                self.pipeline,
                self.path,
                options=self.options,
                cancel=self.cancel,
                progress=progress,
                tint=self.tint,
                global_mask=self.global_mask,
                overwrite=self.overwrite,
            )
            self.signals.finished.emit(self.generation, result)
        except RenderCancelled:
            self.signals.failed.emit(self.generation, "Экспорт отменён")
        except DitherStudioError as exc:
            self.signals.failed.emit(self.generation, str(exc))
        except Exception as exc:  # keep the GUI alive on vectoriser bugs
            self.signals.failed.emit(self.generation, f"Внутренняя ошибка векторизации: {exc}")


class SvgManager(QObject):
    """Cancellable SVG export with the same signals as :class:`ExportManager`."""

    finished = Signal(int, object)
    failed = Signal(int, str)
    progress = Signal(int, int, str)

    def __init__(self, parent: QObject | None = None) -> None:
        super().__init__(parent)
        self._pool = QThreadPool(self)
        self._pool.setMaxThreadCount(1)
        self._generation = 0
        self._task: _SvgTask | None = None

    def start(
        self,
        image: ImageData,
        pipeline: Pipeline,
        path: Path,
        *,
        options,
        tint=None,
        global_mask=None,
        overwrite: bool = False,
    ) -> int:
        if self._task is not None:
            self._task.cancel[0] = 1
        self._generation += 1
        generation = self._generation
        task = _SvgTask(
            generation, image, pipeline, path, options, tint, global_mask, overwrite
        )
        task.signals.finished.connect(self._on_finished)
        task.signals.failed.connect(self._on_failed)
        task.signals.progress.connect(self.progress.emit)
        self._task = task
        self._pool.start(task)
        return generation

    def _on_finished(self, generation: int, result) -> None:
        if generation == self._generation:
            self._task = None
            self.finished.emit(generation, result)

    def _on_failed(self, generation: int, message: str) -> None:
        if generation == self._generation:
            self._task = None
            self.failed.emit(generation, message)

    def cancel(self) -> None:
        if self._task is not None:
            self._task.cancel[0] = 1

    def shutdown(self) -> None:
        self.cancel()
        self._pool.clear()
        self._pool.waitForDone(3000)


class _LoadSignals(QObject):
    loaded = Signal(int, object)
    failed = Signal(int, str)


class _LoadTask(QRunnable):
    def __init__(self, generation: int, path: Path | None, data: bytes | None = None, name: str = "") -> None:
        super().__init__()
        self.generation = generation
        self.path = path
        self.data = data
        self.name = name
        self.signals = _LoadSignals()

    def run(self) -> None:
        try:
            if self.data is not None:
                image = load_image_bytes(self.data, name=self.name or "image")
            else:
                image = load_image(self.path)
            self.signals.loaded.emit(self.generation, image)
        except DitherStudioError as exc:
            self.signals.failed.emit(self.generation, str(exc))
        except Exception as exc:
            self.signals.failed.emit(self.generation, f"Не удалось открыть файл: {exc}")


class LoadManager(QObject):
    loaded = Signal(int, object)
    failed = Signal(int, str)

    def __init__(self, parent: QObject | None = None) -> None:
        super().__init__(parent)
        self._pool = QThreadPool(self)
        self._pool.setMaxThreadCount(1)
        self._generation = 0
        self._task: _LoadTask | None = None

    def load(self, path: str | Path) -> int:
        return self._start(Path(path), None, "")

    def load_bytes(self, data: bytes, name: str = "image") -> int:
        return self._start(None, data, name)

    def _start(self, path: Path | None, data: bytes | None, name: str) -> int:
        self._generation += 1
        generation = self._generation
        task = _LoadTask(generation, path, data, name)
        task.signals.loaded.connect(self._on_loaded)
        task.signals.failed.connect(self._on_failed)
        self._task = task
        self._pool.start(task)
        return generation

    def _on_loaded(self, generation: int, image: ImageData) -> None:
        if generation == self._generation:
            self._task = None
            self.loaded.emit(generation, image)

    def _on_failed(self, generation: int, message: str) -> None:
        if generation == self._generation:
            self._task = None
            self.failed.emit(generation, message)

    def shutdown(self) -> None:
        self._pool.clear()
        self._pool.waitForDone(3000)


class _BatchSignals(QObject):
    finished = Signal(int, object)
    failed = Signal(int, str)
    progress = Signal(int, int, str)


class _BatchTask(QRunnable):
    def __init__(
        self,
        generation: int,
        source: Path,
        pipeline: Pipeline,
        options: BatchOptions,
        preset_name: str,
        tint=None,
        global_mask=None,
    ) -> None:
        super().__init__()
        self.generation = generation
        self.source = source
        self.pipeline = pipeline
        self.options = options
        self.preset_name = preset_name
        self.tint = tint
        self.global_mask = global_mask
        self.cancel = new_cancel_flag()
        self.signals = _BatchSignals()

    def run(self) -> None:
        def progress(fraction: float, message: str) -> None:
            self.signals.progress.emit(self.generation, int(round(fraction * 100)), message)

        try:
            report = run_batch(
                self.source,
                self.pipeline,
                self.options,
                preset_name=self.preset_name,
                progress=progress,
                cancel=self.cancel,
                tint=self.tint,
                global_mask=self.global_mask,
            )
            self.signals.finished.emit(self.generation, report)
        except DitherStudioError as exc:
            self.signals.failed.emit(self.generation, str(exc))
        except Exception as exc:
            self.signals.failed.emit(self.generation, f"Внутренняя ошибка пакетной обработки: {exc}")


class BatchManager(QObject):
    finished = Signal(int, object)
    failed = Signal(int, str)
    progress = Signal(int, int, str)

    def __init__(self, parent: QObject | None = None) -> None:
        super().__init__(parent)
        self._pool = QThreadPool(self)
        self._pool.setMaxThreadCount(1)
        self._generation = 0
        self._task: _BatchTask | None = None

    def start(
        self,
        source: Path,
        pipeline: Pipeline,
        options: BatchOptions,
        *,
        preset_name: str = "",
        tint=None,
        global_mask=None,
    ) -> int:
        if self._task is not None:
            self._task.cancel[0] = 1
        self._generation += 1
        generation = self._generation
        task = _BatchTask(generation, source, pipeline, options, preset_name, tint, global_mask)
        task.signals.finished.connect(self._on_finished)
        task.signals.failed.connect(self._on_failed)
        task.signals.progress.connect(self.progress.emit)
        self._task = task
        self._pool.start(task)
        return generation

    def _on_finished(self, generation: int, report) -> None:
        if generation == self._generation:
            self._task = None
            self.finished.emit(generation, report)

    def _on_failed(self, generation: int, message: str) -> None:
        if generation == self._generation:
            self._task = None
            self.failed.emit(generation, message)

    def cancel(self) -> None:
        if self._task is not None:
            self._task.cancel[0] = 1

    def shutdown(self) -> None:
        self.cancel()
        self._pool.clear()
        self._pool.waitForDone(3000)
