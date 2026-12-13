"""Builds the Blackwell async copy vs. TMA dataset: the two load paths on one bytes-in-flight axis.

    python3 packages/app/scripts/ubenchx-blackwell/async_copy_vs_tma.py /path/to/microbench-blackwell
    bun run fmt:fix

Every configuration of the four result files is a row, as the repository's comparison plots draw
every one as a dot, and `best` marks the envelope the page joins with a line:
  throughput  highest DRAM bandwidth over the configurations that share a bytes-in-flight, the
              envelope of compare_mem_throughput/plot_compare_mem_tput.py
  latency     lowest median latency over those configurations, the envelope of
              ldgsts_latency/plot_ldgsts_lat.py. compare_mem_latency/plot_compare_mem_lat.py joins
              the median over the configurations instead, which rises wherever most of the async
              copy configurations at a bytes-in-flight are the slow ones (3 and 6 KiB).
The four files are copies of the per-instruction result files (same sha256). The threads per CTA
of the TMA launches are a constant of the two kernel sources, which the result files do not record.
"""

import re
import sys
from pathlib import Path

from common import CLOCK_MHZ, HBM_PEAK_TBPS, RUN, check_clone, mark_best, number, read_csv, source, tuples, write_dataset

LDGSTS_THROUGHPUT = "compare_mem_throughput/ldgsts_tput.csv"
TMA_THROUGHPUT = "compare_mem_throughput/tma2d_tput_results.csv"
LDGSTS_LATENCY = "compare_mem_latency/ldgsts_lat_results.csv"
TMA_LATENCY = "compare_mem_latency/tma2d_lat_results.csv"
TMA_THROUGHPUT_KERNEL = "tma2d_throughput/tma2d_tput.cu"
TMA_LATENCY_KERNEL = "tma2d_latency/tma2d_lat.cu"
INSTRUCTIONS = ("ldgsts", "tma")
X_AXIS = {"key": "bytes_in_flight", "unit": "B", "scale": "log"}
DIMENSIONS = [{"key": "instruction", "values": list(INSTRUCTIONS)}]
# A column that does not apply to an instruction is null in its rows: an async copy has no box, and
# a TMA load has no per-thread load size.
THROUGHPUT_COLUMNS = [
    "bytes_in_flight",
    "throughput_tbps",
    "ctas_per_sm",
    "stages",
    "threads_per_cta",
    "load_bytes",
    "box_width",
    "box_height",
    "best",
]
LATENCY_COLUMNS = [
    "bytes_in_flight",
    "latency_cycles",
    "latency_min_cycles",
    "latency_max_cycles",
    "ctas_per_sm",
    "threads_per_cta",
    "load_bytes",
    "box_width",
    "box_height",
    "best",
]
# The swept parameters of each instruction, in the order the page names them.
SWEPT = ["ctas_per_sm", "threads_per_cta", "stages", "load_bytes", "box_width", "box_height"]
NO_BOX = {"box_width": None, "box_height": None}


def ldgsts_throughput(rows: list[dict]) -> list[dict]:
    return [
        {
            "bytes_in_flight": int(row["CTAsPerSM"])
            * int(row["NumStages"])
            * int(row["ThreadsPerBlock"])
            * int(row["LoadBytes"]),
            "throughput_tbps": float(row["DRAMBandwidthBps"]) / 1e12,
            "ctas_per_sm": int(row["CTAsPerSM"]),
            "stages": int(row["NumStages"]),
            "threads_per_cta": int(row["ThreadsPerBlock"]),
            "load_bytes": int(row["LoadBytes"]),
            **NO_BOX,
        }
        for row in rows
    ]


def tma_throughput(rows: list[dict], threads: int) -> list[dict]:
    return [
        {
            "bytes_in_flight": int(row["BytesInFlightPerSM"]),
            "throughput_tbps": float(row["DRAMBandwidthBps"]) / 1e12,
            "ctas_per_sm": int(row["CTAsPerSM"]),
            "stages": int(row["NumStages"]),
            "threads_per_cta": threads,
            "load_bytes": None,
            "box_width": int(row["SmemWidth"]),
            "box_height": int(row["SmemHeight"]),
        }
        for row in rows
    ]


def latency(row: dict) -> dict:
    return {
        "latency_cycles": number(row["LatencyCyclesMedian"]),
        "latency_min_cycles": number(row["LatencyCyclesMin"]),
        "latency_max_cycles": number(row["LatencyCyclesMax"]),
    }


def ldgsts_latency(rows: list[dict]) -> list[dict]:
    return [
        {
            "bytes_in_flight": int(row["CTAsPerSM"]) * int(row["ThreadsPerBlock"]) * int(row["LoadBytes"]),
            **latency(row),
            "ctas_per_sm": int(row["CTAsPerSM"]),
            "threads_per_cta": int(row["ThreadsPerBlock"]),
            "load_bytes": int(row["LoadBytes"]),
            **NO_BOX,
        }
        for row in rows
    ]


def tma_latency(rows: list[dict], threads: int) -> list[dict]:
    return [
        {
            "bytes_in_flight": int(row["CTAsPerSM"]) * int(row["TileBytes"]),
            **latency(row),
            "ctas_per_sm": int(row["CTAsPerSM"]),
            "threads_per_cta": threads,
            "load_bytes": None,
            "box_width": int(row["SmemWidth"]),
            "box_height": int(row["SmemHeight"]),
        }
        for row in rows
    ]


def threads_per_cta(clone: Path, path: str, sha256: str) -> int:
    """The threads per CTA of a TMA launch, a constant of its kernel source, after checking the sha256."""
    source(clone, path, sha256)
    match = re.search(r"constexpr int32_t THREADS_PER_CTA = (\d+);", (clone / path).read_text())
    if match is None:
        raise SystemExit(f"{path}: no THREADS_PER_CTA")
    return int(match.group(1))


def enveloped(rows: list[dict], metric: str, highest: bool) -> list[dict]:
    """The rows by rising bytes in flight (file order within one), with the envelope marked."""
    ordered = sorted(rows, key=lambda row: row["bytes_in_flight"])
    mark_best(ordered, "bytes_in_flight", metric, highest)
    return ordered


def series(points: dict[str, list[dict]], columns: list[str]) -> list[dict]:
    return [
        {"key": key, "dimensions": {"instruction": key}, "rows": tuples(points[key], columns)}
        for key in INSTRUCTIONS
    ]


def swept(points: dict[str, list[dict]]) -> dict:
    """The values each instruction's configurations take of every parameter that applies to it."""
    return {
        key: {
            parameter: sorted({row[parameter] for row in rows})
            for parameter in SWEPT
            if parameter in rows[0] and rows[0][parameter] is not None
        }
        for key, rows in points.items()
    }


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [
        source(clone, LDGSTS_THROUGHPUT, "bda8abd3a859d168944390ddb13abc29689b49b9676b71c56faf2dee715e8161"),
        source(clone, TMA_THROUGHPUT, "bbbead00b226e273f75a1c02fa410024c644078195b5ba524d48d0bab68eef5f"),
        source(clone, LDGSTS_LATENCY, "18392f2af89a8aa722579b5fd9aad9a6d444a64d4e176dbea1463d48c6d001ea"),
        source(clone, TMA_LATENCY, "f4acc39f4b604dc53f7c82a9413aa6d29b8f6cb383c5848c5a2b5c1ff24db9d3"),
    ]
    throughput_threads = threads_per_cta(
        clone, TMA_THROUGHPUT_KERNEL, "23a0fba0388831b3417d1be8f49b5298aa1cd694fb4fa0039c8475e30347cf88"
    )
    latency_threads = threads_per_cta(
        clone, TMA_LATENCY_KERNEL, "5f1f0727efce7c7440a640c6626d3bd0c2391e2b3cd8aa5dfb0de1a7fdcdd7da"
    )
    throughput = {
        "ldgsts": enveloped(ldgsts_throughput(read_csv(clone, LDGSTS_THROUGHPUT)), "throughput_tbps", True),
        "tma": enveloped(
            tma_throughput(read_csv(clone, TMA_THROUGHPUT), throughput_threads), "throughput_tbps", True
        ),
    }
    latencies = {
        "ldgsts": enveloped(ldgsts_latency(read_csv(clone, LDGSTS_LATENCY)), "latency_cycles", False),
        "tma": enveloped(tma_latency(read_csv(clone, TMA_LATENCY), latency_threads), "latency_cycles", False),
    }
    dataset = {
        "test": "async-copy-vs-tma",
        "sources": sources,
        "run": {
            **RUN,
            "instructions": "ldgsts: cp.async (SASS LDGSTS); tma: cp.async.bulk.tensor (SASS UTMALDG), "
            "2D boxes 128 float32 wide (TMA2D)",
            "clock": f"{CLOCK_MHZ} MHz SM clock for cycles to nanoseconds, as in the repository's plots",
        },
        "method": (
            "The two ways a Blackwell kernel loads HBM data into shared memory, on one axis of bytes in "
            "flight per SM. Every configuration of the per-instruction results (tests async-copy and "
            "tma) is a row, and best is true on the envelope the page joins with a line. throughput: "
            "throughput_tbps is the DRAM read rate from Nsight Compute, divided by 1e12; best marks, "
            "for each instruction and each bytes_in_flight, the configuration with the highest. The "
            "async copy rows cover both of its sweeps (116 configurations). latency: latency_cycles is "
            "the median round-trip latency of one load in SM cycles, with the fastest and slowest in "
            "latency_min_cycles and latency_max_cycles; best marks, for each instruction and each "
            "bytes_in_flight, the configuration with the lowest median. ctas_per_sm, stages (pipeline "
            "stages), threads_per_cta, load_bytes, box_width and box_height (in float32 elements) name "
            "the configuration of a row; one that does not apply to an instruction is null. "
            "threads_per_cta of a TMA row is the THREADS_PER_CTA constant of its kernel source "
            f"({TMA_THROUGHPUT_KERNEL}, {TMA_LATENCY_KERNEL}), which the result files do not record. "
            "extras.configuration lists, per chart and instruction, the values each of them takes: the "
            "benchmark configuration under the page title."
        ),
        "limitations": [
            "One B200; the node, driver, CUDA and Nsight Compute versions and the run dates were not "
            "recorded with the result files.",
            "The two instructions were swept over different configurations, so a bytes_in_flight "
            "value of one may have no counterpart in the other: the throughput rows of TMA end at "
            "128 KiB and those of async copy at 64 KiB; the latency rows of async copy end at 16 KiB.",
            "The 8 TB/s reference is the HBM bandwidth the repository's plots draw as the theoretical "
            "maximum, not a measured limit.",
            f"Nanoseconds are cycles divided by a fixed {CLOCK_MHZ} MHz clock; the clock was not "
            "measured per run.",
            "The repository's latency comparison plot joins the median over the configurations at a "
            "bytes_in_flight, not the lowest: for async copy it reads 1,895 cycles at 3 KiB and 1,623 "
            "at 6 KiB, where the lowest configurations take 1,154 and 1,190.",
        ],
        "charts": [
            {
                "id": "throughput",
                "x": X_AXIS,
                "metrics": [{"key": "throughput_tbps", "unit": "TB/s"}],
                "dimensions": DIMENSIONS,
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
                "series": series(throughput, THROUGHPUT_COLUMNS),
            },
            {
                "id": "latency",
                "x": X_AXIS,
                "metrics": [{"key": "latency_cycles", "unit": "cycles"}],
                "dimensions": DIMENSIONS,
                "references": [],
                "columns": LATENCY_COLUMNS,
                "series": series(latencies, LATENCY_COLUMNS),
            },
        ],
        "extras": {"configuration": {"throughput": swept(throughput), "latency": swept(latencies)}},
    }
    print(write_dataset("async-copy-vs-tma", dataset))


if __name__ == "__main__":
    main()
