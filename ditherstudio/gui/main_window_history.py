"""Undo / redo snapshots of the pipeline state."""

from __future__ import annotations

import time

from PySide6.QtWidgets import QMessageBox

from ..core.errors import ParamError, PipelineError
from ..core.mask import StepMask
from ..core.pipeline import Pipeline


class HistoryMixin:
    """Undo / redo snapshots of the pipeline state."""

    # ------------------------------------------------------------- history
    def _snapshot(self, *, coalesce: bool = False, uid: str | None = None) -> None:
        now = time.monotonic()
        if coalesce and uid is not None and uid == self._last_edit_uid and now - self._last_edit_time < 0.8:
            self._last_edit_time = now
            return
        self._undo.append(self._history_state())
        if len(self._undo) > 80:
            self._undo.pop(0)
        self._redo.clear()
        self._last_edit_uid = uid
        self._last_edit_time = now
        self._update_actions()

    def undo(self) -> None:
        if not self._undo:
            return
        self._hide_status_action()
        self._redo.append(self._history_state())
        state = self._undo.pop()
        self._restore_state(state)
        self._last_edit_uid = None

    def _history_state(self) -> dict:
        return {
            "pipeline": self.pipeline.to_dict(),
            "selected": self._selected_uid,
            "global_mask": None if self.global_mask is None else self.global_mask.to_dict(),
            "global_mask_enabled": bool(self.global_mask_enabled),
        }

    def redo(self) -> None:
        if not self._redo:
            return
        self._hide_status_action()
        self._undo.append(self._history_state())
        state = self._redo.pop()
        self._restore_state(state)
        self._last_edit_uid = None

    def _restore_state(self, state: dict) -> None:
        try:
            self.pipeline = Pipeline.from_dict(state["pipeline"])
        except (PipelineError, ParamError) as exc:
            QMessageBox.critical(self, "История", f"Не удалось восстановить состояние: {exc}")
            return
        raw_global = state.get("global_mask")
        self.global_mask = StepMask.from_dict(raw_global) if raw_global else None
        self.global_mask_enabled = bool(state.get("global_mask_enabled", False)) and (
            self.global_mask is not None
        )
        self._sync_global_mask_ui()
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
