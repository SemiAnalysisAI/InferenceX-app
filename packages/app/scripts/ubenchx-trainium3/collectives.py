"""Builds the Trainium3 collectives dataset: four collectives from one chip to one UltraServer.

    python3 packages/app/scripts/ubenchx-trainium3/collectives.py /path/to/InferenceX
    bun run fmt:fix

One row of an upstream CSV is one nccom-test result line, an average over the timed iterations, so
nothing is aggregated here. The reduction is the filter and keying of the upstream plot scripts at
the pinned commit.

Chip scale (ubenchX/trn3_intrachip_cc, 4 ranks on one chip):
  read the three CSVs in the listed order and concatenate their rows      intrachip plot.py:42
  keep placement == "lnc2_r4"                                             intrachip plot.py:30, 43
  a later file replaces an earlier one per (op, buffer, bytes)            intrachip plot.py:43
  one series per (op, buffer), sorted by bytes                            intrachip plot.py:50-51
Node, rack and server scale (ubenchX/trn3_internode_cc, 64 to 256 ranks):
  series key: topology, with _g<group> when a replica group is smaller than the rank count; the
  2026-11-19 file has no group column (group = ranks)                     internode plot.py:79-80
  keep status == "ok"; a failed size has no measurement                   internode plot.py:81
  Trainium3n: the same keys from the trn3n CSV                            plot_trn3n.py:35-39
Measures are copied as nccom-test reported them (parse.py of both families): bytes, time:avg(us),
algbw(GB/s), busbw(GB/s), algorithm. busbw = algbw x (n-1)/n, doubled for all_reduce, n = ranks of
one replica group; checked here on every row, not recomputed.

Two things differ from the published cross-node figures. Their one-chip line reads the first
intra-chip CSV alone (internode plot.py:82-84); here the chip series is the intra-chip figure's own
reduction of all three files, so that the chip scale is one series in every state. And the one-node
SBUF rows, which internode plot.py:81 drops, are kept as the SBUF series of the node scale.

Left out: the six other intra-chip placements, the RDH channel-buffer sweep (*_rdh.csv), the cycles
column (time_us x 1,200, intrachip parse.py:48) and the Neuron SDK 2.33 files.
"""

import sys
from pathlib import Path

from common import check_clone, read_csv, source, write_dataset

TEST = "collectives"
INTRACHIP = "ubenchX/trn3_intrachip_cc"
INTERNODE = "ubenchX/trn3_internode_cc"
# The position in this list is a row's source_index. Order matters for the first three: a later
# intra-chip file replaces an earlier one at the same key (intrachip plot.py:42-43).
FILES = [
    {
        "path": f"{INTRACHIP}/results/trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc.csv",
        "sha256": "0bfe474bd90d3965ca24ebd2042ac05f0a4d5321a839d31dc8b1dc4590bed860",
        "generation": "trainium3",
        "run_date": "2026-11-19",
        "holds": "chip scale: the sweeps, HBM 8 B to 4 GiB and SBUF 512 B to 8 MiB",
    },
    {
        "path": f"{INTRACHIP}/results/trn3_48xlarge_rev2_2026-11-19_prerelease_intrachip_cc_ext.csv",
        "sha256": "d50fa959c8223743333804adecab839aa1bf46c9f79a1c67da742c0646b6466e",
        "generation": "trainium3",
        "run_date": "2026-11-19",
        "holds": "chip scale: extension runs, HBM 384 MiB to 4 GiB and SBUF 2 to 24 MiB",
    },
    {
        "path": f"{INTRACHIP}/results/trn3_48xlarge_rev2_2026-11-20_prerelease_intrachip_cc_sbuf_a2a.csv",
        "sha256": "3a2face641204743f0c4dbf77eb86cb944240a047c75779c6be06a466f6af81e",
        "generation": "trainium3",
        "run_date": "2026-11-20",
        "holds": "chip scale: SBUF all-to-all, on another node of the same UltraServer",
    },
    {
        "path": f"{INTERNODE}/results/trn3_48xlarge_rev2_2026-11-19_prerelease_internode_cc.csv",
        "sha256": "3e826431fc0c46eb06b157133900c01230d8de0e0b1b160de23c1be45c03bec4",
        "generation": "trainium3",
        "run_date": "2026-11-19",
        "holds": "node, rack and server scale and the cross-rack two-node paths, one replica group; one-node SBUF",
    },
    {
        "path": f"{INTERNODE}/results/trn3_48xlarge_rev2_2026-11-20_prerelease_internode_cc_rgnode.csv",
        "sha256": "bf1b607307d3bba57269c4b1e00f18330cbc28ece749f266998293875018aeb7",
        "generation": "trainium3",
        "run_date": "2026-11-20",
        "holds": "all-to-all with one rank per node on two and four nodes",
    },
    {
        "path": f"{INTERNODE}/results/trn3n_48xlarge_rev2_2026-11-24_internode_cc.csv",
        "sha256": "ca0b3e68af881a8b797978bf8eac7485c2f4d382e48ac4e465fc33769b6eb05b",
        "generation": "trainium3n",
        "run_date": "2026-11-24",
        "holds": "Trainium3n: node, rack and server scale, one replica group; one-node SBUF",
    },
]
CHIP_FILES = (0, 1, 2)
INTERNODE_FILES = (3, 4, 5)

# Chart id -> (op name in the intra-chip CSVs, op name in the cross-node CSVs).
COLLECTIVES = {
    "all-reduce": ("all_reduce", "all_reduce"),
    "all-gather": ("all_gather", "all_gather"),
    "reduce-scatter": ("reduce_scatter", "reduce_scatter"),
    "all-to-all": ("all_to_all", "alltoall"),
}
GENERATIONS = ("trainium3", "trainium3n")
SCALES = ("chip", "node", "rack", "server")
# Upstream topology keys (internode sweep.sh:10), with the one-chip placement first.
CONFIGURATIONS = ("chip", "1n", "2n_rack", "2n_cable", "2n_efa", "4n")
SCALE_OF = {"chip": "chip", "1n": "node", "2n_rack": "rack", "2n_cable": "rack", "2n_efa": "rack", "4n": "server"}
NODES = {"chip": 1, "1n": 1, "2n_rack": 2, "2n_cable": 2, "2n_efa": 2, "4n": 4}
RANKS = {"chip": 4, "1n": 64, "2n_rack": 128, "2n_cable": 128, "2n_efa": 128, "4n": 256}
BUFFERS = ("hbm", "sbuf")
GROUPINGS = ("one_group", "one_rank_per_node")
ALGORITHMS = ("Mesh", "RDH", "Kangaring", "Hier", "Ring")
LNC = 2
PLACEMENT = "lnc2_r4"  # intrachip plot.py:30
# nccom-test -n 50 -w 10: run_placement.sh:38 and run_ext.sh:23 for the chip, the documented
# command (ITERS=50 WARMUP=10, internode README.md:36-43) for the cross-node sweeps.
TIMED_ITERATIONS = 50
WARMUP_ITERATIONS = 10
KIB, MIB, GIB = 1 << 10, 1 << 20, 1 << 30

COLUMNS = [
    "message_bytes",
    "bus_bandwidth_gbps",
    "algorithm_bandwidth_gbps",
    "time_us",
    "algorithm",
    "source_index",
]
RUN_COLUMNS = [
    "collective",
    "series",
    "generation",
    "scale",
    "configuration",
    "buffer",
    "replica_groups",
    "nodes",
    "ranks",
    "group_ranks",
    "groups",
    "status",
    "sizes_passed",
    "sizes_without_result",
    "first_message_bytes",
    "last_message_bytes",
    "efa_tx_gb",
    "timed_iterations",
    "warmup_iterations",
    "run_date",
    "source_index",
]


def doubling(first: int, last: int) -> list[int]:
    sizes = [first]
    while sizes[-1] < last:
        sizes.append(sizes[-1] * 2)
    return sizes


def bus_factor(chart: str, group: int) -> float:
    """nccl-tests bus bandwidth factor (parse.py of both families, internode README.md:84-85)."""
    return (2 if chart == "all-reduce" else 1) * (group - 1) / group


def requested_sizes(chart: str, configuration: str, buffer: str, group: int) -> list[int]:
    """Every size the run scripts ask nccom-test for, from the scripts' own size lists."""
    if configuration == "chip":
        if buffer == "hbm":
            # run_placement.sh:48, 60-66: -b 8 -e 4GB -f 2 (8 B is the smallest size at 4 ranks);
            # run_ext.sh:31-36: one run over 1, 2, 4 GiB and one run per size at 384, 512, 768 MiB.
            return sorted({*doubling(8, 4 * GIB), 384 * MIB, 512 * MIB, 768 * MIB})
        # run_placement.sh:51-59: --sb2sb from 256 B x LNC (all_gather: x ranks, so that its
        # output splits over the ranks) to 8 MiB; run_ext.sh:38-45: one run per size at 2 to 24 MiB.
        first = 256 * LNC * (RANKS["chip"] if chart == "all-gather" else 1)
        return sorted({*doubling(first, 8 * MIB), *(size * MIB for size in (2, 6, 8, 12, 16, 24))})
    if buffer == "sbuf":
        # internode run.sh:42-44: 512 B (all_gather: 512 B x ranks) to 4 MiB.
        return doubling(512 * (RANKS[configuration] if chart == "all-gather" else 1), 4 * MIB)
    # internode run.sh:34-35: 8 B for all_reduce, else one bf16 element per rank of a replica group.
    first = 8
    while chart != "all-reduce" and first < 2 * group:
        first *= 2
    return doubling(first, 4 * GIB)


class Run:
    """One sweep: a collective on a configuration, with one buffer location and replica grouping."""

    def __init__(self, chart: str, generation: str, configuration: str, buffer: str, group: int):
        self.chart, self.generation, self.configuration = chart, generation, configuration
        self.buffer, self.group = buffer, group
        self.points: dict[int, list] = {}
        self.failed_rows: list[int] = []
        self.efa_tx_gb: set[float] = set()
        self.sources: set[int] = set()

    @property
    def ranks(self) -> int:
        return RANKS[self.configuration]

    @property
    def grouping(self) -> str:
        return "one_group" if self.group == self.ranks else "one_rank_per_node"

    @property
    def key(self) -> str:
        return series_key(self.generation, self.configuration, self.buffer, self.ranks, self.group)


def series_key(generation: str, configuration: str, buffer: str, ranks: int, group: int) -> str:
    """Upstream's key (internode plot.py:80) behind the generation: trainium3_2n_efa_g2."""
    return (
        f"{generation}_{configuration}"
        + ("_sbuf" if buffer == "sbuf" else "")
        + ("" if group == ranks else f"_g{group}")
    )


def order(identity: tuple) -> tuple:
    """Legend order: by scale, then configuration, buffer, replica grouping and generation."""
    configuration, buffer, grouping, generation = identity
    return (
        CONFIGURATIONS.index(configuration),
        BUFFERS.index(buffer),
        GROUPINGS.index(grouping),
        GENERATIONS.index(generation),
    )


def point(row: dict, chart: str, group: int, index: int, where: str) -> list:
    size, time_us = int(row["bytes"]), float(row["time_us"])
    algbw, busbw = float(row["algbw_GBps"]), float(row["busbw_GBps"])
    if row["algorithm"] not in ALGORITHMS:
        raise SystemExit(f"{where} {size}: unknown algorithm {row['algorithm']}")
    # The bandwidths are nccom-test's own; check their definitions, do not recompute them.
    if abs(busbw / algbw - bus_factor(chart, group)) > 1e-12:
        raise SystemExit(f"{where} {size}: busbw / algbw is {busbw / algbw}, expected {bus_factor(chart, group)}")
    # time:avg(us) is printed to 0.01 us, algbw at full precision.
    if abs(size / time_us / 1e3 / algbw - 1) > 5e-3:
        raise SystemExit(f"{where} {size}: algbw {algbw} is not size / time")
    return [size, busbw, algbw, time_us, row["algorithm"], index]


def read_chip(clone: Path, runs: dict) -> list:
    """The one-chip runs; returns the rows a later file replaced."""
    charts = {ops[0]: chart for chart, ops in COLLECTIVES.items()}
    replaced = []
    for index in CHIP_FILES:
        path = FILES[index]["path"]
        for row in read_csv(clone, path):
            if row["placement"] != PLACEMENT:
                continue
            if any(value == "" for value in row.values()):
                raise SystemExit(f"{path}: empty cell in {row}")
            ranks = RANKS["chip"]
            if (int(row["lnc"]), int(row["ranks"]), int(row["group"])) != (LNC, ranks, ranks):
                raise SystemExit(f"{path}: {PLACEMENT} is not LNC={LNC} with {ranks} ranks: {row}")
            chart, buffer = charts[row["op"]], row["buffer"].lower()
            run = runs.setdefault(
                (chart, "trainium3", "chip", buffer, ranks), Run(chart, "trainium3", "chip", buffer, ranks)
            )
            kept = point(row, chart, ranks, index, f"{run.key} {chart}")
            earlier = run.points.get(kept[0])
            if earlier is not None:
                if earlier[-1] == index:
                    raise SystemExit(f"{path}: duplicate row for {run.key} {chart} at {kept[0]}")
                replaced.append((run, kept, earlier))
            run.points[kept[0]] = kept
            run.sources.add(index)
    return replaced


def read_internode(clone: Path, runs: dict) -> None:
    charts = {ops[1]: chart for chart, ops in COLLECTIVES.items()}
    for index in INTERNODE_FILES:
        path, generation = FILES[index]["path"], FILES[index]["generation"]
        for row in read_csv(clone, path):
            if int(row["lnc"]) != LNC:
                raise SystemExit(f"{path}: LNC {row['lnc']}")
            configuration, chart, ranks = row["topology"], charts[row["op"]], int(row["ranks"])
            buffer = row["buffer"].lower()
            # The 2026-11-19 file has no group column: group = ranks (internode plot.py:79).
            group = int(float(row["group"])) if row.get("group") not in (None, "") else ranks
            if ranks != RANKS[configuration] or int(row["nodes"]) != NODES[configuration]:
                raise SystemExit(f"{path}: {configuration} with {row['nodes']} nodes and {ranks} ranks")
            # RG=node: one rank per node, so a group has as many ranks as nodes (internode run.sh:28-30).
            if group != ranks and group != NODES[configuration]:
                raise SystemExit(f"{path}: {configuration} with groups of {group}")
            identity = (chart, generation, configuration, buffer, group)
            run = runs.setdefault(identity, Run(chart, generation, configuration, buffer, group))
            if run.sources - {index}:
                raise SystemExit(f"{run.key} {chart} is in two files")
            run.sources.add(index)
            size = int(row["bytes"])
            if size in run.points or size in run.failed_rows:  # internode plot.py:85; none exist
                raise SystemExit(f"{path}: duplicate {run.key} {chart} at {size}")
            run.efa_tx_gb.add(float(row["efa_tx_GB"]))
            if row["status"] == "ok":
                run.points[size] = point(row, chart, group, index, f"{run.key} {chart}")
            elif row["status"] == "failed":
                # The size of a failed row is reconstructed by internode parse.py:52, 58, 63.
                run.failed_rows.append(size)
            else:
                raise SystemExit(f"{path}: status {row['status']}")


def without_result(run: Run) -> list[tuple[int, str]]:
    """Requested sizes of a run that have no measurement, with how the files record that."""
    requested = requested_sizes(run.chart, run.configuration, run.buffer, run.group)
    sizes = sorted(run.points)
    if run.configuration == "chip":
        # A failed size has no row in the intra-chip CSVs (intrachip parse.py:43-44).
        if not set(sizes) <= set(requested):
            raise SystemExit(f"{run.key} {run.chart}: sizes the run scripts do not request")
        return [(size, "no_row") for size in requested if size not in run.points]
    if sorted([*sizes, *run.failed_rows]) != requested:
        raise SystemExit(f"{run.key} {run.chart}: the rows are not the requested size grid")
    return [(size, "failed_row") for size in sorted(run.failed_rows)]


def run_row(run: Run, missing: list) -> list:
    sizes = sorted(run.points)
    if len(run.efa_tx_gb) > 1:
        raise SystemExit(f"{run.key} {run.chart}: efa_tx_GB {sorted(run.efa_tx_gb)}")
    dates = {FILES[index]["run_date"] for index in run.sources}
    if len(dates) != 1:
        raise SystemExit(f"{run.key} {run.chart}: run dates {sorted(dates)}")
    status = "ok" if not missing else "partial" if sizes else "failed"
    return [
        run.chart,
        run.key,
        run.generation,
        SCALE_OF[run.configuration],
        run.configuration,
        run.buffer,
        run.grouping,
        NODES[run.configuration],
        run.ranks,
        run.group,
        run.ranks // run.group,
        status,
        len(sizes),
        len(missing),
        sizes[0] if sizes else None,
        sizes[-1] if sizes else None,
        # The intra-chip CSVs have no EFA counter column.
        run.efa_tx_gb.pop() if run.efa_tx_gb else None,
        TIMED_ITERATIONS,
        WARMUP_ITERATIONS,
        dates.pop(),
        # The file a run starts in; an extension point names its own file in its row.
        min(run.sources),
    ]


def not_run_row(chart: str, generation: str, configuration: str, buffer: str, grouping: str) -> list:
    ranks = RANKS[configuration]
    group = ranks if grouping == "one_group" else NODES[configuration]
    return [
        chart,
        series_key(generation, configuration, buffer, ranks, group),
        generation,
        SCALE_OF[configuration],
        configuration,
        buffer,
        grouping,
        NODES[configuration],
        ranks,
        group,
        ranks // group,
        "not_run",
        0,
        0,
        None,
        None,
        None,
        None,
        None,
        None,
        None,
    ]


def space(chart: str, runs: dict) -> list[tuple]:
    """The (configuration, buffer, grouping) cells of a collective that the page can ask for.

    Every cell measured on either generation, plus SBUF buffers on one chip and on one node for
    every collective: SBUF-to-SBUF collectives run inside one node only (internode README.md:6-8),
    and one-node SBUF all-to-all was not run (internode run.sh:41).
    """
    cells = {(run.configuration, run.buffer, run.grouping) for run in runs.values() if run.chart == chart}
    cells |= {("chip", "sbuf", "one_group"), ("1n", "sbuf", "one_group")}
    return sorted(cells, key=lambda cell: order((*cell, GENERATIONS[0])))


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [source(clone, entry["path"], entry["sha256"]) for entry in FILES]

    runs: dict[tuple, Run] = {}
    replaced = read_chip(clone, runs)
    read_internode(clone, runs)

    charts, run_rows, missing_rows = [], [], []
    for chart in COLLECTIVES:
        series = []
        for configuration, buffer, grouping in space(chart, runs):
            ranks = RANKS[configuration]
            group = ranks if grouping == "one_group" else NODES[configuration]
            for generation in GENERATIONS:
                run = runs.get((chart, generation, configuration, buffer, group))
                if run is None:
                    run_rows.append(not_run_row(chart, generation, configuration, buffer, grouping))
                    continue
                missing = without_result(run)
                run_rows.append(run_row(run, missing))
                missing_rows.extend([chart, run.key, size, record] for size, record in missing)
                # A run without a single result has no line and no legend entry.
                if run.points:
                    series.append(
                        {
                            "key": run.key,
                            "dimensions": {
                                "collective": chart,
                                "generation": generation,
                                "scale": SCALE_OF[configuration],
                                "configuration": configuration,
                                "buffer": buffer,
                                "replica_groups": grouping,
                            },
                            "rows": [run.points[size] for size in sorted(run.points)],
                        }
                    )
        charts.append(
            {
                "id": chart,
                "x": {"key": "message_bytes", "unit": "B", "scale": "log"},
                "metrics": [
                    {"key": "bus_bandwidth_gbps", "unit": "GB/s"},
                    {"key": "algorithm_bandwidth_gbps", "unit": "GB/s"},
                    {"key": "time_us", "unit": "µs"},
                ],
                "dimensions": [
                    {"key": "collective", "values": [chart]},
                    {"key": "generation", "values": list(GENERATIONS)},
                    {"key": "scale", "values": list(SCALES)},
                    {"key": "configuration", "values": list(CONFIGURATIONS)},
                    {"key": "buffer", "values": list(BUFFERS)},
                    {"key": "replica_groups", "values": list(GROUPINGS)},
                ],
                "references": [],
                "columns": COLUMNS,
                "series": series,
            }
        )

    replaced_rows = sorted(
        (
            [run.chart, run.key, kept[0], kept[1], kept[5], earlier[1], earlier[5]]
            for run, kept, earlier in replaced
        ),
        key=lambda row: (list(COLLECTIVES).index(row[0]), row[1], row[2]),
    )

    dataset = {
        "test": TEST,
        "sources": sources,
        "run": {
            "tool": "nccom-test -r <ranks> -d bf16 -n 50 -w 10 --show-algorithm -b <first size> -e <last size> -f 2; SBUF runs add --sb2sb",
            "data": "bf16 at LNC=2: one rank is one logical NeuronCore made of two physical NeuronCores",
            "scales": "chip = 4 ranks on one chip; node = 64 ranks; rack = 128 ranks on two nodes; server = 256 ranks on the four-node UltraServer",
            "sizes": "8 B to 4 GiB in powers of two in HBM, plus 384 and 768 MiB at chip scale; all-gather, reduce-scatter and all-to-all start at one bf16 element per rank of a replica group; SBUF from 512 B to 4 MiB on one node and to 24 MiB on one chip",
            "trainium3_instance": "trn3.48xlarge, 4-node UltraServer (64 chips), silicon revision v2",
            "trainium3_build": "pre-release build, Neuron runtime 2.35+",
            "trainium3_software": "pre-release Neuron build of 2026-11-18: driver 2.x.13366.0, runtime-lib 2.x.96811.0, collectives 2.x.95106.0, tools 2.0.32995.0",
            "trainium3_dates": "2026-11-19 (one replica group at every scale, chip sweeps and extension runs), 2026-11-20 (one rank per node; chip-scale SBUF all-to-all, on another node of the same UltraServer)",
            "trainium3_nodes": "UltraServer indices: 1n = 0; 2n_rack = 0,1; 2n_cable = 0,3; 2n_efa = 0,2; 4n = 0,1,2,3",
            "trainium3n_instance": "trn3n.48xlarge, 4-node UltraServer, UltraServer type Switch, one switch plane",
            "trainium3n_software": "driver 2.x.13454.0, runtime-lib 2.x.x.x-0e2bc2e43, collectives 2.x.x.x-5444a3e6f, tools 2.0.32995.0",
            "trainium3n_dates": "2026-11-24",
            "trainium3n_nodes": "UltraServer indices: 1n = 2; 2n_rack = 2,3; 4n = 2,3,0,1",
        },
        "method": (
            "Each point is one nccom-test measurement of a collective on bf16 data at LNC=2, where a rank is one "
            "logical NeuronCore made of two physical NeuronCores and every NeuronCore of the job's chips belongs to a "
            "rank: 4 ranks on one chip (scale chip), 64 on one node (node), 128 on two nodes (rack) and 256 on the "
            "four-node UltraServer (server). configuration is upstream's name of the job: chip, 1n, 2n_rack (two nodes "
            "of one rack), 2n_cable and 2n_efa (two nodes in different racks, over the NeuronLink cable between peer "
            "nodes or over EFA between non-peers; both have scale rack) and 4n. buffer says where the buffers are: HBM, "
            "or SBUF with --sb2sb, which runs inside one node only. replica_groups is one_group (all ranks in one "
            "replica group) or one_rank_per_node (ranks i and i + 64 form a group, so 64 groups of 2 on two nodes). "
            "message_bytes follows nccom-test: output bytes for all-gather, input bytes for reduce-scatter, buffer "
            "bytes per rank for all-reduce and all-to-all. time_us is the tool's average time of one collective over "
            f"{TIMED_ITERATIONS} timed iterations after {WARMUP_ITERATIONS} warm-up iterations (time:avg(us)). "
            "algorithm_bandwidth_gbps is message_bytes divided by that time. bus_bandwidth_gbps is the tool's "
            "nccl-tests bus bandwidth: algorithm bandwidth times (n-1)/n, doubled for all-reduce, with n the ranks of "
            "one replica group. GB is 1e9 bytes. algorithm is the algorithm the collectives library chose at that "
            "size. Nothing is aggregated or recomputed: one row of an upstream CSV is one point. At chip scale the "
            "three intra-chip files are read in the listed order and a later file replaces an earlier one at the same "
            "collective, buffer and size, as upstream's intra-chip plot.py does; the table replaced-points keeps the "
            "replaced values. source_index is the position of a row's file in sources. peak_bus_bandwidth and "
            "lowest_time mark the first maximum and the first minimum of each series. The trainium3n_vs_trainium3 "
            "ratios divide the Trainium3n value by the Trainium3 value of the same configuration, buffer, replica "
            "grouping, collective and size. The table runs lists every sweep of both generations, including those "
            "that failed at every size (failed) and those that do not exist (not_run); the table "
            "sizes-without-result lists every requested size that has no measurement."
        ),
        "limitations": [
            "Pre-release software: the algorithm chosen at each size, the sizes at which it changes and the largest "
            "SBUF size that runs are properties of these Neuron builds and can change with a release.",
            "Trainium3 and Trainium3n ran different pre-release Neuron builds on different UltraServers, so a "
            "difference between them combines hardware and software.",
            "Trainium3n has no chip-scale run, no cross-rack two-node run (2n_cable, 2n_efa), no run with one rank "
            "per node and no four-node all-to-all, which upstream says is not supported across racks; those runs have "
            "status not_run.",
            "On Trainium3, all-to-all as one replica group failed at every size on 2n_cable (25 sizes), 2n_efa (25) "
            "and 4n (24). With one rank per node it ran inside a rack, ran over EFA up to 2 GiB (4 GiB failed) and "
            "failed at every size on 2n_cable and on 4n (30 each).",
            "Bus bandwidth is a normalized figure, not bytes on a wire, and it is per replica group: with one rank "
            "per node n is 2 (factor 0.5) while 64 groups run at once, so those series are not on the same footing as "
            "one 128-rank group.",
            "message_bytes means a different quantity per collective, so the curves of different collectives are not "
            "aligned on bytes moved per rank.",
            "One run per configuration: each point is nccom-test's average over its timed iterations, with no "
            "repeats, spread or percentiles. The iteration counts of the cross-node sweeps are those of the "
            "documented commands; the result files do not record them.",
            "time_us is the time nccom-test reports, at 0.01 us resolution. It is not a profiler (on-device) time: "
            "upstream does not state where the tool places its timer and there is no device profile for these runs. "
            "The runs request timing only and do not check the transferred data.",
            "Up to about 64 KiB the time per collective stays nearly constant, so bandwidth there scales with size "
            "and reflects fixed per-call latency, not a bandwidth limit. Timings over EFA at small sizes are erratic "
            "and are kept as measured.",
            "Chip-scale points come from more than one run: sweeps of one process per collective and buffer "
            "location, extension runs at 384 MiB to 4 GiB (HBM) and 2 to 24 MiB (SBUF), and SBUF all-to-all a day "
            "later on another node of the same UltraServer. The chip-scale series therefore has 32 HBM sizes where "
            "the published cross-node figure, which reads the first file alone, has 30.",
            "SBUF series end at the largest size with a result. On one chip the run script requests 24 MiB for all "
            "four collectives (run_ext.sh:38) and all-reduce, reduce-scatter and all-to-all have no result there; "
            "no size between 16 and 24 MiB was published. On one node the sweep stops at 4 MiB (internode "
            "run.sh:42) and SBUF all-to-all was not run.",
            "The rack split and the peer pairs are read from the Neuron driver, not measured. The sizes of failed "
            "cross-node rows are reconstructed by upstream parse.py, not reported by the tool.",
            "efa_tx_gb is the largest per-node EFA transmit over a whole sweep; near zero means the sweep stayed on "
            "NeuronLink. It was not recorded for the chip-scale runs.",
            "The SemiAnalysis article's text describes a chip-scale plateau held to 4 GiB, all-gather on RDH from "
            "4 MiB, the other collectives on Mesh at every size, SBUF reduce-scatter and all-to-all up to 24 MiB, "
            "and all-to-all over EFA at up to 8 GB/s. These public files show otherwise (7.23 GB/s over EFA); no "
            "public result file matches that text.",
            "Not included: the six other intra-chip placements, the RDH channel-buffer sweep and the superseded "
            "Neuron SDK 2.33 runs.",
        ],
        "charts": charts,
        "tables": [
            {"id": "runs", "columns": RUN_COLUMNS, "rows": run_rows},
            {
                "id": "sizes-without-result",
                "columns": ["collective", "series", "message_bytes", "record"],
                "rows": missing_rows,
            },
            {
                "id": "replaced-points",
                "columns": [
                    "collective",
                    "series",
                    "message_bytes",
                    "bus_bandwidth_gbps",
                    "source_index",
                    "replaced_bus_bandwidth_gbps",
                    "replaced_source_index",
                ],
                "rows": replaced_rows,
            },
            {
                "id": "source-files",
                "columns": ["source_index", "file", "generation", "run_date", "holds"],
                "rows": [
                    [index, entry["path"].rsplit("/", 1)[1], entry["generation"], entry["run_date"], entry["holds"]]
                    for index, entry in enumerate(FILES)
                ],
            },
        ],
        "extras": {
            # The four scales of the page's Scale control, smallest first.
            "scales": [
                {"scale": "chip", "ranks": RANKS["chip"], "nodes": 1},
                {"scale": "node", "ranks": RANKS["1n"], "nodes": NODES["1n"]},
                {"scale": "rack", "ranks": RANKS["2n_rack"], "nodes": NODES["2n_rack"]},
                {"scale": "server", "ranks": RANKS["4n"], "nodes": NODES["4n"]},
            ],
            "software": {
                "trainium3": {
                    "instance_type": "trn3.48xlarge",
                    "driver": "2.x.13366.0",
                    "runtime_lib": "2.x.96811.0",
                    "collectives": "2.x.95106.0",
                    "tools": "2.0.32995.0",
                },
                "trainium3n": {
                    "instance_type": "trn3n.48xlarge",
                    "driver": "2.x.13454.0",
                    "runtime_lib": "2.x.x.x-0e2bc2e43",
                    "collectives": "2.x.x.x-5444a3e6f",
                    "tools": "2.0.32995.0",
                },
            },
        },
    }
    points = sum(len(entry["rows"]) for chart in charts for entry in chart["series"])
    series = sum(len(chart["series"]) for chart in charts)
    print(
        write_dataset(TEST, dataset),
        f"{series} series, {points} points, {len(run_rows)} runs, "
        f"{len(missing_rows)} sizes without result, {len(replaced_rows)} replaced points",
    )


if __name__ == "__main__":
    main()
