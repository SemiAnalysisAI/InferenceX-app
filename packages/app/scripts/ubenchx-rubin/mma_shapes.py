"""Build the Rubin tcgen05.mma shape sweep from the dense and the sparse run.

    python3 -I packages/app/scripts/ubenchx-rubin/mma_shapes.py <dense-run> --sparse <sparse-run>

Reads <dense-run>/summary.csv.gz (one row per configuration of the dense sweep) and
<sparse-run>/mma/thr.csv (the sparse NVFP4 throughput rows), and writes one point per measured
shape: FLOPs per cycle per SM against N.

The dense rows are selected exactly as the repository's plot_053.py selects them for its
throughput figures, so the page and those figures draw the same measurements:

  * status ok, reportable, tier A or Ap, the plain form of the instruction (dense, full issue,
    no wait, multicast commit, no collector, same accumulator, no walk, no extra option, no
    idesc xor, pattern data);
  * 1,024 MMAs per commit, the depth at which the rate saturates;
  * every (cta_group, M, K, A source) the sweep ran, and every N of each.

The sparse rows are the plain configuration of the sparse run (no collector, no refresh) at the
same depth, and the value of a shape is the median of its launches.

FLOPs per cycle per SM is 2 x M x N x K / cycles per MMA, divided by the SMs of the cluster
(cta_group), the same arithmetic the two experiments use. For sparse rows K is the logical K, so
the FLOPs are dense-equivalent, as NVIDIA counts them. Values are rounded to 0.1.

Python 3.10+, standard library only.
"""
import argparse
import collections
import csv
import gzip
import json
import pathlib
import statistics

OUT = pathlib.Path(__file__).resolve().parents[2] / "src/components/ubenchx/rubin/mma-shapes/data.json"
COLUMNS = ("n", "flopPerCycleSm", "cycPerMma")
# The four element formats of the request, as the dense sweep names them, and the key the page
# uses for each. MXFP8 and NVFP4 carry their scale factors; the kind is written in the page.
DENSE_FORMATS = {"BF16": "bf16", "E4M3": "fp8", "MXFP8": "mxfp8", "NVFP4": "nvfp4"}
# The sparse NVFP4 shapes of the other run: the name holds the logical K.
SPARSE_NAMES = {"nvf4_s128": 128, "nvf4_s192": 192}
SOURCE = {"T": "tmem", "S": "smem", "ts": "tmem", "ss": "smem"}
# One row of the dense sweep is the plain form of the instruction at the saturating depth.
PLAIN = {
    "status": "ok",
    "reportable": "1",
    "form": "d",
    "issue": "full",
    "wait": "0",
    "commit": "mc",
    "coll": "none",
    "acc": "same",
    "walk": "none",
    "extra": "none",
    "data": "pat",
    "depth": "1024",
}
DEPTH = "1024"


def flops_per_cycle_sm(m: int, n: int, k: int, cta_group: int, cycles: float) -> float:
    """2 x M x N x K FLOPs of one MMA, over its cycles and over the SMs of its cluster."""
    return 2.0 * m * n * k / cycles / cta_group


def dense_series(run: pathlib.Path) -> dict[tuple, list[tuple[int, float, float]]]:
    points: dict[tuple, list[tuple[int, float, float]]] = collections.defaultdict(list)
    with gzip.open(run / "summary.csv.gz", "rt", newline="") as handle:
        for row in csv.DictReader(handle):
            if any(row[key] != value for key, value in PLAIN.items()):
                continue
            if (row.get("idesc_xor") or "") != "" or row["tier"] not in ("A", "Ap"):
                continue
            fmt = DENSE_FORMATS.get(row["fmt"])
            if fmt is None:
                continue
            m, n, k, cg = (int(row[key]) for key in ("M", "N", "K", "cg"))
            cycles = float(row["cyc_per_mma_median"])
            key = (fmt, k, cg, m, SOURCE[row["src"]])
            points[key].append((n, flops_per_cycle_sm(m, n, k, cg, cycles), cycles))
    if not points:
        raise SystemExit(f"no plain dense rows at depth {DEPTH} under {run}")
    return points


def sparse_series(run: pathlib.Path) -> dict[tuple, list[tuple[int, float, float]]]:
    """The median launch of each sparse shape: the rows repeat over GPUs, reps and scale modes."""
    cycles: dict[tuple, list[float]] = collections.defaultdict(list)
    with open(run / "mma" / "thr.csv", newline="") as handle:
        for row in csv.DictReader(handle):
            k = SPARSE_NAMES.get(row["name"])
            if k is None or row["depth"] != DEPTH or row["verify"] != "PASS":
                continue
            if row["col"] != "0" or row["refresh"] != "none":
                continue
            key = ("nvfp4-sparse", k, int(row["cta"]), int(row["M"]), SOURCE[row["src"]])
            cycles[(key, int(row["N"]))].append(float(row["cyc_per_mma"]))
    if not cycles:
        raise SystemExit(f"no plain sparse rows at depth {DEPTH} under {run}")
    points: dict[tuple, list[tuple[int, float, float]]] = collections.defaultdict(list)
    for (key, n), values in cycles.items():
        median = statistics.median(values)
        _, k, cg, m, _ = key
        points[key].append((n, flops_per_cycle_sm(m, n, k, cg, median), median))
    return points


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("run", type=pathlib.Path, help="the dense sweep run folder")
    parser.add_argument("--sparse", type=pathlib.Path, required=True, help="the sparse run folder")
    args = parser.parse_args()

    points = dense_series(args.run) | sparse_series(args.sparse)
    series = []
    for (fmt, k, cta_group, m, source), values in points.items():
        series.append({
            "format": fmt,
            "k": k,
            "ctaGroup": cta_group,
            "m": m,
            "source": source,
            "points": [
                [n, round(flops, 1), round(cycles, 4)] for n, flops, cycles in sorted(values)
            ],
        })
    series.sort(key=lambda entry: (entry["format"], entry["k"], entry["ctaGroup"], entry["m"], entry["source"]))
    data = {
        "date": "2026-12-19",
        "smClockMhz": 2424,
        "sms": 212,
        "depth": int(DEPTH),
        "columns": list(COLUMNS),
        "series": series,
    }
    OUT.write_text(json.dumps(data, indent=2) + "\n")
    print(f"{OUT}: {len(series)} series, {sum(len(s['points']) for s in series)} points")


if __name__ == "__main__":
    main()
