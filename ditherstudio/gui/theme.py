"""Theme tokens and stylesheet for the Qt front-end.

Three palettes share one layout: graphite ``dark``, warm ``cream`` and
``pink``.  Widgets read :data:`COLORS` at paint time, so switching a theme is
a dictionary update plus a new stylesheet — no widget rebuild is required for
colours, only for cached icons.
"""

from __future__ import annotations

from pathlib import Path
from string import Template

from PySide6.QtGui import QColor, QFont, QPalette
from PySide6.QtWidgets import QApplication

THEMES: dict[str, dict[str, str]] = {
    "dark": {
        "key": "dark",
        "name": "Тёмная",
        "bg": "#111110",
        "surface": "#161615",
        "surface_2": "#1C1B19",
        "surface_3": "#232220",
        "line": "#2E2C28",
        "line_soft": "#242320",
        "text": "#ECE8DF",
        "muted": "#A39E94",
        "faint": "#6E6960",
        "accent": "#D9A45B",
        "accent_hover": "#E4B575",
        "accent_soft": "#2A2318",
        "on_accent": "#171208",
        "danger": "#D96B6B",
        "success": "#7FAE8B",
        "canvas": "#0A0A09",
        "check_a": "#171615",
        "check_b": "#1F1E1B",
        "shadow": "#000000",
    },
    "cream": {
        "key": "cream",
        "name": "Кремовая",
        "bg": "#EFEBE1",
        "surface": "#F5F1E8",
        "surface_2": "#E8E3D7",
        "surface_3": "#DFD8C9",
        "line": "#CFC7B6",
        "line_soft": "#DDD6C7",
        "text": "#25231E",
        "muted": "#6B655B",
        "faint": "#948C7E",
        "accent": "#5A6B3F",
        "accent_hover": "#6B7D4C",
        "accent_soft": "#DDE3D0",
        "on_accent": "#FBFCF7",
        "danger": "#8E3B32",
        "success": "#4F7048",
        "canvas": "#E5DED0",
        "check_a": "#EBE5D8",
        "check_b": "#E1DACB",
        "shadow": "#B9B09C",
    },
    "pink": {
        "key": "pink",
        "name": "Розовая",
        "bg": "#F3E7E9",
        "surface": "#F9F1F2",
        "surface_2": "#EFDFE2",
        "surface_3": "#E6D2D6",
        "line": "#D6BCC2",
        "line_soft": "#E4D2D6",
        "text": "#2E2426",
        "muted": "#776366",
        "faint": "#9C888B",
        "accent": "#8E4A5B",
        "accent_hover": "#A35B6D",
        "accent_soft": "#EAD6DB",
        "on_accent": "#FFF7F8",
        "danger": "#A33B4E",
        "success": "#527A5C",
        "canvas": "#EADCDE",
        "check_a": "#F0E3E5",
        "check_b": "#E7D6D9",
        "shadow": "#C4A8AE",
    },
}

DEFAULT_THEME = "dark"
COLORS: dict[str, str] = dict(THEMES[DEFAULT_THEME])
_current_theme = DEFAULT_THEME

CATEGORY_COLORS = {
    "Dithering": "#C2A06B",
    "Halftone": "#7E9E9C",
    "Retro": "#A293AC",
    "Glitch": "#B5838A",
    "Color": "#94A17E",
}

_STYLESHEET = Template(
    """
* {
    font-family: "Segoe UI";
    font-size: 9.5pt;
    outline: none;
}
QMainWindow, QDialog, QWidget#AppRoot {
    background: $bg;
    color: $text;
}
QWidget#Header {
    background: $surface;
    border-bottom: 1px solid $line_soft;
}
QWidget#Rail {
    background: $surface;
    border-right: 1px solid $line_soft;
}
QWidget#Inspector, QWidget#PageHost {
    background: $surface;
    border-right: 1px solid $line_soft;
}
QWidget#Sidebar {
    background: $surface;
    border-left: 1px solid $line_soft;
}
QWidget#SidebarContent {
    background: transparent;
}
QWidget#CanvasHost {
    background: $canvas;
}
QLabel {
    color: $text;
    background: transparent;
}
QLabel#Muted {
    color: $muted;
}
QLabel#Faint {
    color: $faint;
}
QLabel#PageTitle {
    color: $muted;
    font-size: 8.5pt;
    font-weight: 600;
    letter-spacing: 0.4px;
}
QLabel#SectionLabel {
    color: $faint;
    font-size: 8.5pt;
    font-weight: 600;
}
QLabel#BrandWord {
    color: $text;
    font-weight: 600;
    letter-spacing: 1.4px;
    font-size: 8.5pt;
}
QLabel#EffectTitle {
    color: $text;
    font-size: 14pt;
    font-weight: 700;
}
QLabel#Chip {
    color: $accent;
    background: $accent_soft;
    border-radius: 4px;
    padding: 2px 8px;
    font-size: 8pt;
    font-weight: 600;
}
QLabel#Value {
    color: $muted;
    font-family: "Cascadia Mono", "Consolas";
    font-size: 9pt;
}
QLabel#StageZoom {
    color: $text;
    font-family: "Cascadia Mono", "Consolas";
    font-size: 9pt;
}
QPushButton {
    background: $surface_2;
    color: $text;
    border: 1px solid $line;
    border-radius: 4px;
    padding: 6px 12px;
    min-height: 18px;
}
QPushButton:hover {
    background: $surface_3;
}
QPushButton:pressed {
    background: $bg;
}
QPushButton:disabled {
    color: $faint;
    background: transparent;
    border-color: $line_soft;
}
QPushButton#Accent {
    background: $accent;
    color: $on_accent;
    border: none;
    font-weight: 600;
}
QPushButton#Accent:hover {
    background: $accent_hover;
}
QPushButton#Accent:disabled {
    background: $surface_3;
    color: $faint;
    border: 1px solid $line;
}
QPushButton#Ghost {
    background: transparent;
    border: 1px solid transparent;
    color: $muted;
    padding: 4px 6px;
}
QPushButton#Ghost:hover {
    background: $surface_2;
    color: $text;
}
QPushButton#Chip {
    background: transparent;
    border: 1px solid $line;
    color: $muted;
    border-radius: 4px;
    padding: 4px 12px;
    font-size: 9pt;
}
QPushButton#Chip:checked {
    background: $accent_soft;
    border-color: $accent;
    color: $text;
}
QPushButton#ThemeChip {
    background: $surface_2;
    border: 1px solid $line;
    border-radius: 4px;
    padding: 6px 8px;
    text-align: left;
}
QPushButton#ThemeChip:checked {
    border: 1px solid $accent;
    background: $accent_soft;
}
QToolButton {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 4px;
    padding: 4px;
    color: $text;
}
QToolButton:hover {
    background: $surface_2;
}
QToolButton:pressed, QToolButton:checked {
    background: $surface_3;
}
QToolButton#RailButton {
    background: transparent;
    border: none;
    border-left: 2px solid transparent;
    border-radius: 4px;
}
QToolButton#RailButton:hover {
    background: $surface_2;
}
QToolButton#RailButton:checked {
    background: $accent_soft;
    border-left: 2px solid $accent;
}
QToolButton#SegBtn {
    background: transparent;
    border: none;
    border-radius: 4px;
    color: $muted;
    font-size: 8.5pt;
    font-weight: 600;
    padding: 4px 10px;
}
QToolButton#SegBtn:hover {
    color: $text;
}
QToolButton#SegBtn:checked {
    background: $accent;
    color: $on_accent;
}
QToolButton#StageButton {
    background: transparent;
    border: none;
    border-radius: 4px;
    padding: 3px;
}
QToolButton#StageButton:hover {
    background: $surface_2;
}
QFrame#Card {
    background: $surface_2;
    border: 1px solid $line_soft;
    border-radius: 6px;
}
QFrame#StageBar {
    background: $surface;
    border: 1px solid $line;
    border-radius: 6px;
}
QFrame#Divider {
    background: $line_soft;
    max-height: 1px;
    min-height: 1px;
    border: none;
}
QFrame#SectionHeader {
    border: none;
    border-radius: 4px;
}
QLabel#SectionTitle {
    font-size: 8.5pt;
    font-weight: 600;
}
QLineEdit, QSpinBox, QDoubleSpinBox, QComboBox {
    background: $bg;
    color: $text;
    border: 1px solid $line;
    border-radius: 4px;
    padding: 5px 7px;
    min-height: 18px;
    selection-background-color: $accent;
    selection-color: $on_accent;
}
QLineEdit:focus, QSpinBox:focus, QDoubleSpinBox:focus, QComboBox:focus {
    border-color: $accent;
}
QComboBox::drop-down {
    border: none;
    width: 18px;
}
QComboBox:disabled {
    color: $faint;
}
QComboBox QAbstractItemView {
    background: $surface;
    border: 1px solid $line;
    selection-background-color: $surface_3;
    color: $text;
    padding: 4px;
}
QSpinBox::up-button, QDoubleSpinBox::up-button {
    subcontrol-origin: border;
    subcontrol-position: top right;
    width: 16px;
    background: $surface_2;
    border-left: 1px solid $line;
    border-top-right-radius: 3px;
}
QSpinBox::down-button, QDoubleSpinBox::down-button {
    subcontrol-origin: border;
    subcontrol-position: bottom right;
    width: 16px;
    background: $surface_2;
    border-left: 1px solid $line;
    border-bottom-right-radius: 3px;
}
QSpinBox::up-arrow, QDoubleSpinBox::up-arrow {
    image: url("__ARROW_UP__");
    width: 9px;
    height: 6px;
}
QSpinBox::down-arrow, QDoubleSpinBox::down-arrow {
    image: url("__ARROW_DOWN__");
    width: 9px;
    height: 6px;
}
QCheckBox {
    color: $text;
    spacing: 8px;
}
QCheckBox::indicator {
    width: 16px;
    height: 16px;
    border-radius: 3px;
    border: 1px solid $line;
    background: $bg;
}
QCheckBox::indicator:checked {
    background: $accent;
    border-color: $accent;
}
QSlider::groove:horizontal {
    height: 4px;
    background: $surface_3;
    border-radius: 2px;
}
QSlider::sub-page:horizontal {
    background: $accent;
    border-radius: 2px;
}
QSlider::handle:horizontal {
    background: $accent;
    width: 14px;
    height: 14px;
    margin: -6px 0;
    border-radius: 6px;
    border: 2px solid $surface;
}
QSlider::handle:horizontal:hover {
    background: $accent_hover;
}
QSlider::groove:horizontal:disabled {
    background: $line_soft;
}
QSlider::sub-page:horizontal:disabled {
    background: $faint;
}
QSlider::handle:horizontal:disabled {
    background: $faint;
    border-color: $surface;
}
QTreeWidget, QListWidget {
    background: transparent;
    color: $text;
    border: none;
    padding: 0;
    outline: none;
}
QTreeWidget::item, QListWidget::item {
    padding: 6px 7px;
    border-radius: 4px;
}
QTreeWidget::item:hover, QListWidget::item:hover {
    background: $surface_2;
}
QTreeWidget::item:selected, QListWidget::item:selected {
    background: $accent_soft;
    color: $text;
}
QListWidget#PipelineList::item {
    padding: 7px 6px;
    margin: 2px 0;
    border: 1px solid transparent;
}
QListWidget#PresetList::item {
    padding: 0;
    margin: 2px 0;
}
QTreeWidget::branch {
    background: transparent;
}
QHeaderView::section {
    background: $surface;
    color: $muted;
    border: none;
    padding: 5px;
}
QScrollArea {
    border: none;
    background: transparent;
}
QScrollBar:vertical {
    background: transparent;
    width: 10px;
    margin: 2px;
}
QScrollBar::handle:vertical {
    background: $line;
    border-radius: 4px;
    min-height: 28px;
}
QScrollBar::handle:vertical:hover {
    background: $muted;
}
QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical,
QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical {
    background: none;
    height: 0;
}
QScrollBar:horizontal {
    background: transparent;
    height: 10px;
    margin: 2px;
}
QScrollBar::handle:horizontal {
    background: $line;
    border-radius: 4px;
    min-width: 28px;
}
QScrollBar::add-line:horizontal, QScrollBar::sub-line:horizontal,
QScrollBar::add-page:horizontal, QScrollBar::sub-page:horizontal {
    background: none;
    width: 0;
}
QStatusBar {
    background: $surface;
    color: $faint;
    border-top: 1px solid $line_soft;
    min-height: 24px;
}
QStatusBar::item {
    border: none;
}
QProgressBar {
    background: $surface_2;
    border: none;
    border-radius: 3px;
    height: 6px;
    max-height: 6px;
    text-align: center;
    color: transparent;
}
QProgressBar::chunk {
    background: $accent;
    border-radius: 3px;
}
QSplitter::handle {
    background: $line_soft;
}
QSplitter::handle:horizontal {
    width: 1px;
}
QToolTip {
    background: $surface_3;
    color: $text;
    border: 1px solid $line;
    padding: 5px 7px;
}
QMenuBar {
    background: $surface;
    color: $muted;
    border-bottom: 1px solid $line_soft;
}
QMenuBar::item {
    padding: 5px 9px;
    background: transparent;
}
QMenuBar::item:selected {
    background: $surface_2;
    border-radius: 3px;
    color: $text;
}
QMenu {
    background: $surface;
    color: $text;
    border: 1px solid $line;
    padding: 6px;
}
QMenu::item {
    padding: 6px 26px 6px 22px;
    border-radius: 3px;
}
QMenu::item:selected {
    background: $surface_3;
}
QMenu::separator {
    height: 1px;
    background: $line_soft;
    margin: 5px 8px;
}
QMessageBox {
    background: $surface;
}
QDialogButtonBox QPushButton {
    min-width: 92px;
}
"""
)


def stylesheet(tokens: dict[str, str] | None = None) -> str:
    values = dict(tokens or COLORS)
    values["__ARROW_UP__"] = (Path(__file__).parent / "assets" / "arrow_up.png").as_posix()
    values["__ARROW_DOWN__"] = (Path(__file__).parent / "assets" / "arrow_down.png").as_posix()
    return _STYLESHEET.substitute(values)


def theme_names() -> list[str]:
    return list(THEMES)


def current_theme() -> str:
    return _current_theme


def theme_tokens(name: str) -> dict[str, str]:
    return dict(THEMES.get(name, THEMES[DEFAULT_THEME]))


def apply_theme(app: QApplication, name: str | None = None) -> str:
    """Apply a named theme to the whole application and return its key."""

    global _current_theme
    key = name if name in THEMES else _current_theme if name is None else DEFAULT_THEME
    tokens = THEMES[key]
    _current_theme = key
    COLORS.clear()
    COLORS.update(tokens)

    app.setStyle("Fusion")
    palette = QPalette()
    palette.setColor(QPalette.ColorRole.Window, QColor(tokens["bg"]))
    palette.setColor(QPalette.ColorRole.WindowText, QColor(tokens["text"]))
    palette.setColor(QPalette.ColorRole.Base, QColor(tokens["bg"]))
    palette.setColor(QPalette.ColorRole.AlternateBase, QColor(tokens["surface"]))
    palette.setColor(QPalette.ColorRole.Text, QColor(tokens["text"]))
    palette.setColor(QPalette.ColorRole.Button, QColor(tokens["surface_2"]))
    palette.setColor(QPalette.ColorRole.ButtonText, QColor(tokens["text"]))
    palette.setColor(QPalette.ColorRole.Highlight, QColor(tokens["accent"]))
    palette.setColor(QPalette.ColorRole.HighlightedText, QColor(tokens["on_accent"]))
    palette.setColor(QPalette.ColorRole.ToolTipBase, QColor(tokens["surface_3"]))
    palette.setColor(QPalette.ColorRole.ToolTipText, QColor(tokens["text"]))
    app.setPalette(palette)
    font = QFont("Segoe UI", 9)
    font.setHintingPreference(QFont.HintingPreference.PreferDefaultHinting)
    app.setFont(font)
    app.setStyleSheet(stylesheet(tokens))
    return key
