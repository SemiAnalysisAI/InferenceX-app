import {
  isaPeakFlopPerCycleSm,
  mmaBestPerK,
  MMA_SHAPES_RESULT,
  type MmaFormat,
  type MmaSource,
} from '../mma-shapes/result';

/** The best rate one format reached at one K, and the shape that reached it. */
export interface MmaBestKEntry {
  format: MmaFormat;
  k: number;
  /** The highest FLOPs per cycle per SM over every shape, N and A source at this K. */
  flopPerCycleSm: number;
  /** 512 x K: the rate a full MMA pipe gives at this K. */
  isaPeakFlopPerCycleSm: number;
  ctaGroup: number;
  m: number;
  n: number;
  source: MmaSource;
  cycPerMma: number;
}

export interface RubinMmaBestKResult {
  test: 'mma-best-k';
  smClockMhz: number;
  sms: number;
  depth: number;
  date: string;
  /** One entry per (format, K) the sweeps measured, in format order, K rising. */
  mmaBestPerK: readonly MmaBestKEntry[];
}

/**
 * The Rubin MMA Best per K page and the read-only API both read this one result. It is derived
 * from the MMA shapes result, so the two views cannot disagree.
 */
export const MMA_BEST_K_RESULT: RubinMmaBestKResult = {
  test: 'mma-best-k',
  smClockMhz: MMA_SHAPES_RESULT.smClockMhz,
  sms: MMA_SHAPES_RESULT.sms,
  depth: MMA_SHAPES_RESULT.depth,
  date: MMA_SHAPES_RESULT.date,
  mmaBestPerK: mmaBestPerK().map(({ format, k, series, point }) => ({
    format,
    k,
    flopPerCycleSm: point.flopPerCycleSm,
    isaPeakFlopPerCycleSm: isaPeakFlopPerCycleSm(k),
    ctaGroup: series.ctaGroup,
    m: series.m,
    n: point.n,
    source: series.source,
    cycPerMma: point.cycPerMma,
  })),
};
