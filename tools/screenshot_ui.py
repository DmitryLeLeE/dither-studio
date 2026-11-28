"""Render offscreen screenshots of the desktop UI (all pages and themes).

Usage:
    .\\.venv\\Scripts\\python.exe tools\\screenshot_ui.py
"""

from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("QT_QPA_FONTDIR", r"C:\Windows\Fonts")

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from PySide6.QtCore import QEventLoop, QSettings, QTimer  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

from ditherstudio.core.image import save_image  # noqa: E402
from ditherstudio.gui.main_window import MainWindow  # noqa: E402
from ditherstudio.gui.theme import apply_theme  # noqa: E402
from tests.conftest import make_photo  # noqa: E402


def wait_preview(window: MainWindow, timeout: int = 30_000) -> None:
    loop = QEventLoop()
    state = {"done": False}

    def finished(_generation, _result) -> None:
        state["done"] = True
        loop.quit()

    window.preview_manager.finished.connect(finished)
    QTimer.singleShot(timeout, loop.quit)
    loop.exec()
    window.preview_manager.finished.disconnect(finished)
    if not state["done"]:
        raise SystemExit("preview did not finish")


def wait_idle(app, window: MainWindow, timeout: float = 20.0) -> None:
    import time

    deadline = time.time() + timeout
    while time.time() < deadline:
        app.processEvents()
        if window._progress.isHidden() and window.image is not None:
            return
        time.sleep(0.05)


def main() -> int:
    out = ROOT / "docs"
    out.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        source = Path(tmp) / "demo.png"
        save_image(make_photo(1400, 900), source)
        settings = QSettings(str(Path(tmp) / "shot.ini"), QSettings.Format.IniFormat)
        app = QApplication.instance() or QApplication([])
        apply_theme(app, "dark")
        window = MainWindow(settings)
        window.resize(1500, 940)
        window.show()
        window.add_effect("dither.ordered")
        window.select_step(window.pipeline[0].uid)
        window.open_image_path(source)
        wait_preview(window)
        app.processEvents()
        wait_idle(app, window)
        window.preview.fit()
        app.processEvents()
        window.set_page("params")

        for theme in ("dark", "cream", "pink"):
            window.set_theme(theme)
            app.processEvents()
            shot = out / f"screenshot-{theme}.png"
            window.grab().save(str(shot))
            print(f"{shot.name}: {shot.stat().st_size} bytes")

        window.set_theme("dark")
        for page in ("library", "pipeline"):
            window.set_page(page)
            app.processEvents()
            shot = out / f"screenshot-{page}.png"
            window.grab().save(str(shot))
            print(f"{shot.name}: {shot.stat().st_size} bytes")
        window.set_page("params")
        app.processEvents()
        window.grab().save(str(out / "screenshot-main.png"))
        print("screenshot-main.png updated")
        window._dirty = False
        window.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
