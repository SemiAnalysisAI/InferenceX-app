"""Builds the Trainium3 PSUM to SBUF bandwidth dataset (VectorE and ScalarE tensor_copy).

    python3 packages/app/scripts/ubenchx-trainium3/psum_sbuf_bandwidth.py /path/to/InferenceX
    bun run fmt:fix

The reduction is the one of ubenchX/trn3_psum_bw at the pinned commit:
  each engine alone   keep pdim == 128; median GBps over the profiled executions of each
                      (engine_seen, copy_src_bytes)                       plot_bpc.py:30-33
                      median ns_per_copy of the same groups                plot.py:27
  both engines        keep pdim == 128; median Vector_GBps and Scalar_GBps per copy_src_bytes,
                      each engine's bytes over its own busy window         plot_bpc.py:35-36
  per-copy fit        least-squares line through (copy_src_bytes, median ns_per_copy) of one
                      engine alone: ns_per_copy = fixed + bytes / rate     plot.py:36, report.py:55-58

Values stay in the units of the CSV (GB/s and ns). Upstream divides by the 1.2 GHz engine clock to
plot bytes per cycle (plot_bpc.py:21, 37) and draws the ceiling of 128 partitions x 4 bytes
(plot_bpc.py:22). The dataset carries both constants; the app's result.ts applies them, and adds
the two engines' rates into the combined series, for which upstream has no script.
"""

import statistics
import sys
from collections import defaultdict
from fractions import Fraction
from pathlib import Path

from common import check_clone, read_csv, source, write_dataset

RESULTS = "ubenchX/trn3_psum_bw/results"
ALONE = f"{RESULTS}/trn3_48xlarge_rev2_2026-11-05_psum.csv"
BOTH = f"{RESULTS}/trn3_48xlarge_rev2_2026-11-06_dual.csv"
CLOCK_GHZ = 1.2  # plot_bpc.py:21, plot_overlay.py:20: the VectorE and ScalarE clock
PARTITIONS = 128  # plot_bpc.py:31: only pdim == 128 is plotted
FP32_BYTES = 4  # kernels.py:30
COPIES_PER_ENGINE = 1024  # sweep.sh:24
# (series key, engine_seen in the single-engine CSV, column prefix in the both-engines CSV)
ENGINES = (("scalar", "Scalar"), ("vector", "Vector"))
ENGINE_DIMENSION = {"key": "engine", "values": [key for key, _ in ENGINES]}
X_AXIS = {"key": "copy_bytes", "unit": "B", "scale": "log"}
ENGINE_COLUMNS = [
    "copy_bytes",
    "fdim",
    "partition_bytes",
    "copies",
    "bandwidth_gbps",
    "bandwidth_min_gbps",
    "bandwidth_max_gbps",
    "copy_time_ns",
    "copy_time_min_ns",
    "copy_time_max_ns",
    "traces",
]
ENGINE_METRICS = [{"key": "bandwidth_gbps", "unit": "GB/s"}, {"key": "copy_time_ns", "unit": "ns"}]


def full_width(rows: list[dict]) -> list[dict]:
    """The rows upstream plots: copies of all 128 partitions (plot_bpc.py:31, plot.py:27)."""
    return [row for row in rows if int(row["pdim"]) == PARTITIONS]


def by_size(rows: list[dict]) -> dict[int, list[dict]]:
    groups = defaultdict(list)
    for row in rows:
        groups[int(row["copy_src_bytes"])].append(row)
    return dict(sorted(groups.items()))


def shape(size: int, group: list[dict]) -> list[int]:
    """copy_bytes, fdim and partition_bytes of one sweep point, checked against each other."""
    fdims = {int(row["fdim"]) for row in group}
    row_bytes = {int(row["src_row_bytes"]) for row in group}
    if len(fdims) != 1 or len(row_bytes) != 1:
        raise SystemExit(f"{size}: mixed tile shapes")
    fdim, partition_bytes = fdims.pop(), row_bytes.pop()
    if partition_bytes != fdim * FP32_BYTES or size != PARTITIONS * partition_bytes:
        raise SystemExit(f"{size}: not {PARTITIONS} partitions of {fdim} fp32")
    return [size, fdim, partition_bytes]


def check_complete(size: int, group: list[dict], copies: int) -> None:
    """Every trace must hold every copy of its burst (parse.py:47)."""
    for row in group:
        if row["bytes_ok"] != "True" or int(row["copies_seen"]) != copies or int(row["num_copies"]) != copies:
            raise SystemExit(f"{size}: incomplete trace {row['run']} exec {row['exec']}")


def spread(group: list[dict], column: str) -> list[float]:
    values = [float(row[column]) for row in group]
    return [statistics.median(values), min(values), max(values)]


def least_squares(points: list[tuple[int, float]]) -> tuple[float, float, float]:
    """np.polyfit(bytes, ns_per_copy, 1) of plot.py:36 and report.py:56-57, in exact arithmetic.

    Returns the fixed ns per copy (intercept), the streaming rate in GB/s (1 / slope) and the
    largest absolute residual in ns.
    """
    xs = [Fraction(x) for x, _ in points]
    ys = [Fraction(y) for _, y in points]
    n, sum_x, sum_y = len(points), sum(xs), sum(ys)
    slope = (n * sum(x * y for x, y in zip(xs, ys)) - sum_x * sum_y) / (n * sum(x * x for x in xs) - sum_x**2)
    fixed = (sum_y - slope * sum_x) / n
    error = max(abs(fixed + slope * x - y) for x, y in zip(xs, ys))
    return float(fixed), float(1 / slope), float(error)


def each_engine_alone(rows: list[dict]) -> tuple[dict, dict, list]:
    """The chart, each engine's median GB/s by size (for the both-engines chart), and the fits."""
    series, medians, fits = [], {}, []
    for key, engine in ENGINES:
        points = []
        for size, group in by_size([row for row in rows if row["engine_seen"] == engine]).items():
            check_complete(size, group, COPIES_PER_ENGINE)
            bandwidth = spread(group, "GBps")
            medians[(key, size)] = bandwidth[0]
            points.append(
                [*shape(size, group), COPIES_PER_ENGINE, *bandwidth, *spread(group, "ns_per_copy"), len(group)]
            )
        series.append({"key": key, "dimensions": {"engine": key}, "rows": points})
        fixed, rate, error = least_squares([(point[0], point[7]) for point in points])
        fits.append([key, fixed, rate, error, len(points)])
    chart = {
        "id": "each-engine-alone",
        "x": X_AXIS,
        "metrics": ENGINE_METRICS,
        "dimensions": [ENGINE_DIMENSION],
        "references": [],
        "columns": ENGINE_COLUMNS,
        "series": series,
    }
    return chart, medians, fits


def both_engines(rows: list[dict], alone: dict) -> tuple[dict, dict]:
    """Each engine over its own busy window, and the two together, from the same executions."""
    groups = by_size(rows)
    for size, group in groups.items():
        check_complete(size, group, 2 * COPIES_PER_ENGINE)
        for _, engine in ENGINES:
            if any(int(row[f"{engine}_copies"]) != COPIES_PER_ENGINE for row in group):
                raise SystemExit(f"{size}: {engine} did not issue {COPIES_PER_ENGINE} copies")
    series = []
    for key, engine in ENGINES:
        points = [
            [
                *shape(size, group),
                COPIES_PER_ENGINE,
                *spread(group, f"{engine}_GBps"),
                *spread(group, f"{engine}_ns_per_copy"),
                len(group),
                alone[(key, size)],
            ]
            for size, group in groups.items()
        ]
        series.append({"key": key, "dimensions": {"engine": key}, "rows": points})
    per_engine = {
        "id": "both-engines",
        "x": X_AXIS,
        "metrics": ENGINE_METRICS,
        "dimensions": [ENGINE_DIMENSION],
        "references": [],
        "columns": [*ENGINE_COLUMNS, "alone_bandwidth_gbps"],
        "series": series,
    }
    combined = {
        "id": "both-engines-combined",
        "x": X_AXIS,
        "metrics": [
            {"key": "scalar_bandwidth_gbps", "unit": "GB/s"},
            {"key": "vector_bandwidth_gbps", "unit": "GB/s"},
            {"key": "window_bandwidth_gbps", "unit": "GB/s"},
        ],
        "dimensions": [{"key": "engine", "values": ["vector+scalar"]}],
        "references": [],
        "columns": [
            "copy_bytes",
            "fdim",
            "partition_bytes",
            "copies",
            "scalar_bandwidth_gbps",
            "vector_bandwidth_gbps",
            "window_bandwidth_gbps",
            "window_bandwidth_min_gbps",
            "window_bandwidth_max_gbps",
            "window_overlap_fraction",
            "traces",
        ],
        "series": [
            {
                "key": "combined",
                "dimensions": {"engine": "vector+scalar"},
                "rows": [
                    [
                        *shape(size, group),
                        2 * COPIES_PER_ENGINE,
                        statistics.median(float(row["Scalar_GBps"]) for row in group),
                        statistics.median(float(row["Vector_GBps"]) for row in group),
                        # All bytes of both engines over the combined window (parse.py:36-41).
                        *spread(group, "GBps"),
                        # Share of the combined window in which both engines are busy (parse.py:61).
                        statistics.median(float(row["overlap"]) for row in group),
                        len(group),
                    ]
                    for size, group in groups.items()
                ],
            }
        ],
    }
    return per_engine, combined


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [
        source(clone, ALONE, "ee2548b434c2fe8598ab20655afe6fbcc159acb2e054cea045bb7e7017fb9292"),
        source(clone, BOTH, "b63db37ec9d7102caed661a982d04fe5be04b9f4a2238036ff4c9320fefb7667"),
    ]
    alone_chart, alone_medians, fits = each_engine_alone(full_width(read_csv(clone, ALONE)))
    per_engine_chart, combined_chart = both_engines(full_width(read_csv(clone, BOTH)), alone_medians)
    dataset = {
        "test": "psum-sbuf-bandwidth",
        "sources": sources,
        "run": {
            "instance": "trn3.48xlarge",
            "silicon": "Trainium3 revision v2",
            "device": "NeuronCore 0",
            "logical_neuroncore_config": "LNC=1",
            "data": "fp32 to fp32, 128 partitions per copy",
            "kernels": "copy_scalar, copy_vector (each engine alone), dual_alternate (both engines)",
            "software": "Neuron SDK 2.33, NKI 0.7 (trn3-ubench image)",
            "profiler": "neuron-explorer per-instruction trace, on-device nanosecond timestamps",
            "engine_clock": "1.2 GHz for VectorE and ScalarE, a configured value from the profiler metadata",
            "dates": "2026-11-05 (each engine alone), 2026-11-06 (both engines)",
        },
        "method": (
            "Each kernel is one burst of 1,024 back-to-back NKI tensor_copy instructions per engine, each "
            "copying one fp32 tile of 128 partitions from PSUM to SBUF; copy_bytes is the bytes of one copy. "
            "bandwidth_gbps is PSUM bytes read divided by the time from the first copy's start to the last "
            "copy's end in the profiler's per-instruction trace, and copy_time_ns is that time divided by the "
            "number of copies. Each engine alone: median over 6 profiled executions (2 sweep repeats, "
            "executions 4, 8 and 12 of 12). Both engines: one kernel alternates VectorE and ScalarE copies in "
            "program order, 1,024 each, reading different PSUM tiles and writing separate SBUF rings; each "
            "engine's value is its own bytes over its own busy window, median over 3 profiled executions. "
            "Derived columns divide GB/s by the 1.2 GHz engine clock (bytes_per_cycle) and multiply ns by it "
            "(copy_time_cycles). The combined bytes_per_cycle is the sum of the two engines' rates from the "
            "same executions; window_bandwidth_gbps is all bytes of both engines over the combined window. "
            "alone_bandwidth_gbps is the same engine and size from the single-engine sweep. The per-copy-fit "
            "table is a least-squares line of copy_time_ns against copy_bytes for each engine alone."
        ),
        "limitations": [
            "The 512 and 1,024 bytes-per-cycle references are model ceilings (128 partitions x 4 bytes per "
            "cycle per engine), not measurements. No measured point reaches them.",
            "Cycle units assume the 1.2 GHz VectorE and ScalarE clock. It is a configured value recorded in "
            "the profiler metadata and a constant in the upstream plot scripts, not a live clock measurement.",
            "The both-engines sweep stops at 1048576 bytes per engine: the two engines read different PSUM "
            "tiles and PSUM holds 2 MiB, so there is no 2097152-byte point with both engines.",
            "The combined series adds each engine's rate over its own busy window. Upstream has no script for "
            "it; all bytes over the combined window (window_bandwidth_gbps) is lower because ScalarE finishes "
            "first and the two windows do not fully overlap.",
            "The fixed cost per copy is the intercept of a straight-line fit through seven sizes, not a "
            "directly timed quantity.",
            "One NeuronCore of one instance at LNC=1, fp32 to fp32 only. PSUM holds constants written by "
            "memset, not matmul output, and the kernels run no matmul.",
            "The kernels do not check the copied data against a reference. Every trace used holds every copy "
            "of its burst.",
            "Power, temperature and throttle state, and the exact driver, compiler, runtime and profiler "
            "builds were not recorded for these runs.",
        ],
        "charts": [alone_chart, per_engine_chart, combined_chart],
        "tables": [
            {
                "id": "per-copy-fit",
                "columns": ["engine", "fixed_ns", "streaming_gbps", "max_abs_error_ns", "points"],
                "rows": fits,
            }
        ],
        "extras": {
            "engine_clock_ghz": CLOCK_GHZ,
            "partitions": PARTITIONS,
            "bytes_per_partition_per_cycle": FP32_BYTES,
            # plot_bpc.py:22: MAX_BPC = 128 * 4, one fp32 per partition per cycle.
            "engine_ceiling_bytes_per_cycle": PARTITIONS * FP32_BYTES,
        },
    }
    print(write_dataset("psum-sbuf-bandwidth", dataset))


if __name__ == "__main__":
    main()
