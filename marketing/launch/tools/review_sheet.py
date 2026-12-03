"""Contact sheet of the built marketing assets, for visual review."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

LAUNCH = Path(__file__).resolve().parents[3] / "marketing" / "launch"
ASSETS = LAUNCH / "assets"
OUT = LAUNCH / ".cache" / "review"
FONT = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 14)
TILE = 380


def sheet(files: list[Path], title: str, cols: int = 4) -> Path:
    rows = (len(files) + cols - 1) // cols
    cell_w, cell_h = TILE + 16, TILE + 46
    img = Image.new("RGB", (cell_w * cols, cell_h * rows + 40), (20, 17, 20))
    draw = ImageDraw.Draw(img)
    draw.text((10, 10), title, fill=(244, 208, 224), font=FONT)
    for index, path in enumerate(files):
        col, row = index % cols, index // cols
        x, y = col * cell_w + 8, row * cell_h + 40 + 8
        with Image.open(path) as im:
            im = im.convert("RGB")
            im.thumbnail((TILE, TILE), Image.LANCZOS)
            img.paste(im, (x, y))
        draw.text((x, y + TILE + 4), f"{path.name}  {path.stat().st_size // 1024} KB",
                  fill=(220, 220, 226), font=FONT)
    OUT.mkdir(parents=True, exist_ok=True)
    dst = OUT / f"{title.split()[0].lower()}-sheet.png"
    img.save(dst)
    return dst


if __name__ == "__main__":
    print(sheet(sorted((ASSETS / "showcase").glob("*.webp")), "showcase cards", 4))
    print(sheet(sorted((ASSETS / "pairs").glob("*.webp")), "pairs", 3))
    print(sheet(sorted((ASSETS / "presets").glob("*.webp")), "presets", 3))
    print(sheet(sorted((ASSETS / "hero").glob("*.webp")), "hero", 1))
