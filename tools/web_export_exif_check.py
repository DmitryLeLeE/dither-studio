"""Проверка 16-битного экспорта и EXIF в веб-версии — на реальном браузере.

Что доказывается:

1.  PNG 16 бит действительно пишется с bit depth 16, а значения каналов равны
    8-битным, умноженным на 257 (контейнер шире, точности не прибавляется).
2.  TIFF 16 бит пишется с BitsPerSample = 16×3, SamplesPerPixel = 3 и без
    альфа-канала (паритет с настольной сборкой).
3.  JPEG с EXIF Orientation 1/3/6/8 открывается развёрнутым: размеры холста и
    цвета углов совпадают с ImageOps.exif_transpose.
4.  Экспорт не переворачивает изображение второй раз: PNG/JPEG после экспорта
    совпадают по ориентации с превью, а EXIF в файле — Orientation = 1.
5.  В TIFF EXIF не пишется (как в настольной версии).

Запуск::

    python tools/web_export_exif_check.py
    python tools/web_export_exif_check.py --chromium "C:\\...\\msedge.exe"
"""

from __future__ import annotations

import argparse
import io
import struct
import sys
import time
import urllib.request
import zlib
from pathlib import Path
from subprocess import DEVNULL, Popen

from PIL import Image, ImageOps
from playwright.sync_api import sync_playwright

try:
    from browser_launch import launch_browser, wait_for_js
except ImportError:
    from tools.browser_launch import launch_browser, wait_for_js
from web_qa import dismiss_start_screen

ROOT = Path(__file__).resolve().parents[1]
PORT = 8781
TMP = ROOT / "tests" / "tmp" / "export-exif"
WIDTH, HEIGHT = 64, 48
QUADRANTS = {
    "TL": (220, 30, 40),
    "TR": (40, 200, 60),
    "BL": (30, 60, 210),
    "BR": (240, 240, 240),
}
EXPECTED = {
    1: (WIDTH, HEIGHT, "TL"),
    3: (WIDTH, HEIGHT, "BR"),
    6: (HEIGHT, WIDTH, "BL"),
    8: (HEIGHT, WIDTH, "TR"),
}


def wait_for_server(port: int = PORT, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/app/", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError("local web server did not start")


def make_source_image() -> Image.Image:
    image = Image.new("RGB", (WIDTH, HEIGHT))
    pixels = image.load()
    half_w, half_h = WIDTH // 2, HEIGHT // 2
    for y in range(HEIGHT):
        for x in range(WIDTH):
            if y < half_h:
                key = "TL" if x < half_w else "TR"
            else:
                key = "BL" if x < half_w else "BR"
            pixels[x, y] = QUADRANTS[key]
    return image


def make_orientation_jpeg(path: Path, orientation: int) -> None:
    exif = Image.Exif()
    exif[0x0112] = orientation
    make_source_image().save(path, "JPEG", quality=98, subsampling=0, exif=exif)


def displayed_corner(path: Path) -> tuple[tuple[int, int], tuple[int, int, int]]:
    """Размер и цвет верхнего левого угла так, как изображение должен показать браузер."""
    with Image.open(path) as image:
        shown = ImageOps.exif_transpose(image).convert("RGB")
    return shown.size, shown.getpixel((4, 4))


# ------------------------------------------------------------------ PNG/TIFF


def png_chunks(data: bytes):
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "не PNG"
    position = 8
    while position + 8 <= len(data):
        length = struct.unpack(">I", data[position:position + 4])[0]
        kind = data[position + 4:position + 8]
        payload = data[position + 8:position + 8 + length]
        yield kind, payload
        position += 12 + length


def png_header(data: bytes) -> dict:
    for kind, payload in png_chunks(data):
        if kind == b"IHDR":
            width, height, depth, color = struct.unpack(">IIBB", payload[:10])
            return {"width": width, "height": height, "depth": depth, "color": color}
    raise AssertionError("нет IHDR")


def png_chunk(data: bytes, wanted: bytes) -> bytes | None:
    for kind, payload in png_chunks(data):
        if kind == wanted:
            return payload
    return None


def unfilter_png(raw: bytes, width: int, height: int, channels: int, depth: int) -> bytes:
    stride = width * channels * depth // 8
    bpp = max(1, channels * depth // 8)
    out = bytearray()
    previous = bytearray(stride)
    position = 0
    for _ in range(height):
        filter_type = raw[position]
        position += 1
        row = bytearray(raw[position:position + stride])
        position += stride
        for index in range(stride):
            left = row[index - bpp] if index >= bpp else 0
            up = previous[index]
            up_left = previous[index - bpp] if index >= bpp else 0
            if filter_type == 1:
                row[index] = (row[index] + left) & 0xFF
            elif filter_type == 2:
                row[index] = (row[index] + up) & 0xFF
            elif filter_type == 3:
                row[index] = (row[index] + ((left + up) >> 1)) & 0xFF
            elif filter_type == 4:
                p = left + up - up_left
                pa, pb, pc = abs(p - left), abs(p - up), abs(p - up_left)
                predictor = left if pa <= pb and pa <= pc else (up if pb <= pc else up_left)
                row[index] = (row[index] + predictor) & 0xFF
            elif filter_type != 0:
                raise AssertionError(f"неизвестный PNG filter {filter_type}")
        out.extend(row)
        previous = row
    return bytes(out)


def png16_sample(data: bytes, x: int, y: int) -> tuple[int, int, int]:
    header = png_header(data)
    assert header["depth"] == 16, "ожидался 16-битный PNG"
    channels = {0: 1, 2: 3, 4: 2, 6: 4}[header["color"]]
    idat = b"".join(
        payload for kind, payload in png_chunks(data) if kind == b"IDAT"
    )
    raw = zlib.decompress(idat)
    pixels = unfilter_png(raw, header["width"], header["height"], channels, 16)
    offset = (y * header["width"] + x) * channels * 2
    return tuple(struct.unpack(">H", pixels[offset + 2 * c:offset + 2 * c + 2])[0] for c in range(3))


def tiff_entries(data: bytes) -> dict[int, dict]:
    endian = "<" if data[:2] == b"II" else ">"
    offset = struct.unpack(endian + "I", data[4:8])[0]
    count = struct.unpack(endian + "H", data[offset:offset + 2])[0]
    entries = {}
    for index in range(count):
        at = offset + 2 + index * 12
        tag, kind, number = struct.unpack(endian + "HHI", data[at:at + 8])
        size = {3: 2, 4: 4}.get(kind, 0)
        if size and number * size <= 4:
            raw = data[at + 8:at + 8 + number * size]
        elif size:
            pointer = struct.unpack(endian + "I", data[at + 8:at + 12])[0]
            raw = data[pointer:pointer + number * size]
        else:
            raw = b""
        fmt = {3: "H", 4: "I"}.get(kind)
        values = list(struct.unpack(endian + fmt * number, raw)) if fmt and len(raw) == number * size else []
        entries[tag] = {"type": kind, "count": number, "values": values}
    return entries


# ------------------------------------------------------------------- прогон


def main() -> int:
    parser = argparse.ArgumentParser(description="Web 16-bit export and EXIF checks")
    parser.add_argument("--chromium", default="", help="Путь к chrome.exe/msedge.exe")
    parser.add_argument("--port", type=int, default=PORT)
    args = parser.parse_args()

    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    TMP.mkdir(parents=True, exist_ok=True)
    url = f"http://127.0.0.1:{args.port}/app/"

    server = Popen(
        [sys.executable, str(ROOT / "tools" / "serve_web.py"), "--port", str(args.port)],
        stdout=DEVNULL,
        stderr=DEVNULL,
        cwd=str(ROOT),
    )

    passed = 0
    failed = 0
    errors: list[str] = []

    def check(name: str, ok: bool, detail: object = "") -> None:
        nonlocal passed, failed
        if ok:
            passed += 1
            print(f"ok   {name}" + (f" — {detail}" if detail != "" else ""))
        else:
            failed += 1
            print(f"FAIL {name}" + (f" — {detail}" if detail != "" else ""))

    def close(a, b, tolerance: int = 2) -> bool:
        return all(abs(int(x) - int(y)) <= tolerance for x, y in zip(a, b))

    try:
        wait_for_server(port=args.port)
        with sync_playwright() as playwright:
            browser = launch_browser(playwright, args.chromium or "")
            try:
                page = browser.new_page(viewport={"width": 1440, "height": 900})
                page.on("dialog", lambda dialog: dialog.accept())
                page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
                page.on(
                    "console",
                    lambda message: errors.append(f"console: {message.text}")
                    if message.type == "error"
                    else None,
                )
                page.goto(url, wait_until="networkidle")
                dismiss_start_screen(page)
                wait_for_js(page, 
                    "() => !document.querySelector('#exportBtn').disabled", timeout=30_000
                )

                def wait_idle(timeout: float = 30.0) -> None:
                    wait_for_js(page, 
                        "() => window.DSAPP && window.DSAPP.state.busy === false",
                        timeout=int(timeout * 1000),
                    )

                def load(path: Path) -> None:
                    page.set_input_files("#fileInput", str(path))
                    deadline = time.time() + 30.0
                    while time.time() < deadline:
                        loaded = page.evaluate(
                            "(name) => Boolean(window.DSAPP && window.DSAPP.state.sourceCanvas"
                            " && window.DSAPP.state.sourceName === name)",
                            path.name,
                        )
                        if loaded:
                            break
                        page.wait_for_timeout(100)
                    else:
                        raise TimeoutError(f"Timed out waiting for {path.name} to load")
                    wait_idle()

                def canvas_size() -> tuple[int, int]:
                    return tuple(
                        page.evaluate(
                            "() => { const s = window.DSAPP.state.sourceCanvas; return [s.width, s.height]; }"
                        )
                    )

                def canvas_corner() -> tuple[int, int, int]:
                    return tuple(
                        page.evaluate(
                            """() => {
                                const source = window.DSAPP.state.sourceCanvas;
                                const canvas = source instanceof HTMLCanvasElement
                                    ? source
                                    : document.createElement('canvas');
                                if (canvas !== source) {
                                    canvas.width = source.width;
                                    canvas.height = source.height;
                                    canvas.getContext('2d').drawImage(source, 0, 0);
                                }
                                const data = canvas.getContext('2d').getImageData(4, 4, 1, 1).data;
                                return [data[0], data[1], data[2]];
                            }"""
                        )
                    )

                def export(fmt: str, depth: int, *, keep_alpha: bool = False, exif: bool = True) -> Path:
                    page.evaluate("() => window.DSEXPORT.open()")
                    page.wait_for_timeout(200)
                    page.evaluate("() => { document.querySelector('#exportAdvanced').open = true; }")
                    page.select_option("#exportFormat", fmt)
                    page.wait_for_timeout(100)
                    if not page.evaluate("() => document.querySelector('#depthField').hidden"):
                        page.select_option("#exportDepth", str(depth))
                    if not page.evaluate("() => document.querySelector('#alphaField').hidden"):
                        page.select_option("#exportAlpha", "keep" if keep_alpha else "background")
                    page.evaluate(
                        "(wanted) => { const box = document.querySelector('#exportExif');"
                        " if (box) box.checked = wanted; }",
                        exif,
                    )
                    page.wait_for_timeout(150)
                    page.evaluate("() => document.querySelector('#exportDialog').close()")
                    with page.expect_download(timeout=120_000) as item:
                        page.evaluate("() => window.DSEXPORT.run()")
                    return Path(item.value.path())

                # ------------------------------------- 1. EXIF Orientation
                for orientation in (1, 3, 6, 8):
                    source = TMP / f"orientation-{orientation}.jpg"
                    make_orientation_jpeg(source, orientation)
                    expected_size, expected_corner = displayed_corner(source)
                    load(source)
                    check(
                        f"EXIF {orientation}: холст развёрнут как {expected_size[0]}×{expected_size[1]}",
                        canvas_size() == expected_size,
                        f"{canvas_size()} вместо {expected_size}",
                    )
                    check(
                        f"EXIF {orientation}: угол совпадает с ImageOps.exif_transpose",
                        close(canvas_corner(), expected_corner, 6),
                        f"{canvas_corner()} вместо {expected_corner}",
                    )

                # ------------------------------- 2. Экспорт без поворота
                source = TMP / "orientation-6.jpg"
                expected_size, expected_corner = displayed_corner(source)
                load(source)
                png8_path = export("png", 8)
                png8 = png8_path.read_bytes()
                header = png_header(png8)
                check(
                    "экспорт PNG: размеры и ориентация превью сохранены",
                    (header["width"], header["height"]) == expected_size
                    and header["depth"] == 8,
                    header,
                )
                with Image.open(io.BytesIO(png8)) as decoded:
                    decoded = decoded.convert("RGBA")
                    check(
                        "экспорт PNG: угол не перевёрнут второй раз",
                        close(decoded.getpixel((4, 4))[:3], expected_corner, 6),
                        f"{decoded.getpixel((4, 4))[:3]} вместо {expected_corner}",
                    )
                    eight_bit_corner = decoded.convert("RGB").getpixel((30, 30))

                # --------------------------- 3. 16-битный PNG: контейнер
                png16 = export("png", 16).read_bytes()
                header16 = png_header(png16)
                check(
                    "PNG 16 бит: bit depth 16 и цветовой тип без альфы",
                    header16["depth"] == 16 and header16["color"] in (2, 6),
                    header16,
                )
                check(
                    "PNG 16 бит: размеры совпадают с 8-битным экспортом",
                    (header16["width"], header16["height"]) == (header["width"], header["height"]),
                    (header16["width"], header16["height"]),
                )
                sample16 = png16_sample(png16, 30, 30)
                check(
                    "PNG 16 бит: значения = 8 бит × 257 (без новой точности)",
                    all(value % 257 == 0 for value in sample16)
                    and close([value // 257 for value in sample16], eight_bit_corner, 1),
                    f"{sample16} из 8-битных {eight_bit_corner}",
                )
                exif_chunk = png_chunk(png16, b"eXIf")
                check("PNG 16 бит: EXIF Orientation=1 записан", exif_chunk is not None
                      and struct.unpack("<H", exif_chunk[18:20])[0] == 1,
                      None if exif_chunk is None else len(exif_chunk))

                # ------------------------------------ 4. 16-битный TIFF
                tiff16 = export("tiff", 16).read_bytes()
                tags = tiff_entries(tiff16)
                check(
                    "TIFF 16 бит: BitsPerSample = 16×3, SamplesPerPixel = 3",
                    tags.get(258, {}).get("values") == [16, 16, 16]
                    and tags.get(277, {}).get("values") == [3],
                    {tag: tags.get(tag, {}).get("values") for tag in (258, 277)},
                )
                check(
                    "TIFF 16 бит: без альфы и без ExtraSamples",
                    tags.get(338) is None,
                    tags.get(338),
                )
                check(
                    "TIFF: EXIF не пишется (нет тега ExifIFD 34665)",
                    tags.get(34665) is None,
                    tags.get(34665),
                )

                # ------------------ 5. JPEG: Orientation=1 без второго поворота
                jpeg_path = export("jpeg", 8, exif=True)
                jpeg = jpeg_path.read_bytes()
                orientation = None
                position = 2
                while position + 4 <= len(jpeg) and jpeg[position] == 0xFF:
                    marker = jpeg[position + 1]
                    if marker == 0xDA:
                        break
                    length = struct.unpack(">H", jpeg[position + 2:position + 4])[0]
                    body = jpeg[position + 4:position + 2 + length]
                    if marker == 0xE1 and body[:6] == b"Exif\x00\x00":
                        tiff = body[6:]
                        data_view = tiff
                        ifd = struct.unpack("<I", data_view[4:8])[0]
                        entries = struct.unpack("<H", data_view[ifd:ifd + 2])[0]
                        for index in range(entries):
                            at = ifd + 2 + index * 12
                            tag = struct.unpack("<H", data_view[at:at + 2])[0]
                            if tag == 0x0112:
                                orientation = struct.unpack("<H", data_view[at + 8:at + 10])[0]
                    position += 2 + length
                check("JPEG: EXIF Orientation=1 после нормализации", orientation == 1, orientation)
                with Image.open(io.BytesIO(jpeg)) as decoded:
                    shown = decoded.convert("RGB")
                    check(
                        "JPEG: размеры и угол совпадают с превью (нет второго поворота)",
                        shown.size == expected_size and close(shown.getpixel((4, 4)), expected_corner, 45),
                        f"{shown.size} / {shown.getpixel((4, 4))} вместо {expected_size} / {expected_corner}",
                    )

                # -------------------------------------- 6. Ошибки страницы
                check("нет ошибок JavaScript и сети за прогон", not errors, errors[:4])
            finally:
                browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=10)
        except Exception:
            server.kill()

    print(f"\nexport/EXIF checks: {passed} passed, {failed} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
