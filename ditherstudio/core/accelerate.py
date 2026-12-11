"""Optional Numba acceleration shared by the hot kernels.

Numba is a declared dependency, but the module degrades to a pure-Python
implementation so that the engine still imports on an unusual environment.
The fallback is correct but far too slow for multi-megapixel images; the GUI
shows which backend is active in the status bar.
"""

from __future__ import annotations

import numpy as np

import math

try:  # pragma: no cover - environment dependent
    from numba import njit, prange

    HAS_NUMBA = True
except Exception:  # pragma: no cover
    HAS_NUMBA = False
    prange = range  # type: ignore[assignment]

    def njit(*args, **kwargs):  # type: ignore[no-redef]
        def decorate(func):
            return func

        if args and callable(args[0]):
            return args[0]
        return decorate


def acceleration_label() -> str:
    return "Numba JIT" if HAS_NUMBA else "Python (медленный резерв)"


@njit(cache=True, fastmath=True, inline="always")
def _srgb_to_linear_scalar(c):  # pragma: no cover - executed inside Numba
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


@njit(cache=True, fastmath=True, inline="always")
def _rgb_to_oklab_scalar(r, g, b):  # pragma: no cover
    lr = _srgb_to_linear_scalar(r)
    lg = _srgb_to_linear_scalar(g)
    lb = _srgb_to_linear_scalar(b)
    l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb
    m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb
    s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb
    l_ = (l if l > 0.0 else 0.0) ** (1.0 / 3.0)
    m_ = (m if m > 0.0 else 0.0) ** (1.0 / 3.0)
    s_ = (s if s > 0.0 else 0.0) ** (1.0 / 3.0)
    return (
        0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
        1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
        0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
    )


if HAS_NUMBA:

    @njit(cache=True, fastmath=True)
    def error_diffuse_kernel(  # pragma: no cover - compiled
        work: np.ndarray,
        palette: np.ndarray,
        palette_lab: np.ndarray,
        offsets_x: np.ndarray,
        offsets_y: np.ndarray,
        weights: np.ndarray,
        serpentine: bool,
        use_lab: bool,
        strength: float,
        cancel: np.ndarray,
    ) -> bool:
        """In-place error diffusion.  Returns False when cancelled."""

        height, width, _ = work.shape
        count = palette.shape[0]
        weight_count = weights.shape[0]
        for y in range(height):
            if (y & 31) == 0 and cancel[0]:
                return False
            right = True
            if serpentine and (y & 1) == 1:
                right = False
            if right:
                x_start, x_end, x_step = 0, width, 1
            else:
                x_start, x_end, x_step = width - 1, -1, -1
            for x in range(x_start, x_end, x_step):
                r = work[y, x, 0]
                g = work[y, x, 1]
                b = work[y, x, 2]
                if r < 0.0:
                    r = 0.0
                elif r > 1.0:
                    r = 1.0
                if g < 0.0:
                    g = 0.0
                elif g > 1.0:
                    g = 1.0
                if b < 0.0:
                    b = 0.0
                elif b > 1.0:
                    b = 1.0
                best = 0
                best_distance = 1e30
                if use_lab:
                    q0, q1, q2 = _rgb_to_oklab_scalar(r, g, b)
                    for index in range(count):
                        d0 = q0 - palette_lab[index, 0]
                        d1 = q1 - palette_lab[index, 1]
                        d2 = q2 - palette_lab[index, 2]
                        distance = d0 * d0 + d1 * d1 + d2 * d2
                        if distance < best_distance:
                            best_distance = distance
                            best = index
                elif count == 2:
                    d0a = r - palette[0, 0]
                    d1a = g - palette[0, 1]
                    d2a = b - palette[0, 2]
                    d0b = r - palette[1, 0]
                    d1b = g - palette[1, 1]
                    d2b = b - palette[1, 2]
                    best = (
                        1
                        if (d0b * d0b + d1b * d1b + d2b * d2b)
                        < (d0a * d0a + d1a * d1a + d2a * d2a)
                        else 0
                    )
                else:
                    for index in range(count):
                        d0 = r - palette[index, 0]
                        d1 = g - palette[index, 1]
                        d2 = b - palette[index, 2]
                        distance = d0 * d0 + d1 * d1 + d2 * d2
                        if distance < best_distance:
                            best_distance = distance
                            best = index
                pr = palette[best, 0]
                pg = palette[best, 1]
                pb = palette[best, 2]
                work[y, x, 0] = pr
                work[y, x, 1] = pg
                work[y, x, 2] = pb
                er = (r - pr) * strength
                eg = (g - pg) * strength
                eb = (b - pb) * strength
                for index in range(weight_count):
                    dx = offsets_x[index]
                    if not right:
                        dx = -dx
                    nx = x + dx
                    ny = y + offsets_y[index]
                    if nx >= 0 and nx < width and ny < height:
                        w = weights[index]
                        work[ny, nx, 0] += er * w
                        work[ny, nx, 1] += eg * w
                        work[ny, nx, 2] += eb * w
        return True

    @njit(cache=True, fastmath=True, inline="always")
    def _hilbert_xy(n: int, distance: int):  # pragma: no cover
        """Map a distance along a Hilbert curve to (x, y) in an n×n square."""

        x = 0
        y = 0
        t = distance
        s = 1
        while s < n:
            rx = 1 & (t // 2)
            ry = 1 & (t ^ rx)
            if ry == 0:
                if rx == 1:
                    x = s - 1 - x
                    y = s - 1 - y
                x, y = y, x
            x += s * rx
            y += s * ry
            t //= 4
            s *= 2
        return x, y

    @njit(cache=True, fastmath=True)
    def riemersma_kernel(  # pragma: no cover - compiled
        work: np.ndarray,
        palette: np.ndarray,
        palette_lab: np.ndarray,
        weights: np.ndarray,
        use_lab: bool,
        strength: float,
        cancel: np.ndarray,
    ) -> bool:
        """Riemersma dithering along a Hilbert curve.

        The error of every quantized pixel is kept in a ring buffer and is
        distributed over the next pixels of the curve with exponentially
        decreasing weights.  Returns False when cancelled.
        """

        height, width, _ = work.shape
        count = palette.shape[0]
        queue = weights.shape[0]
        side = 1
        while side < max(height, width):
            side *= 2
        errors = np.zeros((queue, 3), dtype=np.float32)
        head = 0
        total = side * side
        for step in range(total):
            if (step & 4095) == 0 and cancel[0]:
                return False
            x, y = _hilbert_xy(side, step)
            if x >= width or y >= height:
                continue
            er = 0.0
            eg = 0.0
            eb = 0.0
            for index in range(queue):
                slot = head - 1 - index
                if slot < 0:
                    slot += queue
                weight = weights[index]
                er += errors[slot, 0] * weight
                eg += errors[slot, 1] * weight
                eb += errors[slot, 2] * weight
            r = work[y, x, 0] + er
            g = work[y, x, 1] + eg
            b = work[y, x, 2] + eb
            if r < 0.0:
                r = 0.0
            elif r > 1.0:
                r = 1.0
            if g < 0.0:
                g = 0.0
            elif g > 1.0:
                g = 1.0
            if b < 0.0:
                b = 0.0
            elif b > 1.0:
                b = 1.0
            best = 0
            best_distance = 1e30
            if use_lab:
                q0, q1, q2 = _rgb_to_oklab_scalar(r, g, b)
                for index in range(count):
                    d0 = q0 - palette_lab[index, 0]
                    d1 = q1 - palette_lab[index, 1]
                    d2 = q2 - palette_lab[index, 2]
                    color_distance = d0 * d0 + d1 * d1 + d2 * d2
                    if color_distance < best_distance:
                        best_distance = color_distance
                        best = index
            else:
                for index in range(count):
                    d0 = r - palette[index, 0]
                    d1 = g - palette[index, 1]
                    d2 = b - palette[index, 2]
                    color_distance = d0 * d0 + d1 * d1 + d2 * d2
                    if color_distance < best_distance:
                        best_distance = color_distance
                        best = index
            pr = palette[best, 0]
            pg = palette[best, 1]
            pb = palette[best, 2]
            work[y, x, 0] = pr
            work[y, x, 1] = pg
            work[y, x, 2] = pb
            errors[head, 0] = (r - pr) * strength
            errors[head, 1] = (g - pg) * strength
            errors[head, 2] = (b - pb) * strength
            head += 1
            if head >= queue:
                head = 0
        return True

    @njit(cache=True, fastmath=True, parallel=True)
    def am_coverage_kernel(  # pragma: no cover - compiled
        radius: np.ndarray,
        cell: float,
        cos_a: float,
        sin_a: float,
        shape_code: int,
        aspect: float,
        offsets_x: np.ndarray,
        offsets_y: np.ndarray,
        cancel: np.ndarray,
    ) -> tuple[np.ndarray, bool]:
        """Parallel AM halftone coverage kernel without 4K temporary allocations.

        shape_code: 0=round, 1=square, 2=diamond, 3=ellipse, 4=line, 5=cross.
        """

        height, width = radius.shape
        out = np.empty((height, width), dtype=np.float32)
        n_samples = offsets_x.shape[0]
        inv_samples = np.float32(1.0 / float(n_samples))
        inv_cell = 1.0 / cell
        inv_aspect = 1.0 / aspect
        cancelled = False

        for y in prange(height):
            if (y & 31) == 0 and cancel[0] != 0:
                cancelled = True
                continue
            yf = float(y)
            y_sin = yf * sin_a * inv_cell
            y_cos = yf * cos_a * inv_cell
            dx_u = cos_a * inv_cell
            dx_v = -sin_a * inv_cell
            for x in range(width):
                r_lim = radius[y, x]
                u0 = float(x) * dx_u + y_sin
                v0 = float(x) * dx_v + y_cos
                hits = 0
                for s_idx in range(n_samples):
                    tu = u0 + offsets_x[s_idx]
                    tv = v0 + offsets_y[s_idx]
                    fu = (tu - math.floor(tu)) - 0.5
                    fv = (tv - math.floor(tv)) - 0.5
                    if shape_code == 0:
                        spot = math.sqrt(fu * fu + fv * fv)
                    elif shape_code == 1:
                        af = abs(fu)
                        bf = abs(fv)
                        spot = af if af > bf else bf
                    elif shape_code == 2:
                        spot = abs(fu) + abs(fv)
                    elif shape_code == 3:
                        ey = fv * inv_aspect
                        spot = math.sqrt(fu * fu + ey * ey)
                    elif shape_code == 4:
                        spot = abs(fv)
                    else:
                        af = abs(fu)
                        bf = abs(fv)
                        spot = af if af < bf else bf
                    if spot <= r_lim:
                        hits += 1
                out[y, x] = np.float32(hits) * inv_samples
        return out, (not cancelled and cancel[0] == 0)

else:

    def error_diffuse_kernel(*args, **kwargs):  # type: ignore[misc]
        raise RuntimeError("Numba не установлен — диффузия ошибки недоступна")

    def riemersma_kernel(*args, **kwargs):  # type: ignore[misc]
        raise RuntimeError("Numba не установлен — Riemersma недоступен")

    def am_coverage_kernel(*args, **kwargs):  # type: ignore[misc]
        raise RuntimeError("Numba не установлен — AM halftone kernel недоступен")


def error_diffuse(
    rgb: np.ndarray,
    palette: np.ndarray,
    *,
    offsets_x: np.ndarray,
    offsets_y: np.ndarray,
    weights: np.ndarray,
    serpentine: bool = True,
    use_lab: bool = False,
    strength: float = 1.0,
    cancel: np.ndarray | None = None,
) -> tuple[np.ndarray, bool]:
    """Apply error diffusion and return ``(rgb, completed)``.

    The input array is copied; the caller keeps ownership of its image.
    """

    if not HAS_NUMBA:
        return _error_diffuse_python(
            rgb,
            palette,
            offsets_x=offsets_x,
            offsets_y=offsets_y,
            weights=weights,
            serpentine=serpentine,
            use_lab=use_lab,
            strength=strength,
            cancel=cancel,
        )
    work = np.ascontiguousarray(rgb, dtype=np.float32).copy()
    pal = np.ascontiguousarray(palette, dtype=np.float32)
    pal_lab = (
        np.ascontiguousarray(_rgb_to_lab_array(pal), dtype=np.float32)
        if use_lab
        else np.zeros((1, 3), dtype=np.float32)
    )
    flag = cancel if cancel is not None else np.zeros(1, dtype=np.int32)
    completed = error_diffuse_kernel(
        work,
        pal,
        pal_lab,
        np.ascontiguousarray(offsets_x, dtype=np.int32),
        np.ascontiguousarray(offsets_y, dtype=np.int32),
        np.ascontiguousarray(weights, dtype=np.float32),
        bool(serpentine),
        bool(use_lab),
        float(strength),
        flag,
    )
    return work, bool(completed)


def riemersma(
    rgb: np.ndarray,
    palette: np.ndarray,
    *,
    queue: int = 16,
    use_lab: bool = False,
    strength: float = 1.0,
    cancel: np.ndarray | None = None,
) -> tuple[np.ndarray, bool]:
    """Riemersma dithering with a Hilbert curve and an error ring buffer."""

    queue = int(queue)
    if queue < 1:
        raise ValueError("Очередь ошибки должна быть положительной")
    if not HAS_NUMBA:
        return _riemersma_python(
            rgb,
            palette,
            queue=queue,
            use_lab=use_lab,
            strength=strength,
            cancel=cancel,
        )
    work = np.ascontiguousarray(rgb, dtype=np.float32).copy()
    pal = np.ascontiguousarray(palette, dtype=np.float32)
    pal_lab = (
        np.ascontiguousarray(_rgb_to_lab_array(pal), dtype=np.float32)
        if use_lab
        else np.zeros((1, 3), dtype=np.float32)
    )
    # Newest error gets the largest weight; older errors fade exponentially.
    raw = np.array([2.0 ** (queue - 1 - index) for index in range(queue)], dtype=np.float32)
    weights = np.ascontiguousarray(raw / raw.sum(), dtype=np.float32)
    flag = cancel if cancel is not None else np.zeros(1, dtype=np.int32)
    completed = riemersma_kernel(
        work,
        pal,
        pal_lab,
        weights,
        bool(use_lab),
        float(strength),
        flag,
    )
    return work, bool(completed)


def _rgb_to_lab_array(rgb: np.ndarray) -> np.ndarray:
    from .color import rgb_to_oklab

    return rgb_to_oklab(rgb)


def _error_diffuse_python(
    rgb: np.ndarray,
    palette: np.ndarray,
    *,
    offsets_x: np.ndarray,
    offsets_y: np.ndarray,
    weights: np.ndarray,
    serpentine: bool,
    use_lab: bool,
    strength: float,
    cancel: np.ndarray | None,
) -> tuple[np.ndarray, bool]:
    """Slow reference implementation used only when Numba is absent."""

    from .color import rgb_to_oklab

    work = np.array(rgb, dtype=np.float32, copy=True, order="C")
    height, width, _ = work.shape
    pal = np.asarray(palette, dtype=np.float32)
    pal_lab = rgb_to_oklab(pal) if use_lab else pal
    for y in range(height):
        if cancel is not None and cancel[0]:
            return work, False
        right = not (serpentine and (y & 1) == 1)
        xs = range(width) if right else range(width - 1, -1, -1)
        for x in xs:
            value = np.clip(work[y, x], 0.0, 1.0)
            probe = rgb_to_oklab(value) if use_lab else value
            distances = ((pal_lab - probe) ** 2).sum(axis=1)
            best = int(np.argmin(distances))
            chosen = pal[best]
            work[y, x] = chosen
            error = (value - chosen) * strength
            for ox, oy, weight in zip(offsets_x, offsets_y, weights):
                dx = -int(ox) if not right else int(ox)
                nx, ny = x + dx, y + int(oy)
                if 0 <= nx < width and ny < height:
                    work[ny, nx] += error * float(weight)
    return work, True


def _hilbert_xy_python(n: int, distance: int) -> tuple[int, int]:
    x = 0
    y = 0
    t = distance
    s = 1
    while s < n:
        rx = 1 & (t // 2)
        ry = 1 & (t ^ rx)
        if ry == 0:
            if rx == 1:
                x = s - 1 - x
                y = s - 1 - y
            x, y = y, x
        x += s * rx
        y += s * ry
        t //= 4
        s *= 2
    return x, y


def _riemersma_python(
    rgb: np.ndarray,
    palette: np.ndarray,
    *,
    queue: int,
    use_lab: bool,
    strength: float,
    cancel: np.ndarray | None,
) -> tuple[np.ndarray, bool]:
    """Slow reference Riemersma implementation used without Numba."""

    from .color import rgb_to_oklab

    work = np.array(rgb, dtype=np.float32, copy=True, order="C")
    height, width, _ = work.shape
    pal = np.asarray(palette, dtype=np.float32)
    pal_lab = rgb_to_oklab(pal) if use_lab else pal
    side = 1
    while side < max(height, width):
        side *= 2
    raw = np.array([2.0 ** (queue - 1 - index) for index in range(queue)], dtype=np.float32)
    weights = raw / raw.sum()
    errors = np.zeros((queue, 3), dtype=np.float32)
    head = 0
    for step in range(side * side):
        if cancel is not None and cancel[0]:
            return work, False
        x, y = _hilbert_xy_python(side, step)
        if x >= width or y >= height:
            continue
        error_sum = np.zeros(3, dtype=np.float32)
        for index in range(queue):
            slot = head - 1 - index
            if slot < 0:
                slot += queue
            error_sum += errors[slot] * weights[index]
        value = np.clip(work[y, x] + error_sum, 0.0, 1.0)
        probe = rgb_to_oklab(value) if use_lab else value
        distances = ((pal_lab - probe) ** 2).sum(axis=1)
        best = int(np.argmin(distances))
        chosen = pal[best]
        work[y, x] = chosen
        errors[head] = (value - chosen) * strength
        head += 1
        if head >= queue:
            head = 0
    return work, True

_AM_SHAPE_CODES = {
    "round": 0,
    "square": 1,
    "diamond": 2,
    "ellipse": 3,
    "line": 4,
    "cross": 5,
}


def am_coverage_fast(
    radius: np.ndarray,
    *,
    cell: float,
    angle_deg: float,
    shape: str,
    samples: int,
    aspect: float = 0.65,
    cancel: np.ndarray | None = None,
) -> tuple[np.ndarray, bool]:
    """Compute rotated AM halftone coverage via the Numba parallel kernel."""

    code = _AM_SHAPE_CODES.get(shape)
    if code is None:
        raise ValueError(f"Неизвестная форма растра: {shape}")
    angle = math.radians(float(angle_deg))
    cos_a = float(math.cos(angle))
    sin_a = float(math.sin(angle))
    s = max(1, int(samples))
    if s <= 1:
        ox = np.zeros(1, dtype=np.float64)
        oy = np.zeros(1, dtype=np.float64)
    else:
        xs = []
        ys = []
        for iy in range(s):
            for ix in range(s):
                xs.append(((ix + 0.5) / s - 0.5) / float(cell))
                ys.append(((iy + 0.5) / s - 0.5) / float(cell))
        ox = np.asarray(xs, dtype=np.float64)
        oy = np.asarray(ys, dtype=np.float64)
    flag = cancel if cancel is not None else np.zeros(1, dtype=np.int32)
    rad = np.ascontiguousarray(radius, dtype=np.float32)
    return am_coverage_kernel(rad, float(cell), cos_a, sin_a, code, float(aspect), ox, oy, flag)
