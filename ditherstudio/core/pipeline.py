"""Ordered processing pipeline with strict JSON (de)serialisation."""

from __future__ import annotations

import copy
import hashlib
import json
import os
import threading
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterator, Mapping

import numpy as np

from .effects import get_effect
from .effects.base import RenderContext
from .errors import PipelineError, RenderCancelled
from .image import ImageData
from .mask import StepMask
from ..version import PIPELINE_FORMAT_VERSION

PIPELINE_FORMAT = "ditherstudio.pipeline"

#: Blend modes applied between the step input and its result.  The maths is
#: the standard W3C compositing formula on sRGB-encoded floats; alpha is kept
#: from the effect result, only colour is blended.
BLEND_MODES: tuple[tuple[str, str], ...] = (
    ("normal", "Обычный"),
    ("multiply", "Умножение"),
    ("screen", "Экран"),
    ("overlay", "Перекрытие"),
    ("soft_light", "Мягкий свет"),
    ("difference", "Разница"),
)
BLEND_KEYS = {key for key, _label in BLEND_MODES}


def _new_uid() -> str:
    return uuid.uuid4().hex[:12]


def blend_arrays(base: np.ndarray, top: np.ndarray, mode: str, opacity: float) -> np.ndarray:
    """Blend ``top`` over ``base`` in sRGB float space and mix by opacity."""

    if mode == "normal":
        mixed = top
    else:
        a = np.clip(base, 0.0, 1.0)
        b = np.clip(top, 0.0, 1.0)
        if mode == "multiply":
            mixed = a * b
        elif mode == "screen":
            mixed = 1.0 - (1.0 - a) * (1.0 - b)
        elif mode == "overlay":
            mixed = np.where(a <= 0.5, 2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b))
        elif mode == "soft_light":
            low = a - (1.0 - 2.0 * b) * a * (1.0 - a)
            d = np.where(a <= 0.25, ((16.0 * a - 12.0) * a + 4.0) * a, np.sqrt(np.maximum(a, 0.0)))
            high = a + (2.0 * b - 1.0) * (d - a)
            mixed = np.where(b <= 0.5, low, high)
        elif mode == "difference":
            mixed = np.abs(a - b)
        else:
            raise PipelineError(f"Неизвестный режим смешивания: {mode}")
    amount = float(max(0.0, min(1.0, opacity)))
    if amount >= 0.999:
        return np.clip(mixed, 0.0, 1.0).astype(np.float32)
    return np.clip(base * (1.0 - amount) + mixed * amount, 0.0, 1.0).astype(np.float32)


@dataclass
class Step:
    effect: str
    params: dict[str, Any] = field(default_factory=dict)
    enabled: bool = True
    uid: str = field(default_factory=_new_uid)
    opacity: float = 1.0
    blend: str = "normal"
    mask: StepMask | None = None

    def __post_init__(self) -> None:
        try:
            effect = get_effect(self.effect)
        except KeyError as exc:
            raise PipelineError(str(exc)) from None
        if not isinstance(self.enabled, bool):
            raise PipelineError("enabled должен быть true/false")
        if not isinstance(self.uid, str) or not self.uid:
            raise PipelineError("uid шага должен быть непустой строкой")
        try:
            self.opacity = float(self.opacity)
        except (TypeError, ValueError) as exc:
            raise PipelineError("opacity шага должен быть числом") from exc
        if not 0.0 <= self.opacity <= 1.0:
            raise PipelineError("opacity шага должен быть в диапазоне 0..1")
        if self.blend not in BLEND_KEYS:
            raise PipelineError(f"Неизвестный режим смешивания: {self.blend}")
        if self.mask is not None and not isinstance(self.mask, StepMask):
            try:
                self.mask = StepMask.from_dict(self.mask)
            except (TypeError, ValueError) as exc:
                raise PipelineError(f"Маска шага: {exc}") from exc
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
            "opacity": float(self.opacity),
            "blend": self.blend,
            "mask": None if self.mask is None else self.mask.to_dict(),
        }

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> "Step":
        if not isinstance(data, Mapping):
            raise PipelineError("Шаг pipeline должен быть объектом")
        allowed = {"uid", "effect", "enabled", "params", "opacity", "blend", "mask"}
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
        return cls(
            effect=effect,
            params=dict(params),
            enabled=enabled,
            uid=str(uid),
            opacity=data.get("opacity", 1.0),
            blend=data.get("blend", "normal"),
            mask=data.get("mask"),
        )

    def copy(self) -> "Step":
        return Step(
            effect=self.effect,
            params=copy.deepcopy(self.params),
            enabled=self.enabled,
            uid=_new_uid(),
            opacity=self.opacity,
            blend=self.blend,
            mask=None if self.mask is None else self.mask.copy(),
        )


class RenderCache:
    """Small LRU cache of intermediate pipeline results.

    Keys include the step JSON, preview scale, seed and image size, so editing
    the last step reuses every previous result.  The cache is bounded by both
    entry count and total pixels: a 1600 px preview is ~35 MB per entry.
    """

    def __init__(self, max_entries: int = 3, max_pixels: int = 12_000_000) -> None:
        self.max_entries = max(1, int(max_entries))
        self.max_pixels = max(1, int(max_pixels))
        self._entries: dict[str, ImageData] = {}
        self._order: list[str] = []
        self._pixels: dict[str, int] = {}
        self._lock = threading.Lock()

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()
            self._order.clear()
            self._pixels.clear()

    def get(self, key: str) -> ImageData | None:
        with self._lock:
            image = self._entries.get(key)
            if image is not None:
                self._order.remove(key)
                self._order.append(key)
            return image

    def put(self, key: str, image: ImageData) -> None:
        pixels = image.width * image.height
        if pixels > self.max_pixels:
            return
        with self._lock:
            if key in self._entries:
                self._order.remove(key)
                self._pixels.pop(key, None)
            self._entries[key] = image
            self._pixels[key] = pixels
            self._order.append(key)
            while self._order and (
                len(self._order) > self.max_entries
                or (len(self._order) > 1 and sum(self._pixels.values()) > self.max_pixels)
            ):
                oldest = self._order.pop(0)
                self._entries.pop(oldest, None)
                self._pixels.pop(oldest, None)

    def __len__(self) -> int:
        with self._lock:
            return len(self._entries)


def _image_fingerprint(image: ImageData) -> str:
    """Fast content digest so RenderCache never confuses two same-sized images."""

    digest = hashlib.sha1()
    rgb = image.rgb
    digest.update(f"{rgb.shape[0]}x{rgb.shape[1]}".encode("ascii"))
    if rgb.size:
        step_y = max(1, rgb.shape[0] // 32)
        step_x = max(1, rgb.shape[1] // 32)
        digest.update(np.ascontiguousarray(rgb[::step_y, ::step_x]).tobytes())
        digest.update(np.ascontiguousarray(rgb[-1, -1]).tobytes())
    if image.alpha is not None and image.alpha.size:
        alpha = image.alpha
        step_y = max(1, alpha.shape[0] // 32)
        step_x = max(1, alpha.shape[1] // 32)
        digest.update(b"A")
        digest.update(np.ascontiguousarray(alpha[::step_y, ::step_x]).tobytes())
    return digest.hexdigest()[:16]


def step_cache_key(step: Step, image: ImageData, ctx: RenderContext, prefix: str = "") -> str:
    payload = json.dumps(step.to_dict(), sort_keys=True, ensure_ascii=False)
    raw = f"{prefix}|{ctx.scale:.6f}|{ctx.seed}|{image.width}x{image.height}|{payload}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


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
        opacity: float = 1.0,
        blend: str = "normal",
    ) -> Step:
        try:
            effect = get_effect(type_id)
        except KeyError as exc:
            raise PipelineError(str(exc)) from None
        step = Step(
            effect=type_id,
            params=effect.normalize(params),
            enabled=enabled,
            opacity=opacity,
            blend=blend,
        )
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
            Step(
                effect=step.effect,
                params=copy.deepcopy(step.params),
                enabled=step.enabled,
                uid=step.uid,
                opacity=step.opacity,
                blend=step.blend,
                mask=None if step.mask is None else step.mask.copy(),
            )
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
        if version not in (1, PIPELINE_FORMAT_VERSION):
            raise PipelineError(
                f"Версия pipeline {version!r} не поддерживается (ожидается 1 или {PIPELINE_FORMAT_VERSION})"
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
    def render(
        self,
        image: ImageData,
        ctx: RenderContext | None = None,
        cache: RenderCache | None = None,
        global_mask: StepMask | None = None,
    ) -> ImageData:
        if ctx is None:
            ctx = RenderContext()
        total = max(1, len(self.steps))
        current = image
        img_fp = _image_fingerprint(image) if cache is not None else ""
        prefix = f"{img_fp}|{ctx.scale:.6f}|{ctx.seed}|{image.width}x{image.height}"
        for index, step in enumerate(self.steps):
            ctx.check_cancel()
            if not step.enabled:
                ctx.report((index + 1) / total, f"Пропуск: {step.name}")
                continue
            key = step_cache_key(step, current, ctx, prefix)
            if cache is not None:
                cached = cache.get(key)
                if cached is not None:
                    current = cached
                    prefix = hashlib.sha1(f"{prefix}|{key}".encode("utf-8")).hexdigest()
                    ctx.report((index + 1) / total, f"{step.name} (кэш)")
                    continue
            effect = get_effect(step.effect)
            child = ctx.child(index / total, (index + 1) / total, effect.name)
            result = effect.apply(current, step.params, child)
            if not isinstance(result, ImageData):
                raise PipelineError(f"Эффект {effect.name} вернул не ImageData")
            if result.size != image.size:
                raise PipelineError(f"Эффект {effect.name} изменил размер изображения")
            if step.mask is not None:
                alpha = step.mask.alpha(current.width, current.height)
                alpha = alpha * float(step.opacity)
                mixed = blend_arrays(current.rgb, result.rgb, step.blend, 1.0)
                result = result.with_rgb(
                    np.clip(
                        current.rgb * (1.0 - alpha[:, :, None])
                        + mixed * alpha[:, :, None],
                        0.0,
                        1.0,
                    ).astype(np.float32)
                )
            elif step.opacity < 0.999 or step.blend != "normal":
                result = result.with_rgb(
                    blend_arrays(current.rgb, result.rgb, step.blend, step.opacity)
                )
            current = result
            prefix = hashlib.sha1(f"{prefix}|{key}".encode("utf-8")).hexdigest()
            if cache is not None:
                cache.put(key, current)
            ctx.report((index + 1) / total, effect.name)
        if len(self.steps) == 0:
            return image.copy()
        if global_mask is not None:
            current = composite_global_mask(image, current, global_mask)
        return current


def composite_global_mask(
    original: ImageData, processed: ImageData, mask: StepMask
) -> ImageData:
    """Keep ``original`` outside the mask and ``processed`` inside it.

    The canvas mask covers the whole pipeline, so it is a final composite: every
    step works inside the mask, everything outside stays untouched.
    """

    if mask is None:
        return processed
    if processed.size != original.size:
        raise PipelineError("Маска холста: размер результата не совпадает с источником")
    alpha = mask.alpha(original.width, original.height)[:, :, None]
    blend = blend_arrays(original.rgb, processed.rgb, "normal", 1.0)
    mixed = np.clip(
        original.rgb * (1.0 - alpha) + blend * alpha,
        0.0,
        1.0,
    ).astype(np.float32)
    return processed.with_rgb(mixed)


def render_with_cancel_check(
    image: ImageData, pipeline: Pipeline, cancel: np.ndarray | None
) -> ImageData:
    try:
        return pipeline.render(image, RenderContext(cancel=cancel))
    except RenderCancelled:
        raise
