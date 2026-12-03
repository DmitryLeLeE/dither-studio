"""Repair mixed double/triple-encoded UTF-8 in the social copy, line by line.

History of the damage: a PowerShell `Set-Content -Encoding utf8` pass read UTF-8 files as
ANSI and wrote them back as UTF-8 (one round of mojibake); a second pass hit some of the same
files again (two rounds). Pure-ASCII lines were never affected, so the repair has to be
per line, choosing the first decoding that carries no mojibake markers.
"""

from __future__ import annotations

import shutil
from pathlib import Path

SOCIAL = Path(__file__).resolve().parents[1] / "social"
CACHE = Path(__file__).resolve().parents[2] / ".cache" / "social-before-repair"
BAD_MARKERS = ("\u00d0", "\u00d1", "\u00c2", "\u0432\u0402", "\u0402", "\u0403", "\u0452")


def bad_score(text: str) -> int:
    return sum(text.count(marker) for marker in BAD_MARKERS)


def to_bytes(text: str) -> bytes:
    """cp1251-ish encoder that also accepts the C1 control range (U+0080..U+009F).

    `Р` (the mojibake of Cyrillic И) contains U+0098, which the standard cp1251 codec
    refuses; here every code point below U+0100 is taken as a raw byte.
    """

    out = bytearray()
    for char in text:
        code = ord(char)
        if code < 0x100:
            out.append(code)
        else:
            out.extend(char.encode("cp1251"))
    return bytes(out)


def variants(line: str) -> list[str]:
    out = [line]
    current = line
    for _ in range(3):
        try:
            current = to_bytes(current).decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            break
        out.append(current)
    return out


def repair_line(line: str) -> str:
    best = line
    best_score = bad_score(line)
    for candidate in variants(line):
        score = bad_score(candidate)
        if score < best_score:
            best, best_score = candidate, score
        if score == 0:
            break
    return best


def main() -> int:
    CACHE.mkdir(parents=True, exist_ok=True)
    for path in sorted(SOCIAL.glob("*.md")):
        shutil.copy2(path, CACHE / path.name)
        raw = path.read_bytes()
        text = raw.decode("utf-8", errors="replace")
        lines = text.split("\n")
        fixed = "\n".join(repair_line(line) for line in lines).lstrip("\ufeff")
        path.write_text(fixed, encoding="utf-8")
        cyrillic = sum(1 for ch in fixed if "\u0400" <= ch <= "\u04FF")
        print(f"{path.name}: markers {bad_score(text)} -> {bad_score(fixed)}, "
              f"cyrillic={cyrillic}, em-dash={fixed.count(chr(8212))}, "
              f"replacement-chars={fixed.count(chr(65533))}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
