import { describe, expect, it, vi, mock } from 'bun:test';

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: vi.fn(() => 'mock-sql'),
  FIXTURES_MODE: false,
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: (...args: unknown[]) => unknown) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
}));

import { STATS_VERSION } from '@semianalysisai/inferencex-db/queries/agentic-aggregates';
import { REQUEST_TIMELINE_VERSION } from '@semianalysisai/inferencex-db/etl/compute-request-timeline';
import { REQUEST_CHART_DATA_VERSION } from '@semianalysisai/inferencex-db/queries/request-chart-data';
import { TRACE_SERVER_METRICS_VERSION } from '@semianalysisai/inferencex-db/queries/trace-server-metrics';

import { CACHE_KEY_PREFIX as agenticAggregatesKey } from './agentic-aggregates/route';
import { CACHE_KEY_PREFIX as requestTimelineKey } from './request-timeline/route';
import { CACHE_KEY_PREFIX as requestTimelineLanesKey } from './request-timeline-lanes/route';
import {
  CACHE_KEY_PREFIX as requestChartDataKey,
  CHARTS_CACHE_KEY_PREFIX as requestChartsKey,
} from './request-chart-data/route';
import { REQUEST_CHARTS_VERSION } from '@/components/inference/agentic-point/request-charts';
import { TIMELINE_LANES_VERSION } from '@/components/inference/agentic-point/timeline-lanes';
import { CACHE_KEY_PREFIX as traceServerMetricSourceKey } from './trace-server-metric-source/route';
import { CACHE_KEY_PREFIX as traceServerMetricsKey } from './trace-server-metrics/route';
import { CACHE_KEY_PREFIX as traceHistogramsKey } from './trace-histograms/route';
import { CACHE_KEY_PREFIX as residentSequenceLengthsKey } from './resident-sequence-lengths/route';

describe('agentic blob-cache keys are version-derived', () => {
  it('agentic-aggregates key embeds STATS_VERSION', () => {
    expect(agenticAggregatesKey).toBe(`agentic-aggregates-v${STATS_VERSION}-evidence-v6`);
  });

  it('request-timeline key embeds REQUEST_TIMELINE_VERSION', () => {
    expect(requestTimelineKey).toBe(`request-timeline-v${REQUEST_TIMELINE_VERSION}-identity-v2`);
    expect(requestTimelineLanesKey).toBe(
      `request-timeline-v${REQUEST_TIMELINE_VERSION}-lanes-v${TIMELINE_LANES_VERSION}`,
    );
  });

  it('request-chart-data key embeds REQUEST_CHART_DATA_VERSION', () => {
    expect(requestChartDataKey).toBe(
      `request-chart-data-v${REQUEST_CHART_DATA_VERSION}-identity-v2`,
    );
    expect(requestChartsKey).toBe(
      `request-charts-v${REQUEST_CHART_DATA_VERSION}-lines-v${REQUEST_CHARTS_VERSION}`,
    );
  });

  it('trace-server-metrics key embeds its composite response version', () => {
    expect(traceServerMetricsKey).toBe(`trace-server-metrics-v${TRACE_SERVER_METRICS_VERSION}`);
  });

  it('trace-server-metric-source uses the same projection version as the selector', () => {
    expect(traceServerMetricSourceKey).toBe(
      `trace-server-metric-source-v${TRACE_SERVER_METRICS_VERSION}`,
    );
  });

  it('trace-histograms key embeds REQUEST_TIMELINE_VERSION (its payload is read from request_timeline)', () => {
    expect(traceHistogramsKey).toBe(`trace-histograms-v${REQUEST_TIMELINE_VERSION}-identity-v2`);
  });

  it('resident-sequence-lengths key embeds STATS_VERSION', () => {
    expect(residentSequenceLengthsKey).toBe(
      `resident-sequence-lengths-v${STATS_VERSION}-identity-v2`,
    );
  });

  it('every key actually contains a version segment (no unversioned literals)', () => {
    for (const key of [
      agenticAggregatesKey,
      requestTimelineKey,
      requestTimelineLanesKey,
      requestChartDataKey,
      requestChartsKey,
      traceServerMetricsKey,
      traceServerMetricSourceKey,
      traceHistogramsKey,
      residentSequenceLengthsKey,
    ]) {
      expect(key).toMatch(/-v\d+$/u);
    }
  });
});
