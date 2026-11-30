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
os.environ.setdefault("DITHERSTUDIO_NO_RECOVERY", "1")

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from PySide6.QtCore import QEventLoop, QSettings, QTimer  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

from ditherstudio.core.image import save_image  # noqa: E402
from ditherstudio.gui.main_window import MainWindow  # noqa: E402
from ditherstudio.gui.theme import DEFAULT_THEME, apply_theme  # noqa: E402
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
        apply_theme(app, DEFAULT_THEME)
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

        for theme in (DEFAULT_THEME,):
            window.set_theme(theme)
            app.processEvents()
            shot = out / f"screenshot-{theme}.png"
            window.grab().save(str(shot))
            print(f"{shot.name}: {shot.stat().st_size} bytes")

        window.set_theme(DEFAULT_THEME)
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

        # Canvas mask: one mask for the whole pipeline.
        from ditherstudio.core.mask import StepMask

        window.set_global_mask(
            StepMask(shape="poly", points=[(0.15, 0.2), (0.85, 0.12), (0.8, 0.82), (0.2, 0.78)]),
            enabled=True,
        )
        window.set_page("mask")
        wait_preview(window)
        wait_idle(app, window)
        app.processEvents()
        shot = out / "screenshot-mask.png"
        window.grab().save(str(shot))
        print(f"{shot.name}: {shot.stat().st_size} bytes")
        window.set_page("params")
        app.processEvents()

        # Export dialog with a real preview and the source metadata.
        from ditherstudio.gui.dialogs import ExportDialog

        dialog = ExportDialog(
            window.image.size,
            str(source),
            window,
            source_dpi=(300, 300),
            has_alpha=False,
            has_exif=False,
            preview=window.preview.result_image(),
            settings=QSettings(str(Path(tmp) / "export.ini"), QSettings.Format.IniFormat),
        )
        dialog.show()
        dialog._path_edit.setText(r"C:\Users\Public\Pictures\demo_dither.png")
        dialog._depth.setCurrentIndex(1)
        app.processEvents()
        shot = out / "screenshot-export.png"
        dialog.grab().save(str(shot))
        print(f"{shot.name}: {shot.stat().st_size} bytes")
        dialog.close()

        # 100 % view: request the full-resolution render and wait for it.
        window.preview.actual_size()
        loop = QEventLoop()
        window.preview_manager.finished.connect(lambda *_: loop.quit())
        QTimer.singleShot(60000, loop.quit)
        app.processEvents()
        loop.exec()
        app.processEvents()
        window.grab().save(str(out / "screenshot-100.png"))
        print("screenshot-100.png updated")

        window._dirty = False
        window.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
