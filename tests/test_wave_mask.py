"""Region masks and the interactive wave distortion."""

from __future__ import annotations

import numpy as np
import pytest

from ditherstudio.core.effects import get_effect
from ditherstudio.core.effects.base import RenderContext
from ditherstudio.core.mask import StepMask
from ditherstudio.core.pipeline import Pipeline, Step
from tests.conftest import make_gradient


def test_mask_alpha_half_has_soft_edge():
    mask = StepMask(x=0.0, y=0.0, w=0.5, h=1.0, feather=0.0)
    alpha = mask.alpha(20, 10)
    assert alpha.shape == (10, 20)
    assert alpha[:, :10].min() == 1.0
    assert alpha[:, 10:].max() == 0.0
    feathered = StepMask(x=0.0, y=0.0, w=0.5, h=1.0, feather=0.2).alpha(20, 10)
    assert 0.0 < float(feathered[:, 9:12].max()) < 1.0


def test_pipeline_polygon_mask_keeps_outside_pixels():
    image = make_gradient(24, 32)
    mask = StepMask(
        shape="poly",
        points=[(0.0, 0.0), (0.5, 0.0), (0.5, 1.0), (0.0, 1.0)],
    )
    pipeline = Pipeline([Step("color.grayscale", mask=mask)])
    result = pipeline.render(image, RenderContext())
    np.testing.assert_allclose(result.rgb[:, 18:], image.rgb[:, 18:], atol=1e-6)
    assert not np.allclose(result.rgb[:, :14], image.rgb[:, :14])


def test_pipeline_mask_keeps_outside_pixels():
    image = make_gradient(24, 32)
    mask = StepMask(x=0.0, y=0.0, w=0.5, h=1.0)
    pipeline = Pipeline([Step("color.grayscale", mask=mask)])
    result = pipeline.render(image, RenderContext())
    np.testing.assert_allclose(result.rgb[:, 17:], image.rgb[:, 17:], atol=1e-6)
    assert not np.allclose(result.rgb[:, :15], image.rgb[:, :15])


def test_step_mask_roundtrip():
    step = Step("color.tone", mask=StepMask(shape="ellipse", x=0.2, y=0.1, w=0.5, h=0.7, feather=0.3, invert=True))
    restored = Step.from_dict(step.to_dict())
    assert restored.mask is not None
    assert restored.mask.to_dict() == step.mask.to_dict()


def test_polygon_mask_alpha_and_roundtrip():
    points = [(0.2, 0.2), (0.8, 0.1), (0.7, 0.9), (0.1, 0.7)]
    mask = StepMask(shape="poly", points=points, feather=0.0)
    alpha = mask.alpha(100, 100)
    assert alpha.shape == (100, 100)
    assert alpha[50, 50] == 1.0
    assert alpha[1, 1] == 0.0
    assert (mask.x, mask.y) == (0.1, 0.1)
    assert abs(mask.w - 0.7) < 1e-6 and abs(mask.h - 0.8) < 1e-6
    restored = StepMask.from_dict(mask.to_dict())
    assert restored is not None
    assert restored.to_dict() == mask.to_dict()
    assert restored.points == mask.points


def test_polygon_mask_feather_softens_the_edge():
    points = [(0.2, 0.2), (0.8, 0.2), (0.8, 0.8), (0.2, 0.8)]
    hard = StepMask(shape="poly", points=points, feather=0.0).alpha(100, 100)
    soft = StepMask(shape="poly", points=points, feather=0.2).alpha(100, 100)
    assert hard[50, 15] == 0.0
    assert 0.0 < float(soft[50, 15]) < 1.0
    assert soft[50, 50] > 0.9


def test_polygon_scaled_points_follow_new_box():
    mask = StepMask(shape="poly", points=[(0.2, 0.2), (0.4, 0.2), (0.4, 0.4)])
    scaled = mask.scaled_points(0.5, 0.5, 0.2, 0.2)
    assert scaled[0][0] >= 0.5 and scaled[0][1] >= 0.5
    assert all(0.5 <= x <= 0.7 and 0.5 <= y <= 0.7 for x, y in scaled)


def test_wave_effect_changes_pixels_and_is_deterministic():
    image = make_gradient(40, 60)
    effect = get_effect("distort.wave")
    params = effect.normalize({"amplitude": 12.0, "wavelength": 24.0, "position": 0.35})
    first = effect.apply(image, params, RenderContext())
    second = effect.apply(image, params, RenderContext())
    assert first.rgb.shape == image.rgb.shape
    assert np.isfinite(first.rgb).all()
    np.testing.assert_array_equal(first.rgb, second.rgb)
    assert not np.allclose(first.rgb, image.rgb)


def test_wave_line_position_moves_distortion():
    image = make_gradient(20, 40)
    effect = get_effect("distort.wave")
    params = effect.normalize({"mode": "step", "amplitude": 8.0, "position": 0.2})
    other = effect.normalize({"mode": "step", "amplitude": 8.0, "position": 0.8})
    result = effect.apply(image, params, RenderContext())
    shifted = effect.apply(image, other, RenderContext())
    assert result.rgb.shape == image.rgb.shape
    assert not np.allclose(result.rgb, shifted.rgb)


@pytest.mark.gui
def test_preview_mask_drag_emits_changed(qapp):
    from PySide6.QtCore import QPoint, Qt
    from PySide6.QtGui import QImage
    from PySide6.QtTest import QTest

    from ditherstudio.gui.preview import PreviewWidget

    preview = PreviewWidget()
    preview.resize(500, 360)
    image = QImage(120, 80, QImage.Format.Format_RGB888)
    image.fill(0)
    preview.set_images(image, image, (120, 80))
    preview.set_overlays(mask={"shape": "rect", "x": 0.2, "y": 0.2, "w": 0.5, "h": 0.6})
    preview.show()
    qapp.processEvents()
    seen = []
    preview.maskChanged.connect(seen.append)
    shape = preview._mask_rect_screen()
    assert shape is not None
    start = QPoint(int(shape.right()), int(shape.center().y()))
    QTest.mousePress(preview, Qt.MouseButton.LeftButton, pos=start)
    QTest.mouseMove(preview, QPoint(start.x() - 30, start.y()))
    QTest.mouseRelease(preview, Qt.MouseButton.LeftButton, pos=QPoint(start.x() - 30, start.y()))
    assert seen
    assert seen[-1]["w"] < 0.5


@pytest.mark.gui
def test_preview_wave_guide_drag_emits_position(qapp):
    from PySide6.QtCore import QPoint, Qt
    from PySide6.QtGui import QImage
    from PySide6.QtTest import QTest

    from ditherstudio.gui.preview import PreviewWidget

    preview = PreviewWidget()
    preview.resize(500, 360)
    image = QImage(120, 80, QImage.Format.Format_RGB888)
    image.fill(0)
    preview.set_images(image, image, (120, 80))
    preview.set_overlays(wave={"direction": "vertical", "position": 0.5})
    preview.show()
    qapp.processEvents()
    seen = []
    preview.guideMoved.connect(seen.append)
    rect = preview._image_rect()
    start = QPoint(int(rect.center().x()), int(rect.center().y()))
    QTest.mousePress(preview, Qt.MouseButton.LeftButton, pos=start)
    QTest.mouseMove(preview, QPoint(start.x() + 25, start.y()))
    QTest.mouseRelease(preview, Qt.MouseButton.LeftButton, pos=QPoint(start.x() + 25, start.y()))
    assert seen
    assert seen[-1] > 0.5


@pytest.mark.gui
def test_preview_corner_handle_resizes_both_axes(qapp):
    from PySide6.QtCore import QPoint, Qt
    from PySide6.QtGui import QImage
    from PySide6.QtTest import QTest

    from ditherstudio.gui.preview import PreviewWidget

    preview = PreviewWidget()
    preview.resize(500, 360)
    image = QImage(120, 80, QImage.Format.Format_RGB888)
    image.fill(0)
    preview.set_images(image, image, (120, 80))
    preview.set_overlays(mask={"shape": "rect", "x": 0.2, "y": 0.2, "w": 0.5, "h": 0.6})
    preview.show()
    qapp.processEvents()
    seen = []
    preview.maskChanged.connect(seen.append)
    shape = preview._mask_rect_screen()
    assert shape is not None
    start = QPoint(int(shape.right()), int(shape.bottom()))
    QTest.mousePress(preview, Qt.MouseButton.LeftButton, pos=start)
    QTest.mouseMove(preview, QPoint(start.x() + 20, start.y() + 12))
    QTest.mouseRelease(preview, Qt.MouseButton.LeftButton, pos=QPoint(start.x() + 20, start.y() + 12))
    assert seen
    assert seen[-1]["w"] > 0.5
    assert seen[-1]["h"] > 0.6


@pytest.mark.gui
def test_preview_lasso_draws_polygon(qapp):
    from PySide6.QtCore import QPoint, Qt
    from PySide6.QtGui import QImage
    from PySide6.QtTest import QTest

    from ditherstudio.gui.preview import PreviewWidget

    preview = PreviewWidget()
    preview.resize(500, 360)
    image = QImage(120, 80, QImage.Format.Format_RGB888)
    image.fill(0)
    preview.set_images(image, image, (120, 80))
    preview.set_overlays(
        mask={
            "shape": "poly",
            "x": 0.3,
            "y": 0.3,
            "w": 0.4,
            "h": 0.4,
            "points": [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]],
        }
    )
    preview.show()
    qapp.processEvents()
    seen = []
    preview.maskChanged.connect(seen.append)
    rect = preview._image_rect()
    start = QPoint(int(rect.left() + 8), int(rect.top() + 8))
    QTest.mousePress(preview, Qt.MouseButton.LeftButton, pos=start)
    for dx, dy in ((30, 5), (55, 35), (18, 50), (5, 20)):
        QTest.mouseMove(preview, QPoint(start.x() + dx, start.y() + dy))
    QTest.mouseRelease(preview, Qt.MouseButton.LeftButton, pos=QPoint(start.x() + 5, start.y() + 20))
    assert seen
    polygon = seen[-1]
    assert polygon["shape"] == "poly"
    assert len(polygon["points"]) >= 3


@pytest.mark.gui
def test_mask_panel_switches_to_polygon_and_edits_pixels(qapp):
    from ditherstudio.core.pipeline import Step
    from ditherstudio.gui.params_panel import ParamsPanel

    panel = ParamsPanel()
    panel.set_canvas_size((1000, 500))
    panel.set_step(Step("color.tone"))
    seen = []
    draws = []
    editor = panel._mask_editor
    panel.maskChanged.connect(seen.append)
    panel.maskDrawRequested.connect(lambda: draws.append(True))
    editor._switch.setChecked(True)
    editor._shape.setCurrentIndex(editor._shape.findData("poly"))
    assert seen[-1].shape == "poly"
    assert len(seen[-1].points) >= 3
    # «Произвольная форма» сразу включает лассо.
    assert draws, "выбор многоугольника должен запросить обводку"
    editor._spins["x"].setValue(100)
    assert abs(seen[-1].x - 0.1) < 1e-6
    assert seen[-1].shape == "poly"
    editor._draw.click()
    assert len(draws) >= 2
    panel.deleteLater()


@pytest.mark.gui
def test_preview_polygon_edge_inserts_vertex(qapp):
    from PySide6.QtCore import QPoint, QPointF, Qt
    from PySide6.QtGui import QImage
    from PySide6.QtTest import QTest

    from ditherstudio.gui.preview import PreviewWidget

    preview = PreviewWidget()
    preview.resize(500, 360)
    image = QImage(120, 80, QImage.Format.Format_RGB888)
    image.fill(0)
    preview.set_images(image, image, (120, 80))
    polygon = {
        "shape": "poly",
        "x": 0.2,
        "y": 0.2,
        "w": 0.5,
        "h": 0.5,
        "points": [[0.2, 0.2], [0.7, 0.2], [0.7, 0.7], [0.2, 0.7]],
    }
    preview.set_overlays(mask=polygon)
    preview.show()
    qapp.processEvents()
    rect = preview._image_rect()
    edge = QPointF(rect.left() + rect.width() * 0.45, rect.top() + rect.height() * 0.2)
    assert str(preview._mask_hit(edge)).startswith("e:")
    seen = []
    preview.maskChanged.connect(seen.append)
    start = QPoint(int(edge.x()), int(edge.y()))
    QTest.mousePress(preview, Qt.MouseButton.LeftButton, pos=start)
    QTest.mouseMove(preview, QPoint(start.x(), start.y() - 8))
    QTest.mouseRelease(preview, Qt.MouseButton.LeftButton, pos=QPoint(start.x(), start.y() - 8))
    assert seen
    assert len(seen[-1]["points"]) == 5
    assert seen[-1]["y"] < polygon["y"]


@pytest.mark.gui
def test_preview_draw_hides_existing_mask(qapp):
    from PySide6.QtCore import QPoint, Qt
    from PySide6.QtGui import QImage
    from PySide6.QtTest import QTest

    from ditherstudio.gui.preview import PreviewWidget

    preview = PreviewWidget()
    preview.resize(500, 360)
    image = QImage(120, 80, QImage.Format.Format_RGB888)
    image.fill(0)
    preview.set_images(image, image, (120, 80))
    preview.set_overlays(mask={"shape": "rect", "x": 0.2, "y": 0.2, "w": 0.5, "h": 0.5})
    preview.show()
    qapp.processEvents()
    preview.start_mask_draw()
    assert preview._draw_hide_mask
    rect = preview._image_rect()
    start = QPoint(int(rect.left() + 8), int(rect.top() + 8))
    QTest.mousePress(preview, Qt.MouseButton.LeftButton, pos=start)
    for dx, dy in ((25, 8), (35, 28), (12, 34), (4, 16)):
        QTest.mouseMove(preview, QPoint(start.x() + dx, start.y() + dy))
    QTest.mouseRelease(preview, Qt.MouseButton.LeftButton, pos=QPoint(start.x() + 4, start.y() + 16))
    assert not preview._draw_hide_mask


@pytest.mark.gui
def test_mask_controls_emit_half_and_feather(qapp):
    from ditherstudio.core.pipeline import Step
    from ditherstudio.gui.params_panel import ParamsPanel

    panel = ParamsPanel()
    panel.set_step(Step("color.tone"))
    seen = []
    editor = panel._mask_editor
    panel.maskChanged.connect(seen.append)
    editor._switch.setChecked(True)
    assert seen and seen[-1] is not None
    editor._half.click()
    assert seen[-1].x == 0.0 and seen[-1].w == 0.5
    editor._feather.setValue(40)
    assert seen[-1].feather == 0.4
    panel.deleteLater()
