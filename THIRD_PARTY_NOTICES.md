# Third-Party Notices

Dither Studio itself is proprietary software (see [LICENSE.txt](LICENSE.txt)).
This file lists third-party components used by the project; each retains its
original license and copyright.

## Web Application (`docs/app/`)

- **No third-party runtime dependencies.** The browser application is written in
  vanilla JavaScript, HTML, and CSS. Image codecs (`codec.js`), ZIP archiving
  (`zip.js`), PDF generation (`pdf.js`), WebM muxing (`webm-muxer.js`), and UI
  icons are implemented in-house. No external fonts or CDN scripts are loaded.

## Windows Desktop Build (`ditherstudio/`)

| Component | License | Role |
|---|---|---|
| [NumPy](https://numpy.org/) | BSD-3-Clause | Array math and image buffers |
| [Pillow](https://python-pillow.org/) | MIT-CMU | Image I/O, EXIF, and ICC conversion |
| [Numba](https://numba.pydata.org/) | BSD-2-Clause | CPU JIT acceleration |
| [PySide6 / Qt 6](https://www.qt.io/) | LGPL-3.0 (dynamic linking) | Desktop GUI framework |

Full license texts for these packages are distributed inside the corresponding
Python/PyInstaller package directories (`_internal` in the portable build).

## Development & Testing Tools (Not Shipped in Builds)

These tools are used only for development, linting, and automated testing:

| Tool | License | Role |
|---|---|---|
| `pytest` | MIT | Python test suite |
| `psutil` | BSD-3-Clause | Memory benchmarks |
| `ruff` | MIT | Python linter |
| `playwright` | Apache-2.0 | Browser QA and headless verification |
