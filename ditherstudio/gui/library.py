"""Effect library and preset browser."""

from __future__ import annotations

from PySide6.QtCore import QSize, Qt, Signal
from PySide6.QtWidgets import (
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QListWidget,
    QListWidgetItem,
    QMessageBox,
    QPushButton,
    QTabWidget,
    QTreeWidget,
    QTreeWidgetItem,
    QVBoxLayout,
    QWidget,
)

from ..core.effects import grouped_effects
from ..core.presets import BUILTIN_PRESETS, delete_user_preset, load_user_presets
from .icons import make_icon
from .theme import COLORS


class LibraryWidget(QTabWidget):
    effectActivated = Signal(str)
    presetActivated = Signal(str)

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setDocumentMode(True)
        self.setTabPosition(QTabWidget.TabPosition.North)
        self._build_effects_tab()
        self._build_presets_tab()
        self.refresh_presets()

    # -- effects ----------------------------------------------------------
    def _build_effects_tab(self) -> None:
        page = QWidget()
        layout = QVBoxLayout(page)
        layout.setContentsMargins(10, 10, 10, 10)
        layout.setSpacing(8)
        self._search = QLineEdit()
        self._search.setPlaceholderText("Поиск эффекта…")
        self._search.setClearButtonEnabled(True)
        self._search.textChanged.connect(self._filter_effects)
        layout.addWidget(self._search)

        self._tree = QTreeWidget()
        self._tree.setHeaderHidden(True)
        self._tree.setIndentation(14)
        self._tree.setIconSize(QSize(14, 14))
        self._tree.itemDoubleClicked.connect(self._effect_double_clicked)
        self._tree.itemSelectionChanged.connect(self._effect_selection_changed)
        for category, label, effects in grouped_effects():
            parent = QTreeWidgetItem([label])
            parent.setFlags(Qt.ItemFlag.ItemIsEnabled)
            font = parent.font(0)
            font.setBold(True)
            parent.setFont(0, font)
            parent.setForeground(0, Qt.GlobalColor.gray)
            for effect in effects:
                child = QTreeWidgetItem([effect.name])
                child.setData(0, Qt.ItemDataRole.UserRole, effect.type_id)
                child.setToolTip(0, effect.description)
                parent.addChild(child)
            self._tree.addTopLevelItem(parent)
            parent.setExpanded(True)
        layout.addWidget(self._tree, 1)

        self._add_button = QPushButton("Добавить в pipeline")
        self._add_button.setObjectName("Accent")
        self._add_button.setEnabled(False)
        self._add_button.clicked.connect(self._add_selected)
        layout.addWidget(self._add_button)

        self.addTab(page, "Эффекты")

    def _filter_effects(self, text: str) -> None:
        query = text.strip().lower()
        for index in range(self._tree.topLevelItemCount()):
            parent = self._tree.topLevelItem(index)
            visible_children = 0
            for child_index in range(parent.childCount()):
                child = parent.child(child_index)
                visible = not query or query in child.text(0).lower()
                child.setHidden(not visible)
                visible_children += int(visible)
            parent.setHidden(visible_children == 0)
            if query:
                parent.setExpanded(True)

    def _effect_double_clicked(self, item: QTreeWidgetItem, _column: int) -> None:
        type_id = item.data(0, Qt.ItemDataRole.UserRole)
        if type_id:
            self.effectActivated.emit(type_id)

    def _effect_selection_changed(self) -> None:
        item = self._tree.currentItem()
        self._add_button.setEnabled(bool(item and item.data(0, Qt.ItemDataRole.UserRole)))

    def _add_selected(self) -> None:
        item = self._tree.currentItem()
        if item:
            type_id = item.data(0, Qt.ItemDataRole.UserRole)
            if type_id:
                self.effectActivated.emit(type_id)

    # -- presets ----------------------------------------------------------
    def _build_presets_tab(self) -> None:
        page = QWidget()
        layout = QVBoxLayout(page)
        layout.setContentsMargins(10, 10, 10, 10)
        layout.setSpacing(8)
        self._preset_list = QListWidget()
        self._preset_list.itemSelectionChanged.connect(self._preset_selection_changed)
        self._preset_list.itemDoubleClicked.connect(lambda _item: self._apply_preset())
        layout.addWidget(self._preset_list, 1)
        self._preset_description = QLabel("")
        self._preset_description.setObjectName("Muted")
        self._preset_description.setWordWrap(True)
        self._preset_description.setMinimumHeight(48)
        layout.addWidget(self._preset_description)

        apply_button = QPushButton("Применить пресет")
        apply_button.setObjectName("Accent")
        apply_button.clicked.connect(self._apply_preset)
        layout.addWidget(apply_button)

        row = QHBoxLayout()
        refresh = QPushButton("Обновить")
        refresh.setObjectName("Ghost")
        refresh.clicked.connect(self.refresh_presets)
        self._delete_button = QPushButton("Удалить свой")
        self._delete_button.setObjectName("Ghost")
        self._delete_button.setEnabled(False)
        self._delete_button.clicked.connect(self._delete_preset)
        row.addWidget(refresh)
        row.addWidget(self._delete_button)
        row.addStretch(1)
        layout.addLayout(row)
        self.addTab(page, "Пресеты")

    def refresh_presets(self) -> None:
        current_key = None
        item = self._preset_list.currentItem()
        if item:
            current_key = item.data(Qt.ItemDataRole.UserRole)
        self._preset_list.clear()
        for preset in BUILTIN_PRESETS + tuple(load_user_presets()):
            item = QListWidgetItem(f"{preset.name}   ·   {preset.category}")
            item.setData(Qt.ItemDataRole.UserRole, preset.key)
            item.setData(Qt.ItemDataRole.UserRole + 1, preset.builtin)
            item.setToolTip(preset.description)
            if not preset.builtin:
                item.setIcon(make_icon("preset", COLORS["accent2"], 32))
            self._preset_list.addItem(item)
            if preset.key == current_key:
                self._preset_list.setCurrentItem(item)
        self._preset_selection_changed()

    def _current_preset(self):
        item = self._preset_list.currentItem()
        if item is None:
            return None
        key = item.data(Qt.ItemDataRole.UserRole)
        for preset in BUILTIN_PRESETS + tuple(load_user_presets()):
            if preset.key == key:
                return preset
        return None

    def _preset_selection_changed(self) -> None:
        preset = self._current_preset()
        if preset is None:
            self._preset_description.setText("")
            self._delete_button.setEnabled(False)
            return
        self._preset_description.setText(preset.description)
        self._delete_button.setEnabled(not preset.builtin)

    def _apply_preset(self) -> None:
        preset = self._current_preset()
        if preset:
            self.presetActivated.emit(preset.key)

    def _delete_preset(self) -> None:
        preset = self._current_preset()
        if preset is None or preset.builtin:
            return
        answer = QMessageBox.question(
            self,
            "Удалить пресет",
            f"Удалить пользовательский пресет «{preset.name}»?",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
        )
        if answer == QMessageBox.StandardButton.Yes:
            delete_user_preset(preset.key)
            self.refresh_presets()

    def focus_effects(self) -> None:
        self.setCurrentIndex(0)
        self._search.setFocus()
        self._search.selectAll()
