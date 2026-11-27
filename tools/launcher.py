"""PyInstaller entry point.

Windowed bundles have ``sys.stdout``/``sys.stderr`` set to None; redirect them
to the null device so CLI paths (``selftest``, ``batch``) do not crash.
"""

from __future__ import annotations

import multiprocessing
import os
import sys


def _ensure_streams() -> None:
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")


def main() -> int:
    multiprocessing.freeze_support()
    _ensure_streams()
    from ditherstudio.cli import main as cli_main

    return cli_main()


if __name__ == "__main__":
    raise SystemExit(main())
