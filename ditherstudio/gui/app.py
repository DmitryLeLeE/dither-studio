"""Application entry point."""

from __future__ import annotations

import os
import sys
from pathlib import Path

from PySide6.QtCore import QTimer, Qt
from PySide6.QtGui import QFontDatabase
from PySide6.QtWidgets import QApplication

from .icons import app_icon
from .main_window import MainWindow
from .theme import apply_theme


def _register_system_fonts() -> None:
    """Make Segoe UI available to Qt's offscreen/minimal platform plugins."""

    fonts = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
    if fonts.is_dir():
        os.environ.setdefault("QT_QPA_FONTDIR", str(fonts))
    for name in ("segoeui.ttf", "segoeuib.ttf", "segoeuii.ttf", "arial.ttf"):
        path = fonts / name
        if path.is_file():
            QFontDatabase.addApplicationFont(str(path))


def run(image_path: str | Path | None = None) -> int:
    QApplication.setHighDpiScaleFactorRoundingPolicy(
        Qt.HighDpiScaleFactorRoundingPolicy.PassThrough
    )
    font_dir = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
    if font_dir.is_dir():
        os.environ.setdefault("QT_QPA_FONTDIR", str(font_dir))
    app = QApplication.instance() or QApplication(sys.argv)
    _register_system_fonts()
    app.setApplicationName("Dither Studio")
    app.setOrganizationName("Mitra")
    app.setApplicationVersion("0.1.0")
    apply_theme(app)
    app.setWindowIcon(app_icon())
    window = MainWindow()
    window.show()
    app._dither_window = window  # keep a Python reference for the event loop
    if image_path:
        QTimer.singleShot(60, lambda: window.open_image_path(image_path))
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(run())
