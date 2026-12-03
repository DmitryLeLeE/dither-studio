"""Write the subtitle files for both cuts from the same cue table as the video."""

from __future__ import annotations

from pathlib import Path

LAUNCH = Path(__file__).resolve().parents[1]
VIDEO = LAUNCH / "video"

CUES = {
    "en": [
        (0.6, 3.2, "Turn photos into pixel art."),
        (3.6, 7.2, "Meet Dither Studio.\nWeb app and Windows build."),
        (7.6, 14.4, "35 effects: dithering, halftone,\nretro and glitch."),
        (14.8, 17.8, "Every parameter is a slider."),
        (17.9, 21.0, "Masks keep an effect inside one area."),
        (21.4, 26.4, "Compare before and after."),
        (26.7, 30.8, "Export PNG, TIFF, SVG, PDF\nor CMYK plates."),
        (31.2, 36.2, "Create something different — try it now."),
    ],
    "ru": [
        (0.6, 3.2, "Превратите фото в пиксель-арт."),
        (3.6, 7.2, "Dither Studio — веб-версия\nи сборка для Windows."),
        (7.6, 14.4, "35 эффектов: дизеринг,\nрастры, retro и глитч."),
        (14.8, 17.8, "Любой параметр — это ползунок."),
        (17.9, 21.0, "Маска держит эффект внутри\nодной области."),
        (21.4, 26.4, "Сравните «до» и «после»."),
        (26.7, 30.8, "Экспорт PNG, TIFF, SVG, PDF\nи CMYK-пластин."),
        (31.2, 36.2, "Создайте что-то другое — попробуйте."),
    ],
}

SHORT = {
    "en": [
        (0.5, 2.5, "Turn photos into pixel art."),
        (2.7, 6.0, "35 effects in the browser."),
        (6.2, 9.0, "Sliders and masks."),
        (9.2, 11.6, "Before and after."),
        (12.0, 14.8, "Dither Studio — try it now."),
    ],
    "ru": [
        (0.5, 2.5, "Превратите фото в пиксель-арт."),
        (2.7, 6.0, "35 эффектов в браузере."),
        (6.2, 9.0, "Ползунки и маски."),
        (9.2, 11.6, "«До» и «после»."),
        (12.0, 14.8, "Dither Studio — попробуйте."),
    ],
}


def stamp(seconds: float) -> str:
    hours, rest = divmod(seconds, 3600)
    minutes, secs = divmod(rest, 60)
    whole = int(secs)
    millis = int(round((secs - whole) * 1000))
    if millis == 1000:
        whole, millis = whole + 1, 0
    return f"{int(hours):02d}:{int(minutes):02d}:{whole:02d},{millis:03d}"


def write_srt(cues, path: Path) -> Path:
    lines = []
    for index, (start, end, text) in enumerate(cues, 1):
        lines.append(str(index))
        lines.append(f"{stamp(start)} --> {stamp(end)}")
        lines.append(text)
        lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


def main() -> int:
    for lang, cues in CUES.items():
        suffix = "" if lang == "en" else ".ru"
        print(write_srt(cues, VIDEO / f"subtitles{suffix}.srt"))
    for lang, cues in SHORT.items():
        suffix = "" if lang == "en" else ".ru"
        print(write_srt(cues, VIDEO / f"subtitles-15s{suffix}.srt"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

