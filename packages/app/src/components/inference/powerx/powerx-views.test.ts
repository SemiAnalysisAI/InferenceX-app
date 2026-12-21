import { describe, expect, it } from 'bun:test';

import {
  energyPerFor,
  POWERX_DEFAULT_METRIC,
  powerXBoundaryFor,
  powerXCountFor,
  powerXRatedAvailable,
  powerXRatedOn,
  powerXViewFor,
  resolvePowerXScenarioKind,
  selectPowerXCount,
  selectPowerXPer,
  selectPowerXQueryStatistic,
  selectPowerXRated,
  selectPowerXView,
} from './powerx-views';
import { getMeasuredMetricConfig } from '../measured-metric-config';
import { METRIC_REGISTRY } from '../metric-registry';

describe('powerXViewFor', () => {
  it('maps every measured metric to a view so the tabs never disappear', () => {
    expect(powerXViewFor('y_measuredAvgPower', 'none')).toBe('power');
    expect(powerXViewFor('y_measuredP90Power', 'none')).toBe('power');
    expect(powerXViewFor('y_measuredPowerPercentTdp', 'none')).toBe('power');
    expect(powerXViewFor('y_measuredWhPerSuccessfulQuery', 'none')).toBe('energy');
    expect(powerXViewFor(POWERX_DEFAULT_METRIC, 'none')).toBe('energy');
    expect(powerXViewFor('y_measuredPowerTimeline', 'none')).toBe('time');
    expect(powerXViewFor('y_notAPowerMetric', 'none')).toBeNull();
  });
});

describe('selectPowerXView', () => {
  it('switches views through metric + compare only, keeping the chosen boundary', () => {
    const energy = { metric: 'y_utilityModeledJPerOutputToken', compare: 'none' as const };
    expect(selectPowerXView('power', energy)).toEqual({
      metric: 'y_utilityModeledWatts',
      compare: 'none',
    });
    expect(selectPowerXView('breakdown', energy)).toEqual({
      metric: 'y_measuredAvgPower',
      compare: 'breakdown',
    });
    expect(selectPowerXView('time', energy)).toEqual({
      metric: 'y_measuredPowerTimeline',
      compare: 'none',
    });
  });

  it('opens the Energy view on J per total token, on the boundary the chart already shows', () => {
    expect(POWERX_DEFAULT_METRIC).toBe('y_measuredJPerTotalToken');
    expect(selectPowerXView('energy', { metric: 'y_itModeledWatts', compare: 'none' })).toEqual({
      metric: 'y_itModeledJPerTotalToken',
      compare: 'none',
    });
    expect(selectPowerXView('energy', { metric: 'y_measuredAvgPower', compare: 'none' })).toEqual({
      metric: 'y_measuredJPerTotalToken',
      compare: 'none',
    });
  });
});

describe('Boundary, Energy per and Show as', () => {
  it('reads Boundary from the metric basis and the compare mode', () => {
    expect(powerXCountFor('y_measuredJPerOutputToken', 'none')).toBe('gpu');
    expect(powerXCountFor('y_itModeledWatts', 'none')).toBe('it');
    expect(powerXCountFor('y_itModeledJPerOutputToken', 'none')).toBe('it');
    expect(powerXCountFor('y_utilityModeledWatts', 'none')).toBe('system');
    expect(powerXCountFor('y_measuredJPerOutputToken', 'boundaries')).toBe('both');
    expect(powerXCountFor('y_measuredAvgPower', 'boundaries')).toBe('both');
    expect(powerXCountFor('y_measuredAvgPower', 'all')).toBe('both');
    // The rated pair keeps the GPU-only base: Boundary reads GPU only.
    expect(powerXCountFor('y_measuredJPerOutputToken', 'provisioned')).toBe('gpu');
    expect(powerXBoundaryFor('y_gpuProvisionedJPerOutputToken')).toBe('system');
  });

  it('switches boundary on the current view and overlays all three on the per-token unit', () => {
    const energy = { metric: 'y_measuredJPerInputToken', compare: 'none' as const };
    expect(selectPowerXCount('system', energy)).toEqual({
      metric: 'y_utilityModeledJPerTotalToken',
      compare: 'none',
    });
    expect(selectPowerXCount('both', energy)).toEqual({
      metric: 'y_measuredJPerTotalToken',
      compare: 'boundaries',
    });
    const output = { metric: 'y_measuredJPerOutputToken', compare: 'none' as const };
    expect(selectPowerXCount('it', output)).toEqual({
      metric: 'y_itModeledJPerOutputToken',
      compare: 'none',
    });
    expect(selectPowerXCount('both', output)).toEqual({
      metric: 'y_measuredJPerOutputToken',
      compare: 'boundaries',
    });
    expect(
      selectPowerXCount('gpu', { metric: 'y_utilityModeledJPerTotalToken', compare: 'none' }),
    ).toEqual({ metric: 'y_measuredJPerTotalToken', compare: 'none' });
    const draw = { metric: 'y_utilityModeledWatts', compare: 'none' as const };
    expect(selectPowerXCount('gpu', draw)).toEqual({
      metric: 'y_measuredAvgPower',
      compare: 'none',
    });
  });

  it('draws only GPU measured and All in Provisioned with the Provisioned bound toggle', () => {
    // On: the GPU-only metric with the provisioned pair, whatever Boundary was before.
    const single = { metric: 'y_measuredJPerTotalToken', compare: 'none' as const };
    expect(selectPowerXRated(true, single)).toEqual({
      metric: 'y_measuredJPerTotalToken',
      compare: 'provisioned',
    });
    expect(
      selectPowerXRated(true, { metric: 'y_measuredJPerTotalToken', compare: 'boundaries' }),
    ).toEqual({ metric: 'y_measuredJPerTotalToken', compare: 'provisioned' });
    expect(
      selectPowerXRated(true, { metric: 'y_utilityModeledJPerOutputToken', compare: 'none' }),
    ).toEqual({ metric: 'y_measuredJPerOutputToken', compare: 'provisioned' });
    expect(
      selectPowerXRated(true, { metric: 'y_measuredWhPerSuccessfulQuery', compare: 'none' }),
    ).toEqual({ metric: 'y_measuredJPerTotalToken', compare: 'provisioned' });
    // Off: back to the single GPU-only series; a no-op when nothing rated is drawn.
    expect(selectPowerXRated(false, { ...single, compare: 'provisioned' })).toEqual(single);
    expect(selectPowerXRated(false, single)).toEqual(single);
    // The UI never sets the five-line `all`; a share link's `all` turned off keeps the three boundaries.
    expect(selectPowerXRated(false, { ...single, compare: 'all' })).toEqual({
      ...single,
      compare: 'boundaries',
    });
    expect(powerXRatedOn('provisioned')).toBe(true);
    expect(powerXRatedOn('all')).toBe(true);
    expect(powerXRatedOn('boundaries')).toBe(false);
    // Changing Boundary drops the rated pair rather than adding a third line to it.
    expect(selectPowerXCount('it', { ...single, compare: 'provisioned' })).toEqual({
      metric: 'y_itModeledJPerTotalToken',
      compare: 'none',
    });
  });

  it('overlays the rated pair on Power draw without changing the boundary', () => {
    expect(powerXRatedAvailable('y_measuredAvgPower')).toBe(true);
    expect(powerXRatedAvailable('y_itModeledWatts')).toBe(true);
    expect(powerXRatedAvailable('y_measuredPowerPercentTdp')).toBe(false);
    expect(powerXRatedAvailable('y_measuredP90Power')).toBe(false);
    const itDraw = { metric: 'y_itModeledWatts', compare: 'none' as const };
    const all = { metric: 'y_measuredAvgPower', compare: 'boundaries' as const };
    // One boundary keeps its line and gains the two references.
    expect(selectPowerXRated(true, itDraw)).toEqual({ ...itDraw, compare: 'provisioned' });
    expect(selectPowerXRated(false, { ...itDraw, compare: 'provisioned' })).toEqual(itDraw);
    // Boundary All becomes the five-line `all`, and turns back into the three boundaries.
    expect(selectPowerXRated(true, all)).toEqual({ ...all, compare: 'all' });
    expect(selectPowerXRated(false, { ...all, compare: 'all' })).toEqual(all);
    expect(powerXCountFor('y_itModeledWatts', 'provisioned')).toBe('it');
    // Switching Boundary keeps the references on.
    expect(selectPowerXCount('system', { ...itDraw, compare: 'provisioned' })).toEqual({
      metric: 'y_utilityModeledWatts',
      compare: 'provisioned',
    });
    expect(selectPowerXCount('both', { ...itDraw, compare: 'provisioned' })).toEqual({
      metric: 'y_measuredAvgPower',
      compare: 'all',
    });
    expect(selectPowerXCount('gpu', { ...all, compare: 'all' })).toEqual({
      metric: 'y_measuredAvgPower',
      compare: 'provisioned',
    });
  });

  it('reads the unit from the metric, whatever its boundary or role', () => {
    expect(energyPerFor('y_measuredJPerOutputToken')).toBe('output');
    expect(energyPerFor('y_utilityModeledJPerOutputToken')).toBe('output');
    expect(energyPerFor('y_measuredPrefillJPerInputToken')).toBe('input');
    expect(energyPerFor('y_measuredJPerTotalToken')).toBe('total');
    expect(energyPerFor('y_measuredJPerActiveToken')).toBe('active');
    expect(energyPerFor('y_measuredWhPerSuccessfulQuery')).toBe('query');
  });

  it('drops a boundary overlay when the unit has no whole-system basis', () => {
    const both = { metric: 'y_measuredJPerOutputToken', compare: 'boundaries' as const };
    expect(selectPowerXPer('input', both)).toEqual({
      metric: 'y_measuredJPerInputToken',
      compare: 'none',
    });
    const system = { metric: 'y_utilityModeledJPerOutputToken', compare: 'none' as const };
    expect(selectPowerXPer('input', system)).toEqual({
      metric: 'y_measuredJPerInputToken',
      compare: 'none',
    });
    expect(
      selectPowerXPer('output', { metric: 'y_measuredJPerInputToken', compare: 'none' }),
    ).toEqual({ metric: 'y_measuredJPerOutputToken', compare: 'none' });
    expect(
      selectPowerXPer('active', { metric: 'y_itModeledJPerTotalToken', compare: 'boundaries' }),
    ).toEqual({ metric: 'y_measuredJPerActiveToken', compare: 'none' });
  });

  it('keeps the boundary overlay and the request statistic on queries, but not the rated pair', () => {
    const both = { metric: 'y_measuredJPerOutputToken', compare: 'boundaries' as const };
    expect(selectPowerXPer('query', both)).toEqual({
      metric: 'y_measuredWhPerSuccessfulQuery',
      compare: 'boundaries',
    });
    expect(
      selectPowerXPer('query', { metric: 'y_measuredJPerTotalToken', compare: 'provisioned' }),
    ).toEqual({ metric: 'y_measuredWhPerSuccessfulQuery', compare: 'none' });
    expect(
      selectPowerXPer('query', { metric: 'y_measuredJPerTotalToken', compare: 'all' }),
    ).toEqual({ metric: 'y_measuredWhPerSuccessfulQuery', compare: 'boundaries' });
    const p90 = selectPowerXQueryStatistic('p90', {
      metric: 'y_measuredWhPerSuccessfulQuery',
      compare: 'none',
    });
    expect(p90).toEqual({ metric: 'y_measuredP90WhPerSuccessfulQuery', compare: 'none' });
    expect(selectPowerXCount('system', p90)).toEqual({
      metric: 'y_utilityModeledP90WhPerSuccessfulQuery',
      compare: 'none',
    });
    expect(
      selectPowerXCount('it', { metric: 'y_measuredMedianWhPerSuccessfulQuery', compare: 'none' }),
    ).toEqual({ metric: 'y_itModeledMedianWhPerSuccessfulQuery', compare: 'none' });
    expect(selectPowerXQueryStatistic('average', p90)).toEqual({
      metric: 'y_measuredWhPerSuccessfulQuery',
      compare: 'none',
    });
  });

  it('keeps the boundary and the overlay between all tokens and output tokens', () => {
    expect(
      selectPowerXPer('output', { metric: 'y_utilityModeledJPerTotalToken', compare: 'none' }),
    ).toEqual({ metric: 'y_utilityModeledJPerOutputToken', compare: 'none' });
    expect(
      selectPowerXPer('total', { metric: 'y_itModeledJPerOutputToken', compare: 'none' }),
    ).toEqual({ metric: 'y_itModeledJPerTotalToken', compare: 'none' });
    expect(
      selectPowerXPer('total', { metric: 'y_measuredJPerOutputToken', compare: 'boundaries' }),
    ).toEqual({ metric: 'y_measuredJPerTotalToken', compare: 'boundaries' });
    expect(
      selectPowerXPer('output', { metric: 'y_measuredJPerTotalToken', compare: 'provisioned' }),
    ).toEqual({ metric: 'y_measuredJPerOutputToken', compare: 'provisioned' });
  });
});

describe('resolvePowerXScenarioKind', () => {
  it('opens every metric on a scenario kind that draws it, at the same basis', () => {
    const wrong: string[] = [];
    const compares = ['none', 'boundaries', 'provisioned', 'all', 'roles', 'breakdown'] as const;
    for (const metric of Object.keys(METRIC_REGISTRY).map((key) => `y_${key}`)) {
      const from = getMeasuredMetricConfig(metric);
      if (!from) continue;
      const clip = from.family === 'energy' && from.denominator === 'clip';
      for (const compare of compares) {
        const next = resolvePowerXScenarioKind({ metric, compare }, clip ? 'agentic' : 'video');
        const to = getMeasuredMetricConfig(next.metric)!;
        // Video rows carry each basis per clip and its average watts, but no GPU role or
        // percentile; Breakdown always stacks on the GPU watts.
        const plain =
          from.family === 'power' &&
          from.scope === 'all' &&
          from.statistic === 'average' &&
          compare !== 'breakdown';
        const basis = to.family === 'energy' || plain ? from.basis : 'gpu-measured';
        const unit =
          to.family === 'power'
            ? to.scope === 'all' && to.statistic === 'average'
            : to.denominator === (clip ? 'total' : 'clip');
        if (to.basis !== basis || !unit || (!clip && next.compare === 'roles'))
          wrong.push(`${metric} ${compare} -> ${next.metric} ${next.compare}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
