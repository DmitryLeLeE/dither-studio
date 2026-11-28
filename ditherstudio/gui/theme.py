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
        "bg": "#121418",
        "surface": "#17191F",
        "surface_2": "#1D2027",
        "surface_3": "#252A33",
        "line": "#2C313B",
        "line_soft": "#242A33",
        "text": "#E7E9EE",
        "muted": "#949CAA",
        "faint": "#6C7583",
        "accent": "#E8B15C",
        "accent_hover": "#F3C377",
        "accent_soft": "#2E2618",
        "on_accent": "#1A1206",
        "danger": "#E06464",
        "success": "#69C08C",
        "canvas": "#0D0F13",
        "check_a": "#191C22",
        "check_b": "#22262E",
        "shadow": "#05070A",
    },
    "cream": {
        "key": "cream",
        "name": "Кремовая",
        "bg": "#EDE4D2",
        "surface": "#F4EDDF",
        "surface_2": "#E7DCC6",
        "surface_3": "#DED1B8",
        "line": "#C9B99C",
        "line_soft": "#D8CBB4",
        "text": "#2C2721",
        "muted": "#6E6252",
        "faint": "#8C7F6B",
        "accent": "#A9553C",
        "accent_hover": "#BC6349",
        "accent_soft": "#E7D2C6",
        "on_accent": "#FFF7F0",
        "danger": "#A33B2C",
        "success": "#4F7A4A",
        "canvas": "#DDD2BC",
        "check_a": "#E4D8C3",
        "check_b": "#D9CAB1",
        "shadow": "#B7A98F",
    },
    "pink": {
        "key": "pink",
        "name": "Розовая",
        "bg": "#F4DCE7",
        "surface": "#FBEAF1",
        "surface_2": "#F2CFDF",
        "surface_3": "#EBC0D3",
        "line": "#DDAEC4",
        "line_soft": "#E5C3D3",
        "text": "#3B1F2B",
        "muted": "#8A6477",
        "faint": "#A98194",
        "accent": "#DE5A96",
        "accent_hover": "#E976AB",
        "accent_soft": "#F6C6DA",
        "on_accent": "#FFF3F8",
        "danger": "#C43B63",
        "success": "#4E8A63",
        "canvas": "#EFD3E0",
        "check_a": "#F3D8E4",
        "check_b": "#EBCADD",
        "shadow": "#C99BB0",
    },
}

DEFAULT_THEME = "dark"
COLORS: dict[str, str] = dict(THEMES[DEFAULT_THEME])
_current_theme = DEFAULT_THEME

CATEGORY_COLORS = {
    "Dithering": "#E8B15C",
    "Halftone": "#55C7CE",
    "Retro": "#C68CF0",
    "Glitch": "#F06A8A",
    "Color": "#8FD16A",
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
    font-size: 8pt;
    font-weight: 700;
    letter-spacing: 2px;
}
QLabel#SectionLabel {
    color: $faint;
    font-size: 8pt;
    font-weight: 700;
    letter-spacing: 1.6px;
}
QLabel#BrandWord {
    color: $text;
    font-weight: 700;
    letter-spacing: 3px;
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
    border-radius: 7px;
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
    border-radius: 6px;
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
    font-weight: 700;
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
    border-radius: 12px;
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
    border-radius: 8px;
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
    border-radius: 6px;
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
    border-radius: 9px;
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
    border-radius: 7px;
    color: $muted;
    font-size: 8.5pt;
    font-weight: 700;
    letter-spacing: 1px;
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
    border-radius: 6px;
    padding: 3px;
}
QToolButton#StageButton:hover {
    background: $surface_2;
}
QFrame#Card {
    background: $surface_2;
    border: 1px solid $line_soft;
    border-radius: 10px;
}
QFrame#StageBar {
    background: $surface;
    border: 1px solid $line;
    border-radius: 10px;
}
QFrame#Divider {
    background: $line_soft;
    max-height: 1px;
    min-height: 1px;
    border: none;
}
QFrame#SectionHeader {
    border: none;
    border-radius: 7px;
}
QLabel#SectionTitle {
    font-size: 8pt;
    font-weight: 700;
    letter-spacing: 1.2px;
}
QLineEdit, QSpinBox, QDoubleSpinBox, QComboBox {
    background: $bg;
    color: $text;
    border: 1px solid $line;
    border-radius: 6px;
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
    border-top-right-radius: 5px;
}
QSpinBox::down-button, QDoubleSpinBox::down-button {
    subcontrol-origin: border;
    subcontrol-position: bottom right;
    width: 16px;
    background: $surface_2;
    border-left: 1px solid $line;
    border-bottom-right-radius: 5px;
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
    border-radius: 4px;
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
    border-radius: 7px;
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
    border-radius: 6px;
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
    border-radius: 4px;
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
    border-radius: 5px;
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
