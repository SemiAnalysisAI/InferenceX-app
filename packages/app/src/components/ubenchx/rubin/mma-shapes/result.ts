import data from './data.json';

/** One measured shape at one N: the rate it reaches and the cycles one MMA took. */
export interface MmaShapePoint {
  /** Columns of D per MMA. */
  n: number;
  /** 2 x M x N x K FLOPs over the cycles of one MMA, over the SMs of its cluster. */
  flopPerCycleSm: number;
  cycPerMma: number;
}

/** The element formats the page draws, in the order it offers them. */
export type MmaFormat = 'bf16' | 'fp8' | 'mxfp8' | 'nvfp4' | 'nvfp4-sparse';

export const MMA_FORMATS: readonly MmaFormat[] = ['bf16', 'fp8', 'mxfp8', 'nvfp4', 'nvfp4-sparse'];

/** Where the A operand of the MMA is read from. */
export type MmaSource = 'tmem' | 'smem';

export const MMA_SOURCES: readonly MmaSource[] = ['tmem', 'smem'];

/** One shape of the instruction, swept over N. */
export interface MmaShapeSeries {
  format: MmaFormat;
  /** K of one MMA; for a sparse shape the logical K, half of which is stored. */
  k: number;
  /** 1 or 2: the SMs of the cluster the MMA runs on. */
  ctaGroup: number;
  m: number;
  source: MmaSource;
  points: readonly MmaShapePoint[];
}

export interface RubinMmaShapesResult {
  test: 'mma-shapes';
  /** The nominal SM clock both experiments quote their rates at. */
  smClockMhz: number;
  /** SMs of one GPU, which turns a per-SM rate into a per-GPU one. */
  sms: number;
  /** MMAs per commit: the depth at which the rate saturates. */
  depth: number;
  date: string;
  /**
   * NVIDIA's published figures for one Rubin GPU, in PFLOP/s. Marketing material, not a
   * measurement: the page divides each by `sms` and `smClockMhz` to draw what a shape would have
   * to reach. 50 PFLOP/s is the NVFP4 inference headline, which needs the sparse instruction;
   * 35 PFLOP/s is the dense NVFP4 training figure. NVIDIA markets no MXFP8 number of its own, so
   * the FP8 one stands for both: they share the tensor-core path and the measurements agree.
   */
  marketedPflops: Record<MmaFormat, number>;
  mmaShapes: { series: readonly MmaShapeSeries[] };
}

/** NVIDIA, Vera Rubin NVL72 product page (per GPU). */
const MARKETED_PFLOPS: Record<MmaFormat, number> = {
  bf16: 4,
  fp8: 17.5,
  mxfp8: 17.5,
  nvfp4: 35,
  'nvfp4-sparse': 50,
};

/** The Rubin MMA Shapes page and the read-only API both read this one result. */
export const MMA_SHAPES_RESULT: RubinMmaShapesResult = {
  test: 'mma-shapes',
  smClockMhz: data.smClockMhz,
  sms: data.sms,
  depth: data.depth,
  date: data.date,
  marketedPflops: MARKETED_PFLOPS,
  mmaShapes: {
    series: data.series.map((entry) => ({
      format: entry.format as MmaFormat,
      k: entry.k,
      ctaGroup: entry.ctaGroup,
      m: entry.m,
      source: entry.source as MmaSource,
      points: entry.points.map(([n, flopPerCycleSm, cycPerMma]) => ({
        n,
        flopPerCycleSm,
        cycPerMma,
      })),
    })),
  },
};

/** The shapes of one format, in the order the data holds them. */
export function mmaShapesOf(format: MmaFormat): readonly MmaShapeSeries[] {
  return MMA_SHAPES_RESULT.mmaShapes.series.filter((entry) => entry.format === format);
}

/**
 * What one SM would have to reach every cycle for the GPU to hit a marketed rate: the rate over
 * the SMs of the GPU and over the clock. A target, not a measurement.
 */
export function neededFlopPerCycleSm(format: MmaFormat): number {
  const { marketedPflops, sms, smClockMhz } = MMA_SHAPES_RESULT;
  return (marketedPflops[format] * 1e15) / (sms * smClockMhz * 1e6);
}

/** The ISA peak of one K: 512 x K FLOPs per SM and cycle, the rate a full MMA pipe gives. */
export function isaPeakFlopPerCycleSm(k: number): number {
  return 512 * k;
}

/** Every K the format was measured at, smallest first. */
export function mmaKsOf(format: MmaFormat): number[] {
  return [...new Set(mmaShapesOf(format).map((entry) => entry.k))].toSorted((a, b) => a - b);
}

/** The fastest point of a format: the shape and N that reached the highest rate. */
export function mmaBest(format: MmaFormat): { series: MmaShapeSeries; point: MmaShapePoint } {
  let best: { series: MmaShapeSeries; point: MmaShapePoint } | undefined;
  for (const series of mmaShapesOf(format))
    for (const point of series.points)
      if (!best || point.flopPerCycleSm > best.point.flopPerCycleSm) best = { series, point };
  return best!;
}
