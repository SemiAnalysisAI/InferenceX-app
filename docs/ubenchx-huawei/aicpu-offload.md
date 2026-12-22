# Ascend 950PR AICPU vs host CPU

`/ubx/huawei/aicpu-offload` and its `/zh` sibling show, for sparse index selection and gather on one Ascend 950PR, how much longer or shorter the pipeline takes with its metadata steps on the host CPU than with them on the AICPUs of the NPU. It is the figure "Sparse index selection and gather on 950PR" of the article "The Huawei-DeepSeek Symbiosis".

## Source

The raw runs are not in a repository. The values are **digitized from the published figure**, `packages/app/public/images/huawei-deepseek/aicpu-host-comparison.png` at commit `6297b9689692ec18052d6fb9bb24ac1a527b7d31` (SHA-256 `6c477f9e…87d966`), by `packages/app/scripts/ubenchx-huawei/aicpu_offload.py`. The result says so in `metadata.method`, in `metadata.limitations` and in `extras.provenance` (`kind: "digitized"`), and the page says so in the chart's caption (it ends with "digitized from the article's figure"), in every tooltip and in the notes of the CSV export. The data file is provisional in the same way as the [concurrent pointer chases](./concurrent-pointer-chases.md).

## Protocol

What the article states: for DeepSeek sparse attention (DSA), a small scheduling step reads the current sequence lengths and assigns indexer work to accelerator cores; Cube and Vector cores compute INT8 indexer scores and select the top 2,048 indices. The planning, index selection and gather steps run on the AICPUs in vLLM-ascend, and the article compares that with running them on the host CPU. The SKU has 7 configured, 6 visible and 5 executing AICPU cores (Linx816, AArch64).

The figure's axis is "Pipeline time: host metadata − AICPU metadata (µs)". A positive value means the host pipeline takes longer, so the AICPU pipeline is faster; a negative value means the host pipeline is faster. The article's conclusion matches the sign: the AICPU is good "for short work where overhead dominates, and work where data starts and is consumed at the NPU".

The six rows are labelled "B1 | 4K capacity" to "B4 | 128K capacity". The article does not define B and the capacity further, so the result keeps the label and gives `batch` (the number after B) and `capacity` (the token before "capacity", kept as text because whether K is 1,000 or 1,024 is not stated). The two series differ in where the sequence lengths originate: on the NPU or on the host.

The figure gives no sample count, run date or software versions, and not the absolute pipeline times the difference is taken from. It does not say what its whiskers are.

## Reduction

- The x axis is calibrated by least squares on the ten vertical grid lines (largest residual 0.33 px; 38.30 px per µs). One pixel is 0.026 µs.
- A marker centre is found by colour and shape, and the two caps of its whisker by following the whisker line from the marker's rim.
- `host_minus_aicpu_us`, `whisker_low_us` and `whisker_high_us` are stored to 0.01 µs, which is finer than the figure can be read. A value is good to about one pixel, 0.03 µs.
- One whisker end is not visible: the upper end of "B4 | 32K capacity" with lengths on the host lies under its marker, less than 0.27 µs from the centre. It is `null` in the data and not drawn.

Read from the figure: with lengths that originate on the NPU the difference is +7.94, +7.62, +5.64, +2.68, +3.06 and −2.90 µs down the six rows; with lengths that originate on the host it is between −19.67 and −24.61 µs.

## Presentation

One graph without a selector: a row per configuration, labelled as the figure labels it, and in each row a marker with its whisker for each series (a circle for lengths that originate on the NPU, above a square for lengths that originate on the host). The legend lists the two series under the heading "Sequence lengths"; an entry hides its series, and at least one stays. The key under the legend says what a whisker is: as drawn, interval not stated.

The solid vertical line is zero (`references[0]`, `no_difference`). Above the two ends of the axis the chart says which side is which: "Host CPU faster" on the left, "AICPU faster" on the right. Because the cues take the room above the plot, the chart's hint line stands under the axis title, not at the top right where the other charts of the set have it.

On a phone a row is labelled "B1 | 4K" without the word "capacity", so the plot keeps its width; the row's accessible name and the tooltip keep the full label. Where the two cues would still meet they stand one above the other, the markers are smaller so the whiskers show, and the axis label is kept inside the drawing.

A tooltip gives the configuration, the series, the difference, the whisker ends as drawn and the faster pipeline, and says that the values are read from the figure and how precisely.

Under the graph the page shows only the link to the figure.

## View/API coverage

- The legend toggles are presentation-only: `GET /api/v1/views/ubenchx?hardware=huawei&test=aicpu-offload` returns the chart `pipeline-time-difference` with both series and every column.
- A drawn point is a row of `charts[pipeline-time-difference].series[npu]` or `series[host]`; its row on the page is the row's `configuration`, ordered by `configuration_index`.
- The zero line is `references[0].value`. The axis runs over the multiples of five that hold zero and every marker and whisker end.
- The CSV export writes every row of both series with `batch`, `capacity` and the whisker ends, and the provenance note and the figure URL.

## Not included

- The absolute pipeline times, and a name for the whiskers: the figure gives neither.
