import { agrees, rolesFor, withoutMirrors } from './agentx-counters';
import { sumStat, type ScrapeSeries } from './agentx-server-metrics/scrape';
import type { MetricsMap, RawSeries } from './compute-chart-series';
import {
  selectServerMetricsAdapter,
  type MetricSource,
  type ServerMetricsContext,
} from './server-metrics-adapters';

interface ChartWorker {
  source: MetricSource;
  metrics: MetricsMap;
}

interface ChartScope {
  metrics: MetricsMap;
  workers: ChartWorker[];
  rolesUnidentified: boolean;
  pooled: boolean;
}

const PREFILL_METRICS = new Set([
  'vllm:prompt_tokens',
  'vllm:prefix_cache_hits',
  'vllm:prefix_cache_queries',
  'vllm:prompt_tokens_by_source',
  'sglang:prompt_tokens',
  'sglang:cached_tokens',
  'sglang:realtime_tokens',
  'atom:prompt_tokens',
  'atom:prefix_cache_cached_tokens',
  'atom:prefix_cache_full_tokens',
  'atom:prefix_cache_offload_tokens',
  'atom:prefix_cache_hit_ratio',
  'trtllm_prompt_tokens',
  'trtllm_prompt_tokens_total',
  'trtllm_prompt_cached_tokens',
  'trtllm_prompt_cached_tokens_total',
  'trtllm_prompt_cache_hit_tokens',
  'trtllm_prefill_batch_tokens',
  'trtllm_kv_cache_hit_rate',
]);

// These decode counters include the token also reported by prefill.
const DECODE_METRICS = new Set([
  'vllm:generation_tokens',
  'sglang:generation_tokens',
  'trtllm_generation_tokens',
  'trtllm_generation_tokens_total',
]);

function add(metrics: MetricsMap, name: string, series: RawSeries) {
  metrics[name] ??= { series: [] };
  metrics[name].series!.push(series);
}

/** Feed the CSV resolver profiling evidence without copying the timeslices. */
function summary(name: string, series: RawSeries, native: boolean): ScrapeSeries {
  const labels = { ...series.labels };
  if (native) delete labels.dynamo_component;
  const stats = series.warmup ? {} : { ...series.stats };
  if (
    !series.warmup &&
    stats.total === undefined &&
    /(?:prompt|generation)_tokens(?:_total)?$/u.test(name)
  ) {
    for (const slice of series.timeslices ?? []) {
      const seconds = ((slice.end_ns ?? 0) - (slice.start_ns ?? 0)) / 1e9;
      const total =
        slice.total ?? (seconds > 0 && slice.rate !== undefined ? seconds * slice.rate : null);
      if (total !== null && Number.isFinite(total)) stats.total = (stats.total ?? 0) + total;
    }
  }
  return {
    endpoint: series.endpoint_url ?? labels.dynamo_endpoint ?? '',
    labels,
    stats,
  };
}

/**
 * A raw worker and its contribution to the service series have different
 * scopes. Group the full export first, then select each logical counter once.
 * Never use the network port or a rank local to a worker to infer its role.
 */
export function scopeChartSources(raw: MetricsMap, context: ServerMetricsContext): ChartScope {
  const adapter = selectServerMetricsAdapter(context);
  const names = Object.keys(raw);
  const engine =
    adapter.id === 'trtllm'
      ? 'trtllm_'
      : names.some((name) => name.startsWith('tokenspeed:'))
        ? 'tokenspeed:'
        : names.some((name) => name.startsWith('atom:'))
          ? 'atom:'
          : names.some((name) => name.startsWith('sglang:'))
            ? 'sglang:'
            : names.some((name) => name.startsWith('vllm:'))
              ? 'vllm:'
              : null;
  const unchanged = { metrics: raw, workers: [], rolesUnidentified: false, pooled: false };
  if (
    !engine ||
    (!context.disagg &&
      !context.clientPromptTokens &&
      !context.clientGenerationTokens &&
      !Object.values(context.endpointRoles ?? {}).some((role) => role && role !== 'unknown'))
  )
    return unchanged;

  const scrape = new Map<string, ScrapeSeries[]>();
  const workersByEndpoint = new Map<string, Set<string>>();
  for (const [name, metric] of Object.entries(raw)) {
    const rows = (metric.series ?? []).map((series) => {
      const row = summary(name, series, adapter.id === 'generic');
      const worker = row.labels.worker_id;
      if (worker && row.endpoint && !row.endpoint.includes('***REDACTED***')) {
        const ids = workersByEndpoint.get(row.endpoint) ?? new Set<string>();
        ids.add(worker);
        workersByEndpoint.set(row.endpoint, ids);
      }
      return row;
    });
    scrape.set(name, rows);
  }

  const roleOf = rolesFor(scrape, engine, { ...context, disagg: Boolean(context.disagg) });
  // TokenSpeed marks decode explicitly. The other admission endpoints are
  // prefill only in a split deployment with an observed decode leg. Ranks
  // are local to an endpoint, not independent deployment workers.
  const tokenSpeedPrefill = new Set<string>();
  if (engine === 'tokenspeed:' && context.disagg) {
    const markers = [
      ...(scrape.get('tokenspeed:decode_prefix_prompt_tokens') ?? []),
      ...(scrape.get('tokenspeed:decode_prefix_prompt_tokens_total') ?? []),
    ];
    if (markers.some((row) => roleOf(row) === 'decode')) {
      for (const name of [
        'tokenspeed:prefix_prompt_tokens',
        'tokenspeed:prefix_prompt_tokens_total',
      ]) {
        for (const row of scrape.get(name) ?? []) {
          if (row.endpoint && !row.endpoint.includes('***') && !roleOf(row))
            tokenSpeedPrefill.add(row.endpoint);
        }
      }
    }
  }
  const atomOutput = sumStat(scrape, 'atom:generation_tokens', (row) => roleOf(row) === 'decode', [
    'total',
  ]);
  const atomDecode =
    context.clientGenerationTokens !== undefined &&
    context.clientGenerationTokens > 0 &&
    agrees(atomOutput, context.clientGenerationTokens);
  if (!context.disagg) {
    const direct = new Map<string, ScrapeSeries[]>();
    for (const [name, rows] of scrape) {
      const selected = rows.filter((row) => roleOf(row) !== 'router');
      if (selected.length > 0) direct.set(name, selected);
    }
    if (![...direct.keys()].some((key) => key.startsWith(engine))) return unchanged;
    const unique = withoutMirrors(
      direct,
      context.clientPromptTokens,
      context.clientGenerationTokens,
      engine,
    );
    const keep = new Set([...unique.values()].flat());
    const metrics: MetricsMap = {};
    for (const [name, metric] of Object.entries(raw)) {
      for (const [index, series] of (metric.series ?? []).entries()) {
        const row = scrape.get(name)![index]!;
        if (!keep.has(row)) continue;
        // The complete vector check above already resolved forwarding endpoints.
        // Do not merge separate workers again by similar mean utilization.
        add(metrics, name, {
          ...series,
          labels: { ...series.labels, metric_endpoint: row.endpoint },
        });
      }
    }
    return { ...unchanged, metrics };
  }
  const grouped = new Map<string, ChartWorker>();
  const metrics: MetricsMap = {};
  const pooled: MetricsMap = {};
  let hasRole = false;
  for (const [name, metric] of Object.entries(raw)) {
    for (const [index, series] of (metric.series ?? []).entries()) {
      const row = scrape.get(name)![index]!;
      const role = roleOf(row) ?? (tokenSpeedPrefill.has(row.endpoint) ? 'prefill' : 'unknown');
      if (role === 'prefill' || role === 'decode') hasRole = true;
      const ids = workersByEndpoint.get(row.endpoint);
      // A sibling series with a worker ID disambiguates a URL-only alias
      // only if the endpoint is exclusive to that worker.
      const workerId = row.labels.worker_id || (ids?.size === 1 ? [...ids][0] : null);
      const labels = { ...row.labels };
      if (workerId) labels.worker_id = workerId;
      const source = adapter.identifySource({ endpoint_url: row.endpoint || undefined, labels });
      const identity =
        adapter.id === 'trtllm' ? row.endpoint || workerId : workerId || row.endpoint;
      const id = [adapter.id, role, identity].join('|');
      if (role === 'prefill' || role === 'decode') {
        // A worker and its unlabelled endpoint alias may expose the same
        // counter. Their canonical role is already in the source identity.
        delete labels.dynamo_component;
        delete labels.disaggregation_mode;
        delete labels.dynamo_endpoint;
        labels.engine_type = role;
      }
      const normalized = {
        ...series,
        labels: { ...labels, metric_source: id },
      };
      if (
        identity &&
        !(adapter.id === 'generic' && series.labels?.dynamo_component && role === 'unknown')
      ) {
        let group = grouped.get(id);
        if (!group) {
          group = {
            source: {
              ...source,
              id,
              role,
              nativeRole: source.nativeRole ?? (role === 'unknown' ? null : role),
              dpRank: null,
              engine: null,
            },
            metrics: {},
          };
          grouped.set(id, group);
        }
        add(group.metrics, name, normalized);
      }
      if (role === 'router') continue;
      add(pooled, name, normalized);
      if (PREFILL_METRICS.has(name) && role !== 'prefill') continue;
      if (DECODE_METRICS.has(name) && role !== 'decode') continue;
      if (engine === 'tokenspeed:') {
        if (
          /^tokenspeed:(?:prefix_|prompt_tokens|host_cache_blocks)/u.test(name) &&
          role !== 'prefill'
        )
          continue;
        if (name.startsWith('tokenspeed:generation_tokens') && role !== 'decode') continue;
      }
      if (name === 'atom:generation_tokens' && atomDecode && role !== 'decode') continue;
      add(metrics, name, normalized);
    }
  }
  return {
    // A legacy trace with no role evidence is useful as pooled diagnostics,
    // but it cannot establish service-level reuse.
    metrics: hasRole ? metrics : pooled,
    pooled: !hasRole,
    workers: [...grouped.values()],
    rolesUnidentified: adapter.id === 'trtllm' && !hasRole,
  };
}
