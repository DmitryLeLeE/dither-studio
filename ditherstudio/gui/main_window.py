"""Main application window.

The window class is assembled from mixins that live next to it:

* ``main_window_project.ProjectIOMixin`` - open/save, autosave, recent files;
* ``main_window_pipeline.PipelineEditMixin`` - steps, masks, parameters, presets;
* ``main_window_history.HistoryMixin`` - undo / redo;
* ``main_window_preview.PreviewMixin`` - preview rendering, status bar, compare;
* ``main_window_export.ExportMixin`` - export and batch processing.

This module keeps window construction: layout, actions, menus, theme, events.
"""

from __future__ import annotations

import os
from pathlib import Path

from PySide6.QtCore import QSettings, QSize, Qt, QTimer, QUrl
from PySide6.QtGui import QAction, QActionGroup, QDesktopServices, QKeySequence
from PySide6.QtWidgets import (
    QApplication,
    QHBoxLayout,
    QLabel,
    QMainWindow,
    QMessageBox,
    QProgressBar,
    QProgressDialog,
    QPushButton,
    QSplitter,
    QStackedWidget,
    QToolButton,
    QVBoxLayout,
    QWidget,
)

from ..core import autosave
from ..core.accelerate import acceleration_label
from ..core.errors import ParamError
from ..core.image import ImageData
from ..core.mask import StepMask
from ..core.pipeline import Pipeline, RenderCache
from ..core.tint import Tint, tint_from_values
from .dialogs import AboutDialog
from .i18n import current_language, localize_widget_tree, set_language, tr
from .icons import app_icon, make_icon
from .library import LibraryWidget
from .main_window_export import ExportMixin
from .main_window_history import HistoryMixin
from .main_window_pipeline import PipelineEditMixin
from .main_window_preview import _PREVIEW_CHOICES, PreviewMixin
from .main_window_project import ProjectIOMixin
from .mask_page import MaskPagePanel
from .params_panel import ParamsPanel
from .pipeline_panel import PipelinePanel
from .preview import PreviewWidget
from .recent import RecentProjects
from .sidebar import Sidebar
from .theme import COLORS, DEFAULT_THEME, THEMES, apply_theme
from .widgets import BrandMark, CanvasHost, IconRail, StageBar
from .worker import BatchManager, ExportManager, LoadManager, PreviewManager, SvgManager


def _plural_steps(count: int) -> str:
    if current_language() == "en":
        return "step" if count == 1 else "steps"
    if count % 10 == 1 and count % 100 != 11:
        return "шаг"
    if 2 <= count % 10 <= 4 and not 12 <= count % 100 <= 14:
        return "шага"
    return "шагов"


class MainWindow(
    ProjectIOMixin,
    PipelineEditMixin,
    HistoryMixin,
    PreviewMixin,
    ExportMixin,
    QMainWindow,
):
    """Main application window."""


    def __init__(self, settings: QSettings | None = None) -> None:
        super().__init__()
        self.settings = settings or QSettings("Mitra", "DitherStudio")
        language = os.environ.get("DITHER_LANG") or str(
            self.settings.value("ui/language", "ru")
        )
        if language not in {"ru", "en"}:
            language = "ru"
        set_language(language)
        self._language = language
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
        self._render_cache = RenderCache()
        # Bytes of the original image for embedding in a project.  Read lazily
        # on the first save so opening a 100 MB TIFF does not double memory.
        self._source_bytes: bytes | None = None
        self._source_name: str | None = None
        self._pending_image_path: Path | None = None
        self.recent = RecentProjects(self.settings)
        self._autosave_key: str | None = None
        self._autosave_failed = False
        self._recovery_checked = False
        self.preview_max = int(self.settings.value("preview_max", 1600))
        if self.preview_max not in _PREVIEW_CHOICES:
            self.preview_max = 1600
        self._selected_uid: str | None = None
        self.global_mask: StepMask | None = None
        self.global_mask_enabled = False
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
        self._export_open_folder = False
        self._last_export_path: Path | None = None
        self._loading_progress = False
        self._loading_project = False

        self.preview_manager = PreviewManager(self)
        self.export_manager = ExportManager(self)
        self.svg_manager = SvgManager(self)
        self.load_manager = LoadManager(self)
        self.batch_manager = BatchManager(self)
        self._batch_progress: QProgressDialog | None = None
        self._batch_report_path: Path | None = None
        self._batch_overwrite_report = False
        self._batching = False
        self._batch_cancelled = False
        self._focus_sizes: list[int] = []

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
        self._autosave_timer = QTimer(self)
        self._autosave_timer.setInterval(30_000)
        self._autosave_timer.timeout.connect(self._autosave_tick)
        self._autosave_timer.start()
        QTimer.singleShot(900, self._check_recovery)
        localize_widget_tree(self)

    # ------------------------------------------------------------------ UI
    def _build_ui(self) -> None:
        self.setWindowTitle("Dither Studio")
        self.setWindowIcon(app_icon())
        self.setMinimumSize(1080, 680)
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
        self.rail.add_page("mask", "mask", "Маска холста: все эффекты внутри неё")
        self.rail.add_separator()
        self.rail.pageChanged.connect(self.set_page)
        body_layout.addWidget(self.rail)

        self.params_panel = ParamsPanel()
        self.library = LibraryWidget(settings=self.settings)
        self.pipeline_panel = PipelinePanel()
        self.mask_page = MaskPagePanel()
        self._pages = {"params": 0, "library": 1, "pipeline": 2, "mask": 3}
        self._stack = QStackedWidget()
        self._stack.setObjectName("Inspector")
        self._stack.setMinimumWidth(330)
        self._stack.setMaximumWidth(540)
        for widget in (self.params_panel, self.library, self.pipeline_panel, self.mask_page):
            self._stack.addWidget(widget)

        self.preview = PreviewWidget()
        self.stage_bar = StageBar(self._render_mode)
        self.stage_bar.compareToggled.connect(self.toggle_compare)
        self.stage_bar.maskSelected.connect(self._select_mask_step)
        self.preview.maskChanged.connect(self._mask_dragged)
        self.preview.guideMoved.connect(self._guide_moved)
        self.preview.openRequested.connect(self.open_image)
        self.params_panel.maskDrawRequested.connect(self.preview.start_mask_draw)
        self.mask_page.drawRequested.connect(self.preview.start_mask_draw)
        self.canvas_host = CanvasHost(self.preview, self.stage_bar)

        self.sidebar = Sidebar()
        self.sidebar.languageChanged.connect(self._language_changed)
        self.sidebar.setMinimumWidth(272)
        self.sidebar.setMaximumWidth(400)

        self.splitter = QSplitter(Qt.Orientation.Horizontal)
        self.splitter.setObjectName("MainSplitter")
        self.splitter.setChildrenCollapsible(False)
        self.splitter.setHandleWidth(1)
        self.splitter.addWidget(self._stack)
        self.splitter.addWidget(self.canvas_host)
        self.splitter.addWidget(self.sidebar)
        self.splitter.setStretchFactor(0, 0)
        self.splitter.setStretchFactor(1, 1)
        self.splitter.setStretchFactor(2, 0)
        self.splitter.setSizes([368, 832, 300])
        body_layout.addWidget(self.splitter, 1)

        self._outer.addWidget(body, 1)
        self.setCentralWidget(root)

        self.status = self.statusBar()
        self._status_image = QLabel("Нет изображения")
        self._status_zoom = QLabel("—")
        self._status_zoom.setMinimumWidth(70)
        self._status_zoom.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        self._status_backend = QLabel(acceleration_label())
        self._status_backend.setObjectName("Muted")
        self._status_backend.setMinimumWidth(100)
        self._status_backend.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        self._progress = QProgressBar()
        self._progress.setFixedWidth(180)
        self._progress.setRange(0, 100)
        self._progress.hide()
        self.status.addWidget(self._status_image, 1)
        self.status.addPermanentWidget(self._progress)
        self._status_toast = QLabel("")
        self._status_toast.setObjectName("Muted")
        self._status_toast.hide()
        self._status_undo = QPushButton(tr("Отменить"))
        self._status_undo.setObjectName("Chip")
        self._status_undo.setFixedHeight(22)
        self._status_undo.setCursor(Qt.CursorShape.PointingHandCursor)
        self._status_undo.hide()
        self._status_undo.clicked.connect(self._run_status_action)
        self._status_action = None
        self._status_timer = QTimer(self)
        self._status_timer.setSingleShot(True)
        self._status_timer.timeout.connect(self._hide_status_action)
        self.status.addPermanentWidget(self._status_toast)
        self.status.addPermanentWidget(self._status_undo)
        self.status.addPermanentWidget(self._status_zoom)
        self.status.addPermanentWidget(self._status_backend)

    def _build_header(self) -> None:
        header = QWidget()
        header.setObjectName("Header")
        header.setFixedHeight(60)
        layout = QHBoxLayout(header)
        layout.setContentsMargins(16, 0, 16, 0)
        layout.setSpacing(12)

        layout.addWidget(BrandMark(28))
        word = QLabel("Dither Studio")
        word.setObjectName("BrandWord")
        layout.addWidget(word)
        layout.addSpacing(10)

        doc = QVBoxLayout()
        doc.setSpacing(1)
        doc.setContentsMargins(0, 0, 0, 0)
        self._doc_title = QLabel("без изображения")
        self._doc_title.setStyleSheet("font-weight: 600; font-size: 14px;")
        self._doc_dims = QLabel("откройте файл или перетащите его в окно")
        self._doc_dims.setObjectName("Faint")
        self._doc_dims.setStyleSheet("font-size: 12px;")
        doc.addWidget(self._doc_title)
        doc.addWidget(self._doc_dims)
        layout.addLayout(doc, 1)

        for action, text in ((self.act_open, "Открыть"),):
            button = QToolButton()
            button.setDefaultAction(action)
            button.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonTextBesideIcon)
            button.setIconSize(QSize(17, 17))
            button.setFixedHeight(38)
            button.setToolTip(action.toolTip())
            if not text:
                button.setText("")
            layout.addWidget(button)

        export = QPushButton("Экспорт")
        export.setObjectName("Accent")
        export.setIcon(make_icon("export", COLORS["on_accent"], 48))
        export.setIconSize(QSize(16, 16))
        export.setFixedHeight(38)
        export.setMinimumWidth(132)
        export.clicked.connect(self.act_export.trigger)
        self._header_export = export
        layout.addWidget(export)

        batch = QToolButton()
        batch.setDefaultAction(self.act_batch)
        batch.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonIconOnly)
        batch.setIconSize(QSize(18, 18))
        batch.setFixedSize(38, 38)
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
        elif key == "mask" and self.global_mask is None:
            self.global_mask = StepMask()
        if hasattr(self, "preview"):
            self._sync_global_mask_ui()
            self._sync_preview_overlays()
        if hasattr(self, "act_remove"):
            self._update_actions()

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

    def _language_changed(self, code: str) -> None:
        if code == current_language():
            return
        self.settings.setValue("ui/language", code)
        if code == "en":
            title, message = "Language", "The interface language will change after restart."
        else:
            title, message = "Язык", "Язык интерфейса изменится после перезапуска."
        QMessageBox.information(self, title, message)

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
        self.act_copy_image = self._action(
            "Копировать результат",
            "duplicate",
            "Ctrl+Shift+C",
            self.copy_result_image,
            "Скопировать обработанное изображение в буфер обмена",
        )
        self.act_paste_image = self._action(
            "Вставить изображение",
            "open",
            "Ctrl+V",
            self.paste_image,
            "Открыть изображение из буфера обмена",
        )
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
        self.act_eyedropper = self._action("Пипетка", "info", "I", self.toggle_eyedropper, "Выбрать цвет пикселя с холста (I)", checkable=True)
        self.act_compare.setToolTip("Показать оригинал слева от разделителя")
        self.act_focus = self._action(
            "Скрыть панели", "grid", "Ctrl+\\", self.toggle_panels, "Режим только изображения", checkable=True
        )
        self.act_fullscreen = self._action(
            "Полный экран", "fit", "F11", self.toggle_fullscreen, "Развернуть окно на весь экран", checkable=True
        )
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
        self.recent_projects_menu = file_menu.addMenu("Недавние проекты")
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
        edit_menu.addAction(self.act_copy_image)
        edit_menu.addAction(self.act_paste_image)
        edit_menu.addSeparator()
        edit_menu.addAction(self.act_duplicate)
        edit_menu.addAction(self.act_remove)
        edit_menu.addAction(self.act_reset)

        view_menu = bar.addMenu("Вид")
        view_menu.addAction(self.act_focus)
        view_menu.addAction(self.act_fullscreen)
        view_menu.addSeparator()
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
        self._rebuild_recent_projects_menu()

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
        self.stage_bar.matChanged.connect(self.set_canvas_mat)
        self.stage_bar.eyedropperToggled.connect(self.toggle_eyedropper)
        self.preview.pasteRequested.connect(self.paste_image)
        self.preview.sampleRequested.connect(self.open_demo_sample)
        self.preview.colorPicked.connect(self._on_color_picked)
        self.preview.pixelHovered.connect(self._on_pixel_hovered)
        saved_mat = str(self.settings.value("canvas_mat", "pink"))
        self.set_canvas_mat(saved_mat, persist=False)
        self.pipeline_panel.stepSelected.connect(self.select_step)
        self.pipeline_panel.enabledChanged.connect(self.set_step_enabled)
        self.pipeline_panel.removeRequested.connect(self.remove_step)
        self.pipeline_panel.duplicateRequested.connect(self.duplicate_step)
        self.pipeline_panel.moveRequested.connect(self.move_step)
        self.pipeline_panel.addRequested.connect(self.add_effect)
        self.pipeline_panel.orderChanged.connect(self.reorder_steps)
        self.params_panel.paramsChanged.connect(self.params_changed)
        self.params_panel.stepOptionsChanged.connect(self.set_step_options)
        self.params_panel.maskChanged.connect(self.set_step_mask)
        self.mask_page.maskChanged.connect(self.set_global_mask)
        self.mask_page.enabledChanged.connect(self.set_global_mask_enabled)
        self.params_panel.resetRequested.connect(self.reset_params)
        self.params_panel.deleteStepRequested.connect(self.remove_selected)
        self.params_panel.backToLibraryRequested.connect(lambda: self.set_page("library"))
        self.params_panel.resetGroupRequested.connect(self.reset_param_group)
        self.params_panel.committed.connect(self._preview_committed)
        self.preview.zoomChanged.connect(self._on_zoom_changed)
        self.preview_manager.finished.connect(self._preview_ready)
        self.preview_manager.failed.connect(self._preview_failed)
        self.preview_manager.progress.connect(self._show_progress)
        self.export_manager.finished.connect(self._export_finished)
        self.export_manager.failed.connect(self._export_failed)
        self.export_manager.progress.connect(self._show_export_progress)
        self.svg_manager.finished.connect(self._export_finished)
        self.svg_manager.failed.connect(self._export_failed)
        self.svg_manager.progress.connect(self._show_export_progress)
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
        splitter = self.settings.value("splitter")
        if splitter is not None:
            self.splitter.restoreState(splitter)

    def _save_window(self) -> None:
        self.settings.setValue("geometry", self.saveGeometry())
        self.settings.setValue("splitter", self.splitter.saveState())
        self.settings.setValue("preview_max", self.preview_max)
        self.settings.setValue("theme", self._theme)
        self.settings.setValue("page", self._page)
        self.settings.setValue("render_mode", self._render_mode)

    def toggle_panels(self, checked: bool | None = None) -> None:
        """Hide the inspector and sidebar so the image gets the whole window."""

        enabled = bool(self.act_focus.isChecked() if checked is None else checked)
        self.set_focus_mode(enabled)

    def set_focus_mode(self, enabled: bool) -> None:
        enabled = bool(enabled)
        if enabled and not self._focus_sizes:
            self._focus_sizes = self.splitter.sizes()
        self.rail.setVisible(not enabled)
        self._stack.setVisible(not enabled)
        self.sidebar.setVisible(not enabled)
        self.act_focus.blockSignals(True)
        self.act_focus.setChecked(enabled)
        self.act_focus.blockSignals(False)
        self.act_focus.setText("Показать панели" if enabled else "Скрыть панели")
        if not enabled and self._focus_sizes:
            self.splitter.setSizes(self._focus_sizes)
        if self.preview.has_image:
            self.preview.fit()

    def toggle_fullscreen(self, checked: bool | None = None) -> None:
        enabled = bool(self.act_fullscreen.isChecked() if checked is None else checked)
        if enabled:
            self.showFullScreen()
        else:
            self.showNormal()
        self.act_fullscreen.blockSignals(True)
        self.act_fullscreen.setChecked(enabled)
        self.act_fullscreen.blockSignals(False)

    def _update_actions(self) -> None:
        has_image = self.image is not None
        self.act_export.setEnabled(has_image and not self._exporting and not self._batching)
        self.act_batch.setEnabled(not self._batching and not self._exporting)
        self.act_undo.setEnabled(bool(self._undo))
        self.act_redo.setEnabled(bool(self._redo))
        self.act_remove.setEnabled(
            self._selected_uid is not None and getattr(self, "_page", "params") != "mask"
        )
        self.act_duplicate.setEnabled(self._selected_uid is not None)
        self.act_reset.setEnabled(self._selected_uid is not None)
        self.act_copy_image.setEnabled(has_image)
        self.act_eyedropper.setEnabled(has_image)
        self.act_compare.setEnabled(has_image)
        self.act_fit.setEnabled(has_image)
        self.act_actual.setEnabled(has_image)
        if hasattr(self, "stage_bar"):
            self.stage_bar.set_history(bool(self._undo), bool(self._redo))
        if hasattr(self, "mask_page"):
            self.mask_page.set_pipeline_count(len(self.pipeline))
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
            name = "no image" if current_language() == "en" else "без изображения"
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
                self._doc_dims.setText(tr("откройте файл или перетащите его в окно"))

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
        autosave.discard_autosave(self._autosave_key)
        self._autosave_timer.stop()
        self._save_window()
        self.preview_manager.shutdown()
        self.export_manager.shutdown()
        self.svg_manager.shutdown()
        self.library.shutdown()
        self.load_manager.shutdown()
        self.batch_manager.shutdown()
        event.accept()
