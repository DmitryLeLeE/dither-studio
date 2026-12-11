"""Pipeline editing: steps, masks, parameters and presets."""

from __future__ import annotations

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QMessageBox

from ..core.effects import get_effect
from ..core.errors import ParamError, PipelineError
from ..core.mask import StepMask
from ..core.pipeline import BLEND_KEYS
from ..core.presets import get_preset, save_user_preset
from ..core.tint import Tint
from .dialogs import SavePresetDialog
from .i18n import effect_name, tr
from .theme import DEFAULT_THEME


class PipelineEditMixin:
    """Pipeline editing: steps, masks, parameters and presets."""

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
        self._sync_preview_overlays()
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
        self.set_page("params")
        self.request_preview()
        self._update_title()
        from ..core.effects import get_effect

        label = effect_name(get_effect(step.effect))
        self._show_status_action(tr("Добавлен эффект: {name}").format(name=label), self.undo)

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
        self._sync_global_mask_ui()
        self._show_status_action(tr("Эффект удалён"), self.undo)
        if not len(self.pipeline):
            # Пустая страница «Параметры» не должна оставлять пользователя в тупике.
            self.set_page("library")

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
        self._sync_preview_overlays()
        self._request_auto()

    def set_step_mask(self, mask: StepMask | dict | None) -> None:
        """Set or clear the selected step's region mask."""

        uid = self._selected_uid
        if uid is None:
            return
        try:
            step = self.pipeline.get(uid)
        except PipelineError:
            return
        try:
            if isinstance(mask, dict):
                mask = StepMask.from_dict(mask)
            if mask is not None and not isinstance(mask, StepMask):
                return
        except (TypeError, ValueError):
            return
        current = step.mask.to_dict() if step.mask is not None else None
        requested = mask.to_dict() if mask is not None else None
        if current == requested:
            return
        self._snapshot(coalesce=True, uid=uid)
        had_mask = current is not None
        step.mask = None if mask is None else mask.copy()
        if had_mask != (step.mask is not None):
            self.pipeline_panel.set_pipeline(self.pipeline, self._selected_uid)
        self.params_panel.set_mask_values(step.mask)
        self._sync_preview_overlays()
        self._dirty = True
        self._update_title()
        self._request_auto()

    def _mask_dragged(self, values: dict) -> None:
        if getattr(self, "_page", "params") == "mask":
            self.set_global_mask(values)
            return
        self.set_step_mask(values)

    # -- canvas mask -------------------------------------------------------
    def _active_global_mask(self) -> StepMask | None:
        """The mask actually used by the render: enabled and present."""

        if self.global_mask is not None and self.global_mask_enabled:
            return self.global_mask
        return None

    def set_global_mask(self, mask: StepMask | dict | None, *, enabled: bool | None = None) -> None:
        """Store the canvas mask edited on the «Маска» page or on the canvas."""

        try:
            if isinstance(mask, dict):
                mask = StepMask.from_dict(mask)
            if mask is not None and not isinstance(mask, StepMask):
                return
        except (TypeError, ValueError):
            return
        current = self.global_mask.to_dict() if self.global_mask is not None else None
        requested = mask.to_dict() if mask is not None else None
        if current == requested and (enabled is None or enabled == self.global_mask_enabled):
            self._sync_global_mask_ui()
            return
        self._snapshot(coalesce=True, uid="__canvas_mask__")
        self.global_mask = None if mask is None else mask.copy()
        if enabled is None:
            if self.global_mask is None:
                self.global_mask_enabled = False
        else:
            self.global_mask_enabled = bool(enabled) and self.global_mask is not None
        self._sync_global_mask_ui()
        self._sync_preview_overlays()
        self._dirty = True
        self._update_title()
        self._request_auto()

    def set_global_mask_enabled(self, enabled: bool) -> None:
        if bool(enabled) == self.global_mask_enabled:
            return
        self.global_mask_enabled = bool(enabled)
        self._sync_global_mask_ui()
        self._sync_preview_overlays()
        self._dirty = True
        self._update_title()
        self._request_auto()
        self.status.showMessage(
            tr("Все эффекты работают только внутри маски холста")
            if enabled
            else tr("Маска холста выключена: эффекты действуют по всему изображению"),
            4000,
        )

    def _sync_global_mask_ui(self) -> None:
        if not hasattr(self, "mask_page"):
            return
        self.mask_page.set_mask(self.global_mask, enabled=self.global_mask_enabled)
        self.mask_page.set_pipeline_count(len(self.pipeline))

    def _guide_moved(self, position: float) -> None:
        uid = self._selected_uid
        if uid is None:
            return
        try:
            step = self.pipeline.get(uid)
        except PipelineError:
            return
        if step.effect != "distort.wave":
            return
        value = float(min(1.0, max(0.0, position)))
        if abs(float(step.params.get("position", 0.5)) - value) < 1e-6:
            return
        self._snapshot(coalesce=True, uid=uid)
        step.params["position"] = value
        self.params_panel.refresh_values()
        self._dirty = True
        self._update_title()
        self._request_auto()

    def _sync_preview_overlays(self) -> None:
        if not hasattr(self, "preview"):
            return
        self._refresh_mask_menu()
        step = None
        if self._selected_uid is not None:
            try:
                step = self.pipeline.get(self._selected_uid)
            except PipelineError:
                step = None
        if getattr(self, "_page", "params") == "mask":
            canvas = self.global_mask.to_dict() if self.global_mask is not None else None
            self.preview.set_overlays(mask=canvas, wave=None)
            return
        mask = step.mask.to_dict() if step is not None and step.mask is not None else None
        wave = None
        if step is not None and step.effect == "distort.wave" and mask is None:
            wave = {
                "direction": "horizontal"
                if step.params.get("axis") == "horizontal"
                else "vertical",
                "position": float(step.params.get("position", 0.5)),
            }
        self.preview.set_overlays(mask=mask, wave=wave)

    def _refresh_mask_menu(self) -> None:
        if not hasattr(self, "stage_bar"):
            return
        signature = tuple((step.uid, step.mask is not None) for step in self.pipeline)
        signature += (self._selected_uid,)
        if signature == getattr(self, "_mask_menu_signature", None):
            return
        self._mask_menu_signature = signature
        menu = self.stage_bar.mask_menu()
        menu.clear()
        count = 0
        for index, step in enumerate(self.pipeline):
            if step.mask is None:
                continue
            count += 1
            label = f"{index + 1:02d} · {effect_name(get_effect(step.effect))}"
            action = menu.addAction(label)
            action.setCheckable(True)
            action.setChecked(step.uid == self._selected_uid)
            action.triggered.connect(
                lambda checked=False, uid=step.uid: self._select_mask_step(uid)
            )
        if self.global_mask is not None:
            canvas = menu.addAction(tr("Маска холста"))
            canvas.setCheckable(True)
            canvas.setChecked(getattr(self, "_page", "params") == "mask")
            canvas.triggered.connect(lambda: self.set_page("mask"))
        self.stage_bar.set_mask_count(count)
        if count == 0 and self.global_mask is None:
            empty = menu.addAction(tr("Масок пока нет"))
            empty.setEnabled(False)
        menu.addSeparator()
        add = menu.addAction(tr("Добавить маску текущему шагу"))
        add.setEnabled(self._selected_uid is not None)
        add.triggered.connect(self._enable_mask_for_selected)

    def _select_mask_step(self, uid: str) -> None:
        try:
            step = self.pipeline.get(uid)
        except PipelineError:
            return
        if step.mask is None:
            return
        self._select_step(uid)
        self.set_page("params")
        self.preview.setFocus(Qt.FocusReason.OtherFocusReason)
        self.status.showMessage(
            tr("Маска: {name}").format(name=effect_name(get_effect(step.effect))), 4000
        )

    def _enable_mask_for_selected(self) -> None:
        if self._selected_uid is None:
            return
        self.params_panel.enable_mask()
        self.preview.setFocus(Qt.FocusReason.OtherFocusReason)

    def set_step_options(self, values: dict) -> None:
        """Blend mode and opacity of the selected step."""

        uid = self._selected_uid
        if uid is None:
            return
        try:
            step = self.pipeline.get(uid)
        except PipelineError:
            return
        blend = str(values.get("blend", step.blend))
        if blend not in BLEND_KEYS:
            return
        try:
            opacity = float(values.get("opacity", step.opacity))
        except (TypeError, ValueError):
            return
        opacity = max(0.0, min(1.0, opacity))
        if abs(opacity - step.opacity) < 1e-9 and blend == step.blend:
            return
        self._snapshot(coalesce=True, uid=uid)
        step.opacity = opacity
        step.blend = blend
        self.pipeline_panel.set_pipeline(self.pipeline, self._selected_uid)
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
        if preset.global_mask is not None:
            mask_data = dict(preset.global_mask)
            enabled = bool(mask_data.pop("enabled", True))
            try:
                self.global_mask = StepMask.from_dict(mask_data)
                self.global_mask_enabled = enabled and self.global_mask is not None
            except (TypeError, ValueError):
                pass
            self._sync_global_mask_ui()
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
            save_user_preset(
                name,
                self.pipeline,
                description=description,
                global_mask=self._preset_global_mask(),
            )
        except FileExistsError:
            answer = QMessageBox.question(
                self,
                "Пресет существует",
                f"Пресет «{name}» уже существует. Перезаписать?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            )
            if answer != QMessageBox.StandardButton.Yes:
                return
            save_user_preset(
                name,
                self.pipeline,
                description=description,
                overwrite=True,
                global_mask=self._preset_global_mask(),
            )
        except (OSError, ValueError) as exc:
            QMessageBox.critical(self, "Пресет", f"Не удалось сохранить пресет: {exc}")
            return
        self.sidebar.presets.refresh()
        self.status.showMessage(f"Пресет «{name}» сохранён", 4000)

    def _preset_global_mask(self) -> dict | None:
        if self.global_mask is None:
            return None
        return {"enabled": bool(self.global_mask_enabled), **self.global_mask.to_dict()}
