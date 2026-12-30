"""Build the Rubin pointer-chase latency sweep from one run of latency_sweep.

    python3 -I packages/app/scripts/ubenchx-rubin/latency_sweep.py <sweep-run> --remote <remote-run>

Reads <run>/gpu*/sweep.csv and timer.csv, and <remote>/gpu*/remote.csv for the one remote-L2 value.
Aggregates exactly as the repository's plot_sweep.py does, so the page and the figure agree:

  * stable accessor SMs only (accessor_supp == 0), and every row's end pointer must match;
  * the timer overhead (median of timer.csv) comes off every value;
  * a point is the mean of the per-hop mean over GPUs, repeats and the two accessor SMs;
  * the band is the median of the per-row p25 and p75 over the same rows;
  * `median` is the mean of the per-row median, which the plateau labels quote beside the mean.

Values are rounded to 0.1 SM clock cycles. Python 3.10+, standard library only.
"""
import argparse
import csv
import glob
import json
import pathlib
import statistics

OUT = pathlib.Path(__file__).resolve().parents[2] / "src/components/ubenchx/rubin/latency-sweep/data.json"
PLACEMENTS = ("own", "other", "default")
COLUMNS = ("bytes", "mean", "p25", "p75", "median")


def read(run: pathlib.Path, name: str) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    for path in sorted(glob.glob(str(run / "gpu*" / name))):
        with open(path, newline="") as handle:
            rows += list(csv.DictReader(handle))
    if not rows:
        raise SystemExit(f"no {name} under {run}")
    return rows


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("run", type=pathlib.Path)
    parser.add_argument("--remote", type=pathlib.Path, required=True)
    args = parser.parse_args()

    sweep = [row for row in read(args.run, "sweep.csv") if row["accessor_supp"] == "0"]
    if not all(row["end_ok"] == "1" for row in sweep):
        raise SystemExit("end pointer mismatch in sweep.csv")
    overhead = statistics.median(float(row["median"]) for row in read(args.run, "timer.csv"))
    mhz = statistics.median(float(row["sm_mhz"]) for row in sweep)

    groups: dict[tuple[str, int], list[dict[str, str]]] = {}
    repeats: dict[tuple[str, int, str, str], int] = {}
    for row in sweep:
        groups.setdefault((row["mem_rel"], int(row["bytes"])), []).append(row)
        key = (row["mem_rel"], int(row["bytes"]), row["accessor_smid"], row["gpu_index"])
        repeats[key] = repeats.get(key, 0) + 1
    sizes = sorted({int(row["bytes"]) for row in sweep})

    def point(placement: str, size: int) -> list[float]:
        rows = groups[placement, size]
        mean = sum(float(row["mean"]) for row in rows) / len(rows)
        return [
            size,
            round(mean - overhead, 1),
            round(statistics.median(float(row["p25"]) for row in rows) - overhead, 1),
            round(statistics.median(float(row["p75"]) for row in rows) - overhead, 1),
            round(sum(float(row["median"]) for row in rows) / len(rows) - overhead, 1),
        ]

    series = {
        placement: [point(placement, size) for size in sizes if (placement, size) in groups]
        for placement in PLACEMENTS
    }

    # The remote-L2 value is a separate test: an SM of the line's home die reads the list, then the
    # SM of the other die touches it for the first time. One value, not a curve.
    remote = [
        row
        for row in read(args.remote, "remote.csv")
        if row["accessor_supp"] == "0"
        and row["mem_rel"] == "other"
        and row["phase"] == "helper_warm"
        and int(row["bytes"]) <= 8 << 20
    ]
    if not remote:
        raise SystemExit("no helper_warm rows in remote.csv")

    data = {
        "date": min(row["utc"] for row in sweep)[:10],
        "smClockMhz": round(mhz),
        "timerOverheadCycles": round(overhead, 1),
        "gpus": len({row["gpu_index"] for row in sweep}),
        "repeats": max(repeats.values()),
        "accessorSms": len({row["accessor_smid"] for row in sweep}),
        # The caches of the part, not values this run measured: the L1 of one SM, the L2 of
        # one die, and both dies' L2. cudaDevAttrL2CacheSize reports 126 of those 128 MiB.
        "l1Bytes": 256 << 10,
        "l2DieBytes": 64 << 20,
        "l2Bytes": 128 << 20,
        "l2AttrBytes": 126 << 20,
        "columns": list(COLUMNS),
        "series": series,
        "remoteL2": {
            "cycles": round(statistics.median(float(row["median"]) for row in remote) - overhead, 1),
            "fromBytes": min(int(row["bytes"]) for row in remote),
            "toBytes": max(int(row["bytes"]) for row in remote),
            "samples": len(remote),
        },
    }
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(
        f"{len(sizes)} sizes, {data['gpus']} GPUs, overhead {overhead} cycles, "
        f"{mhz:.1f} MHz, {OUT.stat().st_size} bytes"
    )


if __name__ == "__main__":
    main()
