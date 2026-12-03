"""Split a tall page screenshot into reviewable chunks."""

from pathlib import Path

from PIL import Image

SITE = Path(__file__).resolve().parents[1] / ".cache" / "site"


def split(name: str, chunks: int = 4, width: int = 1100) -> list[Path]:
    with Image.open(SITE / f"{name}.png") as im:
        im = im.convert("RGB")
        scale = width / im.width
        im = im.resize((width, round(im.height * scale)), Image.LANCZOS)
        step = im.height // chunks
        out = []
        for index in range(chunks):
            top = index * step
            bottom = im.height if index == chunks - 1 else (index + 1) * step
            part = im.crop((0, top, im.width, bottom))
            path = SITE / f"{name}-part{index + 1}.png"
            part.save(path)
            out.append(path)
        return out


if __name__ == "__main__":
    for path in split("en-desktop", 4):
        print(path)
