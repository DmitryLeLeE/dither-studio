"""Effect explorer core: demo picture, thumbnails, cache and live preview."""

from __future__ import annotations

import numpy as np
import pytest

from ditherstudio.core import previews
from ditherstudio.core.effects import EFFECTS
from ditherstudio.core.previews import (
    DEMO_VERSION,
    PreviewError,
    cache_key,
    clear_cache,
    demo_image,
    ensure_thumbnails,
    load_cached,
    preview,
    render_effect,
    store_cached,
    thumbnail,
)


def _read(path) -> np.ndarray:
    from PIL import Image

    with Image.open(path) as image:
        return np.asarray(image.convert("RGB"), dtype=np.uint8)


# --------------------------------------------------------------------------- #
# demo picture
# --------------------------------------------------------------------------- #
def test_demo_image_is_deterministic_and_richt():
    first = demo_image()
    second = demo_image()
    assert (first.width, first.height) == (256, 192)
    np.testing.assert_allclose(first.rgb, second.rgb, atol=0.0)
    assert 0.0 <= float(first.rgb.min()) and float(first.rgb.max()) <= 1.0
    # градиенты и плашки: заметный разброс, иначе эффекты будет не отличить
    assert float(first.rgb.std()) > 0.12


def test_demo_size_is_customisable():
    small = demo_image(64, 48)
    assert (small.width, small.height) == (64, 48)


# --------------------------------------------------------------------------- #
# thumbnails
# --------------------------------------------------------------------------- #
def test_every_effect_has_a_non_blank_thumbnail():
    demo = demo_image()
    blank = []
    for type_id in EFFECTS:
        array = thumbnail(type_id, 48, demo=demo)
        assert array.shape == (48, 48, 3)
        assert array.dtype == np.uint8
        if float(array.std()) < 1.0:
            blank.append(type_id)
    assert not blank, f"пустые миниатюры: {blank}"


def test_thumbnail_uses_effect_defaults_and_params_matter():
    demo = demo_image()
    coarse = render_effect("dither.ordered", demo, params={"matrix": 2})
    fine = render_effect("dither.ordered", demo, params={"matrix": 16})
    assert coarse.size == fine.size
    assert not np.allclose(coarse.rgb, fine.rgb)


def test_unknown_effect_is_reported():
    with pytest.raises(PreviewError):
        thumbnail("no.such.effect", 32)
    with pytest.raises(PreviewError):
        render_effect("no.such.effect", demo_image())


# --------------------------------------------------------------------------- #
# cache
# --------------------------------------------------------------------------- #
def test_cache_roundtrip_and_invalidation(tmp_path):
    array = np.full((16, 16, 3), 128, dtype=np.uint8)
    path = store_cached("dither.ordered", array, 16, directory=tmp_path)
    assert path.exists()
    restored = load_cached("dither.ordered", 16, directory=tmp_path)
    assert restored is not None
    np.testing.assert_array_equal(restored, array)

    # Ключ зависит от эффекта и от версии демо-картинки.
    assert cache_key("dither.ordered", 16) != cache_key("retro.vhs", 16)
    monkeypatch_free_key = cache_key("dither.ordered", 16)
    assert monkeypatch_free_key.endswith(cache_key("dither.ordered", 16)[-12:])
    assert cache_key("dither.ordered", 16) != cache_key("dither.ordered", 32)


def test_demo_version_changes_the_key(monkeypatch):
    before = cache_key("dither.ordered", 16)
    monkeypatch.setattr(previews, "DEMO_VERSION", DEMO_VERSION + 1)
    assert cache_key("dither.ordered", 16) != before


def test_missing_cache_returns_none(tmp_path):
    assert load_cached("dither.ordered", 16, directory=tmp_path) is None


def test_ensure_thumbnails_writes_and_reuses_cache(tmp_path):
    import time

    started = time.perf_counter()
    first = ensure_thumbnails(["dither.ordered", "retro.vhs"], size=32, directory=tmp_path)
    cold = time.perf_counter() - started
    assert set(first) == {"dither.ordered", "retro.vhs"}
    assert len(list(tmp_path.glob("*.png"))) == 2

    started = time.perf_counter()
    again = ensure_thumbnails(["dither.ordered", "retro.vhs"], size=32, directory=tmp_path)
    warm = time.perf_counter() - started
    for key in first:
        np.testing.assert_array_equal(first[key], again[key])
    assert warm <= cold + 0.5

    progress = []
    ensure_thumbnails(
        ["dither.ordered"],
        size=32,
        directory=tmp_path,
        refresh=True,
        progress=lambda done, total, name: progress.append((done, total, name)),
    )
    assert progress == [(1, 1, "dither.ordered")]


def test_clear_cache_removes_files(tmp_path):
    ensure_thumbnails(["dither.ordered"], size=16, directory=tmp_path)
    assert len(list(tmp_path.glob("*.png"))) == 1
    assert clear_cache(directory=tmp_path) == 1
    assert not list(tmp_path.glob("*.png"))


# --------------------------------------------------------------------------- #
# live preview
# --------------------------------------------------------------------------- #
def test_preview_is_capped_and_returns_uint8():
    source = demo_image(800, 600)
    array = preview("dither.error_diffusion", source, max_dim=120)
    assert array.dtype == np.uint8
    assert max(array.shape[:2]) <= 120
    assert array.shape[2] == 3


def test_preview_of_each_effect_runs_without_errors():
    source = demo_image(96, 72)
    broken = []
    for type_id in EFFECTS:
        try:
            array = preview(type_id, source, max_dim=72)
        except Exception as exc:  # noqa: BLE001 - собираем все поломки сразу
            broken.append((type_id, str(exc)))
            continue
        if array.size == 0:
            broken.append((type_id, "пустое превью"))
    assert not broken, broken
