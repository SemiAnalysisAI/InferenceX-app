import { modelSystemPower, type SystemPowerUnit } from '@/lib/power/modeled-system-power';
import type { TokenRevenuePricing } from '@/components/inference/types';

import {
  estimateProfitRows,
  estimateSkuProfit,
  isProfitEstimatorRow,
  type ProfitEstimatorAssumptions,
  type ProfitEstimatorOutput,
  type ProfitEstimatorSkipReason,
  type ProfitSpecsLookup,
} from './profit-estimator';
import { interpolateForGPU, paretoFrontUpperLeft } from './interpolation';
import type { CalculatorMode, CostProvider, GPUDataPoint, InterpolatedResult } from './types';

export type ProfitPowerBasis = 'provisioned' | 'modeled' | 'compare';
export type ProfitThroughputMode = 'interpolated' | 'measured';

/**
 * What the measured + modeled budget was measured on: an eight-GPU chassis
 * measures the GPU boards and models the rest; an NVL72 tray takes an equal
 * share of a modeled rack. Either measures its CPU sockets when telemetry allows.
 */
export interface ProfitPowerSource {
  topology: SystemPowerUnit;
  /** Grace sockets on NVL72 trays or RAPL packages on x86 chassis: measured, or the model's profile. */
  cpu: 'measured' | 'modeled';
  /** Facility PUE the estimate applied once after IT power. */
  pue: number;
  modelRevision: string;
}

export interface ProfitPlanningPower {
  kwPerGpu: number;
  source: ProfitPowerSource;
  extrapolated: boolean;
}

/** Identity of a source for deduplicating notes and refusing to mix bases between knots. */
export function powerSourceKey(source: ProfitPowerSource): string {
  return [source.topology, source.cpu, source.pue, source.modelRevision].join('|');
}

/**
 * Knots that may share one frontier. A partial x86 chassis never measures its CPU,
 * so x86 frontiers that cross to eight GPUs blend on the modeled CPU instead of
 * splitting; NVL72 trays still keep measured and modeled Grace power apart.
 */
function blendKey(source: ProfitPowerSource): string {
  return powerSourceKey(source.topology === 'chassis' ? { ...source, cpu: 'modeled' } : source);
}

type PlanningPower = ProfitPlanningPower | { reason: ProfitEstimatorSkipReason };

function planningPower(
  point: GPUDataPoint,
  cpu: 'telemetry' | 'modeled' = 'telemetry',
  pue?: number,
): PlanningPower {
  const row = point.sourceRow;
  if (!row || row.metrics.power_metric_schema_version !== 2) return { reason: 'no-measured-power' };
  const estimate = modelSystemPower(
    cpu === 'modeled' ? { ...row, metrics: { ...row.metrics, cpu_power_valid: 0 } } : row,
    pue === undefined ? {} : { pue },
  );
  if (estimate.status !== 'supported') {
    switch (estimate.reason) {
      case 'hardware': {
        return { reason: 'unsupported-power-hardware' };
      }
      case 'topology':
      case 'role-power': {
        return { reason: 'unsupported-power-topology' };
      }
      case 'telemetry':
      case 'gpu-count': {
        return { reason: 'no-measured-power' };
      }
      default: {
        return { reason: 'outside-power-model' };
      }
    }
  }
  // Partial allocations must tile one host; fully measured multi-host estimates
  // retain their validated worker-hosts or uniform-hosts topology.
  const unitGpus = estimate.modeledGpuCount / estimate.chassisCount;
  if (
    estimate.chassisBasis === 'extrapolated' &&
    (estimate.topologyBasis !== 'single-node' || unitGpus % estimate.gpuCount !== 0)
  )
    return { reason: 'unsupported-power-topology' };
  return {
    kwPerGpu: (estimate.deploymentFacilityWatts / estimate.gpuCount / 1000) * 1.1,
    extrapolated: estimate.chassisBasis === 'extrapolated',
    source: {
      topology: estimate.unit,
      cpu: estimate.cpuBasis,
      pue: estimate.pue,
      modelRevision: estimate.modelRevision,
    },
  };
}

/** Name the achieved speed when one run, not two neighbours, supplies the throughput. */
function withMeasuredRun(result: InterpolatedResult | null): InterpolatedResult | null {
  if (!result || result.clampedAbove || result.nearestPoints.length !== 1) return result;
  return { ...result, measuredInteractivity: result.nearestPoints[0].interactivity };
}

/** Select a compatible power-valid frontier within the caller's selected curve. */
export function interpolateProfitForGPU(
  points: GPUDataPoint[],
  target: number,
  mode: CalculatorMode,
  costProvider: CostProvider,
  powerBasis: ProfitPowerBasis,
  throughputMode: ProfitThroughputMode = 'interpolated',
  pue?: number,
): InterpolatedResult | null {
  if (throughputMode === 'measured' && mode === 'interactivity_to_throughput') {
    const valid = points.filter(
      (p) =>
        Number.isFinite(p.interactivity) &&
        p.interactivity > 0 &&
        Number.isFinite(p.throughput) &&
        p.throughput > 0,
    );
    const eligible = valid.filter((p) => p.interactivity >= target);
    // No run reaches the target, so keep the estimator's out-of-range result.
    if (eligible.length === 0) return interpolateForGPU(valid, target, mode, costProvider);
    const powered =
      powerBasis === 'provisioned'
        ? []
        : eligible.filter((p) => !('reason' in planningPower(p, 'telemetry', pue)));
    // The first frontier knot has the highest throughput, breaking ties by P90.
    const [run] = paretoFrontUpperLeft(
      powered.length > 0 ? powered : eligible,
      (p) => p.interactivity,
      (p) => p.throughput,
    );
    if (!run) return null;
    return withMeasuredRun(interpolateForGPU([run], run.interactivity, mode, costProvider));
  }
  const original = withMeasuredRun(interpolateForGPU(points, target, mode, costProvider));
  if (powerBasis === 'provisioned' || mode !== 'interactivity_to_throughput') return original;
  const cohorts = new Map<string, GPUDataPoint[]>();
  for (const point of points) {
    const power = planningPower(point, 'telemetry', pue);
    if ('reason' in power) continue;
    const key = blendKey(power.source);
    const cohort = cohorts.get(key) ?? [];
    cohort.push(point);
    cohorts.set(key, cohort);
  }
  let best: InterpolatedResult | null = null;
  // Source ordering makes equal-throughput selection independent of input order.
  for (const key of [...cohorts.keys()].toSorted()) {
    const candidate = withMeasuredRun(
      interpolateForGPU(cohorts.get(key)!, target, mode, costProvider),
    );
    if (!candidate || 'reason' in modeledPowerAtTarget(candidate, target, pue)) continue;
    if (!best || candidate.value > best.value) best = candidate;
  }
  // Preserve provisioned-only fallback and the existing unavailability reason.
  return best ?? original;
}

/** Read power from the same selected knots as throughput, without extrapolation. */
export function modeledPowerAtTarget(
  result: InterpolatedResult,
  target: number,
  pue?: number,
): PlanningPower {
  if (result.clampedAbove) return { reason: 'outside-measured-range' };
  if (result.nearestPoints.length === 1) {
    const [run] = result.nearestPoints;
    return run.interactivity >= target
      ? planningPower(run, 'telemetry', pue)
      : { reason: 'outside-measured-range' };
  }
  const exact = result.nearestPoints.find((p) => Math.abs(p.interactivity - target) < 1e-9);
  if (exact) return planningPower(exact, 'telemetry', pue);
  const [left, right] = result.nearestPoints;
  if (
    !left ||
    !right ||
    target < left.interactivity ||
    target > right.interactivity ||
    right.interactivity <= left.interactivity
  )
    return { reason: 'outside-measured-range' };
  let lower = planningPower(left, 'telemetry', pue),
    upper = planningPower(right, 'telemetry', pue);
  if ('reason' in lower) return lower;
  if ('reason' in upper) return upper;
  if (blendKey(lower.source) !== blendKey(upper.source))
    return { reason: 'incompatible-power-basis' };
  if (lower.source.cpu !== upper.source.cpu) {
    lower = planningPower(left, 'modeled', pue);
    upper = planningPower(right, 'modeled', pue);
    if ('reason' in lower) return lower;
    if ('reason' in upper) return upper;
  }
  return {
    kwPerGpu:
      lower.kwPerGpu +
      ((upper.kwPerGpu - lower.kwPerGpu) * (target - left.interactivity)) /
        (right.interactivity - left.interactivity),
    extrapolated: lower.extrapolated || upper.extrapolated,
    source: lower.source,
  };
}

export function estimateProfitByPower(
  results: readonly (InterpolatedResult & { date?: string })[],
  specsFor: ProfitSpecsLookup,
  pricing: TokenRevenuePricing,
  assumptions: ProfitEstimatorAssumptions,
  powerBasis: ProfitPowerBasis,
  target: number,
  labels: { provisioned: string; modeled: string; extrapolated: string },
  pue?: number,
): ProfitEstimatorOutput {
  if (powerBasis === 'provisioned' || assumptions.basis === 'chip-hour') {
    return estimateProfitRows(results, specsFor, pricing, assumptions);
  }
  const output: ProfitEstimatorOutput = { rows: [], skipped: [] };
  for (const result of results) {
    const specs = specsFor(result.hwKey, result);
    const baseline = estimateSkuProfit(result, specs, pricing, assumptions);
    if (!isProfitEstimatorRow(baseline)) {
      output.skipped.push(baseline);
      continue;
    }
    if (powerBasis === 'compare') {
      output.rows.push({
        ...baseline,
        resultKey: `${baseline.resultKey}__provisioned`,
        powerLabel: labels.provisioned,
      });
    }
    const power = modeledPowerAtTarget(result, target, pue);
    if ('reason' in power) {
      output.skipped.push({
        hwKey: result.hwKey,
        resultKey: result.resultKey,
        precision: result.precision,
        date: result.date,
        reason: power.reason,
      });
      continue;
    }
    const estimated = estimateSkuProfit(
      result,
      { ...specs, powerKwPerGpu: power.kwPerGpu },
      pricing,
      assumptions,
    );
    if (!isProfitEstimatorRow(estimated)) {
      output.skipped.push(estimated);
      continue;
    }
    const modeled = { ...estimated, powerSource: power.source };
    if (powerBasis === 'compare') {
      output.rows.push({
        ...modeled,
        resultKey: `${modeled.resultKey}__modeled`,
        powerLabel: power.extrapolated
          ? `${labels.modeled} · ${labels.extrapolated}`
          : labels.modeled,
      });
    } else
      output.rows.push(
        power.extrapolated ? { ...modeled, powerLabel: labels.extrapolated } : modeled,
      );
  }
  // Sorting paired rows by profit would separate estimates of the same configuration.
  if (powerBasis !== 'compare')
    output.rows.sort((a, b) => b.profit - a.profit || a.resultKey.localeCompare(b.resultKey));
  return output;
}
