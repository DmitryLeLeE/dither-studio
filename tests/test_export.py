"""Professional export: 16-bit PNG/TIFF, ICC, DPI, EXIF and resize."""

from __future__ import annotations

import struct
import zlib

import numpy as np
import pytest
from PIL import Image

from ditherstudio.core.errors import ImageSaveError
from ditherstudio.core.image import (
    ImageData,
    load_image,
    save_image,
    srgb_profile_bytes,
)
from ditherstudio.core.pipeline import Pipeline
from ditherstudio.core.renderer import export_image
from ditherstudio.gui.dialogs import ExportDialog


def _gradient(height: int = 6, width: int = 8) -> ImageData:
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    rgb = np.stack(
        [
            x / max(1, width - 1),
            y / max(1, height - 1),
            np.full_like(x, 0.5),
        ],
        axis=2,
    )
    return ImageData(np.clip(rgb, 0.0, 1.0))


def _png_chunks(data: bytes) -> dict[bytes, list[bytes]]:
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    result: dict[bytes, list[bytes]] = {}
    pos = 8
    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        kind = data[pos + 4 : pos + 8]
        payload = data[pos + 8 : pos + 8 + length]
        result.setdefault(kind, []).append(payload)
        pos += 12 + length
    return result


def _decode_png16(data: bytes) -> tuple[np.ndarray, int, int]:
    chunks = _png_chunks(data)
    width, height, depth, color_type = struct.unpack(">IIBB", chunks[b"IHDR"][0][:10])
    assert depth == 16
    raw = zlib.decompress(b"".join(chunks[b"IDAT"]))
    channels = 4 if color_type == 6 else 3
    stride = width * channels * 2 + 1
    rows = []
    for y in range(height):
        row = raw[y * stride : (y + 1) * stride]
        assert row[0] == 0
        rows.append(np.frombuffer(row[1:], dtype=">u2").reshape(width, channels))
    return np.stack(rows), width, height


def _tiff_entries(data: bytes) -> dict[int, tuple[int, int, bytes]]:
    assert data[:2] == b"II"
    ifd = struct.unpack("<I", data[4:8])[0]
    count = struct.unpack("<H", data[ifd : ifd + 2])[0]
    sizes = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1}
    entries = {}
    pos = ifd + 2
    for _ in range(count):
        tag, kind, number = struct.unpack("<HHI", data[pos : pos + 8])
        value = data[pos + 8 : pos + 12]
        size = sizes[kind] * number
        if size > 4:
            offset = struct.unpack("<I", value)[0]
            value = data[offset : offset + size]
        else:
            value = value[:size]
        entries[tag] = (kind, number, value)
        pos += 12
    return entries


def test_png16_keeps_values_icc_dpi_and_exif(tmp_path):
    image = _gradient()
    path = tmp_path / "deep.png"
    exif = b"II*\x00\x08\x00\x00\x00\x00\x00"
    save_image(
        image,
        path,
        bit_depth=16,
        dpi=(300, 300),
        icc_profile="srgb",
        exif=exif,
    )
    data = path.read_bytes()
    chunks = _png_chunks(data)
    width, height, depth, color_type = struct.unpack(">IIBB", chunks[b"IHDR"][0][:10])
    assert (width, height, depth, color_type) == (8, 6, 16, 2)
    assert b"iCCP" in chunks and b"pHYs" in chunks and b"eXIf" in chunks
    assert len(chunks[b"iCCP"][0]) > 100
    pixels, _, _ = _decode_png16(data)
    expected = np.rint(image.rgb * 65535.0).astype(np.uint16)
    assert np.array_equal(pixels, expected)
    with Image.open(path) as opened:  # Pillow must accept the file
        assert opened.size == (8, 6)
        assert opened.info.get("icc_profile")


def test_png16_alpha_is_preserved(tmp_path):
    image = _gradient()
    alpha = np.linspace(0.0, 1.0, image.height * image.width, dtype=np.float32).reshape(
        image.height, image.width
    )
    image = ImageData(image.rgb, alpha)
    path = tmp_path / "alpha.png"
    save_image(image, path, bit_depth=16, icc_profile=None)
    data = path.read_bytes()
    _width, _height, depth, color_type = struct.unpack(">IIBB", _png_chunks(data)[b"IHDR"][0][:10])
    assert (depth, color_type) == (16, 6)
    pixels, _, _ = _decode_png16(data)
    assert pixels.shape[2] == 4
    assert pixels[0, 0, 3] == 0


def test_tiff16_tags_and_pixels(tmp_path):
    image = _gradient()
    path = tmp_path / "deep.tif"
    save_image(image, path, bit_depth=16, dpi=(240, 240), icc_profile="srgb")
    data = path.read_bytes()
    entries = _tiff_entries(data)
    assert struct.unpack("<HHH", entries[258][2]) == (16, 16, 16)
    assert struct.unpack("<H", entries[296][2]) == (2,)
    assert entries[34675][1] == len(srgb_profile_bytes())
    width = struct.unpack("<I", entries[256][2])[0]
    height = struct.unpack("<I", entries[257][2])[0]
    offset = struct.unpack("<I", entries[273][2])[0]
    count = struct.unpack("<I", entries[279][2])[0]
    assert count == width * height * 6
    pixels = np.frombuffer(data[offset : offset + count], dtype="<u2").reshape(height, width, 3)
    expected = np.rint(image.rgb * 65535.0).astype(np.uint16)
    assert np.array_equal(pixels, expected)
    with Image.open(path) as opened:
        assert opened.tag_v2.get(258) == (16, 16, 16)
        assert opened.info.get("dpi") == (240.0, 240.0)


def test_tiff16_composites_alpha_over_background(tmp_path):
    base = _gradient()
    alpha = np.zeros((base.height, base.width), dtype=np.float32)
    path = tmp_path / "alpha_flat.tif"
    save_image(
        ImageData(base.rgb, alpha),
        path,
        bit_depth=16,
        background="#204060",
    )
    entries = _tiff_entries(path.read_bytes())
    offset = struct.unpack("<I", entries[273][2])[0]
    pixels = np.frombuffer(path.read_bytes()[offset : offset + 6], dtype="<u2")
    assert tuple(int(value) for value in pixels) == (0x20 * 257, 0x40 * 257, 0x60 * 257)


def test_eight_bit_png_carries_icc_dpi_and_exif(tmp_path):
    image = _gradient()
    path = tmp_path / "print.png"
    exif = Image.Exif()
    exif[271] = "DitherCam"
    exif[274] = 1
    save_image(image, path, dpi=(150, 150), icc_profile="srgb", exif=exif.tobytes())
    with Image.open(path) as opened:
        assert opened.info.get("icc_profile")
        assert opened.info.get("dpi")[0] == pytest.approx(150, abs=0.1)
        assert opened.getexif().get(271) == "DitherCam"
        assert opened.getexif().get(274) == 1


def test_jpeg_orientation_is_normalised_on_load(tmp_path):
    source = tmp_path / "rotated.jpg"
    exif = Image.Exif()
    exif[274] = 6  # rotate 90°
    Image.new("RGB", (10, 20), (200, 30, 30)).save(source, exif=exif.tobytes())
    image = load_image(source)
    assert image.size == (20, 10)
    stored = Image.Exif()
    stored.load(image.meta["exif"])
    assert stored.get(274) == 1


def test_sixteen_bit_is_rejected_for_jpeg(tmp_path):
    with pytest.raises(ImageSaveError, match="16-бит"):
        save_image(_gradient(), tmp_path / "x.jpg", bit_depth=16)


def test_keep_alpha_false_composites_over_background(tmp_path):
    image = ImageData(_gradient().rgb, np.zeros((_gradient().height, _gradient().width), np.float32))
    path = tmp_path / "flat.png"
    save_image(image, path, keep_alpha=False, background="#204060")
    with Image.open(path) as opened:
        assert opened.mode == "RGB"
        assert opened.getpixel((0, 0))[:3] == (0x20, 0x40, 0x60)


def test_export_image_resizes_and_keeps_dpi(tmp_path):
    image = _gradient(12, 16)
    image.meta["dpi"] = (300, 300)
    path = tmp_path / "resized.png"
    result = export_image(
        image,
        Pipeline(),
        path,
        output_size=(8, 6),
        bit_depth=8,
        icc_profile="srgb",
    )
    assert result.size == (8, 6)
    with Image.open(path) as opened:
        assert opened.size == (8, 6)
        assert opened.info["dpi"][0] == pytest.approx(300, abs=0.1)


def test_export_dialog_returns_full_option_set(qapp, tmp_path):
    from PySide6.QtCore import QSettings

    dialog = ExportDialog(
        (100, 80),
        str(tmp_path / "src.png"),
        source_dpi=(300, 300),
        has_alpha=True,
        has_exif=True,
        settings=QSettings(str(tmp_path / "export.ini"), QSettings.Format.IniFormat),
    )
    dialog._path_edit.setText(str(tmp_path / "out.tif"))
    dialog._format.setCurrentIndex(2)  # TIFF
    dialog._depth.setCurrentIndex(1)  # 16 bit
    dialog._accept()
    settings = dialog.settings()
    assert settings is not None
    assert settings["format"] == "TIFF"
    assert settings["bit_depth"] == 16
    assert settings["dpi"] == (300.0, 300.0)
    assert settings["copy_exif"] is True
    assert settings["icc_profile"] == "srgb"
    dialog.close()
