"""Serve the static GitHub Pages site locally with correct JavaScript MIME types.

GitHub Pages serves ``.js`` as ``application/javascript``.  On Windows the
stdlib registry sometimes maps ``.js`` to ``text/plain``, which makes a Web
Worker fail with "MIME type not executable".  This tiny server avoids that
difference during local testing.

Usage:
    python tools/serve_web.py --port 8000
"""

from __future__ import annotations

import argparse
import mimetypes
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[1] / "docs"
    if not (root / "index.html").is_file():
        raise SystemExit(f"docs/index.html not found under {root}")

    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    mimetypes.add_type("image/svg+xml", ".svg")
    mimetypes.add_type("application/json", ".json")

    handler = partial(SimpleHTTPRequestHandler, directory=str(root))
    server = ThreadingHTTPServer((args.host, args.port), handler)
    print(f"Dither Studio site: http://{args.host}:{args.port}/")
    print(f"Web app:             http://{args.host}:{args.port}/app/")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
