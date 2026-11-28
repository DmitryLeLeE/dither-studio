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
from ditherstudio.gui.dialogs import ExportDialog  # noqa: E402
from ditherstudio.gui.main_window import MainWindow  # noqa: E402
from ditherstudio.gui.preview import qimage_from_imagedata  # noqa: E402
from ditherstudio.gui.theme import COLORS, THEMES, apply_theme  # noqa: E402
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


def test_theme_switch_updates_tokens_and_settings(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    window.set_theme("pink")
    assert COLORS["bg"] == THEMES["pink"]["bg"]
    assert window.sidebar.current_theme() == "pink"
    assert window.settings.value("theme") == "pink"
    window.set_theme("dark")
    assert COLORS["bg"] == THEMES["dark"]["bg"]
    window._dirty = False
    window.close()


def test_rail_switches_inspector_pages(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    for key, index in (("library", 1), ("pipeline", 2), ("params", 0)):
        window.set_page(key)
        assert window._stack.currentIndex() == index
        assert window._stack.currentWidget() is {
            0: window.params_panel,
            1: window.library,
            2: window.pipeline_panel,
        }[index]
    window._dirty = False
    window.close()


def test_still_mode_defers_render_until_commit(qapp, tmp_path, monkeypatch):
    window = MainWindow(_settings(tmp_path))
    window.add_effect("dither.ordered")
    calls = {"preview": 0}
    monkeypatch.setattr(window, "request_preview", lambda: calls.__setitem__("preview", calls["preview"] + 1))
    window.set_render_mode("still")
    calls["preview"] = 0
    window.image = make_photo(12, 12)
    window.params_changed({**window.pipeline[0].params, "strength": 0.7})
    assert calls["preview"] == 0
    assert window._pending_preview is True
    window._preview_committed()
    assert calls["preview"] == 1
    assert window._pending_preview is False
    window.set_render_mode("live")
    window._dirty = False
    window.close()


def test_numeric_field_accepts_typed_value(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    window.add_effect("dither.ordered")
    row = window.params_panel._rows["strength"]
    row._number_edited("0.35")
    assert row.value() == pytest.approx(0.35)
    row._number_edited("9.99")  # clamped to the parameter maximum
    assert row.value() == pytest.approx(float(row.param.maximum))
    row._number_edited("abc")  # invalid text keeps the last valid value
    assert row.value() == pytest.approx(float(row.param.maximum))
    window._dirty = False
    window.close()


def test_group_reset_restores_defaults(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    window.add_effect("dither.ordered")
    window.params_changed({**window.pipeline[0].params, "strength": 0.75})
    assert window.pipeline[0].params["strength"] == pytest.approx(0.75)
    window.reset_param_group(["strength"])
    assert window.pipeline[0].params["strength"] == pytest.approx(1.0)
    window._dirty = False
    window.close()


def test_export_dialog_preselects_format(qapp):
    dialog = ExportDialog((100, 80), None, format_hint=".webp")
    assert dialog._format.currentData()[1] == ".webp"
    assert dialog._path_edit.text().endswith(".webp")
    dialog.close()


def test_tint_controls_update_state(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    assert window.tint.enabled is False
    window.sidebar._tint_switch.setChecked(True)
    window.sidebar._tint_color.set_value("#DE5A96")
    window.sidebar._tint_color.colorChanged.emit("#DE5A96")
    index = window.sidebar._tint_mode.findData("screen")
    window.sidebar._tint_mode.setCurrentIndex(index)
    window.sidebar._tint_opacity.setValue(55)
    assert window.tint.enabled is True
    assert window.tint.color == "#DE5A96"
    assert window.tint.mode == "screen"
    assert window.tint.opacity == pytest.approx(0.55)
    assert window.sidebar.tint_values()["enabled"] is True
    window._dirty = False
    window.close()


def test_gui_export_applies_tint(qapp, tmp_path, monkeypatch):
    from ditherstudio.core.image import load_image
    from ditherstudio.gui.dialogs import ExportDialog

    source = tmp_path / "small.png"
    save_image(make_photo(40, 60), source)
    target = tmp_path / "tinted.png"
    monkeypatch.setattr(ExportDialog, "exec", lambda self: ExportDialog.DialogCode.Accepted)
    monkeypatch.setattr(
        ExportDialog,
        "settings",
        lambda self: {
            "path": target,
            "format": "PNG",
            "quality": 95,
            "background": "#FFFFFF",
            "overwrite": True,
        },
    )
    window = MainWindow(_settings(tmp_path))
    loop = QEventLoop()
    window.preview_manager.finished.connect(lambda *_: loop.quit())
    window.open_image_path(source)
    QTimer.singleShot(30000, loop.quit)
    loop.exec()
    window.set_tint({"enabled": True, "color": "#FF0000", "mode": "multiply", "opacity": 1.0})
    loop2 = QEventLoop()
    window.export_manager.finished.connect(lambda *_: loop2.quit())
    window.export_result()
    QTimer.singleShot(30000, loop2.quit)
    loop2.exec()
    loaded = load_image(target)
    assert loaded.rgb[0, 0, 1] == pytest.approx(0.0, abs=0.02)
    window._dirty = False
    window.close()


def test_gui_project_roundtrip_keeps_tint(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    window.add_effect("dither.ordered")
    window.set_tint({"enabled": True, "color": "#DE5A96", "mode": "screen", "opacity": 0.4})
    project_path = tmp_path / "gui.dstudio"
    window.project_path = project_path
    assert window.save_project() is True
    window._dirty = False
    window.close()

    restored = MainWindow(_settings(tmp_path))
    restored.open_project_path(project_path)
    assert restored.tint.enabled is True
    assert restored.tint.color == "#DE5A96"
    assert restored.tint.mode == "screen"
    assert restored.tint.opacity == pytest.approx(0.4)
    assert len(restored.pipeline) == 1
    restored._dirty = False
    restored.close()


def test_gui_preset_and_library_filter(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    window.apply_preset("vhs_1987")
    assert len(window.pipeline) > 0
    assert window.params_panel.step is not None
    window.library._search.setText("vhs")
    visible = []
    tree = window.library._tree
    for index in range(tree.topLevelItemCount()):
        parent = tree.topLevelItem(index)
        if parent.isHidden():
            continue
        for child_index in range(parent.childCount()):
            child = parent.child(child_index)
            if not child.isHidden():
                visible.append(child.text(0).lower())
    assert visible and all("vhs" in name for name in visible)
    window._dirty = False
    window.close()


def test_gui_reset_all_resets_tint_and_params(qapp, tmp_path, monkeypatch):
    from PySide6.QtWidgets import QMessageBox

    monkeypatch.setattr(QMessageBox, "question", lambda *args, **kwargs: QMessageBox.StandardButton.Yes)
    window = MainWindow(_settings(tmp_path))
    window.add_effect("dither.ordered")
    window.params_changed({**window.pipeline[0].params, "strength": 0.75})
    window.set_tint({"enabled": True, "color": "#FF0000", "mode": "multiply", "opacity": 1.0})
    window.reset_all()
    assert window.tint.enabled is False
    assert window.pipeline[0].params["strength"] == pytest.approx(1.0)
    assert window.sidebar.tint_values()["enabled"] is False
    window._dirty = False
    window.close()


def test_theme_is_persisted_between_windows(qapp, tmp_path):
    settings_path = tmp_path / "persist.ini"
    first = MainWindow(QSettings(str(settings_path), QSettings.Format.IniFormat))
    first.set_theme("cream")
    first._dirty = False
    first.close()
    second = MainWindow(QSettings(str(settings_path), QSettings.Format.IniFormat))
    assert second._theme == "cream"
    assert second.sidebar.current_theme() == "cream"
    second.set_theme("dark")
    second._dirty = False
    second.close()
