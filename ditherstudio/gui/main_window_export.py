"""Single-file export and batch processing."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

from PySide6.QtCore import Qt, QUrl
from PySide6.QtGui import QDesktopServices
from PySide6.QtWidgets import QMessageBox, QProgressDialog

from ..core.batch import BatchOptions
from ..core.errors import DitherStudioError
from .dialogs import BatchDialog, ExportDialog


class ExportMixin:
    """Single-file export and batch processing."""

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
            source_dpi=self.image.meta.get("dpi"),
            has_alpha=self.image.alpha is not None,
            has_exif=bool(self.image.meta.get("exif")),
            preview=self.preview.result_image(),
            settings=self.settings,
        )
        if dialog.exec() != ExportDialog.DialogCode.Accepted:
            return
        settings = dialog.settings()
        if not settings:
            return
        self._export_cancelled = False
        self._export_open_folder = bool(settings.get("open_folder"))
        self._export_is_svg = settings.get("format") == "SVG"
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
        if self._export_is_svg:
            from ..core.vector import VectorOptions

            vector = settings.get("vector") or {}
            options = VectorOptions(
                mode=str(vector.get("method", "region")),
                tolerance=int(vector.get("tolerance", 1)),
                simplify=float(vector.get("simplify", 0.6)),
                smooth=int(vector.get("smooth", 0)),
                min_region=int(vector.get("min_region", 4)),
                max_colors=int(vector.get("max_colors", 24)),
                background=settings["background"],
                dpi=float(settings["dpi"][0]) if settings.get("dpi") else 96.0,
            )
            self._last_export_path = settings["path"]
            self.svg_manager.start(
                self.image,
                self.pipeline.copy(),
                settings["path"],
                options=options,
                tint=self.tint,
                global_mask=self._active_global_mask(),
                overwrite=bool(settings["overwrite"]),
            )
            return
        source_exif = self.image.meta.get("exif")
        options = {
            "bit_depth": settings["bit_depth"],
            "dpi": settings["dpi"],
            "icc_profile": settings["icc_profile"],
            "exif": source_exif if settings.get("copy_exif") else None,
            "keep_alpha": settings["keep_alpha"],
            "output_size": settings["output_size"],
            "png_compress": settings["png_compress"],
        }
        self._last_export_path = settings["path"]
        self.export_manager.start(
            self.image,
            self.pipeline.copy(),
            settings["path"],
            quality=settings["quality"],
            background=settings["background"],
            overwrite=settings["overwrite"],
            tint=self.tint,
            options=options,
            global_mask=self._active_global_mask(),
        )

    def _cancel_export(self) -> None:
        self._export_cancelled = True
        self.export_manager.cancel()
        self.svg_manager.cancel()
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
        extra = ""
        if getattr(self, "_export_is_svg", False):
            extra = f" · {result.paths} путей, {result.colors} цветов"
        self._status_image.setText(
            f"Экспорт: {result.path.name} · {result.size[0]}×{result.size[1]} px · "
            f"{result.elapsed:.2f} c (рендер {result.render_elapsed:.2f} c){extra}"
        )
        self.status.showMessage(
            f"Экспорт завершён: {result.path.name} · {result.elapsed:.2f} c", 8000
        )
        if getattr(self, "_export_open_folder", False):
            QDesktopServices.openUrl(QUrl.fromLocalFile(str(result.path.parent)))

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
            global_mask=self._active_global_mask(),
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
