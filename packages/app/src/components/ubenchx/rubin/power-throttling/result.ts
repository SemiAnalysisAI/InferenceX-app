import data from './data.json';

/**
 * The element formats of the run, each at one K per MMA, in the order of the run's tables: by
 * operand width, then K.
 */
export const POWER_FORMATS = [
  'tf32',
  'bf16',
  'fp16',
  'fp8-k32',
  'fp6-k32',
  'fp8-k64',
  'mxfp8-k64',
  'nvfp4-k64',
  'nvfp4-k128',
  'mxfp4-k128',
] as const;
export type PowerFormat = (typeof POWER_FORMATS)[number];

/** One window of the load: the throughput of one GPU, over the four GPUs of the tray. */
export interface PowerThrottlingPoint {
  /** Seconds since the load started, at the END of the window, so it is never zero. */
  t: number;
  /** The width of the window the point averages, in seconds. */
  windowSeconds: number;
  /** TFLOP/s per GPU: the mean over the four GPUs. The line is drawn through these. */
  tflops: number;
  /** The lowest and the highest GPU in the same window. */
  min: number;
  max: number;
}

export interface PowerThrottlingSeries {
  format: PowerFormat;
  /** K of one MMA. */
  k: number;
  /**
   * The dense roofline of one GPU in TFLOP/s, `sms x 512 x k x smClockMhz`, rounded to 0.1 as the
   * measurements are. Not a measurement.
   */
  rooflineTflops: number;
  /**
   * The run's own sustained number: each GPU's mean over the last `sustainedSeconds` of its
   * load, then the mean, the lowest and the highest of the four GPUs. It is not computed from
   * `points`, which leave out the windows a kernel relaunch falls in.
   */
  sustained: {
    tflops: number;
    min: number;
    max: number;
    /** The SM clock the cap left the GPUs at, as the loop measured it: the mean of the four. */
    smClockMhz: number;
    /** Board power as the driver reports it, the mean of the four GPUs. */
    boardPowerW: number;
  };
  points: readonly PowerThrottlingPoint[];
}

export interface RubinPowerThrottlingResult {
  test: 'power-throttling';
  /** The nominal SM clock the dense roofline is quoted at. */
  smClockMhz: number;
  /** SMs of one GPU. Every one of them runs the loop. */
  sms: number;
  /** GPUs of the tray, all loaded at once. Every value is a mean over them. */
  gpus: number;
  date: string;
  /** The power limit of one GPU, in watts of board power. The software power cap holds it. */
  boardPowerLimitW: number;
  /** How long the loop ran. */
  loadSeconds: number;
  /** The end of the load that `sustained` averages. */
  sustainedSeconds: number;
  powerThrottling: {
    /** The width of a point's window up to each time: narrow at the onset, wider later. */
    windows: readonly { untilSeconds: number; widthSeconds: number }[];
    series: readonly PowerThrottlingSeries[];
  };
}

const WINDOWS = data.windows.map(([untilSeconds, widthSeconds]) => ({
  untilSeconds,
  widthSeconds,
}));

/** The width of the window that ends at `t`. */
function windowSeconds(t: number): number {
  return WINDOWS.find((window) => t <= window.untilSeconds)!.widthSeconds;
}

function toSeries(format: PowerFormat): PowerThrottlingSeries {
  const { k, sustained, points } = data.series[format];
  return {
    format,
    k,
    rooflineTflops: Math.round((data.sms * 512 * k * data.smClockMhz) / 1e5) / 10,
    sustained,
    points: points.map(([t, tflops, min, max]) => ({
      t,
      windowSeconds: windowSeconds(t),
      tflops,
      min,
      max,
    })),
  };
}

/** The Rubin Power Throttling page and the read-only API both read this one result. */
export const RUBIN_POWER_THROTTLING_RESULT: RubinPowerThrottlingResult = {
  test: 'power-throttling',
  smClockMhz: data.smClockMhz,
  sms: data.sms,
  gpus: data.gpus,
  date: data.date,
  boardPowerLimitW: data.boardPowerLimitW,
  loadSeconds: data.loadSeconds,
  sustainedSeconds: data.sustainedSeconds,
  powerThrottling: {
    windows: WINDOWS,
    series: POWER_FORMATS.map(toSeries),
  },
};

/** One format's series. */
export function powerSeries(format: PowerFormat): PowerThrottlingSeries {
  return RUBIN_POWER_THROTTLING_RESULT.powerThrottling.series.find(
    (series) => series.format === format,
  )!;
}

/** A throughput as a percentage of the format's dense roofline. */
export function powerRooflinePct(series: PowerThrottlingSeries, tflops: number): number {
  return (100 * tflops) / series.rooflineTflops;
}
