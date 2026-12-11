"""Zoomable preview canvas with checkerboard, pan and split comparison."""

from __future__ import annotations

import math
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
from PySide6.QtWidgets import QPushButton, QWidget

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


# Photoshop-style transform handles: eight squares around the selection box.
_HANDLES: tuple[tuple[str, float, float], ...] = (
    ("nw", 0.0, 0.0),
    ("n", 0.5, 0.0),
    ("ne", 1.0, 0.0),
    ("e", 1.0, 0.5),
    ("se", 1.0, 1.0),
    ("s", 0.5, 1.0),
    ("sw", 0.0, 1.0),
    ("w", 0.0, 0.5),
)
_HANDLE_CURSORS = {
    "nw": Qt.CursorShape.SizeFDiagCursor,
    "se": Qt.CursorShape.SizeFDiagCursor,
    "ne": Qt.CursorShape.SizeBDiagCursor,
    "sw": Qt.CursorShape.SizeBDiagCursor,
    "n": Qt.CursorShape.SizeVerCursor,
    "s": Qt.CursorShape.SizeVerCursor,
    "e": Qt.CursorShape.SizeHorCursor,
    "w": Qt.CursorShape.SizeHorCursor,
}
_HANDLE_SIZE = 9.0
_HIT_RADIUS = 10.0
_MIN_NORM = 0.002


def _points_of(mask: dict) -> list[QPointF]:
    raw = mask.get("points") or []
    points: list[QPointF] = []
    for item in raw:
        if isinstance(item, (list, tuple)) and len(item) >= 2:
            points.append(QPointF(float(item[0]), float(item[1])))
    if len(points) < 3:
        x = float(mask.get("x", 0.0))
        y = float(mask.get("y", 0.0))
        w = float(mask.get("w", 1.0))
        h = float(mask.get("h", 1.0))
        points = [QPointF(x, y), QPointF(x + w, y), QPointF(x + w, y + h), QPointF(x, y + h)]
    return points


def _is_poly(mask: dict) -> bool:
    return str(mask.get("shape", "rect")) == "poly"


def _bbox(points: list[QPointF]) -> tuple[float, float, float, float]:
    xs = [point.x() for point in points]
    ys = [point.y() for point in points]
    return min(xs), min(ys), max(xs), max(ys)


# Vertical offset of the empty-canvas hint; the open button sits just below it.
_EMPTY_HINT_SHIFT = 0.0


CANVAS_MATS: dict[str, str | None] = {
    "pink": None,       # uses theme COLORS["canvas"]
    "gray": "#808080",  # 18% neutral studio gray
    "dark": "#1F1C1D",  # neutral graphite
    "light": "#F5F3F4", # neutral light paper
}


class PreviewWidget(QWidget):
    zoomChanged = Signal(float)
    maskChanged = Signal(dict)
    guideMoved = Signal(float)
    openRequested = Signal()
    pasteRequested = Signal()
    sampleRequested = Signal()
    colorPicked = Signal(str)
    pixelHovered = Signal(str)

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
        self._hold_original = False
        self._canvas_mat = "pink"
        self._eyedropper = False
        self._split = 0.5
        self._dragging_pan = False
        self._dragging_split = False
        self._mask: dict | None = None
        self._wave: dict | None = None
        # Empty-state actions: open file, paste from clipboard, or load demo sample.
        self._open_button = QPushButton(tr("Открыть изображение…"), self)
        self._open_button.setObjectName("Accent")
        self._open_button.setCursor(Qt.CursorShape.PointingHandCursor)
        self._open_button.setToolTip(tr("Открыть изображение") + " (Ctrl+O)")
        self._open_button.clicked.connect(self.openRequested.emit)
        self._paste_button = QPushButton(tr("Вставить (Ctrl+V)"), self)
        self._paste_button.setCursor(Qt.CursorShape.PointingHandCursor)
        self._paste_button.setToolTip(tr("Открыть изображение из буфера обмена"))
        self._paste_button.clicked.connect(self.pasteRequested.emit)
        self._sample_button = QPushButton(tr("Открыть пример"), self)
        self._sample_button.setCursor(Qt.CursorShape.PointingHandCursor)
        self._sample_button.setToolTip(tr("Загрузить тестовое изображение для проверки эффектов"))
        self._sample_button.clicked.connect(self.sampleRequested.emit)
        self._drag_mask: str | None = None
        self._drag_guide = False
        self._mask_start: dict | None = None
        self._drag_handle: str | None = None
        self._drag_vertex: int | None = None
        self._lasso: list[QPointF] = []
        self._poly_pending: list[QPointF] = []
        self._poly_cursor: QPointF | None = None
        self._mask_draw_mode = False
        self._draw_hide_mask = False
        self._drag_hint: str | None = None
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
        self._update_open_button()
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
        self._reset_mask_gesture()
        self._update_open_button()
        self.update()

    def _update_open_button(self) -> None:
        """Show empty-canvas quick actions centered under the hint."""

        visible = not self.has_image
        for btn in (self._open_button, self._paste_button, self._sample_button):
            btn.setVisible(visible)
        if not visible:
            return
        center = self.viewport_rect().center()
        self._open_button.adjustSize()
        self._paste_button.adjustSize()
        self._sample_button.adjustSize()
        y_main = int(center.y() + _EMPTY_HINT_SHIFT + 26)
        self._open_button.move(int(center.x() - self._open_button.width() / 2), y_main)
        gap = 8
        row_w = self._paste_button.width() + gap + self._sample_button.width()
        x0 = int(center.x() - row_w / 2)
        y_sub = y_main + self._open_button.height() + 10
        self._paste_button.move(x0, y_sub)
        self._sample_button.move(x0 + self._paste_button.width() + gap, y_sub)

    def set_canvas_mat(self, mat_key: str) -> None:
        if mat_key not in CANVAS_MATS:
            mat_key = "pink"
        if mat_key == self._canvas_mat:
            return
        self._canvas_mat = mat_key
        self.update()

    def canvas_mat(self) -> str:
        return self._canvas_mat

    def set_eyedropper(self, enabled: bool) -> None:
        self._eyedropper = bool(enabled)
        if self._eyedropper:
            self.setCursor(QCursor(Qt.CursorShape.CrossCursor))
        else:
            self.unsetCursor()
            self.pixelHovered.emit("")
        self.update()

    def _sample_hex_at(self, position: QPointF) -> tuple[str, int, int] | None:
        if self._result is None:
            return None
        rect = self._image_rect()
        if not rect.contains(position) or rect.width() <= 0 or rect.height() <= 0:
            return None
        fx = (position.x() - rect.left()) / rect.width()
        fy = (position.y() - rect.top()) / rect.height()
        px = min(self._result.width() - 1, max(0, int(fx * self._result.width())))
        py = min(self._result.height() - 1, max(0, int(fy * self._result.height())))
        c = self._result.pixelColor(px, py)
        return f"#{c.red():02X}{c.green():02X}{c.blue():02X}", px, py

    def _reset_mask_gesture(self) -> None:
        self._drag_mask = None
        self._drag_handle = None
        self._drag_vertex = None
        self._mask_start = None
        self._lasso = []
        self._poly_pending = []
        self._poly_cursor = None
        self._drag_hint = None
        self._press_norm = None
        self._draw_hide_mask = False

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
        if self._mask is None:
            self._reset_mask_gesture()
            self._mask_draw_mode = False
            self._draw_hide_mask = False
        self.update()

    def mask_overlay(self) -> dict | None:
        return dict(self._mask) if self._mask else None

    def wave_overlay(self) -> dict | None:
        return dict(self._wave) if self._wave else None

    def start_mask_draw(self) -> None:
        """Arm the lasso/polygon tool for the next canvas gesture."""

        if self._mask is None:
            return
        self._mask_draw_mode = True
        self._draw_hide_mask = True
        self._lasso = []
        self._poly_pending = []
        self._poly_cursor = None
        self.setCursor(QCursor(Qt.CursorShape.CrossCursor))
        self.setFocus(Qt.FocusReason.MouseFocusReason)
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
        mat_hex = CANVAS_MATS.get(self._canvas_mat) or COLORS["canvas"]
        painter.fillRect(self.rect(), QColor(mat_hex))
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
        if self._hold_original and self._original is not None:
            painter.drawImage(rect, self._original)
            badge = QRectF(rect.left() + 10.0, rect.top() + 10.0, 92.0, 22.0)
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QColor(COLORS["accent"]))
            painter.drawRoundedRect(badge, 4.0, 4.0)
            painter.setPen(QColor(COLORS["on_accent"]))
            f = painter.font()
            f.setPixelSize(11)
            f.setBold(True)
            painter.setFont(f)
            painter.drawText(badge, Qt.AlignmentFlag.AlignCenter, tr("ОРИГИНАЛ"))
        elif self._compare and self._original is not None:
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

    def _screen_point(self, rect: QRectF, point: QPointF) -> QPointF:
        return QPointF(rect.left() + rect.width() * point.x(), rect.top() + rect.height() * point.y())

    def _mask_path_screen(self, mask: dict, rect: QRectF) -> QPainterPath:
        path = QPainterPath()
        path.setFillRule(Qt.FillRule.OddEvenFill)
        if _is_poly(mask):
            points = [self._screen_point(rect, point) for point in _points_of(mask)]
            if len(points) >= 3:
                path.moveTo(points[0])
                for point in points[1:]:
                    path.lineTo(point)
                path.closeSubpath()
            return path
        shape_rect = QRectF(
            rect.left() + rect.width() * float(mask["x"]),
            rect.top() + rect.height() * float(mask["y"]),
            rect.width() * float(mask["w"]),
            rect.height() * float(mask["h"]),
        )
        if mask.get("shape") == "ellipse":
            path.addEllipse(shape_rect)
        else:
            path.addRect(shape_rect)
        return path

    def _paint_overlays(self, painter: QPainter, rect: QRectF) -> None:
        if self._mask is not None and not self._draw_hide_mask:
            mask = self._mask
            path = self._mask_path_screen(mask, rect)
            accent = QColor(COLORS["accent"])
            painter.save()
            painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
            outside = QPainterPath()
            outside.addRect(rect)
            outside = outside.subtracted(path)
            shade = QColor(32, 10, 20, 107)
            painter.fillPath(outside, shade)
            # Marching ants: a dark hairline under a dashed white one reads on
            # both light and dark pictures, like a classic selection outline.
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(0, 0, 0, 170), 1.0))
            painter.drawPath(path)
            ants = QPen(QColor(255, 255, 255), 1.0, Qt.PenStyle.DashLine)
            ants.setDashPattern([4.0, 4.0])
            painter.setPen(ants)
            painter.drawPath(path)

            painter.setPen(QPen(accent, 1.4))
            painter.setBrush(QColor(COLORS["surface"]))
            if not _is_poly(mask):
                for _name, fx, fy in _HANDLES:
                    center = QPointF(
                        rect.left() + rect.width() * (float(mask["x"]) + float(mask["w"]) * fx),
                        rect.top() + rect.height() * (float(mask["y"]) + float(mask["h"]) * fy),
                    )
                    painter.drawRect(
                        QRectF(
                            center.x() - _HANDLE_SIZE / 2.0,
                            center.y() - _HANDLE_SIZE / 2.0,
                            _HANDLE_SIZE,
                            _HANDLE_SIZE,
                        )
                    )
            if _is_poly(mask):
                painter.setPen(QPen(accent, 1.6))
                painter.setBrush(QColor(COLORS["accent"]))
                for point in _points_of(mask):
                    center = self._screen_point(rect, point)
                    painter.drawEllipse(center, 3.2, 3.2)
                painter.setBrush(QColor(COLORS["surface"]))
            painter.restore()

        if self._lasso:
            painter.save()
            painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
            path = QPainterPath()
            first = self._screen_point(rect, self._lasso[0])
            path.moveTo(first)
            for point in self._lasso[1:]:
                path.lineTo(self._screen_point(rect, point))
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(0, 0, 0, 170), 1.0))
            painter.drawPath(path)
            ants = QPen(QColor(255, 255, 255), 1.2, Qt.PenStyle.DashLine)
            ants.setDashPattern([4.0, 4.0])
            painter.setPen(ants)
            painter.drawPath(path)
            painter.setBrush(QColor(COLORS["accent"]))
            painter.setPen(Qt.PenStyle.NoPen)
            painter.drawEllipse(first, 3.5, 3.5)
            painter.restore()

        if self._poly_pending:
            painter.save()
            painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
            path = QPainterPath()
            first = self._screen_point(rect, self._poly_pending[0])
            path.moveTo(first)
            for point in self._poly_pending[1:]:
                path.lineTo(self._screen_point(rect, point))
            if self._poly_cursor is not None:
                path.lineTo(self._screen_point(rect, self._poly_cursor))
            path.lineTo(first)
            fill = QColor(COLORS["accent"])
            fill.setAlpha(20)
            painter.fillPath(path, fill)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QPen(QColor(COLORS["accent"]), 1.4, Qt.PenStyle.DashLine))
            painter.drawPath(path)
            painter.setBrush(QColor(COLORS["surface"]))
            painter.setPen(QPen(QColor(COLORS["accent"]), 1.4))
            for point in self._poly_pending:
                painter.drawEllipse(self._screen_point(rect, point), 3.5, 3.5)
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

        if self._drag_hint and self._mask is not None:
            self._paint_hint(painter, rect)

    def _paint_hint(self, painter: QPainter, rect: QRectF) -> None:
        assert self._drag_hint is not None
        painter.save()
        painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        font = painter.font()
        font.setPixelSize(11)
        painter.setFont(font)
        metrics = painter.fontMetrics()
        text = self._drag_hint
        width = metrics.horizontalAdvance(text) + 14.0
        height = metrics.height() + 8.0
        x = rect.left() + rect.width() * float(self._mask["x"])
        y = rect.top() + rect.height() * float(self._mask["y"]) - height - 8.0
        if y < rect.top() + 2.0:
            y = rect.top() + rect.height() * (float(self._mask["y"]) + float(self._mask["h"])) + 8.0
        x = min(max(rect.left() + 2.0, x), rect.right() - width - 2.0)
        y = min(max(rect.top() + 2.0, y), rect.bottom() - height - 2.0)
        badge = QRectF(x, y, width, height)
        background = QColor(COLORS["surface"])
        background.setAlpha(235)
        painter.setBrush(background)
        painter.setPen(QPen(QColor(COLORS["line"]), 1.0))
        painter.drawRoundedRect(badge, 4.0, 4.0)
        painter.setPen(QColor(COLORS["text"]))
        painter.drawText(badge.adjusted(7.0, 0.0, -5.0, 0.0), Qt.AlignmentFlag.AlignVCenter, text)
        painter.restore()

    def _paint_empty(self, painter: QPainter) -> None:
        painter.setPen(QColor(COLORS["muted"]))
        font = painter.font()
        font.setPixelSize(18)
        painter.setFont(font)
        painter.drawText(
            self.viewport_rect().translated(0.0, _EMPTY_HINT_SHIFT - 18.0),
            Qt.AlignmentFlag.AlignCenter,
            tr("Откройте изображение\nили перетащите файл сюда"),
        )

    # -- interaction ------------------------------------------------------
    def resizeEvent(self, event) -> None:  # noqa: N802
        super().resizeEvent(event)
        if self._fit_mode:
            self.fit()
        self._update_open_button()

    def showEvent(self, event) -> None:  # noqa: N802
        super().showEvent(event)
        self._update_open_button()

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
            if self._eyedropper or (event.modifiers() & Qt.KeyboardModifier.AltModifier):
                sampled = self._sample_hex_at(position)
                if sampled is not None:
                    hex_code, _px, _py = sampled
                    self.colorPicked.emit(hex_code)
                    if self._eyedropper and not (event.modifiers() & Qt.KeyboardModifier.ShiftModifier):
                        self.set_eyedropper(False)
                    return
            if self._compare and abs(position.x() - self._split_screen_x()) <= 14:
                self._dragging_split = True
                self.setCursor(QCursor(Qt.CursorShape.SplitHCursor))
                return
            if self._wave is not None and self._near_wave(position):
                self._drag_guide = True
                self.setCursor(self._wave_cursor())
                return
            if self._mask is not None:
                norm = self._normalized(position)
                if self._poly_pending:
                    if norm is not None:
                        self._add_polygon_point(norm)
                    return
                if self._mask_draw_mode and norm is not None:
                    self._start_new_mask(norm, event.modifiers())
                    return
                hit = self._mask_hit(position)
                if hit is not None:
                    if hit.startswith("v:"):
                        self._drag_vertex = int(hit[2:])
                        self._mask_start = dict(self._mask)
                        self._press_norm = norm
                    elif hit.startswith("h:"):
                        self._drag_handle = hit[2:]
                        self._mask_start = dict(self._mask)
                        self._press_norm = norm
                    elif hit.startswith("e:") and norm is not None:
                        _prefix, edge_text, t_text = hit.split(":")
                        edge = int(edge_text)
                        t = float(t_text)
                        points = _points_of(self._mask)
                        start_point = points[edge]
                        end_point = points[(edge + 1) % len(points)]
                        inserted = QPointF(
                            start_point.x() + (end_point.x() - start_point.x()) * t,
                            start_point.y() + (end_point.y() - start_point.y()) * t,
                        )
                        points.insert(edge + 1, inserted)
                        payload = self._polygon_payload(points, dict(self._mask))
                        if payload is None:
                            return
                        self._mask = payload
                        self.maskChanged.emit(dict(self._mask))
                        self._mask_start = dict(payload)
                        self._drag_vertex = edge + 1
                        self._press_norm = norm
                    else:
                        self._drag_mask = "move"
                        self._mask_start = dict(self._mask)
                        self._press_norm = norm
                    return
                if norm is not None:
                    self._start_new_mask(norm, event.modifiers())
                    return
            self._dragging_pan = True
            self._last_mouse = position
            self.setCursor(QCursor(Qt.CursorShape.ClosedHandCursor))
        elif event.button() == Qt.MouseButton.MiddleButton:
            self._dragging_pan = True
            self._last_mouse = position
            self.setCursor(QCursor(Qt.CursorShape.ClosedHandCursor))

    def _start_new_mask(self, norm: QPointF, modifiers: Qt.KeyboardModifier) -> None:
        assert self._mask is not None
        self._press_norm = norm
        self._mask_start = dict(self._mask)
        if _is_poly(self._mask):
            self._lasso = [QPointF(norm)]
            self._drag_mask = "lasso"
        else:
            self._drag_mask = "draw"
        self._mask_draw_mode = False
        self._draw_hide_mask = True
        self.setCursor(QCursor(Qt.CursorShape.CrossCursor))

    def _add_polygon_point(self, norm: QPointF) -> None:
        if len(self._poly_pending) >= 3:
            rect = self._image_rect()
            first = self._screen_point(rect, self._poly_pending[0])
            cursor = self._screen_point(rect, norm)
            if math.hypot(first.x() - cursor.x(), first.y() - cursor.y()) <= 12.0:
                self._finish_polygon()
                return
        self._poly_pending.append(QPointF(norm))
        self._poly_cursor = QPointF(norm)
        self.update()

    def _finish_polygon(self) -> None:
        if len(self._poly_pending) < 3:
            self._poly_pending = []
            self._poly_cursor = None
            self.update()
            return
        points = self._simplify(self._poly_pending)
        self._poly_pending = []
        self._poly_cursor = None
        self._draw_hide_mask = False
        self._emit_polygon(points, simplify=False)

    def mouseMoveEvent(self, event) -> None:  # noqa: N802
        position = event.position()
        if self._eyedropper and self.has_image:
            sampled = self._sample_hex_at(position)
            if sampled is not None:
                hex_code, px, py = sampled
                self.pixelHovered.emit(f"x={px}, y={py} · {hex_code}")
            else:
                self.pixelHovered.emit("")
            return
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
        if self._poly_pending:
            norm = self._normalized(position)
            self._poly_cursor = norm
            self.update()
            return
        if (self._drag_mask or self._drag_handle is not None or self._drag_vertex is not None) and (
            self._mask is not None and self._press_norm is not None
        ):
            norm = self._normalized(position)
            if norm is not None:
                if self._drag_mask == "lasso":
                    self._extend_lasso(position, norm)
                else:
                    self._update_mask_drag(norm, event.modifiers())
                self.update()
            return
        if self._dragging_pan:
            delta = position - self._last_mouse
            self._last_mouse = position
            self._pan += delta
            self._fit_mode = False
            self.update()
            return
        self._update_cursor(position)

    def _extend_lasso(self, position: QPointF, norm: QPointF) -> None:
        if not self._lasso:
            self._lasso = [QPointF(norm)]
            return
        rect = self._image_rect()
        last = self._screen_point(rect, self._lasso[-1])
        if math.hypot(position.x() - last.x(), position.y() - last.y()) >= 2.0:
            self._lasso.append(QPointF(norm))

    def _update_mask_drag(self, norm: QPointF, modifiers: Qt.KeyboardModifier) -> None:
        assert self._mask is not None and self._mask_start is not None and self._press_norm is not None
        start = self._mask_start
        shift = bool(modifiers & Qt.KeyboardModifier.ShiftModifier)
        alt = bool(modifiers & Qt.KeyboardModifier.AltModifier)
        if self._drag_vertex is not None:
            points = _points_of(start)
            index = max(0, min(len(points) - 1, self._drag_vertex))
            points[index] = QPointF(
                min(1.0, max(0.0, norm.x())),
                min(1.0, max(0.0, norm.y())),
            )
            self._emit_polygon(points, source=start, simplify=False)
            return
        if self._drag_handle is not None:
            box = self._resize_box(start, self._drag_handle, norm, shift, alt)
            if _is_poly(start):
                points = self._scaled_points(start, box)
                self._emit_polygon(points, source=start, simplify=False)
            else:
                self._mask = {
                    "shape": start.get("shape", "rect"),
                    "x": box[0],
                    "y": box[1],
                    "w": box[2],
                    "h": box[3],
                    "feather": start.get("feather", 0.0),
                    "invert": start.get("invert", False),
                }
                self._set_hint(box)
                self.maskChanged.emit(dict(self._mask))
            return
        if self._drag_mask == "move":
            dx = norm.x() - self._press_norm.x()
            dy = norm.y() - self._press_norm.y()
            box = self._clamp_box(
                float(start["x"]) + dx,
                float(start["y"]) + dy,
                float(start["w"]),
                float(start["h"]),
            )
            if _is_poly(start):
                points = self._translated_points(start, box[0] - float(start["x"]), box[1] - float(start["y"]))
                self._emit_polygon(points, source=start, simplify=False)
            else:
                self._mask = {
                    "shape": start.get("shape", "rect"),
                    "x": box[0],
                    "y": box[1],
                    "w": box[2],
                    "h": box[3],
                    "feather": start.get("feather", 0.0),
                    "invert": start.get("invert", False),
                }
                self._set_hint(box)
                self.maskChanged.emit(dict(self._mask))
            return
        if self._drag_mask == "draw":
            dx = float(norm.x() - self._press_norm.x())
            dy = float(norm.y() - self._press_norm.y())
            width_px, height_px = self._full_size
            if shift:
                # A square in image pixels, like the marquee tool with Shift.
                side = max(abs(dx) * max(1, width_px), abs(dy) * max(1, height_px))
                dx = math.copysign(side / max(1, width_px), dx or 1.0)
                dy = math.copysign(side / max(1, height_px), dy or 1.0)
            if alt:
                x0 = self._press_norm.x() - abs(dx)
                x1 = self._press_norm.x() + abs(dx)
                y0 = self._press_norm.y() - abs(dy)
                y1 = self._press_norm.y() + abs(dy)
            else:
                x0 = min(self._press_norm.x(), self._press_norm.x() + dx)
                x1 = max(self._press_norm.x(), self._press_norm.x() + dx)
                y0 = min(self._press_norm.y(), self._press_norm.y() + dy)
                y1 = max(self._press_norm.y(), self._press_norm.y() + dy)
            box = self._clamp_box(x0, y0, x1 - x0, y1 - y0)
            self._mask = {
                "shape": start.get("shape", "rect"),
                "x": box[0],
                "y": box[1],
                "w": box[2],
                "h": box[3],
                "feather": start.get("feather", 0.0),
                "invert": start.get("invert", False),
            }
            self._set_hint(box)
            self.maskChanged.emit(dict(self._mask))

    def _clamp_box(self, x: float, y: float, w: float, h: float) -> tuple[float, float, float, float]:
        x = min(1.0 - _MIN_NORM, max(0.0, x))
        y = min(1.0 - _MIN_NORM, max(0.0, y))
        w = min(1.0 - x, max(_MIN_NORM, w))
        h = min(1.0 - y, max(_MIN_NORM, h))
        return x, y, w, h

    def _resize_box(
        self,
        start: dict,
        handle: str,
        norm: QPointF,
        shift: bool,
        alt: bool,
    ) -> tuple[float, float, float, float]:
        x0 = float(start["x"])
        y0 = float(start["y"])
        x1 = x0 + float(start["w"])
        y1 = y0 + float(start["h"])
        cx = (x0 + x1) / 2.0
        cy = (y0 + y1) / 2.0
        nx = min(1.0, max(0.0, norm.x()))
        ny = min(1.0, max(0.0, norm.y()))
        left, right, top, bottom = x0, x1, y0, y1
        if "w" in handle:
            left = nx
            if alt:
                right = 2.0 * cx - nx
        if "e" in handle:
            right = nx
            if alt:
                left = 2.0 * cx - nx
        if "n" in handle:
            top = ny
            if alt:
                bottom = 2.0 * cy - ny
        if "s" in handle:
            bottom = ny
            if alt:
                top = 2.0 * cy - ny
        if shift and len(handle) == 2:
            width_px, height_px = self._full_size
            aspect = (float(start["w"]) * max(1, width_px)) / max(
                1.0, float(start["h"]) * max(1, height_px)
            )
            width = abs(right - left) * max(1, width_px)
            height = abs(bottom - top) * max(1, height_px)
            if aspect <= 0.0:
                aspect = 1.0
            if width >= height * aspect:
                height = width / aspect
            else:
                width = height * aspect
            sign_x = 1.0 if right >= left else -1.0
            sign_y = 1.0 if bottom >= top else -1.0
            if "w" in handle:
                left = right - sign_x * width / max(1, width_px)
            else:
                right = left + sign_x * width / max(1, width_px)
            if "n" in handle:
                top = bottom - sign_y * height / max(1, height_px)
            else:
                bottom = top + sign_y * height / max(1, height_px)
        left = min(max(0.0, left), 1.0 - _MIN_NORM)
        top = min(max(0.0, top), 1.0 - _MIN_NORM)
        right = min(max(left + _MIN_NORM, right), 1.0)
        bottom = min(max(top + _MIN_NORM, bottom), 1.0)
        return left, top, right - left, bottom - top

    def _scaled_points(self, source: dict, box: tuple[float, float, float, float]) -> list[QPointF]:
        points = _points_of(source)
        old_x = float(source["x"])
        old_y = float(source["y"])
        old_w = max(_MIN_NORM, float(source["w"]))
        old_h = max(_MIN_NORM, float(source["h"]))
        x, y, w, h = box
        return [
            QPointF(
                min(1.0, max(0.0, x + (point.x() - old_x) / old_w * w)),
                min(1.0, max(0.0, y + (point.y() - old_y) / old_h * h)),
            )
            for point in points
        ]

    def _translated_points(self, source: dict, dx: float, dy: float) -> list[QPointF]:
        return [
            QPointF(
                min(1.0, max(0.0, point.x() + dx)),
                min(1.0, max(0.0, point.y() + dy)),
            )
            for point in _points_of(source)
        ]

    def _polygon_payload(self, points: list[QPointF], source: dict | None = None) -> dict | None:
        if len(points) < 3:
            return None
        x0, y0, x1, y1 = _bbox(points)
        box = self._clamp_box(x0, y0, x1 - x0, y1 - y0)
        start = source or self._mask_start or self._mask or {}
        return {
            "shape": "poly",
            "x": box[0],
            "y": box[1],
            "w": box[2],
            "h": box[3],
            "feather": float(start.get("feather", 0.0)) if isinstance(start, dict) else 0.0,
            "invert": bool(start.get("invert", False)) if isinstance(start, dict) else False,
            "points": [[point.x(), point.y()] for point in points],
        }

    def _emit_polygon(
        self,
        points: list[QPointF],
        source: dict | None = None,
        *,
        simplify: bool = True,
    ) -> None:
        if simplify:
            points = self._simplify(points)
        payload = self._polygon_payload(points, source)
        if payload is None:
            return
        self._mask = payload
        self._set_hint((payload["x"], payload["y"], payload["w"], payload["h"]))
        self.maskChanged.emit(dict(self._mask))

    def _set_hint(self, box: tuple[float, float, float, float]) -> None:
        width = int(round(box[2] * self._full_size[0]))
        height = int(round(box[3] * self._full_size[1]))
        self._drag_hint = f"{width} × {height} px"

    def _simplify(self, points: list[QPointF]) -> list[QPointF]:
        if len(points) <= 3:
            return [QPointF(point) for point in points]
        rect = self._image_rect()
        sx = max(1.0, rect.width())
        sy = max(1.0, rect.height())

        def distance(point: QPointF, start: QPointF, end: QPointF) -> float:
            px, py = point.x() * sx, point.y() * sy
            ax, ay = start.x() * sx, start.y() * sy
            bx, by = end.x() * sx, end.y() * sy
            dx, dy = bx - ax, by - ay
            if dx == 0.0 and dy == 0.0:
                return math.hypot(px - ax, py - ay)
            t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
            return math.hypot(px - (ax + t * dx), py - (ay + t * dy))

        def rdp(seq: list[QPointF], epsilon: float) -> list[QPointF]:
            if len(seq) < 3:
                return list(seq)
            start, end = seq[0], seq[-1]
            worst = 0.0
            index = 0
            for i in range(1, len(seq) - 1):
                value = distance(seq[i], start, end)
                if value > worst:
                    worst = value
                    index = i
            if worst > epsilon:
                left = rdp(seq[: index + 1], epsilon)
                right = rdp(seq[index:], epsilon)
                return left[:-1] + right
            return [start, end]

        simplified = rdp(points, 1.2)
        return simplified if len(simplified) >= 3 else [QPointF(point) for point in points]

    def mouseReleaseEvent(self, event) -> None:  # noqa: N802
        if self._drag_mask == "lasso" and self._lasso:
            points = self._lasso
            self._lasso = []
            if len(points) >= 3 and self._polygon_area(points) > 1e-6:
                self._emit_polygon(points)
                self._draw_hide_mask = False
            elif self._press_norm is not None:
                self._poly_pending = [QPointF(self._press_norm)]
                self._poly_cursor = QPointF(self._press_norm)
            self.update()
        self._dragging_pan = False
        self._dragging_split = False
        if self._drag_mask == "draw":
            self._draw_hide_mask = False
        self._drag_mask = None
        self._drag_guide = False
        self._drag_handle = None
        self._drag_vertex = None
        self._mask_start = None
        self._press_norm = None
        self._drag_hint = None
        self._update_cursor(event.position())
        self.update()

    def _polygon_area(self, points: list[QPointF]) -> float:
        area = 0.0
        for index, point in enumerate(points):
            nxt = points[(index + 1) % len(points)]
            area += point.x() * nxt.y() - nxt.x() * point.y()
        return abs(area) / 2.0

    def keyPressEvent(self, event) -> None:  # noqa: N802
        if event.key() == Qt.Key.Key_Backslash and not event.isAutoRepeat() and self._original is not None:
            self._hold_original = True
            self.update()
            return
        if event.key() == Qt.Key.Key_Escape and self._eyedropper:
            self.set_eyedropper(False)
            return
        if self._mask is not None:
            if event.key() in (Qt.Key.Key_Return, Qt.Key.Key_Enter):
                if self._poly_pending:
                    self._finish_polygon()
                    return
            if event.key() == Qt.Key.Key_Escape:
                if self._poly_pending or self._lasso or self._mask_draw_mode or self._draw_hide_mask:
                    self._poly_pending = []
                    self._poly_cursor = None
                    self._lasso = []
                    self._mask_draw_mode = False
                    self._draw_hide_mask = False
                    self._update_cursor(self._last_mouse)
                    self.update()
                    return
            if event.key() in (Qt.Key.Key_Left, Qt.Key.Key_Right, Qt.Key.Key_Up, Qt.Key.Key_Down):
                step = 10.0 if event.modifiers() & Qt.KeyboardModifier.ShiftModifier else 1.0
                dx = 0.0
                dy = 0.0
                if event.key() == Qt.Key.Key_Left:
                    dx = -step / max(1, self._full_size[0])
                elif event.key() == Qt.Key.Key_Right:
                    dx = step / max(1, self._full_size[0])
                elif event.key() == Qt.Key.Key_Up:
                    dy = -step / max(1, self._full_size[1])
                else:
                    dy = step / max(1, self._full_size[1])
                self._nudge_mask(dx, dy)
                return
        super().keyPressEvent(event)

    def keyReleaseEvent(self, event) -> None:  # noqa: N802
        if event.key() == Qt.Key.Key_Backslash and not event.isAutoRepeat() and self._hold_original:
            self._hold_original = False
            self.update()
            return
        super().keyReleaseEvent(event)

    def _nudge_mask(self, dx: float, dy: float) -> None:
        if self._mask is None:
            return
        start = dict(self._mask)
        box = self._clamp_box(
            float(start["x"]) + dx,
            float(start["y"]) + dy,
            float(start["w"]),
            float(start["h"]),
        )
        if _is_poly(start):
            points = self._translated_points(start, box[0] - float(start["x"]), box[1] - float(start["y"]))
            self._emit_polygon(points, source=start, simplify=False)
        else:
            self._mask = {
                "shape": start.get("shape", "rect"),
                "x": box[0],
                "y": box[1],
                "w": box[2],
                "h": box[3],
                "feather": start.get("feather", 0.0),
                "invert": start.get("invert", False),
            }
            self.maskChanged.emit(dict(self._mask))
        self.update()

    def mouseDoubleClickEvent(self, event) -> None:  # noqa: N802
        if self._poly_pending:
            self._finish_polygon()
            return
        self.fit()

    def _update_cursor(self, position: QPointF) -> None:
        self._last_mouse = position
        if self._compare and self.has_image and abs(position.x() - self._split_screen_x()) <= 14:
            self.setCursor(QCursor(Qt.CursorShape.SplitHCursor))
        elif self._wave is not None and self._near_wave(position):
            self.setCursor(self._wave_cursor())
        elif self._poly_pending or self._lasso or self._mask_draw_mode:
            self.setCursor(QCursor(Qt.CursorShape.CrossCursor))
        elif self._mask is not None:
            hit = self._mask_hit(position)
            if hit is not None:
                if hit.startswith("v:"):
                    self.setCursor(QCursor(Qt.CursorShape.CrossCursor))
                elif hit.startswith("e:"):
                    self.setCursor(QCursor(Qt.CursorShape.PointingHandCursor))
                elif hit.startswith("h:"):
                    self.setCursor(QCursor(_HANDLE_CURSORS.get(hit[2:], Qt.CursorShape.ArrowCursor)))
                else:
                    self.setCursor(QCursor(Qt.CursorShape.SizeAllCursor))
            else:
                self.setCursor(QCursor(Qt.CursorShape.CrossCursor))
        else:
            self.setCursor(QCursor(Qt.CursorShape.ArrowCursor))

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
        if self._mask is None:
            return None
        rect = self._image_rect()
        mask = self._mask
        if _is_poly(mask):
            points = _points_of(mask)
            screen = [self._screen_point(rect, point) for point in points]
            for index, center in enumerate(screen):
                if math.hypot(position.x() - center.x(), position.y() - center.y()) <= 8.0:
                    return f"v:{index}"
            for index in range(len(screen)):
                start = screen[index]
                end = screen[(index + 1) % len(screen)]
                dx = end.x() - start.x()
                dy = end.y() - start.y()
                length_sq = dx * dx + dy * dy
                if length_sq <= 0:
                    continue
                t = ((position.x() - start.x()) * dx + (position.y() - start.y()) * dy) / length_sq
                if t <= 0.04 or t >= 0.96:
                    continue
                nearest = QPointF(start.x() + t * dx, start.y() + t * dy)
                if math.hypot(position.x() - nearest.x(), position.y() - nearest.y()) <= 7.0:
                    return f"e:{index}:{t:.6f}"
        else:
            for name, fx, fy in _HANDLES:
                center = QPointF(
                    rect.left() + rect.width() * (float(mask["x"]) + float(mask["w"]) * fx),
                    rect.top() + rect.height() * (float(mask["y"]) + float(mask["h"]) * fy),
                )
                if math.hypot(position.x() - center.x(), position.y() - center.y()) <= _HIT_RADIUS:
                    return f"h:{name}"
        if self._mask_path_screen(mask, rect).contains(position):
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
