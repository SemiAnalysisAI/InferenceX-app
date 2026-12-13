"""Builds the Blackwell async copy vs. TMA dataset: the two load paths on one bytes-in-flight axis.

    python3 packages/app/scripts/ubenchx-blackwell/async_copy_vs_tma.py /path/to/microbench-blackwell
    bun run fmt:fix

Each instruction is reduced to its best configuration at every bytes-in-flight, as on its own page:
  throughput  highest DRAM bandwidth over the configurations that share a bytes-in-flight, the
              envelope of compare_mem_throughput/plot_compare_mem_tput.py
  latency     lowest median latency over those configurations, the envelope of
              ldgsts_latency/plot_ldgsts_lat.py. compare_mem_latency/plot_compare_mem_lat.py takes
              the median over the configurations instead, which rises wherever most of the async
              copy configurations at a bytes-in-flight are the slow ones (3 and 6 KiB).
The four files are copies of the per-instruction result files (same sha256).
"""

import sys
from collections import defaultdict
from pathlib import Path

from common import CLOCK_MHZ, HBM_PEAK_TBPS, RUN, check_clone, number, read_csv, source, tuples, write_dataset

LDGSTS_THROUGHPUT = "compare_mem_throughput/ldgsts_tput.csv"
TMA_THROUGHPUT = "compare_mem_throughput/tma2d_tput_results.csv"
LDGSTS_LATENCY = "compare_mem_latency/ldgsts_lat_results.csv"
TMA_LATENCY = "compare_mem_latency/tma2d_lat_results.csv"
INSTRUCTIONS = ("ldgsts", "tma")
X_AXIS = {"key": "bytes_in_flight", "unit": "B", "scale": "log"}
DIMENSIONS = [{"key": "instruction", "values": list(INSTRUCTIONS)}]
THROUGHPUT_COLUMNS = ["bytes_in_flight", "throughput_tbps", "configurations", "configuration"]
LATENCY_COLUMNS = ["bytes_in_flight", "latency_cycles", "configurations", "configuration"]


def counted(value: str | int, word: str) -> str:
    """`1 stage`, `2 stages`."""
    return f"{value} {word}" if int(value) == 1 else f"{value} {word}s"


def ctas(value: str) -> str:
    return "1 CTA per SM" if int(value) == 1 else f"{value} CTAs per SM"


def ldgsts_throughput(rows: list[dict]) -> list[dict]:
    return [
        {
            "bytes_in_flight": int(row["CTAsPerSM"])
            * int(row["NumStages"])
            * int(row["ThreadsPerBlock"])
            * int(row["LoadBytes"]),
            "throughput_tbps": float(row["DRAMBandwidthBps"]) / 1e12,
            "configuration": f"{ctas(row['CTAsPerSM'])}, {counted(row['NumStages'], 'stage')}, "
            f"{counted(int(row['ThreadsPerBlock']) // 32, 'warp')}, {row['LoadBytes']} B loads",
        }
        for row in rows
    ]


def tma_throughput(rows: list[dict]) -> list[dict]:
    return [
        {
            "bytes_in_flight": int(row["BytesInFlightPerSM"]),
            "throughput_tbps": float(row["DRAMBandwidthBps"]) / 1e12,
            "configuration": f"{ctas(row['CTAsPerSM'])}, {counted(row['NumStages'], 'stage')}, "
            f"{row['SmemWidth']} x {row['SmemHeight']} box",
        }
        for row in rows
    ]


def ldgsts_latency(rows: list[dict]) -> list[dict]:
    return [
        {
            "bytes_in_flight": int(row["CTAsPerSM"]) * int(row["ThreadsPerBlock"]) * int(row["LoadBytes"]),
            "latency_cycles": number(row["LatencyCyclesMedian"]),
            "configuration": f"{ctas(row['CTAsPerSM'])}, "
            f"{counted(int(row['ThreadsPerBlock']) // 32, 'warp')}, {row['LoadBytes']} B loads",
        }
        for row in rows
    ]


def tma_latency(rows: list[dict]) -> list[dict]:
    return [
        {
            "bytes_in_flight": int(row["CTAsPerSM"]) * int(row["TileBytes"]),
            "latency_cycles": number(row["LatencyCyclesMedian"]),
            "configuration": f"{ctas(row['CTAsPerSM'])}, {row['SmemWidth']} x {row['SmemHeight']} box",
        }
        for row in rows
    ]


def grouped(rows: list[dict]) -> list[tuple[int, list[dict]]]:
    groups = defaultdict(list)
    for row in rows:
        groups[row["bytes_in_flight"]].append(row)
    return sorted(groups.items())


def highest(rows: list[dict]) -> list[dict]:
    """The configuration with the highest throughput at each bytes in flight; the first wins a tie."""
    points = []
    for _, group in grouped(rows):
        best = max(group, key=lambda row: row["throughput_tbps"])
        points.append({**best, "configurations": len(group)})
    return points


def lowest(rows: list[dict]) -> list[dict]:
    """The configuration with the lowest median latency at each bytes in flight; the first wins a tie."""
    points = []
    for _, group in grouped(rows):
        best = min(group, key=lambda row: row["latency_cycles"])
        points.append({**best, "configurations": len(group)})
    return points


def series(points: dict[str, list[dict]], columns: list[str]) -> list[dict]:
    return [
        {"key": key, "dimensions": {"instruction": key}, "rows": tuples(points[key], columns)}
        for key in INSTRUCTIONS
    ]


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [
        source(clone, LDGSTS_THROUGHPUT, "bda8abd3a859d168944390ddb13abc29689b49b9676b71c56faf2dee715e8161"),
        source(clone, TMA_THROUGHPUT, "bbbead00b226e273f75a1c02fa410024c644078195b5ba524d48d0bab68eef5f"),
        source(clone, LDGSTS_LATENCY, "18392f2af89a8aa722579b5fd9aad9a6d444a64d4e176dbea1463d48c6d001ea"),
        source(clone, TMA_LATENCY, "f4acc39f4b604dc53f7c82a9413aa6d29b8f6cb383c5848c5a2b5c1ff24db9d3"),
    ]
    dataset = {
        "test": "async-copy-vs-tma",
        "sources": sources,
        "run": {
            **RUN,
            "instructions": "ldgsts: cp.async (SASS LDGSTS); tma: cp.async.bulk.tensor (SASS UTMALDG), "
            "2D boxes 128 float32 wide",
            "clock": f"{CLOCK_MHZ} MHz SM clock for cycles to nanoseconds, as in the repository's plots",
        },
        "method": (
            "The two ways a Blackwell kernel loads HBM data into shared memory, on one axis of bytes in "
            "flight per SM. The rows come from the per-instruction results (tests async-copy and tma). "
            "throughput: for each instruction and each bytes_in_flight, the highest throughput_tbps "
            "(DRAM read rate from Nsight Compute, divided by 1e12) over the configurations that put "
            "that many bytes in flight; configurations is how many there are and configuration names "
            "the one that reached the value. The async copy rows cover both of its sweeps (116 "
            "configurations). latency: for each instruction and each bytes_in_flight, the lowest, "
            "over those configurations, of their median round-trip latency of one load, in SM cycles; "
            "configuration names the one that reached it."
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
            "The repository's latency comparison plot draws the median over the configurations at a "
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
                "series": series(
                    {
                        "ldgsts": highest(ldgsts_throughput(read_csv(clone, LDGSTS_THROUGHPUT))),
                        "tma": highest(tma_throughput(read_csv(clone, TMA_THROUGHPUT))),
                    },
                    THROUGHPUT_COLUMNS,
                ),
            },
            {
                "id": "latency",
                "x": X_AXIS,
                "metrics": [{"key": "latency_cycles", "unit": "cycles"}],
                "dimensions": DIMENSIONS,
                "references": [],
                "columns": LATENCY_COLUMNS,
                "series": series(
                    {
                        "ldgsts": lowest(ldgsts_latency(read_csv(clone, LDGSTS_LATENCY))),
                        "tma": lowest(tma_latency(read_csv(clone, TMA_LATENCY))),
                    },
                    LATENCY_COLUMNS,
                ),
            },
        ],
    }
    print(write_dataset("async-copy-vs-tma", dataset))


if __name__ == "__main__":
    main()
