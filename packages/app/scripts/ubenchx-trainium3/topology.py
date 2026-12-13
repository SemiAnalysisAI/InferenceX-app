"""Builds the Trainium3 UltraServer topology dataset (latency and bandwidth between NeuronCores).

    python3 packages/app/scripts/ubenchx-trainium3/topology.py /path/to/InferenceX
    bun run fmt:fix

Every measurement upstream is keyed by an XOR mask of the two endpoints (global NeuronCore id =
128 * node + 8 * chip + core, ubenchX/trn3_core_membw/nccom/xnode.sh:11). One value was measured
per mask and is shown on every pair with that mask. The reductions are the ones of the upstream
figure scripts under ubenchX/trn3_core_membw/ at the pinned commit:

  inside a chip   one row per core mask: kernel == "xchg_dma" and deviceOk; 512 B and 2 MiB rows;
                  the GPSIMD row of the SEngine sibling             c2c/figure_xseng.py:102-109
  chip to chip    kernel == "ag_hbm", coreMask == 0, checked, default scopes; cyclesP50 up to
                  2 MiB and cyclesAvg above; mean over the rows of a mask
                                                                     c2c/figure_scale.py:38-50
                  large tile: the fastest forced-ring row replaces the mean, then
                  chain-steady.json replaces both                    c2c/figure_scale.py:51-70
                  large tile = the largest tile the tray partner and every even in-node mask
                  have                                               c2c/figure_scale.py:84-90
                  GB/s per chip = 8 tiles / op time                  c2c/figure_scale.py:94-96
                  carried over EFA at the large tile                 c2c/figure_scale.py:125-128
  other clock     core-xchip.json runs: kernel == "ag_hbm", coreMask == 0, ok -> cyclesMedian
                                                                     p2p/analyze_xchip.py:65-86
  other cores     cheapest method that runs per (core, core) cell    c2c/figure_xchip.py:31-42, 84-91
  class values    median over the masks of a class (cycles first, then GB/s)
                                                                     c2c/figure_scale.py:99-105
                  inside a chip: mean of the two masks of a link     c2c/figure_topology.py:35-37
"""

import ast
import json
import re
import statistics
import sys
from collections import defaultdict
from pathlib import Path

from common import check_clone, source, write_dataset

BASE = "ubenchX/trn3_core_membw"
XSENG = f"{BASE}/results/core-sendrecv-xseng.json"
NCCOM = f"{BASE}/results/core-nccom.json"
STEADY = f"{BASE}/results/chain-steady.json"
XCHIP = f"{BASE}/results/core-xchip.json"
NUMBERING = f"{BASE}/c2c/figure_numbering.py"
RACK_SKETCH = f"{BASE}/c2c/figure_rack_sketch.py"
README = f"{BASE}/README.md"

CLOCK_GHZ = 1.2  # c2c/figure_c2c.py:22; the configured NeuronCore clock, a unit conversion
SMALL = 512  # c2c/figure_scale.py:23
CORE_LARGE = 2097152  # c2c/figure_xseng.py: the 2 MiB rows
CORE_MID = 131072
CORES = 8  # c2c/figure_scale.py:26: core pairs of one chip pair, all running at once
SCOPES = ("xchip", "xnode", "xchip-big", "xnode-big")  # c2c/figure_scale.py:24
RING_SCOPES = ("xchip-ring", "xnode-ring", "xnode-ring2")  # c2c/figure_scale.py:25
NODES, CHIPS, RACKS = 4, 16, 2

CORE_CLASS = {1: "seng", 2: "r", 3: "r", 4: "d2d", 5: "d2d", 6: "diagonal", 7: "diagonal"}
SENGINE_HOPS = {1: 0, 2: 1, 3: 1, 4: 1, 5: 1, 6: 2, 7: 2}  # c2c/figure_xseng.py:24
CLASS_ORDER = (
    "seng",
    "r",
    "d2d",
    "diagonal",
    "tray",
    "plane-node",
    "twohop-node",
    "plane-rack",
    "twohop-rack",
    "cable",
    "efa-same-slot",
    "efa-other-slot",
)
# How a class reaches the other end. `local`: inside one SEngine. `link`: one direct link.
# `switch`: one hop through a switch plane. `two_hops`: no direct path, two hops. `efa`: the stock
# runtime carries a 2-rank group over EFA.
ROUTE = {
    "seng": "local",
    "r": "link",
    "d2d": "link",
    "diagonal": "two_hops",
    "tray": "link",
    "plane-node": "switch",
    "twohop-node": "two_hops",
    "plane-rack": "switch",
    "twohop-rack": "two_hops",
    "cable": "link",
    "efa-same-slot": "efa",
    "efa-other-slot": "efa",
}
# The pair a class is named after: NC0 with the lowest mask of the class on chip 0 of node 3 for
# the classes inside a chip (sendrecv/XSENG.md:52-53), and core 0 of node 0 with the lowest
# (node mask, chip mask) of the class between chips (the "0 and 1", "0 and 2", "0 and 3" of the
# legend of figures/node-allgather.png).
INTRA_NODE, INTRA_CHIP = 3, 0


def core_id(node: int, chip: int, core: int) -> int:
    return 128 * node + 8 * chip + core


def chip_class(node_mask: int, chip_mask: int) -> str:
    """c2c/figure_scale.py:31-35 (partner, plane, other), split by node mask as README.md:102-110."""
    if node_mask == 0:
        if chip_mask == 1:
            return "tray"
        return "plane-node" if chip_mask % 2 == 0 else "twohop-node"
    if node_mask == 1:
        return "plane-rack" if chip_mask % 2 == 0 else "twohop-rack"
    if node_mask == 3:
        return "cable" if chip_mask == 0 else "efa-same-slot"
    return "efa-other-slot"


def on_efa(node_mask: int, chip_mask: int) -> bool:
    """c2c/figure_scale.py:125-128."""
    return node_mask == 2 or (node_mask == 3 and chip_mask != 0) or (node_mask == 1 and chip_mask % 2 == 1)


def op_cycles(row: dict) -> float:
    """c2c/figure_scale.py:38-41: the median at small tiles, the mean above 2 MiB."""
    return row["cyclesAvg"] if row["tileBytes"] > 2097152 else row["cyclesP50"]


def load(clone: Path, path: str) -> dict:
    return json.loads((clone / path).read_text())


def structure(clone: Path) -> dict:
    """Numbering and rack membership, read from the upstream figure scripts that state them."""
    numbering = (clone / NUMBERING).read_text()
    match = re.search(r"^MAP = (\{.*\})$", numbering, re.MULTILINE)
    if not match:
        raise SystemExit("figure_numbering.py: MAP not found")
    core_map = ast.literal_eval(match.group(1))
    for parity in ("even", "odd"):
        if sorted(core_map[parity]) != list(range(CORES)):
            raise SystemExit(f"figure_numbering.py: MAP[{parity}] is not a permutation")
    sketch = (clone / RACK_SKETCH).read_text()
    match = re.search(r"^RACK_NODES = (\{[^}]*\})", sketch, re.MULTILINE)
    if not match:
        raise SystemExit("figure_rack_sketch.py: RACK_NODES not found")
    rack_nodes = ast.literal_eval(match.group(1))
    if sorted(node for nodes in rack_nodes.values() for node in nodes) != list(range(NODES)):
        raise SystemExit("figure_rack_sketch.py: RACK_NODES does not cover the four nodes")
    rack_of_node, slot_of_node = [0] * NODES, [0] * NODES
    for rack, nodes in rack_nodes.items():
        for slot, node in enumerate(nodes):
            rack_of_node[node], slot_of_node[node] = rack, slot
    return {
        "racks": RACKS,
        "nodes": NODES,
        "chips_per_node": CHIPS,
        "cores_per_chip": CORES,
        "dies_per_chip": 2,
        "sengines_per_die": 2,
        "cores_per_sengine": 2,
        "core_id": "128 * node + 8 * chip + core",
        "rack_of_node": rack_of_node,
        "slot_of_node": slot_of_node,
        "logical_to_physical_core": {"even_chip": list(core_map["even"]), "odd_chip": list(core_map["odd"])},
    }


def budgets(clone: Path, steady: dict) -> dict:
    """Design values of the link budget, which upstream quotes from the earlier article."""
    readme = (clone / README).read_text()
    match = re.search(
        r"link budget \((\d+) GB/s tray link,\s+(\d+) GB/s to the plane, (\d+) GB/s rack to rack, per chip\)",
        readme,
    )
    if not match:
        raise SystemExit("README.md: link budget sentence not found")
    both = re.search(r"^\| tray link and plane at once \| \| (\d+) \| ([\d,]+) \|$", readme, re.MULTILINE)
    if not both or int(both.group(1)) != steady["bothLinksGbps"]:
        raise SystemExit("README.md: the both-links row does not match chain-steady.json")
    tray, plane, cable = (int(value) for value in match.groups())
    return {
        "tray_gbps": tray,
        "plane_gbps": plane,
        "cable_gbps": cable,
        "tray_and_plane_gbps": int(both.group(2).replace(",", "")),
    }


def core_pairs_chart(xseng: dict) -> tuple[dict, dict]:
    """One row per core XOR mask (c2c/figure_xseng.py:102-109)."""
    rows = xseng["rows"]
    dma = {(row["partner"], row["tileBytes"]): row for row in rows if row["kernel"] == "xchg_dma" and row["deviceOk"]}
    gpsimd = {
        row["tileBytes"]: row
        for row in rows
        if row["kernel"] == "xchg_gpsimd" and row["partner"] == 1 and row["deviceOk"] and not row["swap"]
    }
    chain = lambda row: "/".join(str(length) for length in row["chainLengths"])  # noqa: E731
    by_mask = {}
    dma_rows = []
    for mask in range(1, CORES):
        small, mid, large = dma[(mask, SMALL)], dma[(mask, CORE_MID)], dma[(mask, CORE_LARGE)]
        by_mask[mask] = {"latency": small["cycles"], "bandwidth": large["GBpsPerDirection"]}
        dma_rows.append(
            [
                mask,
                CORE_CLASS[mask],
                SENGINE_HOPS[mask],
                "-".join(small["physicalCores"]),
                small["cycles"],
                chain(small),
                small["run"],
                small["chip"],
                mid["cycles"],
                mid["GBpsPerDirection"],
                large["cycles"],
                large["GBpsPerDirection"],
                chain(large),
                large["run"],
                large["chip"],
            ]
        )
    small, mid = gpsimd[SMALL], gpsimd[CORE_MID]
    if CORE_LARGE in gpsimd:
        raise SystemExit("unexpected GPSIMD row at 2 MiB")
    gpsimd_row = [
        1,
        CORE_CLASS[1],
        SENGINE_HOPS[1],
        "-".join(small["physicalCores"]),
        small["cycles"],
        chain(small),
        small["run"],
        small["chip"],
        mid["cycles"],
        mid["GBpsPerDirection"],
        None,  # GPSIMD stops at 128 KiB: no 2 MiB measurement exists
        None,
        None,
        None,
        None,
    ]
    chart = {
        "id": "core-pairs",
        "x": {"key": "core_mask", "unit": "", "scale": "linear"},
        "metrics": [
            {"key": "latency_cycles", "unit": "cycles"},
            {"key": "bandwidth_gbps", "unit": "GB/s"},
        ],
        "dimensions": [{"key": "engine", "values": ["dma", "gpsimd"]}],
        "references": [],
        "columns": [
            "core_mask",
            "class",
            "sengine_hops",
            "physical_cores",
            "latency_cycles",
            "latency_chain_lengths",
            "latency_run",
            "latency_chip",
            "latency_128kib_cycles",
            "bandwidth_128kib_gbps",
            "latency_2mib_cycles",
            "bandwidth_gbps",
            "bandwidth_chain_lengths",
            "bandwidth_run",
            "bandwidth_chip",
        ],
        "series": [
            {"key": "dma", "dimensions": {"engine": "dma"}, "rows": dma_rows},
            {"key": "gpsimd", "dimensions": {"engine": "gpsimd"}, "rows": [gpsimd_row]},
        ],
    }
    return chart, by_mask


def steady_source(steady: dict) -> dict:
    """(node mask, chip mask) -> (GB/s, how chain-steady.json's note says it was taken)."""
    note = steady["note"]
    # The note is prose. These phrases are what the labels below rest on; fail if it is reworded.
    for phrase in (
        "host-clock slope over chains of 12 and 62 all_gathers, ring pairs",
        "500-op unchecked nccom-test runs across the 4 nodes",
        "odd chip masks 3-15 (two hops): default mesh",
        "chain slope on mask 3 = 112",
        "node mask 3, chip masks 1-15 (EFA): two-node job on nodes 0 and 3",
        "ring, 50 checked ops",
    ):
        if phrase not in note:
            raise SystemExit(f"chain-steady.json note no longer says: {phrase}")
    out = {}
    for chip_mask, gbps in steady["gbpsByChipMask"].items():
        chip_mask = int(chip_mask)
        two_hops = chip_mask % 2 == 1 and chip_mask > 1
        out[(steady["nodeMask"], chip_mask)] = (
            gbps,
            "steady_chain_mesh" if two_hops else "steady_chain_ring",
            "Mesh" if two_hops else "Ring",
        )
    for entry in steady["crossNode"]:
        for chip_mask in entry["chipMasks"]:
            efa = on_efa(entry["nodeMask"], chip_mask)
            out[(entry["nodeMask"], chip_mask)] = (
                entry["gbps"],
                "steady_two_node_ring" if efa else "steady_500_op_unchecked",
                "Ring" if efa else None,
            )
    return out


def chip_pairs_chart(nccom: dict, steady: dict, xchip: dict, budget: dict) -> tuple[dict, dict, int]:
    """One row per (node mask, chip mask) (c2c/figure_scale.py:44-71)."""
    rows = nccom["rows"]
    kept = defaultdict(list)
    for row in rows:
        if row["kernel"] == "ag_hbm" and row["coreMask"] == 0 and row["scope"] in SCOPES and row["checked"]:
            kept[(row["nodeMask"], row["chipMask"], row["tileBytes"])].append(row)
    cycles = {key: statistics.fmean(op_cycles(row) for row in group) for key, group in kept.items()}
    large_source = {key: "nccom_mean" for key in cycles}
    large_algorithm = {key: "/".join(sorted({row["algorithm"] for row in group})) for key, group in kept.items()}
    ring = {}
    for row in rows:
        if (
            row["kernel"] == "ag_hbm"
            and row["coreMask"] == 0
            and row["scope"] in RING_SCOPES
            and row["checked"]
            and row["tileBytes"] > 2097152
            and row.get("algorithm") == "Ring"
        ):
            key = (row["nodeMask"], row["chipMask"], row["tileBytes"])
            ring[key] = min(ring.get(key, float("inf")), op_cycles(row))
    for key, value in ring.items():
        cycles[key], large_source[key], large_algorithm[key] = value, "nccom_forced_ring", "Ring"
    tile = steady["tileBytes"]
    for (node_mask, chip_mask), (gbps, how, algorithm) in steady_source(steady).items():
        key = (node_mask, chip_mask, tile)
        cycles[key] = CORES * tile / (gbps * 1e9) * CLOCK_GHZ * 1e9
        large_source[key], large_algorithm[key] = how, algorithm
    large = max(
        candidate
        for candidate in {key[2] for key in cycles}
        if all((0, chip_mask, candidate) in cycles for chip_mask in [1, *range(2, 16, 2)])
    )

    def gbps_per_chip(op: float) -> float:
        return CORES * large / (op / (CLOCK_GHZ * 1e9)) / 1e9

    chain = {
        run["chipMask"]: run
        for run in xchip["runs"]
        if run["kernel"] == "ag_hbm" and run["coreMask"] == 0 and run["ok"]
    }
    if sorted(chain) != list(range(1, CHIPS)):
        raise SystemExit("core-xchip.json: expected one all_gather run per in-node chip mask")
    class_budget = {
        "tray": budget["tray_gbps"],
        "plane-node": budget["plane_gbps"],
        "plane-rack": budget["plane_gbps"],
        "cable": budget["cable_gbps"],
    }
    by_mask = {}
    series = []
    for node_mask in range(NODES):
        points = []
        for chip_mask in range(CHIPS):
            if (node_mask, chip_mask) == (0, 0):
                continue
            name = chip_class(node_mask, chip_mask)
            small_rows = kept[(node_mask, chip_mask, SMALL)]
            medians = [row["cyclesP50"] for row in small_rows]
            latency = cycles[(node_mask, chip_mask, SMALL)]
            op = cycles[(node_mask, chip_mask, large)]
            clock = chain.get(chip_mask) if node_mask == 0 else None
            by_mask[(node_mask, chip_mask)] = {
                "class": name,
                "latency": latency,
                "op": op,
                "bandwidth": gbps_per_chip(op),
                "chain": clock["cyclesMedian"] if clock else None,
            }
            points.append(
                [
                    chip_mask,
                    name,
                    latency,
                    min(medians),
                    max(medians),
                    len(small_rows),
                    "; ".join(f"{row['scope']}@{row['node']}" for row in small_rows),
                    "/".join(sorted({row["algorithm"] for row in small_rows})),
                    op,
                    gbps_per_chip(op),
                    large_source[(node_mask, chip_mask, large)],
                    large_algorithm[(node_mask, chip_mask, large)],
                    on_efa(node_mask, chip_mask),
                    clock["cyclesMedian"] if clock else None,
                    clock["cyclesMin"] if clock else None,
                    clock["cyclesMax"] if clock else None,
                    clock["clock"] if clock else None,
                    clock["ranks"] if clock else None,
                    class_budget.get(name),
                ]
            )
        series.append({"key": f"node-mask-{node_mask}", "dimensions": {"node_mask": str(node_mask)}, "rows": points})
    chart = {
        "id": "chip-pairs",
        "x": {"key": "chip_mask", "unit": "", "scale": "linear"},
        "metrics": [
            {"key": "latency_cycles", "unit": "cycles"},
            {"key": "bandwidth_gbps", "unit": "GB/s"},
        ],
        "dimensions": [{"key": "node_mask", "values": [str(mask) for mask in range(NODES)]}],
        "references": [],
        "columns": [
            "chip_mask",
            "class",
            "latency_cycles",
            "latency_min_cycles",
            "latency_max_cycles",
            "latency_runs",
            "latency_launches",
            "latency_algorithm",
            "bandwidth_op_cycles",
            "bandwidth_gbps",
            "bandwidth_source",
            "bandwidth_algorithm",
            "efa",
            "chain_latency_cycles",
            "chain_latency_min_cycles",
            "chain_latency_max_cycles",
            "chain_clock",
            "chain_ranks",
            "budget_gbps",
        ],
        "series": series,
    }
    return chart, by_mask, large


def cross_index_table(xchip: dict) -> dict:
    """Core pairs on two chips of node 0 with different core indices (c2c/figure_xchip.py:31-42, 84-104)."""
    methods = ("ag_hbm", "cp_hbm", "cpi_sbuf", "ag_sbuf")
    cell = defaultdict(lambda: defaultdict(list))
    refused = set()
    for run in xchip["runs"]:
        if not run["ok"]:
            refused.add((run["chipMask"], run["coreMask"]))
            continue
        for pair in run["pairs"]:
            cell[(run["chipMask"], run["kernel"])][(pair["coreA"], pair["coreB"])].append(pair["cycles"])
    relations = ("same_index", "other_index_same_die", "other_index_other_die")
    rows = []
    for chip_mask in (1, 2, 3):
        groups = {relation: [] for relation in relations}
        for a in range(CORES):
            for b in range(CORES):
                relation = (
                    "same_index"
                    if a == b
                    else "other_index_same_die"
                    if a >> 2 == b >> 2
                    else "other_index_other_die"
                )
                candidates = {
                    method: statistics.median(cell[(chip_mask, method)][(a, b)])
                    for method in methods
                    if (a, b) in cell.get((chip_mask, method), {})
                }
                if candidates:
                    best = min(candidates, key=candidates.get)
                    groups[relation].append((best, candidates[best]))
                elif (chip_mask, a ^ b) in refused:
                    groups[relation].append((None, None))
                else:
                    raise SystemExit(f"core-xchip.json: chip mask {chip_mask}, cores {a}-{b} has no run")
        for relation in relations:
            ran = [(method, value) for method, value in groups[relation] if method]
            if ran and len(ran) != len(groups[relation]):
                raise SystemExit(f"chip mask {chip_mask} {relation}: some pairs run and some do not")
            used = {method for method, _ in ran}
            if len(used) > 1:
                raise SystemExit(f"chip mask {chip_mask} {relation}: more than one cheapest method")
            rows.append(
                [
                    chip_mask,
                    relation,
                    len(groups[relation]),
                    bool(ran),
                    used.pop() if used else None,
                    min(value for _, value in ran) if ran else None,
                    max(value for _, value in ran) if ran else None,
                ]
            )
    return {
        "id": "cross-chip-core-pairs",
        "columns": [
            "chip_mask",
            "relation",
            "core_pairs",
            "runs",
            "method",
            "latency_min_cycles",
            "latency_max_cycles",
        ],
        "rows": rows,
    }


def classes_table(core_masks: dict, chip_masks: dict, large: int, budget: dict) -> dict:
    """One row per pair class: the median over its masks, its range, and how many pairs it covers."""
    core_pairs = defaultdict(int)
    chip_pairs = defaultdict(int)
    total = NODES * CHIPS * CORES
    for a in range(total):
        for b in range(a + 1, total):
            node_mask, chip_mask, core_mask = (a >> 7) ^ (b >> 7), ((a >> 3) & 15) ^ ((b >> 3) & 15), (a & 7) ^ (b & 7)
            if node_mask == 0 and chip_mask == 0:
                core_pairs[CORE_CLASS[core_mask]] += 1
            else:
                name = chip_class(node_mask, chip_mask)
                core_pairs[name] += 1
                if core_mask == 0 and a & 7 == 0:
                    chip_pairs[name] += 1
    if sum(core_pairs.values()) != total * (total - 1) // 2:
        raise SystemExit("the class rule does not cover every pair")
    chips = NODES * CHIPS
    # Links drawn for a class with a direct path: SEngine pairs, R and D2D links per chip, two tray
    # lines per tray, one cable per chip of a rack, one switched path per same-plane chip pair.
    drawn = {
        "seng": 4 * chips,
        "r": 2 * chips,
        "d2d": 2 * chips,
        "tray": 2 * (chips // 2),
        "cable": chips // 2,
        "plane-node": chip_pairs["plane-node"],
        "plane-rack": chip_pairs["plane-rack"],
    }
    class_budget = {
        "tray": budget["tray_gbps"],
        "plane-node": budget["plane_gbps"],
        "plane-rack": budget["plane_gbps"],
        "cable": budget["cable_gbps"],
    }
    rows = []
    for name in CLASS_ORDER:
        if name in CORE_CLASS.values():
            masks = [mask for mask, value in CORE_CLASS.items() if value == name]
            latency = [core_masks[mask]["latency"] for mask in masks]
            bandwidth = [core_masks[mask]["bandwidth"] for mask in masks]
            example = (core_id(INTRA_NODE, INTRA_CHIP, 0), core_id(INTRA_NODE, INTRA_CHIP, min(masks)))
            rows.append(
                [
                    name,
                    "core",
                    ROUTE[name],
                    len(masks),
                    drawn.get(name, 0),
                    None,
                    core_pairs[name],
                    statistics.median(latency),
                    min(latency),
                    max(latency),
                    statistics.median(bandwidth),
                    min(bandwidth),
                    max(bandwidth),
                    None,
                    None,
                    None,
                    None,
                    *example,
                ]
            )
            continue
        masks = sorted(mask for mask, value in chip_masks.items() if value["class"] == name)
        latency = [chip_masks[mask]["latency"] for mask in masks]
        op = [chip_masks[mask]["op"] for mask in masks]
        bandwidth = [chip_masks[mask]["bandwidth"] for mask in masks]
        chain = [chip_masks[mask]["chain"] for mask in masks if chip_masks[mask]["chain"] is not None]
        node_mask, chip_mask = masks[0]
        rows.append(
            [
                name,
                "chip",
                ROUTE[name],
                len(masks),
                drawn.get(name, 0),
                chip_pairs[name],
                core_pairs[name],
                statistics.median(latency),
                min(latency),
                max(latency),
                # the median op time of the class, converted (c2c/figure_scale.py:99-105)
                CORES * large / (statistics.median(op) / (CLOCK_GHZ * 1e9)) / 1e9,
                min(bandwidth),
                max(bandwidth),
                statistics.median(chain) if chain else None,
                min(chain) if chain else None,
                max(chain) if chain else None,
                class_budget.get(name),
                core_id(0, 0, 0),
                core_id(node_mask, chip_mask, 0),
            ]
        )
    return {
        "id": "classes",
        "columns": [
            "class",
            "scope",
            "route",
            "masks",
            "links_drawn",
            "chip_pairs",
            "core_pairs",
            "latency_cycles",
            "latency_min_cycles",
            "latency_max_cycles",
            "bandwidth_gbps",
            "bandwidth_min_gbps",
            "bandwidth_max_gbps",
            "chain_latency_cycles",
            "chain_latency_min_cycles",
            "chain_latency_max_cycles",
            "budget_gbps",
            "example_core_a",
            "example_core_b",
        ],
        "rows": rows,
    }


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [
        source(clone, XSENG, "25a2784d98522c3e708dc3abfe7b8af69b983db113c5258d046966f3d62bc45e"),
        source(clone, NCCOM, "a6e53355aac8e69ecaad7710ef3b0ad14f1e9b5c141e78cf9bbaa60ffce676fe"),
        source(clone, STEADY, "0a3adbce4c3db1b9179998bb8b895d3210ac9aa33d6f9ab0b8da9bb8ade48e30"),
        source(clone, XCHIP, "6c465d3cb8afc118325ffae538235c0d75d36a65fd1a27c68b6a025ab6ea2d6c"),
        source(clone, NUMBERING, "536b3fb79a99ac3caff2b27878284ac051c84cd2c934e0420934504f96de30ab"),
        source(clone, RACK_SKETCH, "86c25d60084f1f97410c0dbedf2af740549b0d38ea73192990e699b869da3d0c"),
        source(clone, README, "b724481a663bfbeb1a63b9184705c8f28f676d7573607962a7db03d7bbc7129e"),
    ]
    xseng, nccom, steady, xchip = (load(clone, path) for path in (XSENG, NCCOM, STEADY, XCHIP))
    for name, doc in (("core-sendrecv-xseng.json", xseng), ("core-nccom.json", nccom), ("core-xchip.json", xchip)):
        if doc["clockGHz"] != CLOCK_GHZ:
            raise SystemExit(f"{name}: clock {doc['clockGHz']} GHz")
    budget = budgets(clone, steady)
    core_chart, core_masks = core_pairs_chart(xseng)
    chip_chart, chip_masks, large = chip_pairs_chart(nccom, steady, xchip, budget)
    dataset = {
        "test": "topology",
        "sources": sources,
        "run": {
            "instance": "trn3.48xlarge UltraServer, 4 nodes (NL32x2 Switched, Gen1 switch trays, two switch planes per rack)",
            "structure": "2 racks x 2 nodes x 8 trays x 2 chips x 8 NeuronCores = 512 NeuronCores",
            "software": (
                "Neuron SDK 2.33, NKI 0.7, runtime 2.35.30 (libnrt.so 2.35.30.0), "
                "driver aws-neuronx-2.31.7.0, GPSIMD firmware 1.25.36.0"
            ),
            "launch": "LNC=1 for the collectives (one rank per NeuronCore); LNC=2 NEFF for nisa.sendrecv",
            "clock": "1.2 GHz NeuronCore clock, a configured value: cycles = nanoseconds x 1.2",
            "dates": "2026-11-11 to 2026-11-13",
        },
        "method": (
            "Every value is keyed by the XOR mask of its two endpoints (NeuronCore id = 128 * node + 8 * chip + "
            "core): one measurement per mask, shown on every pair with that mask. Chart core-pairs (inside a "
            "chip, by core_mask): nisa.sendrecv between logical NC0 and NCb of one chip, reached through an "
            "LD_PRELOAD core-map shim. latency_cycles is the slope of profiled device time against the length "
            "of a chain of 512 B exchanges; bandwidth_gbps is GB/s per core pair, per direction, at 2 MiB per "
            "exchange (latency-bound, not a link rate). Series dma is the default DMA engine; series gpsimd is "
            "the GPSIMD engine, which only works inside an SEngine and stops at 128 KiB. Chart chip-pairs "
            "(between chips, by chip_mask, one series per node_mask): HBM all_gather between the same core "
            "index of two chips. latency_cycles is the median time of one 512 B operation reported by "
            "nccom-test (50 operations after 10 warm-up operations), averaged over the launches listed in "
            "latency_launches; bandwidth_gbps is GB/s per chip, one direction, with all 8 core pairs of the "
            "chip pair sending 64 MiB each. chain_latency_cycles is the other 512 B clock, a dependent chain "
            "under the profiler, measured inside node 0 only. Table classes groups the masks into 12 pair "
            "classes with the median and range over their masks. Table cross-chip-core-pairs holds the "
            "pairs with different core indices on two chips of node 0. latency_ns is latency_cycles / 1.2 "
            "and budget_share_pct is bandwidth_gbps as a share of budget_gbps."
        ),
        "limitations": [
            "Class measurement: each value was measured on one or two placements per XOR mask and is shown on "
            "every pair with that mask. Per-link and per-chip spread was not measured.",
            "The two latency clocks are different experiments (a profiled dependent chain inside a chip, one "
            "independent nccom-test operation between chips) and the two bandwidth definitions differ (per "
            "core pair at 2 MiB, per chip at 64 MiB per core). Values of one cannot be compared with or "
            "converted into the other.",
            "chain-steady.json was entered by hand upstream; the raw captures behind 385, 245, 112, 149, 100 "
            "and 499 GB/s are not in the repository. 112 GB/s was measured on chip mask 3 and entered for all "
            "seven odd in-node masks; 149 GB/s was measured on chip masks 0 and 2 and entered for all eight "
            "even masks of node mask 1; 149 and 100 GB/s come from unchecked 500-operation runs.",
            "The public core-sendrecv-xseng.json differs from the core-to-core figure in the SemiAnalysis "
            "article by up to 0.47%: the article was drawn from a newer run that is not published. This "
            "dataset holds the public file.",
            "The article's Trainium3n (single switch plane) node heatmap has no public data and is not "
            "included; every value here is from the two-plane trn3.48xlarge.",
            "The eight diagonal core pairs of a chip have no direct link and fail for every stock collective; "
            "their values exist only because of the core-map shim. Routes depend on the SDK version.",
            "Link budgets (512, 512 and 128 GB/s per chip) are design values quoted from an earlier "
            "SemiAnalysis article, not measurements.",
            "EFA classes describe what the stock runtime does for 2-rank groups, not a property of the wires.",
            "Rack membership and node numbering come from the driver source; tray order, chip side, SEngine "
            "positions and the cable port are unknown, so every drawn position is schematic.",
            "Between chips, values are for equal core indices; different core indices were measured only for "
            "chip masks 1, 2 and 3 of node 0 on the profiler clock, and many of those pairings do not run.",
        ],
        "charts": [core_chart, chip_chart],
        "tables": [classes_table(core_masks, chip_masks, large, budget), cross_index_table(xchip)],
        "extras": {
            "structure": structure(clone),
            "clock_ghz": CLOCK_GHZ,
            "sizes": {
                "latency_bytes": SMALL,
                "core_bandwidth_bytes": CORE_LARGE,
                "chip_bandwidth_bytes_per_core": large,
                "chip_bandwidth_core_pairs": CORES,
            },
            "link_budget": {
                **budget,
                "source": "SemiAnalysis Trainium3 article, quoted in README.md:95-97; design values, not measured",
            },
            "tray_and_plane_at_once_gbps": steady["bothLinksGbps"],
            # Colour ranges of the upstream heatmaps: c2c/figure_xseng.py:127 and c2c/figure_scale.py:168.
            "heatmap_scales": {
                "core_latency_cycles": [500, 9500],
                "chip_latency_cycles": [3500, 7000],
                "chip_bandwidth_gbps": [0, 512],
            },
        },
    }
    print(write_dataset("topology", dataset))


if __name__ == "__main__":
    main()
