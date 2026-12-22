"""Builds the Blackwell TMA dataset: 2D tensor-map load throughput and latency by bytes in flight.

    python3 packages/app/scripts/ubenchx-blackwell/tma.py /path/to/microbench-blackwell
    bun run fmt:fix

Every row of the two result files is kept, as tma2d_throughput/plot_tma2d_tput.py and
tma2d_latency/plot_tma2d_lat.py read them. The throughput rows are grouped by pipeline stages, and
`best` marks the highest throughput per bytes in flight over all of them: the "Max throughput"
line of the repository's plot. The configuration every row of a sweep shares (CTAs per SM, threads
per CTA, tile width) is written under `extras.configuration`; the threads per CTA are read from
the kernel sources, because the result files do not record them.
"""

import re
import sys
from pathlib import Path

from common import (
    CLOCK_MHZ,
    HBM_PEAK_TBPS,
    RUN,
    check_clone,
    mark_best,
    number,
    read_csv,
    source,
    tuples,
    write_dataset,
)

THROUGHPUT = "tma2d_throughput/tma2d_tput_results.csv"
LATENCY = "tma2d_latency/tma2d_lat_results.csv"
THROUGHPUT_KERNEL = "tma2d_throughput/tma2d_tput.cu"
LATENCY_KERNEL = "tma2d_latency/tma2d_lat.cu"
X_AXIS = {"key": "bytes_in_flight", "unit": "B", "scale": "log"}
THROUGHPUT_COLUMNS = [
    "bytes_in_flight",
    "throughput_tbps",
    "best",
    "stages",
    "box_width",
    "box_height",
    "tile_bytes",
    "ctas_per_sm",
    "sm_cycles",
    "tma_instructions_per_sm",
    "cycles_per_tma",
]
LATENCY_COLUMNS = [
    "bytes_in_flight",
    "latency_cycles",
    "latency_min_cycles",
    "latency_max_cycles",
    "box_width",
    "box_height",
    "tile_bytes",
    "ctas_per_sm",
]


def throughput_row(row: dict) -> dict:
    width, height = int(row["SmemWidth"]), int(row["SmemHeight"])
    tile = width * height * 4
    stages, ctas = int(row["NumStages"]), int(row["CTAsPerSM"])
    if ctas * stages * tile != int(row["BytesInFlightPerSM"]):
        raise SystemExit(f"bytes in flight of {width}x{height} at {stages} stages do not add up")
    return {
        "bytes_in_flight": int(row["BytesInFlightPerSM"]),
        "throughput_tbps": float(row["DRAMBandwidthBps"]) / 1e12,
        "stages": stages,
        "box_width": width,
        "box_height": height,
        "tile_bytes": tile,
        "ctas_per_sm": ctas,
        "sm_cycles": number(row["SMCyclesAvg"]),
        "tma_instructions_per_sm": number(row["TMAAvgOps"]),
        "cycles_per_tma": float(row["CyclesPerTMA"]),
    }


def latency_row(row: dict) -> dict:
    width, height = int(row["SmemWidth"]), int(row["SmemHeight"])
    if width * height * 4 != int(row["TileBytes"]):
        raise SystemExit(f"tile bytes of {width}x{height} do not add up")
    ctas = int(row["CTAsPerSM"])
    return {
        "bytes_in_flight": ctas * int(row["TileBytes"]),
        "latency_cycles": number(row["LatencyCyclesMedian"]),
        "latency_min_cycles": number(row["LatencyCyclesMin"]),
        "latency_max_cycles": number(row["LatencyCyclesMax"]),
        "box_width": width,
        "box_height": height,
        "tile_bytes": int(row["TileBytes"]),
        "ctas_per_sm": ctas,
    }


def threads_per_cta(clone: Path, path: str, sha256: str) -> int:
    """The launch's threads per CTA, a constant of the kernel source, after checking its sha256."""
    source(clone, path, sha256)
    match = re.search(r"constexpr int32_t THREADS_PER_CTA = (\d+);", (clone / path).read_text())
    if match is None:
        raise SystemExit(f"{path}: no THREADS_PER_CTA")
    return int(match.group(1))


def shared(rows: list[dict], column: str) -> int:
    """The one value every row of a sweep has in a column."""
    values = {row[column] for row in rows}
    if len(values) != 1:
        raise SystemExit(f"{column} is not the same in every row: {sorted(values)}")
    return values.pop()


def configuration(rows: list[dict], threads: int, kernel: str) -> dict:
    """What every row of a sweep shares, and the tile heights it sweeps."""
    return {
        "ctas_per_sm": shared(rows, "ctas_per_sm"),
        "threads_per_cta": threads,
        "tile_width_float32": shared(rows, "box_width"),
        "tile_heights": sorted({row["box_height"] for row in rows}),
        "kernel": kernel,
    }


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [
        source(clone, THROUGHPUT, "bbbead00b226e273f75a1c02fa410024c644078195b5ba524d48d0bab68eef5f"),
        source(clone, LATENCY, "f4acc39f4b604dc53f7c82a9413aa6d29b8f6cb383c5848c5a2b5c1ff24db9d3"),
    ]
    throughput = [throughput_row(row) for row in read_csv(clone, THROUGHPUT)]
    mark_best(throughput, "bytes_in_flight", "throughput_tbps", highest=True)
    stages = sorted({row["stages"] for row in throughput})
    throughput_threads = threads_per_cta(
        clone, THROUGHPUT_KERNEL, "23a0fba0388831b3417d1be8f49b5298aa1cd694fb4fa0039c8475e30347cf88"
    )
    latency_threads = threads_per_cta(
        clone, LATENCY_KERNEL, "5f1f0727efce7c7440a640c6626d3bd0c2391e2b3cd8aa5dfb0de1a7fdcdd7da"
    )
    latency = sorted(
        (latency_row(row) for row in read_csv(clone, LATENCY)), key=lambda row: row["bytes_in_flight"]
    )
    dataset = {
        "test": "tma",
        "sources": sources,
        "run": {
            **RUN,
            "instruction": "cp.async.bulk.tensor (SASS UTMALDG), a 2D tensor-map load from HBM to "
            "shared memory",
            "configuration": "1 CTA of 32 threads (one warp) per SM, tiles 128 float32 wide and 1 to "
            "256 rows high",
            "clock": f"{CLOCK_MHZ} MHz SM clock for cycles to nanoseconds, as in the repository's plots",
            "throughput_counters": "Nsight Compute: dram__bytes_read.sum.per_second, "
            "sm__cycles_elapsed.avg, sm__sass_inst_executed_op_tma.avg",
            "latency_timer": "%clock64 around one load and its mbarrier wait, in the issuing thread",
        },
        "method": (
            "Throughput: one thread of each CTA issues TMA 2D loads through a software pipeline of "
            "`stages` shared-memory tiles, each with its own mbarrier, waiting for the oldest tile "
            "before reusing its slot, over about 2 GB of float32 data, on all 148 SMs, after a 126.5 "
            "MiB write that evicts the L2 cache. A tile is box_width x box_height float32 values "
            "(tile_bytes); bytes_in_flight is CTAs per SM x stages x tile_bytes. throughput_tbps is "
            "the DRAM read rate Nsight Compute reports (dram__bytes_read.sum.per_second) divided by "
            "1e12, and best marks the highest of the configurations that share a bytes_in_flight. "
            "Latency: every CTA issues exactly one load and waits for it, with no pipeline; "
            "latency_cycles is the median over 10 launches of each launch's median CTA, and "
            "latency_min_cycles and latency_max_cycles are the fastest and the slowest CTA of one "
            "further launch. bytes_in_flight is then CTAs per SM x tile_bytes."
        ),
        "limitations": [
            "One B200; the node, driver, CUDA and Nsight Compute versions and the run dates were not "
            "recorded with the result files.",
            "Throughput is the DRAM read rate of a hardware counter over the whole kernel, not bytes "
            "delivered to shared memory divided by a timed window.",
            "The 8 TB/s reference is the HBM bandwidth the repository's plots draw as the theoretical "
            "maximum, not a measured limit.",
            f"Nanoseconds are cycles divided by a fixed {CLOCK_MHZ} MHz clock; the clock was not "
            "measured per run.",
            "The latency minimum and maximum come from a launch of their own, not from the 10 launches "
            "of the median, so the 128 x 2 row reports a minimum (1,521 cycles) above its median "
            "(1,413 cycles).",
            "The throughput sweep has no 4-stage row for 128 x 128 and no 2- or 4-stage row for "
            "128 x 256.",
            "The kernels do not check the loaded data against a reference.",
        ],
        "charts": [
            {
                "id": "throughput",
                "x": X_AXIS,
                "metrics": [{"key": "throughput_tbps", "unit": "TB/s"}],
                "dimensions": [{"key": "stages", "values": [str(count) for count in stages]}],
                "references": [
                    {
                        "key": "hbm_peak",
                        "metric": "throughput_tbps",
                        "value": HBM_PEAK_TBPS,
                        "source": "B200 HBM bandwidth of 8 TB/s, the Theoretical Max line of the "
                        "repository's plots",
                    }
                ],
                "columns": THROUGHPUT_COLUMNS,
                "series": [
                    {
                        "key": f"stages_{count}",
                        "dimensions": {"stages": str(count)},
                        "rows": tuples(
                            sorted(
                                (row for row in throughput if row["stages"] == count),
                                key=lambda row: row["bytes_in_flight"],
                            ),
                            THROUGHPUT_COLUMNS,
                        ),
                    }
                    for count in stages
                ],
            },
            {
                "id": "latency",
                "x": X_AXIS,
                "metrics": [{"key": "latency_cycles", "unit": "cycles"}],
                "dimensions": [],
                "references": [],
                "columns": LATENCY_COLUMNS,
                "series": [{"key": "tma", "dimensions": {}, "rows": tuples(latency, LATENCY_COLUMNS)}],
            },
        ],
        "extras": {
            # What every plotted point of a chart shares: the text under the page's title.
            "configuration": {
                "throughput": {
                    **configuration(throughput, throughput_threads, THROUGHPUT_KERNEL),
                    "pipeline_stages": stages,
                },
                "latency": {
                    **configuration(latency, latency_threads, LATENCY_KERNEL),
                    "loads_per_cta": 1,
                },
            }
        },
    }
    print(write_dataset("tma", dataset))


if __name__ == "__main__":
    main()
