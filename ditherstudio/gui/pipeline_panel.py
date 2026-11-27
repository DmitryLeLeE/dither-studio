"""Pipeline list with enable toggles, selection and drag reordering."""

from __future__ import annotations

from PySide6.QtCore import QSize, Qt, Signal
from PySide6.QtGui import QColor, QFont, QIcon, QPixmap
from PySide6.QtWidgets import (
    QHBoxLayout,
    QLabel,
    QListWidget,
    QListWidgetItem,
    QMenu,
    QPushButton,
    QToolButton,
    QVBoxLayout,
    QWidget,
)

from ..core.effects import CATEGORY_LABELS, get_effect, grouped_effects
from ..core.pipeline import Pipeline
from .icons import make_icon
from .theme import COLORS

_CATEGORY_COLORS = {
    "Dithering": "#F0A63C",
    "Halftone": "#55C7CE",
    "Retro": "#C68CF0",
    "Glitch": "#F06A8A",
    "Color": "#8FD16A",
}


def _dot_icon(color: str) -> QIcon:
    pixmap = QPixmap(16, 16)
    pixmap.fill(Qt.GlobalColor.transparent)
    from PySide6.QtGui import QPainter

    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.setBrush(QColor(color))
    painter.setPen(Qt.PenStyle.NoPen)
    painter.drawEllipse(3, 3, 10, 10)
    painter.end()
    return QIcon(pixmap)


class PipelineList(QListWidget):
    orderChanged = Signal(list)

    def dropEvent(self, event) -> None:  # noqa: N802
        super().dropEvent(event)
        uids = [self.item(index).data(Qt.ItemDataRole.UserRole) for index in range(self.count())]
        self.orderChanged.emit(uids)


class PipelinePanel(QWidget):
    stepSelected = Signal(object)
    enabledChanged = Signal(str, bool)
    removeRequested = Signal(str)
    duplicateRequested = Signal(str)
    moveRequested = Signal(str, int)
    addRequested = Signal(str)
    orderChanged = Signal(list)

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._pipeline = Pipeline()
        self._updating = False

        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(6)

        header = QHBoxLayout()
        header.setContentsMargins(12, 8, 12, 0)
        title = QLabel("PIPELINE")
        title.setObjectName("SectionTitle")
        header.addWidget(title)
        header.addStretch(1)
        self._count = QLabel("0")
        self._count.setObjectName("Muted")
        header.addWidget(self._count)
        self._add_button = QToolButton()
        self._add_button.setIcon(make_icon("add", COLORS["accent"], 48))
        self._add_button.setToolTip("Добавить эффект")
        self._add_button.setPopupMode(QToolButton.ToolButtonPopupMode.InstantPopup)
        self._add_button.setAutoRaise(True)
        self._add_menu = QMenu(self)
        self._add_menu.aboutToShow.connect(self._fill_add_menu)
        self._add_button.setMenu(self._add_menu)
        header.addWidget(self._add_button)
        layout.addLayout(header)

        self._list = PipelineList()
        self._list.setObjectName("PipelineList")
        self._list.setSelectionMode(QListWidget.SelectionMode.SingleSelection)
        self._list.setDragDropMode(QListWidget.DragDropMode.InternalMove)
        self._list.setDefaultDropAction(Qt.DropAction.MoveAction)
        self._list.setAlternatingRowColors(False)
        self._list.setIconSize(QSize(14, 14))
        self._list.currentItemChanged.connect(self._selection_changed)
        self._list.itemChanged.connect(self._item_changed)
        self._list.orderChanged.connect(self.orderChanged.emit)
        layout.addWidget(self._list, 1)

        buttons = QHBoxLayout()
        buttons.setContentsMargins(12, 0, 12, 8)
        buttons.setSpacing(4)
        self._remove = self._small_button("remove", "Удалить шаг", self._remove_clicked)
        self._duplicate = self._small_button("duplicate", "Дублировать шаг", self._duplicate_clicked)
        self._up = self._small_button("up", "Выше", lambda: self._move_clicked(-1))
        self._down = self._small_button("down", "Ниже", lambda: self._move_clicked(1))
        for button in (self._remove, self._duplicate, self._up, self._down):
            buttons.addWidget(button)
        buttons.addStretch(1)
        layout.addLayout(buttons)

        self._empty = QLabel("Pipeline пуст.\nДобавьте эффект из библиотеки\nили кнопкой «+».")
        self._empty.setObjectName("Muted")
        self._empty.setAlignment(Qt.AlignmentFlag.AlignCenter)
        layout.addWidget(self._empty)

    def _small_button(self, icon_name: str, tooltip: str, callback) -> QPushButton:
        button = QPushButton()
        button.setObjectName("Ghost")
        button.setIcon(make_icon(icon_name, COLORS["muted"], 40))
        button.setIconSize(QSize(18, 18))
        button.setFixedSize(30, 28)
        button.setToolTip(tooltip)
        button.clicked.connect(callback)
        return button

    def _fill_add_menu(self) -> None:
        self._add_menu.clear()
        for category, label, effects in grouped_effects():
            submenu = self._add_menu.addMenu(label)
            for effect in effects:
                action = submenu.addAction(effect.name)
                action.setToolTip(effect.description)
                action.triggered.connect(lambda checked=False, type_id=effect.type_id: self.addRequested.emit(type_id))

    def set_pipeline(self, pipeline: Pipeline, selected_uid: str | None = None) -> None:
        self._pipeline = pipeline
        self._rebuild(selected_uid)

    def _rebuild(self, selected_uid: str | None = None) -> None:
        self._updating = True
        current = selected_uid or self.selected_uid()
        self._list.clear()
        for index, step in enumerate(self._pipeline):
            effect = get_effect(step.effect)
            item = QListWidgetItem(f"{index + 1:02d}   {effect.name}")
            item.setData(Qt.ItemDataRole.UserRole, step.uid)
            item.setFlags(
                Qt.ItemFlag.ItemIsEnabled
                | Qt.ItemFlag.ItemIsSelectable
                | Qt.ItemFlag.ItemIsUserCheckable
                | Qt.ItemFlag.ItemIsDragEnabled
            )
            item.setCheckState(Qt.CheckState.Checked if step.enabled else Qt.CheckState.Unchecked)
            item.setIcon(_dot_icon(_CATEGORY_COLORS.get(effect.category, COLORS["muted"])))
            item.setToolTip(f"{CATEGORY_LABELS.get(effect.category, effect.category)} · {effect.description}")
            if not step.enabled:
                item.setForeground(QColor(COLORS["muted"]))
            self._list.addItem(item)
            if step.uid == current:
                self._list.setCurrentItem(item)
        self._updating = False
        count = len(self._pipeline)
        self._count.setText(f"{count} {_plural(count, 'шаг', 'шага', 'шагов')}")
        self._empty.setVisible(count == 0)
        self._list.setVisible(count > 0)
        for button in (self._remove, self._duplicate, self._up, self._down):
            button.setEnabled(count > 0 and self._list.currentItem() is not None)

    def selected_uid(self) -> str | None:
        item = self._list.currentItem()
        return item.data(Qt.ItemDataRole.UserRole) if item else None

    def select_step(self, uid: str | None) -> None:
        if uid is None:
            self._list.clearSelection()
            self._list.setCurrentRow(-1)
            return
        for index in range(self._list.count()):
            item = self._list.item(index)
            if item.data(Qt.ItemDataRole.UserRole) == uid:
                self._updating = True
                self._list.setCurrentItem(item)
                self._updating = False
                return

    def _selection_changed(self, current: QListWidgetItem | None, previous) -> None:
        if self._updating:
            return
        uid = current.data(Qt.ItemDataRole.UserRole) if current else None
        self.stepSelected.emit(uid)
        for button in (self._remove, self._duplicate, self._up, self._down):
            button.setEnabled(uid is not None)

    def _item_changed(self, item: QListWidgetItem) -> None:
        if self._updating:
            return
        uid = item.data(Qt.ItemDataRole.UserRole)
        enabled = item.checkState() == Qt.CheckState.Checked
        item.setForeground(QColor(COLORS["text"] if enabled else COLORS["muted"]))
        self.enabledChanged.emit(uid, enabled)

    def _remove_clicked(self) -> None:
        uid = self.selected_uid()
        if uid:
            self.removeRequested.emit(uid)

    def _duplicate_clicked(self) -> None:
        uid = self.selected_uid()
        if uid:
            self.duplicateRequested.emit(uid)

    def _move_clicked(self, delta: int) -> None:
        uid = self.selected_uid()
        if uid:
            self.moveRequested.emit(uid, delta)


def _plural(count: int, one: str, few: str, many: str) -> str:
    if count % 10 == 1 and count % 100 != 11:
        return one
    if 2 <= count % 10 <= 4 and not 12 <= count % 100 <= 14:
        return few
    return many
