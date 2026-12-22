"""Builds the Blackwell in-flight MMA dataset: tensor core throughput and burst latency by the number
of MMA instructions in flight.

    python3 packages/app/scripts/ubenchx-blackwell/mma_in_flight.py /path/to/microbench-blackwell
    bun run fmt:fix

The reduction is the one of umma_saturated_depth/plot_depth_by_bitwidth.py at the pinned commit,
which draws one figure per input precision and one panel per MMA mode:
  formats of a precision      BIT_GROUPS: 16 -> BF16; 8 -> E4M3, S8, MXF8; 4 -> F4, MXF4    :25-29
  peak of a panel             512 x K FLOP/cycle for 1SM, 1024 x K for 2SM                  :35-37
  drawn point                 the highest FLOPsPerCycle over the formats of the precision
                              and over M, per MMA mode, N and pipeline depth                :44-57
Every row of the file is kept, under the precision, mode and N it belongs to; `best` marks the
drawn one.

The configuration every drawn point of a chart shares is written under `extras.configuration`, by
chart. The fixed values are read from the benchmark's own source and checked here:
  A/B layout           TS in every row (A from TMEM, B from SMEM)       tput_ts_small_depth.csv
  CTAs                 one cluster of CTA_GROUP CTAs                    umma_tput.cu:286, :553
  threads per CTA      128                                              umma_tput.cu:286, :553
  bursts per run       NUM_ITERS = 1000, one burst of `depth` MMAs
                       and one commit per iteration                     umma_tput.cu:487-521
The format and M of a chart are those of its drawn rows, which are one configuration per chart, and
K is the one K every format of its precision has.
"""

import re
import sys
from pathlib import Path

# The helpers beside this file, also when Python runs isolated (`python3 -I`), which leaves the
# script's directory off the module path.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from common import RUN, check_clone, mark_best, number, read_csv, source, tuples, write_dataset  # noqa: E402

RESULTS = "umma_saturated_depth/tput_ts_small_depth.csv"
PLOT = "umma_saturated_depth/plot_depth_by_bitwidth.py"
KERNEL = "umma_throughput/umma_tput.cu"
# plot_depth_by_bitwidth.py: BIT_GROUPS and FORMAT_K, in the order of the page's Input Precision.
PRECISIONS = (("4-bit", ("F4", "MXF4")), ("8-bit", ("E4M3", "S8", "MXF8")), ("16-bit", ("BF16",)))
FORMAT_K = {"BF16": 16, "E4M3": 32, "S8": 32, "F4": 64, "MXF8": 32, "MXF4": 64}
# (chart suffix, dimension value, CTA group)
MODES = (("1sm", "1SM", 1), ("2sm", "2SM", 2))
SIZES = (64, 80, 96, 112, 128, 256)
DEPTHS = tuple(range(1, 11))
BURSTS_PER_RUN = 1000
THREADS_PER_CTA = 128
COLUMNS = [
    "in_flight_mmas",
    "throughput_flops_per_cycle",
    "cycles",
    "format",
    "m",
    "best",
]


def peak(k: int, cta_group: int) -> int:
    """hw_peak of the plot script: the tensor core's FLOP/cycle with every cycle in use."""
    return (512 if cta_group == 1 else 1024) * k


def check_sources(clone: Path) -> None:
    """Fails unless the kernel and the plot script state what this file records."""
    kernel = (clone / KERNEL).read_text()
    plot = (clone / PLOT).read_text()
    stated = [
        (kernel, rf"constexpr int NUM_ITERS = {BURSTS_PER_RUN};"),
        (kernel, rf"__cluster_dims__\(CTA_GROUP, 1, 1\) __launch_bounds__\({THREADS_PER_CTA}\)"),
        (kernel, rf"umma_tput_kernel<<<CTA_GROUP, {THREADS_PER_CTA}, SMEM_SIZE>>>\(\);"),
        (kernel, r"for \(int m = 1; m < MMA_DEPTH; m\+\+\) \{\s+mma\(1\);"),
        (plot, r'16: \["BF16"\],\s+8: \["E4M3", "S8", "MXF8"\],\s+4: \["F4", "MXF4"\],'),
        (
            plot,
            r'"BF16": 16, "E4M3": 32, "S8": 32, "F4": 64, "MXF8": 32, "MXF4": 64,',
        ),
        (plot, r"return 512 \* k if cta_group == 1 else 1024 \* k"),
    ]
    for text, pattern in stated:
        if not re.search(pattern, text):
            raise SystemExit(f"the benchmark sources no longer state: {pattern}")


def row_of(row: dict) -> dict:
    depth = int(row["PipelineDepth"])
    cycles = int(row["Cycles"])
    m, n, k = int(row["M"]), int(row["N"]), int(row["K"])
    per_mma = number(row["CyclesPerMMA"])
    flops = float(row["FLOPsPerCycle"])
    # The file's own arithmetic (benchmark.py:114-116): the kernel prints cycles per MMA to four
    # decimals, and the throughput is the FLOPs of one MMA over that printed value.
    if abs(cycles / (BURSTS_PER_RUN * depth) - per_mma) > 5.1e-5:
        raise SystemExit(f"{row}: Cycles is not {BURSTS_PER_RUN} bursts of {depth} MMAs")
    if abs(2 * m * n * k / per_mma - flops) > 1e-6 * flops:
        raise SystemExit(f"{row}: FLOPsPerCycle is not 2MNK over CyclesPerMMA")
    if k != FORMAT_K[row["Format"]] or row["ABLayout"] != "TS":
        raise SystemExit(f"{row}: unexpected K or A/B layout")
    return {
        "in_flight_mmas": depth,
        "throughput_flops_per_cycle": flops,
        "cycles": cycles,
        "format": row["Format"],
        "m": m,
    }


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    check_sources(clone)
    sources = [
        source(clone, RESULTS, "38179449887def6dbc03746800be2db060359cf19b53443eb996026fe0a051f5")
    ]
    raw = read_csv(clone, RESULTS)
    charts = []
    configuration = {}
    kept = 0
    for precision, formats in PRECISIONS:
        for suffix, mode, cta_group in MODES:
            chart_id = f"{precision}-{suffix}"
            series = []
            drawn = set()
            for size in SIZES:
                # File order, so the first row wins a tie, as in the plot script.
                rows = [
                    row_of(row)
                    for row in raw
                    if row["Format"] in formats
                    and int(row["CTAGroup"]) == cta_group
                    and int(row["N"]) == size
                ]
                mark_best(rows, "in_flight_mmas", "throughput_flops_per_cycle", True)
                if sorted(row["in_flight_mmas"] for row in rows if row["best"]) != list(DEPTHS):
                    raise SystemExit(f"{chart_id} N={size}: not one drawn row per depth")
                drawn |= {(row["format"], row["m"]) for row in rows if row["best"]}
                rows.sort(
                    key=lambda row: (row["in_flight_mmas"], not row["best"], row["format"], row["m"])
                )
                kept += len(rows)
                series.append(
                    {
                        "key": f"n{size}",
                        "dimensions": {"precision": precision, "mma_mode": mode, "n": str(size)},
                        "rows": tuples(rows, COLUMNS),
                    }
                )
            if len(drawn) != 1:
                raise SystemExit(f"{chart_id}: the drawn rows are of {sorted(drawn)}")
            ((drawn_format, drawn_m),) = drawn
            # Every format of a precision has the same K, so K is a value of the chart, not a column.
            (k,) = {FORMAT_K[name] for name in formats}
            top = peak(k, cta_group)
            configuration[chart_id] = {
                "ab_layout": "TS",
                "cluster_ctas": cta_group,
                "threads_per_cta": THREADS_PER_CTA,
                "bursts_per_run": BURSTS_PER_RUN,
                "formats": list(formats),
                "format": drawn_format,
                "m": drawn_m,
                "k": k,
                "kernel": KERNEL,
            }
            charts.append(
                {
                    "id": chart_id,
                    "x": {"key": "in_flight_mmas", "unit": "MMAs", "scale": "linear"},
                    "metrics": [{"key": "throughput_flops_per_cycle", "unit": "FLOP/cycle"}],
                    "dimensions": [
                        {"key": "precision", "values": [precision]},
                        {"key": "mma_mode", "values": [mode]},
                        {"key": "n", "values": [str(size) for size in SIZES]},
                    ],
                    "references": [
                        {
                            "key": "peak",
                            "metric": "throughput_flops_per_cycle",
                            "value": top,
                            "source": f"{512 if cta_group == 1 else 1024} x K FLOP/cycle with K = "
                            f"{k}: hw_peak of the repository's plot script, one MMA every N / 2 "
                            f"cycles at M = {128 * cta_group}",
                        }
                    ],
                    "columns": COLUMNS,
                    "series": series,
                }
            )
    if kept != len(raw):
        raise SystemExit(f"kept {kept} of {len(raw)} rows")
    dataset = {
        "test": "mma-in-flight",
        "sources": sources,
        "run": {
            **RUN,
            "instruction": "tcgen05.mma (SASS UTCMMA), the 5th-generation tensor core MMA, with A "
            "read from tensor memory and B from shared memory (TS layout)",
            "configuration": "one cluster of 1 CTA (1SM, .cta_group::1) or 2 CTAs (2SM, "
            ".cta_group::2) with 128 threads per CTA; one thread issues every MMA; formats BF16, "
            "E4M3, S8, F4, MXF8 and MXF4; M 64 and 128 (1SM) or 128 and 256 (2SM); N 64 to 256; 1 "
            "to 10 MMAs per burst",
            "timer": "%clock64 around 1,000 bursts, read once before the first and once after the "
            "last",
        },
        "method": (
            "The kernel of umma_throughput/umma_tput.cu, built once per configuration. One thread "
            "issues a burst of in_flight_mmas MMA instructions on the same operands, commits them "
            "to an mbarrier and waits for it, so that many MMAs are in flight at once and none of "
            "the next burst is issued before the last of this one has completed. A run times 1,000 "
            "bursts with %clock64; cycles is that total. throughput_flops_per_cycle is the file's "
            "FLOPsPerCycle: the 2 x M x N x K FLOPs of one MMA over the cycles per MMA the kernel "
            "prints to four decimals. The page and the API derive three columns from these: "
            "latency_cycles = cycles / 1,000, the mean SM cycles from issuing a burst until its "
            "last MMA has completed, commit and barrier wait included; cycles_per_mma = "
            "latency_cycles / in_flight_mmas; and flop_utilization_pct = "
            "throughput_flops_per_cycle as a percentage of the chart's peak reference. A chart is "
            "one input precision and one MMA mode, as a panel of the repository's figures, and a "
            "series is one N. Its rows are every format of the precision (16-bit: BF16; 8-bit: "
            "E4M3, S8, MXF8; 4-bit: F4, MXF4) at both M values measured for the mode; best marks "
            "the highest throughput at an in_flight_mmas, the point the figure and the page draw."
        ),
        "limitations": [
            "One B200; the node, driver and CUDA versions and the run dates were not recorded with "
            "the result file.",
            "Only the TS layout was measured at these depths.",
            "The depths 1 to 10 are not among the defaults of the repository's benchmark.py; the "
            "command that produced the file was not recorded.",
            "latency_cycles is a mean over 1,000 bursts and includes the loop around a burst: with "
            "one MMA in flight it is 10 to 16 cycles above the median single-MMA latency of the "
            "repository's separate latency benchmark (umma_latency/lat_results_full.csv).",
            "One run per configuration; the file holds no repeat and no spread.",
            "The kernel does not check the result of the MMAs against a reference.",
        ],
        "extras": {
            # What every drawn point of a chart shares: the text under the page title.
            "configuration": configuration
        },
        "charts": charts,
    }
    print(write_dataset("mma-in-flight", dataset))


if __name__ == "__main__":
    main()
