"""Extract frames from the rendered videos and build a review contact sheet."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

LAUNCH = Path(__file__).resolve().parents[1]
OUT = LAUNCH / ".cache" / "review"
FONT = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 16)


def grab(video: Path, times: list[float], out_dir: Path) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    files = []
    for stamp in times:
        target = out_dir / f"{stamp:05.2f}.png"
        if not target.exists():
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{stamp}", "-i", str(video),
                            "-frames:v", "1", str(target)], check=True)
        files.append(target)
    return files


def sheet(files: list[Path], title: str, cols: int = 5) -> Path:
    thumb_w, thumb_h = 300, 533
    rows = (len(files) + cols - 1) // cols
    img = Image.new("RGB", (cols * (thumb_w + 10) + 10, rows * (thumb_h + 34) + 34), (18, 16, 20))
    draw = ImageDraw.Draw(img)
    draw.text((10, 8), title, fill=(244, 208, 224), font=FONT)
    for index, path in enumerate(files):
        col, row = index % cols, index // cols
        x, y = 10 + col * (thumb_w + 10), 34 + row * (thumb_h + 34)
        with Image.open(path) as im:
            im = im.convert("RGB").resize((thumb_w, thumb_h), Image.LANCZOS)
            img.paste(im, (x, y))
        draw.text((x, y + thumb_h + 6), path.stem + " s", fill=(212, 212, 218), font=FONT)
    dst = OUT / (title.split()[0].lower() + "-sheet.png")
    dst.parent.mkdir(parents=True, exist_ok=True)
    img.save(dst)
    return dst


if __name__ == "__main__":
    video = LAUNCH / "video" / "dither-studio-demo-9x16.mp4"
    times = [0.5, 2.4, 4.5, 6.5, 8.2, 11.0, 13.6, 16.0, 18.4, 20.0,
             22.5, 25.0, 27.6, 30.0, 33.0, 35.5]
    files = grab(video, times, LAUNCH / ".cache" / "review" / "frames")
    print(sheet(files, "main video"))
    short = LAUNCH / "video" / "dither-studio-demo-15s.mp4"
    sfiles = grab(short, [0.4, 2.0, 4.0, 6.0, 7.5, 9.0, 10.5, 12.0, 14.0],
                  LAUNCH / ".cache" / "review" / "frames-short")
    print(sheet(sfiles, "short video", 5))
