"""Headless GUI smoke tests (Qt offscreen platform)."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("QT_QPA_FONTDIR", r"C:\Windows\Fonts")

from PySide6.QtCore import QEventLoop, QSettings, QTimer  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

from ditherstudio.core.image import ImageData, save_image  # noqa: E402
from ditherstudio.core.pipeline import Pipeline  # noqa: E402
from ditherstudio.gui.main_window import MainWindow  # noqa: E402
from ditherstudio.gui.preview import qimage_from_imagedata  # noqa: E402
from ditherstudio.gui.theme import apply_theme  # noqa: E402
from tests.conftest import make_photo  # noqa: E402


@pytest.fixture(scope="module")
def qapp():
    app = QApplication.instance() or QApplication([])
    apply_theme(app)
    yield app


def _settings(tmp_path: Path) -> QSettings:
    return QSettings(str(tmp_path / "test.ini"), QSettings.Format.IniFormat)


def test_window_editing_and_history(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    assert window.pipeline.is_empty
    window.add_effect("dither.ordered")
    window.add_effect("retro.scanlines")
    assert len(window.pipeline) == 2
    assert window.params_panel.step is not None
    assert window.params_panel.step.effect == "retro.scanlines"
    window.undo()
    assert len(window.pipeline) == 1
    window.redo()
    assert len(window.pipeline) == 2
    window.select_step(window.pipeline[0].uid)
    window.params_changed({**window.pipeline[0].params, "palette": "gameboy"})
    assert window.pipeline[0].params["palette"] == "gameboy"
    window._dirty = False
    window.close()


def test_qimage_conversion(qapp):
    image = make_photo(20, 30)
    qimage = qimage_from_imagedata(image)
    assert qimage.width() == 30
    assert qimage.height() == 20
    assert not qimage.isNull()


def test_preview_renders_in_background(qapp, tmp_path):
    source = Path(__file__).resolve().parent / "fixtures" / "control_photo.png"
    window = MainWindow(_settings(tmp_path))
    window.add_effect("halftone.am")
    loop = QEventLoop()
    state = {"done": False}

    def finished(generation, result):
        state["done"] = True
        loop.quit()

    window.preview_manager.finished.connect(finished)
    window.open_image_path(source)
    QTimer.singleShot(30000, loop.quit)
    loop.exec()
    assert state["done"], "preview did not finish in 30 s"
    assert window.image is not None
    assert window.image.size == (256, 192)
    assert window.preview.has_image
    window._dirty = False
    window.close()


def test_actual_size_requests_full_resolution_preview(qapp, tmp_path):
    source = tmp_path / "large.png"
    save_image(make_photo(1800, 2400), source)
    window = MainWindow(_settings(tmp_path))
    window.resize(1000, 700)
    window.add_effect("dither.ordered")
    loop = QEventLoop()
    events = []

    def finished(generation, result):
        events.append(result)
        if len(events) == 1:
            # Let the main window install the first preview, then press 1:1.
            QTimer.singleShot(50, window.preview.actual_size)
        elif len(events) >= 2:
            loop.quit()

    window.preview_manager.finished.connect(finished)
    window.open_image_path(source)
    QTimer.singleShot(30000, loop.quit)
    loop.exec()
    assert len(events) >= 2, "full-resolution preview did not finish"
    assert events[-1].full is True
    assert window._preview_is_full is True
    assert window.preview.zoom == pytest.approx(1.0)
    assert window.preview._result is not None
    assert window.preview._result.width() == 2400
    assert window.preview._result.height() == 1800
    window._dirty = False
    window.close()
