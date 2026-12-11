"""Vectorisation of processed images into real SVG geometry.

Three methods, one output format — no embedded bitmaps anywhere:

``pixel``
    Run-length merging: neighbouring pixels of the same colour become one
    ``<rect>``.  Exact for pixel art and clean dithering, tiny files for flat
    areas, many elements for noisy images.

``region``
    Boundary tracing: every colour is turned into closed contours on the pixel
    grid, collinear points are collapsed, the outline may be simplified
    (Douglas–Peucker) and smoothed (Chaikin).  Holes are separate subpaths with
    ``fill-rule="evenodd"``, so rings and nested shapes stay correct.

``shape``
    Halftone-oriented: compact contours become ``<circle>``/``<ellipse>``/
    ``<rect>`` primitives, everything else falls back to the traced path.

The module works on ``ImageData`` and never touches Qt or the filesystem except
in :func:`write_svg`, which saves atomically.  No new dependencies: numpy only.
"""

from __future__ import annotations

import math
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np

from .effects.base import RenderContext
from .errors import DitherStudioError
from .image import ImageData
from .pipeline import Pipeline

MODES = ("pixel", "region", "shape")

#: Hard ceiling so a noisy 4K dither cannot eat gigabytes or hang the UI.
MAX_EDGES = 3_000_000
MAX_ELEMENTS = 400_000
#: Contours per colour.  Beyond this the traced document is huge and slow, and a
#: per-pixel export (``pixel``) is both faster and more faithful.
MAX_LOOPS_PER_COLOR = 60_000


class VectorError(DitherStudioError):
    """Vectorisation cannot produce a usable document."""


@dataclass(frozen=True)
class VectorOptions:
    mode: str = "region"
    #: Uniform colour quantisation step (1..64); 1 keeps colours exact.
    tolerance: int = 1
    #: Regions smaller than this many pixels are dropped.
    min_region: int = 4
    #: Douglas–Peucker tolerance in pixels; 0 disables simplification.
    simplify: float = 0.6
    #: Chaikin smoothing passes (0..3) applied after simplification.
    smooth: int = 0
    #: Upper bound on distinct colours; larger sets get uniform quantisation.
    max_colors: int = 24
    #: Output scale multiplier for the drawing coordinates.
    scale: float = 1.0
    #: Decimal places for coordinates.
    precision: int = 2
    #: ``#RRGGBB`` background, or ``None`` for transparency.
    background: str | None = "#FFFFFF"
    #: Pixels with alpha below this (0..255) are treated as transparent.
    alpha_floor: int = 128
    #: Physical resolution used for the ``mm`` size in the header.
    dpi: float = 96.0

    def validate(self) -> None:
        if self.mode not in MODES:
            raise VectorError(
                f"Неизвестный метод векторизации: {self.mode!r} (есть {', '.join(MODES)})"
            )
        if not 1 <= int(self.tolerance) <= 64:
            raise VectorError("Допуск цвета должен быть от 1 до 64")
        if int(self.min_region) < 0:
            raise VectorError("Минимальная область не может быть отрицательной")
        if not 0.0 <= float(self.simplify) <= 20.0:
            raise VectorError("Упрощение контура должно быть в диапазоне 0…20 px")
        if not 0 <= int(self.smooth) <= 3:
            raise VectorError("Сглаживание — 0…3 прохода")
        if not 2 <= int(self.max_colors) <= 256:
            raise VectorError("Число цветов должно быть 2…256")
        if not 0.05 <= float(self.scale) <= 10.0:
            raise VectorError("Масштаб вывода должен быть 0,05…10")
        if not 0 <= int(self.precision) <= 4:
            raise VectorError("Точность координат — 0…4 знака")
        if self.background is not None and not _is_hex(self.background):
            raise VectorError("Фон должен быть #RRGGBB или «transparent»")
        if not 1.0 <= float(self.dpi) <= 4800.0:
            raise VectorError("DPI должен быть 1…4800")


@dataclass
class VectorResult:
    svg: str
    width: int
    height: int
    paths: int
    elements: int
    colors: int
    methods: str

    @property
    def size_bytes(self) -> int:
        return len(self.svg.encode("utf-8"))


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #
def _is_hex(value: str) -> bool:
    text = str(value).strip()
    if len(text) != 7 or text[0] != "#":
        return False
    try:
        int(text[1:], 16)
    except ValueError:
        return False
    return True


def _hex(rgb: Sequence[int]) -> str:
    return "#{:02x}{:02x}{:02x}".format(int(rgb[0]), int(rgb[1]), int(rgb[2]))


def _quantised(rgb: np.ndarray, step: int, max_colors: int) -> np.ndarray:
    """Uniform quantisation, tightened automatically when there are too many colours."""

    step = max(1, int(step))
    data = rgb.astype(np.int32)
    while True:
        if step == 1:
            quant = data
        else:
            quant = np.clip((data // step) * step + step // 2, 0, 255)
        packed = (quant[:, :, 0] << 16) | (quant[:, :, 1] << 8) | quant[:, :, 2]
        unique = np.unique(packed)
        if len(unique) <= max_colors or step >= 128:
            return packed
        step = step * 2 if step > 1 else 2


def _colors_of(packed: np.ndarray) -> list[tuple[int, int, str, int]]:
    """``(key, pixel_count, hex, rank)`` sorted by frequency, most common first."""

    values, counts = np.unique(packed, return_counts=True)
    order = np.argsort(-counts)
    result = []
    for rank, index in enumerate(order):
        value = int(values[index])
        result.append(
            (
                value,
                int(counts[index]),
                _hex(((value >> 16) & 255, (value >> 8) & 255, value & 255)),
                rank,
            )
        )
    return result


def _edges_of(mask: np.ndarray) -> dict[tuple[int, int], list[tuple[int, int]]]:
    """Directed boundary edges with the region on the right (clockwise on screen)."""

    m = mask
    up = np.zeros_like(m)
    up[1:, :] = m[:-1, :]
    down = np.zeros_like(m)
    down[:-1, :] = m[1:, :]
    left = np.zeros_like(m)
    left[:, 1:] = m[:, :-1]
    right = np.zeros_like(m)
    right[:, :-1] = m[:, 1:]

    edges: dict[tuple[int, int], list[tuple[int, int]]] = {}
    edges_setdefault = edges.setdefault

    ys, xs = np.nonzero(m & ~up)
    for x, y in zip(xs.tolist(), ys.tolist()):
        edges_setdefault((x, y), []).append((x + 1, y))
    ys, xs = np.nonzero(m & ~right)
    for x, y in zip(xs.tolist(), ys.tolist()):
        edges_setdefault((x + 1, y), []).append((x + 1, y + 1))
    ys, xs = np.nonzero(m & ~down)
    for x, y in zip(xs.tolist(), ys.tolist()):
        edges_setdefault((x + 1, y + 1), []).append((x, y + 1))
    ys, xs = np.nonzero(m & ~left)
    for x, y in zip(xs.tolist(), ys.tolist()):
        edges_setdefault((x, y + 1), []).append((x, y))
    return edges


def _trace(edges: dict[tuple[int, int], list[tuple[int, int]]]) -> list[list[tuple[int, int]]]:
    """Chain directed edges into closed loops, preferring the tightest right turn."""

    loops: list[list[tuple[int, int]]] = []
    budget = MAX_ELEMENTS * 4
    for start in list(edges):
        while edges.get(start):
            loop = [start]
            previous = start
            current = edges[start].pop()
            if not edges[start]:
                del edges[start]
            guard = 0
            while current != start:
                loop.append(current)
                guard += 1
                budget -= 1
                if guard > MAX_ELEMENTS or budget < 0:
                    raise VectorError(
                        "Слишком сложный контур: уменьшите детализацию, допуск цвета "
                        "или разрешение"
                    )
                candidates = edges.get(current)
                if not candidates:
                    break
                if len(candidates) == 1:
                    nxt = candidates.pop()
                    if not candidates:
                        del edges[current]
                else:
                    dy = current[1] - previous[1]
                    dx = current[0] - previous[0]
                    best_index = 0
                    best_key = None
                    for index, end in enumerate(candidates):
                        ex = end[0] - current[0]
                        ey = end[1] - current[1]
                        cross = dx * ey - dy * ex
                        dot = dx * ex + dy * ey
                        key = (cross, dot)
                        if best_key is None or key > best_key:
                            best_key = key
                            best_index = index
                    nxt = candidates.pop(best_index)
                    if not candidates:
                        del edges[current]
                previous, current = current, nxt
            if len(loop) >= 4 and current == start:
                loops.append(loop)
    return loops


def _shoelace(loop: Sequence[tuple[int, int]]) -> float:
    area = 0.0
    for index in range(len(loop)):
        x1, y1 = loop[index]
        x2, y2 = loop[(index + 1) % len(loop)]
        area += x1 * y2 - x2 * y1
    return area / 2.0


def _drop_collinear(loop: Sequence[tuple[int, int]]) -> list[tuple[float, float]]:
    points: list[tuple[float, float]] = [(float(x), float(y)) for x, y in loop]
    if len(points) < 4:
        return points
    result: list[tuple[float, float]] = []
    count = len(points)
    for index in range(count):
        px, py = points[index - 1]
        cx, cy = points[index]
        nx, ny = points[(index + 1) % count]
        if (cx - px) * (ny - cy) - (cy - py) * (nx - cx) != 0:
            result.append((cx, cy))
    return result or points


def _rdp(points: Sequence[tuple[float, float]], tolerance: float) -> list[tuple[float, float]]:
    if len(points) < 3 or tolerance <= 0:
        return list(points)
    start = np.array(points[0], dtype=float)
    end = np.array(points[-1], dtype=float)
    line = end - start
    length = float(np.hypot(*line))
    if length < 1e-9:
        distances = [float(np.hypot(*(np.array(p) - start))) for p in points]
    else:
        normal = np.array([-line[1], line[0]]) / length
        distances = [abs(float(np.dot(np.array(p) - start, normal))) for p in points]
    index = int(np.argmax(distances))
    if distances[index] <= tolerance:
        return [points[0], points[-1]]
    left = _rdp(points[: index + 1], tolerance)
    right = _rdp(points[index:], tolerance)
    return left[:-1] + right


def _simplify_loop(
    points: Sequence[tuple[float, float]], tolerance: float
) -> list[tuple[float, float]]:
    """Closed-loop Douglas–Peucker: split at the point farthest from the start."""

    if len(points) < 5 or tolerance <= 0:
        return list(points)
    x0, y0, x1, y1 = _bounds(points)
    # Мелкая деталь (типичная точка растра) не упрощается: RDP там только тратит время.
    if (x1 - x0) <= 2.0 * tolerance and (y1 - y0) <= 2.0 * tolerance:
        return list(points)
    base = np.array(points[0], dtype=float)
    distances = [float(np.hypot(*(np.array(p) - base))) for p in points]
    far = int(np.argmax(distances))
    if far <= 1 or far >= len(points) - 1:
        return list(points)
    first = _rdp(list(points[: far + 1]), tolerance)
    second = _rdp(list(points[far:]), tolerance)
    return first[:-1] + second[:-1]


def _chaikin(points: Sequence[tuple[float, float]], passes: int) -> list[tuple[float, float]]:
    result = [(float(x), float(y)) for x, y in points]
    for _ in range(max(0, int(passes))):
        if len(result) < 4:
            break
        smoothed: list[tuple[float, float]] = []
        count = len(result)
        for index in range(count):
            x1, y1 = result[index]
            x2, y2 = result[(index + 1) % count]
            smoothed.append((0.75 * x1 + 0.25 * x2, 0.75 * y1 + 0.25 * y2))
            smoothed.append((0.25 * x1 + 0.75 * x2, 0.25 * y1 + 0.75 * y2))
        result = smoothed
    return result


def _bounds(loop: Sequence[tuple[float, float]]) -> tuple[float, float, float, float]:
    xs = [p[0] for p in loop]
    ys = [p[1] for p in loop]
    return min(xs), min(ys), max(xs), max(ys)


def _circle_stats(
    loop: Sequence[tuple[float, float]],
) -> tuple[float, float, float, float]:
    """``(cx, cy, radius, squareness)`` for a contour, from its area and bbox."""

    area = abs(_shoelace([(int(round(x)), int(round(y))) for x, y in loop]))
    x0, y0, x1, y1 = _bounds(loop)
    width = max(1e-6, x1 - x0)
    height = max(1e-6, y1 - y0)
    squareness = area / (width * height)
    return (x0 + x1) / 2.0, (y0 + y1) / 2.0, math.sqrt(max(area, 0.0) / math.pi), squareness


def _hex_floats(value: str) -> tuple[float, float, float]:
    text = str(value).strip().lstrip("#")
    return tuple(int(text[index : index + 2], 16) / 255.0 for index in (0, 2, 4))  # type: ignore[return-value]


def _fmt(value: float, precision: int) -> str:
    if value == int(value):
        return str(int(value))
    text = f"{value:.{precision}f}"
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"


def _path_data(
    loops: Iterable[Sequence[tuple[float, float]]],
    precision: int,
    scale: float = 1.0,
) -> str:
    parts = []
    s = float(scale)
    for loop in loops:
        if len(loop) < 3:
            continue
        first = loop[0]
        segment = [f"M{_fmt(first[0] * s, precision)} {_fmt(first[1] * s, precision)}"]
        for x, y in loop[1:]:
            segment.append(f"L{_fmt(x * s, precision)} {_fmt(y * s, precision)}")
        segment.append("Z")
        parts.append("".join(segment))
    return "".join(parts)


# --------------------------------------------------------------------------- #
# public API
# --------------------------------------------------------------------------- #
def image_to_svg(image: ImageData, options: VectorOptions | None = None) -> VectorResult:
    """Vectorise an already processed image."""

    opts = options or VectorOptions()
    opts.validate()
    width, height = image.width, image.height
    if width < 1 or height < 1:
        raise VectorError("Пустое изображение нельзя векторизовать")
    if width * height > 60_000_000:
        raise VectorError("Изображение больше 60 Мп: уменьшите размер перед векторизацией")

    background = opts.background
    base = None if background is None else _hex_floats(background)
    data, has_alpha = image.to_uint8(background=base)
    rgb = np.ascontiguousarray(data[:, :, :3])
    alpha = data[:, :, 3] if has_alpha and data.shape[2] == 4 else None

    packed = _quantised(rgb, int(opts.tolerance), int(opts.max_colors))
    colors = int(len(np.unique(packed)))

    if opts.mode == "pixel":
        body, paths, elements = _pixel_layer(packed, alpha, opts)
        methods = "pixel"
    else:
        body, paths, elements, methods = _contour_layers(packed, alpha, opts)

    svg = _document(width, height, opts, body, transparent=background is None)
    return VectorResult(
        svg=svg,
        width=width,
        height=height,
        paths=paths,
        elements=elements,
        colors=colors,
        methods=methods,
    )


def _pixel_layer(
    packed: np.ndarray, alpha: np.ndarray | None, opts: VectorOptions
) -> tuple[list[str], int, int]:
    height, width = packed.shape
    if alpha is not None:
        source = np.where(alpha >= int(opts.alpha_floor), packed, -1)
    else:
        source = packed
    rectangles: list[tuple[int, int, int, int, str]] = []
    active: dict[tuple[int, int, str], list[int]] = {}

    for y in range(height):
        row = source[y]
        if width > 1:
            change = np.nonzero(row[1:] != row[:-1])[0] + 1
            starts = np.concatenate(([0], change))
            ends = np.concatenate((change, [width]))
        else:
            starts, ends = np.array([0]), np.array([1])
        seen: set[tuple[int, int, str]] = set()
        for start, end in zip(starts.tolist(), ends.tolist()):
            value = int(row[start])
            if value < 0:
                continue
            colour = _hex(((value >> 16) & 255, (value >> 8) & 255, value & 255))
            key = (start, end, colour)
            seen.add(key)
            entry = active.get(key)
            if entry is None:
                active[key] = [y, y]
            else:
                entry[1] = y
        for key in [k for k in active if k not in seen]:
            y0, y1 = active.pop(key)
            x0, x1, colour = key
            if (x1 - x0) * (y1 - y0 + 1) >= max(1, opts.min_region):
                rectangles.append((x0, y0, x1 - x0, y1 - y0 + 1, colour))
    for key, (y0, y1) in active.items():
        x0, x1, colour = key
        if (x1 - x0) * (y1 - y0 + 1) >= max(1, opts.min_region):
            rectangles.append((x0, y0, x1 - x0, y1 - y0 + 1, colour))

    if len(rectangles) > MAX_ELEMENTS:
        raise VectorError(
            f"{len(rectangles)} прямоугольников — больше предела {MAX_ELEMENTS}. "
            "Увеличьте «мин. область» (например, 4–16), допуск цвета (8–16) или "
            "выберите метод region с упрощением"
        )

    scale = float(opts.scale)
    precision = opts.precision
    groups: dict[str, list[str]] = {}
    for x, y, w, h, colour in rectangles:
        groups.setdefault(colour, []).append(
            f'<rect x="{_fmt(x * scale, precision)}" y="{_fmt(y * scale, precision)}" '
            f'width="{_fmt(w * scale, precision)}" height="{_fmt(h * scale, precision)}"/>'
        )
    body: list[str] = []
    for colour, items in groups.items():
        body.append(f'<g fill="{colour}">' + "".join(items) + "</g>")
    return body, len(groups), len(rectangles)


def _group_loops(
    outers: Sequence[Sequence[tuple[float, float]]],
    holes: Sequence[Sequence[tuple[float, float]]],
) -> list[tuple[list[tuple[float, float]], list[list[tuple[float, float]]]]]:
    """Attach every hole to the smallest outer contour that contains its bbox."""

    groups: list[tuple[list[tuple[float, float]], list[list[tuple[float, float]]]]] = [
        (list(outer), []) for outer in outers
    ]
    if not outers or not holes:
        return groups
    bounds = np.array([_bounds(outer) for outer in outers], dtype=np.float64)
    areas = (bounds[:, 2] - bounds[:, 0]) * (bounds[:, 3] - bounds[:, 1])
    order = np.argsort(areas)  # самый маленький контейнер первым
    sorted_bounds = bounds[order]
    for hole in holes:
        hx0, hy0, hx1, hy1 = _bounds(hole)
        contains = (
            (sorted_bounds[:, 0] <= hx0)
            & (sorted_bounds[:, 1] <= hy0)
            & (sorted_bounds[:, 2] >= hx1)
            & (sorted_bounds[:, 3] >= hy1)
        )
        if not contains.any():
            continue
        groups[int(order[int(np.argmax(contains))])][1].append(list(hole))
    return groups


def _contour_layers(
    packed: np.ndarray, alpha: np.ndarray | None, opts: VectorOptions
) -> tuple[list[str], int, int, str]:
    scale = float(opts.scale)
    precision = opts.precision
    body: list[str] = []
    path_count = 0
    element_count = 0
    used_shape = False
    visible = (
        (alpha >= int(opts.alpha_floor))
        if alpha is not None
        else np.ones(packed.shape, dtype=bool)
    )

    for value, count, colour, _rank in _colors_of(packed):
        if count < max(1, opts.min_region):
            continue
        mask = (packed == value) & visible
        if not mask.any():
            continue
        edges = _edges_of(mask)
        if sum(len(v) for v in edges.values()) > MAX_EDGES:
            raise VectorError(
                "Слишком много границ: изображение слишком шумное для контуров. "
                "Увеличьте допуск цвета, «мин. область» или используйте метод pixel"
            )
        loops = _trace(edges)
        if not loops:
            continue
        if len(loops) > MAX_LOOPS_PER_COLOR:
            raise VectorError(
                f"Цвет {colour}: {len(loops)} контуров — слишком мелкая детализация. "
                "Для такого результата быстрее и точнее метод «pixel»; также помогают "
                "«мин. область» и допуск цвета"
            )

        outers: list[list[tuple[float, float]]] = []
        holes: list[list[tuple[float, float]]] = []
        for loop in loops:
            area = _shoelace(loop)
            points = _drop_collinear(loop)
            points = _simplify_loop(points, float(opts.simplify))
            if opts.smooth:
                points = _chaikin(points, int(opts.smooth))
            if len(points) < 3:
                continue
            if area > 0:
                outers.append(points)
            else:
                holes.append(points)

        remainder: list[list[tuple[float, float]]] = []
        kept_holes: list[list[tuple[float, float]]] = []
        primitives: list[str] = []
        for outer, outer_holes in _group_loops(outers, holes):
            area = abs(_shoelace(outer))
            if area < max(1, opts.min_region):
                continue  # too small to keep, with its holes
            if opts.mode == "shape":
                cx, cy, radius, squareness = _circle_stats(outer)
                if not outer_holes and radius >= 1.0 and squareness >= 0.62:
                    used_shape = True
                    primitives.append(
                        f'<circle cx="{_fmt(cx * scale, precision)}" '
                        f'cy="{_fmt(cy * scale, precision)}" '
                        f'r="{_fmt(radius * scale, precision)}"/>'
                    )
                    continue
            remainder.append(outer)
            kept_holes.extend(outer_holes)

        if primitives:
            body.append(f'<g fill="{colour}">' + "".join(primitives) + "</g>")
            element_count += len(primitives)
            path_count += 1

        data = _path_data([*remainder, *kept_holes], precision, scale)
        if data:
            body.append(f'<path fill="{colour}" fill-rule="evenodd" d="{data}"/>')
            path_count += 1
            element_count += len(remainder) + len(kept_holes)

    return body, path_count, element_count, "shape" if used_shape else "region"


def _document(
    width: int,
    height: int,
    opts: VectorOptions,
    body: Sequence[str],
    *,
    transparent: bool,
) -> str:
    scale = float(opts.scale)
    dpi = float(opts.dpi)
    mm_w = width / dpi * 25.4
    mm_h = height / dpi * 25.4
    vb_w = _fmt(width * scale, opts.precision)
    vb_h = _fmt(height * scale, opts.precision)
    title = f"Dither Studio — {opts.mode}"
    # Контуры по пиксельной сетке и прямоугольники должны читаться как растр без
    # полупрозрачных краёв; сглаженные (Chaikin) пути рисуются обычной точностью.
    crisp = opts.mode == "pixel" or (opts.mode == "region" and int(opts.smooth) == 0)
    rendering = "crispEdges" if crisp else "geometricPrecision"
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{mm_w:.3f}mm" '
        f'height="{mm_h:.3f}mm" viewBox="0 0 {vb_w} {vb_h}" '
        f'shape-rendering="{rendering}">',
        f"<title>{title}</title>",
    ]
    if not transparent and opts.background:
        parts.append(
            f'<rect x="0" y="0" width="{vb_w}" height="{vb_h}" '
            f'fill="{opts.background.lower()}"/>'
        )
    parts.extend(body)
    parts.append("</svg>")
    return "\n".join(parts) + "\n"


def render_svg(
    image: ImageData,
    pipeline: Pipeline,
    options: VectorOptions | None = None,
    *,
    ctx: RenderContext | None = None,
    global_mask=None,
) -> VectorResult:
    """Render the pipeline at full resolution, then vectorise the result."""

    result = pipeline.render(image, ctx or RenderContext(), global_mask=global_mask)
    return image_to_svg(result, options)


def write_svg(text: str, path: str | Path, *, overwrite: bool = False) -> Path:
    """Write the document atomically: a crash never leaves a half-written file."""

    target = Path(path)
    if target.exists() and not overwrite:
        raise VectorError(f"Файл уже существует: {target}")
    if target.parent and not target.parent.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_name(target.name + ".tmp")
    try:
        with open(temporary, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, target)
    except OSError as exc:
        if temporary.exists():
            try:
                temporary.unlink()
            except OSError:
                pass
        raise VectorError(f"Не удалось записать SVG: {exc}") from exc
    return target
