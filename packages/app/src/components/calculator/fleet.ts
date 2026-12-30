import type { GpuSpecs } from '@/lib/catalog/constants';

import { MS_PER_MONTH, outputTokPerChip, splitTokenStreams } from './lifecycle';
import { getThroughputForType } from './power-ranking';
import type {
  CalculatorMode,
  CostProvider,
  CostType,
  GPUDataPoint,
  InterpolatedResult,
} from './types';

export const HOURS_PER_MONTH = 730;

export interface FleetStats {
  gpus: number;
  fleetTokPerSec: number;
  concurrentUsers: number;
  costPerHour: number;
  costPerMonth: number;
}

export interface FleetInputs {
  mw: number;
  powerKwPerGpu: number;
  costPerGpuHour: number;
  tputPerGpu: number;
  outputTputPerGpu: number;
  interactivity: number;
}

export function computeFleetStats(inputs: FleetInputs): FleetStats | null {
  const { mw, powerKwPerGpu, costPerGpuHour, tputPerGpu, outputTputPerGpu, interactivity } = inputs;
  if (!(mw > 0) || !(powerKwPerGpu > 0)) return null;
  // No published rate for the selected tier reads as 0; such a fleet is unpriced, not free.
  if (!(costPerGpuHour > 0)) return null;

  const gpus = Math.floor((mw * 1000) / powerKwPerGpu);
  if (gpus < 1) return null;

  const fleetTokPerSec = gpus * tputPerGpu;
  const concurrentUsers =
    interactivity > 0 ? Math.floor((gpus * outputTputPerGpu) / interactivity) : 0;
  const costPerHour = gpus * costPerGpuHour;

  return {
    gpus,
    fleetTokPerSec,
    concurrentUsers,
    costPerHour,
    costPerMonth: costPerHour * HOURS_PER_MONTH,
  };
}

type DeploymentSpecs = Pick<GpuSpecs, 'power' | 'costh' | 'costr'>;

/**
 * All-in power and cost per chip for a result. `specs` are its hardware's own figures
 * and come back untouched unless a point behind the result mixes two chip types. Such
 * points differ in their average chip, so the figures follow the result between its two
 * neighbours by `nearestShare`, its position on the axis it was interpolated on (by
 * output throughput for a result built without one). A figure is unavailable (0) when a
 * point the result draws on lacks it.
 */
export function deploymentSpecsFor(
  result: {
    outputTputValue?: number;
    nearestPoints?: readonly GPUDataPoint[];
    nearestShare?: number;
  },
  specs: DeploymentSpecs,
): DeploymentSpecs {
  const points = result.nearestPoints ?? [];
  if (!points.some((point) => point.deploymentSpecs)) return specs;
  const first = points[0];
  const last = points.at(-1)!;
  const lower = first.deploymentSpecs ?? specs;
  const upper = last.deploymentSpecs ?? specs;
  const span = last.outputThroughput - first.outputThroughput;
  const byOutput =
    span === 0
      ? 0
      : ((result.outputTputValue ?? first.outputThroughput) - first.outputThroughput) / span;
  const share = points.length > 1 ? Math.max(0, Math.min(1, result.nearestShare ?? byOutput)) : 0;
  const at = (key: keyof DeploymentSpecs) => {
    if ((share < 1 && !(lower[key] > 0)) || (share > 0 && !(upper[key] > 0))) return 0;
    return share === 0 ? lower[key] : lower[key] + (upper[key] - lower[key]) * share;
  };
  return { power: at('power'), costh: at('costh'), costr: at('costr') };
}

const NO_SPECS: DeploymentSpecs = { power: 0, costh: 0, costr: 0 };
const close = (x: number, y: number) =>
  Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y));

/**
 * Whether two results run on the same chips. Results on one chip type always do; a
 * mixed-hardware result whose pools are in a different ratio has a different average chip,
 * which a fleet bought for the other cannot become.
 */
export function sameDeployment(
  a: Parameters<typeof deploymentSpecsFor>[0],
  b: Parameters<typeof deploymentSpecsFor>[0],
): boolean {
  const x = deploymentSpecsFor(a, NO_SPECS);
  const y = deploymentSpecsFor(b, NO_SPECS);
  return close(x.power, y.power) && close(x.costh, y.costh) && close(x.costr, y.costr);
}

export interface FleetSizingOptions {
  mw: number;
  specs: Pick<GpuSpecs, 'power' | 'costh' | 'costr'>;
  costProvider: CostProvider;
  costType: CostType;
  interactivity: number;
  totalThroughput?: number;
}

/**
 * Tokens of one type per second per chip of the whole deployment, the rate a fleet of
 * `gpus` chips multiplies.
 *
 * A disaggregated result reports input per prefill chip and output per decode chip, so
 * multiplying either by every chip counts capacity the fleet does not have. Those are
 * rebased to the deployment through the measured token mix, as concurrent-user sizing
 * already does for output. Aggregated results, and results with no recovered mix, keep
 * their reported rate.
 */
export function fleetTokPerChip(
  result: InterpolatedResult,
  costType: CostType,
  total: number,
): number {
  if (costType === 'total') return total;
  const reported = getThroughputForType(result, costType);
  const share = result.inputTokenShare;
  const disagg = (result.nearestPoints ?? []).some((point) => point.disagg);
  if (!disagg || typeof share !== 'number' || !Number.isFinite(share)) return reported;
  const output = outputTokPerChip(total, share, result.outputTputValue);
  return costType === 'output' ? output : Math.max(0, total - output);
}

/**
 * The speed and total throughput a result is served at. A result backed by one run is that
 * run, which can be faster than the target.
 */
export function operatingPoint(
  result: InterpolatedResult,
  target: number,
  mode: CalculatorMode,
): { interactivity: number; totalThroughput: number } {
  const run = result.nearestPoints.length === 1 ? result.nearestPoints[0] : undefined;
  return mode === 'interactivity_to_throughput'
    ? { interactivity: run?.interactivity ?? target, totalThroughput: result.value }
    : { interactivity: result.value, totalThroughput: run?.throughput ?? target };
}

export function sizeFleetForResult(
  result: InterpolatedResult,
  options: FleetSizingOptions,
): FleetStats | null {
  const total = options.totalThroughput ?? result.value;
  const specs = deploymentSpecsFor(result, options.specs);
  return computeFleetStats({
    mw: options.mw,
    powerKwPerGpu: specs.power,
    costPerGpuHour: specs[options.costProvider],
    tputPerGpu: fleetTokPerChip(result, options.costType, total),
    outputTputPerGpu: outputTokPerChip(total, result.inputTokenShare, result.outputTputValue),
    interactivity: options.interactivity,
  });
}

/** Cached input sold at its own price needs a cached share. */
const canPrice = (result: InterpolatedResult, cacheReadRatio: number) =>
  cacheReadRatio === 1 || result.cacheHitRate !== undefined || result.inputTokenShare === 0;

/** Whether a chip's newest step cannot be priced, which leaves its current revenue unknown. */
export function lacksCachedShare(
  steps: readonly { result: InterpolatedResult }[],
  cacheReadRatio: number,
): boolean {
  const latest = steps.at(-1);
  return latest !== undefined && !canPrice(latest.result, cacheReadRatio);
}

/**
 * The lifecycle of one fleet: bought at the opening step and kept, so its chip count,
 * hourly expense and every later step describe the same chips. The progressions it is
 * given already hold only steps the opening deployment can run (`sameDeployment`); any
 * other step is skipped, so one deployment's chip count never meets another's rates. An
 * earlier step that cannot be priced is skipped too.
 */
export function buildFleetSchedule(
  allSteps: readonly { date: string; result: InterpolatedResult }[],
  options: Omit<FleetSizingOptions, 'totalThroughput'> & {
    anchorMs: number;
    cacheReadRatio: number;
  },
) {
  if (lacksCachedShare(allSteps, options.cacheReadRatio)) return null;
  const priced = allSteps.filter(({ result }) => canPrice(result, options.cacheReadRatio));
  const progression = priced.filter(({ result }) => sameDeployment(result, priced[0].result));
  const first = progression[0];
  const last = progression.at(-1);
  if (!first || !last || !Number.isFinite(options.anchorMs)) return null;
  const opening = sizeFleetForResult(first.result, options);
  const latest = sizeFleetForResult(last.result, {
    ...options,
    ...operatingPoint(last.result, options.interactivity, 'interactivity_to_throughput'),
  });
  if (!opening || !latest) return null;

  return {
    gpus: opening.gpus,
    costPerHour: opening.costPerHour,
    provisionedMw: (opening.gpus * deploymentSpecsFor(first.result, options.specs).power) / 1000,
    concurrentUsersNow: latest.concurrentUsers,
    steps: progression.map(({ date, result }) => ({
      month: (Date.parse(`${date}T00:00:00Z`) - options.anchorMs) / MS_PER_MONTH,
      ...splitTokenStreams(
        opening.gpus * getThroughputForType(result, 'total'),
        result.inputTokenShare,
        result.cacheHitRate,
        options.cacheReadRatio,
      ),
    })),
  };
}

/**
 * Size every chip's fleet, separating chips whose newest step lacks the cached share needed to
 * price it (`unpriced`) from chips that cannot be sized at all (`unplottable`).
 */
export function sizeChipFleets<
  T extends { baseGpu: string; steps: readonly { date: string; result: InterpolatedResult }[] },
>(
  chips: readonly T[],
  options: Omit<Parameters<typeof buildFleetSchedule>[1], 'specs'> & {
    specsFor: (baseGpu: string) => FleetSizingOptions['specs'];
  },
) {
  const { specsFor, ...rest } = options;
  const fleets: ({ chip: T } & NonNullable<ReturnType<typeof buildFleetSchedule>>)[] = [];
  const unplottable: string[] = [];
  const unpriced: string[] = [];
  if (!Number.isFinite(rest.anchorMs)) return { fleets, unplottable, unpriced };
  for (const chip of chips) {
    const fleet = buildFleetSchedule(chip.steps, { ...rest, specs: specsFor(chip.baseGpu) });
    if (fleet) fleets.push({ chip, ...fleet });
    else if (lacksCachedShare(chip.steps, rest.cacheReadRatio)) unpriced.push(chip.baseGpu);
    else unplottable.push(chip.baseGpu);
  }
  return { fleets, unplottable, unpriced };
}

export function formatCompact(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(digits)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(digits)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(digits)}k`;
  return value.toFixed(abs >= 100 || Number.isInteger(value) ? 0 : digits);
}
