import type { GpuSpecs } from '@/lib/catalog/constants';

import { MS_PER_MONTH, outputTokPerChip, splitTokenStreams } from './lifecycle';
import { getThroughputForType } from './power-ranking';
import type { CostProvider, CostType, GPUDataPoint, InterpolatedResult } from './types';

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
 * All-in power and cost per chip for a result. `specs` are its hardware's own
 * figures and come back untouched unless a point behind the result mixes two chip
 * types across its pools. Such points differ in their average chip, so the figures
 * follow the result between the two points it sits between, by its output
 * throughput: a result on a measured point gets that point's own figures. A figure
 * is unavailable (0) when a point the result draws on lacks it.
 */
export function deploymentSpecsFor<T extends DeploymentSpecs>(
  result: { outputTputValue?: number; nearestPoints?: readonly GPUDataPoint[] },
  specs: T,
): T | DeploymentSpecs {
  const points = result.nearestPoints ?? [];
  if (!points.some((point) => point.deploymentSpecs)) return specs;
  const lower = points[0].deploymentSpecs ?? specs;
  const upper = points.at(-1)!.deploymentSpecs ?? specs;
  const span = points.at(-1)!.outputThroughput - points[0].outputThroughput;
  const offset =
    (result.outputTputValue ?? points[0].outputThroughput) - points[0].outputThroughput;
  const share = points.length > 1 && span !== 0 ? Math.max(0, Math.min(1, offset / span)) : 0;
  const at = (key: keyof DeploymentSpecs) => {
    if ((share < 1 && !(lower[key] > 0)) || (share > 0 && !(upper[key] > 0))) return 0;
    return share === 0 ? lower[key] : lower[key] + (upper[key] - lower[key]) * share;
  };
  return { power: at('power'), costh: at('costh'), costr: at('costr') };
}

export interface FleetSizingOptions {
  mw: number;
  specs: Pick<GpuSpecs, 'power' | 'costh' | 'costr'>;
  costProvider: CostProvider;
  costType: CostType;
  interactivity: number;
  totalThroughput?: number;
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
    tputPerGpu:
      options.costType === 'total' ? total : getThroughputForType(result, options.costType),
    outputTputPerGpu: outputTokPerChip(total, result.inputTokenShare, result.outputTputValue),
    interactivity: options.interactivity,
  });
}

export function buildFleetSchedule(
  progression: readonly { date: string; result: InterpolatedResult }[],
  options: Omit<FleetSizingOptions, 'totalThroughput'> & {
    anchorMs: number;
    cacheReadRatio: number;
  },
) {
  const first = progression[0];
  const last = progression.at(-1);
  if (!first || !last || !Number.isFinite(options.anchorMs)) return null;
  if (
    options.cacheReadRatio !== 1 &&
    progression.some(({ result }) => result.cacheIncomplete && result.inputTokenShare !== 0)
  )
    return null;
  const opening = sizeFleetForResult(first.result, options);
  const latest = sizeFleetForResult(last.result, options);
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

export function formatCompact(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(digits)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(digits)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(digits)}k`;
  return value.toFixed(abs >= 100 || Number.isInteger(value) ? 0 : digits);
}
