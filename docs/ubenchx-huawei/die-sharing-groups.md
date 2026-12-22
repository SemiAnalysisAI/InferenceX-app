# Ascend 950PR die sharing groups

`/ubx/huawei/die-sharing-groups` and its `/zh` sibling show the subsystems of the two AI dies of one Ascend 950PR by sharing group, each with its one Cube core and its two Vector cores. It is the figure "Ascend 950PR die sharing groups" of the article "The Huawei-DeepSeek Symbiosis", redrawn from data so that it can be read by a screen reader, highlighted and exported.

**Positions are schematic.** A row and a column say where the figure draws a subsystem, not where it lies on the die. This is not a floorplan, and the page says "positions schematic" under the drawing.

## Source

Every datum of the figure is a printed label, so the values are **transcribed**, not measured anew: `packages/app/scripts/ubenchx-huawei/die_sharing_groups.py` holds the labels cell by cell and writes `data.json`. The figure is `packages/app/public/images/huawei-deepseek/ascend-inferred-resource-groups.png` at commit `6297b9689692ec18052d6fb9bb24ac1a527b7d31` (SHA-256 `48ae64b7…a7ebc6`). `extras.provenance.kind` is `transcribed`.

The generator refuses to write a dataset that disagrees with what the figure itself states: 14 Cube and 28 Vector cores observed per die, the subsystems of each group as the legend lists them (A: 0, 2, 4; B: 1, 3, 5; C: 6, 8, 10; D: 7, 9, 11; E: 12, 14, 16; F: 13, 15, 17) and one dashed group per die with a single observed subsystem (E on die 0, F on die 1). The labels were read again on enlarged crops of both dies.

## Protocol

What the article states: a Vector core's pointer chase is timed while another core runs either memory traffic or register-only work; the extra slowdown under memory traffic shows which within-die subsystems share resources, "supporting groups such as {0,2,4} and {1,3,5}". Mixed Cube and Vector launches identify each subsystem's one Cube and two Vectors, "which we draw together within those groups, with physical positions remaining schematic". The contention measurements themselves (slowdowns per pair of cores) were not published and are not in the result. The figure does not say which resource a group shares.

## Data

- Table `subsystems`, 36 rows (18 per die): `die`, `subsystem`, `group`, `row` and `column` (the cell, counted from the top left of its die; die 1 is drawn mirrored), `observed`, and `cube`, `vector_a`, `vector_b` (null when the subsystem was not observed). On die 0 the Cube core of subsystem S is S and its Vector cores are 18 + 2S and 19 + 2S; on die 1 they are 54 + S, and 72 + 2S and 73 + 2S. Four subsystems per die are unobserved: S5, S12, S16 and S17 on die 0; S11, S15, S16 and S17 on die 1.
- Table `groups`, 12 rows: `die`, `group`, `subsystems`, `observed_subsystems` and `dashed` (true when one subsystem of the group was observed).
- Table `ai_cpu_clusters`: the four cells the figure labels "AI CPU cluster".
- `extras.layout` is the grid of a die (5 rows by 4 columns) and `extras.observed_per_die` the 14 Cube and 28 Vector cores.

## Presentation

One schematic without a selector: the two dies side by side on a wide page and one above the other on a phone, die 1 mirrored exactly as the figure draws it. A cell is a subsystem ("S0 / A" on a strip in the colour of its group, then its Cube core and its two Vector cores, or "Unobserved") or an AI CPU cluster. A group is outlined in its colour; the outline of a group with one observed subsystem is dashed, in a neutral tone.

The six groups take six slots of the uBenchX categorical palette (`trainium3/palette.ts`), not the article's single-hue ramp, so that neighbouring groups can be told apart in both themes. AI CPU clusters and the body of an unobserved subsystem are neutral.

The legend is six buttons, A to F. A button highlights its group on both dies while it is hovered or focused, and keeps it highlighted once pressed (press again, or Escape, to let go). A cell shows a card with its subsystem, group, Cube ID and Vector IDs while it is hovered or focused, and keeps it once pressed. Every cell is a button with the same information as its accessible name, so the drawing can be read with the keyboard and a screen reader in reading order.

One reading key stands under the dies: "S subsystem · C Cube · V Vector · dashed: one observed subsystem · positions schematic". Under it the page shows only the link to the figure.

## View/API coverage

- The highlight and the cards are presentation-only: `GET /api/v1/views/ubenchx?hardware=huawei&test=die-sharing-groups` returns `charts: []` and the three tables with every row.
- A cell is a row of `tables[subsystems]` or of `tables[ai_cpu_clusters]`, placed by its `row` and `column`. A dashed outline is `dashed` of the group's row in `tables[groups]`.
- The CSV export writes `tables[subsystems]`, with a note that positions are schematic and the figure URL.

## Not included

- The contention measurements behind the groups.
- Physical positions: the figure has none.
