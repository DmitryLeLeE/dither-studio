"""Parameter editor generated from an effect's Param declarations."""

from __future__ import annotations

from typing import Any, Callable

from PySide6.QtCore import Qt, Signal
from PySide6.QtGui import QColor, QIcon, QPixmap
from PySide6.QtWidgets import (
    QCheckBox,
    QColorDialog,
    QComboBox,
    QDoubleSpinBox,
    QFormLayout,
    QFrame,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QScrollArea,
    QSpinBox,
    QVBoxLayout,
    QWidget,
)

from ..core.effects import CATEGORY_LABELS, get_effect
from ..core.palettes import PALETTE_CHOICES
from ..core.params import Param
from ..core.pipeline import Step
from .theme import COLORS


class ColorButton(QPushButton):
    colorChanged = Signal(str)

    def __init__(self, value: str, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._value = value.upper()
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self.setMinimumHeight(28)
        self.clicked.connect(self._choose)
        self._refresh()

    @property
    def value(self) -> str:
        return self._value

    def set_value(self, value: str) -> None:
        self._value = str(value).upper()
        self._refresh()

    def _refresh(self) -> None:
        pixmap = QPixmap(14, 14)
        pixmap.fill(QColor(self._value))
        self.setIcon(QIcon(pixmap))
        self.setText(self._value)

    def _choose(self) -> None:
        color = QColorDialog.getColor(QColor(self._value), self, "Цвет")
        if color.isValid():
            self.set_value(color.name().upper())
            self.colorChanged.emit(self._value)


class ParamsPanel(QWidget):
    paramsChanged = Signal(dict)
    resetRequested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._step: Step | None = None
        self._getters: dict[str, Callable[[], Any]] = {}
        self._rows: dict[str, tuple[QWidget, QWidget]] = {}
        self._visibility: list[tuple[Param, Callable[[], Any]]] = []
        self._loading = False

        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.setSpacing(0)

        header = QFrame()
        header.setObjectName("Card")
        header_layout = QVBoxLayout(header)
        header_layout.setContentsMargins(14, 12, 14, 12)
        header_layout.setSpacing(5)
        badge_row = QHBoxLayout()
        self._badge = QLabel("")
        self._badge.setObjectName("Badge")
        badge_row.addWidget(self._badge)
        badge_row.addStretch(1)
        header_layout.addLayout(badge_row)
        self._title = QLabel("Параметры")
        self._title.setObjectName("EffectTitle")
        self._title.setWordWrap(True)
        header_layout.addWidget(self._title)
        self._description = QLabel("Выберите шаг pipeline, чтобы настроить его.")
        self._description.setObjectName("Muted")
        self._description.setWordWrap(True)
        header_layout.addWidget(self._description)
        outer.addWidget(header)

        self._scroll = QScrollArea()
        self._scroll.setWidgetResizable(True)
        self._scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self._content = QWidget()
        self._form = QFormLayout(self._content)
        self._form.setContentsMargins(14, 12, 14, 12)
        self._form.setSpacing(10)
        self._form.setLabelAlignment(Qt.AlignmentFlag.AlignLeft)
        self._form.setFieldGrowthPolicy(QFormLayout.FieldGrowthPolicy.ExpandingFieldsGrow)
        self._scroll.setWidget(self._content)
        outer.addWidget(self._scroll, 1)

        footer = QHBoxLayout()
        footer.setContentsMargins(14, 10, 14, 12)
        self._reset_button = QPushButton("Сбросить параметры")
        self._reset_button.setObjectName("Ghost")
        self._reset_button.clicked.connect(self.resetRequested.emit)
        footer.addWidget(self._reset_button)
        footer.addStretch(1)
        outer.addLayout(footer)

        self._clear()

    @property
    def step(self) -> Step | None:
        return self._step

    def set_step(self, step: Step | None) -> None:
        self._step = step
        self._build()

    def refresh_values(self) -> None:
        if self._step is not None:
            self._build()

    def _clear(self) -> None:
        while self._form.rowCount():
            self._form.removeRow(0)
        self._getters.clear()
        self._rows.clear()
        self._visibility.clear()

    def _build(self) -> None:
        self._loading = True
        self._clear()
        step = self._step
        if step is None:
            self._badge.hide()
            self._title.setText("Параметры")
            self._description.setText("Выберите шаг pipeline, чтобы настроить его.")
            self._reset_button.setEnabled(False)
            self._loading = False
            return
        effect = get_effect(step.effect)
        self._badge.show()
        self._badge.setText(CATEGORY_LABELS.get(effect.category, effect.category).upper())
        self._title.setText(effect.name)
        self._description.setText(effect.description)
        self._reset_button.setEnabled(True)
        for param in effect.params:
            value = step.params.get(param.key, param.default)
            field = self._make_field(param, value)
            label_text = param.label
            if param.suffix:
                label_text = f"{label_text}, {param.suffix}"
            label = QLabel(label_text)
            label.setObjectName("Muted")
            label.setWordWrap(True)
            if param.help:
                label.setToolTip(param.help)
                field.setToolTip(param.help)
            self._form.addRow(label, field)
            self._rows[param.key] = (label, field)
            if param.visible_if is not None:
                self._visibility.append(
                    (param, lambda key=param.visible_if[0], expected=param.visible_if[1]: self._current_value(key) == expected)
                )
        self._sync_visibility()
        self._loading = False

    def _make_field(self, param: Param, value: Any) -> QWidget:
        if param.kind in {"int", "seed"}:
            widget = QSpinBox()
            widget.setRange(int(param.minimum or 0), int(param.maximum or 2_147_483_647))
            if param.step:
                widget.setSingleStep(int(param.step))
            widget.setValue(int(value))
            widget.valueChanged.connect(self._emit)
            self._getters[param.key] = widget.value
            return widget
        if param.kind == "float":
            widget = QDoubleSpinBox()
            widget.setRange(float(param.minimum if param.minimum is not None else -1e9), float(param.maximum if param.maximum is not None else 1e9))
            step = float(param.step or 0.01)
            widget.setSingleStep(step)
            decimals = 0
            probe = step
            while probe < 1 and decimals < 4:
                probe *= 10
                decimals += 1
            widget.setDecimals(max(2, decimals) if step < 1 else max(1, decimals))
            widget.setValue(float(value))
            widget.setKeyboardTracking(False)
            widget.valueChanged.connect(self._emit)
            self._getters[param.key] = widget.value
            return widget
        if param.kind == "bool":
            widget = QCheckBox()
            widget.setChecked(bool(value))
            widget.toggled.connect(self._emit)
            self._getters[param.key] = widget.isChecked
            return widget
        if param.kind == "choice":
            widget = QComboBox()
            for choice_value, label in param.choices:
                widget.addItem(label, choice_value)
            index = widget.findData(value)
            widget.setCurrentIndex(max(0, index))
            widget.currentIndexChanged.connect(self._emit)
            self._getters[param.key] = widget.currentData
            return widget
        if param.kind == "palette":
            widget = QComboBox()
            for choice_value, label in PALETTE_CHOICES:
                widget.addItem(label, choice_value)
            index = widget.findData(value)
            widget.setCurrentIndex(max(0, index))
            widget.currentIndexChanged.connect(self._emit)
            self._getters[param.key] = widget.currentData
            return widget
        if param.kind == "color":
            widget = ColorButton(str(value))
            widget.colorChanged.connect(self._emit)
            self._getters[param.key] = lambda: widget.value
            return widget
        widget = QLineEdit(str(value))
        widget.textChanged.connect(self._emit)
        self._getters[param.key] = widget.text
        return widget

    def _current_value(self, key: str) -> Any:
        getter = self._getters.get(key)
        return getter() if getter is not None else None

    def current_values(self) -> dict[str, Any]:
        return {key: getter() for key, getter in self._getters.items()}

    def _sync_visibility(self) -> None:
        for param, condition in self._visibility:
            visible = bool(condition())
            row = self._rows.get(param.key)
            if row:
                row[0].setVisible(visible)
                row[1].setVisible(visible)

    def _emit(self, *_args) -> None:
        if self._loading:
            return
        self._sync_visibility()
        self.paramsChanged.emit(self.current_values())
