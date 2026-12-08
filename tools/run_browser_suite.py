"""Run the full browser verification suite sequentially without installing browsers."""

from __future__ import annotations

import argparse
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

SCRIPTS: list[list[str]] = [
    ["tools/web_smoke.py"],
    ["tools/web_phase1_check.py"],
    ["tools/web_mask_check.py"],
    ["tools/web_mask_edit_check.py"],
    ["tools/web_ui_check.py"],
    ["tools/web_phase2_check.py"],
    ["tools/web_phase3_check.py"],
    ["tools/web_phase4_check.py"],
    ["tools/web_export_exif_check.py"],
    ["tools/web_phase5_check.py"],
    ["tools/web_phase6_check.py", "--skip-live"],
    ["tools/svg_visual_check.py"],
]


def main() -> int:
    parser = argparse.ArgumentParser(description="Run all browser verification checks")
    parser.add_argument("--chromium", default="", help="Optional browser executable path")
    args = parser.parse_args()

    total_start = time.perf_counter()
    for entry in SCRIPTS:
        cmd = [sys.executable, str(ROOT / entry[0]), *entry[1:]]
        if args.chromium:
            cmd.extend(["--chromium", args.chromium])
        t0 = time.perf_counter()
        print(f"=== Running {entry[0]} ===", flush=True)
        res = subprocess.run(cmd, cwd=str(ROOT))
        dt = time.perf_counter() - t0
        if res.returncode != 0:
            print(f"FAIL {entry[0]} ({dt:.1f}s, exit={res.returncode})", file=sys.stderr)
            return res.returncode
        print(f"PASS {entry[0]} ({dt:.1f}s)", flush=True)

    total = time.perf_counter() - total_start
    print(f"All {len(SCRIPTS)} browser suites passed in {total:.1f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
