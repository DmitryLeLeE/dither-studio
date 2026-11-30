"""Локальный статический сервер для веб-версии (многопоточный).

Обычный `python -m http.server` однопоточный: когда Worker запрашивает сразу
несколько скриптов (`importScripts`), сервер может оборвать соединение, и
браузер уходит в «JS fallback». Этот сервер обслуживает запросы параллельно —
как GitHub Pages.

Запуск:  .venv\\Scripts\\python.exe tools\\serve_web.py --port 8123
"""

from __future__ import annotations

import argparse
import functools
import http.server
import socketserver
from pathlib import Path


class ThreadedHandler(http.server.SimpleHTTPRequestHandler):
    """Тише логирует и не кеширует, чтобы правки подхватывались сразу."""

    # На Windows реестр отдаёт .js как text/plain, и браузер отказывается
    # грузить такой файл через importScripts — Worker падает, приложение уходит
    # в JS fallback. Задаём типы явно, как на GitHub Pages.
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".json": "application/json",
        ".svg": "image/svg+xml",
        ".wasm": "application/wasm",
    }

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format: str, *args) -> None:  # noqa: A002 - имя из stdlib
        if "--verbose" in getattr(self.server, "flags", ()):
            super().log_message(format, *args)


class ThreadedServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main() -> int:
    parser = argparse.ArgumentParser(description="Статический сервер для docs/")
    parser.add_argument("--port", type=int, default=8123)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--root", default=None, help="по умолчанию <repo>/docs")
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args()
    root = Path(args.root) if args.root else Path(__file__).resolve().parent.parent / "docs"
    handler = functools.partial(ThreadedHandler, directory=str(root))
    server = ThreadedServer((args.host, args.port), handler)
    server.flags = ("--verbose",) if args.verbose else ()
    print(f"serving {root} on http://{args.host}:{args.port}/app/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
