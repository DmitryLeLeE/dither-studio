"""Main application window."""

from __future__ import annotations

import time
from datetime import datetime
from pathlib import Path

from PySide6.QtCore import QSettings, QSize, Qt, QTimer, QUrl
from PySide6.QtGui import QAction, QActionGroup, QDesktopServices, QKeySequence
from PySide6.QtWidgets import (
    QApplication,
    QFileDialog,
    QHBoxLayout,
    QLabel,
    QMainWindow,
    QMessageBox,
    QProgressBar,
    QProgressDialog,
    QPushButton,
    QStackedWidget,
    QToolButton,
    QVBoxLayout,
    QWidget,
)

from ..core.accelerate import acceleration_label
from ..core.batch import BatchOptions
from ..core.errors import DitherStudioError, ParamError, PipelineError, ProjectError
from ..core.image import ImageData
from ..core.pipeline import Pipeline
from ..core.presets import get_preset, save_user_preset
from ..core.project import Project
from ..core.tint import Tint, tint_from_values
from .dialogs import AboutDialog, BatchDialog, ExportDialog, SavePresetDialog
from .icons import app_icon, make_icon
from .library import LibraryWidget
from .params_panel import ParamsPanel
from .pipeline_panel import PipelinePanel
from .preview import PreviewWidget, qimage_from_imagedata
from .sidebar import Sidebar
from .theme import COLORS, DEFAULT_THEME, THEMES, apply_theme
from .widgets import BrandMark, CanvasHost, IconRail, StageBar
from .worker import BatchManager, ExportManager, LoadManager, PreviewManager

_IMAGE_FILTER = "Изображения (*.png *.jpg *.jpeg *.tif *.tiff *.webp *.bmp);;Все файлы (*.*)"
_PROJECT_FILTER = "Проект Dither Studio (*.dstudio);;Все файлы (*.*)"
_PREVIEW_CHOICES = (1200, 1600, 2048)
# Full-resolution 100% view is a separate render.  Above this cap the preview
# stays scaled and the status bar says so; export is still full resolution.
_FULL_PREVIEW_MAX_PIXELS = 24_000_000


def _plural_steps(count: int) -> str:
    if count % 10 == 1 and count % 100 != 11:
        return "шаг"
    if 2 <= count % 10 <= 4 and not 12 <= count % 100 <= 14:
        return "шага"
    return "шагов"


class MainWindow(QMainWindow):
    def __init__(self, settings: QSettings | None = None) -> None:
        super().__init__()
        self.settings = settings or QSettings("Mitra", "DitherStudio")
        self._theme = str(self.settings.value("theme", DEFAULT_THEME))
        if self._theme not in THEMES:
            self._theme = DEFAULT_THEME
        self._page = str(self.settings.value("page", "params"))
        self._render_mode = str(self.settings.value("render_mode", "live"))
        if self._render_mode not in {"full", "live", "still"}:
            self._render_mode = "live"
        self._pending_preview = False
        app = QApplication.instance()
        if app is not None:
            apply_theme(app, self._theme)
        self.image: ImageData | None = None
        self.image_path: Path | None = None
        self.project_path: Path | None = None
        self.pipeline = Pipeline()
        self.tint = Tint()
        self.preview_max = int(self.settings.value("preview_max", 1600))
        if self.preview_max not in _PREVIEW_CHOICES:
            self.preview_max = 1600
        self._selected_uid: str | None = None
        self._undo: list[dict] = []
        self._redo: list[dict] = []
        self._last_edit_uid: str | None = None
        self._last_edit_time = 0.0
        self._dirty = False
        self._preview_scale = 1.0
        self._preview_is_full = False
        self._preview_limited = False
        self._full_requested = False
        self._export_dialog: QProgressDialog | None = None
        self._export_cancelled = False
        self._exporting = False
        self._loading_progress = False
        self._loading_project = False

        self.preview_manager = PreviewManager(self)
        self.export_manager = ExportManager(self)
        self.load_manager = LoadManager(self)
        self.batch_manager = BatchManager(self)
        self._batch_progress: QProgressDialog | None = None
        self._batch_report_path: Path | None = None
        self._batch_overwrite_report = False
        self._batching = False
        self._batch_cancelled = False

        self._build_ui()
        self._build_actions()
        self._build_menus()
        self._build_header()
        self._connect()
        self._restore_window()
        self.set_page(self._page)
        self.sidebar.set_theme(self._theme)
        self.stage_bar.set_mode(self._render_mode)
        self._update_actions()
        self._update_title()
        self._update_zoom_label()
        self.setAcceptDrops(True)

    # ------------------------------------------------------------------ UI
    def _build_ui(self) -> None:
        self.setWindowTitle("Dither Studio")
        self.setWindowIcon(app_icon())
        self.resize(1500, 940)

        root = QWidget()
        root.setObjectName("AppRoot")
        self._outer = QVBoxLayout(root)
        self._outer.setContentsMargins(0, 0, 0, 0)
        self._outer.setSpacing(0)

        body = QWidget()
        body_layout = QHBoxLayout(body)
        body_layout.setContentsMargins(0, 0, 0, 0)
        body_layout.setSpacing(0)

        self.rail = IconRail()
        self.rail.add_page("params", "sliders", "Параметры выбранного эффекта")
        self.rail.add_page("library", "grid", "Библиотека эффектов")
        self.rail.add_page("pipeline", "layers", "Pipeline: порядок эффектов")
        self.rail.add_separator()
        self.rail.pageChanged.connect(self.set_page)
        body_layout.addWidget(self.rail)

        self.params_panel = ParamsPanel()
        self.library = LibraryWidget()
        self.pipeline_panel = PipelinePanel()
        self._pages = {"params": 0, "library": 1, "pipeline": 2}
        self._stack = QStackedWidget()
        self._stack.setObjectName("Inspector")
        self._stack.setFixedWidth(322)
        for widget in (self.params_panel, self.library, self.pipeline_panel):
            self._stack.addWidget(widget)
        body_layout.addWidget(self._stack)

        self.preview = PreviewWidget()
        self.stage_bar = StageBar(self._render_mode)
        self.canvas_host = CanvasHost(self.preview, self.stage_bar)
        body_layout.addWidget(self.canvas_host, 1)

        self.sidebar = Sidebar()
        body_layout.addWidget(self.sidebar)

        self._outer.addWidget(body, 1)
        self.setCentralWidget(root)

        self.status = self.statusBar()
        self._status_image = QLabel("Нет изображения")
        self._status_zoom = QLabel("—")
        self._status_zoom.setMinimumWidth(64)
        self._status_zoom.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        self._status_backend = QLabel(acceleration_label())
        self._status_backend.setObjectName("Muted")
        self._status_backend.setMinimumWidth(90)
        self._status_backend.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        self._progress = QProgressBar()
        self._progress.setFixedWidth(170)
        self._progress.setRange(0, 100)
        self._progress.hide()
        self.status.addWidget(self._status_image, 1)
        self.status.addPermanentWidget(self._progress)
        self.status.addPermanentWidget(self._status_zoom)
        self.status.addPermanentWidget(self._status_backend)

    def _build_header(self) -> None:
        header = QWidget()
        header.setObjectName("Header")
        header.setFixedHeight(54)
        layout = QHBoxLayout(header)
        layout.setContentsMargins(14, 0, 14, 0)
        layout.setSpacing(10)

        layout.addWidget(BrandMark(26))
        word = QLabel("Dither Studio")
        word.setObjectName("BrandWord")
        layout.addWidget(word)
        layout.addSpacing(10)

        doc = QVBoxLayout()
        doc.setSpacing(0)
        doc.setContentsMargins(0, 0, 0, 0)
        self._doc_title = QLabel("без изображения")
        self._doc_title.setStyleSheet("font-weight: 600;")
        self._doc_dims = QLabel("откройте файл или перетащите его в окно")
        self._doc_dims.setObjectName("Faint")
        self._doc_dims.setStyleSheet("font-size: 8pt;")
        doc.addWidget(self._doc_title)
        doc.addWidget(self._doc_dims)
        layout.addLayout(doc, 1)

        for action, text in ((self.act_open, "Открыть"),):
            button = QToolButton()
            button.setDefaultAction(action)
            button.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonTextBesideIcon)
            button.setIconSize(QSize(16, 16))
            button.setFixedHeight(34)
            button.setToolTip(action.toolTip())
            if not text:
                button.setText("")
            layout.addWidget(button)

        export = QPushButton("Экспорт")
        export.setObjectName("Accent")
        export.setIcon(make_icon("export", COLORS["on_accent"], 48))
        export.setIconSize(QSize(15, 15))
        export.setFixedHeight(34)
        export.setMinimumWidth(124)
        export.clicked.connect(self.act_export.trigger)
        self._header_export = export
        layout.addWidget(export)

        batch = QToolButton()
        batch.setDefaultAction(self.act_batch)
        batch.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonIconOnly)
        batch.setIconSize(QSize(17, 17))
        batch.setFixedSize(34, 34)
        layout.addWidget(batch)

        self._outer.insertWidget(0, header)

    def set_page(self, key: str) -> None:
        index = self._pages.get(key)
        if index is None:
            return
        self._page = key
        self.settings.setValue("page", key)
        self._stack.setCurrentIndex(index)
        self.rail.set_current(key)
        if key == "library":
            self.library.focus_effects()

    def set_theme(self, name: str) -> None:
        if name not in THEMES:
            name = DEFAULT_THEME
        self._theme = name
        self.settings.setValue("theme", name)
        app = QApplication.instance()
        if app is not None:
            apply_theme(app, name)
        self.sidebar.set_theme(name)
        self.rail.refresh_icons()
        self.library.refresh_icons()
        self.pipeline_panel.refresh_icons()
        self.params_panel.refresh_theme()
        self.stage_bar.refresh_icons()
        self.sidebar.refresh_icons()
        self.preview.refresh_theme()
        self._header_export.setIcon(make_icon("export", COLORS["on_accent"], 48))
        self._apply_action_icons()
        self.update()

    def set_tint(self, values: dict) -> None:
        try:
            tint = tint_from_values(values)
        except (ParamError, ValueError) as exc:
            self.status.showMessage(f"Тон: {exc}", 5000)
            self.sidebar.set_tint(self.tint)
            return
        if tint == self.tint:
            return
        self.tint = tint
        self._dirty = True
        self._update_title()
        self._request_auto()

    def set_render_mode(self, key: str) -> None:
        if key not in {"full", "live", "still"}:
            key = "live"
        self._render_mode = key
        self.settings.setValue("render_mode", key)
        self.stage_bar.set_mode(key)
        if key == "still":
            self.status.showMessage("STILL: превью обновится по отпусканию слайдера", 5000)
            return
        self._pending_preview = False
        if key == "full":
            self.request_full_preview()
        else:
            self.request_preview()

    def _apply_action_icons(self) -> None:
        for action, name in self._action_icons.items():
            action.setIcon(make_icon(name, COLORS["text"], 48))


    def _build_actions(self) -> None:
        self.act_open = self._action("Открыть…", "open", "Ctrl+O", self.open_image, "Открыть изображение")
        self.act_new = self._action("Новый проект", "add", "Ctrl+N", self.new_project)
        self.act_open_project = self._action("Открыть проект…", "preset", "Ctrl+Shift+O", self.open_project)
        self.act_save = self._action("Сохранить проект", "save", "Ctrl+S", self.save_project)
        self.act_save_as = self._action("Сохранить проект как…", "save", "Ctrl+Shift+S", self.save_project_as)
        self.act_export = self._action("Экспорт…", "export", "Ctrl+E", self.export_result, "Экспорт в полном разрешении")
        self.act_batch = self._action("Пакетная обработка…", "preset", "Ctrl+B", self.batch_process, "Обработать папку целиком")
        self.act_save_preset = self._action("Сохранить пресет…", "preset", "", self.save_preset)
        self.act_quit = self._action("Выход", "close", "Ctrl+Q", self.close)
        self.act_undo = self._action("Отменить", "undo", "Ctrl+Z", self.undo)
        self.act_redo = self._action("Повторить", "redo", "Ctrl+Y", self.redo)
        self.act_remove = self._action("Удалить шаг", "remove", "Delete", self.remove_selected)
        self.act_duplicate = self._action("Дублировать шаг", "duplicate", "Ctrl+D", self.duplicate_selected)
        self.act_reset = self._action(
            "Сбросить параметры", "reset", "", lambda: self.reset_params()
        )
        self.act_fit = self._action("Вписать", "fit", "F", self.preview.fit)
        self.act_actual = self._action("1:1", "actual", "1", self.preview.actual_size)
        self.act_zoom_in = self._action("Увеличить", "add", "Ctrl++", self.preview.zoom_in)
        self.act_zoom_out = self._action("Уменьшить", "remove", "Ctrl+-", self.preview.zoom_out)
        self.act_compare = self._action("Сравнить", "compare", "C", self.toggle_compare, checkable=True)
        self.act_compare.setToolTip("Показать оригинал слева от разделителя")
        self.act_about = self._action("О программе", "info", "", self.show_about)
        self.act_guide = self._action("Руководство пользователя", "open", "F1", self.open_guide)

        self._quality_group = QActionGroup(self)
        self._quality_actions: dict[int, QAction] = {}
        for value in _PREVIEW_CHOICES:
            action = QAction(f"Превью {value} px", self)
            action.setCheckable(True)
            action.setChecked(value == self.preview_max)
            action.triggered.connect(lambda checked=False, size=value: self.set_preview_quality(size))
            self._quality_group.addAction(action)
            self._quality_actions[value] = action

    def _build_menus(self) -> None:
        bar = self.menuBar()
        file_menu = bar.addMenu("Файл")
        file_menu.addAction(self.act_new)
        file_menu.addAction(self.act_open)
        self.recent_menu = file_menu.addMenu("Открыть недавние")
        file_menu.addAction(self.act_open_project)
        file_menu.addSeparator()
        file_menu.addAction(self.act_save)
        file_menu.addAction(self.act_save_as)
        file_menu.addAction(self.act_save_preset)
        file_menu.addSeparator()
        file_menu.addAction(self.act_export)
        file_menu.addAction(self.act_batch)
        file_menu.addSeparator()
        file_menu.addAction(self.act_quit)

        edit_menu = bar.addMenu("Правка")
        edit_menu.addAction(self.act_undo)
        edit_menu.addAction(self.act_redo)
        edit_menu.addSeparator()
        edit_menu.addAction(self.act_duplicate)
        edit_menu.addAction(self.act_remove)
        edit_menu.addAction(self.act_reset)

        view_menu = bar.addMenu("Вид")
        view_menu.addAction(self.act_fit)
        view_menu.addAction(self.act_actual)
        view_menu.addAction(self.act_zoom_in)
        view_menu.addAction(self.act_zoom_out)
        view_menu.addSeparator()
        view_menu.addAction(self.act_compare)
        quality_menu = view_menu.addMenu("Качество превью")
        for value in _PREVIEW_CHOICES:
            quality_menu.addAction(self._quality_actions[value])

        help_menu = bar.addMenu("Справка")
        help_menu.addAction(self.act_guide)
        help_menu.addAction(self.act_about)
        self._rebuild_recent_menu()

    def _action(
        self,
        text: str,
        icon_name: str,
        shortcut: str,
        slot,
        tooltip: str | None = None,
        *,
        checkable: bool = False,
    ) -> QAction:
        action = QAction(make_icon(icon_name, COLORS["text"], 48), text, self)
        if not hasattr(self, "_action_icons"):
            self._action_icons: dict[QAction, str] = {}
        self._action_icons[action] = icon_name
        if shortcut:
            action.setShortcut(QKeySequence(shortcut))
        action.setCheckable(checkable)
        if slot is not None:
            action.triggered.connect(slot)
        action.setToolTip(tooltip or text)
        action.setStatusTip(tooltip or text)
        return action

    def _connect(self) -> None:
        self.library.effectActivated.connect(self.add_effect)
        self.sidebar.presets.presetActivated.connect(self.apply_preset)
        self.sidebar.presets.saveRequested.connect(self.save_preset)
        self.sidebar.importRequested.connect(self.open_image)
        self.sidebar.exportRequested.connect(self.export_result)
        self.sidebar.batchRequested.connect(self.batch_process)
        self.sidebar.themeChanged.connect(self.set_theme)
        self.sidebar.themeResetRequested.connect(lambda: self.set_theme(DEFAULT_THEME))
        self.sidebar.resetAllRequested.connect(self.reset_all)
        self.sidebar.tintChanged.connect(self.set_tint)
        self.stage_bar.modeChanged.connect(self.set_render_mode)
        self.stage_bar.zoomInClicked.connect(self.preview.zoom_in)
        self.stage_bar.zoomOutClicked.connect(self.preview.zoom_out)
        self.stage_bar.fitClicked.connect(self.preview.fit)
        self.stage_bar.undoClicked.connect(self.undo)
        self.stage_bar.redoClicked.connect(self.redo)
        self.pipeline_panel.stepSelected.connect(self.select_step)
        self.pipeline_panel.enabledChanged.connect(self.set_step_enabled)
        self.pipeline_panel.removeRequested.connect(self.remove_step)
        self.pipeline_panel.duplicateRequested.connect(self.duplicate_step)
        self.pipeline_panel.moveRequested.connect(self.move_step)
        self.pipeline_panel.addRequested.connect(self.add_effect)
        self.pipeline_panel.orderChanged.connect(self.reorder_steps)
        self.params_panel.paramsChanged.connect(self.params_changed)
        self.params_panel.resetRequested.connect(self.reset_params)
        self.params_panel.resetGroupRequested.connect(self.reset_param_group)
        self.params_panel.committed.connect(self._preview_committed)
        self.preview.zoomChanged.connect(self._on_zoom_changed)
        self.preview_manager.finished.connect(self._preview_ready)
        self.preview_manager.failed.connect(self._preview_failed)
        self.preview_manager.progress.connect(self._show_progress)
        self.export_manager.finished.connect(self._export_finished)
        self.export_manager.failed.connect(self._export_failed)
        self.export_manager.progress.connect(self._show_export_progress)
        self.batch_manager.finished.connect(self._batch_finished)
        self.batch_manager.failed.connect(self._batch_failed)
        self.batch_manager.progress.connect(self._batch_update_progress)
        self.load_manager.loaded.connect(self._image_loaded)
        self.load_manager.failed.connect(self._image_failed)

    # ------------------------------------------------------------- window
    def _restore_window(self) -> None:
        geometry = self.settings.value("geometry")
        if geometry is not None:
            self.restoreGeometry(geometry)

    def _save_window(self) -> None:
        self.settings.setValue("geometry", self.saveGeometry())
        self.settings.setValue("preview_max", self.preview_max)
        self.settings.setValue("theme", self._theme)
        self.settings.setValue("page", self._page)
        self.settings.setValue("render_mode", self._render_mode)

    # -------------------------------------------------------------- image
    def open_image(self) -> None:
        path, _ = QFileDialog.getOpenFileName(self, "Открыть изображение", self._start_dir(), _IMAGE_FILTER)
        if path:
            self.open_image_path(path)

    def open_image_path(self, path: str | Path) -> None:
        path = Path(path)
        if path.suffix.lower() == ".dstudio":
            self.open_project_path(path)
            return
        self._load_image(path)

    def _load_image(self, path: Path, *, project_clean: bool = False) -> None:
        if not path.is_file():
            QMessageBox.warning(self, "Открыть", f"Файл не найден:\n{path}")
            return
        self.preview_manager.cancel()
        self.preview.clear()
        self.image = None
        self.image_path = None
        self._preview_is_full = False
        self._preview_limited = False
        self._loading_project = project_clean
        if not project_clean:
            # Opening a different image starts a new unsaved project; this
            # prevents Save from silently overwriting the previous .dstudio.
            self.project_path = None
        self._status_image.setText(f"Загрузка {path.name}…")
        self._show_busy()
        self.load_manager.load(path)

    def _image_loaded(self, generation: int, image: ImageData) -> None:
        self.image = image
        self.image_path = Path(image.source_path) if image.source_path else None
        self._hide_busy()
        self._status_image.setText(
            f"{image.width}×{image.height} · {self.image_path.name if self.image_path else 'изображение'}"
        )
        if self._loading_project:
            self._dirty = False
            self._loading_project = False
        else:
            self._dirty = not self.pipeline.is_empty
        self._add_recent(self.image_path)
        self._update_title()
        self._update_actions()
        self.request_preview()

    def _image_failed(self, generation: int, message: str) -> None:
        self._hide_busy()
        self._loading_project = False
        self._status_image.setText("Нет изображения")
        self._update_title()
        QMessageBox.critical(self, "Ошибка загрузки", message)

    # ------------------------------------------------------------- project
    def new_project(self) -> None:
        if not self._maybe_save():
            return
        self.pipeline = Pipeline()
        self.tint = Tint()
        if hasattr(self, "sidebar"):
            self.sidebar.set_tint(self.tint)
        self._selected_uid = None
        self._undo.clear()
        self._redo.clear()
        self.preview_manager.cancel()
        self.image = None
        self.image_path = None
        self.project_path = None
        self.preview.clear()
        self._preview_is_full = False
        self._preview_limited = False
        self.preview_panel_refresh()
        self._dirty = False
        self._update_title()
        self._update_actions()
        self._status_image.setText("Нет изображения")

    def open_project(self) -> None:
        path, _ = QFileDialog.getOpenFileName(self, "Открыть проект", self._start_dir(), _PROJECT_FILTER)
        if path:
            self.open_project_path(path)

    def open_project_path(self, path: str | Path) -> None:
        if not self._maybe_save():
            return
        path = Path(path)
        try:
            project = Project.load(path)
        except ProjectError as exc:
            QMessageBox.critical(self, "Проект", str(exc))
            return
        self.pipeline = project.pipeline
        self.project_path = path
        self.tint = project.tint
        self.sidebar.set_tint(self.tint)
        self._selected_uid = self.pipeline[0].uid if len(self.pipeline) else None
        self._undo.clear()
        self._redo.clear()
        self.preview_max = project.preview_max if project.preview_max in _PREVIEW_CHOICES else self.preview_max
        self._sync_quality_actions()
        self.preview_panel_refresh()
        self._dirty = False
        self._update_title()
        self._update_actions()
        image_path = Path(project.image_path) if project.image_path else None
        if image_path is not None and image_path.is_file():
            self._load_image(image_path, project_clean=True)
        else:
            self.image = None
            self.image_path = None
            self.preview.clear()
            self._status_image.setText("Проект загружен без изображения")
            if project.image_path:
                answer = QMessageBox.question(
                    self,
                    "Изображение не найдено",
                    f"Не найден файл:\n{project.image_path}\n\nВыбрать изображение вручную?",
                    QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
                )
                if answer == QMessageBox.StandardButton.Yes:
                    image_path, _ = QFileDialog.getOpenFileName(self, "Выбрать изображение", self._start_dir(), _IMAGE_FILTER)
                    if image_path:
                        self._dirty = True
                        self._load_image(Path(image_path))
        self._add_recent(path)

    def save_project(self) -> bool:
        if self.project_path is None:
            return self.save_project_as()
        try:
            project = Project(
                pipeline=self.pipeline,
                image_path=str(self.image_path) if self.image_path else None,
                preview_max=self.preview_max,
                tint=self.tint,
            )
            project.save(self.project_path, overwrite=True)
        except (ProjectError, DitherStudioError) as exc:
            QMessageBox.critical(self, "Сохранение проекта", str(exc))
            return False
        self._dirty = False
        self._update_title()
        self.status.showMessage(f"Проект сохранён: {self.project_path.name}", 4000)
        return True

    def save_project_as(self) -> bool:
        default = (
            str(self.project_path)
            if self.project_path
            else str((self.image_path.with_suffix(".dstudio")) if self.image_path else Path.home() / "untitled.dstudio")
        )
        path, _ = QFileDialog.getSaveFileName(self, "Сохранить проект", default, _PROJECT_FILTER)
        if not path:
            return False
        project_path = Path(path)
        if project_path.suffix.lower() != ".dstudio":
            project_path = project_path.with_suffix(".dstudio")
        if project_path.exists():
            answer = QMessageBox.question(
                self,
                "Перезаписать проект",
                f"Файл «{project_path.name}» существует. Перезаписать?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            )
            if answer != QMessageBox.StandardButton.Yes:
                return False
        self.project_path = project_path
        return self.save_project()

    def _maybe_save(self) -> bool:
        if not self._dirty or self.pipeline.is_empty:
            return True
        answer = QMessageBox.question(
            self,
            "Несохранённые изменения",
            "В проекте есть несохранённые изменения. Сохранить?",
            QMessageBox.StandardButton.Save
            | QMessageBox.StandardButton.Discard
            | QMessageBox.StandardButton.Cancel,
        )
        if answer == QMessageBox.StandardButton.Save:
            return self.save_project()
        if answer == QMessageBox.StandardButton.Cancel:
            return False
        return True

    # ------------------------------------------------------------- pipeline
    def preview_panel_refresh(self) -> None:
        self.pipeline_panel.set_pipeline(self.pipeline, self._selected_uid)
        self._select_step(self._selected_uid)

    def select_step(self, uid: str | None) -> None:
        self._select_step(uid)

    def _select_step(self, uid: str | None) -> None:
        self._selected_uid = uid
        if uid is not None:
            try:
                step = self.pipeline.get(uid)
            except PipelineError:
                step = None
        else:
            step = None
        self.pipeline_panel.select_step(uid if step is not None else None)
        self.params_panel.set_step(step)
        self._update_actions()

    def add_effect(self, type_id: str) -> None:
        self._snapshot()
        try:
            index = None
            if self._selected_uid:
                index = self.pipeline.index_of(self._selected_uid) + 1
            step = self.pipeline.add(type_id, index=index)
        except (PipelineError, ParamError) as exc:
            QMessageBox.warning(self, "Эффект", str(exc))
            return
        self._selected_uid = step.uid
        self._last_edit_uid = None
        self._dirty = True
        self.preview_panel_refresh()
        self.request_preview()
        self._update_title()

    def remove_step(self, uid: str) -> None:
        try:
            index = self.pipeline.index_of(uid)
        except PipelineError:
            return
        self._snapshot()
        self.pipeline.remove(uid)
        if self.pipeline:
            self._selected_uid = self.pipeline[min(index, len(self.pipeline) - 1)].uid
        else:
            self._selected_uid = None
        self._dirty = True
        self.preview_panel_refresh()
        self.request_preview()
        self._update_title()

    def remove_selected(self) -> None:
        if self._selected_uid:
            self.remove_step(self._selected_uid)

    def duplicate_step(self, uid: str) -> None:
        self._snapshot()
        try:
            step = self.pipeline.duplicate(uid)
        except PipelineError:
            return
        self._selected_uid = step.uid
        self._dirty = True
        self.preview_panel_refresh()
        self.request_preview()
        self._update_title()

    def duplicate_selected(self) -> None:
        if self._selected_uid:
            self.duplicate_step(self._selected_uid)

    def move_step(self, uid: str, delta: int) -> None:
        try:
            index = self.pipeline.index_of(uid)
        except PipelineError:
            return
        target = index + delta
        if target < 0 or target >= len(self.pipeline):
            return
        self._snapshot()
        self.pipeline.move(uid, target)
        self._selected_uid = uid
        self._dirty = True
        self.preview_panel_refresh()
        self.request_preview()
        self._update_title()

    def reorder_steps(self, uids: list) -> None:
        try:
            ordered = [self.pipeline.get(uid) for uid in uids]
        except PipelineError:
            self.pipeline_panel.set_pipeline(self.pipeline, self._selected_uid)
            return
        if [step.uid for step in ordered] == [step.uid for step in self.pipeline]:
            return
        self._snapshot()
        self.pipeline.steps = ordered
        self._dirty = True
        self.preview_panel_refresh()
        self.request_preview()
        self._update_title()

    def set_step_enabled(self, uid: str, enabled: bool) -> None:
        if uid is None:
            return
        self._snapshot()
        self.pipeline.set_enabled(uid, enabled)
        self._dirty = True
        self.request_preview()
        self._update_title()

    def params_changed(self, values: dict) -> None:
        uid = self._selected_uid
        if uid is None:
            return
        self._snapshot(coalesce=True, uid=uid)
        try:
            self.pipeline.set_params(uid, values)
        except ParamError as exc:
            self.status.showMessage(str(exc), 5000)
            self.params_panel.refresh_values()
            return
        self._dirty = True
        self._update_title()
        self._request_auto()

    def _request_auto(self) -> None:
        """Render according to FULL / LIVE / STILL."""

        if self.image is None:
            return
        if self._render_mode == "still":
            self._pending_preview = True
            self.status.showMessage(
                "STILL: отпустите слайдер или нажмите Enter, чтобы пересчитать", 6000
            )
            return
        if self._render_mode == "full":
            self.request_full_preview()
            return
        self.request_preview()

    def _preview_committed(self) -> None:
        if self._render_mode == "still" and self._pending_preview:
            self._pending_preview = False
            self.request_preview()
        elif self._render_mode == "full":
            self.request_full_preview()

    def reset_params(self, keys: list[str] | None = None) -> None:
        uid = self._selected_uid
        if uid is None:
            return
        try:
            step = self.pipeline.get(uid)
        except PipelineError:
            return
        from ..core.effects import get_effect

        effect = get_effect(step.effect)
        defaults = effect.normalize(None)
        if keys:
            defaults = {key: defaults[key] for key in keys if key in defaults}
        self._snapshot()
        values = dict(step.params)
        values.update(defaults)
        try:
            self.pipeline.set_params(uid, values)
        except ParamError as exc:
            self.status.showMessage(str(exc), 5000)
            return
        self._dirty = True
        self.params_panel.refresh_values()
        self._request_auto()
        self._update_title()

    def reset_param_group(self, keys: list[str]) -> None:
        self.reset_params(keys)

    def reset_all(self) -> None:
        answer = QMessageBox.question(
            self,
            "Сбросить всё",
            "Вернуть оформление по умолчанию и сбросить параметры всех шагов pipeline?",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
        )
        if answer != QMessageBox.StandardButton.Yes:
            return
        self.set_theme(DEFAULT_THEME)
        self.tint = Tint()
        self.sidebar.set_tint(self.tint)
        from ..core.effects import get_effect

        changed = False
        for step in self.pipeline:
            effect = get_effect(step.effect)
            defaults = effect.normalize(None)
            if dict(step.params) != defaults:
                try:
                    self.pipeline.set_params(step.uid, defaults)
                except (PipelineError, ParamError) as exc:
                    self.status.showMessage(str(exc), 5000)
                    continue
                changed = True
        if changed:
            self._snapshot()
            self._dirty = True
            self.preview_panel_refresh()
            self._request_auto()
            self._update_title()
        self.status.showMessage("Оформление и параметры сброшены", 4000)

    def apply_preset(self, key: str) -> None:
        try:
            preset = get_preset(key)
            pipeline = preset.pipeline()
        except (KeyError, PipelineError, ParamError) as exc:
            QMessageBox.warning(self, "Пресет", str(exc))
            return
        self._snapshot()
        self.pipeline = pipeline
        self._selected_uid = self.pipeline[0].uid if len(self.pipeline) else None
        self._dirty = True
        self.preview_panel_refresh()
        self.request_preview()
        self._update_title()
        self.status.showMessage(f"Применён пресет: {preset.name}", 4000)

    def save_preset(self) -> None:
        if self.pipeline.is_empty:
            QMessageBox.information(self, "Пресет", "Pipeline пуст — нечего сохранять.")
            return
        dialog = SavePresetDialog(self)
        if dialog.exec() != SavePresetDialog.DialogCode.Accepted:
            return
        name, description = dialog.values()
        try:
            save_user_preset(name, self.pipeline, description=description)
        except FileExistsError:
            answer = QMessageBox.question(
                self,
                "Пресет существует",
                f"Пресет «{name}» уже существует. Перезаписать?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            )
            if answer != QMessageBox.StandardButton.Yes:
                return
            save_user_preset(name, self.pipeline, description=description, overwrite=True)
        except (OSError, ValueError) as exc:
            QMessageBox.critical(self, "Пресет", f"Не удалось сохранить пресет: {exc}")
            return
        self.sidebar.presets.refresh()
        self.status.showMessage(f"Пресет «{name}» сохранён", 4000)

    # ------------------------------------------------------------- history
    def _snapshot(self, *, coalesce: bool = False, uid: str | None = None) -> None:
        now = time.monotonic()
        if coalesce and uid is not None and uid == self._last_edit_uid and now - self._last_edit_time < 0.8:
            self._last_edit_time = now
            return
        self._undo.append({"pipeline": self.pipeline.to_dict(), "selected": self._selected_uid})
        if len(self._undo) > 80:
            self._undo.pop(0)
        self._redo.clear()
        self._last_edit_uid = uid
        self._last_edit_time = now
        self._update_actions()

    def undo(self) -> None:
        if not self._undo:
            return
        self._redo.append({"pipeline": self.pipeline.to_dict(), "selected": self._selected_uid})
        state = self._undo.pop()
        self._restore_state(state)
        self._last_edit_uid = None

    def redo(self) -> None:
        if not self._redo:
            return
        self._undo.append({"pipeline": self.pipeline.to_dict(), "selected": self._selected_uid})
        state = self._redo.pop()
        self._restore_state(state)
        self._last_edit_uid = None

    def _restore_state(self, state: dict) -> None:
        try:
            self.pipeline = Pipeline.from_dict(state["pipeline"])
        except (PipelineError, ParamError) as exc:
            QMessageBox.critical(self, "История", f"Не удалось восстановить состояние: {exc}")
            return
        selected = state.get("selected")
        if selected and any(step.uid == selected for step in self.pipeline):
            self._selected_uid = selected
        else:
            self._selected_uid = self.pipeline[0].uid if len(self.pipeline) else None
        self._dirty = True
        self.preview_panel_refresh()
        self.request_preview()
        self._update_title()
        self._update_actions()

    # ------------------------------------------------------------- preview
    def request_preview(self) -> None:
        if self.image is None:
            return
        self._set_progress(-1, "Подготовка превью")
        full = bool(
            self.preview.has_image
            and self.preview.zoom >= 0.999
            and self._full_preview_allowed()
        )
        self._full_requested = full
        self.preview_manager.request(
            self.image,
            self.pipeline.copy(),
            self.preview_max,
            full=full,
            tint=self.tint,
        )

    def _full_preview_allowed(self) -> bool:
        return bool(
            self.image is not None
            and self.image.width * self.image.height <= _FULL_PREVIEW_MAX_PIXELS
        )

    def request_full_preview(self) -> None:
        """FULL mode: render the image at 100 % instead of the preview size."""

        if self.image is None:
            return
        if not self._full_preview_allowed():
            self._preview_limited = True
            self._status_image.setText(
                "FULL: изображение больше 24 Мп — показано превью; экспорт полный"
            )
            self.request_preview()
            return
        self._full_requested = True
        self._set_progress(-1, "Полный рендер 100%")
        self.preview_manager.request(
            self.image,
            self.pipeline.copy(),
            self.preview_max,
            full=True,
            tint=self.tint,
        )

    def _on_zoom_changed(self, zoom: float) -> None:
        self._update_zoom_label()
        if self.image is None or not self.preview.has_image:
            return
        need_full = bool(zoom >= 0.999 and self._full_preview_allowed())
        if zoom >= 0.999 and not self._full_preview_allowed():
            if not self._preview_limited:
                self._preview_limited = True
                self._status_image.setText(
                    "100%: изображение больше 24 Мп — показано превью; экспорт полный"
                )
            return
        self._preview_limited = False
        if not need_full and self._full_requested:
            # Leaving 100% before the full render finishes: do not keep a
            # costly full-resolution task alive for a fit view.
            self.preview_manager.cancel()
            self._full_requested = False
            self._hide_busy()
        if need_full != self._preview_is_full and need_full:
            self.request_preview()

    def _preview_ready(self, generation: int, result) -> None:
        if self.image is None:
            return
        self._hide_busy()
        self._full_requested = False
        self._preview_scale = result.scale
        self._preview_is_full = bool(
            result.full
            or (
                result.scale >= 0.999
                and self.image is not None
                and result.image.size == self.image.size
            )
        )
        result_q = qimage_from_imagedata(result.image)
        original_q = qimage_from_imagedata(result.original)
        self.preview.set_images(result_q, original_q, self.image.size if self.image else result.image.size)
        if result.full:
            mode = "полный 100%"
        elif self._preview_limited and self.preview.zoom >= 0.999:
            mode = "100%: превью (изображение > 24 Мп)"
        else:
            mode = f"превью {result.scale * 100:.0f}%"
        self._status_image.setText(
            f"{result.image.width}×{result.image.height} · "
            f"{mode} · {result.elapsed * 1000:.0f} мс"
        )
        self._update_zoom_label()
        self._update_actions()

    def _preview_failed(self, generation: int, message: str) -> None:
        self._hide_busy()
        self._full_requested = False
        self.status.showMessage(message, 8000)
        QMessageBox.warning(self, "Ошибка обработки", message)

    def _show_progress(self, generation: int, percent: int, message: str) -> None:
        self._set_progress(percent, message)

    def _set_progress(self, percent: int, message: str) -> None:
        self._progress.show()
        if percent < 0:
            self._progress.setRange(0, 0)
        else:
            self._progress.setRange(0, 100)
            self._progress.setValue(max(0, min(100, percent)))
        self.status.showMessage(message)

    def _show_busy(self) -> None:
        self._loading_progress = True
        self._progress.setRange(0, 0)
        self._progress.show()

    def _hide_busy(self) -> None:
        self._loading_progress = False
        self._progress.hide()
        self.status.clearMessage()

    # ------------------------------------------------------------- export
    def export_result(self) -> None:
        if self.image is None:
            QMessageBox.information(self, "Экспорт", "Сначала откройте изображение.")
            return
        if self._exporting:
            return
        dialog = ExportDialog(
            self.image.size,
            str(self.image_path) if self.image_path else None,
            self,
            format_hint=self.sidebar.format_suffix(),
        )
        if dialog.exec() != ExportDialog.DialogCode.Accepted:
            return
        settings = dialog.settings()
        if not settings:
            return
        self._export_cancelled = False
        self._export_dialog = QProgressDialog("Экспорт в полном разрешении…", "Отмена", 0, 100, self)
        self._export_dialog.setWindowTitle("Экспорт")
        self._export_dialog.setWindowModality(Qt.WindowModality.WindowModal)
        self._export_dialog.setMinimumDuration(0)
        self._export_dialog.setAutoClose(False)
        self._export_dialog.setAutoReset(False)
        self._export_dialog.canceled.connect(self._cancel_export)
        self._export_dialog.show()
        self._exporting = True
        self.act_export.setEnabled(False)
        self.act_batch.setEnabled(False)
        self._update_actions()
        self.export_manager.start(
            self.image,
            self.pipeline.copy(),
            settings["path"],
            quality=settings["quality"],
            background=settings["background"],
            overwrite=settings["overwrite"],
            tint=self.tint,
        )

    def _cancel_export(self) -> None:
        self._export_cancelled = True
        self.export_manager.cancel()
        if self._export_dialog is not None:
            self._export_dialog.setLabelText("Отмена…")

    def _show_export_progress(self, generation: int, percent: int, message: str) -> None:
        if self._export_dialog is not None:
            self._export_dialog.setValue(max(0, min(100, percent)))
            self._export_dialog.setLabelText(message)

    def _export_finished(self, generation: int, result) -> None:
        self._exporting = False
        self._close_export_dialog()
        self._update_actions()
        self._status_image.setText(
            f"Экспорт: {result.path.name} · {result.size[0]}×{result.size[1]} px · "
            f"{result.elapsed:.2f} c (рендер {result.render_elapsed:.2f} c)"
        )
        self.status.showMessage(
            f"Экспорт завершён: {result.path.name} · {result.elapsed:.2f} c", 8000
        )

    def _export_failed(self, generation: int, message: str) -> None:
        self._exporting = False
        self._close_export_dialog()
        self._update_actions()
        if self._export_cancelled:
            self.status.showMessage("Экспорт отменён", 4000)
            return
        QMessageBox.critical(self, "Ошибка экспорта", message)

    def _close_export_dialog(self) -> None:
        if self._export_dialog is not None:
            self._export_dialog.close()
            self._export_dialog.deleteLater()
            self._export_dialog = None

    # ------------------------------------------------------------- batch
    def batch_process(self) -> None:
        if self._batching:
            return
        dialog = BatchDialog(self.pipeline, self)
        if dialog.exec() != BatchDialog.DialogCode.Accepted:
            return
        settings = dialog.settings()
        if not settings:
            return
        options: BatchOptions = settings["options"]
        self._batch_report_path = (
            options.output_dir / f"batch_report_{datetime.now():%Y%m%d_%H%M%S}.csv"
            if settings["report"]
            else None
        )
        self._batch_overwrite_report = options.overwrite
        self._batch_cancelled = False
        self._batching = True
        self.act_batch.setEnabled(False)
        self.act_export.setEnabled(False)
        self._update_actions()
        self._batch_progress = QProgressDialog(
            "Пакетная обработка…", "Отмена", 0, 100, self
        )
        self._batch_progress.setWindowTitle("Пакетная обработка")
        self._batch_progress.setWindowModality(Qt.WindowModality.WindowModal)
        self._batch_progress.setMinimumDuration(0)
        self._batch_progress.setAutoClose(False)
        self._batch_progress.setAutoReset(False)
        self._batch_progress.canceled.connect(self._cancel_batch)
        self._batch_progress.show()
        self.batch_manager.start(
            settings["source"],
            settings["pipeline"],
            options,
            preset_name=settings["preset_name"],
            tint=self.tint,
        )

    def _batch_update_progress(self, generation: int, percent: int, message: str) -> None:
        if self._batch_progress is not None:
            self._batch_progress.setValue(max(0, min(100, percent)))
            self._batch_progress.setLabelText(message)

    def _cancel_batch(self) -> None:
        self._batch_cancelled = True
        self.batch_manager.cancel()
        if self._batch_progress is not None:
            self._batch_progress.setLabelText("Отмена…")

    def _close_batch_dialog(self) -> None:
        if self._batch_progress is not None:
            self._batch_progress.close()
            self._batch_progress.deleteLater()
            self._batch_progress = None

    def _batch_finished(self, generation: int, report) -> None:
        self._batching = False
        self._close_batch_dialog()
        self._update_actions()
        report_path: Path | None = None
        if self._batch_report_path is not None:
            try:
                report_path = report.write_csv(
                    self._batch_report_path,
                    overwrite=self._batch_overwrite_report,
                )
            except DitherStudioError as exc:
                QMessageBox.warning(self, "Отчёт", f"Не удалось записать отчёт: {exc}")
                report_path = None
        lines = [
            f"Обработано: {report.ok}",
            f"Пропущено: {report.skipped}",
            f"Ошибок: {report.errors}",
        ]
        if report.cancelled:
            lines.append("Задание отменено.")
        errors = [item for item in report.results if item.status == "error"]
        if errors:
            lines.append("")
            lines.append("Ошибки:")
            for item in errors[:5]:
                lines.append(f"• {item.source.name}: {item.message}")
            if len(errors) > 5:
                lines.append(f"… и ещё {len(errors) - 5}")
        if report_path is not None:
            lines.extend(["", f"CSV-отчёт: {report_path}"])
        QMessageBox.information(self, "Пакетная обработка", "\n".join(lines))
        self._batch_report_path = None
        self._update_actions()

    def _batch_failed(self, generation: int, message: str) -> None:
        self._batching = False
        self._close_batch_dialog()
        self._batch_report_path = None
        QMessageBox.critical(self, "Пакетная обработка", message)
        self._update_actions()

    # ------------------------------------------------------------- view
    def toggle_compare(self, checked: bool) -> None:
        self.preview.set_compare(bool(checked))

    def set_preview_quality(self, value: int) -> None:
        if value == self.preview_max:
            return
        self.preview_max = int(value)
        self.settings.setValue("preview_max", self.preview_max)
        self.request_preview()

    def _sync_quality_actions(self) -> None:
        for value, action in self._quality_actions.items():
            action.setChecked(value == self.preview_max)

    def _update_zoom_label(self) -> None:
        if self.image is None:
            self._status_zoom.setText("—")
        else:
            self._status_zoom.setText(f"{self.preview.zoom * 100:.0f}%")
        self.stage_bar.set_zoom(self.preview.zoom)

    def _update_actions(self) -> None:
        has_image = self.image is not None
        self.act_export.setEnabled(has_image and not self._exporting and not self._batching)
        self.act_batch.setEnabled(not self._batching and not self._exporting)
        self.act_undo.setEnabled(bool(self._undo))
        self.act_redo.setEnabled(bool(self._redo))
        self.act_remove.setEnabled(self._selected_uid is not None)
        self.act_duplicate.setEnabled(self._selected_uid is not None)
        self.act_reset.setEnabled(self._selected_uid is not None)
        self.act_compare.setEnabled(has_image)
        self.act_fit.setEnabled(has_image)
        self.act_actual.setEnabled(has_image)
        if hasattr(self, "stage_bar"):
            self.stage_bar.set_history(bool(self._undo), bool(self._redo))
        if hasattr(self, "sidebar"):
            self.sidebar.set_export_enabled(has_image and not self._exporting and not self._batching)
        if hasattr(self, "_header_export"):
            self._header_export.setEnabled(has_image and not self._exporting and not self._batching)

    def _update_title(self) -> None:
        if self.image_path:
            name = self.image_path.name
        elif self.project_path:
            name = self.project_path.stem
        else:
            name = "без изображения"
        marker = " *" if self._dirty else ""
        self.setWindowTitle(f"Dither Studio — {name}{marker}")
        if hasattr(self, "_doc_title"):
            self._doc_title.setText(f"{name}{marker}")
        if hasattr(self, "_doc_dims"):
            if self.image is not None:
                self._doc_dims.setText(
                    f"{self.image.width}×{self.image.height} px · {len(self.pipeline)} "
                    f"{_plural_steps(len(self.pipeline))}"
                )
            else:
                self._doc_dims.setText("откройте файл или перетащите его в окно")

    # ------------------------------------------------------------- recent
    def _recent_files(self) -> list[str]:
        value = self.settings.value("recent", [])
        if isinstance(value, str):
            value = [value]
        return [str(item) for item in (value or [])]

    def _add_recent(self, path: Path | None) -> None:
        if path is None:
            return
        items = [item for item in self._recent_files() if item != str(path)]
        items.insert(0, str(path))
        self.settings.setValue("recent", items[:10])
        self._rebuild_recent_menu()

    def _rebuild_recent_menu(self) -> None:
        self.recent_menu.clear()
        items = [item for item in self._recent_files() if Path(item).is_file()]
        if not items:
            action = QAction("Нет недавних файлов", self)
            action.setEnabled(False)
            self.recent_menu.addAction(action)
            return
        for item in items:
            action = QAction(Path(item).name, self)
            action.setStatusTip(item)
            action.triggered.connect(lambda checked=False, value=item: self.open_image_path(value))
            self.recent_menu.addAction(action)

    def _start_dir(self) -> str:
        if self.image_path:
            return str(self.image_path.parent)
        if self.project_path:
            return str(self.project_path.parent)
        return str(Path.home())

    # ------------------------------------------------------------- about
    def show_about(self) -> None:
        AboutDialog(self).exec()

    def open_guide(self) -> None:
        candidates = [
            Path(__file__).resolve().parents[2] / "USER_GUIDE.md",
            Path(__file__).resolve().parents[2] / "docs" / "USER_GUIDE.md",
            Path.cwd() / "USER_GUIDE.md",
            Path.cwd() / "docs" / "USER_GUIDE.md",
        ]
        for candidate in candidates:
            if candidate.is_file():
                QDesktopServices.openUrl(QUrl.fromLocalFile(str(candidate)))
                return
        QMessageBox.information(self, "Руководство", "Файл docs/USER_GUIDE.md не найден.")

    # ------------------------------------------------------------- drag/drop
    def dragEnterEvent(self, event) -> None:  # noqa: N802
        if event.mimeData().hasUrls():
            for url in event.mimeData().urls():
                suffix = Path(url.toLocalFile()).suffix.lower()
                if suffix in {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".webp", ".bmp", ".dstudio"}:
                    event.acceptProposedAction()
                    return
        super().dragEnterEvent(event)

    def dropEvent(self, event) -> None:  # noqa: N802
        for url in event.mimeData().urls():
            path = Path(url.toLocalFile())
            if path.suffix.lower() == ".dstudio":
                self.open_project_path(path)
                event.acceptProposedAction()
                return
            if path.suffix.lower() in {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".webp", ".bmp"}:
                self.open_image_path(path)
                event.acceptProposedAction()
                return
        super().dropEvent(event)

    # ------------------------------------------------------------- close
    def closeEvent(self, event) -> None:  # noqa: N802
        if not self._maybe_save():
            event.ignore()
            return
        self._save_window()
        self.preview_manager.shutdown()
        self.export_manager.shutdown()
        self.load_manager.shutdown()
        self.batch_manager.shutdown()
        event.accept()
