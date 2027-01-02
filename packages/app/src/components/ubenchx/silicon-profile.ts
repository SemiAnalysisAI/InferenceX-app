import type { UbenchxHardware } from './UbenchxHub';

export type ChipFamily = Exclude<UbenchxHardware, 'all'>;

/**
 * One tile per TPC, NeuronCore or observed Cube core. These are counts in the measured
 * die groups, not physical coordinates. Keep the full SM matrices out of the chooser.
 * The profile tests check each count against its source dataset.
 */
export const DIE_TILES = {
  rubin: [51, 55],
  blackwell: [37, 37],
  trainium3: [4, 4],
  huawei: [14, 14],
} as const satisfies Record<ChipFamily, readonly [number, number]>;

/** The NVIDIA diagrams count TPCs. Their linked SM heatmaps show both SMs in each TPC. */
export function computePerDie(family: ChipFamily): readonly [number, number] {
  const [first, second] = DIE_TILES[family];
  return family === 'rubin' || family === 'blackwell' ? [2 * first, 2 * second] : [first, second];
}
