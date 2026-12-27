"""Build the Rubin tensor-core power-throttling timelines from one run of the keep-busy MMA loop.

    python3 -I packages/app/scripts/ubenchx-rubin/power_throttling.py <run>

Reads <run>/037_runs.csv, 037_phases.csv, 037_onset_10ms.csv.gz and 037_timeseries_100ms.csv.gz,
and writes one line per element format: TFLOP/s per GPU against the time since the load started.

The rows are the block the run's own headline uses: all four GPUs of the tray loaded at once,
every one of the 212 SMs of each running the tcgen05.mma loop on random operands for 180 s.

  * A point is the mean over the four GPUs of the throughput in one window, with the lowest and
    the highest GPU beside it. Its time is the END of its window, so every time is above zero
    and the first point is the first 10 ms of the load.
  * The window is 10 ms in the first second (the in-kernel windows of the onset file), 100 ms up
    to 10 s, and 1 s from there to 180 s (both from the 100 ms file; a 1 s window is the mean of
    its 100 ms windows). The widths keep the points apart on a log time axis. The page draws
    the points up to 10 s; the rest are for the API.
  * A window in which a GPU's loop covers less than 98% of the time holds a relaunch of the
    kernel and reads low for that reason alone. The run's own figures leave such windows out,
    and so does this file: a window is kept only when all four GPUs cover it.
  * `sustained` is the run's own number, not a mean of the plotted points: the mean over the
    four GPUs of each GPU's last 60 s of load, with the lowest and the highest GPU, and the
    mean SM clock and board power of the same window.

Values are rounded to 0.1 TFLOP/s, 1 MHz and 1 W. Python 3.9+, standard library only.
"""
import argparse
import collections
import csv
import datetime
import gzip
import json
import pathlib

OUT = (
    pathlib.Path(__file__).resolve().parents[2]
    / "src/components/ubenchx/rubin/power-throttling/data.json"
)
COLUMNS = ("t", "mean", "min", "max")
# The run's name for each element format and K, in the order of its tables, and the page's key.
FORMATS = {
    "tf32": "tf32",
    "bf16": "bf16",
    "fp16": "fp16",
    "fp8_k32": "fp8-k32",
    "fp6_k32": "fp6-k32",
    "fp8_k64": "fp8-k64",
    "mxfp8_k64": "mxfp8-k64",
    "nvfp4_k64": "nvfp4-k64",
    "nvfp4_k128": "nvfp4-k128",
    "mxfp4_k128": "mxfp4-k128",
}
# All four GPUs loaded at once, the full chip, random operands, the standard loop.
BLOCK = {"block": "B", "scope": "full", "data": "rand", "variant": "std", "n_gpus_loaded": "4"}
GPUS = 4
SMS = 212
LOAD_S = 180
SUSTAINED_S = 60
# The nominal SM clock: the dense roofline of a GPU is 212 SMs x 512 x K x this.
SM_CLOCK_MHZ = 2424
# The power limit of one GPU, in watts of board power. The run's summary states it; the CSVs do not.
BOARD_POWER_LIMIT_W = 2300
# A window counts for a GPU when its loop covers more than this share of it.
COVERAGE = 0.98
# (until, width) in seconds: the window width up to each time.
WINDOWS = ((1, 0.01), (10, 0.1), (LOAD_S, 1))


def rows(path: pathlib.Path):
    """The rows of the block. The phases file names its GPUs another way, so it has no such column."""
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", newline="") as handle:
        for row in csv.DictReader(handle):
            if all(row.get(key, value) == value for key, value in BLOCK.items()):
                yield row


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("run", type=pathlib.Path, help="the folder of the run's CSV files")
    args = parser.parse_args()

    runs = collections.defaultdict(list)
    for row in rows(args.run / "037_runs.csv"):
        if row["status"] != "ok" or row["kernel_status"] != "ok" or int(row["sms"]) != SMS:
            raise SystemExit(f"unexpected run {row['name']}")
        if float(row["load_s"]) != LOAD_S:
            raise SystemExit(f"{row['name']} is not a {LOAD_S} s load")
        runs[row["dtype"]].append(row)
    if set(runs) != set(FORMATS) or any(len(group) != GPUS for group in runs.values()):
        raise SystemExit("expected every format on all four GPUs")

    # values[format][gpu][window index] for each of the three widths, in units of that width.
    fine = collections.defaultdict(lambda: collections.defaultdict(dict))
    for row in rows(args.run / "037_onset_10ms.csv.gz"):
        if float(row["cov"]) > COVERAGE:
            fine[row["dtype"]][row["gpu"]][round(float(row["t_s"]) * 100)] = float(row["tflops"])
    tenth = collections.defaultdict(lambda: collections.defaultdict(dict))
    for row in rows(args.run / "037_timeseries_100ms.csv.gz"):
        if row["partial"] == "False":
            tenth[row["dtype"]][row["gpu"]][round(float(row["t_s"]) * 10)] = float(row["tflops"])

    def window(fmt: str, start: float, width: float):
        """The four GPUs' throughput in one window, or None when a GPU does not cover it."""
        values = []
        for gpu in map(str, range(GPUS)):
            if width == 0.01:
                value = fine[fmt][gpu].get(round(start * 100))
            elif width == 0.1:
                value = tenth[fmt][gpu].get(round(start * 10))
            else:
                parts = [
                    tenth[fmt][gpu][index]
                    for index in range(round(start * 10), round((start + width) * 10))
                    if index in tenth[fmt][gpu]
                ]
                value = sum(parts) / len(parts) if parts else None
            if value is None:
                return None
            values.append(value)
        return values

    series = {}
    for fmt, key in FORMATS.items():
        points = []
        start = 0.0
        for until, width in WINDOWS:
            while start < until - 1e-9:
                values = window(fmt, start, width)
                end = round(start + width, 2)
                if values is not None:
                    points.append([
                        int(end) if end == int(end) else end,
                        round(sum(values) / GPUS, 1),
                        round(min(values), 1),
                        round(max(values), 1),
                    ])
                start = end
        group = runs[fmt]
        steady = [float(row["tflops_steady"]) for row in group]
        sustained = sum(steady) / GPUS
        # The plotted points of the last 60 s must agree with the run's own sustained number.
        tail = [mean for end, mean, _, _ in points if end > LOAD_S - SUSTAINED_S]
        if abs(sum(tail) / len(tail) / sustained - 1) > 1e-3:
            raise SystemExit(f"{fmt}: the plotted tail does not reproduce the sustained mean")
        series[key] = {
            "k": int(group[0]["k"]),
            "sustained": {
                "tflops": round(sustained, 1),
                "min": round(min(steady), 1),
                "max": round(max(steady), 1),
                "smClockMhz": round(
                    sum(float(row["clock_kernel_steady_mhz"]) for row in group) / GPUS
                ),
                "boardPowerW": round(sum(float(row["power_steady_w"]) for row in group) / GPUS),
            },
            "points": points,
        }
        print(
            f"{key:11s} K {series[key]['k']:3d}  {len(points)} points  first {points[0][1]:8.1f}  "
            f"sustained {sustained:8.1f} ({min(steady):.1f}..{max(steady):.1f})  "
            f"plotted tail {sum(tail) / len(tail):8.1f}"
        )

    started = min(
        int(row["t_start_ns"]) for row in rows(args.run / "037_phases.csv") if row["phase"] == "load"
    )
    data = {
        "date": datetime.datetime.fromtimestamp(started / 1e9, datetime.timezone.utc).date().isoformat(),
        "smClockMhz": SM_CLOCK_MHZ,
        "sms": SMS,
        "gpus": GPUS,
        "boardPowerLimitW": BOARD_POWER_LIMIT_W,
        "loadSeconds": LOAD_S,
        "sustainedSeconds": SUSTAINED_S,
        "windows": [list(entry) for entry in WINDOWS],
        "columns": list(COLUMNS),
        "series": series,
    }
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(f"{OUT}: {sum(len(entry['points']) for entry in series.values())} points, {OUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
