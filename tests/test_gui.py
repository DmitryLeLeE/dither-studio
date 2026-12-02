"""Headless GUI smoke tests (Qt offscreen platform)."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("QT_QPA_FONTDIR", r"C:\Windows\Fonts")

from PySide6.QtCore import QEventLoop, QSettings, Qt, QTimer  # noqa: E402

from ditherstudio.core.image import save_image  # noqa: E402
from ditherstudio.gui.dialogs import ExportDialog  # noqa: E402
from ditherstudio.gui.main_window import MainWindow  # noqa: E402
from ditherstudio.gui.preview import qimage_from_imagedata  # noqa: E402
from ditherstudio.gui.theme import COLORS, THEMES  # noqa: E402
from tests.conftest import make_photo  # noqa: E402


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


def test_add_effect_quick_undo_and_mask_menu(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    window.add_effect("dither.ordered")
    assert not window._status_undo.isHidden()
    assert "Добавлен эффект" in window._status_toast.text()
    window._run_status_action()
    assert window.pipeline.is_empty

    window.add_effect("dither.ordered")
    window.params_panel.enable_mask()
    actions = [action for action in window.stage_bar.mask_menu().actions() if action.isCheckable()]
    assert len(actions) == 1
    assert "01" in actions[0].text()
    actions[0].trigger()
    assert window.params_panel.step is not None
    assert window.params_panel.step.mask is not None
    assert window._selected_uid == window.pipeline[0].uid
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
    # Only the pink theme exists now; unknown/legacy values fall back to it.
    window.set_theme("dark")
    assert COLORS["bg"] == THEMES["pink"]["bg"]
    assert window.settings.value("theme") == "pink"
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
    assert dialog._format.currentData() == "WEBP"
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
            "bit_depth": 8,
            "dpi": None,
            "icc_profile": "srgb",
            "copy_exif": False,
            "keep_alpha": True,
            "output_size": None,
            "png_compress": 6,
            "open_folder": False,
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
    panel = window.sidebar.presets
    panel._search.setText("portra")
    names = [
        panel._list.item(index).data(Qt.ItemDataRole.UserRole)
        for index in range(panel._list.count())
        if not panel._list.item(index).isHidden()
    ]
    assert names == ["portra_film"]
    panel._search.clear()
    assert all(
        not panel._list.item(index).isHidden() for index in range(panel._list.count())
    )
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
    first.set_theme("pink")
    first._dirty = False
    first.close()
    second = MainWindow(QSettings(str(settings_path), QSettings.Format.IniFormat))
    assert second._theme == "pink"
    assert second.sidebar.current_theme() == "pink"
    second.set_theme("dark")
    assert second._theme == "pink"
    second._dirty = False
    second.close()


def test_panels_are_resizable_and_focus_mode_restores_them(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    window.resize(1200, 800)
    window.show()
    qapp.processEvents()
    assert window.splitter.count() == 3
    window.splitter.setSizes([420, 500, 280])
    qapp.processEvents()
    assert window._stack.width() >= 400
    window.act_focus.setChecked(True)
    window.toggle_panels(True)
    assert not window._stack.isVisible()
    assert not window.sidebar.isVisible()
    window.toggle_panels(False)
    window.show()
    qapp.processEvents()
    assert window._stack.isVisible()
    assert window.sidebar.isVisible()
    window._dirty = False
    window.close()


def test_preview_fit_reserves_space_for_stage_bar(qapp, tmp_path):
    from PySide6.QtGui import QImage

    window = MainWindow(_settings(tmp_path))
    window.resize(1200, 800)
    window.show()
    qapp.processEvents()
    assert window.preview.bottom_inset > 0
    image = QImage(600, 1200, QImage.Format.Format_RGB888)
    image.fill(0)
    window.preview.set_images(image, image, (600, 1200))
    rect = window.preview._image_rect()
    viewport = window.preview.viewport_rect()
    assert rect.bottom() <= viewport.bottom() + 0.5
    assert rect.height() <= viewport.height()
    window._dirty = False
    window.close()


def test_gui_project_embeds_image_and_opens_without_source(qapp, tmp_path):
    source = tmp_path / "photo.png"
    save_image(make_photo(80, 120), source)
    window = MainWindow(_settings(tmp_path))
    loaded = QEventLoop()
    window.load_manager.loaded.connect(lambda *_: loaded.quit())
    window.open_image_path(source)
    QTimer.singleShot(30000, loaded.quit)
    loaded.exec()
    assert window.image is not None
    window.add_effect("dither.ordered")
    project_path = tmp_path / "embedded.dstudio"
    window.project_path = project_path
    assert window.save_project() is True
    window._dirty = False
    window.close()
    source.unlink()
    assert not source.exists()

    restored = MainWindow(QSettings(str(tmp_path / "restored.ini"), QSettings.Format.IniFormat))
    loop = QEventLoop()
    restored.load_manager.loaded.connect(lambda *_: loop.quit())
    restored.open_project_path(project_path)
    QTimer.singleShot(30000, loop.quit)
    loop.exec()
    assert restored.image is not None
    assert restored.image.size == (120, 80)
    assert restored._source_bytes is not None
    assert len(restored.pipeline) == 1
    assert restored.project_path == project_path
    restored._dirty = False
    restored.close()


def test_canvas_mask_page_renders_and_roundtrips(qapp, tmp_path):
    from ditherstudio.core.mask import StepMask

    window = MainWindow(_settings(tmp_path))
    window.add_effect("dither.ordered")
    window.set_page("mask")
    assert window._page == "mask"
    assert window.mask_page.isVisible() or window._stack.currentIndex() == window._pages["mask"]

    mask = StepMask(x=0.1, y=0.2, w=0.6, h=0.5, feather=0.2)
    window.set_global_mask(mask, enabled=True)
    assert window.global_mask is not None
    assert window.global_mask_enabled is True
    assert window._active_global_mask() is not None
    assert window.mask_page.editor.is_checked() is True

    # The canvas overlay edits the global mask while the page is open.
    # A new gesture (later than the 0.8 s coalescing window) must be undoable.
    window._last_edit_uid = None
    window._last_edit_time = 0.0
    window._mask_dragged({**mask.to_dict(), "x": 0.2, "y": 0.25})
    assert window.global_mask.x == pytest.approx(0.2)
    assert window.mask_page.editor.mask().x == pytest.approx(0.2)

    # Undo restores the previous canvas mask.
    window.undo()
    assert window.global_mask is not None
    assert window.global_mask.x == pytest.approx(0.1)

    # Disabling keeps the geometry but stops the render from using it.
    window.set_global_mask_enabled(False)
    assert window.global_mask is not None
    assert window._active_global_mask() is None
    window.set_global_mask_enabled(True)
    assert window._active_global_mask() is not None

    project_path = tmp_path / "canvas.dstudio"
    window.project_path = project_path
    assert window.save_project() is True
    window._dirty = False
    window.close()

    restored = MainWindow(_settings(tmp_path))
    restored.open_project_path(project_path)
    assert restored.global_mask is not None
    assert restored.global_mask.to_dict() == window.global_mask.to_dict()
    assert restored.global_mask_enabled is True
    restored.set_page("mask")
    assert restored.mask_page.editor.is_checked() is True
    restored._dirty = False
    restored.close()


def test_delete_step_button_returns_to_library(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    window.add_effect("dither.ordered")
    window.set_page("params")
    assert not window.params_panel._delete_button.isHidden()
    window.params_panel._delete_button.click()
    assert window.pipeline.is_empty
    assert window._page == "library"
    # Undo brings the effect back from the status-bar action.
    window.undo()
    assert len(window.pipeline) == 1
    window._dirty = False
    window.close()


def test_export_dialog_svg_settings_and_gui_export(qapp, tmp_path):
    """SVG в диалоге экспорта: настройки вектора и рабочий экспорт через менеджер."""
    from ditherstudio.core.vector import VectorOptions

    window = MainWindow(_settings(tmp_path))
    source = tmp_path / "photo.png"
    save_image(make_photo(160, 120), source)
    window.add_effect("dither.ordered")
    loop = QEventLoop()
    window.preview_manager.finished.connect(lambda *_: loop.quit())
    QTimer.singleShot(30000, loop.quit)
    window.open_image_path(source)
    loop.exec()
    assert window.image is not None

    dialog = ExportDialog(
        window.image.size,
        str(source),
        window,
        has_alpha=window.image.alpha is not None,
        settings=_settings(tmp_path),
    )
    index = dialog._format.findData("SVG")
    assert index >= 0, "в диалоге нет формата SVG"
    dialog._format.setCurrentIndex(index)
    qapp.processEvents()
    assert dialog._path_edit.text().lower().endswith(".svg")
    assert dialog._svg_method.isVisibleTo(dialog)
    assert dialog._svg_simplify.isVisibleTo(dialog)
    assert "Векторный документ" in dialog._summary.text()

    target = tmp_path / "dialog.svg"
    dialog._path_edit.setText(str(target))
    dialog._svg_method.setCurrentIndex(dialog._svg_method.findData("region"))
    dialog._svg_min_region.setValue(1)
    dialog._svg_simplify.setValue(0.0)
    dialog._accept()
    payload = dialog.settings()
    assert payload is not None
    assert payload["format"] == "SVG"
    assert payload["vector"]["method"] == "region"
    assert payload["vector"]["min_region"] == 1

    done = QEventLoop()
    state: dict = {}
    window.svg_manager.finished.connect(lambda _gen, res: (state.update(result=res), done.quit()))
    window.svg_manager.failed.connect(lambda _gen, msg: (state.update(error=msg), done.quit()))
    QTimer.singleShot(60000, done.quit)
    window._export_is_svg = True
    window.svg_manager.start(
        window.image,
        window.pipeline.copy(),
        target,
        options=VectorOptions(mode="region", background=None, simplify=0.0, min_region=1),
        overwrite=True,
    )
    done.exec()
    assert "error" not in state, state.get("error")
    assert target.exists() and target.stat().st_size > 500
    text = target.read_text(encoding="utf-8")
    assert text.startswith("<?xml")
    assert "<path" in text and "<image" not in text
    assert state["result"].paths >= 1
    window._dirty = False
    window.close()


def test_library_shows_thumbnails_and_live_preview(qapp, tmp_path, monkeypatch):
    """Effect Explorer: миниатюра из кэша и живое превью выбранного эффекта."""
    from ditherstudio.core import previews

    monkeypatch.setattr(previews, "cache_dir", lambda: tmp_path)
    previews.ensure_thumbnails(["dither.ordered"], size=previews.THUMB_SIZE, directory=tmp_path)

    window = MainWindow(_settings(tmp_path))
    tree = window.library._tree
    target = None
    for index in range(tree.topLevelItemCount()):
        parent = tree.topLevelItem(index)
        for child_index in range(parent.childCount()):
            child = parent.child(child_index)
            if child.data(0, Qt.ItemDataRole.UserRole) == "dither.ordered":
                target = child
                break
        if target is not None:
            break
    assert target is not None, "эффект не найден в библиотеке"
    assert not target.icon(0).isNull(), "у эффекта нет миниатюры из кэша"

    window.library.set_source_image(make_photo(160, 120))
    loop = QEventLoop()
    state: dict = {}
    window.library._previews.previewReady.connect(
        lambda type_id, image: (state.update(type_id=type_id, image=image), loop.quit())
    )
    QTimer.singleShot(30000, loop.quit)
    tree.setCurrentItem(target)
    loop.exec()
    assert state.get("type_id") == "dither.ordered"
    assert state["image"] is not None and not state["image"].isNull()
    window.library.shutdown()
    window._dirty = False
    window.close()


def test_library_favorites_and_recent_are_persisted(qapp, tmp_path):
    settings = _settings(tmp_path)
    window = MainWindow(settings)
    tree = window.library._tree
    found = None
    for index in range(tree.topLevelItemCount()):
        parent = tree.topLevelItem(index)
        for child_index in range(parent.childCount()):
            child = parent.child(child_index)
            if child.data(0, Qt.ItemDataRole.UserRole) == "dither.error_diffusion":
                found = child
                break
        if found is not None:
            break
    assert found is not None
    tree.setCurrentItem(found)
    window.library._toggle_favorite()
    assert "dither.error_diffusion" in window.library._favorites
    assert window.library._tree.topLevelItem(0).text(0).startswith("Избранное")
    window._dirty = False
    window.close()

    reopened = MainWindow(QSettings(str(tmp_path / "test.ini"), QSettings.Format.IniFormat))
    assert "dither.error_diffusion" in reopened.library._favorites
    reopened._dirty = False
    reopened.close()


def test_params_panel_fits_its_column_for_every_effect(qapp, tmp_path):
    """No inspector row may be wider than the column: the scroll area has no
    horizontal scrollbar, so anything wider is silently clipped on the right."""

    from PySide6.QtWidgets import QScrollArea

    from ditherstudio.core.effects import EFFECTS

    window = MainWindow(_settings(tmp_path))
    window.resize(1500, 940)
    window.show()
    qapp.processEvents()
    area = next(
        scroll
        for scroll in window.findChildren(QScrollArea)
        if type(scroll.parent()).__name__ == "ParamsPanel"
    )
    too_wide = []
    for name in sorted(EFFECTS):
        window.add_effect(name)
        qapp.processEvents()
        needed = area.widget().minimumSizeHint().width()
        available = area.viewport().width()
        if needed > available:
            too_wide.append((name, needed, available))
        window.remove_step(window.pipeline[-1].uid)
        qapp.processEvents()
    window._dirty = False
    window.close()
    assert not too_wide, too_wide


def test_empty_canvas_offers_an_open_button(qapp, tmp_path, monkeypatch):
    from PySide6.QtGui import QImage

    calls: list[int] = []

    def fake_dialog(*args, **kwargs):
        calls.append(1)
        return "", ""

    monkeypatch.setattr(
        "ditherstudio.gui.main_window_project.QFileDialog.getOpenFileName",
        staticmethod(fake_dialog),
    )
    window = MainWindow(_settings(tmp_path))
    button = window.preview._open_button
    assert not button.isHidden()
    button.click()
    assert calls == [1]

    image = QImage(10, 10, QImage.Format.Format_RGB32)
    window.preview.set_images(image, image, (10, 10))
    assert button.isHidden()
    window.preview.clear()
    assert not button.isHidden()
    window._dirty = False
    window.close()


def test_params_panel_empty_state_has_a_single_hint(qapp, tmp_path):
    window = MainWindow(_settings(tmp_path))
    panel = window.params_panel
    assert panel.step is None
    assert panel._description.isHidden()
    assert not panel._empty.isHidden()
    window.add_effect("dither.ordered")
    assert not panel._description.isHidden()
    assert panel._empty.isHidden()
    window._dirty = False
    window.close()
