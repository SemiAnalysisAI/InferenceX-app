"""Builds the Trainium3 intra-LNC communication dataset (the two NeuronCores of one LNC=2 logical core).

    python3 packages/app/scripts/ubenchx-trainium3/intra_lnc_communication.py /path/to/InferenceX
    bun run fmt:fix

Source: ubenchX/trn3_lnc_comm at the pinned commit. A CSV row is one profiled execution on one
physical NeuronCore (parse.py:96-104), already reduced over the 64 operations of the kernel:
  op_ns        median interval between consecutive operation ends, operations 8..63   parse.py:32, 80
  op_cycles    op_ns times the trace's NeuronCore clock in GHz                        parse.py:81, 99
  bw_GBps      message bytes / op_ns                                                  parse.py:82
  xfer_cycles  median first-packet-start to last-packet-end window, in cycles         parse.py:79, 82

The reduction is the one of the three upstream plot scripts, each on its own set of files:
  sendrecv, all-reduce, shared-hbm   comm.csv + comm_8_14MiB.csv; median op_cycles and median
                                     bw_GBps per (kernel, bytes) of one dtype          plot.py:37-39
  tile-shape                         tile_shape.csv + tile_shape_r1.csv; bytes per partition =
                                     F * 2; median per (kernel, bytes, ppb, P)   plot_shape.py:25-27
  partition-bytes                    fine128.csv + comm.csv + tile_shape.csv; a file without a P
                                     column is 128 partitions; keep local_copy, bf16, P == 128,
                                     bytes // 128 <= 256; median per bytes // 128
                                                                               plot_fine128.py:24-35
Medians are pandas medians (the mean of the two middle values for an even count). Bandwidth is the
median of bw_GBps, not message bytes over the median latency (plot.py:39). Upstream plots bf16
only (plot.py:38) and local_copy only in the tile-shape figure (plot_shape.py:23); the fp32
all-reduce runs and the shared-HBM tile-shape runs are kept here as extra series.
"""

import statistics
import sys
from collections import defaultdict
from pathlib import Path

from common import check_clone, read_csv, source, write_dataset

TEST = "intra-lnc-communication"
DIRECTORY = "ubenchX/trn3_lnc_comm"
PREFIX = f"{DIRECTORY}/results/trn3_48xlarge_rev2_"
RESULTS = {
    "comm": (f"{PREFIX}2026-11-11_lnc2_comm.csv", "5f4d93eca6f81e6e214fb327ab504f205486ea3d763c937b713a2b043672989a"),
    "comm_8_14MiB": (
        f"{PREFIX}2026-11-11_lnc2_comm_8_14MiB.csv",
        "31572155f8b0185af08fea54426e9975f8a88ef737271420afd348d1653c0141",
    ),
    "tile_shape": (
        f"{PREFIX}2026-11-12_lnc2_tile_shape.csv",
        "51bd7fa2e983e23484aad971185d069bc09e7e1d32be05007e77d9c763e9bfbc",
    ),
    "tile_shape_r1": (
        f"{PREFIX}2026-11-12_lnc2_tile_shape_r1.csv",
        "9cf83729130f8074da8088a2884c5f668cb82882850467d5d572d477a9d3e728",
    ),
    "fine128": (
        f"{PREFIX}2026-11-12_lnc2_fine128.csv",
        "f837cb847acf97c32ac8f68848ce898558f6fdecfa967c79247ada96f58c8fb5",
    ),
}
# The scripts whose lines the comments and the method text cite; checked so the citations stay true.
METHOD_FILES = {
    "kernels.py": "5bc2abc636ff5bd1ec2c13de9fbe177108ce385465ab6be654d3c8e3a0cdcb64",
    "run_point.py": "afae843c05e74034446d2b6ec7003ee66b00716523b6ca6a0e54ef5ebd7fcd66",
    "sweep.sh": "6c9453a42c018a259f03b02da3c3e24472f3b53e40e9bf48a9d98f78212aa2a6",
    "parse.py": "5ce12bbfd8fcff4c35cdf4bffadc46d6af38e62d9edcbbac4914e7fa7d184706",
    "plot.py": "8d5e5188a4128cce0b520d32bd30b275e62e53a1feec78c763d1c51d9532b14e",
    "plot_shape.py": "a178bc43fd604c1267afd65d3daf35482699339a0e02ff58ff1811b02fc502d6",
    "plot_fine128.py": "e27c2f6172ca8d8cac48ad6beda762c7f50e6df3045de53fedfb7d27e76bd52a",
    "check_sim.py": "1df33389d302e2455822cce67963462c59eab5af2ea8f0da2f01b5311e582bb3",
}

DEFAULT_PARTITIONS = 128  # plot_fine128.py:29-30; run_point.py:67
DTYPE_BYTES = {"bf16": 2, "fp32": 4}  # run_point.py:27
CLOCK_GHZ = 1.2  # parse.py:99 reads it from each trace; the CSVs hold op_cycles / op_ns
MAX_PARTITION_BYTES = 256  # plot_fine128.py:24
ALIGNMENT_BYTES = 32  # plot_fine128.py:43-44
METRICS = [{"key": "latency_cycles", "unit": "cycles"}, {"key": "bandwidth_gbps", "unit": "GB/s"}]
COLUMNS = [
    "message_bytes",
    "partitions",
    "elements_per_partition",
    "partition_bytes",
    "latency_cycles",
    "latency_min_cycles",
    "latency_max_cycles",
    "latency_ns",
    "bandwidth_gbps",
    "bandwidth_min_gbps",
    "bandwidth_max_gbps",
    "transfer_cycles",
    "observations",
    "runs",
    "chips",
    "dma_queue_family",
    "source_files",
]
# The three message-size comparisons of plot.py:24-28, in the order of the article's figures.
SIZE_CHARTS = [
    ("sendrecv", ["sr_dma", "sr_gpsimd"], ["bf16"]),
    ("all-reduce", ["sr_add", "src_add"], ["bf16", "fp32"]),
    ("shared-hbm", ["shm_barrier", "local_copy"], ["bf16"]),
]
SHAPE_METHODS = ["local_copy", "shm_barrier"]
SHAPE_MESSAGES = [512, 2048]  # plot_shape.py:22


def load(clone: Path, key: str) -> list[dict]:
    path, _ = RESULTS[key]
    rows = []
    for raw in read_csv(clone, path):
        dtype = raw["dtype"]
        row = {
            "file": path.rsplit("/", 1)[1],
            "kernel": raw["kernel"],
            "dtype": dtype,
            "bytes": int(raw["bytes"]),
            "partitions": int(raw["P"]) if raw.get("P") else DEFAULT_PARTITIONS,
            "elements": int(raw["F"]),
            "chip": int(raw["lcore"]) // 4,  # run_point.py:7-8: chip c holds logical cores 4c .. 4c+3
            "run": raw["run"],
            "trace": raw["trace"],
            "core": int(raw["core"]),
            "queue_family": raw["queue_family"],
            "op_ns": float(raw["op_ns"]),
            "op_cycles": float(raw["op_cycles"]),
            "xfer_cycles": float(raw["xfer_cycles"]),
            "bw_gbps": float(raw["bw_GBps"]),
        }
        if int(raw["num_ops"]) != 64:  # kernels.py:28
            raise SystemExit(f"{path}: {raw['run']} has {raw['num_ops']} operations")
        if row["partitions"] * row["elements"] * DTYPE_BYTES[dtype] != row["bytes"]:
            raise SystemExit(f"{path}: {raw['run']} tile does not hold its message")
        if abs(row["op_cycles"] / row["op_ns"] - CLOCK_GHZ) > 1e-6:
            raise SystemExit(f"{path}: {raw['run']} is not on the {CLOCK_GHZ} GHz clock")
        rows.append(row)
    return rows


def point(rows: list[dict]) -> list:
    """One plotted point: the medians over the rows of its group, with what supports them."""
    first = rows[0]
    shapes = {(row["bytes"], row["partitions"], row["elements"], row["dtype"]) for row in rows}
    families = {row["queue_family"] for row in rows}
    runs = defaultdict(list)
    for row in rows:
        runs[(row["file"], row["run"])].append((row["trace"], row["core"]))
    # Every run is 3 profiled executions (4th, 8th, 12th of 12; run_point.py:70-71) on 2 physical cores.
    if len(shapes) != 1 or len(families) != 1 or any(len(set(cells)) != 6 or len(cells) != 6 for cells in runs.values()):
        raise SystemExit(f"{first['run']}: mixed or incomplete group")
    cycles = [row["op_cycles"] for row in rows]
    gbps = [row["bw_gbps"] for row in rows]
    return [
        first["bytes"],
        first["partitions"],
        first["elements"],
        first["bytes"] // first["partitions"],
        statistics.median(cycles),
        min(cycles),
        max(cycles),
        statistics.median(row["op_ns"] for row in rows),
        statistics.median(gbps),
        min(gbps),
        max(gbps),
        statistics.median(row["xfer_cycles"] for row in rows),
        len(rows),
        len(runs),
        ", ".join(str(chip) for chip in sorted({row["chip"] for row in rows})),
        families.pop(),
        ", ".join(sorted({row["file"] for row in rows})),
    ]


def grouped(rows: list[dict], key) -> dict:
    groups = defaultdict(list)
    for row in rows:
        groups[key(row)].append(row)
    return groups


def size_chart(rows: list[dict], chart: str, methods: list[str], dtypes: list[str]) -> dict:
    groups = grouped(rows, lambda row: (row["kernel"], row["dtype"], row["bytes"]))
    series = []
    for dtype in dtypes:
        for method in methods:
            sizes = sorted(size for (kernel, kind, size) in groups if (kernel, kind) == (method, dtype))
            series.append(
                {
                    "key": f"{method}_{dtype}",
                    "dimensions": {"method": method, "dtype": dtype},
                    "rows": [point(groups[(method, dtype, size)]) for size in sizes],
                }
            )
    return {
        "id": chart,
        "x": {"key": "message_bytes", "unit": "B", "scale": "log"},
        "metrics": METRICS,
        "dimensions": [{"key": "method", "values": methods}, {"key": "dtype", "values": dtypes}],
        "references": [],
        "columns": COLUMNS,
        "series": series,
    }


def tile_shape_chart(rows: list[dict]) -> dict:
    # plot_shape.py:26-27: ppb = F * 2 for these bf16 runs, which is bytes / P.
    groups = grouped(rows, lambda row: (row["kernel"], row["bytes"], row["elements"] * 2, row["partitions"]))
    series = []
    for method in SHAPE_METHODS:
        for message in SHAPE_MESSAGES:
            keys = sorted(key for key in groups if key[:2] == (method, message))
            if len({key[2] for key in keys}) != len(keys):
                raise SystemExit(f"{method} {message}: two shapes with the same bytes per partition")
            series.append(
                {
                    "key": f"{method}_bf16_{message}",
                    "dimensions": {"method": method, "dtype": "bf16", "message_size_bytes": str(message)},
                    "rows": [point(groups[key]) for key in keys],
                }
            )
    if sum(len(entry["rows"]) for entry in series) != len(groups):
        raise SystemExit("tile shape: a group is not in any series")
    return {
        "id": "tile-shape",
        "x": {"key": "partition_bytes", "unit": "B", "scale": "log"},
        "metrics": METRICS,
        "dimensions": [
            {"key": "method", "values": SHAPE_METHODS},
            {"key": "dtype", "values": ["bf16"]},
            {"key": "message_size_bytes", "values": [str(message) for message in SHAPE_MESSAGES]},
        ],
        "references": [],
        "columns": COLUMNS,
        "series": series,
    }


def partition_bytes_chart(rows: list[dict]) -> dict:
    kept = [
        row
        for row in rows
        if row["kernel"] == "local_copy"
        and row["dtype"] == "bf16"
        and row["partitions"] == DEFAULT_PARTITIONS
        and row["bytes"] // DEFAULT_PARTITIONS <= MAX_PARTITION_BYTES
    ]
    groups = grouped(kept, lambda row: row["bytes"] // DEFAULT_PARTITIONS)
    alignments = {
        "multiple_of_32_bytes": lambda size: size % ALIGNMENT_BYTES == 0,
        "other": lambda size: size % ALIGNMENT_BYTES != 0,
    }
    return {
        "id": "partition-bytes",
        "x": {"key": "partition_bytes", "unit": "B", "scale": "linear"},
        "metrics": METRICS,
        "dimensions": [
            {"key": "method", "values": ["local_copy"]},
            {"key": "dtype", "values": ["bf16"]},
            {"key": "alignment", "values": list(alignments)},
        ],
        "references": [],
        "columns": COLUMNS,
        "series": [
            {
                "key": f"local_copy_bf16_p128_{alignment}",
                "dimensions": {"method": "local_copy", "dtype": "bf16", "alignment": alignment},
                "rows": [point(groups[size]) for size in sorted(groups) if matches(size)],
            }
            for alignment, matches in alignments.items()
        ],
    }


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [source(clone, path, sha256) for path, sha256 in RESULTS.values()]
    for name, sha256 in METHOD_FILES.items():
        source(clone, f"{DIRECTORY}/{name}", sha256)
    tables = {key: load(clone, key) for key in RESULTS}
    sweep = tables["comm"] + tables["comm_8_14MiB"]
    dataset = {
        "test": TEST,
        "sources": sources,
        "run": {
            "instance": "trn3.48xlarge",
            "silicon": "Trainium3 revision v2",
            "device": "one LNC=2 logical NeuronCore per point (logical core 4 x chip, both physical NeuronCores), on chips 0 to 9; the node is not recorded",
            "logical_neuroncore_config": "LNC=2: two physical NeuronCores that share an HBM stack run as one logical NeuronCore",
            "data": "bf16 tiles of 128 partitions unless a chart varies the shape; fp32 also for the two all-reduce kernels up to 4 MiB",
            "software": "Neuron SDK 2.33 container (torch-neuronx 2.14.0, sdk2.33.0), NKI 0.7 (trn3-ubench image)",
            "profiler": "neuron-explorer device profile, DMA packet and instruction timestamps of the 4th, 8th and 12th of 12 executions",
            "clock": "1.2 GHz NeuronCore clock from each trace's metadata; cycles = nanoseconds x 1.2",
            "dates": "2026-11-11 (message-size sweeps), 2026-11-12 (tile shape and 128-partition sweeps)",
        },
        "method": (
            "Each NKI kernel runs on both physical NeuronCores of one LNC=2 logical NeuronCore. Each core loads a "
            "tile of partitions x elements_per_partition values into SBUF and issues 64 identical operations back "
            "to back; the first 8 are discarded. The methods are nisa.sendrecv over the standard DMA (sr_dma) and "
            "over GpSimd's internal DMA (sr_gpsimd), a 2-rank all-reduce as sendrecv plus a VectorE add (sr_add) or "
            "as the fused nisa.sendrecv_compute (src_add), a 2-rank all-gather through shared HBM with "
            "nisa.core_barrier (shm_barrier), and the same two copies into private HBM with no peer (local_copy). "
            "latency_ns is the median interval between consecutive operation ends, read from the on-device profile, "
            "so it includes the cross-core synchronization before each transfer; latency_cycles is that time in "
            "cycles of the 1.2 GHz NeuronCore clock. bandwidth_gbps is the message bytes one core receives per "
            "operation divided by that time (1 GB = 1e9 bytes, one direction). transfer_cycles is the window from an "
            "operation's first DMA packet to its last. Every value is a median over both physical cores and three "
            "profiled executions of one run on one chip (6 observations); the partition-bytes chart pools two runs "
            "at 4, 16 and 64 bytes per partition (12 observations). Each chart pools the files its upstream figure "
            "used, so one configuration can differ slightly between charts."
        ),
        "limitations": [
            "Latency is the steady-state time per operation in a burst of 64, not the time of one isolated call. For "
            "local_copy and shm_barrier the transfer window is longer than the latency in most rows, so consecutive "
            "operations overlap.",
            "Each run used one chip, and the runs are spread over chips 0 to 9; three points of the partition-bytes "
            "chart pool two runs on two chips. The two series of a chart ran on different chips at every size they "
            "share, except the sendrecv pair, which shares a chip at each size, so chip-to-chip differences are part "
            "of most comparisons.",
            "Shared HBM is not uniformly slower than the local copy: the latency difference is +15.6% to +19.4% "
            "from 8 KiB to 128 KiB, +60.4% at 2 KiB, and -4.4% to -14.7% from 2 MiB to 14 MiB.",
            "Series lengths are limits, not failures: gpsimd_dma takes at most 512 bytes per partition for 16-bit "
            "types (64 KiB here), sr_add keeps three tiles in SBUF and ends at 8 MiB, the others end at 14 MiB.",
            "The tile-shape points with 2 and 4 partitions were timed from another DMA queue family "
            "(qSyncSpillReload0-Q0 instead of Q1) and sit 13% to 19% above their neighbours.",
            "No unaligned size above 80 bytes per partition was measured at 128 partitions, and nothing between "
            "128 and 256 bytes per partition.",
            "Output data are not checked on hardware: the runs ignore execution errors, and results were checked "
            "only in the NKI CPU simulator at 32 KiB.",
            "Exact driver, runtime, compiler and profiler builds and the node were not recorded for these runs.",
        ],
        "charts": [
            *[size_chart(sweep, chart, methods, dtypes) for chart, methods, dtypes in SIZE_CHARTS],
            tile_shape_chart(tables["tile_shape"] + tables["tile_shape_r1"]),
            partition_bytes_chart(tables["fine128"] + tables["comm"] + tables["tile_shape"]),
        ],
        "extras": {
            "clock_ghz": CLOCK_GHZ,
            "operations_per_execution": 64,
            "operations_discarded": 8,
            # Marks the upstream figures draw; they are annotations, not measurements.
            "annotations": [
                {
                    "chart": "tile-shape",
                    "key": "slowdown_ends",
                    "axis": "x",
                    "from": 16,
                    "to": 32,
                    "unit": "B",
                    "source": "plot_shape.py:35 shades 16 to 32 bytes per partition, where the slowdown ends",
                },
                {
                    "chart": "partition-bytes",
                    "key": "alignment_grid",
                    "axis": "x",
                    "step": ALIGNMENT_BYTES,
                    "from": ALIGNMENT_BYTES,
                    "to": MAX_PARTITION_BYTES,
                    "unit": "B",
                    "source": "plot_fine128.py:40-41 draws a line at every multiple of 32 bytes per partition",
                },
            ],
        },
    }
    print(write_dataset(TEST, dataset))


if __name__ == "__main__":
    main()
