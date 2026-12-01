"""Animation, Timeline and Keyframe interpolation for Dither Studio."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .image import ImageData
from .pipeline import Pipeline
from .renderer import render_full

EASINGS = ("linear", "ease_in", "ease_out", "ease_in_out")


def _ease(t: float, kind: str) -> float:
    t = max(0.0, min(1.0, float(t)))
    if kind == "ease_in":
        return t * t
    if kind == "ease_out":
        return 1.0 - (1.0 - t) * (1.0 - t)
    if kind == "ease_in_out":
        return 2.0 * t * t if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 2) / 2.0
    return t


@dataclass
class Keyframe:
    time_ms: float
    value: float
    easing: str = "linear"

    def __post_init__(self) -> None:
        self.time_ms = max(0.0, float(self.time_ms))
        self.value = float(self.value)
        if self.easing not in EASINGS:
            self.easing = "linear"


@dataclass
class KeyframedTrack:
    step_uid: str
    param_key: str
    keyframes: list[Keyframe] = field(default_factory=list)

    def add(self, time_ms: float, value: float, easing: str = "linear") -> None:
        self.keyframes = [kf for kf in self.keyframes if abs(kf.time_ms - time_ms) > 1e-6]
        self.keyframes.append(Keyframe(time_ms=time_ms, value=value, easing=easing))
        self.keyframes.sort(key=lambda kf: kf.time_ms)

    def remove(self, time_ms: float) -> None:
        self.keyframes = [kf for kf in self.keyframes if abs(kf.time_ms - time_ms) > 1e-6]

    def evaluate(self, time_ms: float) -> float | None:
        if not self.keyframes:
            return None
        if time_ms <= self.keyframes[0].time_ms:
            return self.keyframes[0].value
        if time_ms >= self.keyframes[-1].time_ms:
            return self.keyframes[-1].value
        for idx in range(len(self.keyframes) - 1):
            a = self.keyframes[idx]
            b = self.keyframes[idx + 1]
            if a.time_ms <= time_ms <= b.time_ms:
                span = max(1e-6, b.time_ms - a.time_ms)
                t = _ease((time_ms - a.time_ms) / span, a.easing)
                return a.value + (b.value - a.value) * t
        return self.keyframes[-1].value


@dataclass
class AnimationFrame:
    image: ImageData
    duration_ms: int = 100


@dataclass
class AnimationTimeline:
    frames: list[AnimationFrame] = field(default_factory=list)
    tracks: list[KeyframedTrack] = field(default_factory=list)
    fps: float = 12.0
    loop: bool = True

    def total_duration_ms(self) -> int:
        return sum(max(1, int(frame.duration_ms)) for frame in self.frames)

    def frame_start_ms(self, index: int) -> float:
        return float(sum(max(1, int(f.duration_ms)) for f in self.frames[:index]))

    def apply_tracks_to_pipeline(self, pipeline: Pipeline, time_ms: float) -> Pipeline:
        cloned = pipeline.copy()
        for track in self.tracks:
            val = track.evaluate(time_ms)
            if val is None:
                continue
            try:
                step = cloned.get(track.step_uid)
            except Exception:
                continue
            if track.param_key in step.params:
                old = step.params[track.param_key]
                step.params[track.param_key] = int(round(val)) if isinstance(old, int) and not isinstance(old, bool) else float(val)
        return cloned

    def render_frame(self, pipeline: Pipeline, index: int) -> AnimationFrame:
        frame = self.frames[index]
        time_ms = self.frame_start_ms(index)
        step_pipeline = self.apply_tracks_to_pipeline(pipeline, time_ms)
        rendered = render_full(frame.image, step_pipeline)
        return AnimationFrame(image=rendered.image, duration_ms=frame.duration_ms)
