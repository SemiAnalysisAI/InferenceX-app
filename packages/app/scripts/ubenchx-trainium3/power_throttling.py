"""Builds the Trainium3 power-throttling datasets (full-chip TensorE utilization and throttle level).

    python3 packages/app/scripts/ubenchx-trainium3/power_throttling.py /path/to/InferenceX
    bun run fmt:fix

Writes two files under src/components/ubenchx/trainium3/power-throttling/:
  data.json       the sixteen-run summary (one bar per run) and the profiler probe of each run
  timelines.json  every sysfs sample of the sixteen runs, loaded by the page on demand

Sixteen runs: four kernels x one NeuronCore alone (`solo`) and eight together (`chip`) x two TensorE
clocks. The run selection is the plot_mfu.py command of its docstring (plot_mfu.py:3-5): bf16,
fp8 double_row and MXFP8 from the main result set (`as_found` at 2.4 GHz), MXFP4 from the `_mxfp4`
set (`2.4ghz_tpb_1.2ghz_soc`), and `2.0ghz_tpb_1.2ghz_soc` from both.

Reduction, all on columns parse.py already wrote to `_throttle.csv.gz` (parse.py:150-157):
  sweep            the sampler reads sysfs cores 0..7 one after another (sample_throttle.py:37-41),
                   so eight consecutive rows are one sweep; a sweep belongs to a phase when all
                   eight rows carry it.
  eight NeuronCores  x = t of the sweep's first row - t of the first chip sweep, and that first
                   sweep is left out because its interval straddles the start
                                                                            plot_mfu.py:45-47
                   duty, level_255 per sweep = mean over the eight cores of mm_duty, mean_255
                                                                            plot_mfu.py:47
                   bar = mean of those over sweeps with 90 <= x < window_s  plot_mfu.py:31, 48, 92-94
  one NeuronCore   the running core is sysfs core 4 = runtime core 0 (README.md:481-482); x = t of
                   its own row (seconds since the solo run started, parse.py:214)
                   bar = mean of its mm_duty, mean_255 over 3 <= t <= window_s
                                                                            parse.py:163-177
  te_clock_ghz     mean of te_clock_ghz over every row of the phase         plot_mfu.py:49
  host_tflops      sum over the runtime cores of `_cores.csv` TFLOPS        report.py:52-57
Percentages, the 2.4 GHz scale and the TensorE peak are derived in result.ts and timelines.ts.
"""

import csv
import gzip
import json
import math
import re
import statistics
import sys
from pathlib import Path

from common import APP_DATA_ROOT, check_clone, read_csv, source, write_dataset

TEST = "power-throttling"
RESULTS = "ubenchX/full_chip_matmul/results"
PREFIX = f"{RESULTS}/trn3n_48xlarge_rev2_2026-11-24_full_chip"
SHA256 = {
    "_cores.csv": "c7a32e4642e3a8e7c4df6a38baf341966257fbc259e257d06a7a60d3ca59bd07",
    "_probes.csv": "20c263968693ea0cc4ec4d4a817e4af20f56a5d5ad02bbe9042503c8c2369c84",
    "_throttle.csv.gz": "b0b6040840a196ddec3d3054d048379ec5b32e7cb9148d6a83ed8ca97bdd623f",
    "_mxfp4_cores.csv": "4b0df7c23a1f4f78da155c82ef97ba696e654df111f58505f59d17ce5ec0f435",
    "_mxfp4_probes.csv": "30de5233da9eccc94c64b36964fd363bf3b77f171eeab9a84511838d3ecd5d8c",
    "_mxfp4_throttle.csv.gz": "952558b0a8e2184aea35ad4aa5a8b24136abead1f6ec82ca6f327731decad5e5",
}

# (precision, upstream kernel, result-set suffix, profile at 2.4 GHz, profile at 2.0 GHz); plot_mfu.py:3-5
KERNELS = [
    ("bf16", "mm_bf16", "", "as_found", "2.0ghz_tpb_1.2ghz_soc"),
    ("fp8-double-row", "mm_fp8dr", "", "as_found", "2.0ghz_tpb_1.2ghz_soc"),
    ("mxfp8", "mm_mx", "", "as_found", "2.0ghz_tpb_1.2ghz_soc"),
    ("mxfp4", "mm_mxfp4", "_mxfp4", "2.4ghz_tpb_1.2ghz_soc", "2.0ghz_tpb_1.2ghz_soc"),
]
CLOCKS = ("2400mhz", "2000mhz")
SCOPES = ("one-neuroncore", "eight-neuroncores")
PHASE = {"one-neuroncore": "solo", "eight-neuroncores": "chip"}
DIMENSIONS = [
    {"key": "precision", "values": [kernel[0] for kernel in KERNELS]},
    {"key": "scope", "values": list(SCOPES)},
    {"key": "clock", "values": list(CLOCKS)},
]

REFERENCE_CLOCK_GHZ = 2.4  # plot_mfu.py --ref-clock-ghz 2.4 (README.md:318)
STEADY_FROM_S = 90  # plot_mfu.py:31
SOLO_FROM_S = 3  # parse.py:167
FULL_RATE_LEVEL = 255  # sample_throttle.py reads ham_throttle levels out of 255 (README.md:350-351)
SYSFS_CORES = 8
RUNTIME_TO_SYSFS_CORE = [4, 5, 6, 7, 2, 3, 0, 1]  # README.md:481-482
SOURCE_RE = re.compile(r"(\w+) (\d+)-(\d+)/(\d+) ([\d.]+)% x(\d+)")  # parse.py:112


def number(text: str) -> int | float:
    """The CSV's own decimal text as a JSON number: integers stay integers, nothing is re-rounded."""
    return int(text) if re.fullmatch(r"-?\d+", text) else float(text)


def read_gzip_csv(clone: Path, path: str) -> list[dict]:
    # The `unparsed` column holds quoted cells with newlines, so this needs a real CSV parser.
    with gzip.open(clone / path, "rt", newline="") as handle:
        return list(csv.DictReader(handle))


def run_key(precision: str, scope: str, clock: str) -> str:
    return f"{precision}_{scope}_{clock}"


def phase_sweeps(samples: list[dict], profile: str, kernel: str, phase: str) -> list[list[dict]]:
    """The sweeps of one run that lie wholly inside a phase, in sampler order."""
    rows = [row for row in samples if row["profile"] == profile and row["kernel"] == kernel]
    if len(rows) % SYSFS_CORES:
        raise SystemExit(f"{profile}/{kernel}: {len(rows)} samples are not whole sweeps")
    sweeps = [rows[index : index + SYSFS_CORES] for index in range(0, len(rows), SYSFS_CORES)]
    for sweep in sweeps:
        if [row["sysfs_core"] for row in sweep] != [str(core) for core in range(SYSFS_CORES)]:
            raise SystemExit(f"{profile}/{kernel}: a sweep is not sysfs cores 0..7")
    inside = [sweep for sweep in sweeps if all(row["phase"] == phase for row in sweep)]
    for sweep in inside:
        for row in sweep:
            if row["entries"] != "1" or row["unparsed"] or not row["mm_duty"]:
                raise SystemExit(f"{profile}/{kernel}/{phase}: an unparsed sample at t={row['t']}")
            if row["attribution"] != "Source attribution unavailable":
                raise SystemExit(f"{profile}/{kernel}/{phase}: sysfs attribution {row['attribution']!r}")
    return inside


def timeline_row(time_s: float, sweep: list[dict], active: list[int]) -> list:
    """One sweep: the mean over the running cores (plot_mfu.py:47), then each runtime core's sample."""
    running = [sweep[RUNTIME_TO_SYSFS_CORE[core]] for core in active]
    if len(running) == 1:
        duty, level = number(running[0]["mm_duty"]), number(running[0]["mean_255"])
    else:
        duty = statistics.fmean(float(row["mm_duty"]) for row in running)
        level = statistics.fmean(float(row["mean_255"]) for row in running)
    cells = [time_s, duty, level]
    for core in range(SYSFS_CORES):
        row = sweep[RUNTIME_TO_SYSFS_CORE[core]]
        cells += [number(row["mm_duty"]), number(row["mean_255"]), number(row["cntr_TFLOPS"])]
    return cells


def reduce_run(samples: list[dict], cores: list[dict], profile: str, kernel: str, scope: str) -> dict:
    phase = PHASE[scope]
    sweeps = phase_sweeps(samples, profile, kernel, phase)
    core_rows = [
        row for row in cores if row["profile"] == profile and row["kernel"] == kernel and row["phase"] == phase
    ]
    window_s = number(core_rows[0]["window_s"])
    te_clock_ghz = statistics.fmean(float(row["te_clock_ghz"]) for sweep in sweeps for row in sweep)
    if scope == "eight-neuroncores":
        if [int(row["core"]) for row in core_rows] != list(range(SYSFS_CORES)):
            raise SystemExit(f"{profile}/{kernel}: chip run without runtime cores 0..7")
        active = list(range(SYSFS_CORES))
        origin = float(sweeps[0][0]["t"])
        # The first sweep's interval straddles the start and is left out (plot_mfu.py:45-47).
        timeline = [
            timeline_row(round(float(sweep[0]["t"]) - origin, 3), sweep, active) for sweep in sweeps[1:]
        ]
        window_from = STEADY_FROM_S
        steady = [row for row in timeline if STEADY_FROM_S <= row[0] < window_s]
        duty = statistics.fmean(row[1] for row in steady)
        level = statistics.fmean(row[2] for row in steady)
        samples_used = len(steady)
    else:
        if [int(row["core"]) for row in core_rows] != [0]:
            raise SystemExit(f"{profile}/{kernel}: solo run is not runtime core 0")
        active = [0]
        solo_core = RUNTIME_TO_SYSFS_CORE[0]
        for core in range(SYSFS_CORES):
            busy = any(float(sweep[core]["mm_duty"]) > 0.01 for sweep in sweeps)
            if busy != (core == solo_core):
                raise SystemExit(f"{profile}/{kernel}: sysfs core {core} busy={busy} in the solo run")
        # parse.py:167 selects by each row's own time, so a one-NeuronCore sweep is timed by the
        # running core's read, at most 2 ms after the sweep's first.
        timeline = [timeline_row(number(sweep[solo_core]["t"]), sweep, active) for sweep in sweeps]
        window_from = SOLO_FROM_S
        steady = [
            sweep[solo_core] for sweep in sweeps if SOLO_FROM_S <= float(sweep[solo_core]["t"]) <= window_s
        ]
        duty = statistics.fmean(float(row["mm_duty"]) for row in steady)
        level = statistics.fmean(float(row["mean_255"]) for row in steady)
        samples_used = len(steady)
    first = core_rows[0]
    return {
        "timeline": timeline,
        "summary": {
            "kernel": kernel,
            "profile": profile,
            "k": int(first["K"]),
            "m": int(first["M"]),
            "n": int(first["N"]),
            "neuroncores": len(core_rows),
            "duty": duty,
            "level_255": level,
            "samples": samples_used,
            "window_from_s": window_from,
            "window_to_s": window_s,
            "run_s": number(first["run_s"]),
            "te_clock_ghz": te_clock_ghz,
            "host_tflops": math.fsum(float(row["TFLOPS"]) for row in core_rows),
        },
    }


def probe_rows(probes: list[dict], profile: str, kernel: str, scope: str, key: str) -> tuple[list, list[list]]:
    matches = [
        row
        for row in probes
        if row["profile"] == profile and row["kernel"] == kernel and row["phase"] == PHASE[scope]
    ]
    if len(matches) != 1:
        raise SystemExit(f"{key}: {len(matches)} probes")
    probe = matches[0]
    if int(probe["core"]) != 0 or int(probe["neuroncore_idx"]) != RUNTIME_TO_SYSFS_CORE[0]:
        raise SystemExit(f"{key}: the probe is not on runtime core 0")
    parts = probe["throttle_sources"].split("; ")
    sources = [SOURCE_RE.fullmatch(part) for part in parts]
    if not all(sources):
        raise SystemExit(f"{key}: cannot read {probe['throttle_sources']!r}")
    summary = [
        key,
        int(probe["core"]),
        int(probe["neuroncore_idx"]),
        number(probe["t_s"]),
        number(probe["exec_ms"]),
        number(probe["throttle_mean"]),
        number(probe["throttle_first"]),
        number(probe["throttle_last"]),
        probe["throttle_sources"],
    ]
    detail = [
        [key, match[1], int(match[2]), int(match[3]), int(match[4]), number(match[5]), int(match[6])]
        for match in sources
    ]
    return summary, detail


RUN = {
    "instance": "trn3n.48xlarge",
    "silicon": "Trainium3 revision v2",
    "device": "chip 0 of one node; runtime core 0 (sysfs neuron_core 4) for the one-NeuronCore runs",
    "logical_neuroncore_config": "LNC=1",
    "kernels": (
        "NKI matmul with a fixed stationary tile, M = 128, N = 512: bf16 (K = 128), fp8 double_row "
        "(K = 256), MXFP8 and MXFP4 (K = 512); 8,192 matmuls per loop iteration, 128 iterations per execution"
    ),
    "runs": "one NeuronCore for 60 s, then eight NeuronCores for 180 s; sysfs sampled every 0.5 s",
    "profiles": (
        "2400mhz: the node as found (TensorE clock measured at 2.4 GHz) for bf16, fp8 double_row and "
        "MXFP8, and 2.4ghz_tpb_1.2ghz_soc set explicitly for MXFP4 in a separate session; "
        "2000mhz: 2.0ghz_tpb_1.2ghz_soc"
    ),
    "software": "Neuron SDK 2.33, NKI 0.7 (trn3-ubench image); AWS performance_profile_tool",
    "date": "2026-11-24",
}

METHOD = (
    "Each NeuronCore runs one NKI kernel that streams matmuls in an on-device loop. A host process reads two "
    "sysfs records per core every 0.5 s: the driver's throttle level out of 255 (ham_throttle) and the TensorE "
    "counters (pe_cntrs). duty is the share of TensorE clock cycles that stream a matmul column, a ratio of two "
    "counter differences; 1 is the TensorE peak of 2 K M FLOPs in every clock cycle on every NeuronCore. "
    "level_255 is the throttle level the driver reports, the rate the chip allows; 255 is full rate. "
    "Eight NeuronCores: duty and level_255 are means over the eight cores, and the overview value is their mean "
    "over the samples from 90 s to the start of the profiler probe at 168 s. One NeuronCore: the running core's "
    "samples from 3 s to 48 s. te_clock_ghz is the TensorE clock measured from the same counters. host_tflops is "
    "FLOPs over the time inside nrt_execute for the whole window before the probe, summed over the cores. "
    "The probes table is one profiled execution of about 2 s on runtime core 0, started 12 s before the end of "
    "each run."
)

LIMITATIONS = [
    "The sysfs throttle record printed 'Source attribution unavailable' in every sample, so the level over a run "
    "carries no cause. The cause is known only from the profiler probe of about 2 s on runtime core 0 near the "
    "end of each run (tables probes and probe_sources); the source names are the profiler's and are read as "
    "activity, power and temperature by name.",
    "One chip of one node on one day. Upstream repeated the as-found runs on a second node, whose chip was "
    "throttled more in every mode; those runs are shorter and are not in this dataset.",
    "The 100% level is a model: 2 K M FLOPs in every TensorE clock cycle. The units of the pe_cntrs counters are "
    "inferred from the measurements, not documented by AWS.",
    "A running, unthrottled NeuronCore reads level 253 of 255 (99.2%), because the level drops to one half for "
    "about 20 us between loop iterations; an idle NeuronCore reads 128 (50.2%).",
    "The last 12 s of each run are disturbed by the probe: runtime core 0 pauses, the other cores speed up and "
    "the probed core's sysfs level stops updating. Overview values use only samples before the probe.",
    "The first sample of a one-NeuronCore run covers a partial interval, and for about 1.5 s after a start the "
    "driver's level still includes idle time.",
    "Three of the four 2.4 GHz runs are the node as found; its active profile could not be read, and the clock "
    "was measured at 2.4 GHz. MXFP4 was measured in a separate session with 2.4ghz_tpb_1.2ghz_soc set.",
    "Host-timed utilization over the whole window differs slightly from the counter-based values where the "
    "throttle was still settling (MXFP8: 68.7% and 84.3% against 68.6% and 84.5%).",
    "Power and temperature were not measured, results are not checked against a reference, and the host driver "
    "and firmware versions were not recorded.",
]

OVERVIEW_COLUMNS = [
    "precision_index",
    "precision",
    "run",
    "kernel",
    "profile",
    "k",
    "m",
    "n",
    "neuroncores",
    "duty",
    "level_255",
    "samples",
    "window_from_s",
    "window_to_s",
    "run_s",
    "te_clock_ghz",
    "host_tflops",
    "one_neuroncore_host_tflops",
]


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = {name: source(clone, f"{PREFIX}{name}", sha256) for name, sha256 in SHA256.items()}
    cores = {suffix: read_csv(clone, f"{PREFIX}{suffix}_cores.csv") for suffix in ("", "_mxfp4")}
    probes = {suffix: read_csv(clone, f"{PREFIX}{suffix}_probes.csv") for suffix in ("", "_mxfp4")}
    samples = {suffix: read_gzip_csv(clone, f"{PREFIX}{suffix}_throttle.csv.gz") for suffix in ("", "_mxfp4")}

    runs = {}
    probe_table, probe_source_table = [], []
    for clock_index, clock in enumerate(CLOCKS):
        for precision, kernel, suffix, *profiles in KERNELS:
            for scope in SCOPES:
                key = run_key(precision, scope, clock)
                profile = profiles[clock_index]
                runs[key] = reduce_run(samples[suffix], cores[suffix], profile, kernel, scope)
                summary, detail = probe_rows(probes[suffix], profile, kernel, scope, key)
                probe_table.append(summary)
                probe_source_table += detail

    overview_series, timeline_series = [], []
    for scope in SCOPES:
        for clock in CLOCKS:
            rows = []
            for index, (precision, *_rest) in enumerate(KERNELS):
                key = run_key(precision, scope, clock)
                summary = runs[key]["summary"]
                alone = runs[run_key(precision, "one-neuroncore", clock)]["summary"]["host_tflops"]
                values = {
                    **summary,
                    "precision_index": index,
                    "precision": precision,
                    "run": key,
                    "one_neuroncore_host_tflops": alone,
                }
                rows.append([values[column] for column in OVERVIEW_COLUMNS])
            overview_series.append(
                {"key": f"{scope}_{clock}", "dimensions": {"scope": scope, "clock": clock}, "rows": rows}
            )
    # Timeline series follow the order of the bars: precision, then clock, then scope.
    for precision, *_rest in KERNELS:
        for clock in CLOCKS:
            for scope in SCOPES:
                key = run_key(precision, scope, clock)
                timeline_series.append(
                    {
                        "key": key,
                        "dimensions": {"precision": precision, "scope": scope, "clock": clock},
                        "rows": runs[key]["timeline"],
                    }
                )

    dataset = {
        "test": TEST,
        "sources": list(sources.values()),
        "run": RUN,
        "method": METHOD,
        "limitations": LIMITATIONS,
        "charts": [
            {
                "id": "overview",
                "x": {"key": "precision_index", "unit": "", "scale": "linear"},
                "metrics": [
                    {"key": "duty", "unit": "fraction"},
                    {"key": "level_255", "unit": "of 255"},
                    {"key": "te_clock_ghz", "unit": "GHz"},
                    {"key": "host_tflops", "unit": "TFLOP/s"},
                ],
                "dimensions": DIMENSIONS[1:],
                "references": [
                    {
                        "key": "tensor_engine_peak",
                        "metric": "duty",
                        "value": 1,
                        "source": (
                            "TensorE peak: 2 K M FLOPs in every clock cycle on every NeuronCore "
                            "(modes.py:11-13); a model, not a measurement"
                        ),
                    },
                    {
                        "key": "full_rate",
                        "metric": "level_255",
                        "value": FULL_RATE_LEVEL,
                        "source": "sysfs ham_throttle level at full rate (README.md:350-351)",
                    },
                    {
                        "key": "reference_clock",
                        "metric": "te_clock_ghz",
                        "value": REFERENCE_CLOCK_GHZ,
                        "source": "the TensorE clock whose peak is 100% in the published figure (plot_mfu.py --ref-clock-ghz 2.4)",
                    },
                ],
                "columns": OVERVIEW_COLUMNS,
                "series": overview_series,
            }
        ],
        "tables": [
            {
                "id": "probes",
                "columns": [
                    "run",
                    "runtime_core",
                    "sysfs_core",
                    "start_s",
                    "duration_ms",
                    "level_mean",
                    "level_first_200ms",
                    "level_last_1s",
                    "sources",
                ],
                "rows": probe_table,
            },
            {
                "id": "probe_sources",
                "columns": ["run", "source", "k_min", "k_max", "n", "share_pct", "events"],
                "rows": probe_source_table,
            },
        ],
    }
    print(write_dataset(TEST, dataset))

    core_columns = [
        f"core_{core}_{field}" for core in range(SYSFS_CORES) for field in ("duty", "level_255", "tflops")
    ]
    timelines = {
        "test": TEST,
        "sources": [sources[name] for name in SHA256 if not name.endswith("_probes.csv")],
        "run": RUN,
        "method": (
            "Every sysfs sample of the sixteen runs, one row per 0.5 s sweep. time_s is seconds since the "
            "NeuronCores started (eight NeuronCores: since the first sweep of the run, which is left out). "
            "duty and level_255 are the mean over the running NeuronCores of that sweep; core_<c>_duty, "
            "core_<c>_level_255 and core_<c>_tflops are runtime core c's own sample (share of TensorE clock "
            "cycles that stream a matmul column, throttle level out of 255, counter-based TFLOP/s)."
        ),
        "limitations": LIMITATIONS,
        "charts": [
            {
                "id": "timeline",
                "x": {"key": "time_s", "unit": "s", "scale": "linear"},
                "metrics": [{"key": "duty", "unit": "fraction"}, {"key": "level_255", "unit": "of 255"}],
                "dimensions": DIMENSIONS,
                "references": [],
                "columns": ["time_s", "duty", "level_255", *core_columns],
                "series": timeline_series,
            }
        ],
    }
    target = APP_DATA_ROOT / TEST / "timelines.json"
    target.write_text(json.dumps(timelines, indent=2, ensure_ascii=False) + "\n")
    print(target)


if __name__ == "__main__":
    main()
