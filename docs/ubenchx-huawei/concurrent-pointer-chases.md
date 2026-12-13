# Ascend 950PR concurrent pointer chases

`/ubx/huawei/concurrent-pointer-chases` and its `/zh` sibling show how long a launch of concurrent pointer chases takes on the Vector cores of one Ascend 950PR as the number of launched blocks grows from 1 to 64, and the aggregate throughput that follows from it. It is the figure "Ascend 950PR concurrent pointer chases" of the article "The Huawei-DeepSeek Symbiosis". It is the first view of the set's menu, so the switcher and `/ubx/huawei` open it.

## Source

The raw runs are not in a repository. The values are **digitized from the published figure**, `packages/app/public/images/huawei-deepseek/ascend-vector-pointer-chase.png` at commit `6297b9689692ec18052d6fb9bb24ac1a527b7d31` (SHA-256 `3b4e512c…06be22`), by `packages/app/scripts/ubenchx-huawei/concurrent_pointer_chases.py`. The result says so in `metadata.method`, in `metadata.limitations` and in `extras.provenance` (`kind: "digitized"`), and the page says so in the chart's caption (it ends with "digitized from the article's figure"), in every tooltip and in the notes of the CSV export.

The data file is provisional. When the raw runs are available, a generator that reads them replaces this one with the same chart id and columns, and `extras.provenance.kind` becomes `measured`; the view reads the provenance from the result and needs no change.

## Protocol

What the article states: pointer chases reading 16 KiB of integer payload per launch, launched as 1 to 64 concurrent blocks. The whole-launch time "stays near 134 ns through 18 blocks, rises to 182 ns at 56, then jumps to 391 ns at 64", which it reads as a second wave beyond the 56 Vector cores of the SKU (Ascend 950PR_9579: 28 Cube cores, 56 Vector cores). The figure gives one value per block count. It gives no spread, sample count, run date or software versions, and does not show how blocks were assigned to cores.

## Reduction

The figure has two panels over the launched blocks: whole-launch time in ns per step (left) and aggregate throughput in million loads per second (right). One quantity is digitized, the left panel's:

- The axes are calibrated by least squares on the panel's grid lines (largest residual 0.36 px in x, 0.41 px in y). One pixel is 0.558 ns per step.
- A marker centre is found by colour and shape (erosion at three radii, averaged; the centres agree within 0.5 px). The marker at 56 blocks lies under the dashed "56 Vector cores" line, so the dark pixels of that line count as marker where they cross it.
- `launched_blocks` is the marker's x rounded to the nearest integer, since a block count is an integer. No marker is ambiguous: the largest distance from an integer is 0.047 blocks. There are 24 markers: 1, 2, 3, 4, then every 2 blocks to 28, every 4 to 56, and 64.
- `whole_launch_ns_per_step` is stored to 0.1 ns, which is finer than the figure can be read. A value is good to about one pixel, 0.6 ns per step.

`result.ts` derives `aggregate_mloads_per_s` = 1000 x `launched_blocks` / `whole_launch_ns_per_step` (a `derived` metric). The right panel was digitized only to check that this is what it draws: the largest difference is 0.73 M loads/s and the rms 0.38, against 0.65 M loads/s for one pixel of that panel; relative differences are at most 0.5% except at 1 block, where the right panel cannot resolve the value. The right panel is not part of the data, so the two columns cannot disagree.

Check against the article's text: 133.4 to 134.1 ns through 18 blocks ("near 134"), 181.6 ns at 56 blocks ("182") and 390.5 ns at 64 ("391").

## Presentation

One graph, a line with a marker per launch, in the colour the dashboard gives Ascend 950PR. The Chart config panel has one control:

- **Y-axis** (a dropdown): Whole-launch time (ns/step, the default) or Aggregate throughput (M loads/s).

The x axis is the launched blocks, from 0 with a tick every ten. The y axis of the time starts at 125 ns, as the article's panel does, because the values lie between 133 and 391 ns; throughput starts at zero. The dotted vertical line is the 56 Vector cores of the SKU (`extras.vector_cores.value`), labelled on the plot. The chart has one series, so it has no legend; the caption names the accelerator.

A tooltip gives the block count, the time and the throughput, and says that the time is read from the figure and how precisely.

Under the graph the page shows only the link to the figure.

## View/API coverage

- The Y-axis is presentation-only: `GET /api/v1/views/ubenchx?hardware=huawei&test=concurrent-pointer-chases` returns the chart `whole-launch` with both columns of every row.
- The drawn series has the key `whole-launch/ascend950pr`: `charts[whole-launch].series[ascend950pr]`.
- The reference line is `extras.vector_cores.value` (56).
- The CSV export writes every row with both columns, and the provenance note and the figure URL.

## Not included

- Per-block or per-core timings, and any spread: the figure has one value per launch size.
- The right panel's own digitized values.
