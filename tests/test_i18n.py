"""English catalogue completeness and widget translation."""

from __future__ import annotations

import pytest
from PySide6.QtWidgets import QLabel

from ditherstudio.core.effects import EFFECTS
from ditherstudio.core.presets import BUILTIN_PRESETS
from ditherstudio.gui.i18n import (
    CHOICE_EN,
    EFFECT_EN,
    PARAM_EN,
    PRESET_EN,
    localize_widget_tree,
    set_language,
    tr,
)


@pytest.fixture(autouse=True)
def _reset_language():
    set_language("ru")
    yield
    set_language("ru")


def test_translation_catalog_covers_effects_and_presets() -> None:
    assert set(EFFECTS) <= set(EFFECT_EN)
    assert {preset.key for preset in BUILTIN_PRESETS} <= set(PRESET_EN)
    for effect in EFFECTS.values():
        assert effect.type_id in EFFECT_EN
        for param in effect.params:
            assert param.label in PARAM_EN, (effect.type_id, param.label)
            for _value, choice in param.choices:
                assert choice in CHOICE_EN, (effect.type_id, choice)


def test_english_core_labels() -> None:
    set_language("en")
    assert tr("Экспорт") == "Export"
    assert tr("Пресеты") == "Presets"
    assert tr("Пропущено:") == "Skipped:"


def test_english_effect_and_preset_names() -> None:
    from ditherstudio.gui.i18n import effect_name, preset_name

    set_language("en")
    effect = EFFECTS["retro.film"]
    preset = next(item for item in BUILTIN_PRESETS if item.key == "portra_film")
    assert effect_name(effect) == "35 mm film"
    assert preset_name(preset) == "Portra 400"


def test_localize_widget_tree(qapp) -> None:
    set_language("en")
    label = QLabel("Экспорт")
    localize_widget_tree(label)
    assert label.text() == "Export"


def test_main_window_english(qapp, tmp_path, monkeypatch) -> None:
    from PySide6.QtCore import QSettings
    from PySide6.QtGui import QAction

    from ditherstudio.gui.main_window import MainWindow

    monkeypatch.delenv("DITHER_LANG", raising=False)
    settings = QSettings(str(tmp_path / "en.ini"), QSettings.Format.IniFormat)
    settings.setValue("ui/language", "en")
    window = MainWindow(settings=settings)
    try:
        assert window.windowTitle() == "Dither Studio — no image"
        assert window.sidebar._language.currentData() == "en"
        assert any(action.text() == "Open…" for action in window.findChildren(QAction))
    finally:
        window.close()
