import { SM_L2_RUNS } from '../../sm-l2-data';
import { transformSmL2Run, type SmL2ViewResult } from '../../sm-l2-transform';
import { TPC_SKYLINE_RUNS } from '../../tpc-skyline-data';
import { transformTpcSkylineRun, type TpcSkylineViewResult } from '../../tpc-skyline-transform';

/** The device whose SM-to-SM L2 latency differences the page draws. */
export const TPC_SKYLINE_HEATMAP_GPU = 'B200 SXM';

/**
 * What the Blackwell SM-to-SM Latency page shows, top to bottom. It is the one Blackwell result that
 * is not a set of charts read from the microbench-blackwell repository: the app measured both
 * parts itself, and each device's own `metadata` names its run and source.
 *
 * - `tpcSkyline.gpus`: the measured TPC grouping of the heatmap's device, shown as the heatmap's
 *   subtitle. The other NVIDIA products are on the cross-hardware TPC Skyline page.
 * - `smL2Distance.gpus`: the matrix of the heatmap, with the SM order, GPC bounds and die split it
 *   is drawn with.
 */
export interface BlackwellTpcSkylineResult {
  test: 'tpc-skyline';
  tpcSkyline: { gpus: readonly TpcSkylineViewResult[] };
  smL2Distance: { gpus: readonly SmL2ViewResult[] };
}

/** The SM-to-SM Latency page and the read-only API both read this one result. */
export const TPC_SKYLINE_RESULT: BlackwellTpcSkylineResult = {
  test: 'tpc-skyline',
  tpcSkyline: {
    gpus: [
      transformTpcSkylineRun(TPC_SKYLINE_HEATMAP_GPU, TPC_SKYLINE_RUNS[TPC_SKYLINE_HEATMAP_GPU]),
    ],
  },
  smL2Distance: {
    gpus: [transformSmL2Run(TPC_SKYLINE_HEATMAP_GPU, SM_L2_RUNS[TPC_SKYLINE_HEATMAP_GPU])],
  },
};
