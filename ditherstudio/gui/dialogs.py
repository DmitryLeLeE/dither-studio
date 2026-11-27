"""Modal dialogs: export, preset saving and about."""

from __future__ import annotations

from pathlib import Path

from PySide6.QtCore import Qt
from PySide6.QtWidgets import (
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QFileDialog,
    QFormLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMessageBox,
    QPushButton,
    QSpinBox,
    QTextEdit,
    QVBoxLayout,
    QWidget,
)

from ..core.accelerate import acceleration_label
from ..version import APP_NAME, __version__
from .params_panel import ColorButton
from .theme import COLORS

_FORMATS = (
    ("PNG", ".png", "PNG — без потерь, с альфа-каналом"),
    ("JPEG", ".jpg", "JPEG — фото, без альфы"),
    ("TIFF", ".tif", "TIFF — без потерь, для печати"),
    ("WEBP", ".webp", "WebP — компактный, с альфой"),
    ("BMP", ".bmp", "BMP — без сжатия, без альфы"),
)


class ExportDialog(QDialog):
    def __init__(
        self,
        image_size: tuple[int, int],
        source_path: str | None,
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self.setWindowTitle("Экспорт")
        self.setModal(True)
        self.setMinimumWidth(540)
        self._image_size = image_size
        self._overwrite = False
        self._result: dict | None = None

        layout = QVBoxLayout(self)
        layout.setContentsMargins(18, 18, 18, 18)
        layout.setSpacing(12)

        title = QLabel("Экспорт результата")
        title.setObjectName("EffectTitle")
        layout.addWidget(title)
        info = QLabel(
            f"Полное разрешение: {image_size[0]}×{image_size[1]} px. "
            "Превью при экспорте не используется."
        )
        info.setObjectName("Muted")
        info.setWordWrap(True)
        layout.addWidget(info)

        form = QFormLayout()
        form.setSpacing(10)
        path_row = QHBoxLayout()
        self._path_edit = QLineEdit(self._default_path(source_path))
        self._path_edit.editingFinished.connect(self._sync_format_from_path)
        browse = QPushButton("Обзор…")
        browse.clicked.connect(self._browse)
        path_row.addWidget(self._path_edit, 1)
        path_row.addWidget(browse)
        path_widget = QWidget()
        path_widget.setLayout(path_row)
        form.addRow("Файл", path_widget)

        self._format = QComboBox()
        for fmt, suffix, label in _FORMATS:
            self._format.addItem(label, (fmt, suffix))
        self._format.currentIndexChanged.connect(self._format_changed)
        form.addRow("Формат", self._format)

        self._quality = QSpinBox()
        self._quality.setRange(1, 100)
        self._quality.setValue(95)
        form.addRow("Качество (JPEG/WebP)", self._quality)

        self._background = ColorButton("#FFFFFF")
        form.addRow("Фон для JPEG/BMP", self._background)
        layout.addLayout(form)

        hint = QLabel(
            "Существующий файл не будет перезаписан без подтверждения. "
            "Оригинал никогда не изменяется."
        )
        hint.setObjectName("Muted")
        hint.setWordWrap(True)
        layout.addWidget(hint)

        buttons = QDialogButtonBox()
        cancel = buttons.addButton("Отмена", QDialogButtonBox.ButtonRole.RejectRole)
        export = buttons.addButton("Экспортировать", QDialogButtonBox.ButtonRole.AcceptRole)
        export.setObjectName("Accent")
        cancel.clicked.connect(self.reject)
        export.clicked.connect(self._accept)
        layout.addWidget(buttons)
        self._format_changed()

    def _default_path(self, source_path: str | None) -> str:
        if source_path:
            source = Path(source_path)
            candidate = source.with_name(f"{source.stem}_dither.png")
            return str(candidate)
        pictures = Path.home() / "Pictures"
        base = pictures if pictures.is_dir() else Path.home()
        return str(base / "dither_result.png")

    def _browse(self) -> None:
        fmt, suffix = self._format.currentData()
        path, _ = QFileDialog.getSaveFileName(
            self,
            "Сохранить результат",
            self._path_edit.text(),
            f"{fmt} (*{suffix});;Все файлы (*.*)",
        )
        if path:
            if not Path(path).suffix:
                path += suffix
            self._path_edit.setText(path)
            self._sync_format_from_path()

    def _sync_format_from_path(self) -> None:
        suffix = Path(self._path_edit.text().strip()).suffix.lower()
        for index, (_fmt, fmt_suffix, _label) in enumerate(_FORMATS):
            if suffix in {fmt_suffix, ".jpeg" if fmt_suffix == ".jpg" else fmt_suffix, ".tiff" if fmt_suffix == ".tif" else fmt_suffix}:
                if index != self._format.currentIndex():
                    self._format.blockSignals(True)
                    self._format.setCurrentIndex(index)
                    self._format.blockSignals(False)
                    self._format_changed()
                return

    def _format_changed(self) -> None:
        fmt, suffix = self._format.currentData()
        current = Path(self._path_edit.text().strip())
        if current.suffix.lower() != suffix.lower():
            self._path_edit.setText(str(current.with_suffix(suffix)))
        self._quality.setEnabled(fmt in {"JPEG", "WEBP"})
        self._background.setEnabled(fmt in {"JPEG", "BMP"})

    def _accept(self) -> None:
        path = Path(self._path_edit.text().strip())
        if not path.name:
            QMessageBox.warning(self, "Экспорт", "Укажите путь к файлу.")
            return
        if not path.parent.is_dir():
            answer = QMessageBox.question(
                self,
                "Папка не существует",
                f"Папка «{path.parent}» не существует. Создать её?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            )
            if answer != QMessageBox.StandardButton.Yes:
                return
            try:
                path.parent.mkdir(parents=True, exist_ok=True)
            except OSError as exc:
                QMessageBox.critical(self, "Экспорт", f"Не удалось создать папку: {exc}")
                return
        if path.exists():
            answer = QMessageBox.question(
                self,
                "Файл существует",
                f"Файл «{path.name}» уже существует. Перезаписать?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            )
            if answer != QMessageBox.StandardButton.Yes:
                return
            self._overwrite = True
        fmt, _suffix = self._format.currentData()
        self._result = {
            "path": path,
            "format": fmt,
            "quality": int(self._quality.value()),
            "background": self._background.value,
            "overwrite": self._overwrite,
        }
        self.accept()

    def settings(self) -> dict | None:
        return self._result


class SavePresetDialog(QDialog):
    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setWindowTitle("Сохранить пресет")
        self.setMinimumWidth(420)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(18, 18, 18, 18)
        form = QFormLayout()
        self._name = QLineEdit()
        self._name.setPlaceholderText("Например: Мой газетный растр")
        self._description = QTextEdit()
        self._description.setPlaceholderText("Что делает пресет (необязательно)")
        self._description.setFixedHeight(80)
        form.addRow("Название", self._name)
        form.addRow("Описание", self._description)
        layout.addLayout(form)
        buttons = QDialogButtonBox()
        buttons.addButton("Отмена", QDialogButtonBox.ButtonRole.RejectRole).clicked.connect(self.reject)
        save = buttons.addButton("Сохранить", QDialogButtonBox.ButtonRole.AcceptRole)
        save.setObjectName("Accent")
        save.clicked.connect(self._accept)
        layout.addWidget(buttons)

    def _accept(self) -> None:
        if not self._name.text().strip():
            QMessageBox.warning(self, "Пресет", "Введите название.")
            return
        self.accept()

    def values(self) -> tuple[str, str]:
        return self._name.text().strip(), self._description.toPlainText().strip()


class AboutDialog(QDialog):
    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setWindowTitle(f"О программе {APP_NAME}")
        self.setMinimumWidth(480)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(22, 22, 22, 22)
        layout.setSpacing(10)
        title = QLabel(APP_NAME)
        title.setObjectName("EffectTitle")
        layout.addWidget(title)
        version = QLabel(f"Версия {__version__} · Windows · CPU")
        version.setObjectName("Muted")
        layout.addWidget(version)
        body = QLabel(
            "Профессиональная обработка изображений: дизеринг, растры, "
            "retro-графика и glitch-арт.\n\n"
            f"Ускорение: {acceleration_label()}.\n"
            "GPU не требуется. Оригинальные файлы не изменяются.\n\n"
            "Документация: docs/USER_GUIDE.md, docs/ALGORITHMS.md, "
            "PROJECT_STATUS.md."
        )
        body.setWordWrap(True)
        body.setObjectName("Muted")
        layout.addWidget(body)
        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Close)
        buttons.rejected.connect(self.reject)
        buttons.accepted.connect(self.accept)
        layout.addWidget(buttons)
