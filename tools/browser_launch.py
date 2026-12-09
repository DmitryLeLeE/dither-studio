"""Shared Playwright browser launcher for local Edge and CI Chromium.

On Windows, prefers the already-installed system Microsoft Edge
(``channel="msedge"``) so local smoke and QA runs never require downloading
Playwright's Chromium archive. Never triggers automatic browser installation.
"""

from __future__ import annotations

import os
import shutil
import sys
import time
import urllib.request
from pathlib import Path
from typing import Any


def _find_edge_installed() -> bool:
    if shutil.which("msedge"):
        return True
    candidates = [
        Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("PROGRAMFILES", "")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
    ]
    return any(p.is_file() for p in candidates)


def _find_local_chromium() -> str:
    cache = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"
    if cache.is_dir():
        candidates = sorted(
            cache.glob("chromium-*/chrome-win64/chrome.exe"),
            key=lambda path: path.stat().st_mtime,
            reverse=True,
        )
        if candidates:
            return str(candidates[0])
    return ""


def build_launch_options(
    explicit_chromium: str = "",
    *,
    headless: bool = True,
    args: list[str] | None = None,
) -> dict[str, Any]:
    """Return kwargs for ``playwright.chromium.launch(**opts)`` without downloading."""
    opts: dict[str, Any] = {"headless": headless}
    if args:
        opts["args"] = list(args)

    explicit = explicit_chromium or os.environ.get("DITHER_STUDIO_BROWSER_PATH", "").strip()
    if explicit:
        if not Path(explicit).is_file():
            raise RuntimeError(
                f"Browser executable not found: {explicit}. "
                "Check --chromium / DITHER_STUDIO_BROWSER_PATH."
            )
        opts["executable_path"] = explicit
        return opts

    channel = os.environ.get("DITHER_STUDIO_BROWSER_CHANNEL", "").strip()
    if channel:
        opts["channel"] = channel
        return opts

    if sys.platform == "win32":
        if _find_edge_installed():
            opts["channel"] = "msedge"
            return opts
        local_chromium = _find_local_chromium()
        if local_chromium:
            opts["executable_path"] = local_chromium
            return opts
        raise RuntimeError(
            "Microsoft Edge is not installed and no local Playwright Chromium was found. "
            "Install Microsoft Edge or run `npm run setup:browsers` "
            "(`python -m playwright install chromium`) manually."
        )

    return opts


def launch_browser(
    playwright: Any,
    explicit_chromium: str = "",
    *,
    headless: bool = True,
    args: list[str] | None = None,
):
    """Launch browser using local Edge on Windows or preinstalled Chromium on CI."""
    opts = build_launch_options(explicit_chromium, headless=headless, args=args)
    try:
        return playwright.chromium.launch(**opts)
    except Exception as exc:
        msg = str(exc)
        if "Executable doesn't exist" in msg or "channel" in msg.lower():
            raise RuntimeError(
                f"Failed to launch browser ({opts}): {exc}\n"
                "Do not auto-download in smoke tests. On Windows, ensure Microsoft Edge "
                "is installed; on Linux/CI, run `npm run setup:browsers` or use the "
                "Playwright container image."
            ) from exc
        raise


def wait_for_server(port: int = 8768, timeout: float = 20.0, path: str = "/app/") -> None:
    """Wait until the local HTTP server responds with HTTP 200 (ignoring proxy env)."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    deadline = time.time() + timeout
    url = f"http://127.0.0.1:{port}{path}"
    while time.time() < deadline:
        try:
            with opener.open(url, timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("local web server did not start")


def wait_for_js(page: Any, expr: str, arg: Any = None, *, timeout: int = 30_000) -> Any:
    """Poll ``page.evaluate`` without triggering CSP ``unsafe-eval`` in ``waitForFunction``."""
    deadline = time.monotonic() + (timeout / 1000.0)
    while True:
        res = page.evaluate(expr) if arg is None else page.evaluate(expr, arg)
        if res:
            return res
        if time.monotonic() >= deadline:
            raise TimeoutError(f"Timed out after {timeout}ms waiting for JS condition")
        page.wait_for_timeout(100)
