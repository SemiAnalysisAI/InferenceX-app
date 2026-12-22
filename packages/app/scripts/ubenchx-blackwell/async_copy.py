"""Builds the Blackwell async copy (LDGSTS) dataset: throughput and latency by bytes in flight.

    python3 packages/app/scripts/ubenchx-blackwell/async_copy.py /path/to/microbench-blackwell
    bun run fmt:fix

Every row of the three result files is kept. `best` marks the envelope of a series, the line the
repository's plots draw through the scatter of every configuration:
  mha-throughput  highest throughput per (load type, bytes in flight)    plot_ldgsts_tput_mha.py
  mla-throughput  highest throughput per bytes in flight, over the       plot_ldgsts_tput_mla.py
                  whole sweep (the plot joins the rows by stages and by
                  load warps; the page offers the envelope as a third)
  mha-latency     lowest median latency per bytes in flight, over        plot_ldgsts_lat.py
                  every row of the latency sweep
  mla-latency     the rows of the latency sweep with 1 CTA per SM and
                  float4 loads, the two things the MLA sweep holds fixed
Bytes in flight per SM = CTAs per SM x stages x threads per CTA x load bytes (no stages for the
latency kernel, which issues one load per thread).
"""

import sys
from pathlib import Path

from common import CLOCK_MHZ, HBM_PEAK_TBPS, RUN, check_clone, mark_best, number, read_csv, source, tuples, write_dataset

MHA = "ldgsts_throughput/ldgsts_tput_mha_results.csv"
MLA = "ldgsts_throughput/ldgsts_tput_mla_results.csv"
LATENCY = "ldgsts_latency/ldgsts_lat_results.csv"
LOAD_TYPES = {"float": 4, "float2": 8, "float4": 16}
# The repository's throughput plots use a linear bytes axis, its latency plot one tick per size.
THROUGHPUT_X = {"key": "bytes_in_flight", "unit": "B", "scale": "linear"}
LATENCY_X = {"key": "bytes_in_flight", "unit": "B", "scale": "log"}
# plot_ldgsts_tput_mla.py labels this row of the MLA sweep "MLA config": the FlashInfer MLA kernel.
MLA_KERNEL = {"stages": 12, "threads_per_cta": 64}
# The parameters a configuration is made of, in the order the page names them.
PARAMETERS = ("ctas_per_sm", "threads_per_cta", "stages", "load_bytes")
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
    "load_type",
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
    "load_type",
    "load_bytes",
    "best",
]


def load_bytes(row: dict) -> int:
    size = int(row["LoadBytes"])
    if LOAD_TYPES[row["LoadType"]] != size:
        raise SystemExit(f"{row['LoadType']} is not {size} B")
    return size


def throughput_row(row: dict) -> dict:
    ctas, stages, threads, size = (
        int(row["CTAsPerSM"]),
        int(row["NumStages"]),
        int(row["ThreadsPerBlock"]),
        load_bytes(row),
    )
    return {
        "bytes_in_flight": ctas * stages * threads * size,
        "throughput_tbps": float(row["DRAMBandwidthBps"]) / 1e12,
        "ctas_per_sm": ctas,
        "stages": stages,
        "threads_per_cta": threads,
        "load_warps": threads // 32,
        "load_type": row["LoadType"],
        "load_bytes": size,
        "sm_cycles": number(row["SMCyclesAvg"]),
        "ldgsts_instructions": number(row["LDGSTSTotal"]),
        "ldgsts_warp_instructions_per_cycle": number(row["LDGSTSWarpPerCycle"]),
    }


def latency_row(row: dict) -> dict:
    ctas, threads, size = int(row["CTAsPerSM"]), int(row["ThreadsPerBlock"]), load_bytes(row)
    return {
        "bytes_in_flight": ctas * threads * size,
        "latency_cycles": number(row["LatencyCyclesMedian"]),
        "latency_min_cycles": number(row["LatencyCyclesMin"]),
        "latency_max_cycles": number(row["LatencyCyclesMax"]),
        "ctas_per_sm": ctas,
        "threads_per_cta": threads,
        "load_warps": threads // 32,
        "load_type": row["LoadType"],
        "load_bytes": size,
    }


def order(row: dict) -> tuple:
    """Rising bytes in flight, the envelope row first, then by configuration."""
    return (
        row["bytes_in_flight"],
        not row["best"],
        row["load_bytes"],
        row["ctas_per_sm"],
        row.get("stages", 0),
        row["threads_per_cta"],
    )


def by_load_type(rows: list[dict]) -> list[dict]:
    """One series per load type; `best` is its highest throughput at each bytes in flight."""
    series = []
    for load_type, size in LOAD_TYPES.items():
        group = [row for row in rows if row["load_type"] == load_type]
        mark_best(group, "bytes_in_flight", "throughput_tbps", True)
        group.sort(key=order)
        series.append(
            {
                "key": f"load_{size}b",
                "dimensions": {"load_type": load_type, "load_bytes": str(size)},
                "rows": tuples(group, THROUGHPUT_COLUMNS),
            }
        )
    return series


def one_series(rows: list[dict], metric: str, highest: bool, columns: list[str]) -> list[dict]:
    """One series of every row; `best` is the highest (or lowest) metric at each bytes in flight."""
    mark_best(rows, "bytes_in_flight", metric, highest)
    rows.sort(key=order)
    return [{"key": "ldgsts", "dimensions": {}, "rows": tuples(rows, columns)}]


def configurations(rows: list[dict]) -> dict:
    """The values each parameter takes among the rows of a chart, in rising order."""
    return {key: sorted({row[key] for row in rows}) for key in PARAMETERS if key in rows[0]}


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [
        source(clone, MHA, "11b10c6eeb49cb825464c1d327ad648e9ff82696aafec44bade1660072d6843b"),
        source(clone, MLA, "4fc5592b04adff9187ee1c39356a597e75e99452c98956dce86015c259d6d2ba"),
        source(clone, LATENCY, "18392f2af89a8aa722579b5fd9aad9a6d444a64d4e176dbea1463d48c6d001ea"),
    ]
    mha = [throughput_row(row) for row in read_csv(clone, MHA)]
    mla = [throughput_row(row) for row in read_csv(clone, MLA)]
    kernel = [row for row in mla if all(row[key] == value for key, value in MLA_KERNEL.items())]
    if len(kernel) != 1:
        raise SystemExit(f"the MLA sweep has {len(kernel)} rows of the MLA kernel's configuration")
    latency = read_csv(clone, LATENCY)
    mha_latency = [latency_row(row) for row in latency]
    # The MLA sweep holds 1 CTA per SM and float4 loads fixed; these latency rows do too.
    fixed = {key: values[0] for key, values in configurations(mla).items() if len(values) == 1}
    if fixed != {"ctas_per_sm": 1, "load_bytes": 16}:
        raise SystemExit(f"the MLA sweep holds {fixed} fixed")
    mla_latency = [
        row
        for row in (latency_row(row) for row in latency)
        if all(row[key] == value for key, value in fixed.items())
    ]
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
            "1, 2 or 4 stages, 64 to 256 threads, float, float2 or float4 loads of 4, 8 or 16 B), one "
            "series per load type; mla-throughput is the sweep around the FlashInfer MLA kernel "
            "(1 CTA per SM, float4 loads, 4 to 16 stages, 64 to 256 threads), one series. Latency: "
            "every thread issues exactly one load and waits for it, with no "
            "pipeline; latency_cycles is the median over 10 launches of each launch's median thread, "
            "and latency_min_cycles and latency_max_cycles are the extremes over all threads. "
            "bytes_in_flight is then CTAs per SM x threads per CTA x load bytes. The latency kernel "
            "was run in one sweep (1 to 4 CTAs per SM, 32 to 256 threads, the three load types), "
            "which its driver describes as the union of the MLA and the MHA-range configurations: "
            "mha-latency is every row of it, as the repository's latency plot draws it, and "
            "mla-latency is its rows with 1 CTA per SM and float4 loads, the two things the MLA "
            "sweep holds fixed. best marks the row "
            "with the highest throughput, or the lowest median latency, among the rows of one series "
            "that share a bytes_in_flight: the envelope through the scatter of every configuration. "
            "extras.configuration lists, per chart, the values each parameter of a configuration "
            "takes among its rows, and extras.mla_kernel is the row of mla-throughput that the "
            "FlashInfer MLA kernel itself runs."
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
            "mla-latency is not a run of its own: its 4 rows are also in mha-latency. The latency "
            "kernel has no pipeline, so a latency row has no number of stages.",
            "The latency sweep has 12 rows with 32 threads (1 load warp), which the MHA throughput "
            "sweep does not reach; mha-latency keeps them because the repository's plot draws them.",
            "The kernels do not check the loaded data against a reference.",
        ],
        "charts": [
            {
                "id": "mha-throughput",
                "x": THROUGHPUT_X,
                "metrics": [{"key": "throughput_tbps", "unit": "TB/s"}],
                "dimensions": [
                    {"key": "load_type", "values": list(LOAD_TYPES)},
                    {"key": "load_bytes", "values": [str(size) for size in LOAD_TYPES.values()]},
                ],
                "references": [HBM_REFERENCE],
                "columns": THROUGHPUT_COLUMNS,
                "series": by_load_type(mha),
            },
            {
                "id": "mla-throughput",
                "x": THROUGHPUT_X,
                "metrics": [{"key": "throughput_tbps", "unit": "TB/s"}],
                "dimensions": [],
                "references": [HBM_REFERENCE],
                "columns": THROUGHPUT_COLUMNS,
                "series": one_series(mla, "throughput_tbps", True, THROUGHPUT_COLUMNS),
            },
            {
                "id": "mha-latency",
                "x": LATENCY_X,
                "metrics": [{"key": "latency_cycles", "unit": "cycles"}],
                "dimensions": [],
                "references": [],
                "columns": LATENCY_COLUMNS,
                "series": one_series(mha_latency, "latency_cycles", False, LATENCY_COLUMNS),
            },
            {
                "id": "mla-latency",
                "x": LATENCY_X,
                "metrics": [{"key": "latency_cycles", "unit": "cycles"}],
                "dimensions": [],
                "references": [],
                "columns": LATENCY_COLUMNS,
                "series": one_series(mla_latency, "latency_cycles", False, LATENCY_COLUMNS),
            },
        ],
        "extras": {
            "configuration": {
                "mha-throughput": configurations(mha),
                "mla-throughput": configurations(mla),
                "mha-latency": configurations(mha_latency),
                "mla-latency": configurations(mla_latency),
            },
            "mla_kernel": MLA_KERNEL,
        },
    }
    print(write_dataset("async-copy", dataset))


if __name__ == "__main__":
    main()
