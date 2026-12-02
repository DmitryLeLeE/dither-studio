"""Generate binary assets that ship with the package.

Usage:
    .venv\\Scripts\\python.exe tools\\make_assets.py
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ditherstudio.core.bluenoise import (  # noqa: E402
    BLUE_NOISE_SEED,
    BLUE_NOISE_SIZE,
    generate_blue_noise,
)


def main() -> int:
    asset_dir = ROOT / "ditherstudio" / "assets"
    asset_dir.mkdir(parents=True, exist_ok=True)
    mask = generate_blue_noise(BLUE_NOISE_SIZE, BLUE_NOISE_SEED)
    data = np.rint(mask * 255.0).astype(np.uint8)
    path = asset_dir / "blue_noise_256.png"
    Image.fromarray(data, mode="L").save(path, format="PNG", optimize=True)
    print(f"written {path.relative_to(ROOT)} ({data.shape[1]}x{data.shape[0]})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
