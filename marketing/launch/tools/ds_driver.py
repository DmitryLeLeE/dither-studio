"""Drive the real Dither Studio web app in Chromium.

Everything rendered by this module comes out of the product itself: the same
`docs/app/` build that GitHub Pages serves, the same Web Worker pipeline, the
same export code. No mock-ups, no re-implemented algorithms.

Public API:

    with Driver() as drv:
        drv.load_photo("marketing/launch/source-photos/nebula-hubble-pdm.jpg")
        png = drv.render([{"effect": "dither.ordered", "params": {"matrix": 8}}])
        drv.screenshot("out/app.png")

CLI:  python marketing/launch/tools/ds_driver.py --self-test
"""

from __future__ import annotations

import base64
import io
import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[3]
TOOLS = ROOT / "tools"
CACHE = Path(__file__).resolve().parents[1] / ".cache"
PREPARED = CACHE / "prepared"
PORT = 8131

JS_LOAD = """
async (payload) => {
  const ds = window.DSAPP;
  const bin = atob(payload.b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const file = new File([bytes], payload.name, { type: payload.mime });
  await ds.loadFile(file);
  if (!ds.state.sourceCanvas) throw new Error('source did not load');
  return { w: ds.state.sourceWidth, h: ds.state.sourceHeight, name: ds.state.sourceName };
}
"""

JS_RENDER = """
async (payload) => {
  const ds = window.DSAPP;
  ds.state.pipeline.length = 0;
  ds.state.selected = null;
  // PRESETS[key].steps is a list of [effect, params] pairs; hand-built specs use objects.
  for (const rawStep of payload.steps) {
    const s = Array.isArray(rawStep)
      ? { effect: rawStep[0], params: rawStep[1] || {} }
      : rawStep;
    const step = ds.makeStep(s.effect, s.params || {});
    if (s.opacity != null) step.opacity = s.opacity;
    if (s.blend) step.blend = s.blend;
    ds.state.pipeline.push(step);
  }
  if (payload.selectLast) ds.state.selected = ds.state.pipeline.length
    ? ds.state.pipeline[ds.state.pipeline.length - 1].uid : null;
  ds.refreshAfterPipeline();
  const started = performance.now();
  const res = await ds.renderFullResult();
  const elapsed = performance.now() - started;
  const canvas = document.createElement('canvas');
  canvas.width = res.width;
  canvas.height = res.height;
  const ctx = canvas.getContext('2d');
  ctx.putImageData(new ImageData(new Uint8ClampedArray(res.data), res.width, res.height), 0, 0);
  return { w: res.width, h: res.height, ms: Math.round(elapsed), url: canvas.toDataURL('image/png') };
}
"""

JS_PRESET_STEPS = """
(key) => {
  const ds = window.DSAPP;
  const def = ds.PRESETS[key];
  if (!def) return null;
  return { label: def.label || key, category: def.category || '', steps: def.steps || [] };
}
"""

JS_EFFECT_LIST = """
() => {
  const ds = window.DSAPP;
  const out = [];
  const A = ds.A;
  const reg = A.effects || A.registry || {};
  const entries = Array.isArray(reg) ? reg.map(e => [e.key || e.id, e]) : Object.entries(reg);
  const t = (window.DS_I18N && window.DS_I18N.t) ? window.DS_I18N.t : (x => x);
  for (const [key, def] of entries) {
    out.push({ key, category: def.category || def.cat || '', title: t(def.title || def.name || key),
               params: (def.params || []).map(p => ({ key: p.key, label: t(p.label || p.key), type: p.type })) });
  }
  return out;
}
"""

JS_LANG = """
(lang) => { if (window.DS_I18N) { window.DS_I18N.setLanguage(lang); return window.DS_I18N.language; }
  return 'n/a'; }
"""


def _wait_for_server(port: int, timeout: float = 25.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("web server did not start")


def prepare_photo(src: str | Path, max_px: int = 1600, out_dir: Path | None = None) -> Path:
    """Resize a source photo once so that every experiment uses the same pixels."""

    from PIL import Image

    src = Path(src)
    PREPARED.mkdir(parents=True, exist_ok=True)
    target_dir = out_dir or PREPARED
    target_dir.mkdir(parents=True, exist_ok=True)
    dst = target_dir / f"{src.stem}-{max_px}.jpg"
    if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
        return dst
    with Image.open(src) as im:
        im = im.convert("RGB")
        width, height = im.size
        scale = min(1.0, max_px / max(width, height))
        if scale < 1.0:
            im = im.resize((round(width * scale), round(height * scale)), Image.LANCZOS)
        im.save(dst, "JPEG", quality=94, subsampling=0)
    return dst


class Driver:
    def __init__(self, port: int = PORT, viewport: tuple[int, int] = (1600, 1000), dpr: float = 2.0):
        self.port = port
        self.viewport = viewport
        self.dpr = dpr
        self.url = f"http://127.0.0.1:{port}/app/"
        self.server: subprocess.Popen | None = None
        self._pw = None
        self.browser = None
        self.page = None
        self.external_requests: list[str] = []
        self.page_errors: list[str] = []

    # ------------------------------------------------------------------ setup
    def __enter__(self) -> "Driver":
        from playwright.sync_api import sync_playwright

        self.server = subprocess.Popen(
            [sys.executable, str(TOOLS / "serve_web.py"), "--port", str(self.port)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            cwd=str(ROOT),
        )
        _wait_for_server(self.port)
        self._pw = sync_playwright().start()
        self.browser = self._pw.chromium.launch(headless=True)
        context = self.browser.new_context(
            viewport={"width": self.viewport[0], "height": self.viewport[1]},
            device_scale_factor=self.dpr,
        )
        self.page = context.new_page()
        self.page.on("pageerror", lambda e: self.page_errors.append(str(e)))
        self.page.on("request", self._on_request)
        # The app asks `confirm()` before replacing an image with unsaved changes;
        # headless Playwright dismisses dialogs by default, which silently cancelled
        # every load after the first one.
        self.page.on("dialog", lambda dialog: dialog.accept())
        self.page.goto(self.url, wait_until="networkidle")
        self.page.wait_for_function("() => window.DSAPP && window.DSAPP.state", timeout=40_000)
        self.page.wait_for_function(
            "() => !document.querySelector('#exportBtn').disabled", timeout=40_000
        )
        self.set_lang("en")
        return self

    def __exit__(self, *exc_info) -> None:
        try:
            if self.browser:
                self.browser.close()
        finally:
            if self._pw:
                self._pw.stop()
            if self.server:
                self.server.terminate()
                try:
                    self.server.wait(timeout=5)
                except Exception:
                    self.server.kill()
        return False

    def _on_request(self, request) -> None:
        url = request.url
        if url.startswith(f"http://127.0.0.1:{self.port}") or url.startswith("data:") or url.startswith("blob:"):
            return
        self.external_requests.append(url)

    # ------------------------------------------------------------------ calls
    def set_lang(self, lang: str) -> str:
        return self.page.evaluate(JS_LANG, lang)

    def effects(self) -> list[dict[str, Any]]:
        return self.page.evaluate(JS_EFFECT_LIST)

    def preset(self, key: str) -> dict[str, Any] | None:
        return self.page.evaluate(JS_PRESET_STEPS, key)

    def load_photo(self, path: str | Path, max_px: int = 1600) -> dict[str, Any]:
        photo = prepare_photo(path, max_px=max_px)
        payload = {
            "b64": base64.b64encode(photo.read_bytes()).decode("ascii"),
            "name": photo.name,
            "mime": "image/jpeg",
        }
        info = self.page.evaluate(JS_LOAD, payload)
        info["file"] = str(photo)
        return info

    def render(self, steps: Iterable[dict[str, Any]], select_last: bool = False) -> bytes:
        payload = {"steps": list(steps), "selectLast": select_last}
        result = self.page.evaluate(JS_RENDER, payload)
        raw = base64.b64decode(result["url"].split(",", 1)[1])
        self.last_render = {"w": result["w"], "h": result["h"], "ms": result["ms"], "bytes": len(raw)}
        return raw

    def render_preset(self, key: str) -> bytes:
        defn = self.preset(key)
        if not defn:
            raise KeyError(f"unknown preset {key}")
        return self.render(defn["steps"], select_last=True)

    def screenshot(self, path: str | Path, full_page: bool = False) -> Path:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        self.page.screenshot(path=str(path), full_page=full_page)
        return path

    def wait_idle(self, timeout: int = 60_000) -> None:
        self.page.wait_for_function(
            "() => !document.querySelector('#statusText').textContent.includes('Рендер')",
            timeout=timeout,
        )
        self.page.wait_for_timeout(150)


def save_png(raw: bytes, path: str | Path) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw)
    return path


def self_test() -> int:
    photo = ROOT / "marketing" / "launch" / "source-photos" / "nebula-hubble-pdm.jpg"
    out = CACHE / "selftest-ordered.png"
    with Driver() as drv:
        info = drv.load_photo(photo, max_px=1200)
        print("source:", info)
        print("effects:", len(drv.effects()))
        raw = drv.render([{"effect": "dither.ordered", "params": {"matrix": 8}}])
        save_png(raw, out)
        print("render:", drv.last_render, "->", out)
        raw = drv.render_preset("riso_two_ink")
        save_png(raw, CACHE / "selftest-preset.png")
        print("preset render:", drv.last_render)
        print("external requests:", drv.external_requests or "none")
        print("page errors:", drv.page_errors or "none")
    print(json.dumps({"ok": True}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(self_test())
