"""Builds the Trainium3 matmul performance dataset (Tensor Engine modes over matmul width).

    python3 packages/app/scripts/ubenchx-trainium3/matmul_performance.py /path/to/InferenceX
    bun run fmt:fix

Every CSV row is one profiled execution of a 1,024-matmul burst, written by
ubenchX/trn3_matmul/parse.py at the pinned commit (II_ns, II_cycles, dur_ns, dur_cycles and TFLOPS
are measured over the full-rate window, parse.py:71-96). The reduction is the one the upstream
comparison figures share:

  later file wins   per shape, keep only the rows of the last listed CSV that holds it, before
                    any other filter        trn3_quad_mx_matmul/plot_tflops.py:47-51,
                                            trn3_quad_mx_matmul/plot_fixed.py:50-54,
                                            trn3_quad_mx_tiling/plot_tflops.py:52-55
  released only     drop executions whose throttle_release_ns is empty: the start-up throttle
                    never released          trn3_double_fp8_matmul/plot_tflops.py:50,
                                            trn3_double_fp8_matmul/plot_fixed.py:49,
                                            trn3_quad_mx_matmul/plot_tflops.py:56,
                                            trn3_quad_mx_matmul/plot_fixed.py:55,
                                            trn3_quad_mx_tiling/plot_tflops.py:56
  median            of each column on its own over the 2 or 3 executions left
                                            trn3_double_fp8_matmul/plot_tflops.py:55,
                                            trn3_quad_mx_matmul/plot_tflops.py:61,
                                            trn3_quad_mx_matmul/plot_fixed.py:56
  no value          a point whose median TFLOPS is NaN is not plotted
                                            trn3_quad_mx_tiling/plot_tflops.py:57
  PSUM-limited      row-tiled points upstream leaves out (EXCLUDE)
                                            trn3_quad_mx_tiling/plot_tflops.py:43-46

The M sweep (BF16 only) keys "later file wins" on (N, M), because no (N, M) pair repeats across
its files. Peaks are arithmetic, not measurements: 128 x 128 PEs x 2 FLOP x 2.4 GHz x values per PE
(trn3_matmul/plot_tflops.py:19, trn3_double_fp8_matmul/plot_tflops.py:34-37,
trn3_quad_mx_matmul/plot_tflops.py:34-37, trn3_quad_mx_tiling/plot_tflops.py:35).
"""

import math
import statistics
import sys
from pathlib import Path

from common import check_clone, read_csv, source, write_dataset

BF16_DIR = "ubenchX/trn3_matmul/results/trn3_48xlarge_rev2_2026-11-10_"
FP8_DIR = "ubenchX/trn3_double_fp8_matmul/results/trn3_48xlarge_rev2_2026-11-10_"
MX_DIR = "ubenchX/trn3_quad_mx_matmul/results/trn3_48xlarge_rev2_2026-11-"
TILING_DIR = "ubenchX/trn3_quad_mx_tiling/results/trn3_48xlarge_rev2_2026-11-"

# The order of this list is the `source_index` column.
FILES = {
    "bf16_fixed": (f"{BF16_DIR}fixed.csv", "49ad0401f859598933ffe626f48e8872ee62cd797332787f1cb8936602adb95e"),
    "bf16_big_n": (f"{BF16_DIR}bigN.csv", "04cc51c0730c1781f4a4902ad700b8aadb5f94c0f0423877bbbe98c41af1373f"),
    "bf16_fixed_m": (
        f"{BF16_DIR}fixed_m_n128_n4096.csv",
        "70a7a54f4697a07bf44d79a60ef21ee5454288ba34a01e8ff3e9bc97c9ebc7b4",
    ),
    "bf16_alt": (f"{BF16_DIR}ls_alt.csv", "9663dabb0db920b7b0b36b52b3796f6d01b53104385ed05d1e03ac5963fe9100"),
    "alt_warmup": (f"{FP8_DIR}alt_warmup.csv", "b899a1adf7380b5ce2d2b199ff5260b60d6d60c207f3f75344c16460e66ceef8"),
    "fp8": (f"{FP8_DIR}fp8dr.csv", "5cfad2b44da1578e459289219d24274686019ac662feb9fbc90c6351dbd0ae57"),
    "fp8_big_n": (f"{FP8_DIR}fp8dr_bigN.csv", "1e150a1f440ab2dd1bd5ea6587263fdfeb529b5ba7170d3650368e484a3eca1c"),
    "mx": (f"{MX_DIR}10_mx.csv", "97da5f8e3edf6dcdf56b274f4f6e666facda70284234dcb2de93eed1d1c46ab8"),
    "mx_rerun": (
        f"{MX_DIR}11_mx_rerun_serial.csv",
        "ccee124d57d0d45d504aa324ff3e032d3282882cf8b153c77dc4de289115af8a",
    ),
    "mx_small_k": (
        f"{TILING_DIR}11_mx_small_k.csv",
        "a7dc1d5fbdaed862e519c5ab9a9d20643c37a8e553289074e4e7942d18d1f971",
    ),
}
SOURCE_INDEX = {name: index for index, name in enumerate(FILES)}
FILES_ORDER = list(FILES)

PES = 128  # the PE array is 128 x 128
CLOCK_HZ = 2.4e9  # the peaks use exactly 2.4 GHz (trn3_matmul/plot_tflops.py:19)
BURST_MATMULS = 1024
WORKLOADS = ("alternating", "back-to-back")


def peak_tflops(k: int, m: int = PES) -> float:
    """2 FLOP per multiply-accumulate, K x M of them per cycle when one column streams per cycle."""
    return 2 * k * m * CLOCK_HZ / 1e12


# key, format, kernels per workload, K (contraction per instruction), partitions per instruction (Kp),
# row tiles side by side, CSV order per workload (later wins), N upstream leaves out as PSUM-limited
MODES = [
    {
        "key": "bf16",
        "format": "bf16",
        "kernels": {"back-to-back": "mm_bf16_fixed", "alternating": "ls_bf16_alt"},
        "k_contraction": 128,
        "partitions": 128,
        "row_tiles": 1,
        "values_per_pe": 1,
        # trn3_double_fp8_matmul/plot_fixed.py and plot_tflops.py are run with --bf16 in this order.
        "files": {"back-to-back": ["bf16_fixed", "bf16_big_n"], "alternating": ["bf16_alt", "bf16_big_n", "alt_warmup"]},
        "psum_limited": [],
    },
    {
        "key": "fp8_double_row",
        "format": "fp8",
        "kernels": {"back-to-back": "mm_fp8dr_fixed", "alternating": "ls_fp8dr_alt"},
        "k_contraction": 256,
        "partitions": 128,
        "row_tiles": 1,
        "values_per_pe": 2,
        "files": {"back-to-back": ["fp8", "fp8_big_n"], "alternating": ["fp8", "fp8_big_n", "alt_warmup"]},
        "psum_limited": [],
    },
    {
        "key": "mxfp8_full_array",
        "format": "mxfp8",
        "kernels": {"back-to-back": "mm_mx_fixed", "alternating": "ls_mx_alt"},
        "k_contraction": 512,
        "partitions": 128,
        "row_tiles": 1,
        "values_per_pe": 4,
        "files": {"back-to-back": ["mx", "mx_rerun"], "alternating": ["mx", "mx_rerun"]},
        "psum_limited": [],
    },
    {
        "key": "mxfp8_kp64_tiled",
        "format": "mxfp8",
        "kernels": {"alternating": "ls_mx_alt_tiled"},
        "k_contraction": 256,
        "partitions": 64,
        "row_tiles": 2,
        "values_per_pe": 4,
        "files": {"alternating": ["mx_small_k"]},
        "psum_limited": [4096],
    },
    {
        "key": "mxfp8_kp64_untiled",
        "format": "mxfp8",
        "kernels": {"alternating": "ls_mx_alt_untiled"},
        "k_contraction": 256,
        "partitions": 64,
        "row_tiles": 1,
        "values_per_pe": 4,
        "files": {"alternating": ["mx_small_k"]},
        "psum_limited": [],
    },
    {
        "key": "mxfp8_kp32_tiled",
        "format": "mxfp8",
        "kernels": {"alternating": "ls_mx_alt_tiled"},
        "k_contraction": 128,
        "partitions": 32,
        "row_tiles": 4,
        "values_per_pe": 4,
        "files": {"alternating": ["mx_small_k"]},
        "psum_limited": [2048, 4096],
    },
    {
        "key": "mxfp8_kp32_untiled",
        "format": "mxfp8",
        "kernels": {"alternating": "ls_mx_alt_untiled"},
        "k_contraction": 128,
        "partitions": 32,
        "row_tiles": 1,
        "values_per_pe": 4,
        "files": {"alternating": ["mx_small_k"]},
        "psum_limited": [],
    },
]


def mode_peak_tflops(mode: dict) -> float:
    """The whole array's peak for full-array and row-tiled modes; the busy rows' share when untiled."""
    return peak_tflops(mode["partitions"] * mode["row_tiles"] * mode["values_per_pe"])


COLUMNS = [
    "n_moving_columns",
    "m_stationary_columns",
    "k_contraction",
    "throughput_tflops",
    "throughput_min_tflops",
    "throughput_max_tflops",
    "ii_cycles",
    "ii_ns",
    "latency_cycles",
    "latency_ns",
    "peak_tflops",
    "executions_profiled",
    "executions_kept",
    "executions_rethrottled",
    "full_rate_matmuls_min",
    "full_rate_matmuls_max",
    "sustained_ii_cycles",
    "executions_superseded",
    "warmup_matmuls",
    "neuroncore",
    "source_index",
]
METRICS = [
    {"key": "throughput_tflops", "unit": "TFLOP/s"},
    {"key": "ii_cycles", "unit": "cycles"},
    {"key": "latency_cycles", "unit": "cycles"},
    {"key": "ii_ns", "unit": "ns"},
    {"key": "latency_ns", "unit": "ns"},
]


def number(value: str | None) -> float:
    """An empty cell and an absent column are both NaN, as pandas reads them."""
    return float(value) if value not in (None, "") else math.nan


def median(rows: list[dict], column: str) -> float | None:
    """pandas' median: NaN skipped, the mean of the middle two for an even count, None if all NaN."""
    values = [number(row.get(column)) for row in rows]
    values = [value for value in values if not math.isnan(value)]
    return statistics.median(values) if values else None


class Reducer:
    def __init__(self, clone: Path):
        self.rows = {name: read_csv(clone, path) for name, (path, _sha) in FILES.items()}
        self.clocks = {row["clock_ghz"] for rows in self.rows.values() for row in rows}
        if len(self.clocks) != 1:
            raise SystemExit(f"more than one Tensor Engine clock: {sorted(self.clocks)}")

    def groups(self, kernel: str, k: int, files: list[str]) -> dict[tuple[int, int], dict]:
        """Executions per (N, M) from the last listed file that holds the shape, and how many earlier
        executions that file replaced."""
        tagged = [
            (order, name, row)
            for order, name in enumerate(files)
            for row in self.rows[name]
            if row["kernel"] == kernel and int(row["K"]) == k
        ]
        last: dict[tuple[int, int], int] = {}
        for order, _name, row in tagged:
            shape = (int(row["N"]), int(row["M"]))
            last[shape] = max(last.get(shape, -1), order)
        groups: dict[tuple[int, int], dict] = {}
        for order, name, row in tagged:
            shape = (int(row["N"]), int(row["M"]))
            group = groups.setdefault(shape, {"file": files[last[shape]], "rows": [], "superseded": 0})
            if order == last[shape]:
                group["rows"].append(row)
            else:
                group["superseded"] += 1
        return groups

    def point(self, shape: tuple[int, int], group: dict, k: int, peak: float) -> list | None:
        """One plotted point, or None when no kept execution has a full-rate value."""
        n, m = shape
        profiled = group["rows"]
        kept = [row for row in profiled if row["throttle_release_ns"] != ""]
        tflops = [number(row["TFLOPS"]) for row in kept]
        tflops = [value for value in tflops if not math.isnan(value)]
        if not tflops:
            return None
        if len(tflops) != len(kept):
            raise SystemExit(f"{group['file']} N={n} M={m}: a kept execution has no full-rate value")
        rethrottled = [row for row in kept if row.get("rethrottle_ns") not in (None, "")]
        full_rate = [int(row["steady_mm"]) for row in rethrottled]
        cores = {int(row["core"]) for row in profiled}
        # Files written before the warm-up existed have no warmup_mm column: no warm-up.
        warmups = {int(row.get("warmup_mm") or 0) for row in profiled}
        if len(cores) != 1 or len(warmups) != 1:
            raise SystemExit(f"{group['file']} N={n} M={m}: mixed cores {cores} or warm-ups {warmups}")
        if any(int(row["num_mm"]) != BURST_MATMULS for row in profiled):
            raise SystemExit(f"{group['file']} N={n} M={m}: burst is not {BURST_MATMULS} matmuls")
        return [
            n,
            m,
            k,
            statistics.median(tflops),
            min(tflops),
            max(tflops),
            median(kept, "II_cycles"),
            median(kept, "II_ns"),
            median(kept, "dur_cycles"),
            median(kept, "dur_ns"),
            peak,
            len(profiled),
            len(kept),
            len(rethrottled),
            min(full_rate) if full_rate else None,
            max(full_rate) if full_rate else None,
            median(kept, "II_rethrottled_cycles"),
            group["superseded"],
            warmups.pop(),
            cores.pop(),
            SOURCE_INDEX[group["file"]],
        ]


def n_sweep(reducer: Reducer, workload: str) -> tuple[dict, list[list]]:
    """The chart of one workload over N at M = 128, and the measured points it leaves out."""
    series, omitted = [], []
    for mode in MODES:
        kernel = mode["kernels"].get(workload)
        if kernel is None:
            continue
        k = mode["k_contraction"]
        peak = mode_peak_tflops(mode)
        rows = []
        for shape, group in sorted(reducer.groups(kernel, k, mode["files"][workload]).items()):
            n, m = shape
            if m != PES:
                continue
            point = reducer.point(shape, group, k, peak)
            limited = n in mode["psum_limited"]
            if point is not None and not limited:
                rows.append(point)
                continue
            kept = [row for row in group["rows"] if row["throttle_release_ns"] != ""]
            omitted.append(
                [
                    mode["key"],
                    n,
                    "psum_limited" if limited else "no_full_rate_window",
                    None if point is None else point[COLUMNS.index("throughput_tflops")],
                    None if point is None else point[COLUMNS.index("ii_cycles")],
                    None if point is None else point[COLUMNS.index("latency_cycles")],
                    median(kept, "II_rethrottled_cycles"),
                    len(group["rows"]),
                    len(kept),
                ]
            )
        series.append({"key": mode["key"], "dimensions": {"mode": mode["key"], "format": mode["format"]}, "rows": rows})
    peaks = sorted({mode_peak_tflops(mode) for mode in MODES if workload in mode["kernels"]})
    peak_notes = {
        peak_tflops(128): (
            "peak_one_value_per_pe",
            "128 x 128 PEs x 2 FLOP x 2.4 GHz, one bf16 value per PE (trn3_matmul/plot_tflops.py:19); "
            "also a quarter of the MXFP8 peak, the derived ceiling of the untiled Kp=32 kernel",
        ),
        peak_tflops(256): (
            "peak_two_values_per_pe",
            "Twice the one-value peak: double_row packs two fp8 values per PE "
            "(trn3_double_fp8_matmul/plot_tflops.py:34-37); also half of the MXFP8 peak, the derived ceiling "
            "of the untiled Kp=64 kernel",
        ),
        peak_tflops(512): (
            "peak_four_values_per_pe",
            "Four times the one-value peak: MXFP8 packs four fp8 values per PE, for the full array and for "
            "row tiles that fill it (trn3_quad_mx_matmul/plot_tflops.py:34-37, trn3_quad_mx_tiling/plot_tflops.py:35)",
        ),
    }
    chart = {
        "id": f"n-sweep-{workload}",
        "x": {"key": "n_moving_columns", "unit": "columns", "scale": "log"},
        "metrics": METRICS,
        "dimensions": [
            {"key": "mode", "values": [mode["key"] for mode in MODES]},
            {"key": "format", "values": ["bf16", "fp8", "mxfp8"]},
        ],
        "references": [
            {"key": peak_notes[peak][0], "metric": "throughput_tflops", "value": peak, "source": peak_notes[peak][1]}
            for peak in peaks
        ],
        "columns": COLUMNS,
        "series": series,
    }
    return chart, omitted


M_SWEEP_FILES = {
    # No (N, M) pair repeats across these files, so "later file wins" keyed on (N, M) keeps them all.
    "back-to-back": ["bf16_fixed", "bf16_big_n", "bf16_fixed_m"],
    "alternating": ["bf16_alt", "bf16_big_n", "alt_warmup"],
}


def m_sweep(reducer: Reducer, workload: str) -> dict:
    """BF16 over the stationary width M, one series per N that was swept over M."""
    bf16 = MODES[0]
    k = bf16["k_contraction"]
    groups = reducer.groups(bf16["kernels"][workload], k, M_SWEEP_FILES[workload])
    swept = sorted({n for n, m in groups if m != PES})
    series = []
    for n in swept:
        rows = []
        for shape, group in sorted(groups.items()):
            if shape[0] != n:
                continue
            # The peak follows M: only M of the 128 PE columns hold weights (ubenchX/README.md:277-278).
            point = reducer.point(shape, group, k, peak_tflops(k, shape[1]))
            if point is None:
                raise SystemExit(f"M sweep {workload} N={n} M={shape[1]} has no full-rate value")
            rows.append(point)
        series.append({"key": f"bf16_n{n}", "dimensions": {"mode": "bf16", "n_moving_columns": str(n)}, "rows": rows})
    return {
        "id": f"m-sweep-{workload}",
        "x": {"key": "m_stationary_columns", "unit": "columns", "scale": "linear"},
        "metrics": METRICS,
        "dimensions": [
            {"key": "mode", "values": ["bf16"]},
            {"key": "n_moving_columns", "values": [str(n) for n in swept]},
        ],
        "references": [],
        "columns": COLUMNS,
        "series": series,
    }


MXFP8_SLOW_WIDTHS = (1024, 2048, 4096)


def mxfp8_large_n_limitation(reducer: Reducer, charts: list[dict]) -> str:
    """The MXFP8 back-to-back slowdown at large N, worded from the reduced points so it cannot drift."""

    def points(workload: str) -> list[dict]:
        chart = next(chart for chart in charts if chart["id"] == f"n-sweep-{workload}")
        series = next(series for series in chart["series"] if series["key"] == "mxfp8_full_array")
        rows = [dict(zip(COLUMNS, row)) for row in series["rows"]]
        return [row for row in rows if row["n_moving_columns"] in MXFP8_SLOW_WIDTHS]

    alternating, back_to_back = points("alternating"), points("back-to-back")
    if any(row["executions_rethrottled"] for row in back_to_back):
        raise SystemExit("MXFP8 back-to-back at large N was re-throttled; reword the limitation")
    if any(FILES_ORDER[row["source_index"]] != "mx_rerun" for row in back_to_back):
        raise SystemExit("MXFP8 back-to-back at large N is not from the serial re-run; reword the limitation")
    # The 16-chip sweep these points replace, reduced on its own, gives the same throughput.
    mode = next(mode for mode in MODES if mode["key"] == "mxfp8_full_array")
    sweep = reducer.groups(mode["kernels"]["back-to-back"], mode["k_contraction"], ["mx"])
    for row in back_to_back:
        shape = (row["n_moving_columns"], PES)
        first = reducer.point(shape, sweep[shape], mode["k_contraction"], row["peak_tflops"])
        if first is None or abs(first[COLUMNS.index("throughput_tflops")] / row["throughput_tflops"] - 1) > 0.01:
            raise SystemExit(f"MXFP8 back-to-back N={shape[0]}: the re-run differs from the sweep; reword")

    def span(values: list[float], unit: str = "") -> str:
        low, high = round(min(values)), round(max(values))
        return f"{low}{unit}" if low == high else f"{low}{unit} to {high}{unit}"

    slow = [row["throughput_tflops"] for row in back_to_back]
    fast = [row["throughput_tflops"] for row in alternating]
    deficit = [(1 - b["throughput_tflops"] / a["throughput_tflops"]) * 100 for a, b in zip(alternating, back_to_back)]
    over_fit = [(row["ii_cycles"] / (row["n_moving_columns"] + 6) - 1) * 100 for row in back_to_back]
    return (
        f"MXFP8 back-to-back at N=1024, 2048 and 4096 runs at {span(slow)} TFLOP/s, {span(deficit, '%')} below the "
        f"alternating kernel at the same N ({span(fast)} TFLOP/s), with an initiation interval {span(over_fit, '%')} "
        "above N + 6. The serial re-run reproduced the 16-chip sweep and no re-throttle was recorded; upstream "
        "does not explain it."
    )


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [source(clone, path, sha256) for path, sha256 in FILES.values()]
    reducer = Reducer(clone)
    charts, omitted = [], []
    for workload in WORKLOADS:
        chart, left_out = n_sweep(reducer, workload)
        charts.append(chart)
        omitted.extend(left_out)
    charts.extend(m_sweep(reducer, workload) for workload in WORKLOADS)
    dataset = {
        "test": "matmul-performance",
        "sources": sources,
        "run": {
            "instance": "trn3.48xlarge",
            "silicon": "Trainium3 revision v2",
            "device": (
                "One NeuronCore per point. BF16 and FP8: NeuronCore 0. MXFP8 full array: one chip per N, 16 chips "
                "at once, with the noisy N re-run one at a time. Row tiling: chips 0, 4, 8 and 12 at once"
            ),
            "logical_neuroncore_config": "LNC=1",
            "burst": (
                "1,024 independent matmuls, operands in SBUF, each result overwriting one of the PSUM tiles the "
                "kernel rotates through (8 up to N=512, 4 at N=1024, 2 at N=2048, 1 at N=4096)"
            ),
            "software": "Neuron SDK 2.33, NKI 0.7 (trn3-ubench image)",
            "profiler": "neuron-explorer per-instruction trace, on-device nanosecond timestamps",
            "tensor_engine_clock": "2.4 GHz (2.4000000953674316 GHz in the trace metadata)",
            "dates": "2026-11-10 (BF16, FP8, MXFP8 sweep), 2026-11-11 (MXFP8 serial re-run, row tiling)",
        },
        "method": (
            "Each kernel is one burst of 1,024 independent Tensor Engine matmuls on one NeuronCore, with K "
            "contraction rows, M stationary columns and N moving columns already in SBUF. back-to-back reuses one "
            "stationary tile, so the burst is only MultiplyMoving instructions; alternating loads a new stationary "
            "before every matmul. From the profiler's per-instruction trace, ii is the start-to-start time of "
            "consecutive matmul instructions and latency is one matmul's start-to-end time, in nanoseconds and in "
            "cycles of the 2.4 GHz Tensor Engine clock; throughput_tflops is 2 K M N FLOPs per initiation interval. "
            "All three are taken over the full-rate window: after the engine's start-up throttle released and "
            "before any re-throttle. Per shape, the last listed result file that holds it wins, executions whose "
            "throttle never released are dropped (executions_profiled minus executions_kept), and each column is "
            "the median of the 2 or 3 executions kept. peak_tflops is arithmetic: 128 x 128 PEs x 2 FLOP x 2.4 GHz "
            "x the values per PE, scaled to the busy share of the array for untiled Kp=32 and Kp=64 kernels and to "
            "M in the M sweep."
        ),
        "limitations": [
            "Full-rate values, not sustained ones. Where executions_rethrottled is above zero the engine held full "
            "rate for only full_rate_matmuls_min to full_rate_matmuls_max of the 1,024 matmuls and then ran at "
            "sustained_ii_cycles; BF16 alternating at N=8 plots 13.74 TFLOP/s but sustains 7.86 TFLOP/s.",
            "Row-tiled points limited by PSUM capacity are left out, as upstream does (4 row tiles at N=2048 and "
            "N=4096, 2 row tiles at N=4096), and the untiled Kp=32 kernel has no full-rate value at N=2048 and "
            "N=4096; the omitted-points table lists them.",
            mxfp8_large_n_limitation(reducer, charts),
            "BF16 was not measured at N=16, 48, 96, 192 and 384, and FP8 double-row cannot run N=8; speed-up over "
            "BF16 has no value where BF16 has no point. MXFP4 has no N sweep in the public data.",
            "One NeuronCore, bursts of 13 microseconds to 2 milliseconds, 2 or 3 executions per point. The MXFP8 "
            "points come from different chips along N, and single-execution wobbles such as N=384 were not re-run.",
            "The matmuls are independent, so the initiation interval reflects pipelined issue; a chain of "
            "dependent matmuls would pay the full latency each time. Latency is the matmul alone, also in the "
            "alternating workload.",
            "The throttle source is not recorded, results are not checked against a reference, and driver and "
            "runtime package versions were not recorded for these runs.",
        ],
        "charts": charts,
        "tables": [
            {
                "id": "omitted-points",
                "columns": [
                    "mode",
                    "n_moving_columns",
                    "reason",
                    "throughput_tflops",
                    "ii_cycles",
                    "latency_cycles",
                    "sustained_ii_cycles",
                    "executions_profiled",
                    "executions_kept",
                ],
                "rows": omitted,
            }
        ],
        "extras": {
            "tensor_clock_ghz": float(reducer.clocks.pop()),
            "burst_matmuls": BURST_MATMULS,
            "modes": [
                {
                    "key": mode["key"],
                    "format": mode["format"],
                    "kernel_back_to_back": mode["kernels"].get("back-to-back"),
                    "kernel_alternating": mode["kernels"]["alternating"],
                    "k_contraction": mode["k_contraction"],
                    "partitions": mode["partitions"],
                    "row_tiles": mode["row_tiles"],
                    "values_per_pe": mode["values_per_pe"],
                    "peak_tflops": mode_peak_tflops(mode),
                }
                for mode in MODES
            ],
            # Cycles as a function of N. `model` rows are the article's systolic-array count; `fit` rows
            # are constants upstream chose for BF16, not regression outputs.
            "models": [
                {
                    "key": "ii_model",
                    "metric": "ii_cycles",
                    "kind": "model",
                    "offset_cycles": 0,
                    "source": "Article: the initiation interval is approximately N cycles for large N, one moving column per cycle",
                },
                {
                    "key": "ii_fit",
                    "metric": "ii_cycles",
                    "kind": "fit",
                    "offset_cycles": 6,
                    "source": "ubenchX/trn3_matmul/plot_fixed.py:28 (OVERHEAD = 6)",
                },
                {
                    "key": "latency_model",
                    "metric": "latency_cycles",
                    "kind": "model",
                    "offset_cycles": 254,
                    "source": "Article: (R-1) + N + (C-1) = 127 + N + 127 for the 128 x 128 systolic array",
                },
                {
                    "key": "latency_fit",
                    "metric": "latency_cycles",
                    "kind": "fit",
                    "offset_cycles": 393,
                    "source": "ubenchX/trn3_matmul/plot_fixed.py:26 (OVERHEAD = 393)",
                },
            ],
        },
    }
    print(write_dataset("matmul-performance", dataset))


if __name__ == "__main__":
    main()
