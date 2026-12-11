import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';
import { transformBenchmarkRows } from '@/lib/benchmarks/benchmark-transform';
import { DEFAULT_CHIP_BASIS } from '@/lib/benchmarks/chip-basis';
import { DEFAULT_TCO_BASIS } from '@/lib/catalog/constants';
import { modelSystemPower } from '@/lib/power/modeled-system-power';
import { gb300AggregateRow } from '@/lib/power/nvl72-power.fixture';

import {
  applyUtilization,
  hasIdleWindow,
  parseUtilization,
  utilizationAppliesTo,
  utilizationMultiplier,
} from './utilization';

/** One full GB300 NVL72 rack at the design example's serving point (929.2 W GPU, 109.3 W socket). */
function gb300Point(idle: Record<string, number> = {}): InferenceData {
  const row = gb300AggregateRow(18);
  Object.assign(row.metrics, {
    avg_power_w: 929.2,
    avg_total_gpu_power_w: 929.2 * 72,
    avg_cpu_socket_power_w: 109.3,
    avg_total_cpu_power_w: 109.3 * 36,
    joules_per_output_token: 2.5,
    joules_per_total_token: 0.5,
    output_tput_per_gpu: 400,
    tput_per_gpu: 2000,
    ...idle,
  });
  const { chartData } = transformBenchmarkRows(
    [row],
    'median',
    DEFAULT_TCO_BASIS,
    'total',
    DEFAULT_CHIP_BASIS,
    modelSystemPower,
  );
  return chartData[0][0];
}

const IDLE = {
  idle_power_valid: 1,
  idle_avg_power_w: 224,
  idle_avg_total_gpu_power_w: 224 * 72,
  idle_avg_cpu_socket_power_w: 94.8,
};

describe('utilization', () => {
  it.each([
    [75, 1.1385, 1.08],
    [50, 1.4156, 1.241],
    [25, 2.2467, 1.723],
  ])('reproduces the GB300 example at %i%%: IT %d, GPU %d', (pct, itMultiplier, gpu) => {
    expect(utilizationMultiplier(pct, 544.7 / 1310.8)).toBeCloseTo(itMultiplier, 3);
    expect(utilizationMultiplier(pct, 224 / 929.2)).toBeCloseTo(gpu, 3);
  });

  it.each([
    [75, 1.1385],
    [50, 1.4156],
    [25, 2.2467],
  ])('scales GB300 energy at %i%% by the idle-state model (IT %d)', (pct, expectedIt) => {
    const point = gb300Point(IDLE);
    const { points, hidden } = applyUtilization([point], 'y_utilityModeledJPerTotalToken', pct);
    const [scaled] = points;
    expect(hidden).toBe(0);
    expect(scaled.utilization!.multipliers.it).toBeCloseTo(expectedIt, 3);
    expect(scaled.utilization!.multipliers.gpu).toBeCloseTo(
      utilizationMultiplier(pct, 224 / 929.2),
      12,
    );
    const { gpu, it: itMultiplier } = scaled.utilization!.multipliers;
    expect(scaled.measuredJPerOutputToken!.y).toBeCloseTo(2.5 * gpu!, 12);
    expect(scaled.itModeledJPerTotalToken!.y).toBeCloseTo(
      point.itModeledJPerTotalToken!.y * itMultiplier!,
      12,
    );
    expect(scaled.utilityModeledJPerOutputToken!.y).toBeCloseTo(
      point.utilityModeledJPerOutputToken!.y * itMultiplier!,
      12,
    );
    for (const unchanged of [
      'measuredAvgPower',
      'itModeledWatts',
      'gpuProvisionedJPerTotalToken',
    ] as const)
      expect(scaled[unchanged]).toEqual(point[unchanged]);
  });

  it('scales the J per total token that J per active token shows beside it', () => {
    const point: InferenceData = {
      ...gb300Point(IDLE),
      active_token_energy: {
        joulesPerToken: 1.25,
        joulesPerTotalToken: 0.5,
        cachedShare: 0.75,
        cachedShareSource: 'measured',
      },
    };
    const [scaled] = applyUtilization([point], 'y_measuredJPerTotalToken', 50).points;
    expect(scaled.active_token_energy!.joulesPerTotalToken).toBeCloseTo(
      scaled.measuredJPerTotalToken!.y,
      12,
    );
    expect(scaled.active_token_energy!.joulesPerToken).toBeCloseTo(
      1.25 * scaled.utilization!.multipliers.gpu!,
      12,
    );
  });

  it('leaves points untouched at 100% and for metrics it does not scale', () => {
    const points = [gb300Point(IDLE), gb300Point()];
    expect(applyUtilization(points, 'y_measuredJPerTotalToken', 100).points).toBe(points);
    expect(applyUtilization(points, 'y_measuredAvgPower', 50).points).toBe(points);
    expect(utilizationAppliesTo('y_gpuProvisionedJPerTotalToken')).toBe(false);
    expect(utilizationAppliesTo('y_measuredDecodeJPerOutputToken')).toBe(false);
    expect(utilizationAppliesTo('y_measuredWhPerSuccessfulQuery')).toBe(true);
  });

  it('hides and counts the points without a valid idle window, per boundary', () => {
    const noIdleSocket = gb300Point({ ...IDLE, idle_avg_cpu_socket_power_w: 0 });
    const { points, hidden } = applyUtilization(
      [gb300Point(IDLE), gb300Point(), noIdleSocket],
      'y_itModeledJPerTotalToken',
      50,
    );
    expect(hidden).toBe(2);
    expect(points.map((p) => p.itModeledJPerTotalToken !== undefined)).toEqual([
      true,
      false,
      false,
    ]);
    // Without an idle socket the GPU ratio still exists, so GPU-level energy stays drawn.
    expect(points.map((p) => p.measuredJPerTotalToken !== undefined)).toEqual([true, false, true]);
    expect(points[2].utilization?.removed).toContain('itModeledJPerTotalToken');
    expect(points[2].utilization?.removed).not.toContain('measuredJPerTotalToken');
    // The Utilization input's gate reads the same ratio, so it is offered only where a value draws.
    expect(hasIdleWindow(noIdleSocket, 'y_itModeledJPerTotalToken')).toBe(false);
    expect(hasIdleWindow(noIdleSocket, 'y_measuredJPerTotalToken')).toBe(true);
  });

  it('reads a whole percent from 10 to 100 and rejects the rest', () => {
    expect(['10', '55', '100'].map(parseUtilization)).toEqual([10, 55, 100]);
    expect(['9', '101', '50.5', ' 50', '', null, '1e2'].map(parseUtilization)).toEqual(
      Array.from({ length: 7 }, () => null),
    );
  });
});
