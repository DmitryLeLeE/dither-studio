"""Theme tokens and stylesheet for the Qt front-end.

The project has one brand palette — rose quartz ``pink``.  Widgets read
:data:`COLORS` at paint time, so switching a theme is a dictionary update plus
a new stylesheet — no widget rebuild is required for colours, only for cached
icons.  Legacy settings that still contain ``dark`` or ``cream`` fall back to
pink in :func:`apply_theme`.

Token names follow a semantic layer (``bg``, ``surface``, ``border``,
``text_primary`` …) and keep the historical short aliases (``text``,
``muted``, ``faint``, ``line``) because the painting code uses them.
Contrast ratios are checked by :func:`contrast_report` and by
``tests/test_theme.py``; ``faint`` is the weakest readable level and must stay
at or above 4.5:1 on both ``bg`` and ``surface``.
"""

from __future__ import annotations

from pathlib import Path
from string import Template

from PySide6.QtGui import QColor, QFont, QPalette
from PySide6.QtWidgets import QApplication

THEMES: dict[str, dict[str, str]] = {
    "pink": {
        "key": "pink",
        "name": "Розовая",
        "bg": "#FBE9EF",
        "surface": "#FFF6F8",
        "surface_2": "#F6DDE6",
        "surface_3": "#EECBD7",
        "line": "#D8AAB9",
        "line_soft": "#EBC7D3",
        "text": "#2C161D",
        "muted": "#6B4653",
        "faint": "#7A5562",
        "accent": "#A62B58",
        "accent_hover": "#BD3A68",
        "accent_soft": "#F6D9E3",
        "on_accent": "#FFFFFF",
        "danger": "#A62B3E",
        "warning": "#80500F",
        "success": "#3F6B48",
        "focus": "#A62B58",
        "canvas": "#F0D8E0",
        "check_a": "#F7E3E9",
        "check_b": "#EFD3DC",
        "shadow": "#C9A6B1",
    },
}

#: Semantic aliases injected into every theme dictionary, so
#: ``COLORS["text_primary"]`` and ``COLORS["text"]`` mean the same thing.
_ALIASES = {
    "surface_elevated": "surface_2",
    "surface_overlay": "surface_3",
    "border": "line",
    "border_soft": "line_soft",
    "text_primary": "text",
    "text_secondary": "muted",
    "text_muted": "faint",
    "selection": "accent_soft",
    "error": "danger",
}

for _theme in THEMES.values():
    for _alias, _source in _ALIASES.items():
        _theme.setdefault(_alias, _theme[_source])

DEFAULT_THEME = "pink"
COLORS: dict[str, str] = dict(THEMES[DEFAULT_THEME])
_current_theme = DEFAULT_THEME

CATEGORY_COLORS = {
    "Dithering": "#8A5A2E",
    "Halftone": "#3F6E6B",
    "Retro": "#6B5477",
    "Glitch": "#8A3F4E",
    "Distort": "#8B4A6A",
    "Color": "#4F6338",
}

#: Pairs checked by the accessibility test (WCAG AA for normal text).
CONTRAST_PAIRS: tuple[tuple[str, str, float], ...] = (
    ("text", "bg", 4.5),
    ("text", "surface", 4.5),
    ("text", "surface_2", 4.5),
    ("muted", "bg", 4.5),
    ("muted", "surface", 4.5),
    ("muted", "surface_2", 4.5),
    ("muted", "accent_soft", 4.5),
    ("faint", "bg", 4.5),
    ("faint", "surface", 4.5),
    ("accent", "bg", 3.0),
    ("accent", "surface", 3.0),
    ("on_accent", "accent", 4.5),
    ("success", "surface", 4.5),
    ("danger", "surface", 4.5),
    ("warning", "surface", 4.5),
    ("text", "canvas", 4.5),
)


def _rgb(hex_color: str) -> tuple[float, float, float]:
    value = hex_color.lstrip("#")
    return tuple(int(value[i : i + 2], 16) / 255.0 for i in (0, 2, 4))  # type: ignore[return-value]


def relative_luminance(hex_color: str) -> float:
    """WCAG 2.x relative luminance of an sRGB colour."""

    def linear(channel: float) -> float:
        return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4

    r, g, b = (linear(channel) for channel in _rgb(hex_color))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast_ratio(foreground: str, background: str) -> float:
    """WCAG contrast ratio between two ``#RRGGBB`` colours."""

    first = relative_luminance(foreground)
    second = relative_luminance(background)
    high, low = max(first, second), min(first, second)
    return (high + 0.05) / (low + 0.05)


def contrast_report(name: str) -> list[tuple[str, str, float, float]]:
    """Return ``(fg, bg, ratio, minimum)`` for every checked pair of a theme."""

    tokens = THEMES[name]
    return [
        (fg, bg, contrast_ratio(tokens[fg], tokens[bg]), minimum)
        for fg, bg, minimum in CONTRAST_PAIRS
    ]


def contrast_failures(name: str | None = None) -> list[tuple[str, str, str, float, float]]:
    """List ``(theme, fg, bg, ratio, minimum)`` pairs below their minimum."""

    failures = []
    for theme_name in [name] if name else THEMES:
        for fg, bg, ratio, minimum in contrast_report(theme_name):
            if ratio + 1e-9 < minimum:
                failures.append((theme_name, fg, bg, ratio, minimum))
    return failures


# --------------------------------------------------------------------------
# Theme-aware static assets (combo arrows, check marks).  They are generated
# by ``tools/make_ui_assets.py`` from these same tokens, so an arrow cannot
# become invisible on a light theme.
# --------------------------------------------------------------------------
def _asset_path(kind: str, theme_key: str) -> str:
    assets = Path(__file__).parent / "assets"
    candidate = assets / f"{kind}_{theme_key}.png"
    fallback = assets / f"{kind}.png"
    if candidate.is_file():
        return candidate.as_posix()
    return fallback.as_posix() if fallback.is_file() else ""


_STYLESHEET = Template(
    """
* {
    font-family: "Segoe UI";
    font-size: 14px;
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
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 1.2px;
    text-transform: uppercase;
}
QLabel#SectionLabel {
    color: $faint;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.6px;
}
QLabel#BrandWord {
    color: $text;
    font-weight: 600;
    letter-spacing: 1.6px;
    font-size: 13px;
}
QLabel#EffectTitle {
    color: $text;
    font-size: 20px;
    font-weight: 700;
}
QLabel#Chip {
    color: $accent;
    background: $accent_soft;
    border-radius: 4px;
    padding: 2px 8px;
    font-size: 11px;
    font-weight: 600;
}
QLabel#Value {
    color: $muted;
    font-family: "Cascadia Mono", "Consolas";
    font-size: 12px;
}
QLabel#StageZoom {
    color: $text;
    font-family: "Cascadia Mono", "Consolas";
    font-size: 12px;
}
QLabel#ShortcutHint {
    color: $faint;
    font-size: 11px;
}
QPushButton {
    background: $surface_2;
    color: $text;
    border: 1px solid $line;
    border-radius: 5px;
    padding: 7px 14px;
    min-height: 20px;
}
QPushButton:hover {
    background: $surface_3;
}
QPushButton:pressed {
    background: $bg;
}
QPushButton:focus {
    border: 1px solid $focus;
}
QPushButton:disabled {
    color: $faint;
    background: transparent;
    border-color: $line_soft;
}
QPushButton#Accent {
    background: $accent;
    color: $on_accent;
    border: 1px solid $accent;
    font-weight: 600;
}
QPushButton#Accent:hover {
    background: $accent_hover;
    border-color: $accent_hover;
}
QPushButton#Accent:focus {
    border: 1px solid $text;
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
    padding: 5px 8px;
}
QPushButton#Ghost:hover {
    background: $surface_2;
    color: $text;
}
QPushButton#Ghost:focus {
    border: 1px solid $focus;
}
QPushButton#Chip {
    background: transparent;
    border: 1px solid $line;
    color: $muted;
    border-radius: 4px;
    padding: 5px 12px;
    font-size: 12px;
}
QPushButton#Chip:checked {
    background: $accent_soft;
    border-color: $accent;
    color: $text;
}
QPushButton#ThemeChip {
    background: $surface_2;
    border: 1px solid $line;
    border-radius: 5px;
    padding: 7px 9px;
    text-align: left;
}
QPushButton#ThemeChip:checked {
    border: 1px solid $accent;
    background: $accent_soft;
}
QPushButton#ThemeChip:focus {
    border: 1px solid $focus;
}
QToolButton {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 5px;
    padding: 4px;
    color: $text;
}
QToolButton:hover {
    background: $surface_2;
}
QToolButton:pressed, QToolButton:checked {
    background: $surface_3;
}
QToolButton:focus {
    border: 1px solid $focus;
}
QToolButton#RailButton {
    background: transparent;
    border: none;
    border-left: 2px solid transparent;
    border-radius: 5px;
}
QToolButton#RailButton:hover {
    background: $surface_2;
}
QToolButton#RailButton:focus {
    border-left: 2px solid $focus;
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
    font-size: 12px;
    font-weight: 600;
    padding: 5px 12px;
}
QToolButton#SegBtn:hover {
    color: $text;
}
QToolButton#SegBtn:checked {
    background: $accent;
    color: $on_accent;
}
QToolButton#SegBtn:focus {
    border: 1px solid $focus;
}
QToolButton#StageButton {
    background: transparent;
    border: none;
    border-radius: 5px;
    padding: 3px;
}
QToolButton#StageButton:hover,
QToolButton#StageButton:checked {
    background: $surface_2;
}
QToolButton#StageButton:focus {
    border: 1px solid $focus;
}
QFrame#Card {
    background: $surface_2;
    border: 1px solid $line_soft;
    border-radius: 6px;
}
QFrame#StageBar {
    background: $surface;
    border: 1px solid $line;
    border-radius: 7px;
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
QFrame#SectionHeader:focus {
    border: 1px solid $focus;
}
QLabel#SectionTitle {
    font-size: 12px;
    font-weight: 600;
}
QLineEdit, QSpinBox, QDoubleSpinBox, QComboBox {
    background: $bg;
    color: $text;
    border: 1px solid $line;
    border-radius: 5px;
    padding: 6px 8px;
    min-height: 20px;
    selection-background-color: $accent;
    selection-color: $on_accent;
}
QLineEdit:focus, QSpinBox:focus, QDoubleSpinBox:focus, QComboBox:focus {
    border: 1px solid $focus;
}
QLineEdit:disabled, QSpinBox:disabled, QDoubleSpinBox:disabled, QComboBox:disabled {
    color: $faint;
    background: $surface_2;
    border-color: $line_soft;
}
QComboBox::drop-down {
    border: none;
    width: 24px;
}
QComboBox::down-arrow {
    image: url("$ARROW_DOWN");
    width: 10px;
    height: 7px;
}
QComboBox QAbstractItemView {
    background: $surface;
    border: 1px solid $line;
    selection-background-color: $surface_3;
    color: $text;
    padding: 4px;
    outline: none;
}
QSpinBox::up-button, QDoubleSpinBox::up-button {
    subcontrol-origin: border;
    subcontrol-position: top right;
    width: 18px;
    background: $surface_2;
    border-left: 1px solid $line;
    border-top-right-radius: 4px;
}
QSpinBox::down-button, QDoubleSpinBox::down-button {
    subcontrol-origin: border;
    subcontrol-position: bottom right;
    width: 18px;
    background: $surface_2;
    border-left: 1px solid $line;
    border-bottom-right-radius: 4px;
}
QSpinBox::up-arrow, QDoubleSpinBox::up-arrow {
    image: url("$ARROW_UP");
    width: 9px;
    height: 6px;
}
QSpinBox::down-arrow, QDoubleSpinBox::down-arrow {
    image: url("$ARROW_DOWN");
    width: 9px;
    height: 6px;
}
QCheckBox {
    color: $text;
    spacing: 9px;
    min-height: 22px;
}
QCheckBox:focus {
    color: $accent;
}
QCheckBox::indicator {
    width: 17px;
    height: 17px;
    border-radius: 4px;
    border: 1px solid $line;
    background: $bg;
}
QCheckBox::indicator:hover {
    border-color: $accent;
}
QCheckBox::indicator:checked {
    background: $accent;
    border-color: $accent;
    image: url("$CHECK_MARK");
}
QCheckBox::indicator:disabled {
    background: $surface_2;
    border-color: $line_soft;
}
QSlider::groove:horizontal {
    height: 5px;
    background: $surface_3;
    border-radius: 3px;
}
QSlider::sub-page:horizontal {
    background: $accent;
    border-radius: 3px;
}
QSlider::handle:horizontal {
    background: $accent;
    width: 15px;
    height: 15px;
    margin: -6px 0;
    border-radius: 7px;
    border: 2px solid $surface;
}
QSlider::handle:horizontal:hover {
    background: $accent_hover;
}
QSlider::handle:horizontal:focus {
    border: 2px solid $focus;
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
    border: 1px solid transparent;
    border-radius: 5px;
    padding: 0;
    outline: none;
}
QTreeWidget:focus, QListWidget:focus {
    border: 1px solid $focus;
}
QTreeWidget::item, QListWidget::item {
    padding: 7px 8px;
    border-radius: 5px;
}
QTreeWidget::item:hover, QListWidget::item:hover {
    background: $surface_2;
}
QTreeWidget::item:selected, QListWidget::item:selected {
    background: $accent_soft;
    color: $text;
}
QListWidget#PipelineList::item {
    padding: 8px 9px;
    margin: 2px 0;
    border: 1px solid transparent;
}
QListWidget#PipelineList::item:hover {
    border-color: $line_soft;
}
QListWidget#PipelineList::item:selected {
    border-color: $line;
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
    padding: 6px;
}
QScrollArea {
    border: none;
    background: transparent;
}
QScrollBar:vertical {
    background: transparent;
    width: 11px;
    margin: 2px;
}
QScrollBar::handle:vertical {
    background: $line;
    border-radius: 4px;
    min-height: 30px;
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
    height: 11px;
    margin: 2px;
}
QScrollBar::handle:horizontal {
    background: $line;
    border-radius: 4px;
    min-width: 30px;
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
    min-height: 26px;
    font-size: 12px;
}
QStatusBar QLabel {
    font-size: 12px;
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
    padding: 6px 8px;
    font-size: 12px;
}
QMenuBar {
    background: $surface;
    color: $muted;
    border-bottom: 1px solid $line_soft;
}
QMenuBar::item {
    padding: 6px 11px;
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
    padding: 7px 28px 7px 24px;
    border-radius: 4px;
}
QMenu::item:selected {
    background: $surface_3;
}
QMenu::item:disabled {
    color: $faint;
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
    min-width: 96px;
}
"""
)


def stylesheet(tokens: dict[str, str] | None = None) -> str:
    values = dict(tokens or COLORS)
    theme_key = values.get("key", DEFAULT_THEME)
    values["ARROW_UP"] = _asset_path("arrow_up", theme_key)
    values["ARROW_DOWN"] = _asset_path("arrow_down", theme_key)
    values["CHECK_MARK"] = _asset_path("check", theme_key)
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
    palette.setColor(QPalette.ColorRole.PlaceholderText, QColor(tokens["faint"]))
    app.setPalette(palette)
    font = QFont("Segoe UI", 10)
    font.setHintingPreference(QFont.HintingPreference.PreferDefaultHinting)
    app.setFont(font)
    app.setStyleSheet(stylesheet(tokens))
    return key
