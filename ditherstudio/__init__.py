"""Dither Studio — professional image processing for dithering, halftone,
retro graphics and glitch art.

The package is split into a GUI-independent core (:mod:`ditherstudio.core`)
and a PySide6 front-end (:mod:`ditherstudio.gui`).  Nothing in ``core``
imports Qt, so the engine can be used head-less from the CLI and tests.
"""

from __future__ import annotations

import os
from pathlib import Path

from .version import APP_NAME, __version__


def _configure_numba_cache() -> None:
    """Keep JIT cache out of a possibly read-only application folder.

    A PyInstaller bundle may live under Program Files.  Numba's default cache
    next to the module would be unwritable there, so point it at LOCALAPPDATA.
    """

    if os.environ.get("NUMBA_CACHE_DIR"):
        return
    base = os.environ.get("LOCALAPPDATA") or str(Path.home() / ".cache")
    path = Path(base) / "DitherStudio" / "numba_cache"
    try:
        path.mkdir(parents=True, exist_ok=True)
    except OSError:
        return
    os.environ["NUMBA_CACHE_DIR"] = str(path)


_configure_numba_cache()

__all__ = ["APP_NAME", "__version__"]
