"""Parameter inspector generated from an effect's Param declarations.

The reference UI groups sliders into coloured collapsible bands with a reset
per band.  We derive the bands from parameter kinds, so every existing and
future effect gets the same treatment without hand-written UI code.
"""

from __future__ import annotations

from typing import Any, Callable

from PySide6.QtCore import QSize, Qt, Signal
from PySide6.QtGui import QColor, QIcon, QPixmap
from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QColorDialog,
    QDoubleSpinBox,
    QFrame,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QScrollArea,
    QSlider,
    QToolButton,
    QVBoxLayout,
    QWidget,
)

from ..core.effects import get_effect
from ..core.palettes import PALETTE_CHOICES, PALETTES
from ..core.params import Param
from ..core.mask import StepMask
from ..core.pipeline import BLEND_MODES, Step
from .icons import make_icon
from .i18n import category_label, choice_label, effect_description, effect_name, param_label, tr
from .theme import CATEGORY_COLORS, COLORS
from .widgets import SwatchStrip, ToggleSwitch

_GROUP_ORDER = ("Основные", "Цвет и палитра", "Переключатели", "Случайность")
_GROUP_COLORS = {
    "Основные": None,
    "Цвет и палитра": "#8FD16A",
    "Переключатели": "#C68CF0",
    "Случайность": "#F06A8A",
}


def _group_of(param: Param) -> str:
    if param.kind in {"palette", "color"}:
        return "Цвет и палитра"
    if param.kind == "seed":
        return "Случайность"
    if param.kind == "bool":
        return "Переключатели"
    return "Основные"


class ColorButton(QPushButton):
    colorChanged = Signal(str)

    def __init__(self, value: str, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._value = str(value).upper()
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
        pixmap = QPixmap(16, 16)
        pixmap.fill(QColor(self._value))
        self.setIcon(QIcon(pixmap))
        self.setIconSize(QSize(16, 16))
        self.setText(self._value)

    def _choose(self) -> None:
        color = QColorDialog.getColor(QColor(self._value), self, "Цвет")
        if color.isValid():
            self.set_value(color.name().upper())
            self.colorChanged.emit(self._value)


class SectionBand(QFrame):
    """Colour band with a collapse arrow and a per-group reset."""

    toggled = Signal(bool)
    resetRequested = Signal()

    def __init__(self, title: str, color: str, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("SectionHeader")
        self._color = color
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        band_bg = COLORS["surface_2"]
        band_text = COLORS["text"]
        self.setStyleSheet(
            f"QFrame#SectionHeader {{ background: {band_bg}; "
            f"border-left: 2px solid {color}; border-radius: 4px; }}"
        )
        layout = QHBoxLayout(self)
        layout.setContentsMargins(6, 5, 6, 5)
        layout.setSpacing(4)
        self._arrow = QToolButton()
        self._arrow.setArrowType(Qt.ArrowType.DownArrow)
        self._arrow.setAutoRaise(True)
        self._arrow.setFixedSize(18, 18)
        self._arrow.setStyleSheet(f"QToolButton {{ color: {band_text}; border: none; }}")
        layout.addWidget(self._arrow)
        label = QLabel(title)
        label.setObjectName("SectionTitle")
        label.setStyleSheet(f"color: {band_text};")
        layout.addWidget(label)
        layout.addStretch(1)
        self._reset = QToolButton()
        self._reset.setToolTip(tr("Сбросить группу"))
        self._reset.setAutoRaise(True)
        self._reset.setFixedSize(20, 20)
        self._reset.setIcon(make_icon("reset", band_text, 40))
        self._reset.setIconSize(QSize(13, 13))
        self._reset.clicked.connect(self.resetRequested.emit)
        layout.addWidget(self._reset)
        self._reset.hide()

    def set_collapsed(self, collapsed: bool) -> None:
        self._arrow.setArrowType(Qt.ArrowType.RightArrow if collapsed else Qt.ArrowType.DownArrow)
        self.toggled.emit(collapsed)

    def set_resettable(self, value: bool) -> None:
        self._reset.setVisible(value)

    def mouseReleaseEvent(self, event) -> None:  # noqa: N802
        if event.button() == Qt.MouseButton.LeftButton:
            collapsed = self._arrow.arrowType() == Qt.ArrowType.DownArrow
            self.set_collapsed(collapsed)
        super().mouseReleaseEvent(event)


def _palette_colors(key: object) -> list[str]:
    info = PALETTES.get(str(key))
    return list(info.colors) if info is not None else []


class ParamRow(QWidget):
    """One parameter: label + compact value control, slider underneath."""

    changed = Signal()
    committed = Signal()

    def __init__(self, param: Param, value: Any, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.param = param
        self._getter: Callable[[], Any] = lambda: value
        self._loading = True
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(4)

        top = QHBoxLayout()
        top.setContentsMargins(0, 0, 0, 0)
        top.setSpacing(8)
        title = param_label(param.label or param.key)
        if param.suffix:
            title = f"{title}, {param.suffix}"
        self.label = QLabel(title)
        self.label.setObjectName("Muted")
        self.label.setWordWrap(True)
        top.addWidget(self.label, 1)
        self.control = self._build_control(param, value)
        if self.control is not None:
            top.addWidget(self.control)
        layout.addLayout(top)
        self.slider = self._build_slider(param, value)
        if self.slider is not None:
            layout.addWidget(self.slider)
        if param.help:
            self.setToolTip(param.help)
        self._loading = False

    # -- construction -----------------------------------------------------
    def _build_control(self, param: Param, value: Any) -> QWidget | None:
        if param.kind in {"int", "seed", "float"}:
            return self._build_number(param, value)
        if param.kind == "bool":
            switch = ToggleSwitch(bool(value))
            switch.toggled.connect(self._emit)
            self._switch = switch
            self._getter = switch.isChecked
            return switch
        if param.kind == "choice":
            combo = QComboBox()
            for choice_value, label in param.choices:
                combo.addItem(choice_label(label), choice_value)
            combo.setCurrentIndex(max(0, combo.findData(value)))
            combo.currentIndexChanged.connect(self._emit)
            combo.activated.connect(lambda _index: self.committed.emit())
            self._combo = combo
            self._getter = combo.currentData
            combo.setMinimumWidth(150)
            return combo
        if param.kind == "palette":
            wrapper = QWidget()
            box = QVBoxLayout(wrapper)
            box.setContentsMargins(0, 0, 0, 0)
            box.setSpacing(4)
            combo = QComboBox()
            for choice_value, label in PALETTE_CHOICES:
                combo.addItem(choice_label(label), choice_value)
            combo.setCurrentIndex(max(0, combo.findData(value)))
            combo.setMinimumWidth(150)
            strip = SwatchStrip(_palette_colors(value))
            combo.currentIndexChanged.connect(lambda _i: (strip.set_colors(_palette_colors(combo.currentData())), self._emit()))
            combo.activated.connect(lambda _index: self.committed.emit())
            box.addWidget(combo)
            box.addWidget(strip)
            wrapper.setMinimumWidth(170)
            self._combo = combo
            self._getter = combo.currentData
            return wrapper
        if param.kind == "color":
            button = ColorButton(str(value))
            button.colorChanged.connect(self._emit)
            self._color = button
            self._getter = lambda: button.value
            return button
        edit = QLineEdit(str(value))
        edit.textChanged.connect(self._emit)
        self._line = edit
        self._getter = edit.text
        return edit

    def _build_number(self, param: Param, value: Any) -> QLineEdit:
        """Numeric value box.

        A QLineEdit instead of QSpinBox: with a stylesheet and hidden spin
        buttons Qt shrinks the inner line edit to 1 px, so the value would be
        invisible.  The box keeps the reference look and stays editable.
        """

        self._decimals = 0
        if param.kind == "float":
            step = float(param.step or 0.01)
            text = f"{step:.6f}".rstrip("0")
            self._decimals = min(4, max(2, len(text.split(".")[1]) if "." in text else 2))
        self._number = int(value) if param.kind in {"int", "seed"} else float(value)
        edit = QLineEdit()
        edit.setFixedWidth(96)
        edit.setAlignment(Qt.AlignmentFlag.AlignRight)
        edit.setText(self._format_number())
        edit.textEdited.connect(self._number_edited)
        edit.editingFinished.connect(self._number_committed)
        self._spin = edit
        self._number_edit = edit
        self._getter = lambda: self._number
        return edit

    def _format_number(self) -> str:
        if self.param.kind in {"int", "seed"}:
            return f"{int(self._number)}"
        return f"{float(self._number):.{self._decimals}f}"

    def _parse_number(self, text: str) -> float | int | None:
        cleaned = text.strip().replace(",", ".")
        if not cleaned:
            return None
        try:
            value = float(cleaned)
        except ValueError:
            return None
        minimum = self.param.minimum
        maximum = self.param.maximum
        if minimum is not None:
            value = max(float(minimum), value)
        if maximum is not None:
            value = min(float(maximum), value)
        if self.param.kind in {"int", "seed"}:
            return int(round(value))
        return round(value, 4)

    def _number_edited(self, text: str) -> None:
        if self._loading:
            return
        value = self._parse_number(text)
        if value is None:
            return
        self._number = value
        if self.slider is not None:
            self._loading = True
            self.slider.setValue(self._to_slider(self.param, float(value), self._slider_steps))
            self._loading = False
        self._emit()

    def _number_committed(self) -> None:
        self._set_number(self._number)
        self.committed.emit()

    def _set_number(self, value: Any, *, update_slider: bool = True) -> None:
        self._loading = True
        self._number = int(value) if self.param.kind in {"int", "seed"} else float(value)
        if hasattr(self, "_number_edit"):
            self._number_edit.setText(self._format_number())
        if update_slider and self.slider is not None:
            self.slider.setValue(self._to_slider(self.param, float(self._number), self._slider_steps))
        self._loading = False

    def _build_slider(self, param: Param, value: Any) -> QSlider | None:
        if param.kind not in {"int", "float"} or param.key == "seed":
            return None
        if param.minimum is None or param.maximum is None:
            return None
        step = float(param.step or 1.0) if param.kind == "int" else float(param.step or 0.01)
        if step <= 0:
            step = 1.0
        span = float(param.maximum) - float(param.minimum)
        if span <= 0:
            return None
        steps = int(round(span / step))
        if steps > 100_000:
            steps = 100_000
        slider = QSlider(Qt.Orientation.Horizontal)
        slider.setRange(0, max(1, steps))
        slider.setPageStep(max(1, steps // 20))
        slider.setValue(self._to_slider(param, float(value), steps))
        slider.valueChanged.connect(self._slider_changed)
        slider.sliderReleased.connect(self.committed.emit)
        self._slider_steps = steps
        self._slider_step = step
        return slider

    # -- value plumbing ---------------------------------------------------
    def _to_slider(self, param: Param, value: float, steps: int) -> int:
        minimum = float(param.minimum or 0)
        step = (float(param.maximum) - minimum) / steps if steps else 1.0
        return int(round((value - minimum) / step)) if step else 0

    def _from_slider(self, param: Param, position: int) -> float:
        minimum = float(param.minimum or 0)
        step = (float(param.maximum) - minimum) / self._slider_steps
        value = minimum + position * step
        if param.kind == "int":
            return int(round(value))
        return round(value, 4)

    def _slider_changed(self, position: int) -> None:
        if self._loading:
            return
        value = self._from_slider(self.param, position)
        self._set_number(value, update_slider=False)
        self._emit()

    def _emit(self, *_args) -> None:
        if self._loading:
            return
        self.changed.emit()

    def value(self) -> Any:
        return self._getter()

    def set_value(self, value: Any) -> None:
        self._loading = True
        if self.param.kind in {"int", "seed", "float"} and hasattr(self, "_number_edit"):
            self._set_number(value)
        elif self.param.kind == "bool" and hasattr(self, "_switch"):
            self._switch.setChecked(bool(value))
        elif hasattr(self, "_combo"):
            self._combo.setCurrentIndex(max(0, self._combo.findData(value)))
        elif hasattr(self, "_color"):
            self._color.set_value(str(value))
        elif hasattr(self, "_line"):
            self._line.setText(str(value))
        self._loading = False


class ParamGroup(QWidget):
    resetRequested = Signal(list)

    def __init__(self, title: str, color: str, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(8)
        self.band = SectionBand(title, color)
        layout.addWidget(self.band)
        self.body = QWidget()
        self.body_layout = QVBoxLayout(self.body)
        self.body_layout.setContentsMargins(6, 2, 2, 8)
        self.body_layout.setSpacing(12)
        layout.addWidget(self.body)
        self.band.toggled.connect(lambda collapsed: self.body.setVisible(not collapsed))
        self.band.resetRequested.connect(self._reset)
        self._rows: list[ParamRow] = []

    def add_row(self, row: ParamRow) -> None:
        self._rows.append(row)
        self.body_layout.addWidget(row)

    def _reset(self) -> None:
        self.resetRequested.emit([row.param.key for row in self._rows])

    def rows(self) -> list[ParamRow]:
        return self._rows


class ParamsPanel(QWidget):
    paramsChanged = Signal(dict)
    resetRequested = Signal()
    resetGroupRequested = Signal(list)
    committed = Signal()
    stepOptionsChanged = Signal(dict)
    maskChanged = Signal(object)
    maskDrawRequested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("PageHost")
        self._step: Step | None = None
        self._rows: dict[str, ParamRow] = {}
        self._groups: list[ParamGroup] = []
        self._visibility: list[tuple[Param, Callable[[], Any]]] = []
        self._collapsed: set[str] = set()
        self._loading = False
        self._layer: QWidget | None = None
        self._canvas_size: tuple[int, int] = (0, 0)

        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.setSpacing(0)

        header = QWidget()
        header_layout = QVBoxLayout(header)
        header_layout.setContentsMargins(16, 14, 16, 8)
        header_layout.setSpacing(6)
        self._badge = QLabel("")
        self._badge.setObjectName("Chip")
        badge_row = QHBoxLayout()
        badge_row.setContentsMargins(0, 0, 0, 0)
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
        self._content_layout = QVBoxLayout(self._content)
        self._content_layout.setContentsMargins(14, 4, 12, 18)
        self._content_layout.setSpacing(10)
        self._content_layout.addStretch(1)
        self._scroll.setWidget(self._content)
        outer.addWidget(self._scroll, 1)

        self._empty = QLabel(
            "Добавьте эффект в pipeline — параметры появятся здесь.\n"
            "Эффекты открываются на вкладке «Библиотека» слева."
        )
        self._empty.setObjectName("Faint")
        self._empty.setWordWrap(True)
        self._empty.setAlignment(Qt.AlignmentFlag.AlignCenter)
        outer.addWidget(self._empty)
        self._empty.hide()

        self._build()

    # -- public API -------------------------------------------------------
    @property
    def step(self) -> Step | None:
        return self._step

    def set_step(self, step: Step | None) -> None:
        self._step = step
        self._build()

    def set_canvas_size(self, size: tuple[int, int]) -> None:
        """Image size for the pixel fields of the mask (0, 0 means no image)."""

        width = max(0, int(size[0]))
        height = max(0, int(size[1]))
        if (width, height) == self._canvas_size:
            return
        self._canvas_size = (width, height)
        if self._step is not None and hasattr(self, "_mask_enabled"):
            self._set_mask_controls(self._step.mask)

    def refresh_values(self) -> None:
        if self._step is None:
            return
        effect = get_effect(self._step.effect)
        for param in effect.params:
            row = self._rows.get(param.key)
            if row is not None:
                row.set_value(self._step.params.get(param.key, param.default))
        self._sync_visibility()
        self._refresh_reset_state()
        if hasattr(self, "_mask_enabled"):
            self._set_mask_controls(self._step.mask)

    def _refresh_reset_state(self) -> None:
        if self._step is None:
            return
        effect = get_effect(self._step.effect)
        defaults = effect.normalize(None)
        for group in self._groups:
            changed = False
            for row in group.rows():
                key = row.param.key
                if key in defaults and self._step.params.get(key, row.param.default) != defaults[key]:
                    changed = True
                    break
            group.band.set_resettable(changed)

    def current_values(self) -> dict[str, Any]:
        return {key: row.value() for key, row in self._rows.items()}

    def refresh_theme(self) -> None:
        """Rebuild inline-styled parts (band tints, badge) after a theme swap."""

        if self._step is not None:
            self._build()

    # -- construction -----------------------------------------------------
    def _clear(self) -> None:
        for group in self._groups:
            group.setParent(None)
            group.deleteLater()
        self._groups.clear()
        self._rows.clear()
        self._visibility.clear()
        self._layer = None
        while self._content_layout.count():
            item = self._content_layout.takeAt(0)
            widget = item.widget()
            if widget is not None:
                widget.setParent(None)
                widget.deleteLater()
        self._content_layout.addStretch(1)

    def _build(self) -> None:
        self._loading = True
        self._clear()
        step = self._step
        if step is None:
            self._badge.hide()
            self._title.setText(tr("Параметры"))
            self._description.setText(tr("Выберите шаг pipeline, чтобы настроить его."))
            self._scroll.hide()
            self._empty.show()
            self._loading = False
            return
        self._scroll.show()
        self._empty.hide()
        effect = get_effect(step.effect)
        category_color = CATEGORY_COLORS.get(effect.category, COLORS["accent"])
        self._badge.show()
        self._badge.setText(category_label(effect.category))
        self._badge.setStyleSheet(
            f"color: {category_color}; background: transparent;"
            "border: none; padding: 2px 0; font-size: 9pt; font-weight: 600;"
        )
        self._title.setText(effect_name(effect))
        self._description.setText(effect_description(effect))
        self._fit_wrapped_labels()
        self._layer = self._build_layer(step)
        self._content_layout.insertWidget(0, self._layer)

        groups: dict[str, list] = {}
        for param in effect.params:
            groups.setdefault(_group_of(param), []).append(param)
        ordered = [name for name in _GROUP_ORDER if name in groups]
        ordered += [name for name in groups if name not in _GROUP_ORDER]
        for name in ordered:
            color = _GROUP_COLORS.get(name) or category_color
            group = ParamGroup(tr(name), color)
            group.resetRequested.connect(self._reset_group)
            for param in groups[name]:
                value = step.params.get(param.key, param.default)
                row = ParamRow(param, value)
                row.changed.connect(self._emit)
                row.committed.connect(self.committed.emit)
                group.add_row(row)
                self._rows[param.key] = row
                if param.visible_if is not None:
                    self._visibility.append(
                        (
                            param,
                            lambda key=param.visible_if[0], expected=param.visible_if[1]: self._value(key) == expected,
                        )
                    )
            self._groups.append(group)
            self._content_layout.insertWidget(self._content_layout.count() - 1, group)
            if name in self._collapsed:
                group.band.set_collapsed(True)
                group.body.setVisible(False)
        self._sync_visibility()
        self._refresh_reset_state()
        self._loading = False

    def _build_layer(self, step: Step) -> QWidget:
        """Step-level controls: blend mode and opacity of this pipeline layer."""

        box = QFrame()
        box.setObjectName("Card")
        layout = QVBoxLayout(box)
        layout.setContentsMargins(10, 9, 10, 10)
        layout.setSpacing(7)

        caption = QLabel(tr("ШАГ PIPELINE"))
        caption.setObjectName("SectionLabel")
        layout.addWidget(caption)

        blend_row = QHBoxLayout()
        blend_row.setSpacing(8)
        blend_label = QLabel(tr("Смешивание"))
        blend_label.setObjectName("Muted")
        blend_row.addWidget(blend_label, 1)
        self._blend = QComboBox()
        for key, label in BLEND_MODES:
            self._blend.addItem(choice_label(label), key)
        self._blend.setCurrentIndex(max(0, self._blend.findData(step.blend)))
        self._blend.currentIndexChanged.connect(self._layer_emit)
        blend_row.addWidget(self._blend)
        layout.addLayout(blend_row)

        opacity_row = QHBoxLayout()
        opacity_row.setSpacing(8)
        opacity_label = QLabel(tr("Непрозрачность"))
        opacity_label.setObjectName("Muted")
        opacity_row.addWidget(opacity_label, 1)
        self._opacity_value = QLabel(f"{step.opacity * 100:.0f}%")
        self._opacity_value.setObjectName("Value")
        self._opacity_value.setMinimumWidth(44)
        self._opacity_value.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        opacity_row.addWidget(self._opacity_value)
        layout.addLayout(opacity_row)
        self._opacity = QSlider(Qt.Orientation.Horizontal)
        self._opacity.setRange(0, 100)
        self._opacity.setValue(int(round(step.opacity * 100)))
        self._opacity.valueChanged.connect(self._opacity_changed)
        layout.addWidget(self._opacity)

        mask_caption = QLabel(tr("МАСКА"))
        mask_caption.setObjectName("SectionLabel")
        layout.addWidget(mask_caption)
        self._mask_enabled = QCheckBox(tr("Только в маске"))
        self._mask_enabled.setToolTip(
            tr("Применить шаг только внутри области; остальное оставить как было.")
        )
        layout.addWidget(self._mask_enabled)

        mask_shape_row = QHBoxLayout()
        mask_shape_row.setSpacing(8)
        mask_shape_label = QLabel(tr("Форма"))
        mask_shape_label.setObjectName("Muted")
        mask_shape_row.addWidget(mask_shape_label, 1)
        self._mask_shape = QComboBox()
        self._mask_shape.addItem(tr("Прямоугольник"), "rect")
        self._mask_shape.addItem(tr("Эллипс"), "ellipse")
        self._mask_shape.addItem(tr("Произвольная форма"), "poly")
        mask_shape_row.addWidget(self._mask_shape)
        layout.addLayout(mask_shape_row)

        # Photoshop-style numeric geometry: X/Y of the top-left corner and the
        # box size in image pixels for all three shapes.
        self._mask_spins: dict[str, QDoubleSpinBox] = {}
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
                spin.valueChanged.connect(self._mask_geometry_changed)
                self._mask_spins[key] = spin
                field_row.addWidget(spin, 1)
            layout.addLayout(field_row)

        feather_row = QHBoxLayout()
        feather_row.setSpacing(8)
        feather_label = QLabel(tr("Край"))
        feather_label.setObjectName("Muted")
        feather_row.addWidget(feather_label, 1)
        self._mask_feather_value = QLabel("0%")
        self._mask_feather_value.setObjectName("Value")
        self._mask_feather_value.setMinimumWidth(40)
        self._mask_feather_value.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        feather_row.addWidget(self._mask_feather_value)
        layout.addLayout(feather_row)
        self._mask_feather = QSlider(Qt.Orientation.Horizontal)
        self._mask_feather.setRange(0, 100)
        layout.addWidget(self._mask_feather)

        mask_action_row = QHBoxLayout()
        mask_action_row.setSpacing(6)
        self._mask_half = QPushButton(tr("Половина"))
        self._mask_half.setObjectName("Chip")
        self._mask_half.clicked.connect(self._mask_make_half)
        mask_action_row.addWidget(self._mask_half)
        self._mask_draw = QPushButton(tr("Обвести"))
        self._mask_draw.setObjectName("Chip")
        self._mask_draw.setToolTip(tr("Нарисовать новую область прямо на холсте"))
        self._mask_draw.clicked.connect(self.maskDrawRequested.emit)
        mask_action_row.addWidget(self._mask_draw)
        self._mask_invert = QCheckBox(tr("Инверсия"))
        mask_action_row.addWidget(self._mask_invert)
        mask_action_row.addStretch(1)
        layout.addLayout(mask_action_row)

        self._mask_hint = QLabel("")
        self._mask_hint.setObjectName("Faint")
        self._mask_hint.setWordWrap(True)
        layout.addWidget(self._mask_hint)

        mask = step.mask if step.mask is not None else None
        self._set_mask_controls(mask)
        self._mask_enabled.toggled.connect(self._mask_toggled)
        self._mask_shape.currentIndexChanged.connect(self._mask_shape_changed)
        self._mask_feather.valueChanged.connect(self._mask_feather_changed)
        self._mask_invert.toggled.connect(self._mask_emit)
        return box

    def _set_mask_controls(self, mask: StepMask | None) -> None:
        mask = mask or StepMask(x=0.1, y=0.1, w=0.8, h=0.8)
        widgets = (
            self._mask_enabled,
            self._mask_shape,
            self._mask_feather,
            self._mask_invert,
            *self._mask_spins.values(),
        )
        for widget in widgets:
            widget.blockSignals(True)
        self._mask_enabled.setChecked(self._step is not None and self._step.mask is not None)
        self._mask_shape.setCurrentIndex(max(0, self._mask_shape.findData(mask.shape)))
        self._mask_feather.setValue(int(round(mask.feather * 100)))
        self._mask_invert.setChecked(mask.invert)
        width, height = self._pixel_canvas()
        self._mask_spins["x"].setMaximum(float(width))
        self._mask_spins["y"].setMaximum(float(height))
        self._mask_spins["w"].setMaximum(float(width))
        self._mask_spins["h"].setMaximum(float(height))
        self._mask_spins["x"].setValue(round(mask.x * width))
        self._mask_spins["y"].setValue(round(mask.y * height))
        self._mask_spins["w"].setValue(round(mask.w * width))
        self._mask_spins["h"].setValue(round(mask.h * height))
        for widget in widgets:
            widget.blockSignals(False)
        self._mask_feather_value.setText(f"{int(round(mask.feather * 100))}%")
        self._update_mask_hint()
        self._update_mask_enabled()

    def _pixel_canvas(self) -> tuple[int, int]:
        width, height = self._canvas_size
        return (width if width > 0 else 1000, height if height > 0 else 1000)

    def set_mask_values(self, mask: StepMask | None) -> None:
        self._set_mask_controls(mask)

    def enable_mask(self) -> None:
        """Turn the step mask on (creating a default one) from the stage bar."""

        if self._step is None or not hasattr(self, "_mask_enabled"):
            return
        if not self._mask_enabled.isChecked():
            self._mask_enabled.setChecked(True)

    def _mask_seed(self) -> StepMask:
        if self._step is not None and self._step.mask is not None:
            mask = self._step.mask.copy()
            shape = str(self._mask_shape.currentData() or mask.shape)
            if shape == "poly" and not mask.points:
                mask = StepMask(
                    shape="poly",
                    x=mask.x,
                    y=mask.y,
                    w=mask.w,
                    h=mask.h,
                    feather=mask.feather,
                    invert=mask.invert,
                )
            else:
                mask.shape = shape
                if shape != "poly":
                    mask.points = []
            mask.feather = self._mask_feather.value() / 100.0
            mask.invert = self._mask_invert.isChecked()
            return mask
        return StepMask(
            shape=str(self._mask_shape.currentData() or "rect"),
            feather=self._mask_feather.value() / 100.0,
            invert=self._mask_invert.isChecked(),
        )

    def _mask_geometry_changed(self, *_args) -> None:
        if self._loading or not self._mask_enabled.isChecked():
            return
        width, height = self._pixel_canvas()
        x = self._mask_spins["x"].value() / width
        y = self._mask_spins["y"].value() / height
        w = self._mask_spins["w"].value() / width
        h = self._mask_spins["h"].value() / height
        shape = str(self._mask_shape.currentData() or "rect")
        base = self._step.mask.copy() if self._step is not None and self._step.mask is not None else None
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
                feather=self._mask_feather.value() / 100.0,
                invert=self._mask_invert.isChecked(),
                points=points,
            )
        except (TypeError, ValueError):
            return
        self.maskChanged.emit(mask)

    def _mask_shape_changed(self, *_args) -> None:
        self._update_mask_hint()
        self._mask_emit()

    def _mask_toggled(self, enabled: bool) -> None:
        self._update_mask_enabled()
        if self._loading:
            return
        self.maskChanged.emit(self._mask_seed() if enabled else None)

    def _mask_make_half(self) -> None:
        if not self._mask_enabled.isChecked():
            self._mask_enabled.setChecked(True)
        mask = StepMask(
            shape=str(self._mask_shape.currentData() or "rect"),
            x=0.0,
            y=0.0,
            w=0.5,
            h=1.0,
            feather=self._mask_feather.value() / 100.0,
            invert=self._mask_invert.isChecked(),
        )
        self.maskChanged.emit(mask)

    def _mask_emit(self, *_args) -> None:
        if self._loading or not self._mask_enabled.isChecked():
            return
        self.maskChanged.emit(self._mask_seed())

    def _mask_feather_changed(self, value: int) -> None:
        self._mask_feather_value.setText(f"{value}%")
        self._mask_emit()

    def _update_mask_hint(self) -> None:
        if not hasattr(self, "_mask_hint"):
            return
        shape = str(self._mask_shape.currentData() or "rect")
        if shape == "poly":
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
        self._mask_hint.setText(text)

    def _update_mask_enabled(self) -> None:
        enabled = self._mask_enabled.isChecked()
        for widget in (
            self._mask_shape,
            self._mask_feather,
            self._mask_invert,
            self._mask_draw,
            *self._mask_spins.values(),
        ):
            widget.setEnabled(enabled)
        self._mask_half.setEnabled(True)
        self._mask_hint.setVisible(enabled)

    def _opacity_changed(self, value: int) -> None:
        if hasattr(self, "_opacity_value"):
            self._opacity_value.setText(f"{value}%")
        self._layer_emit()

    def _layer_emit(self, *_args) -> None:
        if self._loading or self._step is None:
            return
        self.stepOptionsChanged.emit(
            {
                "opacity": self._opacity.value() / 100.0,
                "blend": str(self._blend.currentData()),
            }
        )

    def _fit_wrapped_labels(self) -> None:
        """QLabel with word wrap does not grow in a VBox by itself."""

        width = self.width() - 32
        if width <= 0:
            return
        for label in (self._title, self._description):
            needed = label.heightForWidth(width)
            if needed > 0 and label.minimumHeight() != needed:
                label.setMinimumHeight(needed)

    def resizeEvent(self, event) -> None:  # noqa: N802
        super().resizeEvent(event)
        self._fit_wrapped_labels()

    def _reset_group(self, keys: list[str]) -> None:
        self.resetGroupRequested.emit(list(keys))

    def _value(self, key: str) -> Any:
        row = self._rows.get(key)
        return row.value() if row is not None else None

    def _sync_visibility(self) -> None:
        for param, condition in self._visibility:
            row = self._rows.get(param.key)
            if row is not None:
                row.setVisible(bool(condition()))

    def _emit(self) -> None:
        if self._loading:
            return
        self._sync_visibility()
        self.paramsChanged.emit(self.current_values())

