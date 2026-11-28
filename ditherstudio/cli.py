"""Command-line interface (head-less rendering and diagnostics)."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from .core.effects import list_effects, CATEGORY_LABELS
from .core.errors import DitherStudioError
from .core.batch import BatchOptions, collect_images, output_path_for, run_batch
from .core.image import load_image
from .core.pipeline import Pipeline
from .core.presets import BUILTIN_PRESETS, get_preset, load_user_presets
from .core.project import Project
from .core.tint import Tint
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

    batch = sub.add_parser("batch", help="Обработать папку или файл пакетно")
    batch.add_argument("-i", "--input", type=Path, required=True, help="Файл или папка")
    batch.add_argument("-o", "--output", type=Path, required=True, help="Папка результатов")
    batch_source = batch.add_mutually_exclusive_group()
    batch_source.add_argument("--preset", help="Имя пресета")
    batch_source.add_argument("--pipeline", type=Path, help="JSON-файл pipeline")
    batch_source.add_argument("--project", type=Path, help="Проект .dstudio")
    batch.add_argument("--recursive", action="store_true", help="Обходить подпапки")
    batch.add_argument(
        "--format",
        default="png",
        choices=("png", "jpg", "jpeg", "tif", "tiff", "webp", "bmp"),
        help="Формат результата",
    )
    batch.add_argument("--quality", type=int, default=95, help="Качество JPEG/WebP")
    batch.add_argument("--background", default="#FFFFFF", help="Фон для JPEG/BMP")
    batch.add_argument(
        "--template",
        default="{stem}_dither",
        help="Шаблон имени: {stem}, {name}, {ext}, {index}, {preset}",
    )
    batch.add_argument("--overwrite", action="store_true", help="Перезаписывать результаты и отчёт")
    batch.add_argument("--report", type=Path, help="Записать CSV-отчёт")
    batch.add_argument("--dry-run", action="store_true", help="Только показать план")

    sub.add_parser("presets", help="Показать доступные пресеты")
    sub.add_parser("effects", help="Показать зарегистрированные эффекты")
    selftest = sub.add_parser("selftest", help="Проверить рендер и сохранение (для собранного .exe)")
    selftest.add_argument("-o", "--output", type=Path, help="Куда сохранить тестовый PNG")
    uismoke = sub.add_parser("uismoke", help="Проверить GUI offscreen и сохранить скриншот")
    uismoke.add_argument("-o", "--output", type=Path, required=True, help="Куда сохранить скриншот")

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
    tint = Tint()
    if args.project:
        project = Project.load(args.project)
        pipeline = project.pipeline
        tint = project.tint
        if image_path is None and project.image_path:
            image_path = Path(project.image_path)
    elif args.pipeline:
        pipeline = Pipeline.load(args.pipeline)
    elif args.preset:
        pipeline = get_preset(args.preset).pipeline()
    return pipeline, image_path, tint


def _cmd_batch(args: argparse.Namespace) -> int:
    if not (args.preset or args.pipeline or args.project):
        print(
            "Ошибка: для пакетной обработки укажите --preset, --pipeline или --project",
            file=sys.stderr,
        )
        return 2
    try:
        pipeline, _, tint = _resolve_pipeline(args, None)
        options = BatchOptions(
            output_dir=args.output,
            fmt=args.format,
            quality=args.quality,
            background=args.background,
            template=args.template,
            recursive=args.recursive,
            overwrite=args.overwrite,
        )
        options.validate()
        if args.report and args.report.exists() and not args.overwrite:
            print(f"Ошибка: отчёт уже существует: {args.report}", file=sys.stderr)
            return 2
        if args.dry_run:
            files = collect_images(args.input, recursive=args.recursive)
            if not files:
                print("Ошибка: изображения не найдены", file=sys.stderr)
                return 2
            print(f"План: {len(files)} файл(ов) → {args.output}")
            for index, source in enumerate(files, start=1):
                target = output_path_for(
                    source,
                    args.input,
                    options,
                    index=index,
                    preset_name=args.preset or "",
                )
                print(f"  {source}  ->  {target}")
            return 0

        last_message = {"value": ""}

        def progress(fraction: float, message: str) -> None:
            if message == last_message["value"]:
                return
            last_message["value"] = message
            print(f"{fraction * 100:5.1f}%  {message}", flush=True)

        preset_name = args.preset or (
            args.pipeline.stem if args.pipeline else (args.project.stem if args.project else "")
        )
        report = run_batch(
            args.input,
            pipeline,
            options,
            preset_name=preset_name,
            progress=progress,
            tint=tint,
        )
        if args.report:
            report.write_csv(args.report, overwrite=args.overwrite)
            print(f"Отчёт: {args.report}")
        print(
            f"Готово: {report.ok} ok, {report.skipped} пропущено, "
            f"{report.errors} ошибок, {report.cancelled_count} отменено"
        )
        for item in report.results:
            if item.status == "error":
                print(f"  ОШИБКА {item.source.name}: {item.message}", file=sys.stderr)
        return 1 if report.errors else 0
    except (DitherStudioError, KeyError) as exc:
        print(f"Ошибка: {exc}", file=sys.stderr)
        return 1


def _cmd_uismoke(args: argparse.Namespace) -> int:
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    if os.name == "nt":
        font_dir = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
        if font_dir.is_dir():
            os.environ.setdefault("QT_QPA_FONTDIR", str(font_dir))
    try:
        from PySide6.QtWidgets import QApplication

        from .gui.main_window import MainWindow
        from .gui.theme import apply_theme

        app = QApplication.instance() or QApplication([])
        apply_theme(app)
        window = MainWindow()
        window.resize(1280, 800)
        window.show()
        window.add_effect("retro.vhs")
        app.processEvents()
        ok = window.grab().save(str(args.output), "PNG")
        window._dirty = False
        window.close()
        app.processEvents()
        if not ok:
            print(f"uismoke: cannot write {args.output}", file=sys.stderr)
            return 1
        print(f"uismoke OK: {args.output}")
        return 0
    except Exception as exc:
        print(f"uismoke FAILED: {exc}", file=sys.stderr)
        return 1


def _cmd_selftest(args: argparse.Namespace) -> int:
    import tempfile
    import time

    import numpy as np

    from .core.effects.base import RenderContext
    from .core.image import ImageData, save_image

    output = args.output or Path(tempfile.gettempdir()) / "ditherstudio_selftest.png"
    try:
        height, width = 96, 128
        y, x = np.mgrid[0:height, 0:width].astype(np.float32)
        rgb = np.stack(
            [
                x / (width - 1),
                y / (height - 1),
                0.5 + 0.35 * np.sin(x / 9.0) * np.cos(y / 11.0),
            ],
            axis=2,
        )
        pipeline = Pipeline()
        pipeline.add("color.grayscale")
        pipeline.add("dither.error_diffusion", {"algorithm": "atkinson", "palette": "1bit"})
        pipeline.add("retro.scanlines", {"spacing": 4.0})
        started = time.perf_counter()
        result = pipeline.render(ImageData(rgb), RenderContext())
        elapsed = time.perf_counter() - started
        save_image(result, output, overwrite=True)
        print(f"selftest OK: {output} ({result.width}x{result.height}) {elapsed:.3f} c")
        return 0
    except Exception as exc:
        print(f"selftest FAILED: {exc}", file=sys.stderr)
        return 1


def _cmd_render(args: argparse.Namespace) -> int:
    image_path: Path | None = args.input
    try:
        pipeline, image_path, tint = _resolve_pipeline(args, image_path)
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
            tint=tint,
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
    commands = {"render", "batch", "presets", "effects", "selftest", "uismoke", "gui"}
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
    if args.command == "batch":
        return _cmd_batch(args)
    if args.command == "selftest":
        return _cmd_selftest(args)
    if args.command == "uismoke":
        return _cmd_uismoke(args)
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
