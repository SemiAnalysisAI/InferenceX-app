/** AgentX headline metrics from AIPerf's profiling window, never the warmup or per-tick rates. */
import {
  engineKey,
  fraction,
  gaugeStat,
  hasRedactedCollision,
  hostPort,
  parseScrapeCsv,
  rate,
  type Scrape,
  type ScrapeSeries,
  sumByLabel,
  sumStat,
  totalsByEngine,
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

function aliasTotals(rows: ScrapeSeries[]) {
  return rows.map((row) => row.stats.total).sort();
}

// Resolve aliases before role and mirror checks. A spelling can cover only
// some workers; compare the full shard identity before engineStats averages it.
function tokenAliases(scrape: Scrape, engine: Engine) {
  const normalized = new Map(scrape);
  function merge(stem: string) {
    const name = engine + stem;
    const names = [name, `${name}_total`];
    if (engine === 'atom:') names.push(`atom_${stem}`, `atom_${stem}_total`);
    const present = names.filter((key) => scrape.has(key));
    if (present.length < 2) return false;
    for (const key of present) normalized.delete(key);
    const merged = new Map<string, ScrapeSeries[]>();
    for (const key of present) {
      const groups = new Map<string, ScrapeSeries[]>();
      for (const row of scrape.get(key)!) {
        const id = JSON.stringify([row.endpoint, Object.entries(row.labels).toSorted()]);
        const group = groups.get(id) ?? [];
        group.push(row);
        groups.set(id, group);
      }
      for (const [id, rows] of groups) {
        const prior = merged.get(id);
        if (!prior) {
          merged.set(id, rows);
          continue;
        }
        const { endpoint } = rows[0]!;
        if (!endpoint || endpoint.includes('***') || prior.length !== rows.length) return true;
        const previous = aliasTotals(prior);
        if (aliasTotals(rows).some((n, i) => n === undefined || n !== previous[i])) return true;
      }
    }
    normalized.set(name, [...merged.values()].flat());
    return false;
  }
  const promptConflict = merge('prompt_tokens');
  const generationConflict = merge('generation_tokens');
  return { scrape: normalized, promptConflict, generationConflict };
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
  const value = label?.trim().toLowerCase() ?? '';
  if (['prefill', 'context', 'ctx'].includes(value)) return 'prefill';
  if (['decode', 'backend', 'generation', 'gen'].includes(value)) return 'decode';
  if (['frontend', 'router'].includes(value)) return 'router';
  if (['agg', 'aggregate', 'aggregated', 'combined', 'prefill_and_decode'].includes(value))
    return 'combined';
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

export function normalizeEndpointRoles(entries: Iterable<[string, unknown]>) {
  const hints = new Map<string, Role | 'unknown'>();
  for (const [key, value] of entries) {
    const endpoint = hostPort(key);
    const role = typeof value === 'string' ? roleOf(value) : undefined;
    if (!endpoint || endpoint.includes('***') || !role) continue;
    const previous = hints.get(endpoint);
    // The frontend can itself be a declared aggregate worker. Conflicting
    // prefill/decode declarations cannot establish either role.
    if (!previous || previous === role) hints.set(endpoint, role);
    else if (
      (previous === 'combined' && role === 'router') ||
      (previous === 'router' && role === 'combined')
    )
      hints.set(endpoint, 'combined');
    else hints.set(endpoint, 'unknown');
  }
  return hints;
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
  const hints = normalizeEndpointRoles(Object.entries(input.endpointRoles ?? {}));
  if (engine === 'trtllm_') {
    for (const [endpoint, role] of trtEndpointRoles(scrape)) roles.set(hostPort(endpoint), role);
  }
  for (const [name, rows] of scrape) {
    for (const row of rows) {
      const { stats } = row;
      const endpoint = hostPort(row.endpoint);
      if (!endpoint || endpoint.includes('***')) continue;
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
        const p = select(scrape, (s) => hostPort(s.endpoint) === endpoint);
        const d = select(scrape, (s) => hostPort(s.endpoint) === other);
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
    const endpoint = hostPort(row.endpoint);
    if (endpoint.includes('***')) return labelled(row);
    const hint = hints.get(endpoint);
    // A proxy can expose the upstream worker's labels verbatim.
    return hint === 'router'
      ? hint
      : (labelled(row) ??
          (hint === 'unknown' ? undefined : hint) ??
          roles.get(endpoint) ??
          markers.get(endpoint));
  };
}

/** Some producer exports alias a worker and frontend before uploading just
 * the router hint. If excluding it breaks an exact pair on both axes, neither
 * interpretation is safe to verify from the 5% coverage screen alone. */
export function ambiguousRouter(
  scrape: Scrape,
  direct: Scrape,
  engine: Engine,
  input: Pick<CounterInput, 'clientPromptTokens' | 'clientGenerationTokens' | 'endpointRoles'>,
): boolean {
  const { clientPromptTokens: prompt, clientGenerationTokens: generation } = input;
  if (
    !prompt ||
    !generation ||
    !Object.values(input.endpointRoles ?? {}).some((r) => roleOf(r) === 'router')
  )
    return false;
  const short = (metric: string, client: number) => {
    const n = counter(direct, engine + metric);
    return (
      n !== null &&
      n < Math.round(client) &&
      counter(scrape, engine + metric) === Math.round(client)
    );
  };
  return short('prompt_tokens', prompt) && short('generation_tokens', generation);
}

// Client and worker windows can differ slightly at the profiling boundary.
const COVERAGE_TOLERANCE = 0.05;
export function agrees(value: number | null, reference: number): boolean {
  return value !== null && Math.abs(value - reference) <= reference * COVERAGE_TOLERANCE;
}

/** Prompt and generation rows of one scope. Null unless every row names its engine. */
function engineSeries(side: Scrape, names: readonly string[]): string[] | null {
  const keys: string[] = [];
  for (const name of names) {
    for (const row of side.get(name) ?? side.get(`${name}_total`) ?? []) {
      if (row.stats.total === undefined) continue;
      if (!row.labels.engine) return null;
      keys.push(JSON.stringify([name, Object.entries(row.labels).toSorted()]));
    }
  }
  return keys.length > 0 && new Set(keys).size === keys.length ? keys.toSorted() : null;
}

const sameKeys = (a: readonly string[] | null, b: readonly string[] | null) =>
  a !== null && b !== null && a.length === b.length && a.every((key, i) => key === b[i]);

interface Resolved {
  scrape: Scrape;
  histogramConflict?: boolean;
  /** The token scope is established, but the copies disagree on reuse. */
  cacheHeld: boolean;
}

const kept = (scrape: Scrape): Resolved => ({ scrape, cacheHeld: false });

/**
 * Two API-server ports of one vLLM process, scraped at different instants.
 * A ratio between the totals proves nothing. Require the same engine-labelled
 * series on both ports, a bit-identical counter for every engine, and each
 * port alone to cover the client on both axes. Then keep one whole port.
 */
function strictCopy(
  a: Scrape,
  b: Scrape,
  promptName: string,
  generationName: string,
  client: number,
  output: number,
): Resolved | null {
  const names = [promptName, generationName];
  if (!sameKeys(engineSeries(a, names), engineSeries(b, names))) return null;
  const closes = (side: Scrape) =>
    agrees(counter(side, promptName), client) && agrees(counter(side, generationName), output);
  if (!closes(a) || !closes(b)) return null;
  const reuseNames = ['vllm:prefix_cache_hits', 'vllm:prefix_cache_queries'];
  const [aIn, bIn] = [byEngine(a, promptName), byEngine(b, promptName)];
  const [aOut, bOut] = [byEngine(a, generationName), byEngine(b, generationName)];
  const aCache = reuseNames.map((metric) => byEngine(a, metric));
  const bCache = reuseNames.map((metric) => byEngine(b, metric));
  if (aIn.size === 0 || aIn.size !== aOut.size || [...aIn.keys()].some((k) => !aOut.has(k)))
    return null;
  const identical = new Set<number>();
  const same = (left: Map<string, number>, right: Map<string, number>, key: string) => {
    const n = left.get(key);
    if (n === undefined || n <= 0 || n !== right.get(key)) return false;
    identical.add(n);
    return true;
  };
  for (const key of aIn.keys()) {
    const tokens = [same(aIn, bIn, key), same(aOut, bOut, key)];
    // A token counter may straddle a request between the two scrapes. A
    // third, independent counter must then tie the pair to one engine.
    const reuse = aCache.map((left, i) => same(left, bCache[i]!, key));
    if (!tokens.every(Boolean) && !reuse.some(Boolean)) return null;
  }
  // Equal small numbers on one engine are not an identity.
  if (identical.size < 2) return null;
  const total = (side: Scrape) => [counter(side, generationName)!, counter(side, promptName)!];
  const [aTotal, bTotal] = [total(a), total(b)];
  // Counters only grow, so the larger copy is the later observation.
  const keepB = bTotal[0]! > aTotal[0]! || (bTotal[0] === aTotal[0] && bTotal[1]! > aTotal[1]!);
  return { scrape: keepB ? b : a, cacheHeld: reuseDiffers(a, b, promptName) };
}

// The point summary reports reuse to 0.01 of a percentage point.
const REUSE_PRECISION = 5e-5;

/** Two observations of the same engines must publish the same reuse. */
function reuseDiffers(
  a: Scrape,
  b: Scrape,
  promptName: string,
  engine: Engine = 'vllm:',
  split = false,
): boolean {
  const reuse = (side: Scrape) => {
    const { gpu, external, cpu, incomplete } = cacheRates(
      engine,
      side,
      counter(side, promptName),
      split,
      null,
    );
    return incomplete ? null : [gpu, external, cpu ?? null];
  };
  const first = reuse(a);
  const other = reuse(b);
  if (!first || !other) return true;
  return first.some((value, i) => {
    const copy = other[i]!;
    return !(
      Object.is(value, copy) ||
      (value !== null && copy !== null && Math.abs(value - copy) < REUSE_PRECISION)
    );
  });
}

/**
 * An aggregate port re-exports every engine that the per-engine endpoints
 * already report. Engine labels, not ports or totals, establish the relation:
 * its series must be exactly the disjoint union of theirs. The engines'
 * own endpoints must cover the client on both axes. The port's values come
 * from another scrape, so withhold any reuse it does not reproduce.
 */
function aggregatePort(
  scrape: Scrape,
  endpoints: readonly string[],
  promptName: string,
  generationName: string,
  client: number,
  output: number,
): Resolved | null {
  const names = [promptName, generationName];
  const series = new Map(
    endpoints.map((endpoint) => [
      endpoint,
      engineSeries(
        select(scrape, (row) => row.endpoint === endpoint),
        names,
      ),
    ]),
  );
  if ([...series.values()].includes(null)) return null;
  // Every endpoint must report both counters for each of its engines.
  const engines = new Map<string, Map<string, number>>();
  for (const endpoint of endpoints) {
    const side = select(scrape, (row) => row.endpoint === endpoint);
    const prompts = byEngine(side, promptName);
    const generations = byEngine(side, generationName);
    if (prompts.size !== generations.size || [...prompts.keys()].some((k) => !generations.has(k)))
      return null;
    engines.set(endpoint, prompts);
  }
  const ports = endpoints.filter((endpoint) => {
    const direct = endpoints.filter((key) => key !== endpoint).flatMap((key) => series.get(key)!);
    return (
      engines.get(endpoint)!.size > 1 &&
      // The port's own series are unique, so equality also rules out a
      // label repeated across the direct endpoints.
      sameKeys(direct.toSorted(), series.get(endpoint)!)
    );
  });
  if (ports.length !== 1) return null;
  const direct = select(scrape, (row) => row.endpoint !== ports[0]);
  const port = select(scrape, (row) => row.endpoint === ports[0]);
  return agrees(counter(direct, promptName), client) &&
    agrees(counter(direct, generationName), output)
    ? { scrape: direct, cacheHeld: reuseDiffers(direct, port, promptName) }
    : null;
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
  return resolveMirrors(scrape, client, output, engine).scrape;
}

export function resolveMirrors(
  scrape: Scrape,
  client?: number,
  output?: number,
  engine: Engine = 'vllm:',
  role?: 'prefill' | 'decode',
): Resolved {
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
      if (total !== null && agrees(total, output) && total * 2 === generated) return kept(direct);
    }
  }
  if (!client || client <= 0 || raw === null || raw <= client * (1 + COVERAGE_TOLERANCE))
    return kept(scrape);
  const vectors = new Map<string, { counters: Set<string>; entries: string[] }>();
  for (const name of [promptName, generationName]) {
    for (const row of scrape.get(name) ?? scrape.get(`${name}_total`) ?? []) {
      if (!row.endpoint || row.endpoint.includes('***REDACTED***') || row.stats.total === undefined)
        continue;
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
  const seen = new Map<string, string>();
  const mirrors = new Map<string, string>();
  let cacheHeld = false;
  // Keep the same representative even when rates differ below reporting precision.
  for (const endpoint of [...vectors.keys()].sort()) {
    const { counters, entries } = vectors.get(endpoint)!;
    if (counters.size !== 2) continue;
    const signature = JSON.stringify(entries.toSorted());
    const first = seen.get(signature);
    if (!first) {
      seen.set(signature, endpoint);
      continue;
    }
    mirrors.set(endpoint, first);
    if (role !== 'decode') {
      const side = (key: string) => select(scrape, (row) => row.endpoint === key);
      cacheHeld ||= reuseDiffers(
        side(first),
        side(endpoint),
        promptName,
        engine,
        role === 'prefill',
      );
    }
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
          if (Math.abs(n - other) <= 0.01 * Math.min(n, other))
            return { scrape: n > other ? a : b, cacheHeld: reuseDiffers(a, b, promptName) };
        }
      }
      const copy = a && b && strictCopy(a, b, promptName, generationName, client, output);
      if (copy) return copy;
    }
    // Some forwarding ports expose the union of several disjoint rank
    // endpoints. Their scrape windows drift. Require a unique partition
    // matching *both* counters rank by rank before dropping a whole endpoint.
    if (!output || !generated || vectors.size < 3 || engine !== 'vllm:') return kept(scrape);
    const halves = agrees(raw / 2, client) && agrees(generated / 2, output);
    const matches = [...vectors.keys()].filter((endpoint) => {
      if (!halves) return false;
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
    if (matches.length === 1) {
      const direct = select(scrape, (row) => row.endpoint !== matches[0]);
      const proxy = select(scrape, (row) => row.endpoint === matches[0]);
      return { scrape: direct, cacheHeld: reuseDiffers(direct, proxy, promptName) };
    }
    return (
      aggregatePort(scrape, [...vectors.keys()], promptName, generationName, client, output) ??
      kept(scrape)
    );
  }
  const unique = new Map(select(scrape, (row) => !mirrors.has(row.endpoint)));
  // Prefill generation is bootstrap work. It must match its copy exactly
  // above, but only decode can be compared with the client's output count.
  if (!agrees(counter(unique, promptName), client)) return kept(scrape);
  if (
    role === 'prefill' ||
    (role === 'decode' && !output) ||
    (output && agrees(counter(unique, generationName), output))
  ) {
    const conflict = reconcileWindowCopies(scrape, unique, mirrors, role);
    return {
      scrape: unique,
      cacheHeld: cacheHeld || conflict === 'finish',
      histogramConflict: conflict === 'histogram',
    };
  }
  return kept(scrape);
}

// The 5% aggregate screen cannot detect a small worker missing from either side.
function incompleteVllmCounters(scrape: Scrape, external: boolean): boolean {
  const prefix = external ? 'vllm:external_prefix_cache_' : 'vllm:prefix_cache_';
  const hits = totalsByEngine(scrape, `${prefix}hits`);
  const queries = totalsByEngine(scrape, `${prefix}queries`);
  if (hits.size === 0 && queries.size === 0) return false;
  const prompts = totalsByEngine(scrape, 'vllm:prompt_tokens');
  // Older exports can omit the entire local query family. Connector queries
  // cover only a subset of prompts, so they cannot use this substitution.
  const expected = !external && queries.size === 0 ? prompts : queries;
  if (!external) {
    for (const [key, n] of prompts) if (n > 0 && !expected.get(key)) return true;
  }
  for (const [key, n] of expected) {
    if (n < 0 || (n > 0 && (!hits.has(key) || (prompts.size > 0 && !prompts.get(key)))))
      return true;
  }
  for (const [key, n] of hits) {
    if (n < 0 || n > (expected.get(key) ?? 0)) return true;
  }
  return false;
}

// A small engine can lose a source bucket without moving the aggregate by 1%.
// A missing zero bucket is harmless if that engine's own partition closes.
function missingVllmSources(scrape: Scrape, name: string, sourceCount: number): boolean {
  const groups = new Map<string, ScrapeSeries[]>();
  for (const row of scrape.get(name) ?? []) {
    if (!row.labels.source || row.stats.total === undefined) continue;
    const key = engineKey(row, 'source');
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  for (const [key, tokens] of totalsByEngine(scrape, 'vllm:prompt_tokens')) {
    if (tokens <= 0) continue;
    const group = groups.get(key);
    if (!group) return true;
    if (
      new Set(group.map((row) => row.labels.source)).size < sourceCount &&
      sumStat(new Map([[name, group]]), name) !== tokens
    )
      return true;
  }
  return false;
}

function incompleteTokenSpeedRanks(scrape: Scrape, histogramHost: boolean): boolean {
  const prefix = 'tokenspeed:prefix_prompt_tokens';
  const rows = scrape.get(prefix) ?? scrape.get(`${prefix}_total`);
  if (!rows?.some((row) => row.labels.dp_rank !== undefined)) return false;

  // DP ranks restart on each prefill worker. Decode admissions have already
  // been excluded; compare each reporting tier to the remaining admissions.
  const admitted = totalsByEngine(scrape, prefix);
  const device = totalsByEngine(scrape, 'tokenspeed:prefix_device_hit_tokens');
  const host = totalsByEngine(scrape, 'tokenspeed:prefix_host_hit_tokens');
  if (histogramHost) {
    for (const row of scrape.get('tokenspeed:prefix_host_hit_ratio') ?? []) {
      if (row.stats.sum !== undefined) host.set(engineKey(row), row.stats.sum);
    }
  }
  for (const [key, tokens] of totalsByEngine(scrape, 'tokenspeed:prompt_tokens')) {
    if (tokens > 0 && !admitted.get(key)) return true;
  }
  for (const tier of [device, host]) {
    if (tier.size === 0) continue;
    for (const [key, tokens] of admitted) {
      if (tokens > 0 && !tier.has(key)) return true;
    }
    for (const [key, hits] of tier) {
      if (hits < 0 || hits > (admitted.get(key) ?? 0)) return true;
    }
  }
  return false;
}

/**
 * Off-GPU hits from the per-tier admission counter (vllm-project/vllm#56318).
 * Null unless every engine's tiers reproduce its own external hits: older
 * images do not export the counter, and one worker without it would understate
 * the host tier.
 */
function vllmOffloadTiers(scrape: Scrape): { host: number; total: number } | null {
  const name = scrape.has('vllm:prompt_tokens_cached_by_source')
    ? 'vllm:prompt_tokens_cached_by_source'
    : 'vllm:prompt_tokens_cached_by_source_total';
  const rows = (scrape.get(name) ?? []).filter(
    (row) => row.labels.source && row.labels.source !== 'device',
  );
  if (rows.length === 0) return null;
  const engines = Map.groupBy(rows, (row) => engineKey(row, 'source'));
  const external = totalsByEngine(scrape, 'vllm:external_prefix_cache_hits');
  const tiers = new Map<string, number>();
  for (const key of new Set([...external.keys(), ...engines.keys()])) {
    const own = sumByLabel(new Map([[name, engines.get(key) ?? []]]), name, 'source');
    const hits = external.get(key);
    if (!own.has('host') || hits === undefined) return null;
    let sum = 0;
    for (const [source, tokens] of own) {
      if (tokens < 0) return null;
      sum += tokens;
      tiers.set(source, (tiers.get(source) ?? 0) + tokens);
    }
    // Both counters advance together at admission. Allow only scrape skew.
    if (Math.abs(sum - hits) > hits * 0.01) return null;
  }
  const host = tiers.get('host') ?? 0;
  // Unknown-tier hits (Mooncake Store, uninstrumented connectors) can hold host
  // hits, so the host tier would be a lower bound. vLLM exports every tier as
  // zero from startup, so a zero is a measurement only if a connector was queried.
  if (tiers.get('external_unspecified')) return null;
  if (host === 0 && !counter(scrape, 'vllm:external_prefix_cache_queries')) return null;
  return { host, total: [...tiers.values()].reduce((sum, n) => sum + n, 0) };
}

function sglangPromptTotals(scrape: Scrape) {
  const byStream = totalsByEngine(scrape, 'sglang:prompt_tokens');
  const cached = scrape.get('sglang:cached_tokens') ?? scrape.get('sglang:cached_tokens_total');
  if (cached?.some((row) => row.labels.is_streaming !== undefined)) return byStream;

  // SGLang splits prompts by streaming mode but normally reports hits per
  // worker. Sum those buckets only after averaging each bucket's TP copies.
  const rows = scrape.get('sglang:prompt_tokens') ?? scrape.get('sglang:prompt_tokens_total');
  const prompts = new Map<string, number>();
  for (const row of rows ?? []) {
    const stream = engineKey(row);
    const tokens = byStream.get(stream);
    if (tokens === undefined) continue;
    byStream.delete(stream);
    const worker = engineKey(row, 'is_streaming');
    prompts.set(worker, (prompts.get(worker) ?? 0) + tokens);
  }
  return prompts;
}

function incompleteSglangTiers(scrape: Scrape, sources: string[]): boolean {
  const prompts = sglangPromptTotals(scrape);
  const cached = (source: string) => totalsByEngine(scrape, 'sglang:cached_tokens', source);
  const totals = cached('total');
  const tiers = sources.map(cached);
  if (totals.size > 0 && tiers.length === 0) return true;
  for (const tier of [...tiers, totals]) {
    for (const [key, hits] of tier) {
      if (hits < 0 || hits > (prompts.get(key) ?? 0)) return true;
    }
  }
  for (const [key, tokens] of prompts) {
    if (tokens <= 0) continue;
    let sum = 0;
    for (const tier of tiers) {
      const hits = tier.get(key);
      if (hits === undefined) return true;
      sum += hits;
    }
    if (sum > tokens || (totals.has(key) && totals.get(key) !== sum)) return true;
  }
  return false;
}

interface CacheRates {
  gpu: number | null;
  external: number | null;
  cpu?: number | null;
  verified?: boolean;
  denominator?: number | null;
  incomplete?: boolean;
}

function cacheRates(
  engine: Engine,
  scrape: Scrape,
  prompt: number | null,
  split: boolean,
  frontendHits: number | null,
): CacheRates {
  const read = (stem: string) => counter(scrape, engine + stem);
  switch (engine) {
    case 'atom:': {
      const full = read('prefix_cache_full_tokens');
      const offload = split ? read('prefix_cache_offload_tokens') : null;
      return {
        denominator: full,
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
        incomplete: incompleteSglangTiers(scrape, [
          ...['device', 'host'].filter((source) => cached.has(source)),
          ...storageTiers.map(([source]) => source),
        ]),
        gpu: rate(cached.get('device') ?? null, prompt),
        cpu: rate(host, prompt),
        external: rate(offGpu, prompt),
      };
    }
    case 'tokenspeed:': {
      // Prefix hits are counted at admission, not at request completion.
      const admitted = read('prefix_prompt_tokens');
      const hostCounter = read('prefix_host_hit_tokens');
      let host = hostCounter;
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
        denominator: admitted,
        incomplete: incompleteTokenSpeedRanks(scrape, hostCounter === null && host !== null),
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
      const positiveTier = (read('prompt_cache_hit_tokens') ?? 0) > 0;
      // A process zero cannot corroborate even a very small positive tier.
      // Only an independently measured frontend can resolve that conflict.
      if (cached === 0 && positiveTier && (frontendHits ?? 0) <= 0)
        return { gpu: null, external: null, incomplete: true };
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
      if (cached === 0 && (frontendHits ?? 0) > 0)
        return { gpu: null, external: null, incomplete: true };
      return { gpu: rate(cached, prompt), external: null };
    }
    case 'vllm:': {
      const sourceName = scrape.has('vllm:prompt_tokens_by_source')
        ? 'vllm:prompt_tokens_by_source'
        : 'vllm:prompt_tokens_by_source_total';
      const bySource = sumByLabel(scrape, sourceName, 'source');
      const total = [...bySource.values()].reduce((sum, n) => sum + n, 0);
      const queries = read('prefix_cache_queries');
      const partial =
        prompt !== null &&
        prompt > 0 &&
        bySource.size > 0 &&
        Math.abs(total - prompt) > prompt * 0.01;
      if (partial) {
        if (
          !queries ||
          Math.abs(queries - prompt) > prompt * 0.01 ||
          read('prefix_cache_hits') === null ||
          ((bySource.get('external_kv_transfer') ?? 0) > 0 &&
            read('external_prefix_cache_hits') === null)
        )
          return { gpu: null, external: null, incomplete: true };
        // Discard the whole partition. Neither tier can borrow a partial bucket.
        bySource.clear();
      }
      if (bySource.size > 0 && missingVllmSources(scrape, sourceName, bySource.size))
        return { gpu: null, external: null, incomplete: true };
      // External queries can cover only GPU misses. Both tiers must use
      // the full source partition or the full local lookup population.
      const denominator = partial ? queries : total || (queries ?? prompt);
      const local = bySource.get('local_cache_hit') ?? read('prefix_cache_hits');
      const reported = bySource.get('external_kv_transfer') ?? read('external_prefix_cache_hits');
      const tiers = vllmOffloadTiers(scrape);
      // Admission and completion can straddle the window edge. Attribute hits
      // to a tier only when both agree, and then take both rates from the tiers.
      const attributed =
        tiers !== null &&
        reported !== null &&
        Boolean(denominator) &&
        Math.abs(tiers.total - reported) <= denominator! * 0.01 &&
        (local ?? 0) + tiers.total <= denominator!;
      const external = attributed ? tiers.total : reported;
      return {
        denominator,
        ...(attributed && { verified: true, cpu: rate(tiers.host, denominator) }),
        incomplete:
          (external !== null && !denominator) ||
          (!bySource.has('local_cache_hit') &&
            Boolean(denominator) &&
            (incompleteVllmCounters(scrape, false) ||
              (!partial && total > 0 && queries !== null && !agrees(queries, total)))) ||
          (!bySource.has('external_kv_transfer') && incompleteVllmCounters(scrape, true)),
        gpu: rate(local, denominator),
        external: rate(external, denominator),
      };
    }
  }
}

const REQUEST_HISTOGRAMS = [
  'vllm:request_prompt_tokens',
  'vllm:request_generation_tokens',
  'sglang:prompt_tokens_histogram',
  'sglang:generation_tokens_histogram',
];

function windowSignature(group: ScrapeSeries[]) {
  return JSON.stringify(
    group
      .map(({ labels, stats }) =>
        JSON.stringify([Object.entries(labels).toSorted(), stats.count, stats.sum, stats.total]),
      )
      .toSorted(),
  );
}

// A mirror may expose only counters. Carry the sole observed series to the
// retained endpoint; never let CSV order decide conflicting observations.
function reconcileWindowCopies(
  scrape: Scrape,
  unique: Map<string, readonly ScrapeSeries[]>,
  mirrors: Map<string, string>,
  role?: Role,
) {
  const names =
    role === 'prefill'
      ? REQUEST_HISTOGRAMS
      : [...REQUEST_HISTOGRAMS, 'vllm:request_success', 'vllm:request_success_total'];
  for (const name of names) {
    const rows = scrape.get(name);
    if (!rows) continue;
    const selected = [...(unique.get(name) ?? [])];
    for (const [copy, first] of mirrors) {
      const incoming = rows.filter((row) => row.endpoint === copy);
      if (incoming.length === 0) continue;
      const existing = selected.filter((row) => row.endpoint === first);
      if (existing.length === 0) {
        selected.push(...incoming.map((row) => ({ ...row, endpoint: first })));
        unique.set(name, selected);
      } else if (windowSignature(existing) !== windowSignature(incoming)) {
        if (!name.startsWith('vllm:request_success')) return 'histogram';
        // Disputed finish reasons cannot attest to an abort. Retain the
        // independent token histograms, but do not choose either finish copy.
        unique.delete('vllm:request_success');
        unique.delete('vllm:request_success_total');
        return 'finish';
      }
    }
  }
  return undefined;
}

const USAGE: Record<Engine, string[]> = {
  'atom:': ['atom:kv_cache_usage_ratio', 'atom_kv_cache_usage_ratio'],
  'vllm:': ['vllm:kv_cache_usage_perc', 'vllm:gpu_cache_usage_perc'],
  'sglang:': ['sglang:token_usage'],
  'tokenspeed:': ['tokenspeed:kv_cache_usage_perc'],
  trtllm_: ['trtllm_kv_cache_utilization'],
};

export function deriveAgentxCounters(input: CounterInput): Counters {
  return deriveAgentxMeasurement(input).values;
}

export function deriveAgentxMeasurement(input: CounterInput): {
  values: Counters;
  scrape: Scrape;
  vllmDecode?: Scrape;
  vllmPrefill?: Scrape;
  sglangLegs?: { prefill: Scrape; decode: Scrape };
  useFrontend?: boolean;
  histogramConflict?: boolean;
} {
  if (!input.csv?.length) return { values: {}, scrape: new Map() };
  const raw = parseScrapeCsv(input.csv.toString('utf8'));
  const engine = engineOf(raw, input.framework);
  if (!engine) return { values: {}, scrape: raw };
  const { scrape, promptConflict, generationConflict } = tokenAliases(raw, engine);
  const role = rolesFor(scrape, engine, input);
  const direct = select(scrape, (row) => role(row) !== 'router');
  const workers = hasEngine(direct, engine) ? direct : scrape;
  const prefill = select(workers, (row) => role(row) === 'prefill');
  const decodeWorkers = select(workers, (row) => role(row) === 'decode');
  const split =
    input.disagg ||
    (prefill.size > 0 && decodeWorkers.size > 0) ||
    (engine === 'tokenspeed:' && decodeWorkers.size > 0);
  if (!split && ambiguousRouter(scrape, direct, engine, input)) {
    return {
      values: {
        server_token_coverage_mismatch: 1,
        server_gpu_cache_hit_rate: null,
        server_cpu_cache_hit_rate: null,
        server_external_cache_hit_rate: null,
      },
      scrape,
    };
  }
  // Compare copies only within an identified role. The same prompt is
  // legitimately reported once on each side of a transfer.
  const resolved = split
    ? resolveMirrors(prefill, input.clientPromptTokens, undefined, engine, 'prefill')
    : resolveMirrors(workers, input.clientPromptTokens, input.clientGenerationTokens, engine);
  const resolvedDecode = split
    ? resolveMirrors(
        decodeWorkers,
        input.clientPromptTokens,
        input.clientGenerationTokens,
        engine,
        'decode',
      )
    : kept(decodeWorkers);
  const decode = resolvedDecode.scrape;
  const histogramConflict = resolved.histogramConflict || resolvedDecode.histogramConflict;
  // TokenSpeed marks only decode. Prefer a positive prefill identification when available.
  const scope =
    split && !hasEngine(prefill, engine) && hasEngine(decode, engine)
      ? select(workers, (row) => role(row) !== 'decode')
      : resolved.scrape;
  let all = split ? workers : scope;
  if (split && (resolved.scrape !== prefill || decode !== decodeWorkers)) {
    // Some engines sum generation across both roles, including bootstrap work.
    const combined = new Map(
      select(workers, (row) => role(row) !== 'prefill' && role(row) !== 'decode'),
    );
    for (const leg of [resolved.scrape, decode]) {
      for (const [name, rows] of leg) combined.set(name, [...(combined.get(name) ?? []), ...rows]);
    }
    all = combined;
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
  // Prefill can report a bootstrap token separately. When the decode
  // counter covers the whole client window, adding bootstrap again biases
  // short responses. Keep both observations available as worker diagnostics.
  const decodeCovers =
    split &&
    input.clientGenerationTokens !== undefined &&
    agrees(counter(decode, `${engine}generation_tokens`), input.clientGenerationTokens);
  const generationScope =
    split && (engine === 'vllm:' || engine === 'sglang:' || decodeCovers) ? decode : all;
  const totalGeneration =
    frontendGeneration ?? counter(generationScope, `${engine}generation_tokens`);
  const usage = fraction(
    gaugeStat(all, USAGE[engine]) ?? gaugeStat(scrape, 'dynamo_component_gpu_cache_usage_percent'),
  );
  const out: Counters = {};
  if (!useFrontend && (promptConflict || generationConflict)) {
    out.server_token_coverage_mismatch = 1;
    if (promptConflict) out.total_prompt_tokens = null;
    if (generationConflict) out.total_generation_tokens = null;
  }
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
  const collisions = [...workers].filter(
    ([name, rows]) => /tokens|cache_hits|cache_queries/u.test(name) && hasRedactedCollision(rows),
  );
  if (totalPrompt === null && collisions.some(([name]) => name.includes('prompt_tokens')))
    out.total_prompt_tokens = null;
  if (totalGeneration === null && collisions.some(([name]) => name.includes('generation_tokens')))
    out.total_generation_tokens = null;

  const rates = cacheRates(
    engine,
    scope,
    prompt ?? (split && engine !== 'trtllm_' ? null : frontendPrompt),
    split,
    useFrontend && engine === 'trtllm_' ? counter(scrape, 'dynamo_frontend_cached_tokens') : null,
  );
  const { gpu, external, denominator } = rates;
  // Only explicit host counters establish CPU residency. External can include storage.
  const cpu = engine === 'tokenspeed:' ? external : (rates.cpu ?? null);
  const expected = prompt ?? reference ?? transferred;
  // ATOM and TokenSpeed count admissions, which can exceed completed prompts.
  const shortCache =
    denominator !== null &&
    denominator !== undefined &&
    (expected === null
      ? split
      : engine === 'vllm:'
        ? !agrees(denominator, expected)
        : denominator < expected * (1 - COVERAGE_TOLERANCE));
  const unscopedHits =
    split &&
    gpu === null &&
    external === null &&
    [...workers.keys()].some((name) =>
      /cached_tokens|cache_hits|hit_tokens|prompt_tokens_by_source|offload_tokens/u.test(name),
    );
  if (
    partial ||
    incompletePrompt ||
    promptConflict ||
    generationConflict ||
    resolved.cacheHeld ||
    histogramConflict ||
    collisions.length > 0 ||
    rates.incomplete ||
    shortCache ||
    unscopedHits ||
    (gpu ?? 0) + (external ?? cpu ?? 0) > 1 + 1e-9 ||
    [gpu, external, cpu].some((n) => n !== null && bounded(n) === null)
  ) {
    out.server_gpu_cache_hit_rate = null;
    out.server_cpu_cache_hit_rate = null;
    out.server_external_cache_hit_rate = null;
  } else {
    if (rates.verified) out.server_cache_tiers_verified = 1;
    if (gpu !== null) out.server_gpu_cache_hit_rate = gpu;
    if (cpu !== null) out.server_cpu_cache_hit_rate = cpu;
    if (external !== null) out.server_external_cache_hit_rate = external;
  }
  // Keep independent frontend observations, but never sum a discarded
  // worker mirror back into the request-window proof.
  const vllmDecode = engine === 'vllm:' && !histogramConflict ? generationScope : undefined;
  const vllmPrefill = split && vllmDecode && !partial ? resolved.scrape : undefined;
  const sglangLegs =
    split && engine === 'sglang:' && !partial && !histogramConflict
      ? { prefill: resolved.scrape, decode }
      : undefined;
  if (all === workers)
    return { values: out, scrape, vllmDecode, vllmPrefill, sglangLegs, useFrontend };
  const window = new Map(scrape);
  for (const name of scrape.keys()) {
    if (!name.startsWith(engine)) continue;
    const rows = all.get(name);
    if (rows) window.set(name, rows);
    else window.delete(name);
  }
  if (histogramConflict) for (const name of REQUEST_HISTOGRAMS) window.delete(name);
  return {
    values: out,
    scrape: window,
    vllmDecode,
    vllmPrefill,
    sglangLegs,
    useFrontend,
    histogramConflict: !useFrontend && histogramConflict,
  };
}
