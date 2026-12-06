"""Упаковывает тяжёлое медиа из git-ревизии в архивы для GitHub Release.

Скриншоты QA (docs/qa/**/*.png|webp) и MP4 запуска (marketing/launch/video) не
хранятся в репозитории: они раздувают клонирование, а скриншоты каждый прогон
проверок создаёт заново. Этот скрипт собирает их из указанной ревизии в два
архива и считает контрольные суммы; архивы прикладываются к Release.

    python tools/export_media.py                 # из HEAD
    python tools/export_media.py --rev v2.6.0    # из тега или коммита
    python tools/export_media.py --out dist/media
    python tools/export_media.py --remove        # упаковать, проверить и убрать из git

Режим --remove: сначала собирает и перечитывает архивы, проверяет, что в каждом ровно
столько файлов, сколько отслеживает git, и только потом делает `git rm`. Коммит не
создаётся — его делаете вы.

Работает только на кроссплатформенном стандартном наборе: git и Python 3.10+.
"""

from __future__ import annotations

import argparse
import hashlib
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

ARCHIVES = {
    "dither-studio-qa-screenshots.zip": ("docs/qa/", (".png", ".webp")),
    "dither-studio-launch-video.zip": ("marketing/launch/video/", (".mp4",)),
}


def git(*args: str, binary: bool = False) -> bytes | str:
    result = subprocess.run(
        ["git", *args],
        cwd=ROOT,
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    return result.stdout if binary else result.stdout.decode("utf-8")


def list_paths(rev: str, prefix: str, suffixes: tuple[str, ...]) -> list[str]:
    # -z: пути с кириллицей и пробелами приходят нетронутыми, без кавычек.
    raw = git("ls-tree", "-r", "-z", "--name-only", rev, "--", prefix)
    assert isinstance(raw, str)
    return sorted(p for p in raw.split("\0") if p and p.lower().endswith(suffixes))


def tracked(prefix: str, suffixes: tuple[str, ...]) -> list[str]:
    raw = git("ls-files", "-z", "--", prefix)
    assert isinstance(raw, str)
    return sorted(p for p in raw.split("\0") if p and p.lower().endswith(suffixes))


def verify(archive: Path, expected: list[str]) -> bool:
    """Архив читается целиком, не битый и содержит ровно ожидаемые пути."""
    with zipfile.ZipFile(archive) as handle:
        return handle.testzip() is None and sorted(handle.namelist()) == expected


def remove_from_git(paths: list[str]) -> None:
    # Порциями: длинный список путей упирается в лимит командной строки Windows.
    for start in range(0, len(paths), 100):
        git("rm", "-q", "--", *paths[start:start + 100])


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build(rev: str, out_dir: Path) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    built: list[Path] = []
    for name, (prefix, suffixes) in ARCHIVES.items():
        paths = list_paths(rev, prefix, suffixes)
        if not paths:
            print(f"{name}: в {rev} нет файлов {suffixes} под {prefix} — пропуск")
            continue
        target = out_dir / name
        # PNG/WebP/MP4 уже сжаты: STORED быстрее и не раздувает архив.
        with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as archive:
            for path in paths:
                blob = git("show", f"{rev}:{path}", binary=True)
                assert isinstance(blob, bytes)
                archive.writestr(path, blob)
        size_mb = target.stat().st_size / 1048576
        print(f"{name}: {len(paths)} файлов, {size_mb:.1f} МБ")
        built.append(target)
    return built


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--rev", default="HEAD", help="ревизия, из которой брать файлы (по умолчанию HEAD)")
    parser.add_argument("--out", default="dist/media", help="куда писать архивы (по умолчанию dist/media)")
    parser.add_argument(
        "--remove",
        action="store_true",
        help="после проверки архивов убрать эти файлы из git (git rm; коммит — ваш)",
    )
    args = parser.parse_args()
    if args.remove and args.rev != "HEAD":
        parser.error("--remove работает только с --rev HEAD: убирается то, что лежит в индексе")

    out_dir = (ROOT / args.out).resolve()
    built = build(args.rev, out_dir)
    if not built:
        print("Нечего упаковывать: возможно, медиа уже вынесено из этой ревизии.", file=sys.stderr)
        return 1

    sums = out_dir / "SHA256SUMS.txt"
    sums.write_text("".join(f"{sha256(p)}  {p.name}\n" for p in built), encoding="utf-8")
    print(f"контрольные суммы: {sums}")

    if args.remove:
        for archive in built:
            prefix, suffixes = ARCHIVES[archive.name]
            expected = list_paths(args.rev, prefix, suffixes)
            if not verify(archive, expected):
                print(f"{archive.name}: проверка не прошла — git не тронут", file=sys.stderr)
                return 1
        doomed = [p for prefix, suffixes in ARCHIVES.values() for p in tracked(prefix, suffixes)]
        remove_from_git(doomed)
        print(f"убрано из git: {len(doomed)} файлов (git status покажет удаления)")
        print("Теперь: git commit -m \"chore(repo): тяжёлое медиа вынесено из git\"")
        print()
    else:
        print()
    print("Дальше — загрузить в Release (подставьте свой тег):")
    files = " ".join(f'"{p}"' for p in [*built, sums])
    print(f"  gh release create media-archive --title \"Media archive\" --notes \"QA-скриншоты и видео запуска\" {files}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
