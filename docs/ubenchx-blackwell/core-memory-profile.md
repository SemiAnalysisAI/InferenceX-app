# Blackwell core memory-access profile

`/ubx/blackwell/core-memory-profile` and its `/zh` sibling show the SM matrix of one B200: how much the L2 latency profile of each SM differs from that of every other SM. It is the B200 half of the former combined page `/ubx/core-memory-profiles`; the Ascend 950PR half is [under the Ascend 950PR set](../ubenchx-ascend-core-profiles.md). The legacy `/ubx/sm-l2-distance` page and its Chinese sibling redirect here. The set's [TPC Skyline](./tpc-skyline.md) page draws the same matrix under its TPC groupings table; this page is the matrix alone, with the methodology of the former combined page.

## Source

Unlike the other views of the set, this one was not read from microbench-blackwell. The matrix was measured through InferenceX `ubenchX/` and published with [InferenceX PR #3881](https://github.com/SemiAnalysisAI/InferenceX/pull/3881); it is stored in `packages/app/src/components/ubenchx/sm-l2-data.ts` (`SM_L2_RUNS['B200 SXM']`) with the run's GPU, driver (580.159.03), CUDA version (13.0), container and date (2026-10-09).

## Protocol

Each SM walks a linked list through L2 cache lines and records the latency of every hop with `clock64()`. A cell is the mean absolute difference between the matched-address latency profiles of two SMs, in `clock64` cycles. It is a difference between profiles, not SM-to-SM communication latency and not a physical distance.

The 148 SMs are ordered by GPC and die (`orderedSms`, `smInfo`, `gpcBounds`; 74 SMs on die A). `computeSmL2Stats` (`sm-l2-transform.ts`) gives the minimum, maximum and mean over off-diagonal cells and three group means: within a GPC, between GPCs of one die, and across the dies.

## Page

The page shows only B200: the hub with the Blackwell set selected, and the card the combined page had. It has no selector. The heatmap keeps its own colour range (0 to the largest cell), the die separators and GPC frames, the three group means, the methodology fold, the device table and the link to the pull request. Hovering a cell shows its SMs, GPCs, dies and value; a click pins the cell (`ubenchx_sm_l2_cell_clicked`) and a click outside the heatmap releases it. These only inspect cells the page already has.

Because its source is a pull request and not result files at a pinned commit, the view has no source-file line (`blackwell-<test>-sources`) and keeps its methodology fold, which the other views of the set do not have.

The page imports `SmL2Content` and `blackwell/core-memory-profile/result.ts`, which read `sm-l2-data.ts` only: it does not load the Ascend matrices.

## API

`GET /api/v1/views/ubenchx?hardware=blackwell&test=core-memory-profile` returns the profile with the shape of a set result. `charts` is empty and `metadata.sources` is `[]`; `metadata.run` holds the GPU, driver, CUDA version, container, date and the pull request (`source`). `extras.profile` is the matrix with `orderedSms`, `smInfo`, `gpcBounds`, `dieACount`, `stats`, `unit` (`clock64 cycles`), `colorLimits`, `metric` and `limitations`.

The same object is the `B200 SXM` entry of the cross-vendor `test=core-memory-profiles` collection, and its matrix and statistics are those of the legacy `test=sm-l2-distance`; both reads are unchanged. `B200_CORE_MEMORY_PROFILE` in `result.ts` is the single definition, built with the transform the page draws through.

Values are not comparable with the Ascend 950PR profile: `clock64` cycles and `SYS_CNT` ticks are different timers.
