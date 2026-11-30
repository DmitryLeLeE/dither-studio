"""Canvas-mask page: one mask for the whole pipeline, shared with the web build."""

from __future__ import annotations

from PySide6.QtCore import Signal
from PySide6.QtWidgets import QFrame, QLabel, QVBoxLayout, QWidget

from ..core.mask import StepMask
from .i18n import tr
from .mask_editor import MaskEditor


class MaskPagePanel(QWidget):
    """Inspector page for the canvas mask (web calls it «Маска холста»)."""

    maskChanged = Signal(object)
    enabledChanged = Signal(bool)
    drawRequested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("PageHost")
        self._steps = 0

        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.setSpacing(0)

        header = QWidget()
        header_layout = QVBoxLayout(header)
        header_layout.setContentsMargins(16, 14, 16, 8)
        header_layout.setSpacing(6)
        title = QLabel(tr("Маска холста"))
        title.setObjectName("EffectTitle")
        header_layout.addWidget(title)
        description = QLabel(
            tr(
                "Одна маска на весь pipeline: внутри неё работают все эффекты, "
                "снаружи остаётся исходное изображение."
            )
        )
        description.setObjectName("Muted")
        description.setWordWrap(True)
        header_layout.addWidget(description)
        outer.addWidget(header)

        body = QWidget()
        body_layout = QVBoxLayout(body)
        body_layout.setContentsMargins(14, 4, 12, 18)
        body_layout.setSpacing(10)

        card = QFrame()
        card.setObjectName("Card")
        card_layout = QVBoxLayout(card)
        card_layout.setContentsMargins(10, 9, 10, 10)
        card_layout.setSpacing(7)
        caption = QLabel(tr("МАСКА ХОЛСТА"))
        caption.setObjectName("SectionLabel")
        card_layout.addWidget(caption)

        self.editor = MaskEditor(
            switch_text="Работать только с маской",
            switch_tooltip="Применять все эффекты только внутри маски холста.",
            keep_mask_when_off=True,
            parent=card,
        )
        self.editor.maskChanged.connect(self.maskChanged.emit)
        self.editor.enabledChanged.connect(self.enabledChanged.emit)
        self.editor.drawRequested.connect(self.drawRequested.emit)
        card_layout.addWidget(self.editor)
        body_layout.addWidget(card)

        self._summary = QLabel("")
        self._summary.setObjectName("Faint")
        self._summary.setWordWrap(True)
        body_layout.addWidget(self._summary)
        body_layout.addStretch(1)
        outer.addWidget(body, 1)
        self._update_summary()

    # -- public API -------------------------------------------------------
    def set_mask(self, mask: StepMask | dict | None, *, enabled: bool | None = None) -> None:
        if enabled is None:
            enabled = mask is not None
        self.editor.set_mask(mask, checked=bool(enabled))

    def set_canvas_size(self, size: tuple[int, int]) -> None:
        self.editor.set_canvas_size(size)

    def set_pipeline_count(self, count: int) -> None:
        if count == self._steps:
            return
        self._steps = int(count)
        self._update_summary()

    def enable_mask(self) -> None:
        self.editor.enable_mask()

    # -- internals --------------------------------------------------------
    def _update_summary(self) -> None:
        if self._steps:
            text = tr(
                "Эффектов в pipeline: {count}. Маска применяется ко всем сразу, "
                "маски шагов действуют поверх неё."
            ).format(count=self._steps)
        else:
            text = tr(
                "Pipeline пуст: маска сохранится и включится, как только появится первый эффект."
            )
        self._summary.setText(text)
