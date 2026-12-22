/**
 * Read AIPerf's `server_metrics_export.csv`: one row per scraped Prometheus
 * series with its profiling-phase summary stats (`total` for counters,
 * `avg`/`max` for gauges). It is the same summary the JSON export carries,
 * small enough to read on every ingest and recompute.
 */

export interface ScrapeSeries {
  endpoint: string;
  labels: Record<string, string>;
  stats: Record<string, number>;
}

/** Metric name → series. */
export type Scrape = ReadonlyMap<string, readonly ScrapeSeries[]>;

/** AIPerf URLs and producer role hints name the same host and port. */
export function hostPort(endpoint: string): string {
  const host = endpoint
    .trim()
    .replace(/^https?:\/\//iu, '')
    .split('/')[0]!
    .trim();
  if (host.includes('***')) return host;
  return host
    .toLowerCase()
    .replace(/\s*:\s*(?<port>\d+)$/u, ':$<port>')
    .replace(/\.+(?=:\d+$|$)/u, '');
}

const STAT_COLUMN =
  /^(?:avg|min|max|std|total|sum|count|rate|p\d+(?:\.\d+)?(?:_estimate)?|(?:rate|count|sum)_\w+)$/u;
const NON_LABEL_COLUMNS = new Set(['Endpoint', 'Type', 'Metric', 'Unit', 'Description', 'buckets']);

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted && ch === '"' && line[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (ch === '"') {
      quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      cells.push(cell);
      cell = '';
    } else {
      cell += ch;
    }
  }
  cells.push(cell);
  return cells;
}

export function parseScrapeCsv(text: string): Scrape {
  const scrape = new Map<string, ScrapeSeries[]>();
  let header: string[] | null = null;
  for (const line of text.split(/\r?\n/u)) {
    if (line === '' || line.startsWith('#')) continue;
    const cells = splitCsvLine(line);
    if (cells[0] === 'Endpoint') {
      // Info sections (`Endpoint,Metric,Key,Value`) carry no numeric series.
      header = cells[1] === 'Type' ? cells : null;
      continue;
    }
    if (!header) continue;
    // Normalize only for role lookup. Two URLs for the same host can carry
    // conflicting measurements that must reach the mirror check separately.
    const series: ScrapeSeries = { endpoint: cells[0] ?? '', labels: {}, stats: {} };
    for (const [i, column] of header.entries()) {
      const value = cells[i] ?? '';
      if (value === '' || NON_LABEL_COLUMNS.has(column)) continue;
      if (STAT_COLUMN.test(column)) {
        const n = Number(value);
        if (Number.isFinite(n)) series.stats[column] = n;
      } else {
        series.labels[column] = value;
      }
    }
    let metric = cells[2];
    if (!metric) continue;
    // TileRT decodes behind a vLLM prefill and names its metrics after vLLM's.
    if (metric.startsWith('tilert:')) {
      metric = metric.replace('tilert:', 'vllm:');
      series.labels.engine_type = 'decode';
    }
    const group = scrape.get(metric);
    if (group) group.push(series);
    else scrape.set(metric, [series]);
  }
  return scrape;
}

const COUNTER_KEYS = ['total', 'sum', 'max', 'avg'] as const;
const GAUGE_KEYS = ['max', 'avg', 'total'] as const;
type SeriesFilter = (series: ScrapeSeries) => boolean;

function seriesStat(series: ScrapeSeries, keys: readonly string[]): number | null {
  for (const key of keys) {
    const value = series.stats[key];
    if (value !== undefined) return value;
  }
  return null;
}

function seriesOf(scrape: Scrape, names: string | readonly string[]): readonly ScrapeSeries[] {
  return (typeof names === 'string' ? [names] : names).flatMap((name) => scrape.get(name) ?? []);
}

// TP, PP and EP shards export copies of one engine's counters. Average the
// copies before summing, keeping separate endpoints, engines, workers and DP ranks.
const SHARD_RANKS = new Set(['tp_rank', 'pp_rank', 'ep_rank', 'moe_ep_rank']);

export function engineKey({ endpoint, labels }: ScrapeSeries, omit?: string): string {
  const identity = Object.keys(labels)
    .filter((key) => key !== omit && !SHARD_RANKS.has(key))
    .sort()
    .map((key) => [key, labels[key]]);
  return JSON.stringify([endpoint, identity]);
}

/** Old exports can map distinct hosts to the same placeholder, even at the same shard rank. */
export function hasRedactedCollision(rows: readonly ScrapeSeries[]): boolean {
  const seen = new Set<string>();
  for (const { endpoint, labels } of rows) {
    if (!endpoint.includes('***REDACTED***')) continue;
    const id = JSON.stringify([endpoint, Object.entries(labels).toSorted()]);
    if (seen.has(id)) return true;
    seen.add(id);
  }
  return false;
}

function engineStats(
  scrape: Scrape,
  names: string | readonly string[],
  filter: SeriesFilter,
  keys: readonly string[],
) {
  const engines = new Map<string, { series: ScrapeSeries; sum: number; count: number }>();
  for (const name of typeof names === 'string' ? [names] : names) {
    const rows = (scrape.get(name) ?? []).filter(filter);
    if (hasRedactedCollision(rows)) return [];
    for (const s of rows) {
      const value = seriesStat(s, keys);
      if (value === null) continue;
      const id = `${name}|${engineKey(s)}`;
      const engine = engines.get(id);
      if (engine) {
        engine.sum += value;
        engine.count++;
      } else engines.set(id, { series: s, sum: value, count: 1 });
    }
  }
  return engines.values();
}

/** Compare counters on the same logical worker after averaging its shard copies. */
export function totalsByEngine(scrape: Scrape, metric: string, cacheSource?: string) {
  const name = scrape.has(metric) ? metric : `${metric}_total`;
  const keep = (row: ScrapeSeries) =>
    cacheSource === undefined || row.labels.cache_source === cacheSource;
  const totals = new Map<string, number>();
  for (const { series, sum, count } of engineStats(scrape, name, keep, ['total'])) {
    totals.set(
      engineKey(series, cacheSource === undefined ? undefined : 'cache_source'),
      sum / count,
    );
  }
  return totals;
}

/** Sum one stat across engines, as in infx.results.agentic.common.sum_stat. */
export function sumStat(
  scrape: Scrape,
  names: string | readonly string[],
  filter: SeriesFilter = () => true,
  keys: readonly string[] = COUNTER_KEYS,
): number | null {
  let total: number | null = null;
  for (const { sum, count } of engineStats(scrape, names, filter, keys)) {
    total = (total ?? 0) + sum / count;
  }
  return total;
}

/** Max (or mean) of one gauge stat across series. */
export function gaugeStat(
  scrape: Scrape,
  names: string | readonly string[],
  combine: 'max' | 'avg' = 'max',
  keys: readonly string[] = combine === 'max' ? GAUGE_KEYS : ['avg', 'max', 'total'],
): number | null {
  const values = seriesOf(scrape, names).flatMap((series) => seriesStat(series, keys) ?? []);
  if (values.length === 0) return null;
  return combine === 'max'
    ? Math.max(...values)
    : values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Counter totals grouped by one label value. */
export function sumByLabel(
  scrape: Scrape,
  name: string | readonly string[],
  label: string,
  filter: SeriesFilter = () => true,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const { series, sum, count } of engineStats(scrape, name, filter, COUNTER_KEYS)) {
    const key = series.labels[label];
    if (key !== undefined) out.set(key, (out.get(key) ?? 0) + sum / count);
  }
  return out;
}

export function rate(numerator: number | null, denominator: number | null): number | null {
  return numerator === null || denominator === null || !(denominator > 0)
    ? null
    : numerator / denominator;
}

/** Gauges are exported as either 0..1 or 0..100. */
export function fraction(value: number | null): number | null {
  return value !== null && value > 1.5 ? value / 100 : value;
}

type EndpointRole = 'prefill' | 'decode' | 'combined';

function endpointRole(value: string | undefined): EndpointRole | undefined {
  const mode = value?.toLowerCase() ?? '';
  if (['prefill', 'context', 'ctx'].includes(mode)) return 'prefill';
  if (['decode', 'generation', 'gen', 'backend'].includes(mode)) return 'decode';
  if (['aggregated', 'prefill_and_decode', 'agg', 'combined'].includes(mode)) return 'combined';
}

/** TRT-LLM core gauges often lack the role that a sibling Dynamo or OpenEngine series names. */
export function trtEndpointRoles(scrape: Scrape): Map<string, EndpointRole> {
  const roles = new Map<string, EndpointRole>();
  const phases = new Map<string, EndpointRole>();
  for (const [name, series] of scrape) {
    for (const { endpoint, labels } of series) {
      if (!endpoint) continue;
      const role = endpointRole(
        labels.disaggregation_mode ?? labels.dynamo_component ?? labels.component,
      );
      if (role) roles.set(endpoint, role);
      else if (name.startsWith('trtllm_openengine_')) {
        const phase = endpointRole(labels.phase);
        if (!phase) continue;
        const previous = phases.get(endpoint);
        phases.set(endpoint, previous && previous !== phase ? 'combined' : phase);
      }
    }
  }
  for (const [endpoint, phase] of phases) {
    if (!roles.has(endpoint)) roles.set(endpoint, phase);
  }
  return roles;
}
