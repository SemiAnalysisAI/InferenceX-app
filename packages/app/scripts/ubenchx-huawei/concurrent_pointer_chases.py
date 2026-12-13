"""Builds the Ascend 950PR concurrent pointer chases dataset by digitizing the article's figure.

    python3 -m venv .venv && .venv/bin/pip install pillow numpy
    .venv/bin/python packages/app/scripts/ubenchx-huawei/concurrent_pointer_chases.py
    bun run fmt:fix

The figure "Ascend 950PR concurrent pointer chases" has two panels over the number of launched
blocks: the whole-launch time in ns per step (left) and the aggregate throughput in million loads
per second (right). No table of the values was published, so the whole-launch time is read back
from the left panel: its marker centres, against an axis calibrated on the panel's grid lines. The
right panel is digitized the same way and only compared with blocks / (ns per step), which is what
it draws; the comparison is printed, and the dataset keeps the one digitized quantity.

The number of launched blocks is an integer, so the x of a marker is rounded to the nearest
integer; the script stops if a marker is further than 0.2 blocks from one. The marker at 56 blocks
lies under the dashed "56 Vector cores" line, so the pixels of that line count as marker where
they cross it.

These values are provisional: when the raw runs are available, this generator is replaced by one
that reads them, with the same chart id and columns, and `extras.provenance.kind` becomes
`measured`.
"""

import numpy as np

from common import run, source, write_dataset
from figure import blobs, colour_mask, erode, fit_axis, line_centres, load_figure

FIGURE = "ascend-vector-pointer-chase.png"
SHA256 = "3b4e512caf670e059ef59a4ab5badf8d0fc21205b18e646271e4ce2cc906be22"

GRID = (225, 232, 235)
# Channel sum under which a pixel in the columns of the dashed reference line counts as a mark.
DARK = 600
VECTOR_CORES = 56
# One pixel is 0.56 ns per step, so a tenth of a nanosecond keeps all the figure can give.
STORED_DECIMALS = 1

# A panel: the columns it spans, its series colour, the tick values of its grid lines (left to
# right, then top to bottom) and the rows that hold its plot.
PANELS = {
    "whole_launch_ns_per_step": {
        "columns": (120, 1010),
        "colour": (199, 0, 11),
        "x_ticks": [0, 10, 20, 30, 40, 50, 60],
        "y_ticks": [400, 350, 300, 250, 200, 150],
    },
    "aggregate_mloads_per_s": {
        "columns": (1150, 2040),
        "colour": (218, 65, 72),
        "x_ticks": [0, 10, 20, 30, 40, 50, 60],
        "y_ticks": [300, 250, 200, 150, 100, 50, 0],
    },
}
PLOT_ROWS = (130, 650)
# Marker radius is about 8 px; the joining line is about 5 px thick. A disc of each of these radii
# fits inside a marker and not inside the line, and separates the markers of 1 to 4 blocks, which
# overlap. The centre of a marker is the mean over the three radii.
EROSION_RADII = (6.0, 6.5, 7.0)
# The launched block counts the figure draws, to check that no marker is missed or invented.
BLOCKS = [1, 2, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 44, 48, 52, 56, 64]


def digitize(rgb: np.ndarray, panel: dict) -> tuple[list[tuple[int, float]], dict]:
    """The (blocks, value) points of one panel, and what the calibration and the markers say."""
    x0, x1 = panel["columns"]
    grid = colour_mask(rgb, GRID, 8)[:, x0:x1]
    # The first two vertical lines are the axis line and the grid line of zero, 3 px apart.
    columns = line_centres(grid[PLOT_ROWS[0] : PLOT_ROWS[1]].sum(axis=0), 200, x0)[1:]
    # The last horizontal line is the axis line under the plot.
    rows = line_centres(grid.sum(axis=1), 300)[:-1]
    x_slope, x_intercept, x_residual = fit_axis(columns, panel["x_ticks"])
    y_slope, y_intercept, y_residual = fit_axis(rows, panel["y_ticks"])

    series = colour_mask(rgb, panel["colour"], 40)
    reference_column = round((VECTOR_CORES - x_intercept) / x_slope)
    # The reference line is 3 px wide and its edge pixels blend with what is under them, so in
    # its columns every dark pixel counts: the line itself is too thin to survive the erosion.
    crossing = rgb.sum(axis=2) < DARK
    crossing[:, : reference_column - 2] = False
    crossing[:, reference_column + 3 :] = False
    marks = (series | crossing)[:, x0:x1]

    centres = []
    for radius in EROSION_RADII:
        found = sorted(blobs(erode(marks, radius)))
        if len(found) != len(BLOCKS):
            raise SystemExit(f"{len(found)} markers at erosion radius {radius}, expected {len(BLOCKS)}")
        centres.append(found)
    points = []
    spread = 0.0
    snap = 0.0
    for index, blocks in enumerate(BLOCKS):
        xs = [centres[r][index][0] + x0 for r in range(len(EROSION_RADII))]
        ys = [centres[r][index][1] for r in range(len(EROSION_RADII))]
        spread = max(spread, max(xs) - min(xs), max(ys) - min(ys))
        x = x_slope * float(np.mean(xs)) + x_intercept
        if abs(x - blocks) > 0.2:
            raise SystemExit(f"marker {index} is at {x:.2f} blocks, expected {blocks}")
        snap = max(snap, abs(x - blocks))
        points.append((blocks, y_slope * float(np.mean(ys)) + y_intercept))
    return points, {
        "x_grid_residual_px": x_residual,
        "y_grid_residual_px": y_residual,
        "units_per_px": abs(y_slope),
        "marker_spread_px": spread,
        "largest_x_snap_blocks": snap,
    }


def main() -> None:
    rgb = load_figure(FIGURE, SHA256)
    latency, latency_check = digitize(rgb, PANELS["whole_launch_ns_per_step"])
    throughput, throughput_check = digitize(rgb, PANELS["aggregate_mloads_per_s"])

    print("whole-launch panel:", latency_check)
    print("throughput panel:  ", throughput_check)
    print("blocks  ns/step  1000*blocks/ns  right panel  residual (M loads/s)  residual (%)")
    residuals = []
    for (blocks, ns), (_, drawn) in zip(latency, throughput):
        derived = blocks / ns * 1000
        residuals.append(drawn - derived)
        print(f"{blocks:6d}  {ns:7.2f}  {derived:14.2f}  {drawn:11.2f}  {drawn - derived:+20.2f}  {(drawn - derived) / derived * 100:+11.2f}")
    print(f"largest residual {max(map(abs, residuals)):.2f} M loads/s, rms {float(np.sqrt(np.mean(np.square(residuals)))):.2f}; one pixel of the right panel is {throughput_check['units_per_px']:.2f} M loads/s")
    by_blocks = dict(latency)
    flat = [by_blocks[blocks] for blocks in BLOCKS if blocks <= 18]
    print(f"article text: near 134 ns through 18 blocks: {min(flat):.2f} to {max(flat):.2f} (mean {float(np.mean(flat)):.2f}); 182 ns at 56: {by_blocks[56]:.2f}; 391 ns at 64: {by_blocks[64]:.2f}")

    ns_per_px = latency_check["units_per_px"]
    dataset = {
        "test": "concurrent-pointer-chases",
        "sources": [source(FIGURE, SHA256)],
        "run": {
            **run("Ascend 950PR concurrent pointer chases"),
            "payload": "16 KiB of integer payload read per launch",
            "provenance": "digitized from the published figure; the raw runs are not in a repository",
        },
        "method": (
            "Pointer chases are launched as 1 to 64 concurrent blocks on the Vector cores of one Ascend 950PR, each launch reading 16 KiB of integer payload. "
            "whole_launch_ns_per_step is the time for the whole launch to complete, per chase step. "
            "The values are not the raw measurements: they are read back from the left panel of the figure (marker centres found by colour and shape, against axes calibrated by least squares on the panel's grid lines). "
            "launched_blocks is the marker's x rounded to the nearest integer, since a block count is an integer; no marker is further than "
            f"{latency_check['largest_x_snap_blocks']:.2f} blocks from one. "
            f"A value is stored to {10 ** -STORED_DECIMALS:g} ns per step, which is finer than the figure can be read. "
            "aggregate_mloads_per_s is derived: 1000 x launched_blocks / whole_launch_ns_per_step, which is what the figure's right panel draws; the right panel was digitized only to check this and is not part of the data."
        ),
        "limitations": [
            f"Digitized from a published figure, not raw measurements: one pixel of the figure is {ns_per_px:.2f} ns per step, and a value is good to about one pixel ({ns_per_px:.1f} ns per step).",
            "Aggregate throughput is computed from the digitized time, so it carries the same relative error; it is not read from the figure's right panel.",
            "The figure gives one value per block count and no spread, sample count or run date; the software versions of the run were not published with it.",
            "The article states the 56 Vector cores of this SKU and reads the jump at 64 blocks as a second wave; the figure does not show how blocks were assigned to cores.",
            "Provisional: to be replaced by the raw runs when they are available.",
        ],
        "charts": [
            {
                "id": "whole-launch",
                "x": {"key": "launched_blocks", "unit": "blocks", "scale": "linear"},
                "metrics": [{"key": "whole_launch_ns_per_step", "unit": "ns/step"}],
                "dimensions": [],
                "references": [],
                "columns": ["launched_blocks", "whole_launch_ns_per_step"],
                "series": [
                    {
                        "key": "ascend950pr",
                        "dimensions": {},
                        "rows": [[blocks, round(ns, STORED_DECIMALS)] for blocks, ns in latency],
                    }
                ],
            }
        ],
        "extras": {
            "provenance": {
                "kind": "digitized",
                "digitized": True,
                "figure": FIGURE,
                "columns": ["whole_launch_ns_per_step"],
                "precision": {"whole_launch_ns_per_step": ns_per_px},
                "precision_note": "One pixel of the figure, in the unit of the column.",
                "stored_decimals": STORED_DECIMALS,
            },
            "vector_cores": {
                "value": VECTOR_CORES,
                "source": "The dashed line of the figure: the 56 Vector cores of Ascend 950PR_9579.",
            },
        },
    }
    print(f"wrote {write_dataset('concurrent-pointer-chases', dataset)}")


if __name__ == "__main__":
    main()
