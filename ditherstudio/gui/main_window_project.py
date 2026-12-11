"""Opening images and projects, saving, autosave recovery and recent files."""

from __future__ import annotations

import os
from datetime import timedelta
from pathlib import Path

from PySide6.QtCore import QBuffer, QIODevice, Qt
from PySide6.QtGui import QAction, QIcon
from PySide6.QtWidgets import (
    QAbstractSpinBox,
    QApplication,
    QFileDialog,
    QLineEdit,
    QMessageBox,
    QPlainTextEdit,
    QTextEdit,
)

from ..core import autosave
from ..core.errors import DitherStudioError, ProjectError
from ..core.image import ImageData
from ..core.pipeline import Pipeline
from ..core.project import Project
from ..core.tint import Tint
from .i18n import tr
from .main_window_preview import _PREVIEW_CHOICES

_IMAGE_FILTER = "Изображения (*.png *.jpg *.jpeg *.tif *.tiff *.webp *.bmp);;Все файлы (*.*)"
_PROJECT_FILTER = "Проект Dither Studio (*.dstudio);;Все файлы (*.*)"


class ProjectIOMixin:
    """Opening images and projects, saving, autosave recovery and recent files."""

    # -------------------------------------------------------------- image
    def open_image(self) -> None:
        path, _ = QFileDialog.getOpenFileName(self, "Открыть изображение", self._start_dir(), tr(_IMAGE_FILTER))
        if path:
            self.open_image_path(path)

    def open_image_path(self, path: str | Path) -> None:
        path = Path(path)
        if path.suffix.lower() == ".dstudio":
            self.open_project_path(path)
            return
        self._load_image(path)

    def paste_image(self) -> None:
        """Open an image (or image file URL) from the system clipboard.

        When focus is inside a text input or spin box, forward standard text
        pasting instead of hijacking Ctrl+V.
        """

        focus = QApplication.focusWidget()
        if isinstance(focus, (QLineEdit, QTextEdit, QPlainTextEdit, QAbstractSpinBox)):
            if hasattr(focus, "paste"):
                focus.paste()
            elif hasattr(focus, "lineEdit") and focus.lineEdit() is not None:
                focus.lineEdit().paste()
            return

        clipboard = QApplication.clipboard()
        if clipboard is None:
            return
        mime = clipboard.mimeData()
        if mime is not None and mime.hasUrls():
            for url in mime.urls():
                if url.isLocalFile():
                    candidate = Path(url.toLocalFile())
                    if candidate.is_file():
                        self.open_image_path(candidate)
                        return

        qimage = clipboard.image()
        if qimage.isNull():
            self.status.showMessage(tr("В буфере обмена нет изображения"), 3500)
            return
        if not self._maybe_save():
            return

        buf = QBuffer()
        buf.open(QIODevice.OpenModeFlag.WriteOnly)
        saved = qimage.save(buf, "PNG")
        data = bytes(buf.data())
        buf.close()
        if not saved or not data:
            self.status.showMessage(tr("Не удалось прочитать изображение из буфера обмена"), 4000)
            return
        self.project_path = None
        self._load_embedded(
            data,
            "clipboard.png",
            display_path=None,
            project_clean=False,
        )
        self.status.showMessage(
            tr("Изображение вставлено из буфера обмена ({width}×{height} px)").format(
                width=qimage.width(),
                height=qimage.height(),
            ),
            4000,
        )

    def open_demo_sample(self) -> None:
        """Load a rich built-in synthetic image so users can try effects immediately."""

        if not self._maybe_save():
            return
        from ..core.previews import demo_image

        self.preview_manager.cancel()
        self.preview.clear()
        self._render_cache.clear()
        self.project_path = None
        self.image_path = None
        self._source_bytes = None
        self._source_name = "demo_sample.png"
        self.image = demo_image(800, 600)
        self.params_panel.set_canvas_size(self.image.size)
        self.library.set_source_image(self.image)
        if hasattr(self, "mask_page"):
            self.mask_page.set_canvas_size(self.image.size)
        self._dirty = False
        self._update_title()
        self._update_actions()
        self.request_preview()
        self.status.showMessage(tr("Открыт демонстрационный пример (800×600 px)"), 4000)

    def copy_result_image(self) -> None:
        """Copy the currently rendered result image to the system clipboard."""

        if self.image is None:
            return
        result = self.preview.result_image()
        if result is None or result.isNull():
            self.status.showMessage(tr("Нет готового результата для копирования"), 3500)
            return
        clipboard = QApplication.clipboard()
        if clipboard is None:
            return
        clipboard.setImage(result)
        self.status.showMessage(
            tr("Результат скопирован в буфер обмена ({width}×{height} px)").format(
                width=result.width(),
                height=result.height(),
            ),
            4000,
        )

    def _load_image(self, path: Path, *, project_clean: bool = False) -> None:
        if not path.is_file():
            QMessageBox.warning(self, "Открыть", f"Файл не найден:\n{path}")
            return
        self.preview_manager.cancel()
        self.preview.clear()
        self.image = None
        self.image_path = None
        self._render_cache.clear()
        self._source_bytes = None
        self._source_name = path.name
        self._pending_image_path = path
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

    def _load_embedded(
        self,
        data: bytes,
        name: str,
        *,
        display_path: Path | None,
        project_clean: bool = False,
    ) -> None:
        """Load the image stored inside a ``.dstudio`` archive."""

        self.preview_manager.cancel()
        self.preview.clear()
        self.image = None
        self.image_path = display_path
        self._render_cache.clear()
        self._source_bytes = data
        self._source_name = name
        self._pending_image_path = display_path
        self._preview_is_full = False
        self._preview_limited = False
        self._loading_project = project_clean
        self._status_image.setText(f"Загрузка {name}…")
        self._show_busy()
        self.load_manager.load_bytes(data, name)

    def _image_loaded(self, generation: int, image: ImageData) -> None:
        self.image = image
        self.params_panel.set_canvas_size(image.size)
        self.library.set_source_image(image)
        if image.source_path:
            self.image_path = Path(image.source_path)
        elif self._pending_image_path is not None:
            self.image_path = self._pending_image_path
        else:
            self.image_path = None
        self._hide_busy()
        self._status_image.setText(
            f"{image.width}×{image.height} · {self.image_path.name if self.image_path else (self._source_name or 'изображение')}"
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
        autosave.discard_autosave(self._autosave_key)
        self._autosave_key = None
        self.pipeline = Pipeline()
        self.global_mask = None
        self.global_mask_enabled = False
        self.tint = Tint()
        if hasattr(self, "sidebar"):
            self.sidebar.set_tint(self.tint)
        self._selected_uid = None
        self._undo.clear()
        self._redo.clear()
        self.preview_manager.cancel()
        self.image = None
        self.image_path = None
        self._source_bytes = None
        self._source_name = None
        self._pending_image_path = None
        self.project_path = None
        self._render_cache.clear()
        self.preview.clear()
        self.library.set_source_image(None)
        self._preview_is_full = False
        self._preview_limited = False
        self.preview_panel_refresh()
        self._dirty = False
        self._update_title()
        self._update_actions()
        self._status_image.setText("Нет изображения")

    def open_project(self) -> None:
        path, _ = QFileDialog.getOpenFileName(self, "Открыть проект", self._start_dir(), tr(_PROJECT_FILTER))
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
        self.global_mask = project.global_mask
        self.global_mask_enabled = bool(project.global_mask_enabled and project.global_mask is not None)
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
        self._autosave_key = autosave.autosave_key(path)
        self._source_bytes = project.source_bytes
        self._source_name = project.source_name
        if project.thumbnail_png:
            self.recent.store_thumbnail(path, project.thumbnail_png)
        self.recent.add(path)
        self._rebuild_recent_projects_menu()
        display_path = Path(project.image_path) if project.image_path else None
        if project.source_bytes is not None:
            self._load_embedded(
                project.source_bytes,
                project.source_name or project.image_name or "image",
                display_path=display_path,
                project_clean=True,
            )
        elif display_path is not None and display_path.is_file():
            self._load_image(display_path, project_clean=True)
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
                    image_path, _ = QFileDialog.getOpenFileName(self, "Выбрать изображение", self._start_dir(), tr(_IMAGE_FILTER))
                    if image_path:
                        self._dirty = True
                        self._load_image(Path(image_path))
        self._add_recent(path)

    def _ensure_source_bytes(self) -> None:
        """Read the original image once so a project can embed it."""

        if self._source_bytes is not None:
            return
        if self.image_path is not None and self.image_path.is_file():
            try:
                self._source_bytes = self.image_path.read_bytes()
                self._source_name = self.image_path.name
            except OSError:
                self._source_bytes = None

    def _thumbnail_png(self) -> bytes | None:
        image = self.preview.result_image()
        if image is None:
            return None
        scaled = image.scaled(
            480,
            480,
            Qt.AspectRatioMode.KeepAspectRatio,
            Qt.TransformationMode.SmoothTransformation,
        )
        buffer = QBuffer()
        buffer.open(QIODevice.OpenModeFlag.WriteOnly)
        if not scaled.save(buffer, "PNG"):
            return None
        return bytes(buffer.data())

    def _project_snapshot(self) -> Project:
        return Project(
            pipeline=self.pipeline.copy(),
            image_path=str(self.image_path) if self.image_path else None,
            preview_max=self.preview_max,
            tint=self.tint,
            source_bytes=self._source_bytes,
            source_name=self._source_name,
            global_mask=None if self.global_mask is None else self.global_mask.copy(),
            global_mask_enabled=bool(self.global_mask_enabled),
        )

    def save_project(self) -> bool:
        if self.project_path is None:
            return self.save_project_as()
        self._ensure_source_bytes()
        previous_key = self._autosave_key
        try:
            project = self._project_snapshot()
            project.save(
                self.project_path,
                overwrite=True,
                thumbnail_png=self._thumbnail_png(),
            )
        except (ProjectError, DitherStudioError) as exc:
            QMessageBox.critical(self, "Сохранение проекта", str(exc))
            return False
        self._source_bytes = project.source_bytes
        self._source_name = project.source_name
        self._dirty = False
        self._autosave_key = autosave.autosave_key(self.project_path)
        autosave.discard_autosave(previous_key)
        autosave.discard_autosave(self._autosave_key)
        self.recent.add(self.project_path)
        if project.thumbnail_png:
            self.recent.store_thumbnail(self.project_path, project.thumbnail_png)
        self._rebuild_recent_projects_menu()
        self._update_title()
        self.status.showMessage(f"Проект сохранён: {self.project_path.name}", 4000)
        return True

    def save_project_as(self) -> bool:
        default = (
            str(self.project_path)
            if self.project_path
            else str((self.image_path.with_suffix(".dstudio")) if self.image_path else Path.home() / "untitled.dstudio")
        )
        path, _ = QFileDialog.getSaveFileName(self, "Сохранить проект", default, tr(_PROJECT_FILTER))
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

    # ------------------------------------------------------------- autosave
    def _autosave_tick(self) -> None:
        if self.image is None or not self._dirty or self.pipeline.is_empty:
            return
        if self._exporting or self._batching:
            return
        self._ensure_source_bytes()
        project = self._project_snapshot()
        info = autosave.write_autosave(
            project,
            project_path=self.project_path,
            image_name=self.image_path.name if self.image_path else self._source_name,
            thumbnail_png=self._thumbnail_png(),
            source_bytes=self._source_bytes,
            source_name=self._source_name,
        )
        if info is None:
            if not self._autosave_failed:
                self._autosave_failed = True
                self.status.showMessage(
                    "Автосохранение недоступно: нет доступа к папке данных", 6000
                )
            return
        self._autosave_failed = False
        self._autosave_key = info.key
        self.status.showMessage(f"Автосохранение: {info.saved_at:%H:%M:%S}", 2500)

    def _check_recovery(self) -> None:
        if self._recovery_checked:
            return
        self._recovery_checked = True
        if os.environ.get("DITHERSTUDIO_NO_RECOVERY") == "1":
            return
        info = autosave.latest_autosave(not_older_than=timedelta(days=3))
        if info is None or info.steps == 0:
            return
        answer = QMessageBox.question(
            self,
            "Восстановить проект",
            "Найдено автосохранение несохранённого проекта:\n"
            f"{info.display_name} · {info.saved_at:%d.%m.%Y %H:%M} · шагов: {info.steps}\n\n"
            "Восстановить его?",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
        )
        if answer != QMessageBox.StandardButton.Yes:
            autosave.discard_autosave(info.key)
            return
        try:
            project = Project.load(info.archive)
        except ProjectError as exc:
            QMessageBox.critical(self, "Восстановление", str(exc))
            autosave.discard_autosave(info.key)
            return
        self.pipeline = project.pipeline
        self.tint = project.tint
        self.sidebar.set_tint(self.tint)
        self._selected_uid = self.pipeline[0].uid if len(self.pipeline) else None
        self._undo.clear()
        self._redo.clear()
        self.project_path = Path(info.project_path) if info.project_path else None
        self._autosave_key = info.key
        self._source_bytes = project.source_bytes
        self._source_name = project.source_name
        self.preview_panel_refresh()
        if project.source_bytes is not None:
            self._load_embedded(
                project.source_bytes,
                project.source_name or project.image_name or "image",
                display_path=Path(project.image_path) if project.image_path else None,
                project_clean=False,
            )
        else:
            self._dirty = True
            self._update_title()
            self._update_actions()
        self.status.showMessage("Проект восстановлен из автосохранения", 6000)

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

    def _rebuild_recent_projects_menu(self) -> None:
        menu = self.recent_projects_menu
        menu.clear()
        items = self.recent.paths()
        if not items:
            action = QAction("Нет недавних проектов", self)
            action.setEnabled(False)
            menu.addAction(action)
            return
        for item in items:
            path = Path(item)
            exists = path.is_file()
            label = path.name if exists else f"{path.name} (не найден)"
            action = QAction(label, self)
            thumb = self.recent.thumbnail(path)
            if thumb is not None:
                action.setIcon(QIcon(str(thumb)))
            action.setStatusTip(str(path))
            action.setEnabled(exists)
            action.triggered.connect(
                lambda checked=False, value=str(path): self.open_project_path(value)
            )
            menu.addAction(action)
        menu.addSeparator()
        clear = QAction("Очистить список", self)
        clear.triggered.connect(self._clear_recent_projects)
        menu.addAction(clear)

    def _clear_recent_projects(self) -> None:
        self.recent.clear()
        self._rebuild_recent_projects_menu()

    def _start_dir(self) -> str:
        if self.image_path:
            return str(self.image_path.parent)
        if self.project_path:
            return str(self.project_path.parent)
        return str(Path.home())
