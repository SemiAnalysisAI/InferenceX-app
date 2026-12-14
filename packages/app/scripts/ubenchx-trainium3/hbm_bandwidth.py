"""Builds the Trainium3 HBM bandwidth dataset (DMA load and store by descriptor mode).

    python3 packages/app/scripts/ubenchx-trainium3/hbm_bandwidth.py /path/to/InferenceX
    bun run fmt:fix

The reduction is the one of ubenchX/trn3_dma_bw/plot.py at the pinned commit:
  one NeuronCore  keep pdim == 128; median GBps over the profiled executions of each
                  (kernel, transfer_bytes)                                    plot.py:26, 32
  full chip       drop run == "solo"; median GBps per (kernel, transfer_bytes, core); sum over
                  the eight cores in core order                               plot.py:26-30
Reference lines: 4,900 GB/s for the chip and 4,900 / 8 for one NeuronCore   plot.py:19-20
"""

import statistics
import sys
from collections import defaultdict
from pathlib import Path

from common import check_clone, read_csv, source, write_dataset

RESULTS = "ubenchX/trn3_dma_bw/results"
ONE_CORE = f"{RESULTS}/trn3_48xlarge_rev2_2026-11-04_single_core.csv"
ALL_CORES = f"{RESULTS}/trn3_48xlarge_rev2_2026-11-05_allcore.csv"
CHIP_GBPS = 4900.0
CORES = 8
DIRECTIONS = ("load", "store")
MODES = ("static", "hwdge", "swdge")
DIMENSIONS = [
    {"key": "direction", "values": list(DIRECTIONS)},
    {"key": "descriptor_mode", "values": list(MODES)},
]
X_AXIS = {"key": "transfer_bytes", "unit": "B", "scale": "log"}


def captured_fraction(rows: list[dict]) -> float:
    """1 when every execution's trace holds the whole burst, else the share of bytes it holds."""
    if all(row["bytes_ok"] == "True" for row in rows):
        return 1
    fractions = {int(row["packets"]) * int(row["pkt_bytes"]) / int(row["total_bytes"]) for row in rows}
    if len(fractions) != 1 or any(row["pkt_sizes"] != row["pkt_bytes"] for row in rows):
        raise SystemExit("partial capture with mixed packet sizes")
    return fractions.pop()


def one_core(rows: list[dict]) -> dict:
    groups = defaultdict(list)
    for row in rows:
        if int(row["pdim"]) == 128:
            groups[(row["kernel"], int(row["transfer_bytes"]))].append(row)
    columns = [
        "transfer_bytes",
        "fdim",
        "copies",
        "total_bytes",
        "bandwidth_gbps",
        "bandwidth_min_gbps",
        "bandwidth_max_gbps",
        "executions",
        "captured_fraction",
        "packet_bytes",
        "dma_engines",
        "burst_us",
        "whole_kernel_gbps",
    ]
    series = []
    for direction in DIRECTIONS:
        for mode in MODES:
            kernel = f"{direction}_{mode}"
            points = []
            for (name, size), group in sorted(groups.items(), key=lambda item: item[0][1]):
                if name != kernel:
                    continue
                values = [float(row["GBps"]) for row in group]
                first = group[0]
                points.append(
                    [
                        size,
                        int(first["fdim"]),
                        int(first["num_transfers"]),
                        int(first["total_bytes"]),
                        statistics.median(values),
                        min(values),
                        max(values),
                        len(values),
                        captured_fraction(group),
                        int(first["pkt_bytes"]),
                        int(first["dma_engines"]),
                        statistics.median(float(row["window_us"]) for row in group),
                        statistics.median(float(row["kernel_GBps_lb"]) for row in group),
                    ]
                )
            series.append(
                {"key": kernel, "dimensions": {"direction": direction, "descriptor_mode": mode}, "rows": points}
            )
    return {
        "id": "one-neuroncore",
        "x": X_AXIS,
        "metrics": [{"key": "bandwidth_gbps", "unit": "GB/s"}],
        "dimensions": DIMENSIONS,
        "references": [
            {
                "key": "neuroncore_share",
                "metric": "bandwidth_gbps",
                "value": CHIP_GBPS / CORES,
                "source": "Amazon Trainium3 HBM bandwidth of 4.9 TB/s per chip, divided by 8 NeuronCores",
            }
        ],
        "columns": columns,
        "series": series,
    }


def full_chip(rows: list[dict]) -> dict:
    together = defaultdict(lambda: defaultdict(list))
    alone = defaultdict(list)
    everything = defaultdict(list)
    for row in rows:
        if int(row["pdim"]) != 128:
            continue
        key = (row["kernel"], int(row["transfer_bytes"]))
        everything[key].append(row)
        if row["run"] == "solo":
            alone[key].append(float(row["GBps"]))
        else:
            together[key][int(row["core"])].append(float(row["GBps"]))
    columns = [
        "transfer_bytes",
        "fdim",
        "copies",
        "total_bytes",
        "bandwidth_gbps",
        *[f"core_{core}_gbps" for core in range(CORES)],
        "alone_gbps",
        "cores",
        "executions_per_core",
        "captured_fraction",
    ]
    series = []
    for direction in DIRECTIONS:
        for mode in MODES:
            kernel = f"{direction}_{mode}"
            points = []
            for (name, size), cores in sorted(together.items(), key=lambda item: item[0][1]):
                if name != kernel:
                    continue
                if sorted(cores) != list(range(CORES)):
                    raise SystemExit(f"{kernel} {size}: cores {sorted(cores)}")
                counts = {len(values) for values in cores.values()}
                if len(counts) != 1:
                    raise SystemExit(f"{kernel} {size}: uneven executions per core")
                medians = [statistics.median(cores[core]) for core in range(CORES)]
                first = everything[(name, size)][0]
                points.append(
                    [
                        size,
                        int(first["fdim"]),
                        int(first["num_transfers"]),
                        int(first["total_bytes"]),
                        sum(medians),
                        *medians,
                        statistics.median(alone[(name, size)]),
                        CORES,
                        counts.pop(),
                        captured_fraction(everything[(name, size)]),
                    ]
                )
            series.append(
                {"key": kernel, "dimensions": {"direction": direction, "descriptor_mode": mode}, "rows": points}
            )
    return {
        "id": "full-chip",
        "x": X_AXIS,
        "metrics": [{"key": "bandwidth_gbps", "unit": "GB/s"}],
        "dimensions": DIMENSIONS,
        "references": [
            {
                "key": "chip_hbm",
                "metric": "bandwidth_gbps",
                "value": CHIP_GBPS,
                "source": "Amazon Trainium3 HBM bandwidth of 4.9 TB/s per chip",
            }
        ],
        "columns": columns,
        "series": series,
    }


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [
        source(clone, ONE_CORE, "3bf450df6ca240270c71f8c8f1b3713614c4fe4af33b4d56817d28a8b9ca6773"),
        source(clone, ALL_CORES, "f0b7ca18e3b8dd6ec279e5db3fcf639dd116a5d627aa850ffd35fc95b742f3cb"),
    ]
    dataset = {
        "test": "hbm-bandwidth",
        "sources": sources,
        "run": {
            "instance": "trn3.48xlarge",
            "silicon": "Trainium3 revision v2",
            "device": "chip 0; NeuronCore 0 for the one-NeuronCore runs",
            "logical_neuroncore_config": "LNC=1",
            "data": "fp16, 128 partitions per copy",
            "software": "Neuron SDK 2.33, NKI 0.7 (trn3-ubench image)",
            "profiler": "neuron-explorer per-packet DMA trace, on-device nanosecond timestamps",
            "dates": "2026-11-04 (one NeuronCore), 2026-11-05 (full chip)",
        },
        "method": (
            "Each kernel is one burst of back-to-back NKI dma_copy instructions between HBM and SBUF "
            "(load: HBM to SBUF; store: SBUF to HBM), 64 to 1,024 copies and 64 to 256 MiB per execution. "
            "bandwidth_gbps is payload bytes divided by the time from the first burst packet's start to "
            "the last burst packet's end, each byte counted once. One NeuronCore: median over 3 profiled "
            "executions. Full chip: eight processes run the same kernel at once, one per NeuronCore; each "
            "NeuronCore's value is the median of 4 profiled executions and the eight are added. "
            "alone_gbps is one NeuronCore running alone in the same session."
        ),
        "limitations": [
            "store_static at 131072 bytes is a partial capture: the trace holds half of the burst "
            "(captured_fraction 0.5) and the value covers that half.",
            "The reference values are shares of an Amazon specification, not measured limits. One NeuronCore's "
            "16 DMA engines carry about 38 GB/s each, so the one-NeuronCore curve may be limited by the "
            "engines rather than by HBM.",
            "One NeuronCore, one chip and one instance; chip-to-chip variation was not measured for this "
            "benchmark.",
            "Full-chip values add per-NeuronCore medians; the profiled executions of different NeuronCores "
            "are not one synchronized snapshot.",
            "The kernels do not check the copied data against a reference.",
            "Exact compiler, runtime, driver and profiler builds were not recorded for these runs.",
        ],
        "charts": [one_core(read_csv(clone, ONE_CORE)), full_chip(read_csv(clone, ALL_CORES))],
    }
    print(write_dataset("hbm-bandwidth", dataset))


if __name__ == "__main__":
    main()
