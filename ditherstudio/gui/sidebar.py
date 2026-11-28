"""Right-hand column: brand, import/export, presets, appearance."""

from __future__ import annotations

from PySide6.QtCore import QSize, Qt, Signal
from PySide6.QtGui import QColor, QIcon, QPainter, QPixmap
from PySide6.QtWidgets import (
    QButtonGroup,
    QComboBox,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QToolButton,
    QVBoxLayout,
    QWidget,
)

from ..version import __version__
from .icons import make_icon
from .library import PresetsPanel
from .theme import DEFAULT_THEME, THEMES, COLORS
from .widgets import BrandMark, Divider

FORMATS: tuple[tuple[str, str], ...] = (
    ("PNG", ".png"),
    ("JPEG", ".jpg"),
    ("TIFF", ".tif"),
    ("WEBP", ".webp"),
    ("BMP", ".bmp"),
)


def _swatch_icon(color: str, size: int = 14) -> QIcon:
    pixmap = QPixmap(size * 3, size * 3)
    pixmap.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.setPen(Qt.PenStyle.NoPen)
    painter.setBrush(QColor(color))
    painter.drawRoundedRect(0, 0, size * 3, size * 3, 5, 5)
    painter.end()
    return QIcon(pixmap)


class Sidebar(QWidget):
    importRequested = Signal()
    exportRequested = Signal()
    batchRequested = Signal()
    formatChanged = Signal(str)
    themeChanged = Signal(str)
    themeResetRequested = Signal()
    resetAllRequested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("Sidebar")
        self.setFixedWidth(300)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)

        # -- brand ---------------------------------------------------------
        brand = QWidget()
        brand_layout = QVBoxLayout(brand)
        brand_layout.setContentsMargins(18, 18, 18, 10)
        brand_layout.setSpacing(8)
        mark = BrandMark(76)
        brand_layout.addWidget(mark, alignment=Qt.AlignmentFlag.AlignHCenter)
        word = QLabel("DITHER STUDIO")
        word.setObjectName("BrandWord")
        word.setAlignment(Qt.AlignmentFlag.AlignCenter)
        brand_layout.addWidget(word)
        version = QLabel(f"версия {__version__} · web и desktop")
        version.setObjectName("Faint")
        version.setAlignment(Qt.AlignmentFlag.AlignCenter)
        version.setStyleSheet("font-size: 8pt;")
        brand_layout.addWidget(version)
        layout.addWidget(brand)
        layout.addWidget(Divider())

        # -- file ----------------------------------------------------------
        file_block = QWidget()
        file_layout = QVBoxLayout(file_block)
        file_layout.setContentsMargins(16, 12, 16, 12)
        file_layout.setSpacing(8)
        actions = QHBoxLayout()
        actions.setSpacing(6)
        self.import_button = QPushButton("Импорт")
        self.import_button.setIcon(make_icon("open", COLORS["text"], 48))
        self.import_button.setIconSize(QSize(15, 15))
        self.import_button.clicked.connect(self.importRequested.emit)
        self.export_button = QPushButton("Экспорт")
        self.export_button.setObjectName("Accent")
        self.export_button.setIcon(make_icon("export", COLORS["on_accent"], 48))
        self.export_button.setIconSize(QSize(15, 15))
        self.export_button.clicked.connect(self.exportRequested.emit)
        actions.addWidget(self.import_button, 1)
        actions.addWidget(self.export_button, 1)
        file_layout.addLayout(actions)

        format_row = QHBoxLayout()
        format_row.setSpacing(8)
        format_label = QLabel("Формат")
        format_label.setObjectName("Faint")
        format_row.addWidget(format_label)
        self.format_combo = QComboBox()
        for label, suffix in FORMATS:
            self.format_combo.addItem(label, suffix)
        self.format_combo.currentIndexChanged.connect(
            lambda _index: self.formatChanged.emit(self.format_combo.currentData())
        )
        format_row.addWidget(self.format_combo, 1)
        self.batch_button = QToolButton()
        self.batch_button.setIcon(make_icon("package", COLORS["muted"], 40))
        self.batch_button.setIconSize(QSize(16, 16))
        self.batch_button.setToolTip("Пакетная обработка папки")
        self.batch_button.setFixedSize(30, 28)
        self.batch_button.clicked.connect(self.batchRequested.emit)
        format_row.addWidget(self.batch_button)
        file_layout.addLayout(format_row)
        layout.addWidget(file_block)
        layout.addWidget(Divider())

        # -- presets -------------------------------------------------------
        self.presets = PresetsPanel()
        layout.addWidget(self.presets, 1)
        layout.addWidget(Divider())

        # -- appearance ----------------------------------------------------
        appearance = QWidget()
        appearance_layout = QVBoxLayout(appearance)
        appearance_layout.setContentsMargins(16, 12, 16, 12)
        appearance_layout.setSpacing(7)
        title = QLabel("ОФОРМЛЕНИЕ")
        title.setObjectName("SectionLabel")
        appearance_layout.addWidget(title)
        self._theme_group = QButtonGroup(self)
        self._theme_group.setExclusive(True)
        self._theme_buttons: dict[str, QPushButton] = {}
        for key, tokens in THEMES.items():
            button = QPushButton(tokens["name"])
            button.setObjectName("ThemeChip")
            button.setCheckable(True)
            button.setIcon(_swatch_icon(tokens["accent"]))
            button.setIconSize(QSize(14, 14))
            button.setCursor(Qt.CursorShape.PointingHandCursor)
            button.clicked.connect(lambda _checked=False, theme=key: self.themeChanged.emit(theme))
            self._theme_group.addButton(button)
            appearance_layout.addWidget(button)
            self._theme_buttons[key] = button
        reset_theme = QPushButton("Сбросить оформление")
        reset_theme.setObjectName("Ghost")
        reset_theme.clicked.connect(self.themeResetRequested.emit)
        appearance_layout.addWidget(reset_theme)
        layout.addWidget(appearance)
        layout.addWidget(Divider())

        reset_all = QPushButton("Сбросить всё")
        reset_all.setObjectName("Ghost")
        reset_all.setToolTip("Вернуть тему, палитру и параметры к значениям по умолчанию")
        reset_all.clicked.connect(self.resetAllRequested.emit)
        footer = QWidget()
        footer_layout = QVBoxLayout(footer)
        footer_layout.setContentsMargins(10, 6, 10, 10)
        footer_layout.addWidget(reset_all)
        layout.addWidget(footer)

    def set_theme(self, key: str) -> None:
        button = self._theme_buttons.get(key) or self._theme_buttons.get(DEFAULT_THEME)
        if button is not None:
            button.setChecked(True)

    def current_theme(self) -> str:
        for key, button in self._theme_buttons.items():
            if button.isChecked():
                return key
        return DEFAULT_THEME

    def format_suffix(self) -> str:
        return str(self.format_combo.currentData())

    def set_export_enabled(self, enabled: bool) -> None:
        self.export_button.setEnabled(enabled)

    def refresh_icons(self) -> None:
        self.import_button.setIcon(make_icon("open", COLORS["text"], 48))
        self.export_button.setIcon(make_icon("export", COLORS["on_accent"], 48))
        self.batch_button.setIcon(make_icon("package", COLORS["muted"], 40))
        self.presets.refresh_icons()
