# Опциональные алгоритмические патчи (требуют пересборки `tests/golden/`)

В основной набор архива не включены два изменения, которые меняют пиксели встроенных пресетов (`cga_title`, `c64`, `blue_etch`, `riso_pink`, `riso_two_ink`) и поэтому требуют обновления `tests/golden/preset_hashes.json`:

1. **Нормировка амплитуды упорядоченного / blue-noise / случайного дизеринга на цветных 3D-палитрах** (`ditherstudio/core/effects/dither.py`):
   сейчас амплитуда делится на `N - 1`, из-за чего на цветных палитрах из 16–256 цветов дизеринг вырождается в плоскую постеризацию. Патч делит на `N^(1/3) - 1` для цветных палитр, сохраняя `N - 1` для 1-bit и градаций серого.
2. **Масштабирование сдвига приводки в `RisoEffect`** (`ditherstudio/core/effects/halftone.py`):
   переводит `misregistration` через `px(..., minimum=0.0)`, чтобы 4K-экспорт совпадал по сдвигу красок с превью 1000 px.

### Как применить

```powershell
git apply optional_algorithm_patches/dither_amplitude_and_riso_scale.patch
python tools/make_golden.py
pytest tests/test_regression.py tests/test_effects.py
```
