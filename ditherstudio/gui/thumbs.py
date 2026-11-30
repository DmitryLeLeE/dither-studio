"""Background thumbnails and live previews for the effect explorer.

Rendering thirty-one previews on the UI thread would stall the window for a
second or two, so both thumbnails and the live preview of the selected effect
are produced in a thread pool.  Results carry a generation number: a preview
requested for the previous selection is dropped when the user moves on.
"""

from __future__ import annotations

from PySide6.QtCore import QObject, QRunnable, QThreadPool, Signal
from PySide6.QtGui import QImage

from ..core.image import ImageData
from ..core.previews import PREVIEW_MAX, THUMB_SIZE, preview as render_preview
from ..core.previews import thumbnail as render_thumbnail


def to_qimage(array) -> QImage:
    """Copy an RGB/RGBA uint8 array into a detached QImage."""

    height, width = array.shape[:2]
    if array.ndim == 3 and array.shape[2] == 4:
        image = QImage(
            array.tobytes(), width, height, width * 4, QImage.Format.Format_RGBA8888
        )
    else:
        image = QImage(
            array.tobytes(), width, height, width * 3, QImage.Format.Format_RGB888
        )
    return image.copy()


class _ThumbSignals(QObject):
    ready = Signal(str, object)
    failed = Signal(str, str)


class _ThumbTask(QRunnable):
    def __init__(self, type_id: str, size: int, scale: float) -> None:
        super().__init__()
        self.type_id = type_id
        self.size = size
        self.scale = scale
        self.signals = _ThumbSignals()
        self.setAutoDelete(True)

    def run(self) -> None:
        try:
            from ..core import previews as module

            cached = module.load_cached(self.type_id, self.size)
            if cached is None:
                cached = render_thumbnail(self.type_id, self.size)
                try:
                    module.store_cached(self.type_id, cached, self.size)
                except module.PreviewError:
                    pass
            self.signals.ready.emit(self.type_id, to_qimage(cached))
        except Exception as exc:  # noqa: BLE001 - превью не должно ронять окно
            self.signals.failed.emit(self.type_id, str(exc))


class _PreviewSignals(QObject):
    ready = Signal(int, str, object)
    failed = Signal(int, str, str)


class _PreviewTask(QRunnable):
    def __init__(self, generation: int, type_id: str, image: ImageData, max_dim: int) -> None:
        super().__init__()
        self.generation = generation
        self.type_id = type_id
        self.image = image
        self.max_dim = max_dim
        self.signals = _PreviewSignals()
        self.setAutoDelete(True)

    def run(self) -> None:
        try:
            array = render_preview(self.type_id, self.image, max_dim=self.max_dim)
            self.signals.ready.emit(self.generation, self.type_id, to_qimage(array))
        except Exception as exc:  # noqa: BLE001
            self.signals.failed.emit(self.generation, self.type_id, str(exc))


class EffectPreviews(QObject):
    """Produces gallery thumbnails and the live preview of one effect."""

    thumbnailReady = Signal(str, object)
    thumbnailFailed = Signal(str, str)
    previewReady = Signal(str, object)
    previewFailed = Signal(str, str)

    def __init__(self, parent: QObject | None = None) -> None:
        super().__init__(parent)
        self._pool = QThreadPool(self)
        self._pool.setMaxThreadCount(2)
        self._queued: set[str] = set()
        self._generation = 0
        self._image: ImageData | None = None

    # -- thumbnails -------------------------------------------------------
    def request_thumbnails(self, type_ids) -> None:
        for type_id in type_ids:
            if type_id in self._queued:
                continue
            self._queued.add(type_id)
            task = _ThumbTask(type_id, THUMB_SIZE, 1.0)
            task.signals.ready.connect(self._on_thumb_ready)
            task.signals.failed.connect(self._on_thumb_failed)
            self._pool.start(task)

    def _on_thumb_ready(self, type_id: str, image) -> None:
        self._queued.discard(type_id)
        self.thumbnailReady.emit(type_id, image)

    def _on_thumb_failed(self, type_id: str, message: str) -> None:
        self._queued.discard(type_id)
        self.thumbnailFailed.emit(type_id, message)

    # -- live preview ------------------------------------------------------
    def set_source(self, image: ImageData | None) -> None:
        self._image = image

    def request_preview(self, type_id: str | None) -> None:
        self._generation += 1
        if type_id is None or self._image is None:
            return
        task = _PreviewTask(self._generation, type_id, self._image, PREVIEW_MAX)
        task.signals.ready.connect(self._on_preview_ready)
        task.signals.failed.connect(self._on_preview_failed)
        self._pool.start(task)

    def _on_preview_ready(self, generation: int, type_id: str, image) -> None:
        if generation == self._generation:
            self.previewReady.emit(type_id, image)

    def _on_preview_failed(self, generation: int, type_id: str, message: str) -> None:
        if generation == self._generation:
            self.previewFailed.emit(type_id, message)

    def shutdown(self) -> None:
        self._generation += 1
        self._pool.clear()
        self._pool.waitForDone(2000)
