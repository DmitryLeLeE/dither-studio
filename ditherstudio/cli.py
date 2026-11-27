"""Command-line interface (head-less rendering and diagnostics)."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .core.effects import list_effects, CATEGORY_LABELS
from .core.errors import DitherStudioError
from .core.image import load_image
from .core.pipeline import Pipeline
from .core.presets import BUILTIN_PRESETS, get_preset, load_user_presets
from .core.project import Project
from .core.renderer import export_image
from .version import APP_NAME, __version__


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="ditherstudio", description=f"{APP_NAME} {__version__}")
    parser.add_argument("--version", action="version", version=f"{APP_NAME} {__version__}")
    sub = parser.add_subparsers(dest="command")

    render = sub.add_parser("render", help="Обработать изображение и сохранить результат")
    render.add_argument("-i", "--input", type=Path, help="Исходное изображение")
    render.add_argument("-o", "--output", type=Path, required=True, help="Результат")
    source = render.add_mutually_exclusive_group()
    source.add_argument("--preset", help="Имя встроенного или пользовательского пресета")
    source.add_argument("--pipeline", type=Path, help="JSON-файл pipeline")
    source.add_argument("--project", type=Path, help="Проект .dstudio")
    render.add_argument("--quality", type=int, default=95, help="Качество JPEG/WebP (1–100)")
    render.add_argument("--background", default="#FFFFFF", help="Фон для JPEG/BMP")
    render.add_argument("--overwrite", action="store_true", help="Разрешить перезапись файла")

    sub.add_parser("presets", help="Показать доступные пресеты")
    sub.add_parser("effects", help="Показать зарегистрированные эффекты")

    gui = sub.add_parser("gui", help="Запустить графический интерфейс")
    gui.add_argument("image", nargs="?", type=Path, help="Изображение, открыть сразу")
    return parser


def _print_presets() -> None:
    print(f"{'KEY':<20} {'CATEGORY':<12} NAME")
    for preset in list(BUILTIN_PRESETS) + load_user_presets():
        print(f"{preset.key:<20} {preset.category:<12} {preset.name}")
        if preset.description:
            print(f"{'':<33} {preset.description}")


def _print_effects() -> None:
    current = None
    for effect in list_effects():
        if effect.category != current:
            current = effect.category
            print(f"\n[{CATEGORY_LABELS.get(current, current)}]")
        print(f"  {effect.type_id:<28} {effect.name}")


def _resolve_pipeline(args: argparse.Namespace, image_path: Path | None):
    pipeline = Pipeline()
    if args.project:
        project = Project.load(args.project)
        pipeline = project.pipeline
        if image_path is None and project.image_path:
            image_path = Path(project.image_path)
    elif args.pipeline:
        pipeline = Pipeline.load(args.pipeline)
    elif args.preset:
        pipeline = get_preset(args.preset).pipeline()
    return pipeline, image_path


def _cmd_render(args: argparse.Namespace) -> int:
    image_path: Path | None = args.input
    try:
        pipeline, image_path = _resolve_pipeline(args, image_path)
    except (DitherStudioError, KeyError) as exc:
        print(f"Ошибка: {exc}", file=sys.stderr)
        return 2
    if image_path is None:
        print("Ошибка: укажите --input или проект с изображением", file=sys.stderr)
        return 2
    try:
        image = load_image(image_path)
        print(f"Источник: {image.width}x{image.height}, шагов: {len(pipeline)}")
        result = export_image(
            image,
            pipeline,
            args.output,
            quality=args.quality,
            background=args.background,
            overwrite=args.overwrite,
        )
        print(f"Готово: {result.path} ({result.size[0]}x{result.size[1]})")
        print(f"Рендер: {result.render_elapsed:.3f} c, запись: {result.elapsed:.3f} c")
        return 0
    except DitherStudioError as exc:
        print(f"Ошибка: {exc}", file=sys.stderr)
        return 1


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv:
        argv = ["gui"]
    commands = {"render", "presets", "effects", "gui"}
    if argv[0] not in commands and not argv[0].startswith("-"):
        # Convenience: `python -m ditherstudio photo.jpg` opens the GUI.
        argv = ["gui", *argv]
    parser = _build_parser()
    args = parser.parse_args(argv)
    if args.command in (None, "gui"):
        from .gui.app import run

        return run(getattr(args, "image", None))
    if args.command == "render":
        return _cmd_render(args)
    if args.command == "presets":
        _print_presets()
        return 0
    if args.command == "effects":
        _print_effects()
        return 0
    parser.print_help()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
