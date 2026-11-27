"""Ordered processing pipeline with strict JSON (de)serialisation."""

from __future__ import annotations

import copy
import json
import os
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterator, Mapping

import numpy as np

from .effects import get_effect
from .effects.base import RenderContext
from .errors import PipelineError, RenderCancelled
from .image import ImageData
from ..version import PIPELINE_FORMAT_VERSION

PIPELINE_FORMAT = "ditherstudio.pipeline"


def _new_uid() -> str:
    return uuid.uuid4().hex[:12]


@dataclass
class Step:
    effect: str
    params: dict[str, Any] = field(default_factory=dict)
    enabled: bool = True
    uid: str = field(default_factory=_new_uid)

    def __post_init__(self) -> None:
        try:
            effect = get_effect(self.effect)
        except KeyError as exc:
            raise PipelineError(str(exc)) from None
        if not isinstance(self.enabled, bool):
            raise PipelineError("enabled должен быть true/false")
        if not isinstance(self.uid, str) or not self.uid:
            raise PipelineError("uid шага должен быть непустой строкой")
        self.params = effect.normalize(self.params)

    @property
    def name(self) -> str:
        return get_effect(self.effect).name

    @property
    def category(self) -> str:
        return get_effect(self.effect).category

    def to_dict(self) -> dict[str, Any]:
        return {
            "uid": self.uid,
            "effect": self.effect,
            "enabled": self.enabled,
            "params": copy.deepcopy(self.params),
        }

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> "Step":
        if not isinstance(data, Mapping):
            raise PipelineError("Шаг pipeline должен быть объектом")
        allowed = {"uid", "effect", "enabled", "params"}
        unknown = set(data) - allowed
        if unknown:
            raise PipelineError(f"Неизвестные поля шага: {', '.join(sorted(unknown))}")
        effect = data.get("effect")
        if not isinstance(effect, str) or not effect:
            raise PipelineError("У шага отсутствует effect")
        params = data.get("params", {})
        if not isinstance(params, Mapping):
            raise PipelineError(f"params шага {effect} должен быть объектом")
        enabled = data.get("enabled", True)
        uid = data.get("uid") or _new_uid()
        return cls(effect=effect, params=dict(params), enabled=enabled, uid=str(uid))

    def copy(self) -> "Step":
        return Step(
            effect=self.effect,
            params=copy.deepcopy(self.params),
            enabled=self.enabled,
            uid=_new_uid(),
        )


class Pipeline:
    """A list of enabled/disabled effect steps."""

    def __init__(self, steps: list[Step] | None = None) -> None:
        self.steps: list[Step] = list(steps or [])
        self._validate_uids()

    def _validate_uids(self) -> None:
        seen = set()
        for step in self.steps:
            if step.uid in seen:
                raise PipelineError(f"Повторяющийся uid шага: {step.uid}")
            seen.add(step.uid)

    # -- container protocol ----------------------------------------------
    def __len__(self) -> int:
        return len(self.steps)

    def __iter__(self) -> Iterator[Step]:
        return iter(self.steps)

    def __getitem__(self, index: int) -> Step:
        return self.steps[index]

    def index_of(self, uid: str) -> int:
        for index, step in enumerate(self.steps):
            if step.uid == uid:
                return index
        raise PipelineError(f"Шаг не найден: {uid}")

    def get(self, uid: str) -> Step:
        return self.steps[self.index_of(uid)]

    @property
    def is_empty(self) -> bool:
        return not self.steps

    # -- editing ----------------------------------------------------------
    def add(
        self,
        type_id: str,
        params: Mapping[str, Any] | None = None,
        *,
        index: int | None = None,
        enabled: bool = True,
    ) -> Step:
        try:
            effect = get_effect(type_id)
        except KeyError as exc:
            raise PipelineError(str(exc)) from None
        step = Step(effect=type_id, params=effect.normalize(params), enabled=enabled)
        if index is None or index >= len(self.steps):
            self.steps.append(step)
        else:
            self.steps.insert(max(0, index), step)
        return step

    def remove(self, uid: str) -> Step:
        index = self.index_of(uid)
        return self.steps.pop(index)

    def move(self, uid: str, target_index: int) -> None:
        index = self.index_of(uid)
        step = self.steps.pop(index)
        target = max(0, min(int(target_index), len(self.steps)))
        self.steps.insert(target, step)

    def duplicate(self, uid: str) -> Step:
        index = self.index_of(uid)
        copy_step = self.steps[index].copy()
        self.steps.insert(index + 1, copy_step)
        return copy_step

    def set_enabled(self, uid: str, enabled: bool) -> None:
        self.get(uid).enabled = bool(enabled)

    def set_params(self, uid: str, params: Mapping[str, Any]) -> dict[str, Any]:
        step = self.get(uid)
        effect = get_effect(step.effect)
        step.params = effect.normalize(params)
        return step.params

    def clear(self) -> None:
        self.steps.clear()

    def copy(self) -> "Pipeline":
        cloned = Pipeline()
        cloned.steps = [
            Step(effect=step.effect, params=copy.deepcopy(step.params), enabled=step.enabled, uid=step.uid)
            for step in self.steps
        ]
        return cloned

    # -- serialisation -----------------------------------------------------
    def to_dict(self) -> dict[str, Any]:
        return {
            "format": PIPELINE_FORMAT,
            "version": PIPELINE_FORMAT_VERSION,
            "steps": [step.to_dict() for step in self.steps],
        }

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> "Pipeline":
        if not isinstance(data, Mapping):
            raise PipelineError("Pipeline должен быть объектом JSON")
        if data.get("format") != PIPELINE_FORMAT:
            raise PipelineError("Это не файл pipeline Dither Studio")
        version = data.get("version")
        if version != PIPELINE_FORMAT_VERSION:
            raise PipelineError(
                f"Версия pipeline {version!r} не поддерживается (ожидается {PIPELINE_FORMAT_VERSION})"
            )
        raw_steps = data.get("steps")
        if not isinstance(raw_steps, list):
            raise PipelineError("Поле steps должно быть массивом")
        steps = [Step.from_dict(raw) for raw in raw_steps]
        return cls(steps)

    def save(self, path: str | Path, *, overwrite: bool = False) -> Path:
        p = Path(path)
        if p.exists() and not overwrite:
            raise PipelineError(f"Файл уже существует: {p}")
        if not p.parent.is_dir():
            raise PipelineError(f"Папка не существует: {p.parent}")
        payload = json.dumps(self.to_dict(), ensure_ascii=False, indent=2) + "\n"
        tmp = p.parent / f".{p.name}.tmp-{os.getpid()}"
        try:
            tmp.write_text(payload, encoding="utf-8")
            os.replace(tmp, p)
        except OSError as exc:
            try:
                tmp.unlink(missing_ok=True)
            except OSError:
                pass
            raise PipelineError(f"Не удалось сохранить pipeline: {exc}") from exc
        return p

    @classmethod
    def load(cls, path: str | Path) -> "Pipeline":
        p = Path(path)
        try:
            text = p.read_text(encoding="utf-8")
        except OSError as exc:
            raise PipelineError(f"Не удалось прочитать pipeline: {exc}") from exc
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise PipelineError(f"Некорректный JSON pipeline: {exc}") from exc
        return cls.from_dict(data)

    # -- rendering ---------------------------------------------------------
    def render(self, image: ImageData, ctx: RenderContext | None = None) -> ImageData:
        if ctx is None:
            ctx = RenderContext()
        total = max(1, len(self.steps))
        current = image
        for index, step in enumerate(self.steps):
            ctx.check_cancel()
            if not step.enabled:
                ctx.report((index + 1) / total, f"Пропуск: {step.name}")
                continue
            effect = get_effect(step.effect)
            child = ctx.child(index / total, (index + 1) / total, effect.name)
            result = effect.apply(current, step.params, child)
            if not isinstance(result, ImageData):
                raise PipelineError(f"Эффект {effect.name} вернул не ImageData")
            if result.size != image.size:
                raise PipelineError(f"Эффект {effect.name} изменил размер изображения")
            current = result
            ctx.report((index + 1) / total, effect.name)
        if len(self.steps) == 0:
            return image.copy()
        return current


def render_with_cancel_check(
    image: ImageData, pipeline: Pipeline, cancel: np.ndarray | None
) -> ImageData:
    try:
        return pipeline.render(image, RenderContext(cancel=cancel))
    except RenderCancelled:
        raise
