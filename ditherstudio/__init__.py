"""Dither Studio — professional image processing for dithering, halftone,
retro graphics and glitch art.

The package is split into a GUI-independent core (:mod:`ditherstudio.core`)
and a PySide6 front-end (:mod:`ditherstudio.gui`).  Nothing in ``core``
imports Qt, so the engine can be used head-less from the CLI and tests.
"""

from .version import APP_NAME, __version__

__all__ = ["APP_NAME", "__version__"]
