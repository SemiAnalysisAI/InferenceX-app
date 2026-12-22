"""Builds the BF16 GEMM dataset of the Huawei set from the values printed in the article's figures.

    python3 packages/app/scripts/ubenchx-huawei/gemm.py
    bun run fmt:fix

The two figures "BF16 GEMM across eight accelerators" and "BF16 GEMM throughput across eight
accelerators" each have a bar panel, "Median (fill) and best (outline)", that prints both values
on every bar: GEMM MFU in percent in the first figure, achieved TFLOPS in the second. The table
below is those 32 printed values, transcribed exactly, in the order each figure draws its bars.
The scatter panels of the figures are not digitized: about a thousand overlapping points per
accelerator cannot be read back faithfully. Standard library only.

The script compares each printed percentage with its printed TFLOPS over the peak the dashboard
holds for that accelerator. A pair that differs by more than the rounding of the two printed
numbers is reported in the dataset's limitations, as printed; a pair further than half a point
apart would be a transcription error, and the script refuses to write it.
"""

from common import run, source, write_dataset

UTILIZATION_FIGURE = "ascend-gemm-utilization.png"
UTILIZATION_SHA256 = "013acf6f1a058f3ccf6bdcbcabd83454d892ac828897234a62de85c204741b49"
THROUGHPUT_FIGURE = "ascend-gemm-absolute-performance.png"
THROUGHPUT_SHA256 = "81f01f5d57f0eaa37469befae6fbeecb2dba3339a49cae8ebc36e6978b301412"

# key: (label as drawn, vendor, dense BF16 peak in TFLOPS the dashboard holds for the accelerator).
ACCELERATORS = {
    "ascend950pr": ("Ascend 950PR", "huawei", 378),
    "h100": ("H100", "nvidia", 989),
    "h200": ("H200", "nvidia", 989),
    "b300": ("B300", "nvidia", 2250),
    "b200": ("B200", "nvidia", 2250),
    "mi355x": ("MI355X", "amd", 2516),
    "mi325x": ("MI325X", "amd", 1307),
    "mi300x": ("MI300X", "amd", 1307),
}

# "BF16 GEMM across eight accelerators", top to bottom: (median, best) GEMM MFU in percent.
UTILIZATION = [
    ("ascend950pr", 86.0, 99.7),
    ("h100", 75.5, 84.8),
    ("h200", 74.3, 82.7),
    ("b300", 68.3, 83.4),
    ("b200", 65.4, 74.4),
    ("mi355x", 51.9, 61.7),
    ("mi325x", 45.3, 58.9),
    ("mi300x", 39.7, 48.8),
]
# "BF16 GEMM throughput across eight accelerators", top to bottom: (median, best) achieved TFLOPS.
THROUGHPUT = [
    ("b300", 1539, 1876),
    ("b200", 1472, 1674),
    ("mi355x", 1307, 1552),
    ("h100", 747, 839),
    ("h200", 735, 818),
    ("mi325x", 592, 770),
    ("mi300x", 519, 638),
    ("ascend950pr", 325, 377),
]


def main() -> None:
    assert {row[0] for row in UTILIZATION} == {row[0] for row in THROUGHPUT} == set(ACCELERATORS)
    utilization = {key: (median, best) for key, median, best in UTILIZATION}
    utilization_rank = {key: rank for rank, (key, _, _) in enumerate(UTILIZATION, start=1)}
    rows = []
    mismatches: list[str] = []
    for rank, (key, median_tflops, best_tflops) in enumerate(THROUGHPUT, start=1):
        label, vendor, peak = ACCELERATORS[key]
        median_pct, best_pct = utilization[key]
        for name, pct, tflops in (("median", median_pct, median_tflops), ("best", best_pct, best_tflops)):
            # A TFLOPS printed as an integer and a percentage printed to 0.1 each carry half a
            # unit of rounding; the two overlap when they agree for the peak the dashboard holds.
            low, high = (tflops - 0.5) / peak * 100, (tflops + 0.5) / peak * 100
            assert abs(pct - tflops / peak * 100) < 0.5, (key, pct, tflops, peak)
            if not low - 0.05 <= pct <= high + 0.05:
                mismatches.append(
                    f"{label}'s {name} is printed as {pct}% and as {tflops:,} TFLOPS, which is {tflops / peak * 100:.1f}% of its {peak:,} TFLOPS peak; both are kept as printed."
                )
        rows.append(
            [
                key,
                label,
                vendor,
                median_pct,
                best_pct,
                median_tflops,
                best_tflops,
                utilization_rank[key],
                rank,
            ]
        )
    rows.sort(key=lambda row: row[7])

    dataset = {
        "test": "gemm",
        "sources": [
            source(UTILIZATION_FIGURE, UTILIZATION_SHA256),
            source(THROUGHPUT_FIGURE, THROUGHPUT_SHA256),
        ],
        "run": {
            **run("BF16 GEMM across eight accelerators; BF16 GEMM throughput across eight accelerators"),
            "operator": "stock torch.matmul; on Ascend it resolves to aclnnMatmul_MatMulV3Common_MatMulV3",
            "shapes": "1,055 BF16 GEMM shapes from several open-sourced models, as the article states",
            "provenance": "transcribed from the values printed on the bars of the two published figures",
        },
        "method": (
            "The article runs stock torch.matmul over 1,055 BF16 GEMM shapes taken from several open-sourced models, on eight accelerators, and draws each shape against its accelerator's roofline. "
            "Its bar panels summarize each accelerator by the median and the best shape. "
            "median_flop_utilization_pct and best_flop_utilization_pct are the values the first figure prints as GEMM MFU: achieved throughput as a percentage of the accelerator's dense BF16 peak. "
            "median_tflops and best_tflops are the achieved TFLOPS the second figure prints. "
            "utilization_rank and throughput_rank are the positions of the accelerator's bar in the two figures, from the top. "
            "Every value is printed on a bar and transcribed exactly; none is recomputed. "
            "The per-shape points of the figures' roofline panels are not part of this result."
        ),
        "limitations": [
            "Transcribed from two published figures: eight medians and eight bests in each, at the precision the figures print (0.1% and 1 TFLOPS).",
            "The article does not state over which shapes a median is taken. A reconstruction from the public OperatorX runs reproduces the seven GPU bars when a median is over the shapes at or above each accelerator's own roofline ridge, but not the Ascend 950PR median, whose run of the article's date is not stored; see docs/ubenchx-huawei/gemm.md.",
            "The article notes that some NVIDIA results were power-limited below the maximum SM clock, and that Ascend ran near 600 W at 1,500 to 1,550 MHz against a 1,650 MHz reference.",
            "The Ascend 950PR peak (378 TFLOPS) counts its 28 Cube cores only.",
            "A percentage and its TFLOPS are two printed numbers; they agree with the peak of each accelerator to the rounding of both, with the exceptions listed here.",
            *mismatches,
            "The current per-shape OperatorX measurements of the same accelerators are on /opx/gemm; they are newer runs and differ from these figures.",
        ],
        "charts": [],
        "tables": [
            {
                "id": "accelerators",
                "columns": [
                    "accelerator",
                    "label",
                    "vendor",
                    "median_flop_utilization_pct",
                    "best_flop_utilization_pct",
                    "median_tflops",
                    "best_tflops",
                    "utilization_rank",
                    "throughput_rank",
                ],
                "rows": rows,
            }
        ],
        "extras": {
            "provenance": {
                "kind": "transcribed",
                "digitized": False,
                "figures": [UTILIZATION_FIGURE, THROUGHPUT_FIGURE],
            },
            "peak_bf16_tflops": {key: peak for key, (_, _, peak) in ACCELERATORS.items()},
            "peak_note": "Dense BF16 peaks the dashboard holds for these accelerators (GPU specifications; OperatorX reference for Ascend 950PR). They are used only to check the transcription, not to compute a value.",
        },
    }
    print(f"wrote {write_dataset('gemm', dataset)}")


if __name__ == "__main__":
    main()
