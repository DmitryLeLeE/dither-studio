"""Preview rendering, progress/status bar, compare and zoom controls."""

from __future__ import annotations

from PySide6.QtWidgets import QMessageBox

from .i18n import tr
from .preview import qimage_from_imagedata

_PREVIEW_CHOICES = (1200, 1600, 2048)
# Full-resolution 100% view is a separate render.  Above this cap the preview
# stays scaled and the status bar says so; export is still full resolution.
_FULL_PREVIEW_MAX_PIXELS = 24_000_000


class PreviewMixin:
    """Preview rendering, progress/status bar, compare and zoom controls."""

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
            cache=self._render_cache,
            global_mask=self._active_global_mask(),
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
            cache=self._render_cache,
            global_mask=self._active_global_mask(),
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
        if hasattr(self, 'sidebar') and hasattr(self.sidebar, 'histogram'):
            self.sidebar.histogram.set_image(result.image)
        self._sync_preview_overlays()
        if result.full:
            mode = tr("полный рендер 100%")
        elif self._preview_limited and self.preview.zoom >= 0.999:
            mode = tr("рендер 100% — показано превью (> 24 Мп)")
        else:
            mode = tr("рендер {scale}%").format(scale=f"{result.scale * 100:.0f}")
        self._status_image.setText(
            f"{result.image.width}×{result.image.height} · "
            f"{mode} · {result.elapsed * 1000:.0f} {tr('мс')}"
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

    def _show_status_action(self, text: str, action, timeout_ms: int = 7000) -> None:
        """Transient status-bar prompt with an inline action (e.g. Undo)."""

        self._status_action = action
        self._status_toast.setText(text)
        self._status_toast.show()
        self._status_undo.show()
        self._status_timer.start(timeout_ms)

    def _run_status_action(self) -> None:
        action = self._status_action
        self._hide_status_action()
        if action is not None:
            action()

    def _hide_status_action(self) -> None:
        self._status_timer.stop()
        self._status_action = None
        self._status_toast.hide()
        self._status_undo.hide()

    # ------------------------------------------------------------- view
    def set_canvas_mat(self, key: str, *, persist: bool = True) -> None:
        self.preview.set_canvas_mat(key)
        if hasattr(self, "stage_bar"):
            self.stage_bar.set_canvas_mat(self.preview.canvas_mat())
        if persist:
            self.settings.setValue("canvas_mat", self.preview.canvas_mat())

    def toggle_eyedropper(self, checked: bool) -> None:
        self.preview.set_eyedropper(bool(checked))
        if hasattr(self, "act_eyedropper"):
            self.act_eyedropper.blockSignals(True)
            self.act_eyedropper.setChecked(bool(checked))
            self.act_eyedropper.blockSignals(False)
        if hasattr(self, "stage_bar"):
            self.stage_bar.set_eyedropper(bool(checked))

    def _on_color_picked(self, hex_code: str) -> None:
        from PySide6.QtWidgets import QApplication

        clipboard = QApplication.clipboard()
        if clipboard is not None:
            clipboard.setText(hex_code)
        self.toggle_eyedropper(False)
        self.status.showMessage(tr("Пипетка: {color} скопирован в буфер обмена").format(color=hex_code), 4000)

    def _on_pixel_hovered(self, text: str) -> None:
        if text:
            self.status.showMessage(f"{tr('Пипетка')}: {text}")
        else:
            self.status.clearMessage()

    def toggle_compare(self, checked: bool) -> None:
        self.preview.set_compare(bool(checked))
        if hasattr(self, "act_compare"):
            self.act_compare.blockSignals(True)
            self.act_compare.setChecked(bool(checked))
            self.act_compare.blockSignals(False)
        if hasattr(self, "stage_bar"):
            self.stage_bar.set_compare(bool(checked))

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
