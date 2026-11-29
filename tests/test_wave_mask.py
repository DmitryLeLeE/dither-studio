"""Region masks and the interactive wave distortion."""

from __future__ import annotations

import numpy as np

from ditherstudio.core.effects import get_effect
from ditherstudio.core.effects.base import RenderContext
from ditherstudio.core.image import ImageData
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


def test_mask_controls_emit_half_and_feather(qapp):
    from ditherstudio.core.pipeline import Step
    from ditherstudio.gui.params_panel import ParamsPanel

    panel = ParamsPanel()
    panel.set_step(Step("color.tone"))
    seen = []
    panel.maskChanged.connect(seen.append)
    panel._mask_enabled.setChecked(True)
    assert seen and seen[-1] is not None
    panel._mask_half.click()
    assert seen[-1].x == 0.0 and seen[-1].w == 0.5
    panel._mask_feather.setValue(40)
    assert seen[-1].feather == 0.4
    panel.deleteLater()
