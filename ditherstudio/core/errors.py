"""Typed errors used across the application.

Every user-visible failure is raised as a subclass of
:class:`DitherStudioError` so that the GUI can distinguish expected problems
(bad file, wrong parameter) from programming errors.
"""

from __future__ import annotations


class DitherStudioError(Exception):
    """Base class for expected application errors."""


class ImageLoadError(DitherStudioError):
    """The source image could not be read or decoded."""


class ImageSaveError(DitherStudioError):
    """The result could not be written to disk."""


class ParamError(DitherStudioError, ValueError):
    """An effect parameter is missing, mistyped or out of range."""


class PipelineError(DitherStudioError):
    """A pipeline description is malformed or references unknown effects."""


class ProjectError(DitherStudioError):
    """A project file is malformed or cannot be written."""


class BatchError(DitherStudioError):
    """A batch job is misconfigured or cannot be started."""


class RenderCancelled(DitherStudioError):
    """Rendering was cancelled by the user."""

    def __init__(self, message: str = "Рендеринг отменён") -> None:
        super().__init__(message)
