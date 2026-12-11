"""Modal dialogs: export, preset saving and about."""

from __future__ import annotations

from pathlib import Path

from PySide6.QtCore import QSettings, Qt
from PySide6.QtGui import QImage, QPixmap
from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QDoubleSpinBox,
    QFileDialog,
    QFormLayout,
    QFrame,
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
from ..core.batch import BatchOptions
from ..core.pipeline import Pipeline
from ..core.presets import BUILTIN_PRESETS, get_preset, load_user_presets
from ..version import APP_NAME, __version__
from .params_panel import ColorButton
from .i18n import localize_widget_tree, preset_name, tr
from .theme import COLORS

_FORMATS = (
    ("PNG", ".png", "PNG — без потерь, альфа, 8/16 бит"),
    ("JPEG", ".jpg", "JPEG — фото, без альфы, 8 бит"),
    ("TIFF", ".tif", "TIFF — для печати, 8/16 бит"),
    ("WEBP", ".webp", "WebP — компактный, альфа, 8 бит"),
    ("BMP", ".bmp", "BMP — без сжатия, без альфы"),
    ("SVG", ".svg", "SVG — вектор, без потерь при масштабе"),
)

_QUALITY_FORMATS = {"JPEG", "WEBP"}
_ALPHA_FORMATS = {"PNG", "WEBP", "SVG"}
_BIT_DEPTH_FORMATS = {"PNG", "TIFF"}
_EXIF_FORMATS = {"PNG", "JPEG", "TIFF"}

#: Методы векторизации: значение, подпись для интерфейса.
_VECTOR_METHODS = (
    ("region", "Контуры — области одинакового цвета"),
    ("pixel", "Пиксели — точные прямоугольники"),
    ("shape", "Фигуры — точки растра как круги"),
)


class ExportDialog(QDialog):
    """Professional export dialog: only options that apply to the format."""

    def __init__(
        self,
        image_size: tuple[int, int],
        source_path: str | None,
        parent: QWidget | None = None,
        *,
        format_hint: str | None = None,
        source_dpi: tuple[float, float] | None = None,
        has_alpha: bool = False,
        has_exif: bool = False,
        preview: QImage | None = None,
        settings: QSettings | None = None,
    ) -> None:
        super().__init__(parent)
        self.setWindowTitle("Экспорт")
        self.setModal(True)
        self.setMinimumWidth(640)
        self._image_size = image_size
        self._source_dpi = source_dpi
        self._has_alpha = bool(has_alpha)
        self._has_exif = bool(has_exif)
        self._overwrite = False
        self._result: dict | None = None
        self._settings = settings or QSettings("Mitra", "DitherStudio")
        self._ratio_guard = False

        layout = QVBoxLayout(self)
        layout.setContentsMargins(20, 18, 20, 18)
        layout.setSpacing(12)

        header = QHBoxLayout()
        header.setSpacing(14)
        titles = QVBoxLayout()
        titles.setSpacing(3)
        title = QLabel("Экспорт результата")
        title.setObjectName("EffectTitle")
        titles.addWidget(title)
        self._summary = QLabel("")
        self._summary.setObjectName("Muted")
        self._summary.setWordWrap(True)
        titles.addWidget(self._summary)
        header.addLayout(titles, 1)
        if preview is not None and not preview.isNull():
            thumb = QLabel()
            thumb.setFixedSize(168, 112)
            thumb.setAlignment(Qt.AlignmentFlag.AlignCenter)
            thumb.setStyleSheet(
                f"border: 1px solid {COLORS['line']}; border-radius: 4px; background: {COLORS['canvas']};"
            )
            thumb.setPixmap(
                QPixmap.fromImage(preview).scaled(
                    164,
                    108,
                    Qt.AspectRatioMode.KeepAspectRatio,
                    Qt.TransformationMode.SmoothTransformation,
                )
            )
            header.addWidget(thumb)
        layout.addLayout(header)

        # -- file ----------------------------------------------------------
        file_form = QFormLayout()
        file_form.setSpacing(9)
        path_row = QHBoxLayout()
        self._path_edit = QLineEdit(self._default_path(source_path))
        self._path_edit.editingFinished.connect(self._sync_format_from_path)
        browse = QPushButton("Обзор…")
        browse.clicked.connect(self._browse)
        path_row.addWidget(self._path_edit, 1)
        path_row.addWidget(browse)
        path_widget = QWidget()
        path_widget.setLayout(path_row)
        file_form.addRow("Файл", path_widget)
        self._format = QComboBox()
        for fmt, _suffix, label in _FORMATS:
            self._format.addItem(label, fmt)
        self._format.currentIndexChanged.connect(self._format_changed)
        file_form.addRow("Формат", self._format)
        layout.addLayout(file_form)

        # -- image ---------------------------------------------------------
        self._image_title = _section("Изображение")
        layout.addWidget(self._image_title)
        image_form = QFormLayout()
        image_form.setSpacing(9)
        self._resize_check = QCheckBox("Изменить размер при экспорте")
        self._resize_check.toggled.connect(self._resize_toggled)
        image_form.addRow("", self._resize_check)
        size_row = QHBoxLayout()
        self._width = QSpinBox()
        self._width.setRange(1, 30000)
        self._width.setValue(image_size[0])
        self._height = QSpinBox()
        self._height.setRange(1, 30000)
        self._height.setValue(image_size[1])
        self._width.valueChanged.connect(lambda value: self._dimension_changed(value, True))
        self._height.valueChanged.connect(lambda value: self._dimension_changed(value, False))
        size_row.addWidget(QLabel("Ш"))
        size_row.addWidget(self._width)
        size_row.addWidget(QLabel("× В"))
        size_row.addWidget(self._height)
        self._keep_ratio = QCheckBox("Пропорции")
        self._keep_ratio.setChecked(True)
        size_row.addWidget(self._keep_ratio)
        size_row.addStretch(1)
        size_widget = QWidget()
        size_widget.setLayout(size_row)
        image_form.addRow("Размер", size_widget)
        self._size_row = size_widget
        self._depth = QComboBox()
        self._depth.addItem("8 бит на канал", 8)
        self._depth.addItem("16 бит на канал", 16)
        self._depth.currentIndexChanged.connect(self._format_changed)
        image_form.addRow("Глубина", self._depth)
        layout.addLayout(image_form)
        self._image_form = image_form

        # -- colour --------------------------------------------------------
        layout.addWidget(_section("Цвет и печать"))
        colour_form = QFormLayout()
        colour_form.setSpacing(9)
        dpi_row = QHBoxLayout()
        self._dpi = QDoubleSpinBox()
        self._dpi.setRange(1, 2400)
        self._dpi.setDecimals(1)
        self._dpi.setValue(float(source_dpi[0]) if source_dpi else 72.0)
        self._dpi.setSuffix(" dpi")
        self._dpi.setFixedWidth(128)
        self._dpi_from_source = QCheckBox("Как в источнике")
        self._dpi_from_source.setChecked(bool(source_dpi))
        self._dpi_from_source.setEnabled(bool(source_dpi))
        self._dpi_from_source.toggled.connect(lambda on: self._dpi.setDisabled(on))
        self._dpi.setDisabled(bool(source_dpi))
        dpi_row.addWidget(self._dpi)
        dpi_row.addWidget(self._dpi_from_source)
        dpi_row.addStretch(1)
        dpi_widget = QWidget()
        dpi_widget.setLayout(dpi_row)
        colour_form.addRow("Разрешение", dpi_widget)
        self._profile = QComboBox()
        self._profile.addItem("sRGB — встроить профиль", "srgb")
        self._profile.addItem("Без профиля", "none")
        colour_form.addRow("Профиль", self._profile)
        layout.addLayout(colour_form)
        self._colour_form = colour_form

        # -- options -------------------------------------------------------
        layout.addWidget(_section("Сохранение"))
        options_form = QFormLayout()
        options_form.setSpacing(9)
        self._quality = QSpinBox()
        self._quality.setRange(1, 100)
        self._quality.setValue(95)
        self._quality.setFixedWidth(96)
        options_form.addRow("Качество", self._quality)
        self._png_compress = QSpinBox()
        self._png_compress.setRange(0, 9)
        self._png_compress.setValue(6)
        self._png_compress.setFixedWidth(96)
        options_form.addRow("Сжатие PNG", self._png_compress)
        self._alpha = QCheckBox("Сохранить прозрачность")
        self._alpha.setChecked(self._has_alpha)
        self._alpha.setEnabled(self._has_alpha)
        self._alpha.toggled.connect(self._update_summary)
        options_form.addRow("", self._alpha)
        self._background = ColorButton("#FFFFFF")
        options_form.addRow("Фон", self._background)
        self._exif = QCheckBox("Копировать EXIF (ориентация сбрасывается)")
        self._exif.setChecked(self._has_exif)
        self._exif.setEnabled(self._has_exif)
        options_form.addRow("", self._exif)
        self._open_folder = QCheckBox("Открыть папку после экспорта")
        options_form.addRow("", self._open_folder)
        layout.addLayout(options_form)
        self._options_form = options_form

        # -- vector (SVG only) --------------------------------------------
        self._vector_title = _section("Вектор")
        layout.addWidget(self._vector_title)
        vector_form = QFormLayout()
        vector_form.setSpacing(9)
        vector_form.setFieldGrowthPolicy(QFormLayout.FieldGrowthPolicy.FieldsStayAtSizeHint)
        self._svg_method = QComboBox()
        for value, label in _VECTOR_METHODS:
            self._svg_method.addItem(label, value)
        self._svg_method.setToolTip(
            "Контуры — компактные пути; пиксели — точная копия растра; фигуры — точки растра."
        )
        vector_form.addRow("Метод", self._svg_method)
        self._svg_simplify = QDoubleSpinBox()
        self._svg_simplify.setRange(0.0, 20.0)
        self._svg_simplify.setDecimals(1)
        self._svg_simplify.setSingleStep(0.1)
        self._svg_simplify.setValue(0.6)
        self._svg_simplify.setSuffix(" px")
        self._svg_simplify.setFixedWidth(110)
        vector_form.addRow("Упрощение", self._svg_simplify)
        self._svg_min_region = QSpinBox()
        self._svg_min_region.setRange(0, 64)
        self._svg_min_region.setValue(4)
        self._svg_min_region.setSuffix(" px")
        self._svg_min_region.setFixedWidth(110)
        vector_form.addRow("Мин. область", self._svg_min_region)
        self._svg_max_colors = QSpinBox()
        self._svg_max_colors.setRange(2, 256)
        self._svg_max_colors.setValue(24)
        self._svg_max_colors.setFixedWidth(110)
        vector_form.addRow("Цветов", self._svg_max_colors)
        self._svg_tolerance = QSpinBox()
        self._svg_tolerance.setRange(1, 64)
        self._svg_tolerance.setValue(1)
        self._svg_tolerance.setToolTip("Шаг квантования цвета (1 — точные цвета без объединения)")
        self._svg_tolerance.setFixedWidth(110)
        vector_form.addRow("Допуск цвета", self._svg_tolerance)
        self._svg_smooth = QSpinBox()
        self._svg_smooth.setRange(0, 3)
        self._svg_smooth.setValue(0)
        self._svg_smooth.setToolTip("Проходы сглаживания контуров по Чайкину (0 — выкл.)")
        self._svg_smooth.setFixedWidth(110)
        vector_form.addRow("Сглаживание контура", self._svg_smooth)
        layout.addLayout(vector_form)
        self._vector_form = vector_form
        self._svg_method.currentIndexChanged.connect(self._update_summary)
        self._svg_simplify.valueChanged.connect(self._update_summary)
        self._svg_min_region.valueChanged.connect(self._update_summary)
        self._svg_max_colors.valueChanged.connect(self._update_summary)
        self._svg_tolerance.valueChanged.connect(self._update_summary)
        self._svg_smooth.valueChanged.connect(self._update_summary)

        self._hint = QLabel("")
        self._hint.setObjectName("Muted")
        self._hint.setWordWrap(True)
        layout.addWidget(self._hint)

        buttons = QDialogButtonBox()
        cancel = buttons.addButton("Отмена", QDialogButtonBox.ButtonRole.RejectRole)
        export = buttons.addButton("Экспортировать", QDialogButtonBox.ButtonRole.AcceptRole)
        export.setObjectName("Accent")
        cancel.clicked.connect(self.reject)
        export.clicked.connect(self._accept)
        layout.addWidget(buttons)

        self._restore_settings(format_hint)
        self._format_changed()
        localize_widget_tree(self)

    # -- persistence -------------------------------------------------------
    def _restore_settings(self, format_hint: str | None) -> None:
        last_format = str(self._settings.value("export/format", ""))
        wanted = None
        for index, (fmt, suffix, _label) in enumerate(_FORMATS):
            if format_hint and suffix == format_hint:
                wanted = index
            elif last_format and fmt == last_format:
                wanted = index if wanted is None else wanted
        if wanted is not None:
            self._format.setCurrentIndex(wanted)
        try:
            self._quality.setValue(int(self._settings.value("export/quality", 95)))
            self._png_compress.setValue(int(self._settings.value("export/png_compress", 6)))
            self._depth.setCurrentIndex(
                max(0, self._depth.findData(int(self._settings.value("export/depth", 8))))
            )
            self._profile.setCurrentIndex(
                max(0, self._profile.findData(str(self._settings.value("export/profile", "srgb"))))
            )
        except (TypeError, ValueError):
            pass

    def _store_settings(self, fmt: str) -> None:
        self._settings.setValue("export/format", fmt)
        self._settings.setValue("export/quality", int(self._quality.value()))
        self._settings.setValue("export/png_compress", int(self._png_compress.value()))
        self._settings.setValue("export/depth", int(self._depth.currentData() or 8))
        self._settings.setValue("export/profile", str(self._profile.currentData() or "srgb"))

    # -- helpers -----------------------------------------------------------
    def _default_path(self, source_path: str | None) -> str:
        if source_path:
            source = Path(source_path)
            return str(source.with_name(f"{source.stem}_dither.png"))
        pictures = Path.home() / "Pictures"
        base = pictures if pictures.is_dir() else Path.home()
        return str(base / "dither_result.png")

    def _browse(self) -> None:
        fmt = str(self._format.currentData())
        suffix = self._suffix()
        path, _ = QFileDialog.getSaveFileName(
            self,
            tr("Сохранить результат"),
            self._path_edit.text(),
            f"{fmt} (*{suffix});;{tr('Все файлы (*.*)')}",
        )
        if path:
            if not Path(path).suffix:
                path += suffix
            self._path_edit.setText(path)
            self._sync_format_from_path()

    def _suffix(self) -> str:
        for _fmt, suffix, _label in _FORMATS:
            if _fmt == self._format.currentData():
                return suffix
        return ".png"

    def _sync_format_from_path(self) -> None:
        suffix = Path(self._path_edit.text().strip()).suffix.lower()
        aliases = {".jpeg": ".jpg", ".tiff": ".tif"}
        suffix = aliases.get(suffix, suffix)
        for index, (_fmt, fmt_suffix, _label) in enumerate(_FORMATS):
            if suffix == fmt_suffix and index != self._format.currentIndex():
                self._format.blockSignals(True)
                self._format.setCurrentIndex(index)
                self._format.blockSignals(False)
                self._format_changed()
                return

    def _format_changed(self) -> None:
        fmt = str(self._format.currentData())
        current = Path(self._path_edit.text().strip())
        if current.suffix.lower() != self._suffix():
            self._path_edit.setText(str(current.with_suffix(self._suffix())))
        is_quality = fmt in _QUALITY_FORMATS
        self._set_row(self._options_form, self._quality, is_quality)
        self._set_row(self._options_form, self._png_compress, fmt == "PNG")
        depth_ok = fmt in _BIT_DEPTH_FORMATS
        self._set_row(self._image_form, self._depth, depth_ok)
        if not depth_ok and self._depth.currentData() == 16:
            self._depth.setCurrentIndex(0)
        alpha_ok = fmt in _ALPHA_FORMATS and self._has_alpha
        self._set_row(self._options_form, self._alpha, fmt in _ALPHA_FORMATS)
        self._alpha.setEnabled(alpha_ok)
        if not alpha_ok:
            self._alpha.setChecked(False)
        background_visible = fmt in {"JPEG", "BMP"} or (
            fmt in _ALPHA_FORMATS and not self._alpha.isChecked()
        )
        self._set_row(self._options_form, self._background, background_visible)
        exif_ok = fmt in _EXIF_FORMATS
        self._set_row(self._options_form, self._exif, exif_ok)
        self._exif.setEnabled(exif_ok and self._has_exif)
        is_vector = fmt == "SVG"
        self._vector_title.setVisible(is_vector)
        for widget in (
            self._svg_method,
            self._svg_simplify,
            self._svg_min_region,
            self._svg_max_colors,
            self._svg_tolerance,
            self._svg_smooth,
        ):
            self._set_row(self._vector_form, widget, is_vector)
        self._set_row(self._options_form, self._quality, is_quality)
        self._set_row(self._options_form, self._png_compress, fmt == "PNG")
        self._profile.setEnabled(fmt != "BMP" and not is_vector)
        self._set_row(self._colour_form, self._profile, not is_vector)
        # Для вектора размер задаётся масштабом документа, а не растеризацией.
        self._image_title.setVisible(not is_vector)
        self._set_row(self._image_form, self._resize_check, not is_vector)
        self._set_row(self._image_form, self._size_row, not is_vector)
        if is_vector:
            # Вектор не пишется в 8/16 бит и не копирует EXIF: профиль и глубина не нужны.
            self._set_row(self._image_form, self._depth, False)
        self._update_summary()

    @staticmethod
    def _set_row(form: QFormLayout, widget: QWidget, visible: bool) -> None:
        try:
            form.setRowVisible(widget, bool(visible))
        except (AttributeError, TypeError):
            widget.setVisible(bool(visible))

    def _resize_toggled(self, enabled: bool) -> None:
        self._width.setEnabled(enabled)
        self._height.setEnabled(enabled)
        self._keep_ratio.setEnabled(enabled)
        self._update_summary()

    def _dimension_changed(self, value: int, is_width: bool) -> None:
        if not self._keep_ratio.isChecked() or self._ratio_guard:
            self._update_summary()
            return
        original_w, original_h = self._image_size
        self._ratio_guard = True
        if is_width:
            self._height.setValue(max(1, round(value * original_h / original_w)))
        else:
            self._width.setValue(max(1, round(value * original_w / original_h)))
        self._ratio_guard = False
        self._update_summary()

    def _output_size(self) -> tuple[int, int] | None:
        if not self._resize_check.isChecked():
            return None
        size = (int(self._width.value()), int(self._height.value()))
        return None if size == self._image_size else size

    def _update_summary(self) -> None:
        fmt = str(self._format.currentData())
        size = self._output_size() or self._image_size
        if fmt == "SVG":
            method = str(self._svg_method.currentData())
            label = dict(_VECTOR_METHODS).get(method, method)
            self._summary.setText(
                tr(
                    "Векторный документ: {width}×{height} px · {label} · "
                    "упрощение {simplify} px · до {colors} цветов",
                    width=size[0],
                    height=size[1],
                    label=label,
                    simplify=f"{self._svg_simplify.value():.1f}",
                    colors=int(self._svg_max_colors.value()),
                )
            )
            notes = [
                "SVG состоит из путей и фигур: масштабируется без потерь и годится для "
                "печати, трафарета и лазера.",
                "«Упрощение 0» даёт попиксельное совпадение с растром ценой размера файла.",
            ]
            if method == "shape":
                notes.append("Точки растра описываются кругами равной площади.")
            if not self._alpha.isChecked():
                notes.append("Фон будет залит выбранным цветом.")
            self._hint.setText(" ".join(notes))
            return
        depth = int(self._depth.currentData() or 8) if fmt in _BIT_DEPTH_FORMATS else 8
        channels = 4 if self._alpha.isChecked() and fmt in _ALPHA_FORMATS else 3
        megabytes = size[0] * size[1] * channels * (depth // 8) / (1024 * 1024)
        self._summary.setText(
            tr(
                "Полное разрешение: {width}×{height} px · {depth} бит · "
                "≈ {mb:.0f} МБ без сжатия",
                width=size[0],
                height=size[1],
                depth=depth,
                mb=megabytes,
            )
        )
        notes = []
        if depth == 16 and fmt == "TIFF":
            notes.append("TIFF 16 бит записывается без сжатия — файл будет крупным.")
        if depth == 16 and fmt == "PNG":
            notes.append("PNG 16 бит — без потерь, альфа поддерживается.")
        if fmt == "BMP":
            notes.append("BMP не хранит профиль и прозрачность.")
        if fmt == "WEBP":
            notes.append("WebP хранит ICC, но не DPI.")
        if self._has_exif and fmt in _EXIF_FORMATS:
            notes.append("EXIF копируется с ориентацией 1: пиксели уже повёрнуты.")
        self._hint.setText(" ".join(notes))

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
        fmt = str(self._format.currentData())
        size = self._output_size()
        if size is not None and size[0] * size[1] > 50_000_000:
            QMessageBox.warning(self, "Экспорт", "Размер больше 50 Мп — уменьшите изображение.")
            return
        dpi = None
        if self._dpi_from_source.isChecked() and self._source_dpi:
            dpi = (float(self._source_dpi[0]), float(self._source_dpi[1]))
        elif not self._dpi_from_source.isChecked():
            dpi = (float(self._dpi.value()), float(self._dpi.value()))
        vector = None
        if fmt == "SVG":
            vector = {
                "method": str(self._svg_method.currentData() or "region"),
                "simplify": float(self._svg_simplify.value()),
                "min_region": int(self._svg_min_region.value()),
                "max_colors": int(self._svg_max_colors.value()),
                "tolerance": int(self._svg_tolerance.value()),
                "smooth": int(self._svg_smooth.value()),
            }
        self._result = {
            "path": path,
            "format": fmt,
            "vector": vector,
            "quality": int(self._quality.value()),
            "background": self._background.value if not (
                fmt == "SVG" and self._alpha.isChecked()
            ) else None,
            "overwrite": self._overwrite,
            "bit_depth": int(self._depth.currentData() or 8) if fmt in _BIT_DEPTH_FORMATS else 8,
            "dpi": dpi,
            "icc_profile": str(self._profile.currentData() or "srgb") if fmt != "BMP" else None,
            "copy_exif": bool(self._exif.isChecked() and self._has_exif and fmt in _EXIF_FORMATS),
            "keep_alpha": bool(self._alpha.isChecked()),
            "output_size": size,
            "png_compress": int(self._png_compress.value()),
            "open_folder": bool(self._open_folder.isChecked()),
        }
        self._store_settings(fmt)
        self.accept()

    def settings(self) -> dict | None:
        return self._result


def _section(title: str) -> QWidget:
    frame = QFrame()
    frame.setObjectName("Divider")
    frame.setFixedHeight(1)
    label = QLabel(title)
    label.setObjectName("SectionLabel")
    wrapper = QWidget()
    layout = QVBoxLayout(wrapper)
    layout.setContentsMargins(0, 6, 0, 0)
    layout.setSpacing(4)
    layout.addWidget(label)
    layout.addWidget(frame)
    return wrapper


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
        localize_widget_tree(self)

    def _accept(self) -> None:
        if not self._name.text().strip():
            QMessageBox.warning(self, "Пресет", "Введите название.")
            return
        self.accept()

    def values(self) -> tuple[str, str]:
        return self._name.text().strip(), self._description.toPlainText().strip()


class BatchDialog(QDialog):
    def __init__(self, current_pipeline: Pipeline, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setWindowTitle("Пакетная обработка")
        self.setMinimumWidth(620)
        self._current_pipeline = current_pipeline.copy()
        self._result: dict | None = None

        layout = QVBoxLayout(self)
        layout.setContentsMargins(18, 18, 18, 18)
        layout.setSpacing(10)
        title = QLabel("Пакетная обработка папки")
        title.setObjectName("EffectTitle")
        layout.addWidget(title)
        info = QLabel(
            "Один pipeline применяется к каждому файлу. Файлы обрабатываются по "
            "одному, существующие результаты пропускаются без перезаписи."
        )
        info.setObjectName("Muted")
        info.setWordWrap(True)
        layout.addWidget(info)

        form = QFormLayout()
        form.setSpacing(9)

        source_row = QHBoxLayout()
        self._source = QLineEdit()
        self._source.setPlaceholderText("Папка или один файл")
        source_file = QPushButton("Файл…")
        source_file.clicked.connect(self._browse_source_file)
        source_folder = QPushButton("Папка…")
        source_folder.clicked.connect(self._browse_source_folder)
        source_row.addWidget(self._source, 1)
        source_row.addWidget(source_file)
        source_row.addWidget(source_folder)
        source_widget = QWidget()
        source_widget.setLayout(source_row)
        form.addRow("Источник", source_widget)

        output_row = QHBoxLayout()
        self._output = QLineEdit()
        self._output.setPlaceholderText("Куда сохранять результаты")
        output_browse = QPushButton("Обзор…")
        output_browse.clicked.connect(self._browse_output)
        output_row.addWidget(self._output, 1)
        output_row.addWidget(output_browse)
        output_widget = QWidget()
        output_widget.setLayout(output_row)
        form.addRow("Папка результата", output_widget)

        self._mode = QComboBox()
        self._mode.addItem("Текущий pipeline", None)
        for preset in BUILTIN_PRESETS + tuple(load_user_presets()):
            self._mode.addItem(f"{tr('Пресет:')} {preset_name(preset)}", preset.key)
        form.addRow("Обработка", self._mode)

        self._recursive = QCheckBox("Включая подпапки")
        form.addRow("", self._recursive)

        self._format = QComboBox()
        for fmt, label in (
            ("png", "PNG (альфа)"),
            ("jpg", "JPEG"),
            ("tiff", "TIFF"),
            ("webp", "WebP"),
            ("bmp", "BMP"),
        ):
            self._format.addItem(label, fmt)
        form.addRow("Формат", self._format)

        self._quality = QSpinBox()
        self._quality.setRange(1, 100)
        self._quality.setValue(95)
        form.addRow("Качество JPEG/WebP", self._quality)

        self._background = ColorButton("#FFFFFF")
        form.addRow("Фон для JPEG/BMP", self._background)

        self._template = QLineEdit("{stem}_dither")
        self._template.setToolTip("Доступно: {stem}, {name}, {ext}, {index}, {preset}")
        form.addRow("Шаблон имени", self._template)

        self._overwrite = QCheckBox("Перезаписывать существующие результаты")
        self._overwrite.setToolTip("По умолчанию существующие файлы пропускаются")
        form.addRow("", self._overwrite)

        self._report = QCheckBox("Записать CSV-отчёт рядом с результатами")
        self._report.setChecked(True)
        form.addRow("", self._report)

        layout.addLayout(form)
        hint = QLabel(
            "Источник не изменяется. Отчёт создаётся с уникальным именем "
            "(batch_report_ГГГГММДД_ЧЧММСС.csv)."
        )
        hint.setObjectName("Muted")
        hint.setWordWrap(True)
        layout.addWidget(hint)

        buttons = QDialogButtonBox()
        cancel = buttons.addButton("Отмена", QDialogButtonBox.ButtonRole.RejectRole)
        start = buttons.addButton("Запустить", QDialogButtonBox.ButtonRole.AcceptRole)
        start.setObjectName("Accent")
        cancel.clicked.connect(self.reject)
        start.clicked.connect(self._accept)
        layout.addWidget(buttons)
        localize_widget_tree(self)

    def _browse_source_file(self) -> None:
        path, _ = QFileDialog.getOpenFileName(
            self,
            "Изображение",
            str(Path.home()),
            tr("Изображения (*.png *.jpg *.jpeg *.tif *.tiff *.webp *.bmp);;Все файлы (*.*)"),
        )
        if path:
            self._source.setText(path)
            self._fill_default_output(Path(path))

    def _browse_source_folder(self) -> None:
        path = QFileDialog.getExistingDirectory(self, tr("Папка с изображениями"), str(Path.home()))
        if path:
            self._source.setText(path)
            self._fill_default_output(Path(path))

    def _fill_default_output(self, source: Path) -> None:
        if self._output.text().strip():
            return
        if source.is_dir():
            default = source.parent / f"{source.name}_dither"
        else:
            default = source.parent / "dither_out"
        self._output.setText(str(default))

    def _browse_output(self) -> None:
        path = QFileDialog.getExistingDirectory(self, "Папка результата", self._output.text() or str(Path.home()))
        if path:
            self._output.setText(path)

    def _accept(self) -> None:
        source = Path(self._source.text().strip())
        output = Path(self._output.text().strip())
        if not source.exists():
            QMessageBox.warning(self, "Пакетная обработка", "Источник не найден.")
            return
        if not self._output.text().strip():
            QMessageBox.warning(self, "Пакетная обработка", "Укажите папку результата.")
            return
        if not self._template.text().strip():
            QMessageBox.warning(self, "Пакетная обработка", "Шаблон имени пуст.")
            return
        preset_key = self._mode.currentData()
        try:
            pipeline = get_preset(preset_key).pipeline() if preset_key else self._current_pipeline.copy()
        except Exception as exc:
            QMessageBox.critical(self, "Пакетная обработка", f"Не удалось загрузить пресет: {exc}")
            return
        if pipeline.is_empty:
            QMessageBox.warning(
                self,
                "Пакетная обработка",
                "Текущий pipeline пуст. Добавьте эффект или выберите пресет.",
            )
            return
        options = BatchOptions(
            output_dir=output,
            fmt=self._format.currentData(),
            quality=self._quality.value(),
            background=self._background.value,
            template=self._template.text(),
            recursive=self._recursive.isChecked(),
            overwrite=self._overwrite.isChecked(),
        )
        try:
            options.validate()
        except Exception as exc:
            QMessageBox.warning(self, "Пакетная обработка", str(exc))
            return
        self._result = {
            "source": source,
            "pipeline": pipeline,
            "options": options,
            "preset_name": preset_key or "",
            "report": self._report.isChecked(),
        }
        self.accept()

    def settings(self) -> dict | None:
        return self._result


class AboutDialog(QDialog):
    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setWindowTitle(f"{tr('О программе')} {APP_NAME}")
        self.setMinimumWidth(480)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(22, 22, 22, 22)
        layout.setSpacing(10)
        title = QLabel(APP_NAME)
        title.setObjectName("EffectTitle")
        layout.addWidget(title)
        version = QLabel(tr("Версия {version} · Windows · CPU", version=__version__))
        version.setObjectName("Muted")
        layout.addWidget(version)
        body = QLabel(
            tr(
                "Профессиональная обработка изображений: дизеринг, растры, "
                "retro-графика и glitch-арт.\n\n"
                "Ускорение: {acceleration}.\n"
                "GPU не требуется. Оригинальные файлы не изменяются.\n\n"
                "Документация: docs/USER_GUIDE.md, docs/ALGORITHMS.md, "
                "PROJECT_STATUS.md.",
                acceleration=acceleration_label(),
            )
        )
        body.setWordWrap(True)
        body.setObjectName("Muted")
        layout.addWidget(body)
        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Close)
        buttons.rejected.connect(self.reject)
        buttons.accepted.connect(self.accept)
        layout.addWidget(buttons)
        localize_widget_tree(self)
