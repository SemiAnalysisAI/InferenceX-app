"""Builds the Trainium3 transcendental-functions dataset (softmax exp and activation functions).

    python3 packages/app/scripts/ubenchx-trainium3/transcendental_functions.py /path/to/InferenceX
    bun run fmt:fix

The reduction is the one of ubenchX/trn3_exp_bw at the pinned commit:
  rows            a CSV without src_dtype is fp32 input; keep pdim == 128      plot.py:39-41
  throughput      128 * median(elem_per_cycle) over the profiled executions of each
                  (kernel, fdim): input elements per cycle for all 128 lanes   plot.py:45, plot_act.py:29
  interval        median(II_cycles) over the same executions                   plot.py:47
  widths          512 / 256 / 128 elements per cycle, keyed by kernel          plot.py:28-29, plot_act.py:21
  linear fit      II_cycles = overhead + fdim * slope, least squares over the medians at
                  fdim >= 256 (>= 512 for the 2026-11-24 report)               report.py:42-52, 58
  agreement       the six act_* kernels: max / min - 1 of the throughput at each fdim, and their
                  mean, which is the single line upstream draws                plot_act.py:30-33
A CSV row is one profiled execution; parse.py:45-59 defines its columns.
"""

import statistics
import sys
from collections import defaultdict
from pathlib import Path

from common import check_clone, read_csv, source, write_dataset

RESULTS = "ubenchX/trn3_exp_bw/results"
RUN_A = f"{RESULTS}/trn3_48xlarge_rev2_2026-11-06_act.csv"
RUN_B = f"{RESULTS}/trn3n_48xlarge_rev2_2026-11-24_exp.csv"
LANES = 128  # plot.py:45
EXECUTIONS = 3  # the 4th, 8th and 12th of 12 (sweep.sh:14-15, run_point.py:90-91)
FDIMS = [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096]  # sweep.sh:9
ACTIVATIONS = ["silu", "sigmoid", "rsqrt", "softplus", "sqrt", "tanh"]  # plot_act.py:22

# kernel -> (function, engine, NKI call, source dtype, destination dtype)   kernels.py:155-167
KERNELS = {
    "exp_vector_softmax": ("softmax_exp", "vector", "nisa.exponential", "fp32", "bf16"),
    "exp_vector_softmax_bf16": ("softmax_exp", "vector", "nisa.exponential", "bf16", "bf16"),
    "exp_scalar_softmax": ("softmax_exp", "scalar", "nisa.activation(nl.exp)", "fp32", "bf16"),
    "act_silu": ("silu", "scalar", "nisa.activation(nl.silu)", "fp32", "bf16"),
    **{
        f"act_{name}": (name, "scalar", f"nisa.activation(nl.{name})", "fp32", "fp32")
        for name in ACTIVATIONS[1:]
    },
}
OPCODES = {"vector": ("Vector", "EXPONENTIAL"), "scalar": ("Scalar", "ACTIVATE")}
DTYPE_BYTES = {"fp32": 4, "bf16": 2}  # kernels.py:153

# (engine, source dtype) -> data-path width in elements per cycle           plot.py:28-29
WIDTHS = {
    ("vector", "bf16"): (
        "vector_bf16_width",
        512,
        "Model, not a measurement: VectorE bf16 data-path width, taken as the same 1,024 bytes per "
        "cycle as 256 fp32 elements (4 elements per lane per cycle x 128 lanes)",
    ),
    ("vector", "fp32"): (
        "vector_fp32_width",
        256,
        "Model, not a measurement: VectorE fp32 data-path width from the Trainium3 architecture "
        "guide (2 elements per lane per cycle x 128 lanes)",
    ),
    ("scalar", "fp32"): (
        "scalar_fp32_width",
        128,
        "Model, not a measurement: ScalarE fp32 data-path width from the Trainium3 architecture "
        "guide (1 element per lane per cycle x 128 lanes)",
    ),
}

X_AXIS = {"key": "fdim", "unit": "elements per partition", "scale": "log"}
METRICS = [
    {"key": "throughput_elements_per_cycle", "unit": "elements/cycle"},
    {"key": "interval_cycles", "unit": "cycles"},
]
COLUMNS = [
    "fdim",
    "partitions",
    "tile_elements",
    "input_bytes",
    "output_bytes",
    "interval_ns",
    "interval_cycles",
    "interval_min_cycles",
    "interval_max_cycles",
    "throughput_elements_per_cycle",
    "datapath_width_elements_per_cycle",
    "input_gbps",
    "duration_ns",
    "clock_ghz",
    "executions",
    "extra_instructions",
]


def whole(value: float) -> int:
    """A CSV float that must be a whole number, as an int."""
    if value != int(value):
        raise SystemExit(f"expected a whole number, got {value}")
    return int(value)


def groups(rows: list[dict]) -> dict:
    """The profiled executions of each (kernel, fdim), after upstream's row filter."""
    result = defaultdict(list)
    for row in rows:
        row.setdefault("src_dtype", "fp32")  # plot.py:40-41
        if int(row["pdim"]) == LANES:  # plot.py:39
            result[(row["kernel"], int(row["fdim"]))].append(row)
    return result


def point(kernel: str, fdim: int, rows: list[dict]) -> list:
    """One (kernel, fdim) row of a chart: medians over its profiled executions."""
    _function, engine, _call, src, dst = KERNELS[kernel]
    if sorted(int(row["exec"]) for row in rows) != [4, 8, 12]:
        raise SystemExit(f"{kernel} fdim {fdim}: executions {[row['exec'] for row in rows]}")
    for row in rows:
        seen = (row["engine"], row["src_dtype"], row["dst_dtype"], row["engine_seen"], row["opcode"])
        if seen != (engine, src, dst, *OPCODES[engine]):
            raise SystemExit(f"{kernel} fdim {fdim}: unexpected {seen}")
        if int(row["num_ops"]) != 1024 or int(row["core"]) != 0:
            raise SystemExit(f"{kernel} fdim {fdim}: not a 1,024-instruction burst on NeuronCore 0")
        # Every burst instruction read one full source tile and wrote one full destination tile.
        if int(row["op_elements"]) != LANES * fdim or int(row["op_bytes"]) != LANES * fdim * DTYPE_BYTES[src]:
            raise SystemExit(f"{kernel} fdim {fdim}: unexpected input tile")
        if float(row["dst_bytes_per_op"]) != LANES * fdim * DTYPE_BYTES[dst]:
            raise SystemExit(f"{kernel} fdim {fdim}: unexpected output tile")
    clocks = {float(row["clock_ghz"]) for row in rows}
    if len(clocks) != 1:
        raise SystemExit(f"{kernel} fdim {fdim}: clocks {clocks}")
    cycles = [float(row["II_cycles"]) for row in rows]
    first = rows[0]
    return [
        fdim,
        int(first["pdim"]),
        int(first["op_elements"]),
        int(first["op_bytes"]),
        whole(float(first["dst_bytes_per_op"])),
        statistics.median(float(row["II_ns"]) for row in rows),
        statistics.median(cycles),  # plot.py:47
        min(cycles),
        max(cycles),
        LANES * statistics.median(float(row["elem_per_cycle"]) for row in rows),  # plot.py:45
        WIDTHS[(engine, src)][1],
        statistics.median(float(row["GBps"]) for row in rows),
        statistics.median(float(row["dur_ns"]) for row in rows),
        clocks.pop(),
        len(rows),
        max(int(row["extra_instrs"]) for row in rows),  # report.py:32
    ]


def chart(chart_id: str, rows: list[dict], kernels: list[str], instance: str, date: str) -> dict:
    grouped = groups(rows)
    series = []
    for kernel in kernels:
        function, engine, call, src, dst = KERNELS[kernel]
        if sorted(fdim for name, fdim in grouped if name == kernel) != FDIMS:
            raise SystemExit(f"{chart_id}/{kernel}: unexpected fdim values")
        points = [point(kernel, fdim, grouped[(kernel, fdim)]) for fdim in FDIMS]
        series.append(
            {
                "key": kernel,
                "dimensions": {
                    "function": function,
                    "engine": engine,
                    "nki_call": call,
                    "input_dtype": src,
                    "output_dtype": dst,
                    "instance": instance,
                    "run_date": date,
                },
                "rows": points,
            }
        )

    def values(key: str) -> list[str]:
        return list(dict.fromkeys(entry["dimensions"][key] for entry in series))

    widths = dict.fromkeys(WIDTHS[(KERNELS[kernel][1], KERNELS[kernel][3])] for kernel in kernels)
    return {
        "id": chart_id,
        "x": X_AXIS,
        "metrics": METRICS,
        "dimensions": [{"key": key, "values": values(key)} for key in series[0]["dimensions"]],
        "references": [
            {"key": key, "metric": "throughput_elements_per_cycle", "value": value, "source": text}
            for key, value, text in sorted(widths, key=lambda width: -width[1])
        ],
        "columns": COLUMNS,
        "series": series,
    }


def linear_fits(charts: list[dict], fit_min_fdim: dict[str, int]) -> dict:
    """Upstream's model of each curve: interval = overhead + fdim * slope (report.py:42-52)."""
    fdim, cycles, clock, elements, in_bytes = (
        COLUMNS.index(name)
        for name in ("fdim", "interval_cycles", "clock_ghz", "tile_elements", "input_bytes")
    )
    rows = []
    for entry in charts:
        minimum = fit_min_fdim[entry["id"]]
        for series in entry["series"]:
            fitted = [row for row in series["rows"] if row[fdim] >= minimum]  # report.py:46
            x = [float(row[fdim]) for row in fitted]
            y = [row[cycles] for row in fitted]
            slope, overhead = statistics.linear_regression(x, y)  # report.py:48
            error = max(abs(overhead + slope * a - b) for a, b in zip(x, y))  # report.py:49
            element_bytes = fitted[0][in_bytes] / fitted[0][elements]  # report.py:63
            rows.append(
                [
                    entry["id"],
                    series["key"],
                    minimum,
                    len(fitted),
                    overhead,
                    slope,
                    1 / slope,
                    LANES * element_bytes * fitted[0][clock] / slope,  # report.py:50
                    error,
                ]
            )
    return {
        "id": "linear-fits",
        "columns": [
            "chart",
            "series",
            "fit_min_fdim",
            "fit_points",
            "overhead_cycles",
            "slope_cycles_per_element",
            "lane_elements_per_cycle",
            "streaming_input_gbps",
            "max_abs_error_cycles",
        ],
        "rows": rows,
    }


def activation_agreement(activations: dict) -> dict:
    """How closely the six activation functions agree at each fdim (plot_act.py:28-33)."""
    throughput, cycles = (COLUMNS.index(name) for name in ("throughput_elements_per_cycle", "interval_cycles"))
    rows = []
    for index, fdim in enumerate(FDIMS):
        rates = [series["rows"][index][throughput] for series in activations["series"]]
        intervals = [series["rows"][index][cycles] for series in activations["series"]]
        rows.append(
            [
                fdim,
                len(rates),
                statistics.fmean(rates),  # plot_act.py:33: the one line upstream draws
                min(rates),
                max(rates),
                max(rates) / min(rates) - 1,  # plot_act.py:30
                max(intervals) - min(intervals),
            ]
        )
    spread = max(row[5] for row in rows)
    if spread > 1e-3:  # plot_act.py:31-32
        raise SystemExit(f"activations differ by up to {spread:.2%}")
    return {
        "id": "activation-agreement",
        "columns": [
            "fdim",
            "functions",
            "throughput_mean_elements_per_cycle",
            "throughput_lowest_elements_per_cycle",
            "throughput_highest_elements_per_cycle",
            "throughput_relative_spread",
            "interval_spread_cycles",
        ],
        "rows": rows,
    }


def main() -> None:
    clone = Path(sys.argv[1]).resolve()
    check_clone(clone)
    sources = [
        source(clone, RUN_A, "35bb283c708dab252e360d8f858516ccf0b1074d880d99e3e386058ceacd4ab6"),
        source(clone, RUN_B, "f0d035251fc5d71245dd9b906ba17e105902b3cffb2d5e855ea37ab41d210674"),
    ]
    run_a, run_b = read_csv(clone, RUN_A), read_csv(clone, RUN_B)
    if len(run_a) != 8 * len(FDIMS) * EXECUTIONS or len(run_b) != 3 * len(FDIMS) * EXECUTIONS:
        raise SystemExit(f"unexpected row counts {len(run_a)}, {len(run_b)}")
    charts = [
        chart("softmax-fp32", run_a, ["exp_vector_softmax", "exp_scalar_softmax"], "trn3.48xlarge", "2026-11-06"),
        chart(
            "softmax-bf16",
            run_b,
            ["exp_vector_softmax", "exp_vector_softmax_bf16", "exp_scalar_softmax"],
            "trn3n.48xlarge",
            "2026-11-24",
        ),
        chart("activations", run_a, [f"act_{name}" for name in ACTIVATIONS], "trn3.48xlarge", "2026-11-06"),
    ]
    dataset = {
        "test": "transcendental-functions",
        "sources": sources,
        "run": {
            "instance": "trn3.48xlarge (softmax-fp32, activations); trn3n.48xlarge (softmax-bf16)",
            "silicon": "Trainium3 revision v2 (NKI target trn3)",
            "device": "NeuronCore 0",
            "logical_neuroncore_config": "LNC=1",
            "data": "[128, fdim] tiles read from SBUF and written to SBUF; 1,024 instructions per burst",
            "clock": "1.2 GHz engine clock read from each trace's metadata, for VectorE and ScalarE alike",
            "software": "Neuron SDK 2.33 container image (trn3-ubench), NKI 0.7",
            "profiler": "neuron-explorer per-instruction trace, on-device nanosecond timestamps",
            "dates": "2026-11-06 (softmax-fp32, activations), 2026-11-24 (softmax-bf16)",
        },
        "method": (
            "Each kernel is one burst of 1,024 back-to-back NKI instructions on one engine of one NeuronCore "
            "(LNC=1). Every instruction reads one [128, fdim] tile from SBUF and writes one to SBUF. The "
            "softmax kernels compute exp(x - row max) and accumulate the row sum in the same instruction "
            "(nisa.exponential on VectorE, nisa.activation(nl.exp) on ScalarE); the activation kernels run "
            "nisa.activation with no scale, bias or reduction on ScalarE. interval_ns is the start-to-start "
            "interval between consecutive instructions, (last start - first start) / 1,023, from the "
            "on-device profiler; interval_cycles is interval_ns times clock_ghz, the engine clock in the "
            "trace. throughput_elements_per_cycle is 128 x fdim input elements divided by interval_cycles, "
            "for all 128 partitions (lanes) of the engine. Each value is the median of 3 profiled "
            "executions (the 4th, 8th and 12th of 12); interval_min_cycles and interval_max_cycles are "
            "their range. duration_ns is the profiler's median duration of one burst instruction, which "
            "is longer than the interval. The linear-fits table holds upstream's model, interval_cycles = "
            "overhead_cycles + fdim x slope_cycles_per_element, by least squares over fdim >= fit_min_fdim; "
            "the activation-agreement table holds the spread and the mean of the six activation functions "
            "at each fdim."
        ),
        "limitations": [
            "The references (128, 256 and 512 elements per cycle) are a model of each engine's data-path "
            "width, not measurements: the fp32 widths come from the Trainium3 architecture guide and the "
            "VectorE bf16 width is taken as the same 1,024 bytes per cycle.",
            "Not measured: gelu, any function on the GpSimd engine, ScalarE with bf16 input, any "
            "activation function on VectorE, LNC=2, fewer than 128 partitions, and fdim above 4096 or "
            "not a power of two.",
            "ScalarE shows no latency floor: its interval is linear in fdim at every measured size, "
            "fdim plus about 23 cycles for softmax exp and about 22 for the activation functions. VectorE "
            "holds about 56 cycles per instruction up to fdim 64 with fp32 input and fdim 128 with bf16 "
            "input.",
            "softmax-bf16 was measured on a different instance type (trn3n.48xlarge, 2026-11-24) than "
            "softmax-fp32 and activations (trn3.48xlarge, 2026-11-06); its two fp32 series repeat the "
            "earlier run and differ from it by 1 cycle on VectorE from fdim 256.",
            "Operands are already in SBUF and results stay in SBUF, so the values are engine issue rates, "
            "not memory-bound throughput. Compilation, the HBM store and the closing reduction are outside "
            "the timed burst.",
            "The ScalarE bursts hold one extra ScalarE instruction inside the timed window "
            "(extra_instructions 1); the VectorE bursts hold none.",
            "Results are not checked against a numerical reference, the capture ignores execution errors, "
            "and the inputs are constant tiles, so data-dependent timing is not probed.",
            "One NeuronCore of one instance per run; chip-to-chip variation was not measured. The host "
            "driver, compiler, runtime and profiler versions were not recorded for either run.",
        ],
        "charts": charts,
        "tables": [
            linear_fits(charts, {"softmax-fp32": 256, "softmax-bf16": 512, "activations": 256}),
            activation_agreement(charts[2]),
        ],
    }
    print(write_dataset("transcendental-functions", dataset))


if __name__ == "__main__":
    main()
