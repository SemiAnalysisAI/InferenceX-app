"""Builds the Trainium3 intra-chip collectives dataset (bus bandwidth on one chip, HBM against SBUF).

    python3 packages/app/scripts/ubenchx-trainium3/intra_chip_collectives.py /path/to/InferenceX
    bun run fmt:fix

The reduction is the one of ubenchX/trn3_intrachip_cc/plot.py at the pinned commit:
  read the CSVs in the listed order and concatenate their rows                plot.py:42
  keep placement == "lnc2_r4" (4 ranks, the 4 logical cores of one chip)      plot.py:30, 43
  a later file replaces an earlier one per (placement, op, buffer, bytes)     plot.py:43
  one series per (op, buffer), sorted by bytes                                plot.py:28, 31, 50-51
  y = busbw_GBps, the bus bandwidth nccom-test reported, unchanged            plot.py:54
  per series: the peak, and the first point on the Ring algorithm             plot.py:65-72
One CSV row is one nccom-test result line, an average over the timed iterations, so nothing is
aggregated here. The RDH channel-buffer sweep (*_rdh.csv), the six other placements, the cycles
column (time_us x 1,200, parse.py:48) and the Neuron SDK 2.33 files are not inputs of the
published figure and are left out.
"""

import sys
from pathlib import Path

from common import check_clone, read_csv, source, write_dataset

TEST = "intra-chip-collectives"
RESULTS = "ubenchX/trn3_intrachip_cc/results"
SCRIPTS = "ubenchX/trn3_intrachip_cc"
# Order matters: a later file replaces an earlier one at the same key (plot.py:42-43).
FILES = [
    (
        f"{RESULTS}/trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc.csv",
        "0bfe474bd90d3965ca24ebd2042ac05f0a4d5321a839d31dc8b1dc4590bed860",
    ),
    (
        f"{RESULTS}/trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc_ext.csv",
        "d50fa959c8223743333804adecab839aa1bf46c9f79a1c67da742c0646b6466e",
    ),
    (
        f"{RESULTS}/trn3_48xlarge_rev2_2026-11-20_prerelease_intrachip_cc_sbuf_a2a.csv",
        "3a2face641204743f0c4dbf77eb86cb944240a047c75779c6be06a466f6af81e",
    ),
]
PLACEMENT = "lnc2_r4"  # plot.py:30
OPS = ["all_gather", "all_reduce", "reduce_scatter", "all_to_all"]  # plot.py:31
BUFFERS = ["HBM", "SBUF"]  # plot.py:28
ALGORITHMS = ["Mesh", "RDH", "Ring"]  # plot.py:29
LNC = 2
RANKS = 4
# nccom-test -r 4 -d bf16 -n 50 -w 10 --show-algorithm (run_placement.sh:38, run_ext.sh:23)
TIMED_ITERATIONS = 50
WARMUP_ITERATIONS = 10
MIB = 1 << 20
GIB = 1 << 30


def bus_factor(op: str) -> float:
    """nccom-test's traffic factor: 2(n-1)/n for all_reduce, (n-1)/n for the others (parse.py:7-9)."""
    return (2 if op == "all_reduce" else 1) * (RANKS - 1) / RANKS


def doubling(first: int, last: int) -> list[int]:
    sizes = []
    size = first
    while size <= last:
        sizes.append(size)
        size *= 2
    return sizes


def requested_sizes(op: str, buffer: str) -> list[int]:
    """Every size the run scripts ask nccom-test for at this placement, from the scripts' own lists."""
    if buffer == "HBM":
        # run_placement.sh:48, 60-66: -b 8 -e 4GB -f 2 (8 B is the smallest size at 4 ranks);
        # run_ext.sh:31-36: one run over 1, 2, 4 GiB (-b 1GB -e 4GB -f 2) and one run per size at
        # 384, 512, 768 MiB.
        return sorted({*doubling(8, 4 * GIB), 384 * MIB, 512 * MIB, 768 * MIB, GIB, 2 * GIB, 4 * GIB})
    # run_placement.sh:51-59: --sb2sb from 256 B x LNC (all_gather: x ranks, so that its output
    # splits over the ranks) to 8 MiB, x2 per step; run_ext.sh:38-45: one run per size at 2 to 24 MiB.
    first = 256 * LNC * (RANKS if op == "all_gather" else 1)
    return sorted({*doubling(first, 8 * MIB), *(size * MIB for size in (2, 6, 8, 12, 16, 24))})


def series_key(op: str, buffer: str) -> str:
    return f"{op}_{buffer.lower()}"


def reduce(clone: Path) -> tuple[dict, list]:
    """The kept row per (op, buffer, bytes), and the rows a later file replaced."""
    kept: dict[tuple[str, str, int], dict] = {}
    replaced = []
    for index, (path, _) in enumerate(FILES):
        for row in read_csv(clone, path):
            if row["placement"] != PLACEMENT:
                continue
            if any(value == "" for value in row.values()):
                raise SystemExit(f"{path}: empty cell in {row}")
            if (int(row["lnc"]), int(row["ranks"]), int(row["group"])) != (LNC, RANKS, RANKS):
                raise SystemExit(f"{path}: {PLACEMENT} is not LNC={LNC} with {RANKS} ranks: {row}")
            if row["op"] not in OPS or row["buffer"] not in BUFFERS or row["algorithm"] not in ALGORITHMS:
                raise SystemExit(f"{path}: unknown op, buffer or algorithm in {row}")
            key = (row["op"], row["buffer"], int(row["bytes"]))
            point = {
                "bytes": key[2],
                "bus": float(row["busbw_GBps"]),
                "alg": float(row["algbw_GBps"]),
                "time_us": float(row["time_us"]),
                "algorithm": row["algorithm"],
                "source_index": index,
            }
            # The CSV bandwidths are nccom-test's own; check their definitions, do not recompute.
            if abs(point["bus"] / point["alg"] - bus_factor(key[0])) > 1e-12:
                raise SystemExit(f"{path}: bus bandwidth is not {bus_factor(key[0])} x algorithm bandwidth: {row}")
            from_time = key[2] / (point["time_us"] * 1e-6) / 1e9
            if abs(from_time / point["alg"] - 1) > 5e-3:  # time_us is rounded to 0.01 us
                raise SystemExit(f"{path}: algorithm bandwidth is not size / time: {row}")
            if key in kept:
                if kept[key]["source_index"] == index:
                    raise SystemExit(f"{path}: duplicate row for {key}")
                replaced.append((key, kept[key]))
            kept[key] = point
    return kept, replaced


def algorithm_ranges(points: list[dict]) -> list[list]:
    """Consecutive sizes on one algorithm: [algorithm, first size, last size, points]."""
    ranges: list[list] = []
    for point in points:
        if ranges and ranges[-1][0] == point["algorithm"]:
            ranges[-1][2] = point["bytes"]
            ranges[-1][3] += 1
        else:
            ranges.append([point["algorithm"], point["bytes"], point["bytes"], 1])
    return ranges


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [source(clone, path, sha256) for path, sha256 in FILES]
    kept, replaced = reduce(clone)

    series = []
    summary = []
    ranges = []
    without_result = []
    for op in OPS:
        for buffer in BUFFERS:
            key = series_key(op, buffer)
            points = sorted(
                (point for (o, b, _), point in kept.items() if (o, b) == (op, buffer)),
                key=lambda point: point["bytes"],
            )
            requested = requested_sizes(op, buffer)
            sizes = [point["bytes"] for point in points]
            if not set(sizes) <= set(requested):
                raise SystemExit(f"{key}: sizes the run scripts do not request: {sorted(set(sizes) - set(requested))}")
            # A size that fails has no row in the CSVs (parse.py:43-44); it stays missing here.
            for size in requested:
                if size not in sizes:
                    without_result.append([key, op, buffer.lower(), size, f"{SCRIPTS}/run_ext.sh:38"])
            series.append(
                {
                    "key": key,
                    "dimensions": {"collective": op, "memory": buffer.lower()},
                    "rows": [
                        [
                            point["bytes"],
                            point["bus"],
                            point["alg"],
                            point["time_us"],
                            point["algorithm"],
                            TIMED_ITERATIONS,
                            point["source_index"],
                        ]
                        for point in points
                    ],
                }
            )
            if not points:
                continue
            peak = max(points, key=lambda point: point["bus"])  # plot.py:65-68
            ring = next((point for point in points if point["algorithm"] == "Ring"), None)  # plot.py:69-72
            summary.append(
                [
                    key,
                    op,
                    buffer.lower(),
                    len(points),
                    sizes[0],
                    sizes[-1],
                    peak["bus"],
                    peak["bytes"],
                    peak["algorithm"],
                    ring["bytes"] if ring else None,
                    ring["bus"] if ring else None,
                ]
            )
            ranges.extend([key, op, buffer.lower(), *entry] for entry in algorithm_ranges(points))

    if any(size != 24 * MIB or memory != "sbuf" for _, _, memory, size, _ in without_result):
        raise SystemExit(f"a size outside run_ext.sh:38 has no result: {without_result}")

    replaced_rows = sorted(
        (
            [
                series_key(op, buffer),
                op,
                buffer.lower(),
                size,
                kept[(op, buffer, size)]["bus"],
                kept[(op, buffer, size)]["source_index"],
                earlier["bus"],
                earlier["source_index"],
            ]
            for (op, buffer, size), earlier in replaced
        ),
        key=lambda row: (OPS.index(row[1]), row[2], row[3]),
    )

    dataset = {
        "test": TEST,
        "sources": sources,
        "run": {
            "instance": "trn3.48xlarge, one node of a 4-node UltraServer",
            "silicon": "Trainium3 revision v2",
            "placement": "lnc2_r4: 4 ranks, the 4 logical NeuronCores of one chip at LNC=2 (8 physical NeuronCores)",
            "tool": "nccom-test -r 4 -d bf16 -n 50 -w 10 --show-algorithm; SBUF runs add --sb2sb",
            "data": "bf16",
            "build": "pre-release build, Neuron runtime 2.35+",
            "packages": "driver 2.x.13366.0, runtime-lib 2.x.96811.0, collectives 2.x.95106.0, tools 2.0.32995.0",
            "software": (
                "pre-release Neuron build of 2026-11-18; runtime-lib, collectives and tools replace the "
                "packages of the Neuron SDK 2.33 trn3-ubench image, the driver is a host package"
            ),
            "dates": (
                "2026-11-19 (sweeps and extension runs), 2026-11-20 (SBUF all-to-all, on another node of "
                "the same UltraServer)"
            ),
        },
        "method": (
            "nccom-test, AWS Neuron's collectives benchmark, runs all-gather, all-reduce, reduce-scatter and "
            "all-to-all across 4 ranks, one per logical NeuronCore of one Trainium3 chip at LNC=2 (each "
            "logical core is two physical NeuronCores), on bf16 data, with the buffers in HBM or, with "
            "--sb2sb, in SBUF. Each row is one message size: time_us is the average time of one collective "
            f"over {TIMED_ITERATIONS} timed iterations after {WARMUP_ITERATIONS} warm-up iterations, as nccom-test "
            "reports it. algorithm_bandwidth_gbps is size_bytes divided by that time. bus_bandwidth_gbps is "
            "nccom-test's bus bandwidth: the algorithm bandwidth times (n-1)/n for all-gather, reduce-scatter "
            "and all-to-all and 2(n-1)/n for all-reduce, which is 0.75 and 1.5 at n = 4 ranks. GB is 10^9 "
            "bytes. size_bytes follows nccom-test: output bytes for all-gather, input bytes for "
            "reduce-scatter, buffer bytes per rank for all-reduce and all-to-all. algorithm is the algorithm "
            "the collectives library chose at that size (Mesh, RDH or Ring). The rows of the three result "
            "files are concatenated in the listed order and a later file replaces an earlier one at the same "
            "collective, memory and size, as upstream plot.py does; source_index is the position of a row's "
            "file in sources, and the table replaced-points keeps the values that were replaced."
        ),
        "limitations": [
            "Pre-release software: the algorithm chosen at each size, the sizes at which it changes and the "
            "largest SBUF size that runs are properties of this Neuron build and can change with a release.",
            "One placement on one chip (lnc2_r4: LNC=2, 4 ranks, bf16), one of seven placements that were "
            "measured. It says nothing about collectives across chips or nodes.",
            "size_bytes means a different quantity per collective, so the curves of different collectives are "
            "not aligned on bytes moved per rank.",
            "Bus bandwidth is a normalized figure, not bytes on a wire: all-reduce's bus bandwidth is 1.5 "
            "times its algorithm bandwidth, the other collectives' 0.75 times.",
            "Times are nccom-test's averages, not profiler (on-device) times, and the files carry no spread: "
            "no minimum, maximum or percentile.",
            "Up to 64 KiB the time per collective stays nearly constant, so bandwidth there scales with size "
            "and reflects fixed per-call latency, not a bandwidth limit.",
            "SBUF series end at the largest size with a result: 24 MiB for all-gather, 16 MiB for all-reduce, "
            "reduce-scatter and all-to-all. The run script requests 24 MiB for all four (run_ext.sh:38); a "
            "size that fails has no row in the result files (parse.py:43-44), and those three have none at "
            "24 MiB (table sizes-without-result). No size between 16 and 24 MiB was published.",
            "Points come from more than one run: sweeps of one process per collective and memory, extension "
            "runs at 384 MiB to 4 GiB (HBM) and 2 to 24 MiB (SBUF), one size per process except 1, 2 and "
            "4 GiB in HBM, which share one (run_ext.sh:31-45), and SBUF all-to-all a day later on another "
            "node of the same UltraServer.",
            "The runs request timing only; the result files carry no data-correctness field.",
            "The SemiAnalysis article's text describes a plateau held to 4 GiB, all-gather on RDH from 4 MiB, "
            "the other collectives on Mesh at every size, and SBUF reduce-scatter and all-to-all up to "
            "24 MiB. These public files show otherwise (tables algorithm-ranges and series-summary); no "
            "public result file matches that text.",
        ],
        "charts": [
            {
                "id": "one-chip",
                "x": {"key": "size_bytes", "unit": "B", "scale": "log"},
                "metrics": [
                    {"key": "bus_bandwidth_gbps", "unit": "GB/s"},
                    {"key": "algorithm_bandwidth_gbps", "unit": "GB/s"},
                    {"key": "time_us", "unit": "µs"},
                ],
                "dimensions": [
                    {"key": "collective", "values": OPS},
                    {"key": "memory", "values": [buffer.lower() for buffer in BUFFERS]},
                ],
                "references": [],
                "columns": [
                    "size_bytes",
                    "bus_bandwidth_gbps",
                    "algorithm_bandwidth_gbps",
                    "time_us",
                    "algorithm",
                    "timed_iterations",
                    "source_index",
                ],
                "series": series,
            }
        ],
        "tables": [
            {
                "id": "series-summary",
                "columns": [
                    "series",
                    "collective",
                    "memory",
                    "points",
                    "smallest_size_bytes",
                    "largest_size_bytes",
                    "peak_bus_bandwidth_gbps",
                    "peak_size_bytes",
                    "peak_algorithm",
                    "first_ring_size_bytes",
                    "first_ring_bus_bandwidth_gbps",
                ],
                "rows": summary,
            },
            {
                "id": "algorithm-ranges",
                "columns": [
                    "series",
                    "collective",
                    "memory",
                    "algorithm",
                    "first_size_bytes",
                    "last_size_bytes",
                    "points",
                ],
                "rows": ranges,
            },
            {
                "id": "sizes-without-result",
                "columns": ["series", "collective", "memory", "size_bytes", "requested_by"],
                "rows": without_result,
            },
            {
                "id": "replaced-points",
                "columns": [
                    "series",
                    "collective",
                    "memory",
                    "size_bytes",
                    "bus_bandwidth_gbps",
                    "source_index",
                    "replaced_bus_bandwidth_gbps",
                    "replaced_source_index",
                ],
                "rows": replaced_rows,
            },
        ],
    }
    print(write_dataset(TEST, dataset))


if __name__ == "__main__":
    main()
