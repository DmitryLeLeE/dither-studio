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
    QPainterPath,
    QPen,
    QPixmap,
)
from PySide6.QtWidgets import QWidget

from ..core.image import ImageData
from .i18n import tr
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
    maskChanged = Signal(dict)
    guideMoved = Signal(float)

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
        self._mask: dict | None = None
        self._wave: dict | None = None
        self._drag_mask: str | None = None
        self._drag_guide = False
        self._mask_start: dict | None = None
        self._press_norm: QPointF | None = None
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
        self._mask = None
        self._wave = None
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

    def set_overlays(self, *, mask: dict | None = None, wave: dict | None = None) -> None:
        """Show the selected step's mask and/or wave axis on the canvas."""

        self._mask = dict(mask) if mask else None
        self._wave = dict(wave) if wave else None
        self.update()

    def mask_overlay(self) -> dict | None:
        return dict(self._mask) if self._mask else None

    def wave_overlay(self) -> dict | None:
        return dict(self._wave) if self._wave else None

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
        self._paint_overlays(painter, rect)
        painter.end()

    def _paint_overlays(self, painter: QPainter, rect: QRectF) -> None:
        if self._mask is not None:
            mask = self._mask
            shape_rect = QRectF(
                rect.left() + rect.width() * float(mask["x"]),
                rect.top() + rect.height() * float(mask["y"]),
                rect.width() * float(mask["w"]),
                rect.height() * float(mask["h"]),
            )
            accent = QColor(COLORS["accent"])
            fill = QColor(accent)
            fill.setAlpha(22)
            painter.save()
            painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
            path = QPainterPath()
            if mask.get("shape") == "ellipse":
                path.addEllipse(shape_rect)
            else:
                path.addRect(shape_rect)
            painter.fillPath(path, fill)
            pen = QPen(accent, 1.5, Qt.PenStyle.DashLine)
            painter.setPen(pen)
            painter.drawPath(path)
            painter.setPen(QPen(accent, 2))
            painter.setBrush(QColor(COLORS["surface"]))
            handle_y = shape_rect.center().y()
            painter.drawRect(QRectF(shape_rect.right() - 4, handle_y - 6, 8, 12))
            painter.restore()
        if self._wave is not None:
            direction = self._wave.get("direction", "vertical")
            position = float(self._wave.get("position", 0.5))
            accent = QColor(COLORS["accent"])
            painter.save()
            painter.setPen(QPen(accent, 1.5, Qt.PenStyle.DashLine))
            if direction == "horizontal":
                y = rect.top() + rect.height() * position
                painter.drawLine(QPointF(rect.left(), y), QPointF(rect.right(), y))
                painter.setBrush(QColor(COLORS["surface"]))
                painter.setPen(QPen(accent, 2))
                painter.drawRect(QRectF(rect.center().x() - 6, y - 4, 12, 8))
            else:
                x = rect.left() + rect.width() * position
                painter.drawLine(QPointF(x, rect.top()), QPointF(x, rect.bottom()))
                painter.setBrush(QColor(COLORS["surface"]))
                painter.setPen(QPen(accent, 2))
                painter.drawRect(QRectF(x - 4, rect.center().y() - 6, 8, 12))
            painter.restore()

    def _paint_empty(self, painter: QPainter) -> None:
        painter.setPen(QColor(COLORS["muted"]))
        font = painter.font()
        font.setPixelSize(18)
        painter.setFont(font)
        painter.drawText(
            self.viewport_rect(),
            Qt.AlignmentFlag.AlignCenter,
            tr("Откройте изображение\nили перетащите файл сюда"),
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
            if self._wave is not None and self._near_wave(position):
                self._drag_guide = True
                self.setCursor(self._wave_cursor())
                return
            if self._mask is not None:
                hit = self._mask_hit(position)
                if hit is not None:
                    self._drag_mask = hit
                    self._mask_start = dict(self._mask)
                    self._press_norm = self._normalized(position)
                    return
                norm = self._normalized(position)
                if norm is not None:
                    self._drag_mask = "draw"
                    self._mask_start = {
                        "shape": self._mask.get("shape", "rect"),
                        "x": norm.x(),
                        "y": norm.y(),
                        "w": 0.001,
                        "h": 0.001,
                        "feather": self._mask.get("feather", 0.0),
                        "invert": self._mask.get("invert", False),
                    }
                    self._press_norm = norm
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
        if self._drag_guide and self._wave is not None:
            norm = self._normalized(position)
            if norm is not None:
                value = norm.y() if self._wave.get("direction") == "horizontal" else norm.x()
                value = float(min(1.0, max(0.0, value)))
                self._wave["position"] = value
                self.guideMoved.emit(value)
                self.update()
            return
        if self._drag_mask and self._mask is not None and self._press_norm is not None:
            norm = self._normalized(position)
            if norm is not None:
                start = self._mask_start or dict(self._mask)
                if self._drag_mask == "right":
                    width = float(min(1.0 - start["x"], max(0.02, norm.x() - start["x"])))
                    self._mask["w"] = width
                elif self._drag_mask == "draw":
                    x0 = float(min(self._press_norm.x(), norm.x()))
                    y0 = float(min(self._press_norm.y(), norm.y()))
                    x1 = float(max(self._press_norm.x(), norm.x()))
                    y1 = float(max(self._press_norm.y(), norm.y()))
                    self._mask["x"] = max(0.0, min(0.999, x0))
                    self._mask["y"] = max(0.0, min(0.999, y0))
                    self._mask["w"] = max(0.001, min(1.0 - self._mask["x"], x1 - x0))
                    self._mask["h"] = max(0.001, min(1.0 - self._mask["y"], y1 - y0))
                else:
                    dx = norm.x() - self._press_norm.x()
                    dy = norm.y() - self._press_norm.y()
                    self._mask["x"] = float(min(1.0 - start["w"], max(0.0, start["x"] + dx)))
                    self._mask["y"] = float(min(1.0 - start["h"], max(0.0, start["y"] + dy)))
                self.maskChanged.emit(dict(self._mask))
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
        elif self._wave is not None and self._near_wave(position):
            self.setCursor(self._wave_cursor())
        elif self._mask is not None and self._mask_hit(position) == "right":
            self.setCursor(QCursor(Qt.CursorShape.SizeHorCursor))
        elif self._mask is not None and self._mask_hit(position) == "move":
            self.setCursor(QCursor(Qt.CursorShape.SizeAllCursor))
        else:
            self.setCursor(QCursor(Qt.CursorShape.ArrowCursor))

    def mouseReleaseEvent(self, event) -> None:  # noqa: N802
        self._dragging_pan = False
        self._dragging_split = False
        self._drag_mask = None
        self._drag_guide = False
        self._mask_start = None
        self._press_norm = None
        self.setCursor(QCursor(Qt.CursorShape.ArrowCursor))

    def mouseDoubleClickEvent(self, event) -> None:  # noqa: N802
        self.fit()

    def _split_screen_x(self) -> float:
        rect = self._image_rect()
        return rect.left() + rect.width() * self._split

    def _normalized(self, position: QPointF) -> QPointF | None:
        rect = self._image_rect()
        if rect.width() <= 0 or rect.height() <= 0 or not rect.contains(position):
            return None
        return QPointF(
            (position.x() - rect.left()) / rect.width(),
            (position.y() - rect.top()) / rect.height(),
        )

    def _mask_rect_screen(self) -> QRectF | None:
        if self._mask is None:
            return None
        rect = self._image_rect()
        return QRectF(
            rect.left() + rect.width() * float(self._mask["x"]),
            rect.top() + rect.height() * float(self._mask["y"]),
            rect.width() * float(self._mask["w"]),
            rect.height() * float(self._mask["h"]),
        )

    def _mask_hit(self, position: QPointF) -> str | None:
        shape_rect = self._mask_rect_screen()
        if shape_rect is None:
            return None
        if abs(position.x() - shape_rect.right()) <= 12 and (
            shape_rect.top() - 10 <= position.y() <= shape_rect.bottom() + 10
        ):
            return "right"
        if shape_rect.contains(position):
            return "move"
        return None

    def _wave_line_screen(self) -> tuple[bool, float]:
        rect = self._image_rect()
        assert self._wave is not None
        if self._wave.get("direction") == "horizontal":
            return True, rect.top() + rect.height() * float(self._wave.get("position", 0.5))
        return False, rect.left() + rect.width() * float(self._wave.get("position", 0.5))

    def _near_wave(self, position: QPointF) -> bool:
        horizontal, value = self._wave_line_screen()
        if horizontal:
            return abs(position.y() - value) <= 12
        return abs(position.x() - value) <= 12

    def _wave_cursor(self) -> QCursor:
        horizontal, _value = self._wave_line_screen()
        return QCursor(
            Qt.CursorShape.SizeVerCursor if horizontal else Qt.CursorShape.SizeHorCursor
        )
