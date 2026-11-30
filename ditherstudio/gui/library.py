"""Effect library and the right-column preset browser."""

from __future__ import annotations

from PySide6.QtCore import QSettings, QSize, Qt, QTimer, Signal
from PySide6.QtGui import QColor, QIcon, QImage, QPixmap
from PySide6.QtWidgets import (
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QListWidget,
    QListWidgetItem,
    QMenu,
    QMessageBox,
    QPushButton,
    QToolButton,
    QTreeWidget,
    QTreeWidgetItem,
    QVBoxLayout,
    QWidget,
)

from ..core import previews as preview_cache
from ..core.effects import EFFECTS, grouped_effects
from ..core.image import ImageData
from ..core.presets import BUILTIN_PRESETS, delete_user_preset, load_user_presets
from .i18n import effect_description, effect_name, category_label, preset_description, preset_name, tr
from .icons import make_icon
from .theme import CATEGORY_COLORS, COLORS
from .thumbs import EffectPreviews
from .widgets import PageHeader, SwatchStrip

_FAVORITES_KEY = "library/favorites"
_RECENT_KEY = "library/recent"
_RECENT_LIMIT = 6


def _string_list(value) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        return [value] if value else []
    return [str(item) for item in value]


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
    """Searchable effect catalogue grouped by category, with favourites."""

    effectActivated = Signal(str)

    def __init__(self, parent: QWidget | None = None, settings: QSettings | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("PageHost")
        self.settings = settings or QSettings("Mitra", "DitherStudio")
        self._favorites = set(_string_list(self.settings.value(_FAVORITES_KEY)))
        self._recent = _string_list(self.settings.value(_RECENT_KEY))[:_RECENT_LIMIT]
        self._items: dict[str, list[QTreeWidgetItem]] = {}
        self._thumbs: dict[str, QIcon] = {}
        self._preview_source: ImageData | None = None
        self._preview_timer = QTimer(self)
        self._preview_timer.setSingleShot(True)
        self._preview_timer.setInterval(90)
        self._preview_timer.timeout.connect(self._render_preview)
        self._previews = EffectPreviews(self)
        self._previews.thumbnailReady.connect(self._thumbnail_ready)
        self._previews.previewReady.connect(self._preview_ready)
        self._previews.previewFailed.connect(self._preview_failed)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)

        self._header = PageHeader("Библиотека", "")
        layout.addWidget(self._header)

        search_row = QHBoxLayout()
        search_row.setContentsMargins(14, 0, 14, 8)
        self._search = QLineEdit()
        self._search.setPlaceholderText("Поиск по названию и описанию…")
        self._search.setClearButtonEnabled(True)
        self._search.setAccessibleName("Поиск эффекта")
        self._search.textChanged.connect(self._filter_effects)
        search_row.addWidget(self._search)
        layout.addLayout(search_row)

        self._tree = QTreeWidget()
        self._tree.setHeaderHidden(True)
        self._tree.setIndentation(12)
        self._tree.setIconSize(QSize(28, 28))
        self._tree.setRootIsDecorated(True)
        self._tree.setAnimated(True)
        self._tree.setContextMenuPolicy(Qt.ContextMenuPolicy.CustomContextMenu)
        self._tree.customContextMenuRequested.connect(self._context_menu)
        self._tree.itemDoubleClicked.connect(self._effect_double_clicked)
        self._tree.itemSelectionChanged.connect(self._effect_selection_changed)
        layout.addWidget(self._tree, 1)

        self._preview = QLabel("Выберите эффект — здесь появится результат.")
        self._preview.setObjectName("EffectPreview")
        self._preview.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._preview.setMinimumHeight(96)
        self._preview.setMaximumHeight(150)
        self._preview.setWordWrap(True)
        self._preview.setContentsMargins(14, 6, 14, 6)
        layout.addWidget(self._preview)

        self._detail = QLabel("")
        self._detail.setObjectName("Muted")
        self._detail.setWordWrap(True)
        self._detail.setContentsMargins(14, 0, 14, 4)
        self._detail.setMinimumHeight(34)
        layout.addWidget(self._detail)

        foot = QHBoxLayout()
        foot.setContentsMargins(14, 4, 14, 14)
        foot.setSpacing(8)
        self._favorite = QPushButton("В избранное")
        self._favorite.setObjectName("Ghost")
        self._favorite.setCheckable(True)
        self._favorite.setEnabled(False)
        self._favorite.setToolTip("Закрепить эффект в начале библиотеки")
        self._favorite.clicked.connect(self._toggle_favorite)
        foot.addWidget(self._favorite)
        self._add_button = QPushButton("Добавить в pipeline")
        self._add_button.setObjectName("Accent")
        self._add_button.setEnabled(False)
        self._add_button.clicked.connect(self._add_selected)
        foot.addWidget(self._add_button, 1)
        layout.addLayout(foot)

        self.rebuild()

    # -- data -------------------------------------------------------------
    def _save(self) -> None:
        self.settings.setValue(_FAVORITES_KEY, sorted(self._favorites))
        self.settings.setValue(_RECENT_KEY, self._recent)

    def _add_effect_item(self, parent: QTreeWidgetItem, type_id: str, color: str) -> QTreeWidgetItem:
        effect = EFFECTS[type_id]
        child = QTreeWidgetItem([effect_name(effect)])
        child.setData(0, Qt.ItemDataRole.UserRole, effect.type_id)
        child.setData(0, Qt.ItemDataRole.UserRole + 1, effect_description(effect))
        child.setToolTip(0, effect_description(effect) or effect_name(effect))
        icon = self._thumbs.get(type_id)
        if icon is None:
            icon = self._cached_icon(type_id)
        child.setIcon(0, icon if icon is not None else _dot_icon(color))
        child.setSizeHint(0, QSize(0, 34))
        parent.addChild(child)
        self._items.setdefault(type_id, []).append(child)
        return child

    def _cached_icon(self, type_id: str) -> QIcon | None:
        """Miniatura из кэша на диске, если она уже собрана."""

        if type_id in self._thumbs:
            return self._thumbs[type_id]
        array = preview_cache.load_cached(type_id, preview_cache.THUMB_SIZE)
        if array is None:
            return None
        icon = _icon_from_array(array)
        self._thumbs[type_id] = icon
        return icon

    def _group(self, title: str, hint: str = "") -> QTreeWidgetItem:
        item = QTreeWidgetItem([f"{title}  ·  {hint}" if hint else title])
        item.setFlags(Qt.ItemFlag.ItemIsEnabled)
        font = item.font(0)
        font.setBold(True)
        font.setPointSizeF(8.0)
        item.setFont(0, font)
        item.setForeground(0, QColor(COLORS["muted"]))
        self._tree.addTopLevelItem(item)
        item.setExpanded(True)
        return item

    def rebuild(self) -> None:
        current = self._tree.currentItem()
        current_type = current.data(0, Qt.ItemDataRole.UserRole) if current else None
        self._items.clear()
        self._tree.clear()
        total = 0
        favorite_effects = [EFFECTS[key] for key in EFFECTS if key in self._favorites]
        recent_effects = [EFFECTS[key] for key in self._recent if key in EFFECTS]
        if favorite_effects:
            parent = self._group(tr("Избранное"), f"{len(favorite_effects)}")
            for effect in favorite_effects:
                self._add_effect_item(parent, effect.type_id, COLORS["accent"])
                total += 1
        if recent_effects:
            parent = self._group(tr("Недавние"), f"{len(recent_effects)}")
            for effect in recent_effects:
                self._add_effect_item(parent, effect.type_id, COLORS["faint"])
                total += 1
        for category, label, effects in grouped_effects():
            color = CATEGORY_COLORS.get(category, COLORS["accent"])
            parent = self._group(category_label(label), f"{len(effects)}")
            for effect in effects:
                child = self._add_effect_item(parent, effect.type_id, color)
                total += 1
                if effect.type_id == current_type:
                    self._tree.setCurrentItem(child)
        self._header.set_hint(f"{total} {tr('эффект') if total == 1 else tr('эффектов')}")
        self._effect_selection_changed()
        missing = [
            type_id
            for type_id in self._items
            if type_id not in self._thumbs and preview_cache.load_cached(type_id) is None
        ]
        if missing:
            self._previews.request_thumbnails(missing)

    def refresh_icons(self) -> None:
        self._thumbs.clear()
        self.rebuild()

    # -- effect explorer ---------------------------------------------------
    def set_source_image(self, image: ImageData | None) -> None:
        """Документ для живого превью; ``None`` — показывать демо-картинку."""

        self._preview_source = image
        self._previews.set_source(image)
        self._schedule_preview()

    def _thumbnail_ready(self, type_id: str, image) -> None:
        icon = _icon_from_array(image)
        if icon is None:
            return
        self._thumbs[type_id] = icon
        for item in self._items.get(type_id, []):
            item.setIcon(0, icon)

    def _schedule_preview(self) -> None:
        self._preview_timer.start()

    def _render_preview(self) -> None:
        type_id = self._selected_type()
        if not type_id or self._preview_source is None:
            self._preview.setPixmap(QPixmap())
            self._preview.setText(
                "Выберите эффект — здесь появится результат."
                if self._preview_source is not None or not type_id
                else ""
            )
            return
        self._previews.request_preview(type_id)

    def _preview_ready(self, type_id: str, image) -> None:
        if type_id != self._selected_type():
            return
        pixmap = QPixmap.fromImage(image)
        if pixmap.isNull():
            return
        self._preview.setText("")
        self._preview.setPixmap(
            pixmap.scaled(
                self._preview.width() - 8,
                self._preview.maximumHeight() - 8,
                Qt.AspectRatioMode.KeepAspectRatio,
                Qt.TransformationMode.SmoothTransformation,
            )
        )

    def _preview_failed(self, type_id: str, message: str) -> None:
        if type_id == self._selected_type():
            self._preview.setPixmap(QPixmap())
            self._preview.setText(f"Превью недоступно: {message}")

    def _filter_effects(self, text: str) -> None:
        query = text.strip().lower()
        for index in range(self._tree.topLevelItemCount()):
            parent = self._tree.topLevelItem(index)
            visible_children = 0
            for child_index in range(parent.childCount()):
                child = parent.child(child_index)
                description = str(child.data(0, Qt.ItemDataRole.UserRole + 1) or "")
                type_id = str(child.data(0, Qt.ItemDataRole.UserRole) or "")
                haystack = f"{child.text(0)} {description} {type_id}".lower()
                visible = not query or query in haystack
                child.setHidden(not visible)
                visible_children += int(visible)
            parent.setHidden(visible_children == 0)
            if query:
                parent.setExpanded(True)

    def _effect_double_clicked(self, item: QTreeWidgetItem, _column: int) -> None:
        type_id = item.data(0, Qt.ItemDataRole.UserRole)
        if type_id:
            self._note_recent(str(type_id))
            self.effectActivated.emit(type_id)

    def _selected_type(self) -> str | None:
        item = self._tree.currentItem()
        if item is None:
            return None
        value = item.data(0, Qt.ItemDataRole.UserRole)
        return str(value) if value else None

    def _effect_selection_changed(self) -> None:
        type_id = self._selected_type()
        self._add_button.setEnabled(bool(type_id))
        self._favorite.setEnabled(bool(type_id))
        if type_id:
            effect = EFFECTS.get(type_id)
            self._detail.setText(effect_description(effect) if effect else "")
            self._schedule_preview()
            self._favorite.blockSignals(True)
            self._favorite.setChecked(type_id in self._favorites)
            self._favorite.blockSignals(False)
            self._favorite.setText("Убрать из избранного" if type_id in self._favorites else "В избранное")
        else:
            self._detail.setText("")
            self._favorite.setChecked(False)
            self._favorite.setText("В избранное")

    def _toggle_favorite(self, checked: bool = False) -> None:
        type_id = self._selected_type()
        if not type_id:
            return
        if type_id in self._favorites:
            self._favorites.discard(type_id)
        else:
            self._favorites.add(type_id)
        self._save()
        self.rebuild()

    def _note_recent(self, type_id: str) -> None:
        self._recent = [type_id] + [item for item in self._recent if item != type_id]
        self._recent = self._recent[:_RECENT_LIMIT]
        self._save()
        self.rebuild()

    def _add_selected(self) -> None:
        type_id = self._selected_type()
        if type_id:
            self._note_recent(type_id)
            self.effectActivated.emit(type_id)

    def _context_menu(self, position) -> None:
        item = self._tree.itemAt(position)
        type_id = item.data(0, Qt.ItemDataRole.UserRole) if item else None
        if not type_id:
            return
        menu = QMenu(self)
        add = menu.addAction("Добавить в pipeline")
        star = menu.addAction("Убрать из избранного" if type_id in self._favorites else "В избранное")
        chosen = menu.exec(self._tree.viewport().mapToGlobal(position))
        if chosen == add:
            self._tree.setCurrentItem(item)
            self._add_selected()
        elif chosen == star:
            self._tree.setCurrentItem(item)
            self._toggle_favorite()

    def shutdown(self) -> None:
        self._previews.shutdown()

    def focus_effects(self) -> None:
        self._search.setFocus()
        self._search.selectAll()


def _icon_from_array(array) -> QIcon | None:
    """Миниатюра-иконка для списка эффектов (28 px, скругление не нужно)."""

    from .thumbs import to_qimage

    if array is None:
        return None
    image = array if isinstance(array, QImage) else to_qimage(array)
    if image.isNull():
        return None
    pixmap = QPixmap.fromImage(image).scaled(
        28,
        28,
        Qt.AspectRatioMode.KeepAspectRatio,
        Qt.TransformationMode.SmoothTransformation,
    )
    return QIcon(pixmap)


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
        self._title = QLabel(tr("Пресеты"))
        self._title.setObjectName("PageTitle")
        header_layout.addWidget(self._title)
        header_layout.addStretch(1)
        self._add = QToolButton()
        self._add.setToolTip("Сохранить текущий pipeline как пресет")
        self._add.setIcon(make_icon("add", COLORS["muted"], 40))
        self._add.setIconSize(QSize(16, 16))
        self._add.setFixedSize(28, 28)
        self._add.clicked.connect(self.saveRequested.emit)
        header_layout.addWidget(self._add)
        layout.addWidget(header)

        search_row = QHBoxLayout()
        search_row.setContentsMargins(16, 0, 12, 8)
        self._search = QLineEdit()
        self._search.setPlaceholderText("Поиск пресета…")
        self._search.setClearButtonEnabled(True)
        self._search.setAccessibleName("Поиск пресета")
        self._search.textChanged.connect(self._filter_presets)
        search_row.addWidget(self._search)
        layout.addLayout(search_row)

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
        presets = self._all_presets()
        self._title.setText(f"{tr('Пресеты')} · {len(presets)}")
        for preset in presets:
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
            item.setData(Qt.ItemDataRole.UserRole + 2, f"{preset_name(preset)} {category_label(preset.category)} {preset_description(preset)}")
            item.setToolTip(preset_description(preset))
            widget = _PresetRow(preset_name(preset), category_label(preset.category), colors)
            item.setSizeHint(widget.sizeHint())
            self._list.addItem(item)
            self._list.setItemWidget(item, widget)
            if preset.key == current_key:
                self._list.setCurrentItem(item)
        self._filter_presets()
        self._selection_changed()

    def _filter_presets(self, *_args) -> None:
        needle = self._search.text().strip().casefold()
        for index in range(self._list.count()):
            item = self._list.item(index)
            haystack = str(item.data(Qt.ItemDataRole.UserRole + 2) or "").casefold()
            item.setHidden(bool(needle) and needle not in haystack)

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
            tr("Удалить пресет"),
            tr("Удалить пользовательский пресет «{name}»?", name=preset_name(preset)),
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
        )
        if answer == QMessageBox.StandardButton.Yes:
            delete_user_preset(preset.key)
            self.refresh()

    def refresh_icons(self) -> None:
        self._add.setIcon(make_icon("add", COLORS["muted"], 40))
