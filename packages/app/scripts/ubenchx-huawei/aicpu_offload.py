"""Builds the AICPU vs host CPU dataset of the Ascend 950PR by digitizing the article's figure.

    python3 -m venv .venv && .venv/bin/pip install pillow numpy
    .venv/bin/python packages/app/scripts/ubenchx-huawei/aicpu_offload.py
    bun run fmt:fix

The figure "Sparse index selection and gather on 950PR" draws, for six configurations and two
series, the difference in pipeline time between running the metadata steps on the host CPU and on
the AICPUs of the NPU, with a whisker on each side. No table of the values was published, so each
value is read back from the figure: the centre of its marker and the two caps of its whisker,
against an axis calibrated on the ten vertical grid lines.

A marker has a white rim, so a cap that lies under the marker or its rim cannot be seen. Such an
end is written as null: it is not estimated. The article does not say what the whiskers are (a
standard deviation, a confidence interval or a range), so the dataset calls them whisker ends.

The configuration labels are transcribed as drawn ("B1 | 4K capacity"); `batch` is the number
after B and `capacity` the token before "capacity".

These values are provisional: when the raw runs are available, this generator is replaced by one
that reads them, with the same chart id and columns, and `extras.provenance.kind` becomes
`measured`.
"""

import numpy as np

from common import run, source, write_dataset
from figure import blobs, colour_mask, erode, fit_axis, line_centres, load_figure

FIGURE = "aicpu-host-comparison.png"
SHA256 = "6c477f9e093dac3c2a69b73c40359835cfea2826a78b025511cb7db32d87d966"

GRID = (225, 232, 235)
ZERO_LINE = (23, 43, 55)
PLOT_ROWS = (90, 780)
X_TICKS = [-30, -25, -20, -15, -10, -5, 0, 5, 10, 15]
# The legend box of the figure, whose two swatches are not data.
LEGEND = (1560, 640)

# Top to bottom, as the figure labels its rows.
CONFIGURATIONS = [
    ("B1 | 4K capacity", 1, "4K"),
    ("B1 | 32K capacity", 1, "32K"),
    ("B1 | 128K capacity", 1, "128K"),
    ("B4 | 4K capacity", 4, "4K"),
    ("B4 | 32K capacity", 4, "32K"),
    ("B4 | 128K capacity", 4, "128K"),
]
SERIES = [
    {"key": "npu", "label": "Lengths originate on NPU", "colour": (199, 0, 11), "square": False},
    {"key": "host", "label": "Lengths originate on host", "colour": (233, 116, 123), "square": True},
]
# Markers are 16 px across and whisker lines 5 px thick: this neighbourhood fits only a marker.
EROSION_RADIUS = 6
# One pixel is 0.026 µs, so a hundredth of a microsecond keeps all the figure can give.
STORED_DECIMALS = 2
# A cap is 19 or 20 px tall; the whisker line is 4 or 5 px and a marker at most 17 px.
CAP_HEIGHT = 18
BAND_HALF_HEIGHT = 14


def caps(mask: np.ndarray, cx: float, cy: float) -> tuple[float | None, float | None, tuple[int, int]]:
    """The centres of the left and right caps of a marker's whisker, and the marker's columns.

    A cap is a run of columns in which the series colour is at least `CAP_HEIGHT` pixels tall,
    outside the marker and its white rim. An end without one is None.
    """
    row = round(cy)
    band = mask[row - BAND_HALF_HEIGHT : row + BAND_HALF_HEIGHT + 1]
    profile = band.sum(axis=0)
    # The marker: the run of coloured columns that holds its centre, out to its white rim.
    left = right = round(cx)
    while profile[left - 1] > 0:
        left -= 1
    while profile[right + 1] > 0:
        right += 1
    tall = profile >= CAP_HEIGHT
    # The row of the whisker line: it joins the marker's rim to a cap without a break.
    line = mask[row - 1 : row + 2].any(axis=0)

    def cap(step: int, edge: int) -> float | None:
        column = edge + step
        # Across the white rim (at most 3 px), then along the whisker line to its cap.
        gap = 0
        while not line[column]:
            column += step
            gap += 1
            if gap > 3:
                return None
        while line[column] and not tall[column]:
            column += step
        if not tall[column]:
            return None
        end = column
        while tall[end + step]:
            end += step
        return (column + end) / 2

    return cap(-1, left), cap(1, right), (left, right)


def main() -> None:
    rgb = load_figure(FIGURE, SHA256)
    grid = colour_mask(rgb, GRID, 10)[PLOT_ROWS[0] : PLOT_ROWS[1]].sum(axis=0)
    zero = colour_mask(rgb, ZERO_LINE, 30)[PLOT_ROWS[0] : PLOT_ROWS[1]].sum(axis=0)
    columns = sorted(line_centres(grid, 250) + line_centres(zero, 300))
    slope, intercept, residual = fit_axis(columns, X_TICKS)
    print(f"x axis: {1 / slope:.2f} px per µs, largest grid residual {residual:.2f} px, one pixel is {slope:.4f} µs")

    rows_of = np.arange(rgb.shape[0])[:, None]
    series_rows = []
    hidden = []
    for series in SERIES:
        mask = colour_mask(rgb, series["colour"], 60)
        mask[:, LEGEND[0] :] &= rows_of < LEGEND[1]
        markers = sorted(blobs(erode(mask, EROSION_RADIUS, series["square"])), key=lambda blob: blob[1])
        if len(markers) != len(CONFIGURATIONS):
            raise SystemExit(f"{series['key']}: {len(markers)} markers, expected {len(CONFIGURATIONS)}")
        rows = []
        for index, ((cx, cy, _), (label, batch, capacity)) in enumerate(zip(markers, CONFIGURATIONS)):
            low_px, high_px, (left, right) = caps(mask, cx, cy)
            to_us = lambda pixel: None if pixel is None else slope * pixel + intercept
            value, low, high = to_us(cx), to_us(low_px), to_us(high_px)
            if low is None or high is None:
                # The end is somewhere under the marker and its rim (3 px on each side).
                reach = slope * (right + 3 - cx) if high is None else slope * (cx - (left - 3))
                hidden.append((series["key"], label, "upper" if high is None else "lower", reach))
            stored = lambda us: None if us is None else round(us, STORED_DECIMALS)
            rows.append([index, label, batch, capacity, stored(value), stored(low), stored(high)])
            print(f"{series['key']:5s} {label:20s} {value:+8.3f}  [{'hidden' if low is None else f'{low:+8.3f}'}, {'hidden' if high is None else f'{high:+8.3f}'}]  marker px {cx:.1f}, {cy:.1f}")
        series_rows.append(rows)

    hidden_notes = [
        f"{label}, lengths on the {'NPU' if key == 'npu' else 'host'}: the {end} whisker end is not visible in the figure. It lies under the marker, less than {reach:.2f} µs from the centre, and is left missing."
        for key, label, end, reach in hidden
    ]
    dataset = {
        "test": "aicpu-offload",
        "sources": [source(FIGURE, SHA256)],
        "run": {
            **run("Sparse index selection and gather on 950PR"),
            "aicpu": "Linx816 AArch64 AICPU cores of the NPU: 7 configured, 6 visible, 5 executing on this SKU",
            "workload": "DSA planning, index selection and gather steps, as vLLM-ascend runs them on the AICPUs",
            "provenance": "digitized from the published figure; the raw runs are not in a repository",
        },
        "method": (
            "For DeepSeek sparse attention (DSA), a small scheduling step reads the current sequence lengths and assigns indexer work to accelerator cores, and the planning, index selection and gather steps run either on the AICPUs of the NPU (as in vLLM-ascend) or on the host CPU. "
            "host_minus_aicpu_us is the pipeline time with the metadata steps on the host minus the pipeline time with them on the AICPUs, in microseconds: positive means the AICPU pipeline is faster, negative means the host pipeline is faster. "
            "The two series differ in where the sequence lengths originate: on the NPU or on the host. "
            "configuration is the row label of the figure as drawn; batch is the number after B in it and capacity the token before the word capacity. "
            "The values are not the raw measurements: they are read back from the figure (marker centres and whisker caps found by colour and shape, against an axis calibrated by least squares on the ten vertical grid lines). "
            "whisker_low_us and whisker_high_us are the two ends of the whisker the figure draws through each marker. "
            f"A value is stored to {10 ** -STORED_DECIMALS:g} µs, which is finer than the figure can be read."
        ),
        "limitations": [
            f"Digitized from a published figure, not raw measurements: one pixel of the figure is {slope:.3f} µs, and a value is good to about one pixel ({slope:.2f} µs).",
            "The article does not say what the whiskers are (a standard deviation, a confidence interval or a range), so they are given as drawn and not named.",
            *hidden_notes,
            "The article does not define B and the capacity further; whether K is 1,000 or 1,024 is not stated, so capacity is kept as the label.",
            "The figure gives no sample count, run date or software versions, and not the absolute pipeline times the difference is taken from.",
            "Provisional: to be replaced by the raw runs when they are available.",
        ],
        "charts": [
            {
                "id": "pipeline-time-difference",
                "x": {"key": "configuration_index", "unit": "configuration", "scale": "linear"},
                "metrics": [{"key": "host_minus_aicpu_us", "unit": "µs"}],
                "dimensions": [{"key": "lengths_origin", "values": [series["key"] for series in SERIES]}],
                "references": [
                    {
                        "key": "no_difference",
                        "metric": "host_minus_aicpu_us",
                        "value": 0,
                        "source": "The zero line of the figure: both pipelines take the same time.",
                    }
                ],
                "columns": [
                    "configuration_index",
                    "configuration",
                    "batch",
                    "capacity",
                    "host_minus_aicpu_us",
                    "whisker_low_us",
                    "whisker_high_us",
                ],
                "series": [
                    {"key": series["key"], "dimensions": {"lengths_origin": series["key"]}, "rows": rows}
                    for series, rows in zip(SERIES, series_rows)
                ],
            }
        ],
        "extras": {
            "provenance": {
                "kind": "digitized",
                "digitized": True,
                "figure": FIGURE,
                "columns": ["host_minus_aicpu_us", "whisker_low_us", "whisker_high_us"],
                "precision": {
                    "host_minus_aicpu_us": slope,
                    "whisker_low_us": slope,
                    "whisker_high_us": slope,
                },
                "precision_note": "One pixel of the figure, in the unit of the column.",
                "stored_decimals": STORED_DECIMALS,
            },
            "series_labels": {series["key"]: series["label"] for series in SERIES},
        },
    }
    print(f"wrote {write_dataset('aicpu-offload', dataset)}")


if __name__ == "__main__":
    main()
