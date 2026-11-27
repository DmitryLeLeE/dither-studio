"""Vector icons drawn with QPainter (no external asset files)."""

from __future__ import annotations

from functools import lru_cache

from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import QColor, QIcon, QPainter, QPainterPath, QPen, QPixmap, QPolygonF
from PySide6.QtWidgets import QApplication

from .theme import COLORS


@lru_cache(maxsize=128)
def make_icon(name: str, color: str = COLORS["text"], size: int = 64) -> QIcon:
    pixmap = QPixmap(size, size)
    pixmap.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.scale(size / 64.0, size / 64.0)
    pen = QPen(QColor(color), 4.2, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap, Qt.PenJoinStyle.RoundJoin)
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
        p.setFont(p.font())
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
        import math

        for index in range(8):
            angle = index * math.pi / 4
            x1 = 32 + 15 * math.cos(angle)
            y1 = 32 + 15 * math.sin(angle)
            x2 = 32 + 23 * math.cos(angle)
            y2 = 32 + 23 * math.sin(angle)
            p.drawLine(QPointF(x1, y1), QPointF(x2, y2))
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
    else:
        p.drawEllipse(QPointF(32, 32), 22, 22)
        p.drawLine(QPointF(32, 20), QPointF(32, 34))
        p.drawLine(QPointF(32, 42), QPointF(32, 44))


def app_icon() -> QIcon:
    """Programmatic application icon: a dithered gradient tile."""

    size = 256
    pixmap = QPixmap(size, size)
    pixmap.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, False)
    painter.fillRect(0, 0, size, size, QColor("#14161B"))
    step = 16
    for y in range(0, size, step):
        for x in range(0, size, step):
            value = (x + y) / (2.0 * size)
            # Ordered 4x4 Bayer-ish threshold for a retro tile.
            threshold = ((x // step) * 3 + (y // step) * 7) % 16 / 16.0
            on = value + 0.18 > threshold
            color = QColor("#F0A63C") if on else QColor("#2A2F3A")
            painter.fillRect(x, y, step - 2, step - 2, color)
    painter.setPen(QPen(QColor("#F0A63C"), 6))
    painter.drawRect(6, 6, size - 12, size - 12)
    painter.end()
    return QIcon(pixmap)
