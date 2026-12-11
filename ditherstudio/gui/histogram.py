"""Compact RGB / Luminance histogram widget for the desktop sidebar.

Computes 128-bin distributions with NumPy (sub-millisecond on preview buffers)
and paints them with QPainter using the active Rose Quartz theme tokens.
"""

from __future__ import annotations

import numpy as np
from PySide6.QtCore import QPointF, Qt
from PySide6.QtGui import QColor, QPainter, QPainterPath, QPen
from PySide6.QtWidgets import QWidget

from ..core.color import luminance
from ..core.image import ImageData
from .i18n import tr
from .theme import COLORS

BINS = 128


def compute_histogram(rgb: np.ndarray, bins: int = BINS) -> dict[str, np.ndarray]:
    """Return normalised [0, 1] luminance and R/G/B histograms for an sRGB float array."""

    arr = np.asarray(rgb, dtype=np.float32)
    if arr.size == 0:
        zeros = np.zeros(bins, dtype=np.float32)
        return {"luma": zeros, "r": zeros, "g": zeros, "b": zeros}

    # Subsample huge arrays so histogram updates stay < 1 ms even at 4K.
    h, w = arr.shape[:2]
    step = max(1, int(max(h, w) // 512))
    sample = np.clip(arr[::step, ::step], 0.0, 1.0)
    luma = luminance(sample)

    def _hist(channel: np.ndarray) -> np.ndarray:
        counts, _ = np.histogram(channel, bins=bins, range=(0.0, 1.0))
        counts = counts.astype(np.float32)
        peak = float(counts.max())
        if peak > 0.0:
            counts /= peak
        return counts

    return {
        "luma": _hist(luma),
        "r": _hist(sample[:, :, 0]),
        "g": _hist(sample[:, :, 1]),
        "b": _hist(sample[:, :, 2]),
    }


class HistogramWidget(QWidget):
    """Click to toggle between Luminance and RGB overlay mode."""

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setFixedHeight(64)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self._mode = "rgb"  # "rgb" | "luma"
        self._bins: dict[str, np.ndarray] | None = None
        self._update_tooltip()

    def _update_tooltip(self) -> None:
        mode_name = "RGB" if self._mode == "rgb" else tr("Яркость")
        self.setToolTip(
            tr("Гистограмма ({mode}) — нажмите, чтобы переключить RGB / Яркость").format(
                mode=mode_name
            )
        )

    def set_image(self, image: ImageData | None) -> None:
        if image is None or image.rgb.size == 0:
            self._bins = None
        else:
            self._bins = compute_histogram(image.rgb)
        self.update()

    def clear(self) -> None:
        self._bins = None
        self.update()

    def mousePressEvent(self, event) -> None:  # noqa: N802
        if event.button() == Qt.MouseButton.LeftButton:
            self._mode = "luma" if self._mode == "rgb" else "rgb"
            self._update_tooltip()
            self.update()
            return
        super().mousePressEvent(event)

    def paintEvent(self, event) -> None:  # noqa: N802
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        rect = self.rect().adjusted(0, 0, -1, -1)
        painter.setPen(QPen(QColor(COLORS["line_soft"]), 1))
        painter.setBrush(QColor(COLORS["surface_2"]))
        painter.drawRoundedRect(rect, 5, 5)

        # Subtle quarter grid lines
        grid_pen = QPen(QColor(COLORS["line_soft"]), 1)
        painter.setPen(grid_pen)
        for frac in (0.25, 0.5, 0.75):
            gx = rect.left() + int(rect.width() * frac)
            painter.drawLine(gx, rect.top() + 3, gx, rect.bottom() - 3)

        if not self._bins:
            painter.setPen(QColor(COLORS["faint"]))
            painter.drawText(rect, Qt.AlignmentFlag.AlignCenter, tr("Нет данных"))
            painter.end()
            return

        inner = rect.adjusted(4, 6, -4, -4)
        w = max(1.0, float(inner.width()))
        h = max(1.0, float(inner.height()))

        def _draw_curve(values: np.ndarray, stroke: QColor, fill: QColor | None = None) -> None:
            n = len(values)
            if n < 2:
                return
            path = QPainterPath()
            path.moveTo(QPointF(inner.left(), inner.bottom()))
            for i, v in enumerate(values):
                x = inner.left() + (i / (n - 1)) * w
                y = inner.bottom() - float(v) * h
                path.lineTo(QPointF(x, y))
            path.lineTo(QPointF(inner.right(), inner.bottom()))
            path.closeSubpath()
            if fill is not None:
                painter.fillPath(path, fill)
            painter.setPen(QPen(stroke, 1.2))
            line = QPainterPath()
            for i, v in enumerate(values):
                x = inner.left() + (i / (n - 1)) * w
                y = inner.bottom() - float(v) * h
                if i == 0:
                    line.moveTo(QPointF(x, y))
                else:
                    line.lineTo(QPointF(x, y))
            painter.drawPath(line)

        if self._mode == "rgb":
            channels = (
                ("r", QColor(196, 56, 86, 170), QColor(196, 56, 86, 42)),
                ("g", QColor(52, 132, 92, 170), QColor(52, 132, 92, 40)),
                ("b", QColor(64, 108, 184, 170), QColor(64, 108, 184, 42)),
            )
            for key, stroke, fill in channels:
                _draw_curve(self._bins[key], stroke, fill)
        luma_stroke = QColor(COLORS["accent"] if self._mode == "luma" else COLORS["muted"])
        luma_fill = QColor(COLORS["accent"])
        luma_fill.setAlpha(58 if self._mode == "luma" else 24)
        _draw_curve(self._bins["luma"], luma_stroke, luma_fill)
        painter.end()
