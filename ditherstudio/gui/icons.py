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
    elif name == "mask":
        pen = p.pen()
        dashed = QPen(pen)
        dashed.setDashPattern([3.0, 2.6])
        p.setPen(dashed)
        p.drawRoundedRect(QRectF(9, 15, 46, 34), 7, 7)
        p.setPen(pen)
        p.drawEllipse(QPointF(32, 32), 9, 9)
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
    """Our own mark: a chunky pixel heart, drawn at any size.

    Six columns and five rows make a heart that survives a 16 px taskbar
    icon.  The small gaps between cells keep the dithered, pixel-art feel
    without turning the mark into a noisy grid.
    """

    color = color or COLORS["accent"]
    pixmap = QPixmap(size, size)
    pixmap.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    if filled:
        painter.setPen(QPen(QColor(COLORS["line_soft"]), max(1.0, size * 0.008)))
        painter.setBrush(QColor(COLORS["surface"]))
        painter.drawRoundedRect(
            QRectF(0.5, 0.5, size - 1, size - 1), size * 0.22, size * 0.22
        )
    cells = (".##.##", "######", "######", ".####.", "..##..")
    margin = size * 0.10
    cell_w = (size - margin * 2) / 6
    cell_h = (size - margin * 2) / 5
    gap = max(0.0, size * 0.012)
    painter.setPen(Qt.PenStyle.NoPen)
    for row, line in enumerate(cells):
        for column, mark in enumerate(line):
            if mark != "#":
                continue
            tint = QColor(color)
            if row == 0 and column in (1, 2):
                tint = tint.lighter(135)
            elif row == 1 and column == 0:
                tint = tint.lighter(125)
            elif row == 4:
                tint = tint.darker(125)
            painter.setBrush(tint)
            painter.drawRoundedRect(
                QRectF(
                    margin + column * cell_w + gap / 2,
                    margin + row * cell_h + gap / 2,
                    cell_w - gap,
                    cell_h - gap,
                ),
                max(1.0, cell_w * 0.10),
                max(1.0, cell_w * 0.10),
            )
    painter.end()
    return pixmap


@lru_cache(maxsize=32)
def _cached_brand(size: int, color: str) -> QPixmap:
    return brand_pixmap(size, color)


def brand_icon(size: int = 64) -> QIcon:
    return QIcon(brand_pixmap(size, COLORS["accent"], filled=True))


def app_icon() -> QIcon:
    """Application icon: the same pixel heart on a warm cream tile."""

    return QIcon(brand_pixmap(256, COLORS["accent"], filled=True))
