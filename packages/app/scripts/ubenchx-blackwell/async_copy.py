"""Builds the Blackwell async copy (LDGSTS) dataset: throughput and latency by bytes in flight.

    python3 packages/app/scripts/ubenchx-blackwell/async_copy.py /path/to/microbench-blackwell
    bun run fmt:fix

Every row of the three result files is kept. `best` marks the envelope the repository's plots draw:
  mha-throughput  highest throughput per (load size, bytes in flight)   plot_ldgsts_tput_mha.py
  mla-throughput  one row per (stages, threads), so every row is best    plot_ldgsts_tput_mla.py
  latency         lowest median latency per bytes in flight, over       plot_ldgsts_lat.py
                  every load size
Bytes in flight per SM = CTAs per SM x stages x threads per CTA x load bytes (no stages for the
latency kernel, which issues one load per thread).
"""

import sys
from pathlib import Path

from common import CLOCK_MHZ, HBM_PEAK_TBPS, RUN, check_clone, mark_best, number, read_csv, source, tuples, write_dataset

MHA = "ldgsts_throughput/ldgsts_tput_mha_results.csv"
MLA = "ldgsts_throughput/ldgsts_tput_mla_results.csv"
LATENCY = "ldgsts_latency/ldgsts_lat_results.csv"
LOAD_BYTES = (4, 8, 16)
X_AXIS = {"key": "bytes_in_flight", "unit": "B", "scale": "log"}
HBM_REFERENCE = {
    "key": "hbm_peak",
    "metric": "throughput_tbps",
    "value": HBM_PEAK_TBPS,
    "source": "B200 HBM bandwidth of 8 TB/s, the Theoretical Max line of the repository's plots",
}
THROUGHPUT_COLUMNS = [
    "bytes_in_flight",
    "throughput_tbps",
    "ctas_per_sm",
    "stages",
    "threads_per_cta",
    "load_warps",
    "load_bytes",
    "sm_cycles",
    "ldgsts_instructions",
    "ldgsts_warp_instructions_per_cycle",
    "best",
]
LATENCY_COLUMNS = [
    "bytes_in_flight",
    "latency_cycles",
    "latency_min_cycles",
    "latency_max_cycles",
    "ctas_per_sm",
    "threads_per_cta",
    "load_warps",
    "load_bytes",
    "best",
]


def throughput_row(row: dict) -> dict:
    ctas, stages, threads, size = (
        int(row["CTAsPerSM"]),
        int(row["NumStages"]),
        int(row["ThreadsPerBlock"]),
        int(row["LoadBytes"]),
    )
    return {
        "bytes_in_flight": ctas * stages * threads * size,
        "throughput_tbps": float(row["DRAMBandwidthBps"]) / 1e12,
        "ctas_per_sm": ctas,
        "stages": stages,
        "threads_per_cta": threads,
        "load_warps": threads // 32,
        "load_bytes": size,
        "sm_cycles": number(row["SMCyclesAvg"]),
        "ldgsts_instructions": number(row["LDGSTSTotal"]),
        "ldgsts_warp_instructions_per_cycle": number(row["LDGSTSWarpPerCycle"]),
    }


def latency_row(row: dict) -> dict:
    ctas, threads, size = int(row["CTAsPerSM"]), int(row["ThreadsPerBlock"]), int(row["LoadBytes"])
    return {
        "bytes_in_flight": ctas * threads * size,
        "latency_cycles": number(row["LatencyCyclesMedian"]),
        "latency_min_cycles": number(row["LatencyCyclesMin"]),
        "latency_max_cycles": number(row["LatencyCyclesMax"]),
        "ctas_per_sm": ctas,
        "threads_per_cta": threads,
        "load_warps": threads // 32,
        "load_bytes": size,
    }


def by_load_size(rows: list[dict], metric: str, highest: bool, columns: list[str]) -> list[dict]:
    series = []
    for size in LOAD_BYTES:
        group = [row for row in rows if row["load_bytes"] == size]
        mark_best(group, "bytes_in_flight", metric, highest)
        group.sort(key=lambda row: (row["bytes_in_flight"], not row["best"], row["ctas_per_sm"]))
        series.append(
            {
                "key": f"load_{size}b",
                "dimensions": {"load_bytes": str(size)},
                "rows": tuples(group, columns),
            }
        )
    return series


def latency_series(rows: list[dict]) -> list[dict]:
    """One series of every latency row; `best` is the lowest median at each bytes in flight."""
    mark_best(rows, "bytes_in_flight", "latency_cycles", False)
    rows.sort(
        key=lambda row: (row["bytes_in_flight"], not row["best"], row["load_bytes"], row["ctas_per_sm"])
    )
    return [{"key": "ldgsts", "dimensions": {}, "rows": tuples(rows, LATENCY_COLUMNS)}]


def mla_series(rows: list[dict]) -> list[dict]:
    series = []
    for stages in sorted({row["stages"] for row in rows}):
        group = sorted(
            (row for row in rows if row["stages"] == stages), key=lambda row: row["bytes_in_flight"]
        )
        for row in group:
            row["best"] = True
        series.append(
            {
                "key": f"stages_{stages}",
                "dimensions": {"stages": str(stages)},
                "rows": tuples(group, THROUGHPUT_COLUMNS),
            }
        )
    return series


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [
        source(clone, MHA, "11b10c6eeb49cb825464c1d327ad648e9ff82696aafec44bade1660072d6843b"),
        source(clone, MLA, "4fc5592b04adff9187ee1c39356a597e75e99452c98956dce86015c259d6d2ba"),
        source(clone, LATENCY, "18392f2af89a8aa722579b5fd9aad9a6d444a64d4e176dbea1463d48c6d001ea"),
    ]
    mla = [throughput_row(row) for row in read_csv(clone, MLA)]
    load_dimension = {"key": "load_bytes", "values": [str(size) for size in LOAD_BYTES]}
    dataset = {
        "test": "async-copy",
        "sources": sources,
        "run": {
            **RUN,
            "instruction": "cp.async (SASS LDGSTS), __pipeline_memcpy_async from HBM to shared memory",
            "clock": f"{CLOCK_MHZ} MHz SM clock for cycles to nanoseconds, as in the repository's plots",
            "throughput_counters": "Nsight Compute: dram__bytes_read.sum.per_second, "
            "sm__cycles_elapsed.avg, sm__sass_inst_executed_op_ldgsts.sum",
            "latency_timer": "%clock64 around one load and its wait, in each thread",
        },
        "method": (
            "Throughput: every CTA runs a software pipeline of `stages` buffers; each thread issues one "
            "cp.async load of `load_bytes` per stage and waits for the oldest stage before reusing it, "
            "over about 2 GB of float data, on all 148 SMs, after a 126.5 MiB write that evicts the L2 "
            "cache. throughput_tbps is the DRAM "
            "read rate Nsight Compute reports (dram__bytes_read.sum.per_second) divided by 1e12. "
            "bytes_in_flight is CTAs per SM x stages x threads per CTA x load bytes. mha-throughput is "
            "the sweep over the configuration range of the FlashInfer MHA kernels (1 to 4 CTAs per SM, "
            "1, 2 or 4 stages, 64 to 256 threads, 4, 8 or 16 B loads); mla-throughput is the sweep "
            "around the FlashInfer MLA kernel (1 CTA per SM, 16 B loads, 4 to 16 stages, 64 to 256 "
            "threads). Latency: every thread issues exactly one load and waits for it, with no "
            "pipeline; latency_cycles is the median over 10 launches of each launch's median thread, "
            "and latency_min_cycles and latency_max_cycles are the extremes over all threads. "
            "bytes_in_flight is then CTAs per SM x threads per CTA x load bytes. best marks the row "
            "with the highest throughput, or the lowest median latency, among the rows of one series "
            "that share a bytes_in_flight; the latency chart is one series over every load size."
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
            "mla-throughput has no row for 16 stages with 256 threads.",
            "The kernels do not check the loaded data against a reference.",
        ],
        "charts": [
            {
                "id": "mha-throughput",
                "x": X_AXIS,
                "metrics": [{"key": "throughput_tbps", "unit": "TB/s"}],
                "dimensions": [load_dimension],
                "references": [HBM_REFERENCE],
                "columns": THROUGHPUT_COLUMNS,
                "series": by_load_size(
                    [throughput_row(row) for row in read_csv(clone, MHA)],
                    "throughput_tbps",
                    True,
                    THROUGHPUT_COLUMNS,
                ),
            },
            {
                "id": "mla-throughput",
                "x": X_AXIS,
                "metrics": [{"key": "throughput_tbps", "unit": "TB/s"}],
                "dimensions": [
                    {"key": "stages", "values": [str(s) for s in sorted({row["stages"] for row in mla})]}
                ],
                "references": [HBM_REFERENCE],
                "columns": THROUGHPUT_COLUMNS,
                "series": mla_series(mla),
            },
            {
                "id": "latency",
                "x": X_AXIS,
                "metrics": [{"key": "latency_cycles", "unit": "cycles"}],
                "dimensions": [],
                "references": [],
                "columns": LATENCY_COLUMNS,
                "series": latency_series([latency_row(row) for row in read_csv(clone, LATENCY)]),
            },
        ],
    }
    print(write_dataset("async-copy", dataset))


if __name__ == "__main__":
    main()
