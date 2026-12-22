"""Builds the Blackwell tensor core MMA dataset: tcgen05.mma throughput and latency by N.

    python3 packages/app/scripts/ubenchx-blackwell/mma.py /path/to/microbench-blackwell
    bun run fmt:fix

One series per (precision, MMA mode, AB layout, M) with one row per N: the throughput of
umma_throughput at its deepest pipeline depth (tput_results_max.csv) joined with the single-MMA
latency of umma_latency (lat_results_full.csv). The peak of a row is the hardware peak of
umma_throughput/plot_shape_scaling.py: 512 x K FLOPs per cycle for 1SM and 1024 x K for 2SM,
whatever M is, so the 1SM rows with M = 64 reach half of it. The threads per CTA, the bursts of the
throughput loop and the samples of the latency loop are constants of the two kernel sources, which
the result files do not record.
"""

import re
import sys
from pathlib import Path

from common import RUN, check_clone, number, read_csv, source, tuples, write_dataset

THROUGHPUT = "umma_throughput/tput_results_max.csv"
LATENCY = "umma_latency/lat_results_full.csv"
THROUGHPUT_KERNEL = "umma_throughput/umma_tput.cu"
LATENCY_KERNEL = "umma_latency/umma_lat.cu"

# The order of the repository's figures; K is fixed per precision (benchmark.py MMA_FORMATS).
PRECISIONS = {"BF16": 16, "E4M3": 32, "S8": 32, "F4": 64, "MXF8": 32, "MXF4": 64}
# The operand width of each format (MMATraits of the kernels): the precision of the in-flight view.
BITS = {"BF16": 16, "E4M3": 8, "S8": 8, "F4": 4, "MXF8": 8, "MXF4": 4}
MODES = {1: "1SM", 2: "2SM"}
LAYOUTS = ["SS", "TS"]
M_SIZES = [64, 128, 256]
# plot_shape_scaling.py hw_peak: 512 x K (1SM), 1024 x K (2SM).
PEAK_PER_K = {1: 512, 2: 1024}

COLUMNS = [
    "n",
    "throughput_flops_per_cycle",
    "latency_cycles",
    "peak_flops_per_cycle",
    "k",
    "pipeline_depth",
    "cycles",
    "cycles_per_mma",
]


def constant(clone: Path, path: str, sha256: str, pattern: str) -> int:
    """An integer constant of a kernel source, after checking the file against its sha256."""
    source(clone, path, sha256)
    match = re.search(pattern, (clone / path).read_text())
    if match is None:
        raise SystemExit(f"{path}: no match for {pattern}")
    return int(match.group(1))


def key(row: dict) -> tuple:
    return (row["Format"], int(row["CTAGroup"]), row["ABLayout"], int(row["M"]), int(row["N"]))


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [
        source(clone, THROUGHPUT, "2fd75fed8642e6903eb89ac3194cd8f380542b202b694074c166acad6a834a91"),
        source(clone, LATENCY, "7c2fe72468b4a10cc997e1812db8c96c749785734b3d7fcef14d353a7b7a6e70"),
    ]
    tput_sha = "2ea40b225e76e2f03ce8b383b6a79f1ef3822843b3e1f946e946d1177c9b2384"
    lat_sha = "76b0dcec7f71dd5c30608fcbc7fa44c2d5e86a1d09b9d8a5104d261c68f880e2"
    launch = r"umma_%s_kernel<<<CTA_GROUP, (\d+), SMEM_SIZE>>>"
    threads = constant(clone, THROUGHPUT_KERNEL, tput_sha, launch % "tput")
    if threads != constant(clone, LATENCY_KERNEL, lat_sha, launch % "lat"):
        raise SystemExit("the two kernels launch different threads per CTA")
    iterations = constant(clone, THROUGHPUT_KERNEL, tput_sha, r"constexpr int NUM_ITERS = (\d+);")
    samples = constant(clone, LATENCY_KERNEL, lat_sha, r"constexpr int NUM_SAMPLES = (\d+);")

    throughput = {key(row): row for row in read_csv(clone, THROUGHPUT)}
    latency = {key(row): row for row in read_csv(clone, LATENCY)}
    if throughput.keys() != latency.keys():
        raise SystemExit("the throughput and latency files do not cover the same configurations")
    measured_sizes = {cta: sorted({m for (_, c, _, m, _) in throughput if c == cta}) for cta in MODES}
    if measured_sizes != {1: [64, 128], 2: [128, 256]}:
        raise SystemExit(f"unexpected M sizes per CTA group: {measured_sizes}")

    def row(precision: str, cta: int, layout: str, m: int, n: int) -> dict:
        measured = throughput[(precision, cta, layout, m, n)]
        k = int(measured["K"])
        if k != PRECISIONS[precision]:
            raise SystemExit(f"{precision}: K is {k}, expected {PRECISIONS[precision]}")
        flops = float(measured["FLOPsPerCycle"])
        cycles_per_mma = float(measured["CyclesPerMMA"])
        # benchmark.py: FLOPs per MMA = 2 x M x N x K, divided by the cycles per MMA.
        if abs(2 * m * n * k / cycles_per_mma - flops) > 1e-6 * flops:
            raise SystemExit(f"{precision} {cta}SM {layout} M={m} N={n}: FLOPs per cycle do not add up")
        return {
            "n": n,
            "throughput_flops_per_cycle": flops,
            "latency_cycles": number(latency[(precision, cta, layout, m, n)]["MedianCycles"]),
            "peak_flops_per_cycle": PEAK_PER_K[cta] * k,
            "k": k,
            "pipeline_depth": int(measured["PipelineDepth"]),
            "cycles": int(measured["Cycles"]),
            "cycles_per_mma": cycles_per_mma,
        }

    n_values = sorted({n for (_, _, _, _, n) in throughput})
    series = []
    depths = {}
    for cta, mode in MODES.items():
        for layout in LAYOUTS:
            for m in M_SIZES:
                for precision in PRECISIONS:
                    if (precision, cta, layout, m, n_values[0]) not in throughput:
                        continue
                    rows = [row(precision, cta, layout, m, n) for n in n_values]
                    depth = {entry["pipeline_depth"] for entry in rows}
                    if len(depth) != 1 or depths.setdefault(precision, depth) != depth:
                        raise SystemExit(f"{precision}: more than one pipeline depth")
                    series.append(
                        {
                            "key": f"{precision.lower()}_{mode.lower()}_{layout.lower()}_m{m}",
                            "dimensions": {
                                "format": precision,
                                "mma_mode": mode,
                                "ab_layout": layout,
                                "m": str(m),
                            },
                            "rows": tuples(rows, COLUMNS),
                        }
                    )
    if sum(len(entry["rows"]) for entry in series) != len(throughput):
        raise SystemExit("some rows of the result files are in no series")
    half = sorted(
        {precision for (precision, cta, _, m, _) in throughput if (cta, m) == (1, 64)},
        key=list(PRECISIONS).index,
    )
    combinations = []
    for entry in series:
        combination = {name: entry["dimensions"][name] for name in ("mma_mode", "ab_layout", "m")}
        if combination not in combinations:
            combinations.append(combination)

    dataset = {
        "test": "mma",
        "sources": sources,
        "run": {
            **RUN,
            "instruction": "tcgen05.mma (SASS UTCMMA), the matrix multiply-accumulate of the "
            "5th-generation tensor core: D[M x N] += A[M x K] x B[K x N]",
            "configuration": f"one cluster on the GPU: 1 CTA for 1SM (cta_group::1), 2 CTAs on 2 SMs "
            f"for 2SM (cta_group::2), {threads} threads per CTA; one thread of the cluster issues the "
            "MMAs",
            "timer": "%clock64 in the kernel, in SM clock cycles",
        },
        "method": (
            "Throughput (umma_throughput): the elected thread of warp 0 issues a burst of "
            "pipeline_depth MMAs (one primed with a false predicate, the rest with a true one), "
            "commits them to an mbarrier and every thread waits for it; the kernel times "
            f"{iterations:,} such bursts with %clock64. cycles is the total, cycles_per_mma is cycles "
            f"/ (pipeline_depth x {iterations:,}), and throughput_flops_per_cycle is 2 x M x N x K / "
            "cycles_per_mma. The rows are those of the deepest pipeline depth swept for a precision "
            "(256 for BF16, 512 for the 8-bit formats, 1,024 for the 4-bit ones), which is also the "
            "highest throughput of every configuration. Latency (umma_latency): the same thread "
            "issues one MMA, commits and waits, with no pipeline; latency_cycles is the median of "
            f"{samples} such round trips. peak_flops_per_cycle is the hardware peak the repository's "
            "plots divide by: 512 x K FLOPs per cycle for 1SM and 1,024 x K for 2SM, whatever M is. M "
            "is the total over the CTAs of the cluster, so a 2SM MMA with M = 256 has 128 rows per "
            "SM. M = 64 exists for 1SM only and M = 256 for 2SM only. SS reads A and B from shared memory; TS reads A from tensor memory (TMEM) and B "
            "from shared memory."
        ),
        "limitations": [
            "One B200; the node, driver and CUDA versions and the run dates were not recorded with "
            "the result files.",
            "One cluster runs alone on the GPU: the figures are of one tensor core (1SM) or one pair "
            "(2SM), not of all 148 SMs at once.",
            "The peak is a model of the repository (one MMA every N / 2 cycles at 128 rows per SM), "
            "not a figure NVIDIA publishes.",
            f"Throughput is one run of {iterations:,} bursts per configuration and latency the median "
            f"of one run of {samples} samples; neither has a spread.",
            "The operands are filled once in shared memory and never reloaded: the figures are of the "
            "tensor core alone, without the loads that feed it.",
            f"M = 64 was measured for 1SM and for {', '.join(half[:-1])} and {half[-1]} only. Its "
            "peak is that of the whole 1SM tensor core, of which 64 rows use half: these series "
            "reach about 50% of it.",
            "The kernels do not check the product against a reference.",
        ],
        "charts": [
            {
                "id": "n-sweep",
                "x": {"key": "n", "unit": "columns", "scale": "linear"},
                "metrics": [
                    {"key": "throughput_flops_per_cycle", "unit": "FLOP/cycle"},
                    {"key": "latency_cycles", "unit": "cycles"},
                ],
                "dimensions": [
                    {"key": "format", "values": list(PRECISIONS)},
                    {"key": "mma_mode", "values": list(MODES.values())},
                    {"key": "ab_layout", "values": LAYOUTS},
                    {"key": "m", "values": [str(m) for m in M_SIZES]},
                ],
                "references": [],
                "columns": COLUMNS,
                "series": series,
            }
        ],
        "extras": {
            "configuration": {
                "threads_per_cta": threads,
                "clusters": 1,
                "cluster_ctas": {mode: cta for cta, mode in MODES.items()},
                "bursts_per_run": iterations,
                "pipeline_depths": {precision: depth.pop() for precision, depth in depths.items()},
                "latency_samples": samples,
                "kernels": [THROUGHPUT_KERNEL, LATENCY_KERNEL],
            },
            "formats": [
                {"format": precision, "precision": f"{BITS[precision]}-bit", "k": k}
                for precision, k in PRECISIONS.items()
            ],
            "combinations": combinations,
            "n_values": n_values,
        },
    }
    print(write_dataset("mma", dataset))


if __name__ == "__main__":
    main()
