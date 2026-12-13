"""Builds the Blackwell TMA multicast dataset: explicit and implicit multicast against no sharing.

    python3 packages/app/scripts/ubenchx-blackwell/tma_multicast.py /path/to/microbench-blackwell
    bun run fmt:fix

The reduction is the one of tma2dmcast_throughput/plot_sweep_results.py at the pinned commit, which
draws the clusters of 1 and 2:
  bytes in flight per SM        4 load warps x tile bytes                       plot_sweep_results.py:9
  SMEM fill throughput          tma_ld_bytes / gpu_time_ns                      plot_sweep_results.py:12
  L2 bytes per SMEM byte        lts_sectors_tex_read x 32 / tma_ld_bytes        plot_sweep_results.py:15
  drawn point                   the box shape with the highest throughput       plot_sweep_results.py:31
Every row of those clusters is kept; `best` marks the drawn one.

The configuration every point shares is written under `extras.configuration`, by chart. It is
read from the benchmark's own sources and checked here:
  CTAs per SM          kCtasPerSm = 1                        tma2dmcast_tput.cu:268
  load warps per CTA   NUM_WARPS = 4                         sweep_tma2dmcast_shapes.sh:9
  threads per CTA      kThreadsPerCta = kNumWarps * 32       tma2dmcast_tput.cu:44
  tiles in flight      one load per warp, awaited each turn  tma2dmcast_tput.cu:245-259
  element              float32                               tma2dmcast_tput.cu:80
"""

import re
import sys
from pathlib import Path

from common import RUN, check_clone, mark_best, number, read_csv, source, tuples, write_dataset

RESULTS = "tma2dmcast_throughput/tma2dmcast_sweep_full.csv"
KERNEL = "tma2dmcast_throughput/tma2dmcast_tput.cu"
SWEEP = "tma2dmcast_throughput/sweep_tma2dmcast_shapes.sh"
LOAD_WARPS = 4
CTAS_PER_SM = 1
THREADS_PER_WARP = 32
# A warp issues one load and waits for it before the next (tma2dmcast_tput.cu:245-259).
TILES_IN_FLIGHT_PER_WARP = 1
SECTOR_BYTES = 32
# (series key, benchmark mode, cluster size)
SERIES = (("baseline", 0, 1), ("explicit", 1, 2), ("implicit", 0, 2))
COLUMNS = [
    "bytes_in_flight",
    "smem_fill_tbps",
    "l2_bytes_per_smem_byte",
    "cluster_size",
    "box_width",
    "box_height",
    "tile_bytes",
    "gpu_time_ns",
    "smem_bytes",
    "l2_read_sectors",
    "dram_bytes_read",
    "best",
]


def row_of(row: dict) -> dict:
    tile = int(row["tile_bytes"])
    loaded = int(row["tma_ld_bytes"])
    sectors = int(row["lts_sectors_tex_read"])
    time_ns = number(row["gpu_time_ns"])
    return {
        "bytes_in_flight": LOAD_WARPS * tile,
        # Bytes per nanosecond is GB/s; a thousandth of that is TB/s.
        "smem_fill_tbps": loaded / time_ns / 1000,
        "l2_bytes_per_smem_byte": sectors * SECTOR_BYTES / loaded,
        "cluster_size": int(row["cluster_size"]),
        "box_width": int(row["smem_width"]),
        "box_height": int(row["smem_height"]),
        "tile_bytes": tile,
        "gpu_time_ns": time_ns,
        "smem_bytes": loaded,
        "l2_read_sectors": sectors,
        "dram_bytes_read": int(row["dram_bytes_read"]),
    }


def check_configuration(clone: Path) -> None:
    """Fails unless the kernel and the sweep script state the configuration this file records."""
    kernel = (clone / KERNEL).read_text()
    sweep = (clone / SWEEP).read_text()
    stated = [
        (kernel, rf"constexpr int32_t kCtasPerSm = {CTAS_PER_SM};"),
        (kernel, rf"constexpr int32_t kThreadsPerCta = kNumWarps \* {THREADS_PER_WARP};"),
        (kernel, r"constexpr size_t kTileBytes = kSmemWidth \* kSmemHeight \* sizeof\(float\);"),
        (kernel, r"constexpr size_t kTotalBufferBytes = kNumWarps \* kTileBytes;"),
        (sweep, rf"^NUM_WARPS={LOAD_WARPS}$"),
    ]
    for text, pattern in stated:
        if not re.search(pattern, text, re.MULTILINE):
            raise SystemExit(f"the benchmark sources no longer state: {pattern}")


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    check_configuration(clone)
    sources = [
        source(clone, RESULTS, "f01d4cc927ea0bfa9eda9761e1ff096e9b82dde69ea6e1271e6a9981db9925e8")
    ]
    raw = read_csv(clone, RESULTS)
    series = []
    for key, mode, cluster in SERIES:
        rows = [
            row_of(row)
            for row in raw
            if int(row["mode"]) == mode and int(row["cluster_size"]) == cluster
        ]
        mark_best(rows, "bytes_in_flight", "smem_fill_tbps", True)
        rows.sort(key=lambda row: (row["bytes_in_flight"], not row["best"], row["box_width"]))
        series.append({"key": key, "dimensions": {"sharing": key}, "rows": tuples(rows, COLUMNS)})
    drawn = [row for entry in series for row in entry["rows"]]
    dataset = {
        "test": "tma-multicast",
        "sources": sources,
        "run": {
            **RUN,
            "instruction": "cp.async.bulk.tensor 2D (SASS UTMALDG), with and without "
            ".multicast::cluster",
            "configuration": "1 CTA per SM on all 148 SMs; 128 threads per CTA, which are 4 load "
            "warps with one TMA load of one tile in flight each; boxes 32, 64 or 128 float32 wide, 1 "
            "to 56 KiB per tile; clusters of 1 and of 2 CTAs",
            "counters": "Nsight Compute: gpu__time_duration.sum, "
            "l1tex__m_xbar2l1tex_read_bytes_mem_global_op_tma_ld.sum, "
            "lts__t_sectors_srcunit_tex_op_read.sum, dram__bytes_read.sum",
        },
        "method": (
            "One CTA per SM runs 4 warps, and each warp loads 2D tiles from HBM into shared memory "
            "with TMA, one tile at a time. baseline: "
            "clusters of 1, every CTA loads its own data. explicit: clusters of 2, one CTA issues the "
            "load with .multicast::cluster and the data is delivered to the shared memory of both. "
            "implicit: clusters of 2, both CTAs issue the same load without multicast, and the "
            "hardware is left to merge the two requests. smem_fill_tbps is the bytes the TMA loads "
            "delivered to shared memory (smem_bytes) divided by the kernel's GPU time, in TB/s. "
            "l2_bytes_per_smem_byte is the L2 read sectors those loads caused x 32 bytes, divided by "
            "smem_bytes: 1 with no sharing, 1 / cluster size when every request is merged. A cluster of "
            "2 can fill shared memory faster than HBM is read, because one read is delivered to two "
            "CTAs. "
            "bytes_in_flight is 4 warps x tile_bytes. A tile size was run with up to three box "
            "shapes; best marks the shape with the highest smem_fill_tbps, the one the page draws."
        ),
        "limitations": [
            "One B200; the node, driver, CUDA and Nsight Compute versions and the run dates were not "
            "recorded with the result file.",
            "The result file also holds clusters of 4 in both modes; the repository's plot leaves "
            "them out and so does this result.",
            "The time base is the kernel's whole GPU time from Nsight Compute, set-up included, not a "
            "timed window around the loads.",
            "The kernels do not check the loaded data against a reference.",
        ],
        "extras": {
            # What every point of a chart shares: the text under the page title.
            "configuration": {
                "multicast": {
                    "ctas_per_sm": CTAS_PER_SM,
                    "threads_per_cta": LOAD_WARPS * THREADS_PER_WARP,
                    "load_warps_per_cta": LOAD_WARPS,
                    "tiles_in_flight_per_warp": TILES_IN_FLIGHT_PER_WARP,
                    "tile_widths_float32": sorted({row[COLUMNS.index("box_width")] for row in drawn}),
                    "cluster_sizes": sorted({cluster for _, _, cluster in SERIES}),
                    "kernel": KERNEL,
                }
            }
        },
        "charts": [
            {
                "id": "multicast",
                "x": {"key": "bytes_in_flight", "unit": "B", "scale": "linear"},
                "metrics": [
                    {"key": "smem_fill_tbps", "unit": "TB/s"},
                    {"key": "l2_bytes_per_smem_byte", "unit": "B/B"},
                ],
                "dimensions": [{"key": "sharing", "values": [key for key, _, _ in SERIES]}],
                "references": [],
                "columns": COLUMNS,
                "series": series,
            }
        ],
    }
    print(write_dataset("tma-multicast", dataset))


if __name__ == "__main__":
    main()
