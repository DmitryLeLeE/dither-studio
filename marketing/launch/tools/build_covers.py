"""Build covers, social previews and logo lockups from the brand assets.

Typography is real text (Arial Bold / Arial, the same family the site uses),
artwork is the product's own render. Outputs:

    marketing/launch/video/cover-9x16.png
    marketing/launch/press-kit/logos/{icon-1024,avatar-1024,lockup-dark,lockup-light}.png
    marketing/launch/press-kit/social-preview/{github-1280x640,og-1200x630,card-1200x630}.png
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

LAUNCH = Path(__file__).resolve().parents[1]
ROOT = LAUNCH.parents[1]
CACHE = LAUNCH / ".cache" / "video"
ART = CACHE / "art"
SRC = CACHE / "src"
CARDS = CACHE / "cards"
ICON = ROOT / "ditherstudio" / "assets" / "icon.png"

INK = (31, 21, 25)
INK_2 = (44, 30, 36)
PAPER = (252, 250, 251)
CREAM = (247, 220, 230)
ROSE = (166, 43, 88)
ROSE_BRIGHT = (230, 122, 160)
MUTED = (176, 152, 162)
FONT_BOLD = r"C:\Windows\Fonts\arialbd.ttf"
FONT_REG = r"C:\Windows\Fonts\arial.ttf"


def font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, size)


def vgrad(size: tuple[int, int], top=INK, bottom=INK_2) -> Image.Image:
    w, h = size
    base = Image.new("RGB", (1, h))
    draw = ImageDraw.Draw(base)
    for y in range(h):
        k = y / max(1, h - 1)
        draw.point((0, y), fill=tuple(int(top[i] * (1 - k) + bottom[i] * k) for i in range(3)))
    return base.resize((w, h), Image.BILINEAR)


def rounded(img: Image.Image, radius: int) -> Image.Image:
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, img.width - 1, img.height - 1),
                                           radius=radius, fill=255)
    out = img.convert("RGB").copy()
    out.putalpha(mask)
    return out


def drop_shadow(canvas: Image.Image, img: Image.Image, xy, radius: int = 24,
                blur: int = 30) -> None:
    x, y = xy
    pad = blur * 2
    shade = Image.new("RGBA", (img.width + pad * 2, img.height + pad * 2), (0, 0, 0, 0))
    ImageDraw.Draw(shade).rounded_rectangle(
        (pad, pad, pad + img.width, pad + img.height), radius=radius, fill=(0, 0, 0, 150)
    )
    canvas.paste(shade.filter(ImageFilter.GaussianBlur(blur)), (x - pad, y - pad + 10), shade)
    canvas.paste(rounded(img, radius), (x, y), rounded(img, radius))


def spaced_text(draw: ImageDraw.ImageDraw, xy, text: str, size: int, fill, gap: int = 4) -> None:
    f = font(size)
    x, y = xy
    for char in text:
        draw.text((x, y), char, font=f, fill=fill)
        x += draw.textlength(char, font=f) + gap


def cover_9x16() -> Path:
    W, H = 1080, 1920
    canvas = vgrad((W, H))
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((0, 0, W, 8), fill=ROSE)

    icon = Image.open(ICON).convert("RGBA").resize((140, 140), Image.LANCZOS)
    canvas.paste(icon, (80, 120), icon)
    draw.text((250, 150), "Dither Studio", font=font(56), fill=CREAM)
    draw.text((250, 215), "dithering · halftone · glitch", font=font(26, False), fill=MUTED)

    before = Image.open(SRC / "portrait-1200x900.jpg").convert("RGB")
    after = Image.open(CARDS / "portrait-atkinson.png").convert("RGB")
    card_w, card_h = 860, 645
    before = before.resize((card_w, card_h), Image.LANCZOS)
    x = (W - card_w) // 2
    y = 430
    drop_shadow(canvas, before, (x, y), blur=26)
    half = card_w // 2
    piece = rounded(after.resize((card_w, card_h), Image.LANCZOS), 24).crop((half, 0, card_w, card_h))
    canvas.paste(piece, (x + half, y), piece)
    draw.line((x + half, y, x + half, y + card_h), fill=ROSE_BRIGHT, width=6)
    draw.text((x, y - 44), "BEFORE", font=font(24), fill=MUTED)
    draw.text((W - x, y - 44), "AFTER", font=font(24), fill=ROSE_BRIGHT, anchor="ra")

    draw.text((80, 1160), "Turn photos", font=font(104), fill=CREAM)
    draw.text((80, 1270), "into pixel art.", font=font(104), fill=CREAM)
    draw.text((80, 1440), "Free web app · Windows build · source available",
              font=font(30, False), fill=MUTED)
    draw.rounded_rectangle((80, 1520, W - 80, 1630), radius=22, outline=ROSE, width=3,
                           fill=(26, 17, 21))
    draw.text((W // 2, 1575), "dmitrylelee.github.io/dither-studio/app/",
              font=font(36, False), fill=CREAM, anchor="mm")
    out = LAUNCH / "video" / "cover-9x16.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out)
    return out


def social_preview(size: tuple[int, int], path: Path) -> Path:
    W, H = size
    canvas = vgrad((W, H))
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((0, 0, W, 6), fill=ROSE)

    icon = Image.open(ICON).convert("RGBA").resize((96, 96), Image.LANCZOS)
    canvas.paste(icon, (56, 52), icon)
    draw.text((172, 62), "Dither Studio", font=font(44), fill=CREAM)

    draw.text((56, 190), "Turn photos into", font=font(76), fill=CREAM)
    draw.text((56, 278), "pixel art.", font=font(76), fill=ROSE_BRIGHT)
    draw.text((56, 400), "35 effects · 32 presets · masks · layers · batch",
              font=font(26, False), fill=MUTED)
    draw.text((56, 444), "Web app in the browser · Windows 1.1.0", font=font(26, False),
              fill=MUTED)

    tiles = [
        (ART / "facade-onebit.png", 150, 300),
        (ART / "nebula-neon.png", 150, 300),
        (ART / "facade-chars.png", 150, 300),
    ]
    x = W - 56 - (150 * 3 + 24 * 2)
    y = (H - 300) // 2
    for path_art, tw, th in tiles:
        img = Image.open(path_art).convert("RGB").resize((tw, th), Image.LANCZOS)
        canvas.paste(rounded(img, 16), (x, y), rounded(img, 16))
        x += tw + 24
    path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(path)
    return path


def lockups() -> list[Path]:
    made = []
    for name, bg, fg, sub in (
        ("lockup-dark", INK, CREAM, MUTED),
        ("lockup-light", PAPER, INK, (110, 90, 98)),
    ):
        W, H = 1600, 520
        canvas = Image.new("RGB", (W, H), bg)
        icon = Image.open(ICON).convert("RGBA").resize((300, 300), Image.LANCZOS)
        canvas.paste(icon, (90, 110), icon)
        draw = ImageDraw.Draw(canvas)
        draw.text((440, 150), "Dither Studio", font=font(96), fill=fg)
        draw.text((444, 285), "dithering · halftone · retro · glitch", font=font(32, False),
                  fill=sub)
        path = LAUNCH / "press-kit" / "logos" / f"{name}.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        canvas.save(path)
        made.append(path)

    # чистые иконки: 1024 и аватар на тёмном
    icon = Image.open(ICON).convert("RGBA")
    icon1024 = icon.resize((1024, 1024), Image.LANCZOS)
    path = LAUNCH / "press-kit" / "logos" / "icon-1024.png"
    icon1024.save(path)
    made.append(path)

    avatar = Image.new("RGB", (1024, 1024), INK)
    avatar.paste(icon.resize((640, 640), Image.LANCZOS), (192, 192), icon.resize((640, 640)))
    path = LAUNCH / "press-kit" / "logos" / "avatar-dark-1024.png"
    avatar.save(path)
    made.append(path)
    return made


def main() -> int:
    made = [cover_9x16()]
    made.append(social_preview((1280, 640),
                               LAUNCH / "press-kit" / "social-preview" / "github-1280x640.png"))
    made.append(social_preview((1200, 630),
                               LAUNCH / "press-kit" / "social-preview" / "og-1200x630.png"))
    made.append(social_preview((1200, 630),
                               LAUNCH / "press-kit" / "social-preview" / "card-1200x630.png"))
    made += lockups()
    for path in made:
        print(f"{path.relative_to(LAUNCH)} {path.stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

