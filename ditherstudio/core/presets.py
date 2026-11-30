"""Built-in and user presets.

A preset is a named, pre-validated pipeline.  Built-ins are constructed through
the same ``Pipeline.from_dict`` path as user files, so a broken preset fails in
tests instead of silently producing a different look.
"""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Mapping

from .errors import PipelineError
from .pipeline import Pipeline
from ..version import PIPELINE_FORMAT_VERSION


@dataclass(frozen=True)
class Preset:
    key: str
    name: str
    category: str
    description: str
    steps: tuple[dict, ...]
    builtin: bool = True
    #: Canvas mask saved with a user preset: ``{"enabled": bool, ...mask fields}``.
    global_mask: dict | None = None

    def pipeline(self) -> Pipeline:
        return Pipeline.from_dict(
            {
                "format": "ditherstudio.pipeline",
                "version": PIPELINE_FORMAT_VERSION,
                "steps": [dict(step) for step in self.steps],
            }
        )

    def to_dict(self) -> dict:
        payload = {
            "format": "ditherstudio.preset",
            "version": 1,
            "key": self.key,
            "name": self.name,
            "category": self.category,
            "description": self.description,
            "steps": [dict(step) for step in self.steps],
        }
        if self.global_mask is not None:
            payload["global_mask"] = dict(self.global_mask)
        return payload


def _step(effect: str, **params) -> dict:
    return {"effect": effect, "params": params, "enabled": True}


BUILTIN_PRESETS: tuple[Preset, ...] = (
    Preset(
        key="onebit_ink",
        name="1-Bit Ink",
        category="Dithering",
        description="Чёрно-белая печать с диффузией Atkinson и высоким контрастом.",
        steps=(
            _step("color.grayscale"),
            _step("color.tone", contrast=0.28),
            _step("dither.error_diffusion", algorithm="atkinson", palette="1bit", serpentine=True, strength=1.0, pixel=2.0),
        ),
    ),
    Preset(
        key="gameboy_camera",
        name="Game Boy Camera",
        category="Dithering",
        description="Матрица DMG: крупные пиксели, сетка, послесвечение и свечение.",
        steps=(
            _step("retro.lcd", block=5.0, grid=0.45, ghost=0.2, glow=0.25),
        ),
    ),
    Preset(
        key="newsprint",
        name="Newsprint 45°",
        category="Halftone",
        description="Газетный чёрный растр 45°: круглые точки, прирост и тёплая бумага.",
        steps=(
            _step("color.grayscale"),
            _step("color.tone", contrast=0.18),
            _step(
                "halftone.am",
                cell=8.0,
                angle=45.0,
                shape="round",
                dot_gain=0.14,
                samples=2,
                ink="#141414",
                paper="#F3EEE2",
            ),
        ),
    ),
    Preset(
        key="cmyk_press",
        name="CMYK Press",
        category="Halftone",
        description="Цветоделение с генерацией чёрного, предел краски и розетка 15/75/0/45°.",
        steps=(
            _step("color.tone", contrast=0.08, saturation=0.9),
            _step(
                "halftone.cmyk",
                cell=12.0,
                black=0.75,
                ink_limit=300.0,
                dot_gain=0.08,
                samples=2,
                paper="#FBFAF5",
            ),
        ),
    ),
    Preset(
        key="cga_title",
        name="CGA Title Screen",
        category="Retro",
        description="Шестнадцать цветов CGA и упорядоченный дизеринг Байера.",
        steps=(
            _step("color.palette", palette="cga"),
            _step("dither.ordered", matrix=4, palette="cga", strength=0.6, pixel=2.0),
        ),
    ),
    Preset(
        key="vhs_1987",
        name="VHS 1987",
        category="Retro",
        description="Дрожание строк, растекание цвета, трекинг и скан-линии.",
        steps=(
            _step(
                "retro.vhs",
                jitter=2.5,
                chroma_bleed=3.5,
                tracking=0.5,
                dropout=0.55,
                noise=0.1,
                seed=7,
            ),
            _step("retro.chromatic", mode="shift", offset=1.5, angle=0.0),
            _step("retro.scanlines", spacing=3.0, thickness=0.45, opacity=0.3, softness=0.3),
        ),
    ),
    Preset(
        key="datamosh",
        name="Datamosh",
        category="Glitch",
        description="Смещённые блоки, полосы и расхождение каналов — цифровой сбой.",
        steps=(
            _step("glitch.datamosh", block=48.0, intensity=0.9, smear=0.9, seed=21),
            _step("glitch.channel_shift", offset=3.0, angle=0.0),
            _step("glitch.noise", amount=0.015, monochrome=True, seed=3),
        ),
    ),
    Preset(
        key="blue_etch",
        name="Blue Noise Etching",
        category="Dithering",
        description="Стохастическая 1-bit гравюра без регулярной клетки.",
        steps=(
            _step("color.grayscale"),
            _step("color.tone", contrast=0.3),
            _step("dither.blue_noise", palette="1bit", strength=1.0, pixel=2.0),
        ),
    ),
    Preset(
        key="riso_two_ink",
        name="Riso Two Ink",
        category="Halftone",
        description="Две краски на бумаге: основная форма, вторая плотность, сдвиг приводки и зерно.",
        steps=(
            _step("color.tone", contrast=0.1, saturation=0.2),
            _step(
                "halftone.riso",
                cell=9.0,
                angle1=15.0,
                angle2=75.0,
                dot_gain=0.12,
                second_density=0.4,
                misregistration=2.0,
                grain=0.18,
                ink1="#E2452F",
                ink2="#1F4E8C",
                paper="#F3EDE1",
            ),
        ),
    ),
    Preset(
        key="crt_arcade",
        name="CRT Arcade",
        category="Retro",
        description="Изогнутая трубка, свечение, решётка и скан-линии.",
        steps=(
            _step("retro.crt", curvature=0.3, bloom=0.3, vignette=0.4),
            _step("retro.scanlines", spacing=3.0, thickness=0.5, opacity=0.32, softness=0.25),
            _step("retro.crt_mask", kind="aperture", scale=2.0, strength=0.3, gain=0.4),
            _step("retro.chromatic", mode="radial", offset=1.2),
        ),
    ),
    Preset(
        key="amber_terminal",
        name="Amber Terminal",
        category="Retro",
        description="Янтарный монохромный терминал с матрицей Байера 4x4.",
        steps=(
            _step("color.grayscale"),
            _step("color.tone", contrast=0.2),
            _step("dither.ordered", matrix=4, palette="amber", strength=1.0, pixel=2.0),
        ),
    ),
    Preset(
        key="jpeg_damage",
        name="JPEG Damage",
        category="Glitch",
        description="Реальное повреждение JPEG-потока с последующим декодированием.",
        steps=(
            _step("glitch.jpeg", quality=30, corruption=0.06, seed=12),
            _step("glitch.channel_shift", offset=1.5, angle=90.0),
        ),
    ),
    Preset(
        key="portra_film",
        name="Portra 400",
        category="Retro",
        description="Тёплая негативная плёнка: мягкий контраст, гало вокруг светов, зерно и пыль.",
        steps=(
            _step("color.tone", exposure=0.03, contrast=0.06, saturation=0.85),
            _step(
                "retro.film",
                grain=0.12,
                halation=0.35,
                weave=0.7,
                dust=0.2,
                scratches=0.08,
                fade=0.12,
                warmth=0.18,
                seed=41,
            ),
            _step("retro.vignette", strength=0.18, radius=0.62, softness=0.6),
        ),
    ),
    Preset(
        key="super8",
        name="Super 8",
        category="Retro",
        description="Домашняя плёнка 8 мм: сильное зерно, нестабильный кадр, царапины и выцветание.",
        steps=(
            _step("color.tone", exposure=0.02, contrast=0.12, saturation=1.05),
            _step(
                "retro.film",
                grain=0.3,
                halation=0.55,
                weave=2.4,
                dust=0.5,
                scratches=0.5,
                fade=0.28,
                warmth=0.3,
                seed=8,
            ),
            _step("retro.vignette", strength=0.42, radius=0.5, softness=0.7),
        ),
    ),
    Preset(
        key="neon_noir",
        name="Neon Noir",
        category="Retro",
        description="Ночной неон: плёночное гало, контраст и розово-фиолетовый дуотон.",
        steps=(
            _step("color.tone", contrast=0.22, saturation=1.25),
            _step(
                "retro.film",
                grain=0.16,
                halation=0.65,
                weave=0.4,
                dust=0.15,
                scratches=0.05,
                fade=0.05,
                warmth=0.05,
                seed=23,
            ),
            _step(
                "retro.duotone",
                shadow="#140A20",
                highlight="#FF5C9E",
                contrast=1.15,
                gamma=1.0,
            ),
        ),
    ),
    Preset(
        key="photocopy",
        name="Photocopy",
        category="Dithering",
        description="Ксерокопия: рваный чёрно-белый порог, пыль и неравномерная заливка.",
        steps=(
            _step("color.grayscale"),
            _step("color.tone", contrast=0.35),
            _step("glitch.noise", amount=0.018, monochrome=True, seed=5),
            _step(
                "dither.threshold",
                threshold=0.48,
                softness=0.04,
                ink="#171717",
                paper="#F7F1EA",
            ),
        ),
    ),
    Preset(
        key="riso_pink",
        name="Riso Pink",
        category="Halftone",
        description="Розово-сливовый ризограф: две краски, сдвиг приводки и бумажное зерно.",
        steps=(
            _step("color.tone", contrast=0.08, saturation=0.15),
            _step(
                "halftone.riso",
                cell=7.0,
                angle1=15.0,
                angle2=75.0,
                dot_gain=0.12,
                second_density=0.5,
                misregistration=1.8,
                grain=0.16,
                ink1="#D94A78",
                ink2="#3A1D32",
                paper="#FBE9EF",
            ),
        ),
    ),
    Preset(
        key="thermal_cam",
        name="Thermal Camera",
        category="Color",
        description="Тепловизор: горячие света оранжевым, холодные тени фиолетовым.",
        steps=(
            _step("color.grayscale"),
            _step("color.tone", contrast=0.25, gamma=0.9),
            _step(
                "retro.duotone",
                shadow="#160A2A",
                highlight="#FF8A3D",
                contrast=1.2,
                gamma=1.0,
            ),
            _step("glitch.noise", amount=0.012, monochrome=True, seed=9),
        ),
    ),
    Preset(
        key="blueprint",
        name="Blueprint",
        category="Color",
        description="Синяя копировальная бумага: глубокий индиго и циановые света.",
        steps=(
            _step("color.grayscale"),
            _step("color.tone", contrast=0.15, gamma=1.05),
            _step(
                "retro.duotone",
                shadow="#071A33",
                highlight="#9BD8FF",
                contrast=1.1,
                gamma=1.0,
            ),
        ),
    ),
    Preset(
        key="c64",
        name="Commodore 64",
        category="Retro",
        description="Шестнадцать цветов C64 и упорядоченный Байер без сглаживания.",
        steps=(
            _step("color.palette", palette="c64"),
            _step("dither.ordered", matrix=8, palette="c64", strength=0.8, pixel=1.0),
        ),
    ),
)


def get_preset(key: str) -> Preset:
    for preset in BUILTIN_PRESETS:
        if preset.key == key:
            return preset
    for preset in load_user_presets():
        if preset.key == key:
            return preset
    raise KeyError(f"Неизвестный пресет: {key}")


def user_presets_dir() -> Path:
    root = os.environ.get("APPDATA")
    candidates = []
    if root:
        candidates.append(Path(root) / "DitherStudio" / "presets")
    candidates.append(Path.home() / ".ditherstudio" / "presets")
    last_error: OSError | None = None
    for path in candidates:
        try:
            path.mkdir(parents=True, exist_ok=True)
            return path
        except OSError as exc:
            last_error = exc
    raise OSError(f"Не удалось создать папку пресетов: {last_error}")


def _slug(name: str) -> str:
    value = re.sub(r"[^a-zA-Z0-9а-яА-Я_-]+", "-", name.strip()).strip("-").lower()
    return value[:48] or "preset"


def save_user_preset(
    name: str,
    pipeline: Pipeline,
    *,
    description: str = "",
    category: str = "User",
    overwrite: bool = False,
    global_mask: Mapping[str, Any] | None = None,
) -> Path:
    name = name.strip()
    if not name:
        raise ValueError("Название пресета не может быть пустым")
    preset = Preset(
        key=f"user_{_slug(name)}",
        name=name,
        category=category,
        description=description,
        steps=tuple(step.to_dict() for step in pipeline),
        builtin=False,
        global_mask=dict(global_mask) if global_mask else None,
    )
    path = user_presets_dir() / f"{preset.key}.json"
    if path.exists() and not overwrite:
        raise FileExistsError(f"Пресет «{name}» уже существует")
    payload = json.dumps(preset.to_dict(), ensure_ascii=False, indent=2) + "\n"
    tmp = path.with_suffix(".tmp")
    tmp.write_text(payload, encoding="utf-8")
    os.replace(tmp, path)
    return path


def load_user_presets() -> list[Preset]:
    result: list[Preset] = []
    try:
        directory = user_presets_dir()
    except OSError:
        return result
    for path in sorted(directory.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if data.get("format") != "ditherstudio.preset":
                continue
            steps = data.get("steps")
            if not isinstance(steps, list):
                continue
            preset = Preset(
                key=str(data.get("key") or f"user_{path.stem}"),
                name=str(data.get("name") or path.stem),
                category=str(data.get("category") or "User"),
                description=str(data.get("description") or ""),
                steps=tuple(dict(step) for step in steps),
                builtin=False,
                global_mask=(
                    dict(data["global_mask"])
                    if isinstance(data.get("global_mask"), Mapping)
                    else None
                ),
            )
            # Validate through the normal pipeline path.
            preset.pipeline()
            result.append(preset)
        except (OSError, ValueError, PipelineError, TypeError):
            continue
    return result


def delete_user_preset(key: str) -> bool:
    if not key.startswith("user_"):
        return False
    path = user_presets_dir() / f"{key}.json"
    if path.is_file():
        path.unlink()
        return True
    return False
