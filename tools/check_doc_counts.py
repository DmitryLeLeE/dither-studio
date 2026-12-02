#!/usr/bin/env python3
"""Fail when user-facing docs quote an effect or preset count that is out of date.

Sources of truth:

* desktop effects  - ``len(ditherstudio.core.effects.EFFECTS)``
* desktop presets  - ``len(ditherstudio.core.presets.BUILTIN_PRESETS)``
* web effects      - the "Всего эффектов" header of ``docs/EFFECTS.md``, which
  ``tools/gen_effects_doc.cjs`` generates from ``docs/app/algorithms.js``

Only the files listed in ``CHECKED_FILES`` are scanned: README, the user guide
and the landing pages.  Historical documents (CHANGELOG, release notes, audit
and status reports) record what was true at the time and are left alone.

Usage::

    python tools/check_doc_counts.py
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

CHECKED_FILES = [
    "README.md",
    "USER_GUIDE.md",
    "docs/index.html",
    "docs/landing-i18n.js",
    "docs/i18n.js",
    "docs/app/index.html",
]

# "32 эффекта", "35 эффектов", "32 effects", "35 в браузере", "35 in the browser"
EFFECT_RE = re.compile(
    r"(?<![\d.,])(\d+)\s+(?:эффект[а-яё]*|effects?\b|в браузере|in the browser)"
)
PRESET_RE = re.compile(r"(?<![\d.,])(\d+)\s+(?:пресет[а-яё]*|presets?\b)")


def web_effect_count() -> int:
    text = (ROOT / "docs" / "EFFECTS.md").read_text(encoding="utf-8")
    match = re.search(r"Всего эффектов:\s*\*\*(\d+)\*\*", text)
    if not match:
        raise SystemExit("docs/EFFECTS.md: no 'Всего эффектов: **N**' header found")
    return int(match.group(1))


def main() -> int:
    from ditherstudio.core.effects import EFFECTS
    from ditherstudio.core.presets import BUILTIN_PRESETS

    allowed_effects = {len(EFFECTS), web_effect_count()}
    allowed_presets = {len(BUILTIN_PRESETS)}
    print(
        f"desktop effects: {len(EFFECTS)}, web effects: {web_effect_count()}, "
        f"presets: {len(BUILTIN_PRESETS)}"
    )

    problems: list[str] = []
    for name in CHECKED_FILES:
        path = ROOT / name
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            for regex, allowed, label in (
                (EFFECT_RE, allowed_effects, "effects"),
                (PRESET_RE, allowed_presets, "presets"),
            ):
                for match in regex.finditer(line):
                    if int(match.group(1)) not in allowed:
                        problems.append(
                            f"{name}:{number}: {match.group(0)!r} - expected one of "
                            f"{sorted(allowed)} ({label})"
                        )

    for problem in problems:
        print(problem)
    if problems:
        print(f"\n{len(problems)} stale count(s). Update the text or the source of truth.")
        return 1
    print("Doc counts are consistent.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
