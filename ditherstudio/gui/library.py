"""Effect library and the right-column preset browser."""

from __future__ import annotations

from PySide6.QtCore import QSize, Qt, Signal
from PySide6.QtGui import QColor
from PySide6.QtWidgets import (
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QListWidget,
    QListWidgetItem,
    QMessageBox,
    QPushButton,
    QToolButton,
    QTreeWidget,
    QTreeWidgetItem,
    QVBoxLayout,
    QWidget,
)

from ..core.effects import grouped_effects
from ..core.presets import BUILTIN_PRESETS, delete_user_preset, load_user_presets
from .icons import make_icon
from .theme import CATEGORY_COLORS, COLORS
from .widgets import PageHeader, SwatchStrip


def _dot_icon(color: str, size: int = 12):
    from PySide6.QtGui import QColor, QIcon, QPainter, QPixmap

    pixmap = QPixmap(size * 3, size * 3)
    pixmap.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.setBrush(QColor(color))
    painter.setPen(Qt.PenStyle.NoPen)
    painter.drawEllipse(3, 3, size * 3 - 6, size * 3 - 6)
    painter.end()
    return QIcon(pixmap)


class LibraryWidget(QWidget):
    """Searchable effect catalogue grouped by category."""

    effectActivated = Signal(str)

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("PageHost")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)

        self._header = PageHeader("Библиотека", "")
        layout.addWidget(self._header)

        search_row = QHBoxLayout()
        search_row.setContentsMargins(14, 0, 14, 8)
        self._search = QLineEdit()
        self._search.setPlaceholderText("Поиск эффекта…")
        self._search.setClearButtonEnabled(True)
        self._search.textChanged.connect(self._filter_effects)
        search_row.addWidget(self._search)
        layout.addLayout(search_row)

        self._tree = QTreeWidget()
        self._tree.setHeaderHidden(True)
        self._tree.setIndentation(12)
        self._tree.setIconSize(QSize(12, 12))
        self._tree.setRootIsDecorated(True)
        self._tree.setAnimated(True)
        self._tree.itemDoubleClicked.connect(self._effect_double_clicked)
        self._tree.itemSelectionChanged.connect(self._effect_selection_changed)
        layout.addWidget(self._tree, 1)

        foot = QHBoxLayout()
        foot.setContentsMargins(14, 6, 14, 14)
        self._add_button = QPushButton("Добавить в pipeline")
        self._add_button.setObjectName("Accent")
        self._add_button.setEnabled(False)
        self._add_button.clicked.connect(self._add_selected)
        foot.addWidget(self._add_button)
        layout.addLayout(foot)

        self.rebuild()

    def rebuild(self) -> None:
        current = self._tree.currentItem()
        current_type = current.data(0, Qt.ItemDataRole.UserRole) if current else None
        self._tree.clear()
        total = 0
        for category, label, effects in grouped_effects():
            color = CATEGORY_COLORS.get(category, COLORS["accent"])
            parent = QTreeWidgetItem([label])
            parent.setFlags(Qt.ItemFlag.ItemIsEnabled)
            font = parent.font(0)
            font.setBold(True)
            font.setPointSizeF(8.0)
            parent.setFont(0, font)
            parent.setForeground(0, QColor(COLORS["muted"]))
            for effect in effects:
                child = QTreeWidgetItem([effect.name])
                child.setData(0, Qt.ItemDataRole.UserRole, effect.type_id)
                child.setToolTip(0, effect.description)
                child.setIcon(0, _dot_icon(color))
                parent.addChild(child)
                total += 1
                if effect.type_id == current_type:
                    self._tree.setCurrentItem(child)
            self._tree.addTopLevelItem(parent)
            parent.setExpanded(True)
        self._header.set_hint(f"{total} эффектов")
        self._effect_selection_changed()

    def refresh_icons(self) -> None:
        self.rebuild()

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

    def focus_effects(self) -> None:
        self._search.setFocus()
        self._search.selectAll()


class _PresetRow(QWidget):
    def __init__(self, name: str, category: str, colors: list[str], parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setMinimumHeight(40)
        self.setToolTip(category)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(10, 7, 10, 7)
        layout.setSpacing(5)
        title = QLabel(name)
        title.setStyleSheet("font-size: 10pt;")
        layout.addWidget(title)
        if colors:
            strip = SwatchStrip(colors)
            strip.setFixedSize(64, 4)
            layout.addWidget(strip, 0, Qt.AlignmentFlag.AlignLeft)


class PresetsPanel(QWidget):
    presetActivated = Signal(str)
    saveRequested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("PageHost")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)

        header = QWidget()
        header_layout = QHBoxLayout(header)
        header_layout.setContentsMargins(16, 14, 12, 8)
        title = QLabel("Пресеты")
        title.setObjectName("PageTitle")
        header_layout.addWidget(title)
        header_layout.addStretch(1)
        self._add = QToolButton()
        self._add.setToolTip("Сохранить текущий pipeline как пресет")
        self._add.setIcon(make_icon("add", COLORS["muted"], 40))
        self._add.setIconSize(QSize(16, 16))
        self._add.setFixedSize(28, 28)
        self._add.clicked.connect(self.saveRequested.emit)
        header_layout.addWidget(self._add)
        layout.addWidget(header)

        self._list = QListWidget()
        self._list.setObjectName("PresetList")
        self._list.setSpacing(0)
        self._list.itemClicked.connect(self._apply_item)
        self._list.itemActivated.connect(self._apply_item)
        self._list.itemSelectionChanged.connect(self._selection_changed)
        layout.addWidget(self._list, 1)

        self._description = QLabel("")
        self._description.setObjectName("Faint")
        self._description.setWordWrap(True)
        self._description.setContentsMargins(16, 0, 16, 6)
        self._description.setMinimumHeight(36)
        layout.addWidget(self._description)

        self._delete = QPushButton("Удалить свой пресет")
        self._delete.setObjectName("Ghost")
        self._delete.setEnabled(False)
        self._delete.clicked.connect(self._delete_preset)
        layout.addWidget(self._delete)
        self._description.hide()
        self._delete.hide()

        self.refresh()

    # -- data -------------------------------------------------------------
    def _all_presets(self):
        return BUILTIN_PRESETS + tuple(load_user_presets())

    def refresh(self) -> None:
        current_item = self._list.currentItem()
        current_key = current_item.data(Qt.ItemDataRole.UserRole) if current_item else None
        self._list.clear()
        for preset in self._all_presets():
            colors: list[str] = []
            try:
                pipeline = preset.pipeline()
                if len(pipeline):
                    from ..core.effects import get_effect
                    from ..core.palettes import PALETTES

                    step = pipeline[0]
                    effect = get_effect(step.effect)
                    for param in effect.params:
                        if param.kind == "palette":
                            info = PALETTES.get(str(step.params.get(param.key)))
                            if info is not None:
                                colors = list(info.colors)
                            break
            except Exception:  # a broken user preset must not break the panel
                colors = []
            item = QListWidgetItem()
            item.setData(Qt.ItemDataRole.UserRole, preset.key)
            item.setData(Qt.ItemDataRole.UserRole + 1, preset.builtin)
            item.setToolTip(preset.description)
            widget = _PresetRow(preset.name, preset.category, colors)
            item.setSizeHint(widget.sizeHint())
            self._list.addItem(item)
            self._list.setItemWidget(item, widget)
            if preset.key == current_key:
                self._list.setCurrentItem(item)
        self._selection_changed()

    def _current(self):
        item = self._list.currentItem()
        if item is None:
            return None
        key = item.data(Qt.ItemDataRole.UserRole)
        for preset in self._all_presets():
            if preset.key == key:
                return preset
        return None

    def _selection_changed(self) -> None:
        item = self._list.currentItem()
        preset = self._current()
        self._delete.setVisible(bool(item and preset and not preset.builtin))

    def _apply_item(self, item: QListWidgetItem) -> None:
        key = item.data(Qt.ItemDataRole.UserRole)
        if key:
            self.presetActivated.emit(key)
            self._selection_changed()

    def _delete_preset(self) -> None:
        preset = self._current()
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
            self.refresh()

    def refresh_icons(self) -> None:
        self._add.setIcon(make_icon("add", COLORS["muted"], 40))
