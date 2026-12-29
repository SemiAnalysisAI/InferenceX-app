import type { NextRequest } from 'next/server';

import { GET as requestCharts } from '@/app/api/v1/request-chart-data/route';
import { GET as timelineLanes } from '@/app/api/v1/request-timeline-lanes/route';
import { GET as metricSource } from '@/app/api/v1/trace-server-metric-source/route';
import { GET as serverMetrics } from '@/app/api/v1/trace-server-metrics/route';
import type {
  RequestChartData,
  RequestRunWire,
} from '@/components/inference/agentic-point/request-charts';
import type { TimelineLanesWire } from '@/components/inference/agentic-point/timeline-lanes';
import type { MetricSourceSeries, TraceServerMetrics } from '@/hooks/api/use-trace-server-metrics';
import { cachedJson } from '@/lib/cache/api-cache';
import {
  AGENTX_PHASES,
  AGENTX_POINT_SAMPLES,
  requestCharts as buildRequestCharts,
  resolveMetricSource,
  resolvePhase,
  serverView,
  timelineStats,
} from '@/lib/views-api/agentx-point';
import { runViewsRoute, ViewsApiParamError, ViewsUpstreamError } from '@/lib/views-api/errors';
import {
  parseBoolParam,
  parseEnumParam,
  parseNumberParam,
  validateParams,
} from '@/lib/views-api/params';
import { VIEW_QUERY_PARAMS } from '@/lib/views-api/registry';
import { readResponse, sourceRequest } from '@/lib/views-api/source';

export const dynamic = 'force-dynamic';
// The first read of a large trace parses it again, as in the routes this one calls.
export const maxDuration = 300;

const optional = <T>(response: Response): Promise<T | null> =>
  response.status === 404 ? Promise.resolve(null) : readResponse<T>(response);

/** The charts, summary and timeline statistics of one AgentX point's detail page. */
export function GET(request: NextRequest): Promise<Response> {
  return runViewsRoute('agentx-point', async () => {
    const search = request.nextUrl.searchParams;
    validateParams(search, VIEW_QUERY_PARAMS['agentx-point']);
    const id = Number(search.get('id'));
    if (!/^[1-9]\d*$/u.test(search.get('id') ?? '') || !Number.isSafeInteger(id)) {
      throw new ViewsApiParamError('id', 'id is required (positive benchmark_result_id)');
    }
    const requestedPhase = parseEnumParam(search.get('phase'), 'phase', AGENTX_PHASES, 'profiling');
    const requestedSource = search.get('source')?.trim() || 'all';
    if (requestedSource.length > 512) {
      throw new ViewsApiParamError('source', 'source is longer than 512 characters');
    }
    const at = search.get('at') ? parseNumberParam(search.get('at'), 'at', 0, { min: 0 }) : null;
    const timeline = parseBoolParam(search.get('timeline'), 'timeline', at !== null);
    if (at !== null && !timeline) {
      throw new ViewsApiParamError('timeline', 'at needs the timeline', ['1', 'true']);
    }
    const maxSamples = parseNumberParam(
      search.get('maxSamples'),
      'maxSamples',
      AGENTX_POINT_SAMPLES.default,
      { ...AGENTX_POINT_SAMPLES, integer: true },
    );

    const point = { id: String(id) };
    const [requestResponse, metricsResponse] = await Promise.all([
      requestCharts(
        sourceRequest(request, '/api/v1/request-chart-data', { ...point, charts: '1' }),
      ),
      serverMetrics(sourceRequest(request, '/api/v1/trace-server-metrics', point)),
    ]);
    const [requestWire, metrics] = await Promise.all([
      optional<RequestRunWire | RequestChartData>(requestResponse),
      optional<TraceServerMetrics>(metricsResponse),
    ]);
    if (!requestWire && !metrics) throw new ViewsUpstreamError(404, 'Not found');

    const selected = resolveMetricSource(metrics, requestedSource);
    const requests = buildRequestCharts(requestWire, maxSamples);
    const phase = resolvePhase(requests, requestedPhase);
    const [selectedSeries, lanes] = await Promise.all([
      selected
        ? metricSource(
            sourceRequest(request, '/api/v1/trace-server-metric-source', {
              ...point,
              source: selected.source.id,
            }),
          ).then((response) => readResponse<MetricSourceSeries>(response))
        : null,
      timeline
        ? Promise.resolve(
            timelineLanes(sourceRequest(request, '/api/v1/request-timeline-lanes', point)),
          ).then((response) => optional<TimelineLanesWire>(response))
        : null,
    ]);
    if (at !== null && !lanes) {
      throw new ViewsApiParamError('at', 'This point has no request timeline');
    }

    return cachedJson(request, {
      view: 'agentx-point',
      apiVersion: 'v1',
      params: { id, phase, source: selected?.key ?? 'all', at, timeline, maxSamples },
      phases: requests?.hasWarmup ? AGENTX_PHASES : ['profiling'],
      requests: requests?.phases[phase] ?? null,
      ...serverView(metrics, selected, selectedSeries, requests, phase, maxSamples),
      timeline: lanes ? timelineStats(lanes, phase, at) : null,
    });
  });
}
