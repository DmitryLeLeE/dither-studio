"""Vector icons drawn with QPainter (no external asset files)."""

from __future__ import annotations

import math
from functools import lru_cache

from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import (
    QColor,
    QIcon,
    QPainter,
    QPainterPath,
    QPen,
    QPixmap,
    QPolygonF,
)
from PySide6.QtWidgets import QApplication

from .theme import COLORS


@lru_cache(maxsize=256)
def make_icon(name: str, color: str | None = None, size: int = 64) -> QIcon:
    color = color or COLORS["text"]
    pixmap = QPixmap(size, size)
    pixmap.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.scale(size / 64.0, size / 64.0)
    pen = QPen(
        QColor(color),
        4.2,
        Qt.PenStyle.SolidLine,
        Qt.PenCapStyle.RoundCap,
        Qt.PenJoinStyle.RoundJoin,
    )
    painter.setPen(pen)
    painter.setBrush(Qt.BrushStyle.NoBrush)
    _draw(painter, name, color)
    painter.end()
    return QIcon(pixmap)


def _draw(p: QPainter, name: str, color: str) -> None:
    if name == "open":
        path = QPainterPath()
        path.moveTo(8, 22)
        path.lineTo(8, 48)
        path.lineTo(56, 48)
        path.lineTo(56, 26)
        path.lineTo(30, 26)
        path.lineTo(26, 20)
        path.lineTo(8, 20)
        path.closeSubpath()
        p.drawPath(path)
        p.drawLine(QPointF(8, 28), QPointF(56, 28))
    elif name == "save":
        p.drawRoundedRect(QRectF(10, 10, 44, 44), 4, 4)
        p.drawRect(QRectF(21, 10, 22, 15))
        p.drawRect(QRectF(19, 34, 26, 20))
    elif name == "export":
        p.drawLine(QPointF(32, 40), QPointF(32, 12))
        p.drawPolyline(QPolygonF([QPointF(20, 24), QPointF(32, 12), QPointF(44, 24)]))
        p.drawPolyline(QPolygonF([QPointF(12, 36), QPointF(12, 52), QPointF(52, 52), QPointF(52, 36)]))
    elif name in {"undo", "redo"}:
        p.save()
        if name == "redo":
            p.translate(64, 0)
            p.scale(-1, 1)
        path = QPainterPath()
        path.moveTo(18, 42)
        path.cubicTo(10, 28, 18, 14, 34, 14)
        path.cubicTo(43, 14, 49, 19, 52, 25)
        p.drawPath(path)
        p.drawPolyline(QPolygonF([QPointF(18, 30), QPointF(18, 42), QPointF(30, 42)]))
        p.restore()
    elif name == "fit":
        for x, y, dx, dy in ((12, 12, 1, 1), (52, 12, -1, 1), (12, 52, 1, -1), (52, 52, -1, -1)):
            p.drawLine(QPointF(x, y), QPointF(x + 10 * dx, y))
            p.drawLine(QPointF(x, y), QPointF(x, y + 10 * dy))
    elif name == "actual":
        p.drawRoundedRect(QRectF(10, 18, 44, 28), 4, 4)
        p.drawText(QRectF(10, 18, 44, 28), Qt.AlignmentFlag.AlignCenter, "1:1")
    elif name == "compare":
        p.drawRoundedRect(QRectF(10, 14, 44, 36), 4, 4)
        p.drawLine(QPointF(32, 14), QPointF(32, 50))
        p.setBrush(QColor(color))
        p.setPen(Qt.PenStyle.NoPen)
        p.drawRect(QRectF(12, 16, 18, 32))
    elif name == "add":
        p.drawLine(QPointF(32, 14), QPointF(32, 50))
        p.drawLine(QPointF(14, 32), QPointF(50, 32))
    elif name == "remove":
        p.drawLine(QPointF(14, 32), QPointF(50, 32))
    elif name == "up":
        p.drawPolyline(QPolygonF([QPointF(16, 40), QPointF(32, 24), QPointF(48, 40)]))
    elif name == "down":
        p.drawPolyline(QPolygonF([QPointF(16, 24), QPointF(32, 40), QPointF(48, 24)]))
    elif name == "chevron":
        p.drawPolyline(QPolygonF([QPointF(16, 26), QPointF(32, 42), QPointF(48, 26)]))
    elif name == "duplicate":
        p.drawRoundedRect(QRectF(12, 20, 28, 32), 3, 3)
        p.drawRoundedRect(QRectF(24, 12, 28, 32), 3, 3)
    elif name == "image":
        p.drawRoundedRect(QRectF(9, 13, 46, 38), 4, 4)
        p.drawEllipse(QPointF(23, 25), 5, 5)
        p.drawPolyline(
            QPolygonF([QPointF(12, 46), QPointF(27, 32), QPointF(38, 42), QPointF(44, 36), QPointF(53, 46)])
        )
    elif name == "eye":
        path = QPainterPath()
        path.moveTo(9, 32)
        path.cubicTo(20, 16, 44, 16, 55, 32)
        path.cubicTo(44, 48, 20, 48, 9, 32)
        p.drawPath(path)
        p.setBrush(QColor(color))
        p.drawEllipse(QPointF(32, 32), 7, 7)
    elif name == "settings":
        p.drawEllipse(QPointF(32, 32), 9, 9)
        for index in range(8):
            angle = index * math.pi / 4
            p.drawLine(
                QPointF(32 + 15 * math.cos(angle), 32 + 15 * math.sin(angle)),
                QPointF(32 + 23 * math.cos(angle), 32 + 23 * math.sin(angle)),
            )
    elif name == "sliders":
        for x, knob in ((22, 26), (32, 42), (42, 20)):
            p.drawLine(QPointF(x, 12), QPointF(x, 52))
            p.setBrush(QColor(color))
            p.drawEllipse(QPointF(x, knob), 4.5, 4.5)
            p.setBrush(Qt.BrushStyle.NoBrush)
    elif name == "grid":
        for x, y in ((12, 12), (36, 12), (12, 36), (36, 36)):
            p.drawRoundedRect(QRectF(x, y, 16, 16), 3, 3)
    elif name == "layers":
        p.drawPolygon(QPolygonF([QPointF(32, 12), QPointF(54, 24), QPointF(32, 36), QPointF(10, 24)]))
        p.drawPolyline(QPolygonF([QPointF(10, 36), QPointF(32, 48), QPointF(54, 36)]))
    elif name == "bookmark":
        path = QPainterPath()
        path.moveTo(20, 12)
        path.lineTo(44, 12)
        path.lineTo(44, 52)
        path.lineTo(32, 42)
        path.lineTo(20, 52)
        path.closeSubpath()
        p.drawPath(path)
    elif name == "palette":
        p.drawEllipse(QPointF(32, 32), 21, 21)
        p.setBrush(QColor(color))
        for x, y in ((24, 24), (40, 24), (22, 40)):
            p.drawEllipse(QPointF(x, y), 3, 3)
        p.setBrush(Qt.BrushStyle.NoBrush)
        p.drawEllipse(QPointF(40, 40), 5, 5)
    elif name == "reset":
        path = QPainterPath()
        path.arcMoveTo(QRectF(14, 14, 36, 36), 60)
        path.arcTo(QRectF(14, 14, 36, 36), 60, 290)
        p.drawPath(path)
        p.drawPolyline(QPolygonF([QPointF(40, 12), QPointF(51, 18), QPointF(41, 26)]))
    elif name == "info":
        p.drawEllipse(QPointF(32, 32), 22, 22)
        p.drawLine(QPointF(32, 29), QPointF(32, 45))
        p.setBrush(QColor(color))
        p.drawEllipse(QPointF(32, 20), 2.5, 2.5)
    elif name == "close":
        p.drawLine(QPointF(18, 18), QPointF(46, 46))
        p.drawLine(QPointF(46, 18), QPointF(18, 46))
    elif name == "preset":
        p.drawRoundedRect(QRectF(12, 10, 40, 44), 4, 4)
        p.drawLine(QPointF(20, 22), QPointF(44, 22))
        p.drawLine(QPointF(20, 32), QPointF(44, 32))
        p.drawLine(QPointF(20, 42), QPointF(34, 42))
    elif name == "folder-open":
        path = QPainterPath()
        path.moveTo(8, 20)
        path.lineTo(26, 20)
        path.lineTo(30, 26)
        path.lineTo(56, 26)
        path.lineTo(48, 50)
        path.lineTo(10, 50)
        path.closeSubpath()
        p.drawPath(path)
    elif name == "package":
        p.drawRoundedRect(QRectF(12, 14, 40, 36), 4, 4)
        p.drawLine(QPointF(12, 26), QPointF(52, 26))
        p.drawLine(QPointF(30, 14), QPointF(30, 26))
    else:
        p.drawEllipse(QPointF(32, 32), 22, 22)
        p.drawLine(QPointF(32, 20), QPointF(32, 34))
        p.drawLine(QPointF(32, 42), QPointF(32, 44))


def brand_pixmap(size: int, color: str | None = None, *, filled: bool = False) -> QPixmap:
    """Our own mark: a dithered tile, drawn at any size.

    The pattern is a 5×5 Bayer-like threshold grid, so the logo reads as a
    halftone gradient — the same idea as the app icon, without copying the
    reference brand.
    """

    color = color or COLORS["accent"]
    pixmap = QPixmap(size, size)
    pixmap.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    if filled:
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(QColor(COLORS["surface"]))
        painter.drawRoundedRect(QRectF(0, 0, size, size), size * 0.22, size * 0.22)
    cells = 5
    gap = max(1.0, size * 0.055)
    cell = (size - gap * 2) / cells
    bayer = (
        (0, 8, 2, 10, 5),
        (12, 4, 14, 6, 9),
        (3, 11, 1, 9, 7),
        (15, 7, 13, 5, 11),
        (6, 10, 4, 12, 8),
    )
    painter.setPen(Qt.PenStyle.NoPen)
    for row in range(cells):
        for col in range(cells):
            value = (row + col) / (2.0 * (cells - 1)) if cells > 1 else 1.0
            threshold = bayer[row][col] / 16.0
            if value + 0.35 < threshold:
                continue
            tint = QColor(color)
            tint.setAlphaF(min(1.0, 0.35 + value))
            painter.setBrush(tint)
            painter.drawRoundedRect(
                QRectF(gap + col * cell, gap + row * cell, cell - gap * 0.55, cell - gap * 0.55),
                cell * 0.18,
                cell * 0.18,
            )
    painter.end()
    return pixmap


@lru_cache(maxsize=32)
def _cached_brand(size: int, color: str) -> QPixmap:
    return brand_pixmap(size, color)


def brand_icon(size: int = 64) -> QIcon:
    return QIcon(brand_pixmap(size, COLORS["accent"], filled=True))


def app_icon() -> QIcon:
    """Programmatic application icon: a dithered gradient tile."""

    size = 256
    pixmap = QPixmap(size, size)
    pixmap.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.setPen(Qt.PenStyle.NoPen)
    painter.setBrush(QColor(COLORS["accent"]))
    painter.drawRoundedRect(QRectF(0, 0, size, size), 44, 44)
    painter.end()
    tile = brand_pixmap(int(size * 0.84), COLORS["on_accent"])
    composed = QPixmap(size, size)
    composed.fill(Qt.GlobalColor.transparent)
    painter = QPainter(composed)
    painter.drawPixmap(int(size * 0.08), int(size * 0.08), tile)
    painter.end()
    return QIcon(composed)
