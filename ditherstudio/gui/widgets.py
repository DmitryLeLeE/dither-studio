"""Reusable studio widgets: brand mark, icon rail, segmented control, stage bar."""

from __future__ import annotations

from PySide6.QtCore import QRectF, QSize, Qt, Signal
from PySide6.QtGui import QColor, QPainter, QPainterPath
from PySide6.QtWidgets import (
    QAbstractButton,
    QButtonGroup,
    QFrame,
    QHBoxLayout,
    QLabel,
    QMenu,
    QSizePolicy,
    QToolButton,
    QVBoxLayout,
    QWidget,
)

from .icons import brand_pixmap, make_icon
from .i18n import tr
from .theme import COLORS


class BrandMark(QWidget):
    """The application mark painted from :func:`brand_pixmap`."""

    def __init__(self, size: int = 44, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._size = size
        self.setFixedSize(size, size)

    def set_mark_size(self, size: int) -> None:
        self._size = size
        self.setFixedSize(size, size)
        self.update()

    def paintEvent(self, event) -> None:  # noqa: N802
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)
        pixmap = brand_pixmap(self._size, COLORS["accent"], filled=True)
        painter.drawPixmap(0, 0, pixmap)
        painter.end()


class IconRail(QWidget):
    """Narrow vertical page switcher, one checkable button per page."""

    pageChanged = Signal(str)

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("Rail")
        self.setFixedWidth(54)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(7, 10, 7, 10)
        layout.setSpacing(6)
        self._buttons: dict[str, QToolButton] = {}
        self._group = QButtonGroup(self)
        self._group.setExclusive(True)
        layout.addStretch(1)
        self._layout = layout

    def add_page(self, key: str, icon_name: str, tooltip: str) -> QToolButton:
        button = QToolButton()
        button.setObjectName("RailButton")
        button.setCheckable(True)
        button.setAutoRaise(True)
        button.setToolTip(tooltip)
        button.setIcon(make_icon(icon_name, COLORS["muted"], 48))
        button.setIconSize(QSize(21, 21))
        button.setFixedSize(40, 40)
        button.setProperty("iconName", icon_name)
        button.clicked.connect(lambda _checked=False, page=key: self.pageChanged.emit(page))
        self._group.addButton(button)
        self._layout.insertWidget(self._layout.count() - 1, button)
        self._buttons[key] = button
        return button

    def add_separator(self) -> None:
        line = QFrame()
        line.setObjectName("Divider")
        line.setFixedHeight(1)
        self._layout.insertWidget(self._layout.count() - 1, line)

    def set_current(self, key: str) -> None:
        button = self._buttons.get(key)
        if button is not None and not button.isChecked():
            button.setChecked(True)

    def refresh_icons(self) -> None:
        for button in self._buttons.values():
            icon_name = button.property("iconName") or "sliders"
            button.setIcon(make_icon(icon_name, COLORS["muted"], 48))


class Segmented(QWidget):
    """Rounded segmented control used for FULL / LIVE / STILL."""

    changed = Signal(str)

    def __init__(self, options: list[tuple[str, str]], value: str, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        layout = QHBoxLayout(self)
        layout.setContentsMargins(2, 2, 2, 2)
        layout.setSpacing(2)
        self._group = QButtonGroup(self)
        self._group.setExclusive(True)
        self._buttons: dict[str, QToolButton] = {}
        for key, label in options:
            button = QToolButton()
            button.setObjectName("SegBtn")
            button.setText(label)
            button.setCheckable(True)
            button.setCursor(Qt.CursorShape.PointingHandCursor)
            button.clicked.connect(lambda _checked=False, name=key: self.changed.emit(name))
            self._group.addButton(button)
            layout.addWidget(button)
            self._buttons[key] = button
        self.set_value(value)

    def set_value(self, key: str) -> None:
        button = self._buttons.get(key)
        if button is not None:
            button.setChecked(True)

    def value(self) -> str:
        for key, button in self._buttons.items():
            if button.isChecked():
                return key
        return ""


class StageBar(QFrame):
    """Overlay strip under the canvas: zoom, render mode, history."""

    zoomOutClicked = Signal()
    zoomInClicked = Signal()
    fitClicked = Signal()
    modeChanged = Signal(str)
    undoClicked = Signal()
    redoClicked = Signal()
    maskSelected = Signal(str)
    compareToggled = Signal(bool)
    matChanged = Signal(str)
    eyedropperToggled = Signal(bool)

    def __init__(self, mode: str = "live", parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("StageBar")
        self.setAttribute(Qt.WidgetAttribute.WA_StyledBackground, True)
        layout = QHBoxLayout(self)
        layout.setContentsMargins(8, 4, 8, 4)
        layout.setSpacing(6)

        self._zoom_out = self._stage_button("remove", "Уменьшить (Ctrl+-)", self.zoomOutClicked)
        self._zoom_label = QLabel("100%")
        self._zoom_label.setObjectName("StageZoom")
        self._zoom_label.setMinimumWidth(48)
        self._zoom_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._zoom_in = self._stage_button("add", "Увеличить (Ctrl++)", self.zoomInClicked)
        self._fit = self._stage_button("fit", "Вписать (F)", self.fitClicked)
        self._compare = self._stage_button("compare", tr("Сравнить (C)"), self.compareToggled)
        self._compare.clicked.disconnect()
        self._compare.setCheckable(True)
        self._compare.clicked.connect(self._compare_clicked)
        for widget in (self._zoom_out, self._zoom_label, self._zoom_in, self._fit, self._compare):
            layout.addWidget(widget)

        layout.addStretch(1)
        self.modes = Segmented(
            [("full", "FULL"), ("live", "LIVE"), ("still", "STILL")], mode
        )
        self.modes.changed.connect(self.modeChanged.emit)
        layout.addWidget(self.modes)
        layout.addStretch(1)

        self._mask_menu = QMenu(self)
        self._mask = QToolButton()
        self._mask.setObjectName("StageButton")
        self._mask.setText(tr("Маска"))
        self._mask.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonTextOnly)
        self._mask.setPopupMode(QToolButton.ToolButtonPopupMode.InstantPopup)
        self._mask.setMenu(self._mask_menu)
        self._mask.setToolTip(tr("Маски шагов: выбрать и редактировать на холсте"))
        self._mask.setCursor(Qt.CursorShape.PointingHandCursor)
        self._mask.setMinimumWidth(92)
        layout.addWidget(self._mask)

        self._mat_menu = QMenu(self)
        self._mat_actions: dict[str, object] = {}
        for mat_key, mat_label in (
            ("pink", "Розовая"),
            ("gray", "Серый 18%"),
            ("dark", "Графит"),
            ("light", "Белая"),
        ):
            act = self._mat_menu.addAction(tr(mat_label))
            act.setCheckable(True)
            act.setChecked(mat_key == "pink")
            act.triggered.connect(lambda _checked=False, key=mat_key: self._select_mat(key))
            self._mat_actions[mat_key] = act
        self._mat_btn = QToolButton()
        self._mat_btn.setObjectName("StageButton")
        self._mat_btn.setText(tr("Фон"))
        self._mat_btn.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonTextOnly)
        self._mat_btn.setPopupMode(QToolButton.ToolButtonPopupMode.InstantPopup)
        self._mat_btn.setMenu(self._mat_menu)
        self._mat_btn.setToolTip(tr("Подложка холста: розовая, нейтрально-серая, тёмная или белая"))
        self._mat_btn.setCursor(Qt.CursorShape.PointingHandCursor)
        self._mat_btn.setMinimumWidth(48)
        layout.addWidget(self._mat_btn)

        self._eyedropper = QToolButton()
        self._eyedropper.setObjectName("StageButton")
        self._eyedropper.setText(tr("Пипетка"))
        self._eyedropper.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonTextOnly)
        self._eyedropper.setCheckable(True)
        self._eyedropper.setToolTip(tr("Пипетка (I): нажмите на пиксель, чтобы скопировать HEX"))
        self._eyedropper.setCursor(Qt.CursorShape.PointingHandCursor)
        self._eyedropper.clicked.connect(lambda: self.eyedropperToggled.emit(self._eyedropper.isChecked()))
        layout.addWidget(self._eyedropper)

        self._undo = self._stage_button("undo", "Отменить (Ctrl+Z)", self.undoClicked)
        self._redo = self._stage_button("redo", "Повторить (Ctrl+Y)", self.redoClicked)
        layout.addWidget(self._undo)
        layout.addWidget(self._redo)

    def _stage_button(self, icon_name: str, tooltip: str, signal) -> QToolButton:
        button = QToolButton()
        button.setObjectName("StageButton")
        button.setToolTip(tooltip)
        button.setAccessibleName(tooltip)
        button.setIcon(make_icon(icon_name, COLORS["muted"], 40))
        button.setIconSize(QSize(17, 17))
        button.setFixedSize(30, 28)
        button.setCursor(Qt.CursorShape.PointingHandCursor)
        button.clicked.connect(signal.emit)
        return button

    def set_zoom(self, value: float) -> None:
        self._zoom_label.setText(f"{value * 100:.0f}%")

    def set_mode(self, key: str) -> None:
        self.modes.set_value(key)

    def _compare_clicked(self, _checked: bool = False) -> None:
        self.compareToggled.emit(self._compare.isChecked())

    def set_compare(self, enabled: bool) -> None:
        self._compare.blockSignals(True)
        self._compare.setChecked(bool(enabled))
        self._compare.blockSignals(False)

    def mode(self) -> str:
        return self.modes.value()

    def set_history(self, can_undo: bool, can_redo: bool) -> None:
        self._undo.setEnabled(can_undo)
        self._redo.setEnabled(can_redo)

    def mask_menu(self) -> QMenu:
        return self._mask_menu

    def _select_mat(self, key: str) -> None:
        self.set_canvas_mat(key)
        self.matChanged.emit(key)

    def set_canvas_mat(self, key: str) -> None:
        for mat_key, act in self._mat_actions.items():
            act.blockSignals(True)
            act.setChecked(mat_key == key)
            act.blockSignals(False)

    def set_eyedropper(self, enabled: bool) -> None:
        self._eyedropper.blockSignals(True)
        self._eyedropper.setChecked(bool(enabled))
        self._eyedropper.blockSignals(False)

    def set_mask_count(self, count: int) -> None:
        self._mask.setText(tr("Маска") if count <= 0 else f"{tr('Маска')} · {count}")
        self._mask.setToolTip(tr("Маски шагов: выбрать и редактировать на холсте"))

    def refresh_icons(self) -> None:
        for button, name in (
            (self._zoom_out, "remove"),
            (self._zoom_in, "add"),
            (self._fit, "fit"),
            (self._compare, "compare"),
            (self._undo, "undo"),
            (self._redo, "redo"),
        ):
            button.setIcon(make_icon(name, COLORS["muted"], 40))


class ToggleSwitch(QAbstractButton):
    """Small painted switch used for boolean parameters."""

    def __init__(self, checked: bool = False, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setCheckable(True)
        self.setChecked(bool(checked))
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self.setFixedSize(38, 20)
        self.setSizePolicy(QSizePolicy.Policy.Fixed, QSizePolicy.Policy.Fixed)

    def paintEvent(self, event) -> None:  # noqa: N802
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        on = self.isChecked()
        track = QColor(COLORS["accent"] if on else COLORS["line"])
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(track)
        painter.drawRoundedRect(QRectF(0, 2, 38, 16), 8, 8)
        painter.setBrush(QColor(COLORS["surface"] if on else COLORS["muted"]))
        x = 22.0 if on else 4.0
        painter.drawEllipse(QRectF(x, 4, 12, 12))
        painter.end()


class SwatchStrip(QWidget):
    """Tiny palette preview: equal-width colour chips."""

    def __init__(self, colors: list[str] | None = None, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._colors: list[str] = list(colors or [])
        self.setFixedHeight(8)
        self.setMinimumWidth(36)

    def set_colors(self, colors: list[str]) -> None:
        self._colors = list(colors)
        self.update()

    def paintEvent(self, event) -> None:  # noqa: N802
        if not self._colors:
            return
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        painter.setPen(Qt.PenStyle.NoPen)
        width = self.width() / len(self._colors)
        path = QPainterPath()
        path.addRoundedRect(QRectF(0, 0, self.width(), self.height()), 2, 2)
        painter.setClipPath(path)
        for index, color in enumerate(self._colors):
            painter.setBrush(QColor(color))
            painter.drawRect(QRectF(index * width, 0, width + 1, self.height()))
        painter.end()


class Divider(QFrame):
    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("Divider")
        self.setFixedHeight(1)


class CanvasHost(QWidget):
    """Canvas plus a stage bar floating over its bottom edge."""

    def __init__(self, canvas: QWidget, bar: StageBar, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("CanvasHost")
        self._bar = bar
        self._canvas = canvas
        bar.setParent(self)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)
        layout.addWidget(canvas)
        bar.adjustSize()
        bar.raise_()

    def resizeEvent(self, event) -> None:  # noqa: N802
        super().resizeEvent(event)
        self._place_bar()

    def _place_bar(self) -> None:
        self._bar.adjustSize()
        hint = self._bar.sizeHint()
        width = min(max(hint.width(), 380), max(320, self.width() - 40))
        height = max(hint.height(), 42)
        x = (self.width() - width) // 2
        y = self.height() - height - 14
        self._bar.setGeometry(x, y, width, height)
        self._bar.raise_()
        setter = getattr(self._canvas, "set_bottom_inset", None)
        if callable(setter):
            setter(max(0, self.height() - y + 10))


class PageHeader(QWidget):
    """Small caps page title with an optional hint on the right."""

    def __init__(self, title: str, hint: str = "", parent: QWidget | None = None) -> None:
        super().__init__(parent)
        layout = QHBoxLayout(self)
        layout.setContentsMargins(16, 14, 16, 8)
        layout.setSpacing(8)
        label = QLabel(title)
        label.setObjectName("PageTitle")
        layout.addWidget(label)
        layout.addStretch(1)
        self._hint = QLabel(hint)
        self._hint.setObjectName("Faint")
        layout.addWidget(self._hint)

    def set_hint(self, text: str) -> None:
        self._hint.setText(text)
