"""Compose the vertical promo video (1080x1920, 30 fps) from real product output.

Sources, all genuine:
  * artwork rendered by the web build (marketing/launch/.cache/video/art)
  * interface screenshots of the same build (ui-main.png, ui-params.png, ui-export.png)
  * screen recording of a real interaction session (screen.webm + actions.json)

The composition (cards, captions, zooms, transitions) is written here and piped
to ffmpeg as raw frames; the audio bed is synthesised with numpy, so no
third-party music is used.

Usage:
    python marketing/launch/tools/build_video.py            # both cuts
    python marketing/launch/tools/build_video.py --main     # 9:16 only
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))

LAUNCH = Path(__file__).resolve().parents[1]
CACHE = LAUNCH / ".cache" / "video"
ART = CACHE / "art"
CARDS = CACHE / "cards"
SRC = CACHE / "src"
VIDEO = LAUNCH / "video"
FRAMES = CACHE / "frames"

W, H, FPS = 1080, 1920, 30
INK = (31, 21, 25)
INK_2 = (44, 30, 36)
CREAM = (247, 220, 230)
ROSE = (166, 43, 88)
ROSE_BRIGHT = (230, 122, 160)
MUTED = (176, 152, 162)

FONT_BOLD = r"C:\Windows\Fonts\arialbd.ttf"
FONT_REG = r"C:\Windows\Fonts\arial.ttf"

# Кропы скриншотов 1440x900: показываем то, о чём говорит подпись, а не всю
# панель целиком — иначе на телефоне ничего не разглядеть.
CROP_APP = (300, 40, 1440, 900)
CROP_PARAMS = (330, 50, 1440, 900)
CROP_MASK = (360, 60, 1250, 900)
CROP_EXPORT = (430, 110, 1190, 880)


def font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, size)


def rounded(img: Image.Image, radius: int) -> Image.Image:
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, img.width - 1, img.height - 1),
                                           radius=radius, fill=255)
    out = img.convert("RGB").copy()
    out.putalpha(mask)
    return out


def paste_card(canvas: Image.Image, img: Image.Image, box: tuple[int, int, int, int],
               radius: int = 26, shadow: int = 34) -> None:
    x, y, w, h = box
    scaled = img.convert("RGB").resize((w, h), Image.LANCZOS)
    card = rounded(scaled, radius)
    if shadow:
        pad = shadow * 2
        shade = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
        ImageDraw.Draw(shade).rounded_rectangle(
            (pad, pad, pad + w, pad + h), radius=radius, fill=(0, 0, 0, 155)
        )
        canvas.paste(shade.filter(ImageFilter.GaussianBlur(shadow)),
                     (x - pad, y - pad + shadow // 2), shade)
    canvas.paste(card, (x, y), card)


def gradient_bg() -> Image.Image:
    top, bottom = np.array(INK, dtype=np.float32), np.array(INK_2, dtype=np.float32)
    ramp = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    rows = (top[None, :] * (1 - ramp) + bottom[None, :] * ramp).astype(np.uint8)
    return Image.fromarray(np.repeat(rows[:, None, :], W, axis=1), "RGB")


BG = gradient_bg()


def kicker(draw: ImageDraw.ImageDraw, xy, text: str, color=ROSE_BRIGHT) -> None:
    f = font(28)
    x, y = xy
    for char in text:
        draw.text((x, y), char, font=f, fill=color)
        x += draw.textlength(char, font=f) + 4


def chip(draw: ImageDraw.ImageDraw, xy, text: str, size: int = 30) -> None:
    f = font(size)
    w = draw.textlength(text, font=f) + 44
    x, y = xy
    draw.rounded_rectangle((x, y, x + w, y + 62), radius=31, fill=(28, 18, 22), outline=ROSE,
                           width=2)
    draw.text((x + 22, y + 13), text, font=f, fill=CREAM)


def ease(t: float) -> float:
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def ken_burns(img: Image.Image, t: float, zoom_from=1.0, zoom_to=1.07,
              box=(W, H)) -> Image.Image:
    z = zoom_from + (zoom_to - zoom_from) * ease(t)
    w, h = img.size
    bw, bh = box
    scale = max(bw / w, bh / h) * z
    scaled = img.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
    left = (scaled.width - bw) // 2
    top = (scaled.height - bh) // 2
    return scaled.crop((left, top, left + bw, top + bh))


def card_block(canvas: Image.Image, img: Image.Image | Path, top: int, width: int,
               crop_box: tuple[int, int, int, int] | None = None) -> int:
    """Place a UI card centered horizontally; returns its bottom edge."""

    if isinstance(img, Path):
        img = Image.open(img)
    if crop_box:
        img = img.crop(crop_box)
    height = int(width * img.height / img.width)
    paste_card(canvas, img, ((W - width) // 2, top, width, height))
    return top + height


def top_rule(canvas: Image.Image) -> None:
    ImageDraw.Draw(canvas).rectangle((0, 0, W, 6), fill=ROSE)


# --------------------------------------------------------------------------- scenes
def scene_hook(t: float) -> Image.Image:
    """Before -> after wipe on the portrait card."""

    canvas = BG.copy()
    top_rule(canvas)
    original = Image.open(SRC / "portrait-1200x900.jpg")
    after_src = Image.open(CARDS / "portrait-atkinson.png")
    card_w = 1000
    card_h = int(card_w * 900 / 1200)
    x = (W - card_w) // 2
    y = 700
    paste_card(canvas, original, (x, y, card_w, card_h))
    wipe = ease((t - 0.5) / 0.6)
    if wipe > 0:
        after = rounded(after_src.convert("RGB").resize((card_w, card_h), Image.LANCZOS), 26)
        cut = int(card_w * wipe)
        if cut > 0:
            piece = after.crop((0, 0, cut, card_h))
            canvas.paste(piece, (x, y), piece)
            ImageDraw.Draw(canvas).line((x + cut, y, x + cut, y + card_h),
                                        fill=ROSE_BRIGHT, width=7)
    alpha = int(255 * ease((t - 0.9) / 0.55))
    if alpha > 0:
        layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        kicker(d, (90, 235), "DITHER STUDIO")
        d.text((90, 290), "Turn photos", font=font(94), fill=CREAM + (alpha,))
        d.text((90, 395), "into pixel art.", font=font(94), fill=CREAM + (alpha,))
        d.text((90, 1560), "Real render of a real photo — no mock-up", font=font(34, False),
               fill=MUTED + (alpha,))
        layer2 = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        chip(ImageDraw.Draw(layer2), (90, 1640), "1-bit · Atkinson")
        canvas = Image.alpha_composite(canvas.convert("RGBA"), layer)
        canvas = Image.alpha_composite(canvas, layer2).convert("RGB")
    return canvas


def scene_app(t: float) -> Image.Image:
    canvas = BG.copy()
    top_rule(canvas)
    draw = ImageDraw.Draw(canvas)
    kicker(draw, (90, 250), "MEET THE TOOL")
    draw.text((90, 305), "Meet Dither", font=font(92), fill=CREAM)
    draw.text((90, 410), "Studio.", font=font(92), fill=CREAM)
    draw.text((90, 545), "web app · Windows build", font=font(34, False), fill=MUTED)
    zoom = 1.0 + 0.03 * ease(t)
    bottom = card_block(canvas, CACHE / "ui-main.png", 690, int(1000 * zoom), CROP_APP)
    chip(draw, (90, bottom + 70), "Open in a tab — nothing to install")
    return canvas


EFFECT_SEQUENCE = [
    ("facade-onebit", "1-Bit Ink"),
    ("facade-chars", "Character print"),
    ("facade-crosshatch", "Crosshatch"),
    ("nebula-neon", "Neon Noir"),
    ("nebula-duotone", "Duotone"),
    ("nebula-sort", "Pixel sort"),
]


def scene_effects(t: float) -> Image.Image:
    per = 1.0
    index = min(len(EFFECT_SEQUENCE) - 1, int(t / per))
    local = (t - index * per) / per
    key, label = EFFECT_SEQUENCE[index]
    frame = ken_burns(Image.open(ART / f"{key}.png"), local, 1.0, 1.08)
    flash = 1 - ease(min(1.0, local * 6))
    if flash > 0.02:
        overlay = Image.new("RGBA", (W, H), (255, 240, 246, int(64 * flash)))
        frame = Image.alpha_composite(frame.convert("RGBA"), overlay).convert("RGB")
    band = Image.new("RGBA", (W, 250), (12, 8, 10, 195))
    frame.paste(band, (0, 0), band)
    d = ImageDraw.Draw(frame)
    kicker(d, (90, 60), "EFFECTS")
    d.text((90, 105), "35 effects", font=font(74), fill=CREAM)
    d.text((90, 190), "colour, print, retro, glitch", font=font(32, False), fill=MUTED)
    chip(d, (90, H - 200), label)
    return frame


def seg_frames(name: str) -> list[Image.Image]:
    return [Image.open(path) for path in sorted((FRAMES / name).glob("*.png"))]


def scene_controls(t: float, frames_a: list[Image.Image], frames_b: list[Image.Image]) -> Image.Image:
    canvas = BG.copy()
    top_rule(canvas)
    draw = ImageDraw.Draw(canvas)
    if t < 3.1:
        local = t / 3.1
        shot = frames_a[min(len(frames_a) - 1, int(local * len(frames_a)))]
        kicker(draw, (90, 250), "CONTROLS")
        draw.text((90, 305), "Every parameter", font=font(80), fill=CREAM)
        draw.text((90, 400), "is a slider", font=font(80), fill=CREAM)
        draw.text((90, 515), "pixel size · matrix · palette", font=font(32, False), fill=MUTED)
        bottom = card_block(canvas, shot, 640, 1010, CROP_PARAMS)
        chip(draw, (90, bottom + 70), "live preview while you drag")
    else:
        local = min(1.0, (t - 3.1) / 3.4)
        shot = frames_b[min(len(frames_b) - 1, int(local * len(frames_b)))]
        kicker(draw, (90, 250), "MASKS")
        draw.text((90, 305), "Limit an effect", font=font(80), fill=CREAM)
        draw.text((90, 400), "to one area", font=font(80), fill=CREAM)
        draw.text((90, 515), "drag the frame straight on the canvas", font=font(32, False),
                  fill=MUTED)
        bottom = card_block(canvas, shot, 640, 1010, CROP_MASK)
        chip(draw, (90, bottom + 70), "outside the mask the photo stays untouched")
    return canvas


def scene_compare(t: float) -> Image.Image:
    before = Image.open(SRC / "facade-1080x1920.jpg").convert("RGB")
    after = Image.open(ART / "facade-amber.png").convert("RGB")
    wipe = ease((t - 0.4) / 3.2)
    frame = before.copy()
    cut = int(W * wipe)
    if cut > 0:
        frame.paste(after.crop((0, 0, cut, H)), (0, 0))
        ImageDraw.Draw(frame).line((cut, 0, cut, H), fill=CREAM, width=8)
    band = Image.new("RGBA", (W, 300), (12, 8, 10, 200))
    frame.paste(band, (0, 0), band)
    draw = ImageDraw.Draw(frame)
    kicker(draw, (90, 60), "COMPARE")
    draw.text((W // 2, 110), "Before / After", font=font(76), fill=CREAM, anchor="mt")
    draw.text((W // 2, 205), "the comparison slider lives in the app", font=font(30, False),
              fill=MUTED, anchor="mt")
    if wipe > 0.06:
        draw.text((44, H - 150), "BEFORE", font=font(34), fill=CREAM)
    if wipe > 0.25:
        draw.text((W - 44, H - 150), "AFTER", font=font(34), fill=CREAM, anchor="rt")
    return frame


def scene_export(t: float) -> Image.Image:
    canvas = BG.copy()
    top_rule(canvas)
    draw = ImageDraw.Draw(canvas)
    kicker(draw, (90, 250), "EXPORT")
    draw.text((90, 305), "Export ready", font=font(84), fill=CREAM)
    draw.text((90, 320), "PNG · TIFF · SVG · PDF", font=font(44), fill=ROSE_BRIGHT)
    draw.text((90, 495), "CMYK plates · batch · 16-bit container", font=font(30, False),
              fill=MUTED)
    zoom = 1.0 + 0.04 * ease(t)
    bottom = card_block(canvas, CACHE / "ui-export.png", 600, int(1000 * zoom), CROP_EXPORT)
    chip(draw, (90, bottom + 70), "No upload — the file stays on your machine")
    return canvas


def scene_cta(t: float) -> Image.Image:
    canvas = BG.copy()
    top_rule(canvas)
    draw = ImageDraw.Draw(canvas)
    logo = Image.open(LAUNCH.parent.parent / "ditherstudio" / "assets" / "icon.png").convert("RGBA")
    logo = logo.resize((280, 280), Image.LANCZOS)
    canvas.paste(logo, ((W - 280) // 2, 380), logo)
    draw.text((W // 2, 720), "Create something", font=font(84), fill=CREAM, anchor="mt")
    draw.text((W // 2, 815), "different.", font=font(84), fill=ROSE_BRIGHT, anchor="mt")
    draw.text((W // 2, 950), "Dither Studio — try it now", font=font(42), fill=CREAM, anchor="mt")
    box_top = 1080
    for line, size in (
        ("dmitrylelee.github.io/dither-studio/app/", 38),
        ("github.com/DmitryLeLeE/dither-studio", 34),
    ):
        draw.rounded_rectangle((80, box_top, W - 80, box_top + 96), radius=20,
                               fill=(26, 17, 21), outline=ROSE, width=2)
        draw.text((W // 2, box_top + 48), line, font=font(size, False), fill=CREAM, anchor="mm")
        box_top += 118
    draw.text((W // 2, 1420), "Free web app · Windows 1.1.0 · source available",
              font=font(30, False), fill=MUTED, anchor="mt")
    return canvas


# --------------------------------------------------------------------------- timelines
def timeline_main() -> list[tuple]:
    return [
        ("hook", 3.4, scene_hook),
        ("app", 4.0, scene_app),
        ("effects", 7.2, scene_effects),
        ("controls", 6.6, None),
        ("compare", 5.4, scene_compare),
        ("export", 4.4, scene_export),
        ("cta", 5.4, scene_cta),
    ]


def timeline_short() -> list[tuple]:
    return [
        ("hook", 2.6, scene_hook),
        ("effects", 3.4, scene_effects),
        ("controls", 2.8, None),
        ("compare", 2.6, scene_compare),
        ("cta", 3.6, scene_cta),
    ]


def extract_segments() -> tuple[list[Image.Image], list[Image.Image]]:
    webm = CACHE / "screen.webm"
    marks = json.loads((CACHE / "actions.json").read_text(encoding="utf-8"))["marks"]
    times = {m["name"]: m["t"] for m in marks}
    ranges = {
        "params": (times["params"] - 0.2, times["params-sweep"] + 0.4),
        "mask": (times["mask"] - 0.3, times["export-dialog"] - 0.3),
    }
    result = []
    for name, (start, end) in ranges.items():
        folder = FRAMES / name
        folder.mkdir(parents=True, exist_ok=True)
        for old in folder.glob("*.png"):
            old.unlink()
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-ss", f"{max(0, start):.2f}", "-to", f"{end:.2f}",
             "-i", str(webm), "-r", "30", str(folder / "%04d.png")],
            check=True,
        )
        frames = seg_frames(name)
        print(f"segment {name}: {len(frames)} frames")
        result.append(frames)
    return result[0], result[1]


def render(timeline: list[tuple], out: Path, frames_a, frames_b) -> Path:
    out.parent.mkdir(parents=True, exist_ok=True)
    total = sum(round(duration * FPS) for _, duration, _ in timeline)
    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "22",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL)
    try:
        for name, duration, fn in timeline:
            for index in range(round(duration * FPS)):
                t = index / FPS
                frame = (scene_controls(t, frames_a, frames_b) if name == "controls" else fn(t))
                proc.stdin.write(np.asarray(frame.convert("RGB"), dtype=np.uint8).tobytes())
    finally:
        proc.stdin.close()
        code = proc.wait()
    if code != 0:
        raise RuntimeError(f"ffmpeg failed with code {code}")
    print(f"{out.name}: {total} frames, {total / FPS:.1f} s")
    return out


def make_audio(duration: float, out: Path) -> Path:
    """Soft synth bed: chord loop, gentle pulse, fade in/out. No external music."""

    sr = 48000
    n = int(sr * duration)
    t = np.arange(n) / sr
    rng = np.random.default_rng(7)
    pulse = (np.sin(2 * np.pi * 2.0 * t) > 0).astype(np.float32)
    pulse = np.convolve(pulse, np.ones(600) / 600, mode="same")
    chords = [(146.83, 220.00, 293.66), (130.81, 196.00, 261.63),
              (110.00, 164.81, 220.00), (146.83, 220.00, 293.66)]
    signal = np.zeros(n, dtype=np.float32)
    for index, chord in enumerate(chords):
        start = duration * index / len(chords)
        end = duration * (index + 1) / len(chords)
        span = (t >= start) & (t < end)
        local = t[span] - start
        span_len = end - start
        env = np.minimum(1.0, local / 0.9) * np.minimum(1.0, (span_len - local) / 0.9)
        part = np.zeros_like(local)
        for freq in chord:
            part += np.sin(2 * np.pi * freq * local).astype(np.float32) * 0.5
            part += np.sin(2 * np.pi * freq * 2 * local).astype(np.float32) * 0.1
        signal[span] += (part * env).astype(np.float32)
    bass = np.sin(2 * np.pi * 55 * t).astype(np.float32) * 0.16 * pulse
    air = (rng.normal(0, 0.02, n) * pulse).astype(np.float32)
    mix = signal * 0.26 + bass + air
    fade = np.minimum(1.0, t / 1.2) * np.minimum(1.0, (duration - t) / 1.6)
    mix = (mix * fade * 0.55).astype(np.float32)
    pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
    stereo = np.stack([pcm, pcm], axis=1).reshape(-1).tobytes()
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", str(sr), "-ac", "2", "-i", "-",
         "-c:a", "aac", "-b:a", "160k", str(out)],
        input=stereo, check=True,
    )
    print(f"{out.name}: {out.stat().st_size // 1024} KB")
    return out


def mux(video: Path, audio: Path, out: Path) -> Path:
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(video), "-i", str(audio),
         "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", str(out)],
        check=True,
    )
    return out


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--main", action="store_true", help="только 9:16")
    parser.add_argument("--short", action="store_true", help="только 15 с")
    args = parser.parse_args()
    VIDEO.mkdir(parents=True, exist_ok=True)
    frames_a, frames_b = extract_segments()

    if not args.short:
        duration = sum(d for _, d, _ in timeline_main())
        silent = render(timeline_main(), CACHE / "main-silent.mp4", frames_a, frames_b)
        mux(silent, make_audio(duration, CACHE / "bed-main.m4a"),
            VIDEO / "dither-studio-demo-9x16.mp4")
    if not args.main:
        duration = sum(d for _, d, _ in timeline_short())
        silent = render(timeline_short(), CACHE / "short-silent.mp4", frames_a, frames_b)
        mux(silent, make_audio(duration, CACHE / "bed-short.m4a"),
            VIDEO / "dither-studio-demo-15s.mp4")
    for path in sorted(VIDEO.glob("*.mp4")):
        print(f"{path.name}: {path.stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

