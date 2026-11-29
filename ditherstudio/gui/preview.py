"""Zoomable preview canvas with checkerboard, pan and split comparison."""

from __future__ import annotations

from typing import Optional

import numpy as np
from PySide6.QtCore import QPointF, QRectF, Qt, Signal
from PySide6.QtGui import (
    QBrush,
    QColor,
    QCursor,
    QImage,
    QPainter,
    QPen,
    QPixmap,
)
from PySide6.QtWidgets import QWidget

from ..core.image import ImageData
from .theme import COLORS


def qimage_from_imagedata(image: ImageData) -> QImage:
    data, has_alpha = image.to_uint8(background=None)
    data = np.ascontiguousarray(data)
    height, width = data.shape[:2]
    if has_alpha:
        qimage = QImage(data.data, width, height, int(data.strides[0]), QImage.Format.Format_RGBA8888)
    else:
        qimage = QImage(data.data, width, height, int(data.strides[0]), QImage.Format.Format_RGB888)
    return qimage.copy()


def _checker_brush() -> QBrush:
    size = 16
    pixmap = QPixmap(size * 2, size * 2)
    pixmap.fill(QColor(COLORS["check_a"]))
    painter = QPainter(pixmap)
    painter.fillRect(0, 0, size, size, QColor(COLORS["check_b"]))
    painter.fillRect(size, size, size, size, QColor(COLORS["check_b"]))
    painter.end()
    return QBrush(pixmap)


class PreviewWidget(QWidget):
    zoomChanged = Signal(float)

    MIN_ZOOM = 0.02
    MAX_ZOOM = 32.0

    def __init__(self, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self.setMinimumSize(320, 240)
        self.setMouseTracking(True)
        self.setFocusPolicy(Qt.FocusPolicy.StrongFocus)
        self.setAttribute(Qt.WidgetAttribute.WA_OpaquePaintEvent, True)
        self._result: QImage | None = None
        self._original: QImage | None = None
        self._full_size = (0, 0)
        self._zoom = 1.0
        self._pan = QPointF(0.0, 0.0)
        self._fit_mode = True
        self._compare = False
        self._split = 0.5
        self._dragging_pan = False
        self._dragging_split = False
        self._last_mouse = QPointF()
        self._bottom_inset = 0
        self._checker = _checker_brush()
        self._checker_key = (COLORS["check_a"], COLORS["check_b"])

    def _ensure_checker(self) -> None:
        key = (COLORS["check_a"], COLORS["check_b"])
        if key != self._checker_key:
            self._checker = _checker_brush()
            self._checker_key = key

    def refresh_theme(self) -> None:
        self._ensure_checker()
        self.update()

    # -- public API -------------------------------------------------------
    def set_images(self, result: QImage, original: QImage, full_size: tuple[int, int]) -> None:
        self._result = result
        self._original = original
        self._full_size = full_size
        if self._fit_mode:
            self.fit()
        self.update()

    def clear(self) -> None:
        self._result = None
        self._original = None
        self._full_size = (0, 0)
        self._zoom = 1.0
        self._pan = QPointF(0.0, 0.0)
        self._fit_mode = True
        self._split = 0.5
        self.update()

    @property
    def has_image(self) -> bool:
        return self._result is not None

    def result_image(self) -> QImage | None:
        """The rendered preview image, used for project thumbnails."""

        return self._result

    @property
    def zoom(self) -> float:
        return self._zoom

    @property
    def full_size(self) -> tuple[int, int]:
        return self._full_size

    def set_compare(self, enabled: bool) -> None:
        self._compare = bool(enabled)
        self.update()

    @property
    def compare(self) -> bool:
        return self._compare

    def set_bottom_inset(self, value: int) -> None:
        """Reserve space for the floating stage bar so the image is not clipped."""

        value = max(0, int(value))
        if value == self._bottom_inset:
            return
        self._bottom_inset = value
        if self._fit_mode:
            self.fit()
        self.update()

    @property
    def bottom_inset(self) -> int:
        return self._bottom_inset

    def viewport_rect(self) -> QRectF:
        return QRectF(0.0, 0.0, float(self.width()), float(max(1, self.height() - self._bottom_inset)))

    def fit(self) -> None:
        self._fit_mode = True
        if not self._full_size[0] or not self._full_size[1]:
            return
        viewport = self.viewport_rect()
        available_w = max(32, viewport.width() - 48)
        available_h = max(32, viewport.height() - 48)
        zoom = min(available_w / self._full_size[0], available_h / self._full_size[1], 1.0)
        self._zoom = max(self.MIN_ZOOM, zoom)
        self._pan = QPointF(0.0, 0.0)
        self.zoomChanged.emit(self._zoom)
        self.update()

    def set_zoom(self, zoom: float, anchor: QPointF | None = None) -> None:
        if not self.has_image:
            return
        new_zoom = float(min(self.MAX_ZOOM, max(self.MIN_ZOOM, zoom)))
        if abs(new_zoom - self._zoom) < 1e-9:
            return
        if anchor is None:
            anchor = QPointF(self.width() / 2.0, self.height() / 2.0)
        top_left = self._image_rect().topLeft()
        image_point = QPointF(
            (anchor.x() - top_left.x()) / self._zoom,
            (anchor.y() - top_left.y()) / self._zoom,
        )
        self._zoom = new_zoom
        self._fit_mode = False
        new_display_w = self._full_size[0] * self._zoom
        new_display_h = self._full_size[1] * self._zoom
        centered = QPointF(
            (self.width() - new_display_w) / 2.0,
            (self.height() - new_display_h) / 2.0,
        )
        desired = QPointF(anchor.x() - image_point.x() * new_zoom, anchor.y() - image_point.y() * new_zoom)
        self._pan = desired - centered
        self.zoomChanged.emit(self._zoom)
        self.update()

    def zoom_in(self) -> None:
        self.set_zoom(self._zoom * 1.25)

    def zoom_out(self) -> None:
        self.set_zoom(self._zoom / 1.25)

    def actual_size(self) -> None:
        self.set_zoom(1.0)

    # -- geometry ---------------------------------------------------------
    def _image_rect(self) -> QRectF:
        if not self._full_size[0]:
            return QRectF()
        display_w = self._full_size[0] * self._zoom
        display_h = self._full_size[1] * self._zoom
        viewport = self.viewport_rect()
        left = viewport.left() + (viewport.width() - display_w) / 2.0 + self._pan.x()
        top = viewport.top() + (viewport.height() - display_h) / 2.0 + self._pan.y()
        return QRectF(left, top, display_w, display_h)

    # -- painting ---------------------------------------------------------
    def paintEvent(self, event) -> None:  # noqa: N802
        self._ensure_checker()
        painter = QPainter(self)
        painter.fillRect(self.rect(), QColor(COLORS["canvas"]))
        if self._result is None:
            self._paint_empty(painter)
            painter.end()
            return
        rect = self._image_rect()
        painter.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)
        shadow = QColor(COLORS["shadow"])
        for step, alpha in ((18, 26), (10, 34), (4, 48)):
            shadow.setAlpha(alpha)
            painter.fillRect(rect.adjusted(-step, -step + 6, step, step + 6), shadow)
        painter.fillRect(rect, self._checker)
        if self._compare and self._original is not None:
            painter.drawImage(rect, self._original)
            split_x = rect.left() + rect.width() * self._split
            painter.save()
            painter.setClipRect(QRectF(split_x, rect.top(), rect.right() - split_x, rect.height()))
            painter.drawImage(rect, self._result)
            painter.restore()
            painter.setPen(QPen(QColor(COLORS["accent"]), 1.5))
            painter.drawLine(QPointF(split_x, rect.top()), QPointF(split_x, rect.bottom()))
            painter.setBrush(QColor(COLORS["accent"]))
            painter.setPen(Qt.PenStyle.NoPen)
            painter.drawEllipse(QPointF(split_x, rect.center().y()), 10.0, 10.0)
            painter.setPen(QPen(QColor(COLORS["on_accent"]), 2))
            painter.drawLine(QPointF(split_x - 4, rect.center().y()), QPointF(split_x - 1, rect.center().y()))
            painter.drawLine(QPointF(split_x + 1, rect.center().y()), QPointF(split_x + 4, rect.center().y()))
        else:
            painter.drawImage(rect, self._result)

        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.setPen(QPen(QColor(COLORS["line"]), 1))
        painter.drawRect(rect.adjusted(-0.5, -0.5, 0.5, 0.5))
        painter.end()

    def _paint_empty(self, painter: QPainter) -> None:
        painter.setPen(QColor(COLORS["muted"]))
        font = painter.font()
        font.setPixelSize(18)
        painter.setFont(font)
        painter.drawText(
            self.viewport_rect(),
            Qt.AlignmentFlag.AlignCenter,
            "Откройте изображение\nили перетащите файл сюда",
        )

    # -- interaction ------------------------------------------------------
    def resizeEvent(self, event) -> None:  # noqa: N802
        super().resizeEvent(event)
        if self._fit_mode:
            self.fit()

    def wheelEvent(self, event) -> None:  # noqa: N802
        if not self.has_image:
            return
        steps = event.angleDelta().y() / 120.0
        if steps == 0:
            return
        factor = 1.25**steps
        self.set_zoom(self._zoom * factor, event.position())
        event.accept()

    def mousePressEvent(self, event) -> None:  # noqa: N802
        if not self.has_image:
            return
        position = event.position()
        if event.button() == Qt.MouseButton.LeftButton:
            if self._compare and abs(position.x() - self._split_screen_x()) <= 14:
                self._dragging_split = True
                self.setCursor(QCursor(Qt.CursorShape.SplitHCursor))
                return
            self._dragging_pan = True
            self._last_mouse = position
            self.setCursor(QCursor(Qt.CursorShape.ClosedHandCursor))
        elif event.button() == Qt.MouseButton.MiddleButton:
            self._dragging_pan = True
            self._last_mouse = position
            self.setCursor(QCursor(Qt.CursorShape.ClosedHandCursor))

    def mouseMoveEvent(self, event) -> None:  # noqa: N802
        position = event.position()
        if self._dragging_split:
            rect = self._image_rect()
            if rect.width() > 0:
                self._split = float(min(0.98, max(0.02, (position.x() - rect.left()) / rect.width())))
                self.update()
            return
        if self._dragging_pan:
            delta = position - self._last_mouse
            self._last_mouse = position
            self._pan += delta
            self._fit_mode = False
            self.update()
            return
        if self._compare and self.has_image and abs(position.x() - self._split_screen_x()) <= 14:
            self.setCursor(QCursor(Qt.CursorShape.SplitHCursor))
        else:
            self.setCursor(QCursor(Qt.CursorShape.ArrowCursor))

    def mouseReleaseEvent(self, event) -> None:  # noqa: N802
        self._dragging_pan = False
        self._dragging_split = False
        self.setCursor(QCursor(Qt.CursorShape.ArrowCursor))

    def mouseDoubleClickEvent(self, event) -> None:  # noqa: N802
        self.fit()

    def _split_screen_x(self) -> float:
        rect = self._image_rect()
        return rect.left() + rect.width() * self._split
