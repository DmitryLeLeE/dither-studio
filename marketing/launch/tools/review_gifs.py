"""Review sheet for GIFs: sample frames from every animation."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageSequence

LAUNCH = Path(__file__).resolve().parents[3] / "marketing" / "launch"
GIFS = LAUNCH / "gifs"
OUT = LAUNCH / ".cache" / "review" / "gifs-sheet.png"
FONT = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 14)

files = sorted(GIFS.glob("*.gif"))
cols = 4
thumb_w = 360
rows = len(files)
sheet = Image.new("RGB", (cols * (thumb_w + 12) + 12, rows * 310 + 20), (20, 17, 20))
draw = ImageDraw.Draw(sheet)
for row, path in enumerate(files):
    with Image.open(path) as im:
        frames = [f.convert("RGB") for f in ImageSequence.Iterator(im)]
        picks = [frames[i] for i in (0, len(frames) // 3, 2 * len(frames) // 3, len(frames) - 1)]
        draw.text((12, row * 310 + 2), f"{path.name} — {path.stat().st_size // 1024} KB, "
                                      f"{len(frames)} frames, {im.info.get('duration')} ms/frame",
                  fill=(244, 208, 224), font=FONT)
        for col, frame in enumerate(picks):
            frame = frame.copy()
            frame.thumbnail((thumb_w, 280), Image.LANCZOS)
            sheet.paste(frame, (12 + col * (thumb_w + 12), row * 310 + 22))
OUT.parent.mkdir(parents=True, exist_ok=True)
sheet.save(OUT)
print(OUT)
