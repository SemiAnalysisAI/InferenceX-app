"""Build the Rubin SM-to-SM latency data from one GPU folder of an l2_distance_isolated run.

    python3 -I packages/app/scripts/ubenchx-rubin/sm_l2_latency.py <run>/gpu0

Reads distance.csv (mean_abs_diff, one row per pair of SMs) and meta.json. Rows and columns are ordered
by die, GPC and SM id. Values are rounded to 0.1 SM clock cycles. Python 3.10+, standard library only.
"""
import csv
import json
import pathlib
import sys

OUT = pathlib.Path(__file__).resolve().parents[2] / "src/components/ubenchx/rubin/sm-l2-latency/data.json"


def main(folder: pathlib.Path) -> None:
    meta = json.loads((folder / "meta.json").read_text())
    info: dict[int, tuple[int, int]] = {}
    value: dict[tuple[int, int], float] = {}
    with (folder / "distance.csv").open(newline="") as handle:
        for row in csv.DictReader(handle):
            a, b = int(row["sm_a"]), int(row["sm_b"])
            info[a] = (int(row["ld_a"]), int(row["gpc_a"]))
            info[b] = (int(row["ld_b"]), int(row["gpc_b"]))
            value[a, b] = float(row["mean_abs_diff"])
    sms = sorted(info, key=lambda sm: (*info[sm], sm))
    n = len(sms)
    if n != meta["n_sm"] or meta["integrity_failures"]:
        raise SystemExit("incomplete or failed run")

    def at(a: int, b: int) -> float:
        if a == b:
            return 0.0
        found = value.get((a, b), value.get((b, a)))
        if found is None:
            raise SystemExit(f"no value for SMs {a} and {b}")
        return round(found, 1)

    data = {
        "date": meta["utc_start"][:10],
        "smClockMhz": round(meta["mhz_ref"]),
        "sms": [[sm, info[sm][1], info[sm][0]] for sm in sms],
        "matrix": [[at(a, b) for b in sms] for a in sms],
    }
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(f"{n} SMs, die 0: {sum(info[s][0] == 0 for s in sms)}, {OUT.stat().st_size} bytes")


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))
