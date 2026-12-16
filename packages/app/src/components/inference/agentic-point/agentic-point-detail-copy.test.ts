import { describe, expect, it } from 'bun:test';

import {
  AGENTIC_POINT_DETAIL_STRINGS,
  agenticDetailViewOptions,
  showMetricSourceToolbar,
} from './agentic-point-detail';
import { metricScope, stagePhaseLabels } from './metric-source-toolbar';
import type { TraceServerMetrics } from '@/hooks/api/use-trace-server-metrics';
import { timelinePhaseLabels } from './request-timeline';
import { formatSubagentLabel } from './timeline-rows';

describe('agentic point detail copy', () => {
  it('composes the Chinese warmup note without repeating warmup', () => {
    const copy = AGENTIC_POINT_DETAIL_STRINGS.zh;
    const note = `${copy.warmupNotePrefix}${copy.warmupWord}${copy.warmupNoteBody}`;

    expect(note).toContain('warmup');
    expect(note).not.toMatch(/warmup\s+warmup/iu);
  });

  it('separates worker coverage from pools and never displays endpoint identities', () => {
    const source = {
      id: 'decode-2',
      role: 'decode',
      adapter: 'vllm',
      endpointUrl: 'internal.example:8000',
      nativeRole: null,
      workerId: null,
      dpRank: null,
      engine: '2',
    } as const;

    const metrics = {
      scope: 'service',
      meta: { disagg: true, prefill_num_workers: 2, decode_num_workers: 1 },
      metricSources: [
        { source },
        { source: { ...source, role: 'prefill', id: 'prefill-a' } },
        { source: { ...source, role: 'prefill', id: 'role:prefill' } },
        { source: { ...source, id: 'role:decode' } },
        { source: { ...source, id: 'physical' } },
      ],
    } as TraceServerMetrics;
    const scope = metricScope(metrics, 'en');
    expect(scope.coverage).toContain('P 1/2 · D 1/1');
    expect(scope.prefillComplete).toBe(false);
    expect(scope.incomplete).toBe(true);
    expect(scope.sources.map(({ label }) => label)).toEqual([
      'Decode · worker 1',
      'Prefill · worker 1',
      'Prefill total',
      'Decode total',
      'Physical work',
    ]);
    expect(metricScope(metrics, 'zh').sources[0]?.label).toBe('解码 · worker 1');
    const legacy = metricScope({ ...metrics, scope: undefined }, 'en');
    expect(legacy.label).toBe('Raw counters');
    expect(legacy.sources).toEqual([]);
  });

  it('keeps warmup and profiling as established English terms in Chinese controls', () => {
    expect(stagePhaseLabels('en')).toEqual({ profiling: 'Profiling', warmup: 'Warmup' });
    expect(stagePhaseLabels('zh')).toEqual({ profiling: 'profiling', warmup: 'warmup' });
    expect(timelinePhaseLabels('en')).toEqual({ profiling: 'Profiling', warmup: 'Warmup' });
    expect(timelinePhaseLabels('zh')).toEqual({ profiling: 'profiling', warmup: 'warmup' });
  });

  it('keeps the established subagent term in generated Chinese row labels', () => {
    expect(formatSubagentLabel('subagent_001_abcd', 'en')).toBe('subagent 001 · abcd');
    expect(formatSubagentLabel('subagent_001_abcd', 'zh')).toBe('subagent 001 · abcd');
  });
});

describe('agentic point detail views', () => {
  const t = AGENTIC_POINT_DETAIL_STRINGS.en;
  const values = (
    featureGateUnlocked: boolean,
    currentView: Parameters<typeof agenticDetailViewOptions>[1]['currentView'],
  ) =>
    agenticDetailViewOptions(t, { featureGateUnlocked, currentView }).map((option) => option.value);

  it('hides the PowerX view while the feature gate is locked', () => {
    expect(values(false, 'point')).toEqual(['point', 'timeline', 'aggregates', 'logs']);
  });

  it('offers the PowerX view once the feature gate is unlocked', () => {
    expect(values(true, 'point')).toEqual(['point', 'timeline', 'power', 'aggregates', 'logs']);
  });

  it('keeps the PowerX view for a locked visitor who opened a shared ?view=power link', () => {
    expect(values(false, 'power')).toContain('power');
  });
});

describe('metric source toolbar slot', () => {
  it('shows the toolbar for warmup points or several metric sources', () => {
    expect(showMetricSourceToolbar({ sourceCount: 0, hasWarmup: true })).toBe(true);
    expect(showMetricSourceToolbar({ sourceCount: 2, hasWarmup: false })).toBe(true);
  });

  it('offers a single diagnostic alongside the default, but not while loading', () => {
    expect(showMetricSourceToolbar({ sourceCount: 0, hasWarmup: false })).toBe(false);
    expect(showMetricSourceToolbar({ sourceCount: 1, hasWarmup: false })).toBe(true);
  });
});
