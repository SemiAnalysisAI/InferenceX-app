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
  clientGenerationTokens?: number;
  endpointRoles?: Record<string, string>;
}

type Role = 'prefill' | 'decode' | 'combined' | 'router';
type Engine = 'vllm:' | 'atom:' | 'tokenspeed:' | 'sglang:' | 'trtllm_';
type Counters = Partial<Record<string, number | null>>;

const batches = (rows: Scrape) =>
  sumStat(rows, ['atom:prefill_batch_tokens', 'atom_prefill_batch_tokens'], undefined, ['count']) ??
  0;
const byEngine = (s: Scrape, metric: string) =>
  sumByLabel(s, s.has(metric) ? metric : `${metric}_total`, 'engine');
const bounded = (value: number) => (value >= 0 && value <= 1 ? value : null);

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
  input: Pick<
    CounterInput,
    'disagg' | 'endpointRoles' | 'clientGenerationTokens' | 'clientPromptTokens'
  >,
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
  // Some ATOM decode workers record a handful of prefill batches, too. Two
  // positive markers alone do not identify a role. Require independent evidence
  // for both complete legs before assigning an otherwise ambiguous pair.
  if (
    engine === 'atom:' &&
    input.disagg &&
    markers.size > 1 &&
    ![...markers.values()].includes('decode')
  ) {
    const endpoints = [...markers.keys()];
    markers.clear();
    if (endpoints.length === 2 && input.clientPromptTokens && input.clientGenerationTokens) {
      for (const endpoint of endpoints) {
        const other = endpoints.find((key) => key !== endpoint)!;
        const p = select(scrape, (s) => s.endpoint === endpoint);
        const d = select(scrape, (s) => s.endpoint === other);
        const pGeneration = counter(p, 'atom:generation_tokens');
        if (
          batches(p) > 10 * batches(d) &&
          pGeneration !== null &&
          pGeneration < 0.05 * input.clientGenerationTokens &&
          agrees(counter(d, 'atom:generation_tokens'), input.clientGenerationTokens) &&
          agrees(counter(p, 'atom:prompt_tokens'), input.clientPromptTokens)
        ) {
          markers.set(endpoint, 'prefill');
          markers.set(other, 'decode');
        }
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
export function agrees(value: number | null, reference: number): boolean {
  return value !== null && Math.abs(value - reference) <= reference * COVERAGE_TOLERANCE;
}

/**
 * AIPerf can scrape both a vLLM worker and its unlabelled forwarding port.
 * Require the entire per-engine prompt AND generation vectors to match, and
 * the independent client count to confirm that just one copy was served.
 * Never deduplicate individual engines by rank, port or equal totals alone.
 */
export function withoutMirrors(
  scrape: Scrape,
  client?: number,
  output?: number,
  engine: Engine = 'vllm:',
): Scrape {
  const promptName = `${engine}prompt_tokens`;
  const generationName = `${engine}generation_tokens`;
  const raw = counter(scrape, promptName);
  const generated = counter(scrape, generationName);
  if (raw === null && engine === 'trtllm_' && output && generated && generated > output * 1.9) {
    // Legacy TRT can expose only generation on both loopback and its
    // advertised address. Never infer a replica count from the ratio alone.
    const rows = scrape.get(generationName) ?? scrape.get(`${generationName}_total`) ?? [];
    const hosts = new Set(rows.map((row) => row.endpoint));
    const local = [...hosts].filter((host) => /^(?:localhost|127\.0\.0\.1):/u.test(hostPort(host)));
    if (hosts.size === 2 && local.length === 1) {
      const direct = select(scrape, (row) => row.endpoint !== local[0]);
      const total = counter(direct, generationName);
      if (total !== null && agrees(total, output) && total * 2 === generated) return direct;
    }
  }
  if (!client || client <= 0 || raw === null || raw <= client * (1 + COVERAGE_TOLERANCE))
    return scrape;
  const vectors = new Map<string, { counters: Set<string>; entries: string[] }>();
  for (const name of [promptName, generationName]) {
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
  if (mirrors.size === 0) {
    // Staggered scrapes can straddle one rank's last prefill. Require the
    // exact generation vector, including every rank and non-rank label,
    // and all but one identical prompt observations. Independent workers
    // with merely similar throughput must remain separate.
    if (vectors.size === 2 && output && engine === 'vllm:') {
      const [left, right] = [...vectors.keys()];
      const sides = [left, right].map((endpoint) =>
        select(scrape, (row) => row.endpoint === endpoint),
      );
      const [a, b] = sides;
      if (
        a &&
        b &&
        sides.every(
          (side) =>
            agrees(counter(side, promptName), client) &&
            agrees(counter(side, generationName), output),
        )
      ) {
        const aOut = byEngine(a, generationName),
          bOut = byEngine(b, generationName);
        const aIn = byEngine(a, promptName),
          bIn = byEngine(b, promptName);
        const exactGenerations =
          new Set(aOut.values()).size >= 2 &&
          [...aOut.values()].every((v) => v > 0) &&
          aOut.size === bOut.size &&
          [...aOut].every(([k, n]) => bOut.get(k) === n);
        const differing = [...aIn].filter(([k, n]) => bIn.get(k) !== n);
        const labels = (side: Scrape) =>
          [promptName, generationName]
            .flatMap((metric) =>
              (side.get(metric) ?? side.get(`${metric}_total`) ?? [])
                .filter((row) => row.stats.total !== undefined)
                .map((row) => JSON.stringify([metric, Object.entries(row.labels).toSorted()])),
            )
            .toSorted();
        if (
          exactGenerations &&
          aIn.size === aOut.size &&
          aIn.size === bIn.size &&
          [...aIn.keys()].every((k) => aOut.has(k) && bIn.has(k)) &&
          differing.length === 1 &&
          JSON.stringify(labels(a)) === JSON.stringify(labels(b))
        ) {
          const [k, n] = differing[0]!;
          const other = bIn.get(k)!;
          if (Math.abs(n - other) <= 0.01 * Math.min(n, other)) return n > other ? a : b;
        }
      }
    }
    // Some forwarding ports expose the union of several disjoint rank
    // endpoints. Their scrape windows drift. Require a unique partition
    // matching *both* counters rank by rank before dropping a whole endpoint.
    if (
      !output ||
      !generated ||
      !agrees(raw / 2, client) ||
      !agrees(generated / 2, output) ||
      vectors.size < 3 ||
      engine !== 'vllm:'
    )
      return scrape;
    const matches = [...vectors.keys()].filter((endpoint) => {
      const proxy = select(scrape, (row) => row.endpoint === endpoint);
      const direct = select(scrape, (row) => row.endpoint !== endpoint);
      return [promptName, generationName].every((metric) => {
        const first = byEngine(proxy, metric);
        const second = byEngine(direct, metric);
        const ref = metric === promptName ? client : output;
        return (
          first.size > 1 &&
          first.size === second.size &&
          agrees(counter(direct, metric), ref) &&
          agrees(counter(proxy, metric), ref) &&
          [...first].every(([key, n]) => second.has(key) && agrees(n, second.get(key)!))
        );
      });
    });
    return matches.length === 1 ? select(scrape, (row) => row.endpoint !== matches[0]) : scrape;
  }
  const unique = select(scrape, (row) => !mirrors.has(row.endpoint));
  return agrees(counter(unique, promptName), client) &&
    output &&
    agrees(counter(unique, generationName), output)
    ? unique
    : scrape;
}

function cacheRates(
  engine: Engine,
  scrape: Scrape,
  prompt: number | null,
  split: boolean,
  frontendHits: number | null,
) {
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
      const storageTiers = [...cached].filter(
        ([name]) => name === 'storage' || name.startsWith('storage_'),
      );
      const storage =
        storageTiers.length > 0 ? storageTiers.reduce((sum, [, n]) => sum + n, 0) : null;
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
      // A new export can contain process-level zeros AND working tier
      // counters. Count levels once and check against a separate token
      // observation. Neither block reuse nor a lifetime gauge is token reuse.
      const tiers = sumByLabel(
        scrape,
        scrape.has('trtllm_prompt_cache_hit_tokens')
          ? 'trtllm_prompt_cache_hit_tokens'
          : 'trtllm_prompt_cache_hit_tokens_total',
        'cache_tier',
      );
      const cached = read('prompt_cached_tokens');
      if (tiers.size > 0 && prompt && prompt > 0) {
        const sum = [...tiers.values()].reduce((a, b) => a + b, 0);
        const check = frontendHits ?? cached;
        if (
          check !== null &&
          check >= 0 &&
          check <= prompt &&
          Math.abs(check - sum) <= prompt * 0.01 &&
          (!cached || Math.abs(cached - sum) <= prompt * 0.01) &&
          sum <= prompt &&
          tiers.has('gpu') &&
          [...tiers.values()].every((n) => n >= 0)
        ) {
          const gpu = tiers.get('gpu')!;
          return {
            verified: true,
            gpu: gpu / prompt,
            cpu: rate(tiers.get('host') ?? null, prompt),
            external: tiers.size > 1 ? (sum - gpu) / prompt : null,
          };
        }
      }
      if (cached === 0 && frontendHits && frontendHits > 0)
        return { gpu: Number.NaN, external: null };
      return { gpu: rate(cached, prompt), external: null };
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
      if (prompt && total && Math.abs(total - prompt) > prompt * 0.01) {
        const queries = read('prefix_cache_queries');
        const hits = read('prefix_cache_hits');
        return {
          gpu:
            queries && hits !== null && Math.abs(queries - prompt) <= prompt * 0.01
              ? hits / queries
              : Number.NaN,
          external: null,
        };
      }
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
  const all = split
    ? workers
    : withoutMirrors(workers, input.clientPromptTokens, input.clientGenerationTokens, engine);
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
  // A frontend can cover only a subset of the traffic. Choose a coherent
  // pair, never a frontend input spliced onto an unrelated worker output.
  const feIn = counter(scrape, 'dynamo_frontend_input_sequence_tokens');
  const feOut = counter(scrape, 'dynamo_frontend_output_tokens');
  const useFrontend =
    feIn !== null &&
    feOut !== null &&
    input.clientPromptTokens !== undefined &&
    input.clientPromptTokens > 0 &&
    agrees(feIn, input.clientPromptTokens) &&
    input.clientGenerationTokens !== undefined &&
    input.clientGenerationTokens > 0 &&
    agrees(feOut, input.clientGenerationTokens);
  const frontendPrompt = useFrontend ? feIn : null;
  const frontendGeneration = useFrontend ? feOut : null;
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
  // ATOM reports a prefill bootstrap token separately. When the decode
  // counter covers the whole client window, adding bootstrap again biases
  // short responses. Keep both observations available as worker diagnostics.
  const atomDecode =
    engine === 'atom:' &&
    input.clientGenerationTokens !== undefined &&
    agrees(counter(decode, 'atom:generation_tokens'), input.clientGenerationTokens);
  const generationScope =
    split && (engine === 'vllm:' || engine === 'sglang:' || atomDecode) ? decode : all;
  const totalGeneration =
    frontendGeneration ?? counter(generationScope, `${engine}generation_tokens`);
  const usage = fraction(
    gaugeStat(all, USAGE[engine]) ?? gaugeStat(scrape, 'dynamo_component_gpu_cache_usage_percent'),
  );
  const out: Counters = {};
  if (
    !useFrontend &&
    feIn !== null &&
    feOut !== null &&
    totalPrompt === null &&
    totalGeneration === null &&
    input.clientPromptTokens &&
    input.clientGenerationTokens
  )
    out.server_token_coverage_mismatch = 1;
  if (!useFrontend && split && !hasEngine(prefill, engine) && !hasEngine(decode, engine)) {
    // Without roles even a nonzero generation sum can pool both legs.
    // Leave both producer totals untouched and protect previous corrections.
    out.server_token_coverage_mismatch = 1;
  } else {
    if (totalPrompt !== null && totalPrompt >= 0) out.total_prompt_tokens = Math.round(totalPrompt);
    else if (partial && counter(workers, `${engine}prompt_tokens`) !== null)
      out.total_prompt_tokens = null;
    if (totalGeneration !== null && totalGeneration >= 0)
      out.total_generation_tokens = Math.round(totalGeneration);
  }
  if (usage !== null && usage >= 0 && usage <= 1) out.gpu_kv_cache_usage_pct = usage;
  if (partial || incompletePrompt) {
    out.server_gpu_cache_hit_rate = null;
    out.server_cpu_cache_hit_rate = null;
    out.server_external_cache_hit_rate = null;
  } else {
    const rates: {
      gpu: number | null;
      external: number | null;
      cpu?: number | null;
      verified?: boolean;
    } = cacheRates(
      engine,
      scope,
      prompt ?? (split && engine !== 'trtllm_' ? null : frontendPrompt),
      split,
      useFrontend && engine === 'trtllm_' ? counter(scrape, 'dynamo_frontend_cached_tokens') : null,
    );
    const { gpu, external } = rates;
    if (rates.verified) out.server_cache_tiers_verified = 1;
    // Only explicit host counters establish CPU residency. vLLM transfer
    // and ATOM offload counters can include remote or storage hits.
    const cpu = engine === 'tokenspeed:' ? external : (rates.cpu ?? null);
    if (gpu !== null) out.server_gpu_cache_hit_rate = gpu >= 0 && gpu <= 1 ? gpu : null;
    if (cpu !== null) out.server_cpu_cache_hit_rate = bounded(cpu);
    if (external !== null) out.server_external_cache_hit_rate = bounded(external);
    if (
      (gpu ?? 0) + (external ?? cpu ?? 0) > 1 + 1e-9 ||
      Object.values({ gpu, external, cpu }).some((n) => n !== null && bounded(n) === null)
    ) {
      out.server_gpu_cache_hit_rate = null;
      out.server_cpu_cache_hit_rate = null;
      out.server_external_cache_hit_rate = null;
    }
  }
  return out;
}
