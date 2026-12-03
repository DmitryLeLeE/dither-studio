"""Probe: drive the real Dither Studio web app in Chromium and read its registries.

Only writes a single test PNG into marketing/launch/.cache/.
"""

from __future__ import annotations

import base64
import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
PORT = 8131
CACHE = Path(__file__).resolve().parents[1] / ".cache"

JS_RENDER = """
async (payload) => {
  const ds = window.DSAPP;
  const bin = atob(payload.b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const file = new File([bytes], payload.name, { type: payload.mime });
  await ds.loadFile(file);
  if (!ds.state.sourceCanvas) throw new Error('no source canvas');
  ds.state.pipeline.length = 0;
  ds.state.selected = null;
  for (const s of payload.steps) ds.state.pipeline.push(ds.makeStep(s.effect, s.params || {}));
  ds.refreshAfterPipeline();
  const res = await ds.renderFullResult();
  const canvas = document.createElement('canvas');
  canvas.width = res.width;
  canvas.height = res.height;
  const ctx = canvas.getContext('2d');
  ctx.putImageData(new ImageData(new Uint8ClampedArray(res.data), res.width, res.height), 0, 0);
  return { w: res.width, h: res.height, url: canvas.toDataURL('image/png') };
}
"""

JS_REGISTRY = """
() => {
  const ds = window.DSAPP;
  const out = { effects: [], presets: [], keys: Object.keys(ds.A || {}) };
  const reg = (ds.A && (ds.A.EFFECTS || ds.A.registry || ds.A.effects)) || null;
  if (reg) {
    const entries = Array.isArray(reg) ? reg.map(e => [e.key || e.id, e]) : Object.entries(reg);
    for (const [key, def] of entries) {
      out.effects.push({
        key: key,
        cat: def && (def.category || def.cat) || '',
        title: def && (def.title || def.name || '') || '',
        defaults: (ds.A.defaults ? ds.A.defaults(key) : null)
      });
    }
  }
  if (ds.PRESETS) {
    for (const [key, def] of Object.entries(ds.PRESETS)) {
      out.presets.push({ key: key, label: (def && (def.label || def.title)) || key,
                         cat: (def && def.category) || '', steps: (def && def.steps || []).length });
    }
  }
  out.canvas = { w: ds.state.sourceWidth, h: ds.state.sourceHeight };
  return out;
}
"""


def wait_for_server(port: int, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("server did not start")


def main() -> int:
    from playwright.sync_api import sync_playwright

    CACHE.mkdir(parents=True, exist_ok=True)
    server = subprocess.Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(PORT)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        cwd=str(ROOT),
    )
    try:
        wait_for_server(PORT)
        photo = ROOT / "marketing" / "launch" / "source-photos" / "facade-cc0.jpg"
        payload = {
            "b64": base64.b64encode(photo.read_bytes()).decode("ascii"),
            "name": "src.jpg",
            "mime": "image/jpeg",
            "steps": [{"effect": "dither.ordered", "params": {}}],
        }
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{PORT}/app/", wait_until="networkidle")
            page.wait_for_function("() => window.DSAPP && window.DSAPP.state", timeout=30_000)
            page.wait_for_function(
                "() => !document.querySelector('#exportBtn').disabled", timeout=30_000
            )
            reg = page.evaluate(JS_REGISTRY)
            (CACHE / "registry.json").write_text(
                json.dumps(reg, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            print(f"effects: {len(reg['effects'])}, presets: {len(reg['presets'])}")
            print("registry sample:", json.dumps(reg["effects"][:3], ensure_ascii=False))

            result = page.evaluate(JS_RENDER, payload)
            url = result["url"]
            raw = base64.b64decode(url.split(",", 1)[1])
            out = CACHE / "probe-ordered.png"
            out.write_bytes(raw)
            print(f"rendered {result['w']}x{result['h']} -> {out} ({len(raw)} bytes)")
            if errors:
                print("PAGE ERRORS:", errors)
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
