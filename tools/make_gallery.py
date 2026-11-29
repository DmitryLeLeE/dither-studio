"""Generate the landing-page gallery with the real Dither Studio engine.

The source is a deterministic procedural landscape (no third-party photo,
no licence questions), processed by the same ``Pipeline`` the application
uses.  Run after changing effects or presets:

    .\\.venv\\Scripts\\python.exe tools\\make_gallery.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ditherstudio.core.image import ImageData, resize_image, save_image  # noqa: E402
from ditherstudio.core.pipeline import Pipeline  # noqa: E402
from ditherstudio.core.presets import get_preset  # noqa: E402
from ditherstudio.core.renderer import render_full  # noqa: E402

OUT = ROOT / "docs" / "gallery"
WIDTH = 900


def make_landscape(width: int = 1600, height: int = 1000) -> ImageData:
    """A dusk lake with mountains, sun, haze and grain."""

    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    u = x / (width - 1)
    v = y / (height - 1)

    top = np.array([0.28, 0.52, 0.85], dtype=np.float32)
    horizon = np.array([0.98, 0.88, 0.70], dtype=np.float32)
    sky = top[None, None, :] * (1.0 - v[:, :, None] ** 1.4) + horizon[None, None, :] * (
        v[:, :, None] ** 1.4
    )

    sun_x, sun_y, sun_r = 0.72, 0.30, 0.065
    dist = np.sqrt((u - sun_x) ** 2 + ((v - sun_y) * 0.85) ** 2)
    glow = np.exp(-((dist / 0.22) ** 2) * 2.2)[:, :, None]
    disc = np.clip((sun_r - dist) / 0.006, 0.0, 1.0)[:, :, None]
    sun_color = np.array([1.0, 0.95, 0.72], dtype=np.float32)
    rgb = sky + glow * sun_color * 0.55 + disc * sun_color

    ridge = 0.52 + 0.055 * np.sin(u * 5.1 + 0.7) + 0.025 * np.sin(u * 13.0 + 2.1)
    ridge2 = 0.615 + 0.04 * np.sin(u * 7.7 + 2.6) + 0.018 * np.sin(u * 21.0)
    mountain_far = (v > ridge)[:, :, None]
    mountain_near = (v > ridge2)[:, :, None]
    far_color = np.array([0.40, 0.48, 0.34], dtype=np.float32)
    near_color = np.array([0.22, 0.32, 0.20], dtype=np.float32)
    rgb = rgb * (1.0 - mountain_far) + far_color * mountain_far
    rgb = rgb * (1.0 - mountain_near) + near_color * mountain_near

    # Lake: reflect the sky with horizontal ripple bands and a sun path.
    water = (v > 0.70)[:, :, None]
    ripple = 0.06 * np.sin(v * 240.0 + np.sin(u * 30.0) * 2.0)[:, :, None]
    reflected = sky[::-1, :, :] * 0.7 + ripple
    path = np.exp(-(((u - sun_x) / 0.06) ** 2))[:, :, None] * (v[:, :, None] > 0.7) * 0.35
    rgb = rgb * (1.0 - water) + (reflected + sun_color * path) * water

    # Foreground bank with texture.
    bank = (v > 0.86 + 0.02 * np.sin(u * 9.0))[:, :, None]
    texture = 0.03 * np.sin(u * 340.0) * np.cos(v * 290.0)
    bank_color = np.array([0.20, 0.22, 0.13], dtype=np.float32) + texture[:, :, None]
    rgb = rgb * (1.0 - bank) + bank_color * bank

    rng = np.random.default_rng(20261129)
    rgb = rgb + rng.normal(0.0, 0.012, rgb.shape[:2])[:, :, None]
    return ImageData(np.clip(rgb, 0.0, 1.0).astype(np.float32))


def _pipeline_from_preset(key: str) -> Pipeline:
    return get_preset(key).pipeline()


def _pipeline(steps: list[tuple[str, dict]]) -> Pipeline:
    pipeline = Pipeline()
    for effect, params in steps:
        pipeline.add(effect, params)
    return pipeline


def _describe(pipeline: Pipeline) -> list[dict]:
    result = []
    for step in pipeline:
        result.append(
            {
                "effect": step.effect,
                "name": step.name,
                "params": {key: value for key, value in step.params.items()},
                "opacity": step.opacity,
                "blend": step.blend,
            }
        )
    return result


GALLERY = (
    (
        "floyd",
        "Floyd–Steinberg, 1 бит",
        "Классическая диффузия ошибки: чёрно-белая печать с мягким контрастом.",
        _pipeline(
            [
                ("glitch.noise", {"amount": 0.02, "monochrome": True, "seed": 3}),
                ("color.tone", {"contrast": 0.1}),
                (
                    "dither.error_diffusion",
                    {
                        "algorithm": "floyd_steinberg",
                        "palette": "1bit",
                        "strength": 1.0,
                        "pixel": 1.0,
                        "serpentine": True,
                    },
                ),
            ]
        ),
    ),
    (
        "bayer",
        "Байер 8×8",
        "Упорядоченный дизеринг по матрице Байера: регулярная структура вместо шума.",
        _pipeline(
            [
                ("color.grayscale", {}),
                (
                    "dither.ordered",
                    {"matrix": 8, "palette": "1bit", "strength": 1.0, "pixel": 1.0},
                ),
            ]
        ),
    ),
    (
        "newsprint",
        "Газетный растр 45°",
        "AM-растр с круглой точкой, приростом краски и тёплой бумагой.",
        _pipeline(
            [
                ("color.grayscale", {}),
                ("color.tone", {"contrast": 0.18}),
                (
                    "halftone.am",
                    {
                        "cell": 6.0,
                        "angle": 45.0,
                        "shape": "round",
                        "dot_gain": 0.14,
                        "samples": 2,
                        "ink": "#141414",
                        "paper": "#F3EEE2",
                    },
                ),
            ]
        ),
    ),
    (
        "cmyk",
        "CMYK Press",
        "Четыре формы, углы 15/75/0/45°, GCR и предел краски 300 %.",
        _pipeline(
            [
                ("color.tone", {"contrast": 0.08, "saturation": 0.9}),
                (
                    "halftone.cmyk",
                    {
                        "cell": 6.0,
                        "black": 0.75,
                        "ink_limit": 300.0,
                        "dot_gain": 0.08,
                        "samples": 2,
                        "paper": "#FBFAF5",
                    },
                ),
            ]
        ),
    ),
    (
        "riso",
        "Riso, две краски",
        "Два цвета на бумаге, сдвиг приводки и зерно — без имитации «под ризограф».",
        _pipeline_from_preset("riso_two_ink"),
    ),
    (
        "riso_pink",
        "Riso Pink",
        "Розово-сливовый ризограф: две краски, сдвиг приводки и зерно.",
        _pipeline_from_preset("riso_pink"),
    ),
    (
        "portra",
        "Portra 400",
        "Тёплая негативная плёнка: мягкий контраст, гало, зерно, пыль и царапины.",
        _pipeline_from_preset("portra_film"),
    ),
    (
        "crt",
        "CRT Arcade",
        "Изогнутая трубка, свечение, апертурная решётка и скан-линии.",
        _pipeline_from_preset("crt_arcade"),
    ),
    (
        "sort",
        "Pixel sorting",
        "Сортировка пикселей по яркости с ограничением длины серии.",
        _pipeline(
            [
                ("color.tone", {"contrast": 0.2, "saturation": 0.8}),
                ("glitch.pixel_sort", {"direction": "horizontal", "low": 0.2, "high": 0.85, "max_length": 180}),
            ]
        ),
    ),
    (
        "datamosh",
        "Datamosh",
        "Смещённые блоки, полосы и расхождение каналов: цифровой сбой как эффект.",
        _pipeline_from_preset("datamosh"),
    ),
    (
        "vhs",
        "VHS 1987",
        "Дрожание строк, растекание цвета, трекинг и скан-линии.",
        _pipeline_from_preset("vhs_1987"),
    ),
    (
        "jpeg",
        "JPEG Damage",
        "Реальное повреждение JPEG-потока с последующим декодированием.",
        _pipeline_from_preset("jpeg_damage"),
    ),
)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    source = make_landscape()
    web_source = resize_image(
        source, (WIDTH, round(WIDTH * source.height / source.width))
    )
    save_image(
        web_source,
        OUT / "source.jpg",
        quality=88,
        overwrite=True,
        dpi=(96, 96),
    )
    entries = []
    for key, title, description, pipeline in GALLERY:
        # Render at the display size: downscaling a 1-bit pattern after the
        # fact produces moiré, and the gallery must show the real algorithm.
        rendered = render_full(web_source, pipeline).image
        # 1-bit and halftone patterns survive JPEG badly; keep those lossless.
        suffix = ".png" if key in {"floyd", "bayer", "newsprint", "cmyk"} else ".jpg"
        target = OUT / f"{key}{suffix}"
        for old_suffix in (".png", ".jpg"):
            if old_suffix != suffix:
                (OUT / f"{key}{old_suffix}").unlink(missing_ok=True)
        save_image(rendered, target, quality=90, overwrite=True, dpi=(96, 96))
        entries.append(
            {
                "key": key,
                "title": title,
                "description": description,
                "image": target.name,
                "steps": _describe(pipeline),
            }
        )
        print(f"{target.name}: {target.stat().st_size // 1024} КБ")
    (OUT / "gallery.json").write_text(
        json.dumps(
            {
                "source": "source.jpg",
                "width": WIDTH,
                "height": round(WIDTH * source.height / source.width),
                "note": "Демонстрационное изображение сгенерировано кодом и обработано движком Dither Studio.",
                "items": entries,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    total = sum((OUT / item["image"]).stat().st_size for item in entries) + (
        OUT / "source.jpg"
    ).stat().st_size
    print(f"total: {total / 1024 / 1024:.2f} МБ")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
