"""Reads plotted values back from a published figure (Python 3.10+, Pillow and NumPy).

The Huawei views whose raw runs are not in a repository are digitized from the figures of the
SemiAnalysis article "The Huawei-DeepSeek Symbiosis", which this repository holds under
packages/app/public/images/huawei-deepseek/. A digitizer pins its figure by SHA-256, finds the grid
lines of the plot to calibrate each axis by least squares, finds the markers by their colour and
shape, and converts their centres to data values. Nothing is smoothed and nothing is filled in.
"""

import hashlib
from pathlib import Path

import numpy as np
from PIL import Image

APP_ROOT = Path(__file__).resolve().parents[2]
FIGURE_ROOT = APP_ROOT / "public" / "images" / "huawei-deepseek"


def load_figure(name: str, sha256: str) -> np.ndarray:
    """The figure as an RGB array over white, after checking the file against its pinned sha256."""
    path = FIGURE_ROOT / name
    actual = hashlib.sha256(path.read_bytes()).hexdigest()
    if actual != sha256:
        raise SystemExit(f"{name}: sha256 {actual}, expected {sha256}")
    image = Image.open(path).convert("RGBA")
    white = Image.new("RGBA", image.size, (255, 255, 255, 255))
    return np.asarray(Image.alpha_composite(white, image).convert("RGB")).astype(int)


def colour_mask(rgb: np.ndarray, colour: tuple[int, int, int], tolerance: int) -> np.ndarray:
    """Pixels within `tolerance` of a colour, as the sum of the three channel differences."""
    return np.abs(rgb - np.array(colour)).sum(axis=2) <= tolerance


def line_centres(profile: np.ndarray, threshold: int, offset: int = 0) -> list[float]:
    """Centres of the runs of a row or column profile at or above `threshold`."""
    centres: list[float] = []
    start = None
    for index, value in enumerate(list(profile) + [0]):
        if value >= threshold and start is None:
            start = index
        elif value < threshold and start is not None:
            centres.append(offset + (start + index - 1) / 2)
            start = None
    return centres


def fit_axis(pixels: list[float], values: list[float]) -> tuple[float, float, float]:
    """Least-squares `value = slope * pixel + intercept` through the grid lines of an axis.

    Returns the slope, the intercept and the largest residual in pixels, which says how well the
    grid lines found agree with the tick values they were given.
    """
    if len(pixels) != len(values):
        raise SystemExit(f"axis: {len(pixels)} grid lines for {len(values)} tick values")
    slope, intercept = np.polyfit(np.array(pixels), np.array(values), 1)
    residual = np.abs((np.array(values) - intercept) / slope - np.array(pixels)).max()
    return float(slope), float(intercept), float(residual)


def erode(mask: np.ndarray, radius: float, square: bool = False) -> np.ndarray:
    """Pixels whose whole neighbourhood of `radius` (a disc, or a square) lies inside the mask.

    A marker survives as a small blob round its centre; the lines that join markers and the caps
    of error bars, which are thinner than the neighbourhood, do not.
    """
    reach = int(np.ceil(radius))
    height, width = mask.shape
    padded = np.zeros((height + 2 * reach, width + 2 * reach), dtype=bool)
    padded[reach : reach + height, reach : reach + width] = mask
    result = np.ones_like(mask)
    for dy in range(-reach, reach + 1):
        for dx in range(-reach, reach + 1):
            if not square and dx * dx + dy * dy > radius * radius:
                continue
            result &= padded[reach + dy : reach + dy + height, reach + dx : reach + dx + width]
    return result


def blobs(mask: np.ndarray) -> list[tuple[float, float, int]]:
    """Connected groups of pixels (8-neighbourhood) as (centre x, centre y, pixel count)."""
    seen = np.zeros_like(mask)
    found: list[tuple[float, float, int]] = []
    for y0, x0 in zip(*np.nonzero(mask)):
        if seen[y0, x0]:
            continue
        stack = [(int(y0), int(x0))]
        seen[y0, x0] = True
        ys: list[int] = []
        xs: list[int] = []
        while stack:
            y, x = stack.pop()
            ys.append(y)
            xs.append(x)
            for ny in (y - 1, y, y + 1):
                for nx in (x - 1, x, x + 1):
                    if (
                        0 <= ny < mask.shape[0]
                        and 0 <= nx < mask.shape[1]
                        and mask[ny, nx]
                        and not seen[ny, nx]
                    ):
                        seen[ny, nx] = True
                        stack.append((ny, nx))
        found.append((float(np.mean(xs)), float(np.mean(ys)), len(xs)))
    return found
