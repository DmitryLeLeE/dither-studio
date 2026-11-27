"""Dark studio theme for the Qt front-end."""

from __future__ import annotations

from pathlib import Path

from PySide6.QtGui import QColor, QFont, QPalette
from PySide6.QtWidgets import QApplication

COLORS = {
    "bg": "#14161B",
    "panel": "#1B1E25",
    "panel2": "#22262F",
    "panel3": "#2A2F3A",
    "border": "#303643",
    "text": "#DEE3EC",
    "muted": "#8C95A6",
    "accent": "#F0A63C",
    "accent_dim": "#8A5F24",
    "accent2": "#55C7CE",
    "danger": "#E06464",
    "success": "#69C08C",
    "canvas": "#0F1115",
}

STYLESHEET = """
* {
    font-family: "Segoe UI";
    font-size: 10pt;
    outline: none;
}
QMainWindow, QDialog {
    background: #14161B;
    color: #DEE3EC;
}
QWidget#CentralHost {
    background: #0F1115;
}
QToolBar {
    background: #1B1E25;
    border: none;
    border-bottom: 1px solid #303643;
    spacing: 4px;
    padding: 6px 10px;
}
QToolBar QToolButton {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 6px;
    padding: 5px 7px;
    color: #DEE3EC;
}
QToolBar QToolButton:hover {
    background: #262B35;
    border-color: #353C4A;
}
QToolBar QToolButton:pressed, QToolBar QToolButton:checked {
    background: #2E3440;
    border-color: #4A5264;
}
QToolBar::separator {
    background: #303643;
    width: 1px;
    margin: 6px 8px;
}
QMenuBar {
    background: #1B1E25;
    color: #DEE3EC;
    border-bottom: 1px solid #303643;
}
QMenuBar::item {
    padding: 6px 10px;
    background: transparent;
}
QMenuBar::item:selected {
    background: #2A2F3A;
    border-radius: 4px;
}
QMenu {
    background: #1E222A;
    color: #DEE3EC;
    border: 1px solid #363D4B;
    padding: 6px;
}
QMenu::item {
    padding: 6px 28px 6px 24px;
    border-radius: 4px;
}
QMenu::item:selected {
    background: #2E3440;
}
QMenu::separator {
    height: 1px;
    background: #303643;
    margin: 5px 8px;
}
QDockWidget {
    color: #8C95A6;
    font-size: 9pt;
    titlebar-close-icon: none;
    titlebar-normal-icon: none;
}
QDockWidget::title {
    background: #1B1E25;
    padding: 8px 12px;
    border-bottom: 1px solid #303643;
    text-transform: uppercase;
    letter-spacing: 1px;
}
QWidget#SidePanel {
    background: #1B1E25;
}
QLabel {
    color: #DEE3EC;
    background: transparent;
}
QLabel#Muted {
    color: #8C95A6;
}
QLabel#SectionTitle {
    color: #8C95A6;
    font-size: 9pt;
    font-weight: 600;
    letter-spacing: 1px;
}
QLabel#EffectTitle {
    color: #F2F5FA;
    font-size: 15pt;
    font-weight: 600;
}
QLabel#Badge {
    color: #F0A63C;
    background: #332817;
    border: 1px solid #5C4523;
    border-radius: 8px;
    padding: 2px 8px;
    font-size: 8.5pt;
}
QPushButton {
    background: #262B35;
    color: #DEE3EC;
    border: 1px solid #353C4A;
    border-radius: 6px;
    padding: 6px 12px;
}
QPushButton:hover {
    background: #2E3440;
    border-color: #4A5264;
}
QPushButton:pressed {
    background: #20242C;
}
QPushButton:disabled {
    color: #5F6675;
    background: #1E2129;
    border-color: #2A2F3A;
}
QPushButton#Accent {
    background: #F0A63C;
    color: #17130B;
    border: none;
    font-weight: 600;
}
QPushButton#Accent:hover {
    background: #FFB84D;
}
QPushButton#Ghost {
    background: transparent;
    border: 1px solid transparent;
    padding: 4px 6px;
}
QPushButton#Ghost:hover {
    background: #262B35;
    border-color: #353C4A;
}
QLineEdit, QSpinBox, QDoubleSpinBox, QComboBox {
    background: #14171D;
    color: #DEE3EC;
    border: 1px solid #353C4A;
    border-radius: 5px;
    padding: 5px 7px;
    min-height: 18px;
    selection-background-color: #8A5F24;
}
QLineEdit:focus, QSpinBox:focus, QDoubleSpinBox:focus, QComboBox:focus {
    border-color: #F0A63C;
}
QComboBox QAbstractItemView {
    background: #1E222A;
    border: 1px solid #363D4B;
    selection-background-color: #2E3440;
    color: #DEE3EC;
    padding: 4px;
}
QSpinBox::up-button, QDoubleSpinBox::up-button {
    subcontrol-origin: border;
    subcontrol-position: top right;
    width: 18px;
    background: #22262F;
    border-left: 1px solid #353C4A;
    border-top-right-radius: 4px;
}
QSpinBox::down-button, QDoubleSpinBox::down-button {
    subcontrol-origin: border;
    subcontrol-position: bottom right;
    width: 18px;
    background: #22262F;
    border-left: 1px solid #353C4A;
    border-bottom-right-radius: 4px;
}
QSpinBox::up-arrow, QDoubleSpinBox::up-arrow {
    image: url("__ARROW_UP__");
    width: 10px;
    height: 7px;
}
QSpinBox::down-arrow, QDoubleSpinBox::down-arrow {
    image: url("__ARROW_DOWN__");
    width: 10px;
    height: 7px;
}
QCheckBox {
    color: #DEE3EC;
    spacing: 8px;
}
QCheckBox::indicator {
    width: 15px;
    height: 15px;
    border-radius: 3px;
    border: 1px solid #4A5264;
    background: #14171D;
}
QCheckBox::indicator:checked {
    background: #F0A63C;
    border-color: #F0A63C;
}
QTreeWidget, QListWidget {
    background: #16191F;
    color: #DEE3EC;
    border: 1px solid #2B303B;
    border-radius: 6px;
    padding: 4px;
    alternate-background-color: #191D24;
}
QTreeWidget::item, QListWidget::item {
    padding: 5px 6px;
    border-radius: 4px;
}
QTreeWidget::item:hover, QListWidget::item:hover {
    background: #222730;
}
QTreeWidget::item:selected, QListWidget::item:selected {
    background: #333A47;
    color: #FFFFFF;
}
QListWidget#PipelineList::item {
    padding: 7px 6px;
    margin: 1px 0;
}
QHeaderView::section {
    background: #1B1E25;
    color: #8C95A6;
    border: none;
    padding: 5px;
}
QTabWidget::pane {
    border: 1px solid #2B303B;
    border-radius: 6px;
    top: -1px;
}
QTabBar::tab {
    background: transparent;
    color: #8C95A6;
    padding: 7px 12px;
    border-bottom: 2px solid transparent;
}
QTabBar::tab:selected {
    color: #F0A63C;
    border-bottom: 2px solid #F0A63C;
}
QScrollArea {
    border: none;
    background: transparent;
}
QScrollBar:vertical {
    background: #14161B;
    width: 10px;
    margin: 0;
}
QScrollBar::handle:vertical {
    background: #3A414F;
    border-radius: 5px;
    min-height: 24px;
}
QScrollBar::handle:vertical:hover {
    background: #4A5264;
}
QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical,
QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical {
    background: none;
    height: 0;
}
QScrollBar:horizontal {
    background: #14161B;
    height: 10px;
}
QScrollBar::handle:horizontal {
    background: #3A414F;
    border-radius: 5px;
    min-width: 24px;
}
QScrollBar::add-line:horizontal, QScrollBar::sub-line:horizontal,
QScrollBar::add-page:horizontal, QScrollBar::sub-page:horizontal {
    background: none;
    width: 0;
}
QStatusBar {
    background: #1B1E25;
    color: #8C95A6;
    border-top: 1px solid #303643;
}
QStatusBar::item {
    border: none;
}
QProgressBar {
    background: #14171D;
    border: 1px solid #353C4A;
    border-radius: 4px;
    height: 10px;
    text-align: center;
    color: transparent;
}
QProgressBar::chunk {
    background: #F0A63C;
    border-radius: 3px;
}
QSplitter::handle {
    background: #2B303B;
}
QSplitter::handle:vertical {
    height: 2px;
}
QToolTip {
    background: #20242C;
    color: #DEE3EC;
    border: 1px solid #3A414F;
    padding: 5px 7px;
}
QDialogButtonBox QPushButton {
    min-width: 90px;
}
QMessageBox {
    background: #1B1E25;
}
QFrame#Card {
    background: #1A1D24;
    border: 1px solid #2B303B;
    border-radius: 8px;
}
"""


STYLESHEET = STYLESHEET.replace(
    "__ARROW_UP__", (Path(__file__).parent / "assets" / "arrow_up.png").as_posix()
).replace(
    "__ARROW_DOWN__", (Path(__file__).parent / "assets" / "arrow_down.png").as_posix()
)


def apply_theme(app: QApplication) -> None:
    app.setStyle("Fusion")
    palette = QPalette()
    palette.setColor(QPalette.ColorRole.Window, QColor(COLORS["bg"]))
    palette.setColor(QPalette.ColorRole.WindowText, QColor(COLORS["text"]))
    palette.setColor(QPalette.ColorRole.Base, QColor("#14171D"))
    palette.setColor(QPalette.ColorRole.AlternateBase, QColor(COLORS["panel"]))
    palette.setColor(QPalette.ColorRole.Text, QColor(COLORS["text"]))
    palette.setColor(QPalette.ColorRole.Button, QColor(COLORS["panel2"]))
    palette.setColor(QPalette.ColorRole.ButtonText, QColor(COLORS["text"]))
    palette.setColor(QPalette.ColorRole.Highlight, QColor(COLORS["accent"]))
    palette.setColor(QPalette.ColorRole.HighlightedText, QColor("#17130B"))
    palette.setColor(QPalette.ColorRole.ToolTipBase, QColor(COLORS["panel2"]))
    palette.setColor(QPalette.ColorRole.ToolTipText, QColor(COLORS["text"]))
    app.setPalette(palette)
    font = QFont("Segoe UI", 10)
    font.setHintingPreference(QFont.HintingPreference.PreferDefaultHinting)
    app.setFont(font)
    app.setStyleSheet(STYLESHEET)
