"""Check that the version is consistent across the project.

Used by CI and before packaging.  Exits 1 and prints the mismatch instead of
letting a release ship with three different version numbers.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read_version_file() -> str:
    text = (ROOT / "ditherstudio" / "version.py").read_text(encoding="utf-8")
    match = re.search(r'__version__\s*=\s*"([^"]+)"', text)
    if not match:
        raise SystemExit("version.py: __version__ not found")
    return match.group(1)


def read_pyproject() -> str:
    text = (ROOT / "pyproject.toml").read_text(encoding="utf-8")
    match = re.search(r'^version\s*=\s*"([^"]+)"', text, re.MULTILINE)
    if not match:
        raise SystemExit("pyproject.toml: version not found")
    return match.group(1)


def read_changelog() -> str | None:
    text = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    match = re.search(r"^##\s*\[?v?([0-9]+\.[0-9]+\.[0-9]+)", text, re.MULTILINE)
    return match.group(1) if match else None


def main() -> int:
    version = read_version_file()
    pyproject = read_pyproject()
    changelog = read_changelog()
    print(f"version.py:      {version}")
    print(f"pyproject.toml:  {pyproject}")
    print(f"CHANGELOG.md:    {changelog or 'not found'}")
    problems = []
    if pyproject != version:
        problems.append(f"pyproject.toml has {pyproject}, version.py has {version}")
    if changelog is not None and changelog != version:
        problems.append(f"CHANGELOG.md starts with {changelog}, version.py has {version}")
    if problems:
        for problem in problems:
            print(f"FAIL: {problem}", file=sys.stderr)
        return 1
    print("OK: versions match")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
