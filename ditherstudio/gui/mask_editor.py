"""Mask editor shared by the step parameters and the canvas-mask page.

One widget drives both the per-step region mask and the pipeline-wide canvas
mask: the owner (a step, or the main window) decides where the emitted
``StepMask`` is stored.  The switch text differs — «Только в маске» for a step
and «Работать только с маской» for the canvas mask.
"""

from __future__ import annotations

from typing import Callable

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QDoubleSpinBox,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QSlider,
    QVBoxLayout,
    QWidget,
)

from ..core.mask import StepMask
from .i18n import tr


class MaskEditor(QWidget):
    """Shape, geometry, edge, invert and the on/off switch for one mask."""

    maskChanged = Signal(object)  # StepMask when the switch is on, None when off
    enabledChanged = Signal(bool)
    drawRequested = Signal()

    def __init__(
        self,
        parent: QWidget | None = None,
        *,
        switch_text: str = "Только в маске",
        switch_tooltip: str = "Применить шаг только внутри области; остальное оставить как было.",
        keep_mask_when_off: bool = False,
        on_changed: Callable[[], None] | None = None,
    ) -> None:
        super().__init__(parent)
        self._mask: StepMask | None = None
        self._enabled = False
        self._canvas_size: tuple[int, int] = (0, 0)
        self._loading = True
        self._keep_mask_when_off = bool(keep_mask_when_off)
        self._on_changed = on_changed

        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(7)

        self._switch = QCheckBox(tr(switch_text))
        self._switch.setToolTip(tr(switch_tooltip))
        layout.addWidget(self._switch)

        shape_row = QHBoxLayout()
        shape_row.setSpacing(8)
        shape_label = QLabel(tr("Форма"))
        shape_label.setObjectName("Muted")
        shape_row.addWidget(shape_label, 1)
        self._shape = QComboBox()
        self._shape.addItem(tr("Прямоугольник"), "rect")
        self._shape.addItem(tr("Эллипс"), "ellipse")
        self._shape.addItem(tr("Произвольная форма"), "poly")
        shape_row.addWidget(self._shape)
        layout.addLayout(shape_row)

        # Photoshop-style numeric geometry: X/Y of the top-left corner and the
        # box size in image pixels for all three shapes.
        self._spins: dict[str, QDoubleSpinBox] = {}
        for keys, labels in ((("x", "y"), ("X", "Y")), (("w", "h"), ("Ш", "В"))):
            field_row = QHBoxLayout()
            field_row.setSpacing(6)
            for key, label in zip(keys, labels):
                caption = QLabel(tr(label))
                caption.setObjectName("Muted")
                field_row.addWidget(caption)
                spin = QDoubleSpinBox()
                spin.setDecimals(0)
                spin.setRange(0.0, 100000.0)
                spin.setSingleStep(1.0)
                spin.setKeyboardTracking(False)
                spin.setSuffix(" px")
                spin.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
                spin.setMinimumWidth(74)
                spin.valueChanged.connect(self._geometry_changed)
                self._spins[key] = spin
                field_row.addWidget(spin, 1)
            layout.addLayout(field_row)

        feather_row = QHBoxLayout()
        feather_row.setSpacing(8)
        feather_label = QLabel(tr("Край"))
        feather_label.setObjectName("Muted")
        feather_row.addWidget(feather_label, 1)
        self._feather_value = QLabel("0%")
        self._feather_value.setObjectName("Value")
        self._feather_value.setMinimumWidth(40)
        self._feather_value.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        feather_row.addWidget(self._feather_value)
        layout.addLayout(feather_row)
        self._feather = QSlider(Qt.Orientation.Horizontal)
        self._feather.setRange(0, 100)
        layout.addWidget(self._feather)

        action_row = QHBoxLayout()
        action_row.setSpacing(6)
        self._half = QPushButton(tr("Половина"))
        self._half.setObjectName("Chip")
        self._half.clicked.connect(self._make_half)
        action_row.addWidget(self._half)
        self._draw = QPushButton(tr("Обвести"))
        self._draw.setObjectName("Chip")
        self._draw.setToolTip(tr("Обвести новую область: форма станет произвольной"))
        self._draw.clicked.connect(self._start_drawing)
        action_row.addWidget(self._draw)
        self._clear = QPushButton(tr("Сбросить"))
        self._clear.setObjectName("Chip")
        self._clear.setToolTip(tr("Сбросить маску к области по умолчанию"))
        self._clear.clicked.connect(self._reset_mask)
        action_row.addWidget(self._clear)
        action_row.addStretch(1)
        layout.addLayout(action_row)
        # Own row: three chips plus the checkbox made this the widest row of the
        # whole inspector and clipped the panel on the right.
        self._invert = QCheckBox(tr("Инверсия"))
        layout.addWidget(self._invert)

        self._hint = QLabel("")
        self._hint.setObjectName("Faint")
        self._hint.setWordWrap(True)
        layout.addWidget(self._hint)

        self._switch.toggled.connect(self._toggled)
        self._shape.currentIndexChanged.connect(self._shape_changed)
        self._feather.valueChanged.connect(self._feather_changed)
        self._invert.toggled.connect(self._emit)
        self._loading = False
        self._apply_controls(StepMask(x=0.1, y=0.1, w=0.8, h=0.8))
        self._update_enabled()

    # -- public API -------------------------------------------------------
    @property
    def switch(self) -> QCheckBox:
        return self._switch

    def is_checked(self) -> bool:
        return self._switch.isChecked()

    def mask(self) -> StepMask | None:
        return self._mask.copy() if self._mask is not None else None

    def set_canvas_size(self, size: tuple[int, int]) -> None:
        width = max(0, int(size[0]))
        height = max(0, int(size[1]))
        if (width, height) == self._canvas_size:
            return
        self._canvas_size = (width, height)
        if self._mask is not None:
            self._apply_controls(self._mask)

    def set_mask(self, mask: StepMask | dict | None, *, checked: bool | None = None) -> None:
        """Show an existing mask without emitting changes back."""

        if isinstance(mask, dict):
            mask = StepMask.from_dict(mask)
        if mask is not None and not isinstance(mask, StepMask):
            raise TypeError("Маска должна быть StepMask или dict")
        self._loading = True
        try:
            if mask is not None:
                self._mask = mask.copy()
                self._apply_controls(self._mask)
            self._switch.setChecked(bool(checked if checked is not None else mask is not None))
        finally:
            self._loading = False
        self._update_enabled()

    def enable_mask(self) -> None:
        if not self._switch.isChecked():
            self._switch.setChecked(True)

    def refresh(self) -> None:
        self._update_enabled()

    # -- internals --------------------------------------------------------
    def _pixel_canvas(self) -> tuple[int, int]:
        width, height = self._canvas_size
        return (width if width > 0 else 1000, height if height > 0 else 1000)

    def _apply_controls(self, mask: StepMask) -> None:
        widgets = (self._switch, self._shape, self._feather, self._invert, *self._spins.values())
        for widget in widgets:
            widget.blockSignals(True)
        try:
            if mask.shape == "group":
                self._shape.setCurrentIndex(0 if self._shape.count() else -1)
            else:
                self._shape.setCurrentIndex(max(0, self._shape.findData(mask.shape)))
            self._feather.setValue(int(round(mask.feather * 100)))
            self._invert.setChecked(mask.invert)
            width, height = self._pixel_canvas()
            for key, value in (("x", width), ("y", height), ("w", width), ("h", height)):
                self._spins[key].setMaximum(float(value))
            self._spins["x"].setValue(round(mask.x * width))
            self._spins["y"].setValue(round(mask.y * height))
            self._spins["w"].setValue(round(mask.w * width))
            self._spins["h"].setValue(round(mask.h * height))
        finally:
            for widget in widgets:
                widget.blockSignals(False)
        self._feather_value.setText(f"{int(round(mask.feather * 100))}%")
        self._update_hint()
        self._update_enabled()

    def _seed(self) -> StepMask:
        if self._mask is not None:
            mask = self._mask.copy()
            # Объединённая маска правится только в веб-версии: не разбираем её
            # на «форму и рамку», иначе части потеряются.
            if mask.shape == "group":
                mask.invert = self._invert.isChecked()
                return mask
            shape = str(self._shape.currentData() or mask.shape)
            if shape == "poly" and not mask.points:
                mask.shape = "poly"
                mask.points = []
            else:
                mask.shape = shape
                if shape != "poly":
                    mask.points = []
            mask.feather = self._feather.value() / 100.0
            mask.invert = self._invert.isChecked()
            return mask
        return StepMask(
            shape=str(self._shape.currentData() or "rect"),
            feather=self._feather.value() / 100.0,
            invert=self._invert.isChecked(),
        )

    def _commit(self, mask: StepMask) -> None:
        self._mask = mask.copy()
        if self._keep_mask_when_off or self.is_checked():
            self.maskChanged.emit(self._mask.copy())
            if self._on_changed is not None:
                self._on_changed()

    def _toggled(self, enabled: bool) -> None:
        if self._loading:
            return
        self._update_enabled()
        self.enabledChanged.emit(enabled)
        if enabled:
            self._commit(self._seed())
        elif self._keep_mask_when_off and self._mask is not None:
            self.maskChanged.emit(self._mask.copy())
        else:
            self._mask = None
            self.maskChanged.emit(None)

    def _geometry_changed(self, *_args) -> None:
        if self._loading:
            return
        width, height = self._pixel_canvas()
        x = self._spins["x"].value() / width
        y = self._spins["y"].value() / height
        w = self._spins["w"].value() / width
        h = self._spins["h"].value() / height
        shape = str(self._shape.currentData() or "rect")
        base = self._mask.copy() if self._mask is not None else None
        points: list[tuple[float, float]] = []
        if shape == "poly":
            old = base or StepMask(x=0.1, y=0.1, w=0.8, h=0.8)
            points = old.scaled_points(x, y, w, h) if old.points else []
        try:
            mask = StepMask(
                shape=shape,
                x=x,
                y=y,
                w=w,
                h=h,
                feather=self._feather.value() / 100.0,
                invert=self._invert.isChecked(),
                points=points,
            )
        except (TypeError, ValueError):
            return
        self._commit(mask)

    def _shape_changed(self, *_args) -> None:
        self._update_hint()
        self._emit()
        if str(self._shape.currentData() or "rect") == "poly":
            # Choosing the freeform shape means «draw it now», like the web build.
            self._start_drawing()

    def _start_drawing(self) -> None:
        self.drawRequested.emit()

    def _make_half(self) -> None:
        self._commit(
            StepMask(
                shape=str(self._shape.currentData() or "rect"),
                x=0.0,
                y=0.0,
                w=0.5,
                h=1.0,
                feather=self._feather.value() / 100.0,
                invert=self._invert.isChecked(),
            )
        )

    def _reset_mask(self) -> None:
        default = StepMask(x=0.1, y=0.1, w=0.8, h=0.8)
        self._apply_controls(default)
        self._commit(default)

    def _emit(self, *_args) -> None:
        if self._loading:
            return
        self._commit(self._seed())

    def _feather_changed(self, value: int) -> None:
        self._feather_value.setText(f"{value}%")
        self._emit()

    def _update_hint(self) -> None:
        if self._mask is not None and self._mask.shape == "group":
            count = len(self._mask.parts)
            self._hint.setText(tr(
                "Объединённая маска: {count} областей, эффект действует во всех сразу. "
                "Состав собирается в веб-версии; здесь маску можно включить, выключить или инвертировать."
            ).format(count=count))
            return
        if str(self._shape.currentData() or "rect") == "poly":
            text = tr(
                "Обведите область мышью или расставьте точки щелчками, Enter — замкнуть. "
                "Щелчок по ребру добавляет точку. Shift — пропорции, Alt — от центра, "
                "стрелки — сдвиг на 1 px."
            )
        else:
            text = tr(
                "Тяните углы и стороны рамки. Shift — сохранить пропорции, Alt — от центра, "
                "стрелки — сдвиг на 1 px."
            )
        self._hint.setText(text)

    def _update_enabled(self) -> None:
        group = self._mask is not None and self._mask.shape == "group"
        for widget in (self._shape, self._feather, self._draw, self._clear, *self._spins.values()):
            widget.setEnabled(not group)
        self._invert.setEnabled(True)
        self._half.setEnabled(not group)
        self._hint.setVisible(True)
