import { agrees, ambiguousRouter, resolveMirrors, rolesFor } from './agentx-counters';
import { hostPort, sumStat, type ScrapeSeries } from './agentx-server-metrics/scrape';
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
  mirrorCheck?: 'pair' | 'generation' | 'unresolved';
  cacheHeld?: boolean;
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

// Repeated ranks are a reason to check coverage, never a reason to discard a
// port. Independent workers can have the same local ranks and similar rates.
function overlappingEndpoints(rows: RawSeries[]) {
  const first = new Map<string, string>();
  for (const { endpoint_url, labels, warmup } of rows) {
    const endpoint = endpoint_url ?? labels?.dynamo_endpoint;
    if (warmup || !endpoint) continue;
    const key = JSON.stringify([
      labels?.worker_id,
      labels?.engine ?? labels?.engine_idx ?? labels?.dp_rank,
    ]);
    if (first.has(key) && first.get(key) !== endpoint) return true;
    first.set(key, endpoint);
  }
  return false;
}

// Legacy vLLM can expose one set of engines on multiple loopback ports.
// Compare corresponding ticks, never the mean or one coincidentally equal sample.
function sameTicks(a: RawSeries, b: RawSeries, minimum: number) {
  const ticks = a.timeslices;
  return Boolean(
    ticks &&
    ticks.length >= minimum &&
    ticks.length === b.timeslices?.length &&
    ticks.every((tick, i) => {
      const other = b.timeslices![i]!;
      const duration = (tick.end_ns ?? 0) - (tick.start_ns ?? 0);
      return (
        duration > 0 &&
        duration === (other.end_ns ?? 0) - (other.start_ns ?? 0) &&
        Math.abs(tick.start_ns! - other.start_ns!) < duration &&
        Number.isFinite(tick.rate) &&
        tick.rate === other.rate &&
        tick.total === other.total &&
        (tick.is_complete === false) === (other.is_complete === false)
      );
    }),
  );
}

type PortVector = Map<string, RawSeries>;
function sameVector(a: PortVector, b: PortVector, minimum: number) {
  if (a.size !== b.size) return false;
  for (const [key, row] of a) {
    const other = b.get(key);
    if (!other || !sameTicks(row, other, minimum)) return false;
  }
  return true;
}

function loopbackCopies(raw: MetricsMap) {
  const dropped = new Set<RawSeries>();
  if (
    !overlappingEndpoints(raw['vllm:prompt_tokens']?.series ?? []) &&
    !overlappingEndpoints(raw['vllm:generation_tokens']?.series ?? [])
  )
    return { dropped, cacheHeld: false };
  const profile = new Map<string, string>();
  let cacheHeld = false;
  for (const warmup of [false, true]) {
    const ports = new Map<string, { tokens: PortVector; cache: PortVector }>();
    const ambiguous = new Set<string>();
    for (const [name, family] of Object.entries(raw)) {
      if (!name.startsWith('vllm:')) continue;
      const axis = name === 'vllm:prompt_tokens' || name === 'vllm:generation_tokens';
      if (!axis && !PREFILL_METRICS.has(name)) continue;
      for (const row of family.series ?? []) {
        const port = row.endpoint_url;
        if (
          Boolean(row.warmup) !== warmup ||
          !port ||
          !/^(?:localhost|127\.0\.0\.1):\d+$/u.test(hostPort(port))
        )
          continue;
        const vector = ports.get(port) ?? {
          tokens: new Map<string, RawSeries>(),
          cache: new Map<string, RawSeries>(),
        };
        ports.set(port, vector);
        const group = axis ? vector.tokens : vector.cache;
        const key = JSON.stringify([name, Object.entries(row.labels ?? {}).toSorted()]);
        if (group.has(key) || (axis && !row.labels?.engine)) ambiguous.add(port);
        group.set(key, row);
      }
    }
    const kept: string[] = [];
    for (const port of [...ports.keys()].sort()) {
      const vector = ports.get(port)!;
      if (ambiguous.has(port) || vector.tokens.size === 0) continue;
      // A one-tick warmup needs a shared profiling identity. Its original
      // representative may not have reported any warmup samples.
      const first = kept.find((other) =>
        sameVector(
          vector.tokens,
          ports.get(other)!.tokens,
          warmup && (profile.get(port) ?? port) === (profile.get(other) ?? other) ? 1 : 2,
        ),
      );
      if (!first) {
        kept.push(port);
        continue;
      }
      if (!warmup) profile.set(port, first);
      for (const row of vector.tokens.values()) dropped.add(row);
      const cache = ports.get(first)!.cache;
      if (!sameVector(vector.cache, cache, 1)) cacheHeld = true;
      for (const row of vector.cache.values()) dropped.add(row);
    }
  }
  return { dropped, cacheHeld };
}

function separateUnverifiedCounters(raw: MetricsMap) {
  const { dropped, cacheHeld } = loopbackCopies(raw);
  let metrics = raw;
  for (const [name, family] of Object.entries(raw)) {
    const counter = name.replace(/_total$/u, '');
    if (
      !PREFILL_METRICS.has(counter) &&
      !DECODE_METRICS.has(counter) &&
      counter !== 'atom:generation_tokens'
    )
      continue;
    const rows = family.series ?? [];
    if (!overlappingEndpoints(rows) && !rows.some((row) => dropped.has(row))) continue;
    if (metrics === raw) metrics = { ...raw };
    metrics[name] = {
      series: rows
        .filter((row) => !dropped.has(row))
        .map((row) => ({
          ...row,
          labels: {
            ...row.labels,
            metric_endpoint: row.endpoint_url ?? row.labels?.dynamo_endpoint ?? '',
          },
        })),
    };
  }
  return { metrics, cacheHeld };
}

export function aggregateMirrorCheck(raw: MetricsMap): ChartScope['mirrorCheck'] {
  const prompt = raw['vllm:prompt_tokens']?.series ?? [];
  const output = raw['vllm:generation_tokens']?.series ?? [];
  if (
    prompt.length > 0 &&
    output.length > 0 &&
    (overlappingEndpoints(prompt) || overlappingEndpoints(output))
  )
    return 'pair';
  const generated =
    raw.trtllm_generation_tokens?.series ?? raw.trtllm_generation_tokens_total?.series ?? [];
  if (
    generated.some((s) =>
      /^(?:https?:\/\/)?(?:127\.0\.0\.1|localhost):/u.test(s.endpoint_url ?? ''),
    ) &&
    overlappingEndpoints(generated)
  ) {
    return raw.trtllm_prompt_tokens?.series?.length ||
      raw.trtllm_prompt_tokens_total?.series?.length
      ? 'pair'
      : 'generation';
  }
}

// A rejected sum is not evidence against the measurements at each endpoint.
// Group by port, not worker ID: the forwarding port can copy that ID too.
export function endpointDiagnostics(raw: MetricsMap, context: ServerMetricsContext): ChartWorker[] {
  const adapter = selectServerMetricsAdapter(context);
  const groups = new Map<string, ChartWorker>();
  for (const [name, metric] of Object.entries(raw)) {
    for (const row of metric.series ?? []) {
      const endpoint = row.endpoint_url ?? row.labels?.dynamo_endpoint;
      if (!endpoint) continue;
      let group = groups.get(endpoint);
      if (!group) {
        group = { source: adapter.identifySource({ endpoint_url: endpoint }), metrics: {} };
        groups.set(endpoint, group);
      }
      add(group.metrics, name, row);
    }
  }
  return [...groups.values()];
}

/** Feed the CSV resolver profiling evidence without copying the timeslices. */
function summary(name: string, series: RawSeries, native: boolean): ScrapeSeries {
  const labels = { ...series.labels };
  if (native) delete labels.dynamo_component;
  const stats = series.warmup ? {} : { ...series.stats };
  if (
    !series.warmup &&
    stats.total === undefined &&
    /(?:prompt_tokens(?:_by_source)?|generation_tokens|prefix_cache_(?:hits|queries)|cached_tokens|prompt_cache_hit_tokens)(?:_total)?$/u.test(
      name,
    )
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
  const mirrorCheck = context.disagg ? undefined : aggregateMirrorCheck(raw);
  if (!engine) return unchanged;
  if (
    !context.disagg &&
    !context.requireAggregateRoles &&
    !mirrorCheck &&
    !context.clientPromptTokens &&
    !context.clientGenerationTokens &&
    !Object.values(context.endpointRoles ?? {}).some((role) => role && role !== 'unknown')
  )
    return { ...unchanged, ...separateUnverifiedCounters(raw) };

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
  // Warmup keeps the same endpoint and labels but has no profiling total.
  // Exclude it before sumStat checks for indistinguishable redacted workers.
  const atomOutput = sumStat(
    scrape,
    'atom:generation_tokens',
    (row) => row.stats.total !== undefined && roleOf(row) === 'decode',
    ['total'],
  );
  const atomDecode =
    context.clientGenerationTokens !== undefined &&
    context.clientGenerationTokens > 0 &&
    agrees(atomOutput, context.clientGenerationTokens);
  if (!context.disagg) {
    const direct = new Map<string, ScrapeSeries[]>();
    const endpoints = new Set<string>();
    let identifiedRouter = false;
    for (const [name, rows] of scrape) {
      const selected = rows.filter((row) => roleOf(row) !== 'router');
      if (name.startsWith(engine)) {
        if (selected.length !== rows.length) identifiedRouter = true;
        for (const row of rows) endpoints.add(hostPort(row.endpoint));
      }
      if (selected.length > 0) direct.set(name, selected);
    }
    // A proxy may copy worker labels and profiling totals while reporting
    // different per-tick rates. Rebuilding needs the original exclusion.
    if (
      (context.requireAggregateRoles && endpoints.size > 1 && !identifiedRouter) ||
      ambiguousRouter(scrape, direct, engine, context)
    )
      return { ...unchanged, mirrorCheck: 'unresolved' };
    if (![...direct.keys()].some((key) => key.startsWith(engine))) return unchanged;
    const { scrape: unique, cacheHeld } = resolveMirrors(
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
    return { ...unchanged, metrics, mirrorCheck, cacheHeld };
  }
  // A transfer legitimately reports the same prompts on both legs. Resolve
  // forwarding ports within each leg, using the same profiling vectors and
  // independent client coverage as the CSV. Prefill generation is bootstrap
  // work: it must match its copy, not the client's decode count.
  const copies = { prefill: new Set<string>(), decode: new Set<string>() };
  let cacheHeld = false;
  for (const leg of ['prefill', 'decode'] as const) {
    if (!context.clientPromptTokens || (leg === 'decode' && !context.clientGenerationTokens))
      continue;
    const side = new Map<string, ScrapeSeries[]>();
    for (const [name, rows] of scrape) {
      const selected = rows
        .filter((row, index) => !raw[name]?.series?.[index]?.warmup && roleOf(row) === leg)
        .map((row) => {
          // A neighbouring gauge may be the only series naming this worker.
          const ids = workersByEndpoint.get(row.endpoint);
          if (ids?.size !== 1 || row.labels.worker_id) return row;
          return { ...row, labels: { ...row.labels, worker_id: [...ids][0]! } };
        });
      if (selected.length > 0) side.set(name, selected);
    }
    const resolved = resolveMirrors(
      side,
      context.clientPromptTokens,
      leg === 'decode' ? context.clientGenerationTokens : undefined,
      engine,
      leg,
    );
    if (resolved.scrape === side) continue;
    const kept = new Set([...resolved.scrape.values()].flat().map((row) => row.endpoint));
    // Only drop warmup for ports proven to be copies during profiling.
    for (const rows of side.values()) {
      for (const row of rows) {
        if (!kept.has(row.endpoint)) copies[leg].add(row.endpoint);
      }
    }
    cacheHeld ||= resolved.cacheHeld;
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
      if ((role === 'prefill' || role === 'decode') && copies[role].has(row.endpoint)) continue;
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
    cacheHeld,
    rolesUnidentified: adapter.id === 'trtllm' && !hasRole,
  };
}
