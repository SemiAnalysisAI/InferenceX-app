/** AgentX headline metrics from AIPerf's profiling window, never the warmup or per-tick rates. */
import {
  fraction,
  gaugeStat,
  parseScrapeCsv,
  rate,
  type Scrape,
  type ScrapeSeries,
  sumByLabel,
  sumStat,
  trtEndpointRoles,
} from './agentx-server-metrics/scrape';

interface CounterInput {
  csv: Buffer | null;
  framework: string;
  disagg: boolean;
  /** A coverage check only. Never substitute a client estimate for a server counter. */
  clientPromptTokens?: number;
  endpointRoles?: Record<string, string>;
}

type Role = 'prefill' | 'decode' | 'combined' | 'router';
type Engine = 'vllm:' | 'atom:' | 'tokenspeed:' | 'sglang:' | 'trtllm_';
type Counters = Partial<Record<string, number | null>>;

function engineOf(scrape: Scrape, framework: string): Engine | null {
  const names = [...scrape.keys()];
  const has = (prefix: string) => names.some((name) => name.startsWith(prefix));
  if (has('trtllm_')) return 'trtllm_';
  if (has('atom:') || has('atom_')) return 'atom:';
  if (has('sglang:')) return 'sglang:';
  if (has('tokenspeed:')) return 'tokenspeed:';
  if (has('vllm:') || has('dynamo_') || framework.startsWith('dynamo-')) return 'vllm:';
  return null;
}

function select(scrape: Scrape, keep: (series: ScrapeSeries) => boolean): Scrape {
  const selected = new Map<string, ScrapeSeries[]>();
  for (const [name, rows] of scrape) {
    const filtered = rows.filter(keep);
    if (filtered.length > 0) selected.set(name, filtered);
  }
  return selected;
}

function hasEngine(scrape: Scrape, engine: Engine): boolean {
  return [...scrape.keys()].some(
    (name) => name.startsWith(engine) || (engine === 'atom:' && name.startsWith('atom_')),
  );
}

/** Prometheus raw names and AIPerf counter-family names are aliases, not extra work. */
function counter(scrape: Scrape, name: string): number | null {
  const total = `${name}_total`;
  if (name.startsWith('atom:')) {
    const mesh = name.replace('atom:', 'atom_');
    return sumStat(scrape, [name, total, mesh, `${mesh}_total`]);
  }
  return name.startsWith('trtllm_')
    ? (sumStat(scrape, total) ?? sumStat(scrape, name))
    : (sumStat(scrape, name) ?? sumStat(scrape, total));
}

function roleOf(label?: string): Role | undefined {
  const value = label?.toLowerCase() ?? '';
  if (['prefill', 'context', 'ctx'].includes(value)) return 'prefill';
  if (['decode', 'backend', 'generation', 'gen'].includes(value)) return 'decode';
  if (['frontend', 'router'].includes(value)) return 'router';
  if (['agg', 'aggregated', 'combined', 'prefill_and_decode'].includes(value)) return 'combined';
  return undefined;
}

function labelled({ labels }: ScrapeSeries): Role | undefined {
  return (
    roleOf(labels.disaggregation_mode) ??
    roleOf(labels.engine_type) ??
    roleOf(labels.engine_role) ??
    roleOf(labels.dynamo_component) ??
    roleOf(labels.component) ??
    roleOf(labels.role)
  );
}

function hostPort(endpoint: string): string {
  return endpoint.replace(/^https?:\/\//iu, '').split('/')[0]!;
}

export function rolesFor(
  scrape: Scrape,
  engine: Engine,
  input: Pick<CounterInput, 'disagg' | 'endpointRoles'>,
) {
  const roles = new Map<string, Role>();
  const markers = new Map<string, Role>();
  const hints = new Map<string, Role>();
  for (const [key, value] of Object.entries(input.endpointRoles ?? {})) {
    // Two redacted hosts can share the same port and thus the same placeholder.
    const hint = roleOf(value);
    if (hint && !key.includes('***REDACTED***')) hints.set(hostPort(key), hint);
  }
  if (engine === 'trtllm_') {
    for (const [endpoint, role] of trtEndpointRoles(scrape)) roles.set(endpoint, role);
  }
  for (const [name, rows] of scrape) {
    for (const row of rows) {
      const { endpoint, stats } = row;
      if (!endpoint || endpoint.includes('***REDACTED***')) continue;
      const role = labelled(row);
      if (role) roles.set(endpoint, role);
      if (
        name === 'tokenspeed:decode_prefix_prompt_tokens' ||
        name === 'tokenspeed:decode_prefix_prompt_tokens_total'
      ) {
        markers.set(endpoint, 'decode');
      }
      if (!input.disagg) continue;
      // The histogram may be exported by several ranks. One positive
      // observation is enough to establish that this endpoint ran prefill.
      if (
        (name === 'atom:prefill_batch_tokens' || name === 'atom_prefill_batch_tokens') &&
        stats.count !== undefined &&
        (stats.count > 0 || !markers.has(endpoint))
      ) {
        markers.set(endpoint, stats.count > 0 ? 'prefill' : 'decode');
      }
      // Older llm-d exports have no role metadata. Only the decode workers
      // spend time decoding; an empty histogram is not evidence of either role.
      if (
        name === 'vllm:request_decode_time_seconds' &&
        (stats.count ?? 0) > 0 &&
        stats.sum !== undefined &&
        stats.sum >= 0 &&
        (stats.sum > 0 || !markers.has(endpoint))
      ) {
        markers.set(endpoint, stats.sum > 0 ? 'decode' : 'prefill');
      }
    }
  }
  return (row: ScrapeSeries) => {
    if (row.endpoint.includes('***REDACTED***')) return labelled(row);
    const hint = hints.get(hostPort(row.endpoint));
    // A proxy can expose the upstream worker's labels verbatim.
    return hint === 'router'
      ? hint
      : (labelled(row) ?? hint ?? roles.get(row.endpoint) ?? markers.get(row.endpoint));
  };
}

// Client and worker windows can differ slightly at the profiling boundary.
const COVERAGE_TOLERANCE = 0.05;
function agrees(value: number | null, reference: number): boolean {
  return value !== null && Math.abs(value - reference) <= reference * COVERAGE_TOLERANCE;
}

/**
 * AIPerf can scrape both a vLLM worker and its unlabelled forwarding port.
 * Require the entire per-engine prompt AND generation vectors to match, and
 * the independent client count to confirm that just one copy was served.
 * Never deduplicate individual engines by rank, port or equal totals alone.
 */
function withoutMirrors(scrape: Scrape, client: number | undefined): Scrape {
  if (!client || client <= 0) return scrape;
  const raw = counter(scrape, 'vllm:prompt_tokens');
  if (raw === null || raw <= client * (1 + COVERAGE_TOLERANCE)) return scrape;
  const vectors = new Map<string, { counters: Set<string>; entries: string[] }>();
  for (const name of ['vllm:prompt_tokens', 'vllm:generation_tokens']) {
    for (const row of scrape.get(name) ?? scrape.get(`${name}_total`) ?? []) {
      if (!row.endpoint || row.stats.total === undefined) continue;
      const vector = vectors.get(row.endpoint) ?? {
        counters: new Set<string>(),
        entries: [] as string[],
      };
      vector.counters.add(name);
      vector.entries.push(
        JSON.stringify([name, Object.entries(row.labels).toSorted(), row.stats.total]),
      );
      vectors.set(row.endpoint, vector);
    }
  }
  const seen = new Set<string>();
  const mirrors = new Set<string>();
  for (const [endpoint, { counters, entries }] of vectors) {
    if (counters.size !== 2) continue;
    const signature = JSON.stringify(entries.toSorted());
    if (seen.has(signature)) mirrors.add(endpoint);
    seen.add(signature);
  }
  if (mirrors.size === 0) return scrape;
  const unique = select(scrape, (row) => !mirrors.has(row.endpoint));
  return agrees(counter(unique, 'vllm:prompt_tokens'), client) ? unique : scrape;
}

function cacheRates(engine: Engine, scrape: Scrape, prompt: number | null, split: boolean) {
  const read = (stem: string) => counter(scrape, engine + stem);
  switch (engine) {
    case 'atom:': {
      const full = read('prefix_cache_full_tokens');
      const offload = split ? read('prefix_cache_offload_tokens') : null;
      return {
        gpu: rate(read('prefix_cache_cached_tokens'), full),
        external: rate(offload ?? read('lmcache_loaded_tokens'), full),
      };
    }
    case 'sglang:': {
      const cached = sumByLabel(
        scrape,
        scrape.has('sglang:cached_tokens') ? 'sglang:cached_tokens' : 'sglang:cached_tokens_total',
        'cache_source',
      );
      // SGLang creates the host series only after the first HiCache hit.
      const configured = (gaugeStat(scrape, 'sglang:hicache_host_total_tokens') ?? 0) > 0;
      const host = cached.get('host') ?? (configured && cached.size > 0 ? 0 : null);
      // Mooncake/HiCache L3 hits arrive as cache_source=storage: off-GPU, but not CPU memory.
      const storage = cached.get('storage') ?? null;
      const offGpu = storage === null ? host : (host ?? 0) + storage;
      return {
        gpu: rate(cached.get('device') ?? null, prompt),
        cpu: rate(host, prompt),
        external: rate(offGpu, prompt),
      };
    }
    case 'tokenspeed:': {
      // Prefix hits are counted at admission, not at request completion.
      const admitted = read('prefix_prompt_tokens');
      let host = read('prefix_host_hit_tokens');
      if (
        host === null &&
        scrape
          .get('tokenspeed:host_cache_blocks')
          ?.some(
            (row) =>
              row.labels.state === 'total' &&
              (row.stats.max ?? row.stats.avg ?? row.stats.total ?? 0) > 0,
          )
      ) {
        host = sumStat(scrape, 'tokenspeed:prefix_host_hit_ratio', undefined, ['sum']);
      }
      return {
        gpu: rate(read('prefix_device_hit_tokens'), admitted),
        external: rate(host, admitted),
      };
    }
    case 'trtllm_': {
      const reused = read('kv_cache_reused_blocks');
      const missed = read('kv_cache_missed_blocks');
      const blocks = reused !== null && missed !== null ? reused + missed : null;
      return {
        gpu:
          rate(read('prompt_cached_tokens'), prompt) ??
          rate(reused, blocks) ??
          fraction(gaugeStat(scrape, 'trtllm_kv_cache_hit_rate', 'avg')),
        external: null,
      };
    }
    case 'vllm:': {
      const bySource = sumByLabel(
        scrape,
        scrape.has('vllm:prompt_tokens_by_source')
          ? 'vllm:prompt_tokens_by_source'
          : 'vllm:prompt_tokens_by_source_total',
        'source',
      );
      const total = [...bySource.values()].reduce((sum, n) => sum + n, 0);
      return {
        gpu:
          rate(bySource.get('local_cache_hit') ?? null, total) ??
          rate(read('prefix_cache_hits'), read('prefix_cache_queries')),
        external:
          rate(bySource.get('external_kv_transfer') ?? null, total) ??
          rate(read('external_prefix_cache_hits'), read('external_prefix_cache_queries')),
      };
    }
  }
}

const USAGE: Record<Engine, string[]> = {
  'atom:': ['atom:kv_cache_usage_ratio', 'atom_kv_cache_usage_ratio'],
  'vllm:': ['vllm:kv_cache_usage_perc', 'vllm:gpu_cache_usage_perc'],
  'sglang:': ['sglang:token_usage'],
  'tokenspeed:': ['tokenspeed:kv_cache_usage_perc'],
  trtllm_: ['trtllm_kv_cache_utilization'],
};

export function deriveAgentxCounters(input: CounterInput): Counters {
  if (!input.csv?.length) return {};
  const scrape = parseScrapeCsv(input.csv.toString('utf8'));
  const engine = engineOf(scrape, input.framework);
  if (!engine || scrape.size === 0) return {};
  const role = rolesFor(scrape, engine, input);
  const direct = select(scrape, (row) => role(row) !== 'router');
  const workers = hasEngine(direct, engine) ? direct : scrape;
  const prefill = select(workers, (row) => role(row) === 'prefill');
  const decode = select(workers, (row) => role(row) === 'decode');
  const split =
    input.disagg ||
    (prefill.size > 0 && decode.size > 0) ||
    (engine === 'tokenspeed:' && decode.size > 0);
  const all =
    engine === 'vllm:' && !split ? withoutMirrors(workers, input.clientPromptTokens) : workers;
  let scope = all;
  if (split) {
    // TokenSpeed marks only decode. Prefer a positive prefill identification when available.
    scope =
      hasEngine(prefill, engine) || !hasEngine(decode, engine)
        ? prefill
        : select(workers, (row) => role(row) !== 'decode');
  }
  const prompt = counter(scope, `${engine}prompt_tokens`);
  const transferred = split ? counter(decode, `${engine}prompt_tokens`) : null;
  const frontend = engine === 'vllm:' || engine === 'trtllm_';
  const frontendPrompt = frontend ? counter(scrape, 'dynamo_frontend_input_sequence_tokens') : null;
  const frontendGeneration = frontend ? counter(scrape, 'dynamo_frontend_output_tokens') : null;
  const reference = input.clientPromptTokens || frontendPrompt;
  // A missing prefill shard invalidates both cache numerators and denominators.
  // Never fill the gap with decode hits: those include transferred KV.
  const incompletePrompt =
    prompt !== null &&
    (reference !== null && reference > 0
      ? !agrees(prompt, reference)
      : transferred !== null && prompt < transferred * (1 - COVERAGE_TOLERANCE));
  const partial = split && (!hasEngine(scope, engine) || incompletePrompt);
  const completeDecode = reference && agrees(transferred, reference) ? transferred : null;
  const totalPrompt = frontendPrompt ?? (partial ? completeDecode : (prompt ?? completeDecode));
  // In P/D, SGLang and vLLM prefill report one token per request in addition
  // to the decode workers' output counters (InferenceX #5339).
  const generationScope = split && (engine === 'vllm:' || engine === 'sglang:') ? decode : all;
  const totalGeneration =
    frontendGeneration ?? counter(generationScope, `${engine}generation_tokens`);
  const usage = fraction(
    gaugeStat(all, USAGE[engine]) ?? gaugeStat(scrape, 'dynamo_component_gpu_cache_usage_percent'),
  );
  const out: Counters = {};
  if (totalPrompt !== null && totalPrompt >= 0) out.total_prompt_tokens = Math.round(totalPrompt);
  else if (partial && counter(workers, `${engine}prompt_tokens`) !== null) {
    // An absent key preserves a legacy-only metric; null rejects a known bad roll-up.
    out.total_prompt_tokens = null;
  }
  if (totalGeneration !== null && totalGeneration >= 0)
    out.total_generation_tokens = Math.round(totalGeneration);
  if (usage !== null && usage >= 0 && usage <= 1) out.gpu_kv_cache_usage_pct = usage;
  if (partial) {
    out.server_gpu_cache_hit_rate = null;
    out.server_cpu_cache_hit_rate = null;
    out.server_external_cache_hit_rate = null;
  } else {
    const rates: { gpu: number | null; external: number | null; cpu?: number | null } = cacheRates(
      engine,
      scope,
      prompt ?? (split ? null : frontendPrompt),
      split,
    );
    const { gpu, external } = rates;
    const cpu = rates.cpu === undefined ? external : rates.cpu;
    if (gpu !== null) out.server_gpu_cache_hit_rate = gpu >= 0 && gpu <= 1 ? gpu : null;
    const bounded = (value: number) => (value >= 0 && value <= 1 ? value : null);
    if (cpu !== null) out.server_cpu_cache_hit_rate = bounded(cpu);
    if (external !== null) out.server_external_cache_hit_rate = bounded(external);
  }
  return out;
}
