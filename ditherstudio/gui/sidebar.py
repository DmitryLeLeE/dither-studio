"""Right-hand column: brand, import/export, presets, appearance."""

from __future__ import annotations

from PySide6.QtCore import QSize, Qt, Signal
from PySide6.QtGui import QColor, QIcon, QPainter, QPixmap
from PySide6.QtWidgets import (
    QButtonGroup,
    QComboBox,
    QFrame,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QScrollArea,
    QSlider,
    QToolButton,
    QVBoxLayout,
    QWidget,
)

from ..core.tint import TINT_MODES, Tint
from ..version import __version__
from .i18n import LANGUAGES, current_language, tr
from .icons import make_icon
from .histogram import HistogramWidget
from .library import PresetsPanel
from .params_panel import ColorButton
from .theme import DEFAULT_THEME, THEMES, COLORS
from .widgets import BrandMark, Divider, ToggleSwitch

FORMATS: tuple[tuple[str, str], ...] = (
    ("PNG", ".png"),
    ("JPEG", ".jpg"),
    ("TIFF", ".tif"),
    ("WEBP", ".webp"),
    ("BMP", ".bmp"),
    ("SVG", ".svg"),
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
    tintChanged = Signal(dict)
    languageChanged = Signal(str)

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("Sidebar")
        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.setSpacing(0)
        self._scroll = QScrollArea()
        self._scroll.setWidgetResizable(True)
        self._scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self._scroll.setFrameShape(QFrame.Shape.NoFrame)
        self._scroll.viewport().setAutoFillBackground(False)
        self._scroll.setStyleSheet("QScrollArea { background: transparent; }")
        content = QWidget()
        content.setObjectName("SidebarContent")
        outer.addWidget(self._scroll)
        self._scroll.setWidget(content)
        layout = QVBoxLayout(content)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)

        # -- brand ---------------------------------------------------------
        brand = QWidget()
        brand_layout = QVBoxLayout(brand)
        brand_layout.setContentsMargins(16, 14, 16, 10)
        brand_layout.setSpacing(6)
        mark = BrandMark(40)
        brand_layout.addWidget(mark, alignment=Qt.AlignmentFlag.AlignHCenter)
        word = QLabel("Dither Studio")
        word.setObjectName("BrandWord")
        word.setAlignment(Qt.AlignmentFlag.AlignCenter)
        brand_layout.addWidget(word)
        version = QLabel(f"v{__version__} · {tr('web и desktop')}")
        version.setObjectName("Faint")
        version.setAlignment(Qt.AlignmentFlag.AlignCenter)
        version.setStyleSheet("font-size: 11px;")
        brand_layout.addWidget(version)
        layout.addWidget(brand)
        layout.addWidget(Divider())

        # -- file ----------------------------------------------------------
        file_block = QWidget()
        file_layout = QVBoxLayout(file_block)
        file_layout.setContentsMargins(12, 12, 12, 12)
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
        self.format_combo.setSizeAdjustPolicy(QComboBox.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon)
        self.format_combo.setMinimumContentsLength(5)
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

        # -- histogram -----------------------------------------------------
        hist_block = QWidget()
        hist_layout = QVBoxLayout(hist_block)
        hist_layout.setContentsMargins(12, 10, 12, 10)
        hist_layout.setSpacing(6)
        hist_title = QLabel("Гистограмма")
        hist_title.setObjectName("SectionLabel")
        hist_layout.addWidget(hist_title)
        self.histogram = HistogramWidget()
        hist_layout.addWidget(self.histogram)
        layout.addWidget(hist_block)
        layout.addWidget(Divider())

        # -- tint ----------------------------------------------------------
        tint_block = QWidget()
        tint_layout = QVBoxLayout(tint_block)
        tint_layout.setContentsMargins(12, 10, 12, 12)
        tint_layout.setSpacing(7)
        tint_head = QHBoxLayout()
        tint_head.setSpacing(8)
        tint_title = QLabel("Тон")
        tint_title.setObjectName("SectionLabel")
        tint_head.addWidget(tint_title)
        tint_head.addStretch(1)
        self._tint_switch = ToggleSwitch(False)
        self._tint_switch.setToolTip("Наложить цветной тон поверх результата")
        self._tint_switch.toggled.connect(self._tint_changed)
        tint_head.addWidget(self._tint_switch)
        tint_layout.addLayout(tint_head)

        self._tint_color = ColorButton("#00D5FF")
        self._tint_color.colorChanged.connect(self._tint_changed)
        tint_layout.addWidget(self._tint_color)

        mode_row = QHBoxLayout()
        mode_row.setSpacing(8)
        mode_label = QLabel("Режим")
        mode_label.setObjectName("Faint")
        mode_row.addWidget(mode_label)
        self._tint_mode = QComboBox()
        self._tint_mode.setSizeAdjustPolicy(QComboBox.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon)
        self._tint_mode.setMinimumContentsLength(7)
        for key, label in TINT_MODES:
            self._tint_mode.addItem(label, key)
        self._tint_mode.currentIndexChanged.connect(self._tint_changed)
        mode_row.addWidget(self._tint_mode, 1)
        tint_layout.addLayout(mode_row)

        opacity_row = QHBoxLayout()
        opacity_row.setSpacing(8)
        opacity_label = QLabel("Непрозрачность")
        opacity_label.setObjectName("Faint")
        opacity_row.addWidget(opacity_label)
        opacity_row.addStretch(1)
        self._tint_value = QLabel("35%")
        self._tint_value.setObjectName("Value")
        self._tint_value.setMinimumWidth(38)
        self._tint_value.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        opacity_row.addWidget(self._tint_value)
        tint_layout.addLayout(opacity_row)
        self._tint_opacity = QSlider(Qt.Orientation.Horizontal)
        self._tint_opacity.setRange(0, 100)
        self._tint_opacity.setValue(35)
        self._tint_opacity.valueChanged.connect(self._tint_changed)
        tint_layout.addWidget(self._tint_opacity)
        layout.addWidget(tint_block)
        layout.addWidget(Divider())
        self._tint_changed()

        # -- presets -------------------------------------------------------
        self.presets = PresetsPanel()
        self.presets.setMinimumHeight(300)
        layout.addWidget(self.presets, 1)
        layout.addWidget(Divider())

        # -- appearance ----------------------------------------------------
        appearance = QWidget()
        appearance_layout = QVBoxLayout(appearance)
        appearance_layout.setContentsMargins(12, 12, 12, 12)
        appearance_layout.setSpacing(7)
        title = QLabel("Оформление")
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
        layout.addWidget(appearance)
        layout.addWidget(Divider())

        # -- language ------------------------------------------------------
        language = QWidget()
        language_layout = QVBoxLayout(language)
        language_layout.setContentsMargins(12, 12, 12, 12)
        language_layout.setSpacing(7)
        language_title = QLabel("Язык")
        language_title.setObjectName("SectionLabel")
        language_layout.addWidget(language_title)
        self._language = QComboBox()
        for key, title in LANGUAGES:
            self._language.addItem(title, key)
        self._language.setCurrentIndex(max(0, self._language.findData(current_language())))
        self._language.currentIndexChanged.connect(self._language_changed)
        language_layout.addWidget(self._language)
        language_note = QLabel("Применится после перезапуска.")
        language_note.setObjectName("Faint")
        language_note.setWordWrap(True)
        language_layout.addWidget(language_note)
        layout.addWidget(language)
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

    def _language_changed(self, *_args) -> None:
        code = str(self._language.currentData() or "ru")
        self.languageChanged.emit(code)

    def set_language_choice(self, code: str) -> None:
        index = self._language.findData(code)
        if index >= 0:
            self._language.blockSignals(True)
            self._language.setCurrentIndex(index)
            self._language.blockSignals(False)

    def _tint_changed(self, *_args) -> None:
        enabled = self._tint_switch.isChecked()
        for widget in (self._tint_color, self._tint_mode, self._tint_opacity):
            widget.setEnabled(enabled)
        self._tint_value.setText(f"{self._tint_opacity.value()}%")
        self.tintChanged.emit(self.tint_values())

    def tint_values(self) -> dict:
        return {
            "enabled": self._tint_switch.isChecked(),
            "color": self._tint_color.value,
            "mode": self._tint_mode.currentData() or "color",
            "opacity": round(self._tint_opacity.value() / 100.0, 2),
        }

    def set_tint(self, tint: Tint) -> None:
        widgets = (self._tint_switch, self._tint_color, self._tint_mode, self._tint_opacity)
        for widget in widgets:
            widget.blockSignals(True)
        self._tint_switch.setChecked(bool(tint.enabled))
        self._tint_color.set_value(tint.color)
        index = self._tint_mode.findData(tint.mode)
        self._tint_mode.setCurrentIndex(max(0, index))
        self._tint_opacity.setValue(int(round(tint.opacity * 100)))
        for widget in widgets:
            widget.blockSignals(False)
        self._tint_changed()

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
