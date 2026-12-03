"""Repair double-encoded UTF-8 (mojibake) in the social copy, line by line.

History of the damage: a PowerShell `Set-Content -Encoding utf8` pass read UTF-8 files as
ANSI and wrote them back as UTF-8 (one round of mojibake); a second pass hit some of the
same files again (two rounds). Pure-ASCII lines were never affected, so the repair has to be
per line and, inside a mixed line, per run of affected characters.

Detection is by shape, not by a list of whole strings: a single round of cp1251 misreading
turns every UTF-8 byte pair `D0/D1 xx` into a Cyrillic `Р`/`С` followed by the character that
cp1251 has at byte `xx` — `Рѕ`, `С‚`, `Р°`, `Рµ` and so on. Those pairs never occur in real
Russian text, so they are a reliable marker. Double damage shows up as `Ð`/`Ñ`/`Â`.
"""

from __future__ import annotations

import re
import shutil
import sys
from pathlib import Path

SOCIAL = Path(__file__).resolve().parents[1] / "social"
CACHE = Path(__file__).resolve().parents[1] / ".cache" / "social-before-repair"

# Characters that may follow Р/С in one round of damage (cp1251 bytes 0x80..0xBF and the
# typographic characters cp1251 keeps in that range), plus the visible degree sign.
_SECOND = "\u0080-\u00bf\u0402-\u040f\u0452-\u045f\u2013\u2014\u2018-\u201e\u2020-\u2022\u2030\u2039\u203a\u20ac\u2116\u2122"
# Lowercase в maps cp1251 byte 0xE2, but a Russian word ending in "в" followed by a closing
# quote looks the same, so here only the punctuation that really comes from 0xE2 pairs counts.
_SECOND_LOWER = "\u0402-\u040f\u0452-\u045f\u2018-\u2022\u2030\u2039\u203a\u20ac"
MARKER = re.compile(
    "(?:[\u0412\u0413\u0420\u0421][" + _SECOND + "]"      # В·, Г—, Рѕ, С‚
    "|[\u0432][" + _SECOND_LOWER + "]"                     # в†’, в‰¤
    "|\u0432\u0402|\u0402|\u0403|\u0452"                  # вЂ, Ђ, Ѓ, ђ
    "|\u00d0|\u00d1|\u00c2"                               # Ð, Ñ, Â
    "|\ufffd)"                                            # replacement character
)
# A run that may carry damage: Cyrillic block, C1 range, and the typographic characters.
RUN = re.compile(
    "[\u0400-\u04ff\u0080-\u00bf\u00d0\u00d1\u00c2\u2013\u2014\u2018-\u201e"
    "\u2020-\u2022\u2030\u2039\u203a\u20ac\u2116\u2122\ufffd]+"
)


def bad_score(text: str) -> int:
    return len(MARKER.findall(text))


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


def decode_once(text: str) -> str | None:
    try:
        return to_bytes(text).decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return None


def repair_span(span: str) -> str:
    """Try 1..3 rounds of cp1251 -> UTF-8 and keep the cleanest result."""

    best, best_score = span, bad_score(span)
    current = span
    for _ in range(3):
        fixed = decode_once(current)
        if fixed is None:
            break
        score = bad_score(fixed)
        if score >= best_score:
            break
        best, best_score, current = fixed, score, fixed
        if score == 0:
            break
    return best


def repair_line(line: str) -> str:
    if bad_score(line) == 0:
        return line
    whole = decode_once(line)
    if whole is not None and bad_score(whole) == 0 and "\ufffd" not in whole:
        return whole
    return RUN.sub(lambda m: repair_span(m.group(0)), line)


def main() -> int:
    check = "--check" in sys.argv
    CACHE.mkdir(parents=True, exist_ok=True)
    total = 0
    for path in sorted(SOCIAL.glob("*.md")):
        raw = path.read_bytes()
        text = raw.decode("utf-8", errors="replace")
        before = bad_score(text)
        if before == 0:
            print(f"{path.name}: clean")
            continue
        fixed = "\n".join(repair_line(line) for line in text.split("\n")).lstrip("\ufeff")
        after = bad_score(fixed)
        total += after
        cyr_before = sum(1 for ch in text if "\u0400" <= ch <= "\u04ff")
        cyr_after = sum(1 for ch in fixed if "\u0400" <= ch <= "\u04ff")
        print(f"{path.name}: markers {before} -> {after}, cyrillic {cyr_before} -> {cyr_after}, "
              f"em-dash {fixed.count(chr(8212))}, replacement-chars {fixed.count(chr(65533))}")
        if check:
            continue
        shutil.copy2(path, CACHE / path.name)
        # write bytes so the original CRLF line endings survive unchanged
        path.write_bytes(fixed.encode("utf-8"))
    if check:
        print(f"\nCHECK: {total} mojibake marker(s) left in social/*.md")
    return 1 if total else 0


if __name__ == "__main__":
    raise SystemExit(main())
