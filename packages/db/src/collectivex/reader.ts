import { readSwapResults } from './swap-reader';

import type {
  CollectiveXComponent,
  CollectiveXTrials,
  CollectiveXCoverage,
  CollectiveXCoveragePoint,
  CollectiveXDataset,
  CollectiveXEpWorkload,
  CollectiveXKvCase,
  CollectiveXKvLatency,
  CollectiveXKvRow,
  CollectiveXMode,
  CollectiveXOutcome,
  CollectiveXPoint,
  CollectiveXPrecision,
  CollectiveXRunSummary,
  CollectiveXSeries,
  CollectiveXTailPercentiles,
  CollectiveXTerminalStatus,
} from './types';

interface RawCase extends Partial<CollectiveXEpWorkload> {
  case_id?: string;
  backend: string;
  ep: number;
  gpus_per_node: number;
  ladder: string;
  nodes: number;
  mode?: string;
  phase: string;
  precision?: string;
  topology_class: string;
  scale_up_domain: number;
  scale_up_transport: string;
  scale_out_transport: string | null;
  suite?: string;
}

interface RawComponent {
  origin?: string;
  availability: string;
  percentiles_us: CollectiveXTailPercentiles | null;
}

interface RawRow {
  chain_health?: { trials?: CollectiveXTrials | null };
  tokens_per_rank: number;
  global_tokens: number;
  token_rate_at_latency_percentile: CollectiveXTailPercentiles;
  components: Record<string, RawComponent | null>;
  byte_provenance: Record<string, { activation_data_bytes: number; total_logical_bytes?: number }>;
  wire_byte_provenance?: Record<
    string,
    { activation_data_bytes: number; total_logical_bytes?: number }
  >;
}

interface RawKvRow {
  kind: string;
  isl: number;
  page_tokens: number | null;
  batch?: number;
  op: string;
  descs: number;
  req_bytes: number;
  posted_bytes?: number;
  prep_ms?: number;
  latency_ms: CollectiveXKvLatency | null;
  request_ms?: CollectiveXKvLatency | null;
  gbps_p50: number | null;
  gbps_p50_incl_prep?: number;
  verify?: { passed: boolean; detail?: string };
}

interface RawShard {
  provenance?: { source_sha?: string };
  workload?: { ladder_cap?: number | null; ladder_dropped?: number[] };
  version: number | string;
  record_type: 'case-attempt';
  identity: {
    case_id: string;
    case_factors: { sku: string; case: RawCase };
  };
  implementation: {
    name: string;
    library_version?: unknown;
    kernel_generation?: string;
    cuda_graph_replay?: boolean;
    maturity?: unknown;
    transport?: unknown;
  };
  topology?: { network?: unknown };
  runtime: { vendor: string };
  measurement: { rows: RawRow[] };
  outcome: { status: string; reasons?: string[] };
}

interface RawMatrix {
  version: number;
  requested_cases: {
    case: RawCase;
    sku: string;
    disposition: 'runnable' | 'unsupported';
    reason?: string | null;
    detail?: string | null;
  }[];
}

type CollectiveXVendor = CollectiveXSeries['system']['vendor'];

interface SupportedShard {
  shard: RawShard;
  vendor: CollectiveXVendor;
}

export interface CollectiveXNeutralRunMeta {
  run_id: string;
  run_attempt: number;
  generated_at: string;
  conclusion: string | null;
  source_sha: string;
  source_repository?: string;
}

function toSupportedVendor(raw: string): CollectiveXVendor | null {
  const vendor = raw.trim().toLowerCase();
  return vendor === 'amd' || vendor === 'nvidia' ? vendor : null;
}

function matrixOf(value: unknown): RawMatrix {
  const matrix = value as RawMatrix;
  if (!Number.isSafeInteger(matrix?.version) || !Array.isArray(matrix?.requested_cases)) {
    throw new TypeError('invalid CollectiveX matrix');
  }
  return matrix;
}

function shardOf(value: unknown): RawShard | null {
  if ((value as RawShard | null)?.record_type !== 'case-attempt') return null;
  const shard = value as RawShard;
  if (!shard.identity?.case_id || !Array.isArray(shard.measurement?.rows)) {
    throw new TypeError('invalid CollectiveX shard');
  }
  return shard;
}

function toOutcome(status: string): CollectiveXOutcome {
  return ['success', 'unsupported', 'failed', 'invalid', 'diagnostic', 'pending'].includes(status)
    ? (status as CollectiveXOutcome)
    : 'failed';
}

function toTerminalStatus(outcome: CollectiveXOutcome): CollectiveXTerminalStatus {
  return outcome === 'success' ? 'measured' : outcome;
}

function toPrecision(raw: string | undefined): CollectiveXPrecision {
  return raw === 'fp8' ? 'fp8' : 'bf16';
}

function toMode(raw: string | undefined): CollectiveXMode {
  return raw === 'low-latency' ? 'low-latency' : 'normal';
}

function ratesFrom(
  bytes: number,
  latency: CollectiveXTailPercentiles,
  divisor = 1,
): CollectiveXTailPercentiles {
  const rate = (us: number | null) =>
    us !== null && us > 0 ? (bytes / divisor / us) * 1e-3 : null;
  return {
    p50: rate(latency.p50),
    p90: rate(latency.p90),
    p95: rate(latency.p95),
    p99: rate(latency.p99),
  };
}

function mapComponent(
  raw: RawComponent | null | undefined,
  bytes: { activation_data_bytes: number; total_logical_bytes?: number } | undefined,
  ep: number,
): CollectiveXComponent | null {
  if (!raw?.percentiles_us || raw.availability === 'unavailable') return null;
  const payloadBytes = bytes ? (bytes.total_logical_bytes ?? bytes.activation_data_bytes) : null;
  return {
    latency_us: raw.percentiles_us,
    activation_data_rate_gbps_at_latency_percentile: bytes
      ? ratesFrom(bytes.activation_data_bytes, raw.percentiles_us)
      : null,
    payload_data_rate_gbps_at_latency_percentile:
      payloadBytes === null ? null : ratesFrom(payloadBytes, raw.percentiles_us, Math.max(1, ep)),
    payload_bytes: payloadBytes,
  };
}

function mapPoint(row: RawRow, ep: number): CollectiveXPoint {
  const trials = row.chain_health?.trials;
  const period = row.components.pair_period;
  const provenance = row.wire_byte_provenance ?? row.byte_provenance;
  const pair = mapComponent(period, provenance.roundtrip, ep);
  const component = (name: string) => mapComponent(row.components[name], provenance[name], ep);
  return {
    tokens_per_rank: row.tokens_per_rank,
    global_tokens: row.global_tokens,
    components: {
      // The methodology's headline: the steady-state period of back-to-back pairs, which moves
      // the round trip's bytes. Absent from results older than the chained family.
      pair_period: pair && {
        ...pair,
        origin: textOf(period?.origin),
        trials: trials
          ? {
              count: trials.count,
              multimodal: trials.multimodal,
              level_range_fraction: trials.level_range_fraction ?? null,
              tail_excluded_count: trials.tail_excluded_count,
            }
          : null,
      },
      dispatch: component('dispatch'),
      stage: component('stage'),
      combine: component('combine'),
      roundtrip: component('roundtrip'),
    },
    roundtrip_token_rate_at_latency_percentile: row.token_rate_at_latency_percentile,
  };
}

function topologyOf(kase: RawCase) {
  return {
    ep_size: kase.ep,
    nodes: kase.nodes,
    gpus_per_node: kase.gpus_per_node,
    scale_up_domain: kase.scale_up_domain,
    scale_up_transport: kase.scale_up_transport,
    scale_out_transport: kase.scale_out_transport,
    topology_class: kase.topology_class,
  };
}

function libraryVersionOf(shard: RawShard): string | null {
  const version = shard.implementation.library_version;
  return typeof version === 'string' && version.trim() ? version.trim() : null;
}

function dimension(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function epWorkload(kase: Partial<CollectiveXEpWorkload>): CollectiveXEpWorkload {
  return {
    workload: textOf(kase.workload)?.trim() || null,
    routing: textOf(kase.routing)?.trim() || null,
    hidden: dimension(kase.hidden),
    topk: dimension(kase.topk),
    experts: dimension(kase.experts),
  };
}

/** Compare the identity the reader would publish, including missing dimensions. */
export function epWorkloadMismatch(
  left: Partial<CollectiveXEpWorkload>,
  right: Partial<CollectiveXEpWorkload>,
) {
  const actual = epWorkload(left);
  const expected = epWorkload(right);
  for (const field of ['workload', 'routing', 'hidden', 'topk', 'experts'] as const) {
    if (actual[field] !== expected[field]) {
      return { field, actual: actual[field], expected: expected[field] };
    }
  }
  return null;
}

function buildSeries({ shard, vendor }: SupportedShard): CollectiveXSeries {
  const kase = shard.identity.case_factors.case;
  const maturity = shard.implementation.maturity;
  return {
    series_id: shard.identity.case_id,
    ...epWorkload(kase),
    phase: kase.phase === 'prefill' ? 'prefill' : 'decode',
    mode: toMode(kase.mode),
    precision: toPrecision(kase.precision),
    backend: shard.implementation.name,
    library_version: libraryVersionOf(shard),
    source_sha: textOf(shard.provenance?.source_sha),
    kernel_generation: textOf(shard.implementation.kernel_generation),
    cuda_graph_replay:
      typeof shard.implementation.cuda_graph_replay === 'boolean'
        ? shard.implementation.cuda_graph_replay
        : null,
    system: {
      ...topologyOf(kase),
      sku: shard.identity.case_factors.sku,
      vendor,
    },
    points: shard.measurement.rows.map((row) => mapPoint(row, kase.ep)),
    maturity: maturity === 'production' || maturity === 'candidate' ? maturity : null,
  };
}

function ladderTokens(kase: RawCase): number[] {
  const values = kase.ladder
    .split(/\s+/)
    .map(Number)
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  return values.length > 0 ? values : [kase.ep];
}

function reasonId(value: string): string {
  return (
    value
      .toLowerCase()
      .replaceAll(/[^a-z0-9.-]+/g, '-')
      .replace(/^[^a-z0-9]+/, '')
      .slice(0, 96) || 'unknown'
  );
}

function measuredPoints(shard: RawShard, kase: RawCase): CollectiveXCoveragePoint[] {
  const rows = new Map(shard.measurement.rows.map((row) => [row.tokens_per_rank, row]));
  const cap = dimension(shard.workload?.ladder_cap);
  const dropped = shard.workload?.ladder_dropped;
  // Documents older than the ladder record carry neither field; keep inferring their cap.
  const unrecorded = shard.workload?.ladder_cap === undefined && dropped === undefined;
  const largestMeasured = rows.size > 0 ? Math.max(...rows.keys()) : null;
  return ladderTokens(kase).map((tokens) => {
    const row = rows.get(tokens);
    if (row) {
      return {
        tokens_per_rank: tokens,
        global_tokens: row.global_tokens,
        terminal_status: 'measured' as const,
        reason: null,
      };
    }
    const beyondCapacity =
      (Array.isArray(dropped) && dropped.includes(tokens)) ||
      (cap !== null && tokens > cap) ||
      (unrecorded && largestMeasured !== null && tokens > largestMeasured);
    return {
      tokens_per_rank: tokens,
      global_tokens: tokens * kase.ep,
      terminal_status: beyondCapacity ? ('unsupported' as const) : ('pending' as const),
      reason: beyondCapacity ? 'backend-token-capacity' : 'not-measured',
    };
  });
}

function terminalPoints(
  kase: RawCase,
  status: CollectiveXTerminalStatus,
  reason: string,
): CollectiveXCoveragePoint[] {
  return ladderTokens(kase).map((tokens) => ({
    tokens_per_rank: tokens,
    global_tokens: tokens * kase.ep,
    terminal_status: status,
    reason,
  }));
}

function isKvCase(kase: RawCase): boolean {
  return kase.suite === 'kv-transfer';
}

// swap_blocks cases have no EP ladder; their measurements come from swap-reader.
function isSwapCase(kase: RawCase): boolean {
  return kase.suite === 'swap-blocks';
}

/** A row whose first burst failed carries no samples; its case outcome says why. */
function mapKvRow(row: RawKvRow): CollectiveXKvRow[] {
  if (!row.latency_ms || typeof row.gbps_p50 !== 'number') return [];
  return [
    {
      kind: row.kind === 'bulk' ? 'bulk' : 'paged',
      isl: row.isl,
      page_tokens: row.page_tokens ?? null,
      batch: row.batch ?? 1,
      op: row.op === 'push' ? 'push' : 'pull',
      descs: row.descs,
      req_bytes: row.req_bytes,
      ...(typeof row.posted_bytes === 'number' ? { posted_bytes: row.posted_bytes } : {}),
      prep_ms: row.prep_ms ?? 0,
      latency_ms: row.latency_ms,
      ...(row.request_ms ? { request_ms: row.request_ms } : {}),
      gbps_p50: row.gbps_p50,
      ...(typeof row.gbps_p50_incl_prep === 'number'
        ? { gbps_p50_incl_prep: row.gbps_p50_incl_prep }
        : {}),
      verify_passed: row.verify?.passed ?? true,
      ...(row.verify?.passed === false && row.verify.detail
        ? { verify_detail: row.verify.detail }
        : {}),
    },
  ];
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function caseKey(sku: unknown, caseId: unknown): string {
  return JSON.stringify([sku, caseId]);
}

function shardKey({ identity }: RawShard): string {
  return caseKey(identity.case_factors.sku, identity.case_id);
}

/** Check the entire matrix, including unsupported cases and pools with no results yet. */
export function indexRequestedCases<T extends { sku?: unknown; case?: { case_id?: unknown } }>(
  requests: readonly T[],
) {
  const byKey = new Map<string, T>();
  for (const entry of requests) {
    const caseId = entry.case?.case_id;
    if (!caseId) continue;
    const key = caseKey(entry.sku, caseId);
    if (byKey.has(key)) {
      const id = `${entry.sku}/${caseId}`;
      throw new Error(
        `Duplicate request in cases.json for ${id} / cases.json 中重复请求了用例 ${id}`,
      );
    }
    byKey.set(key, entry);
  }
  return byKey;
}

function validateWorkload(shard: RawShard, requested: RawCase) {
  const { sku, case: measured } = shard.identity.case_factors;
  const id = `${sku}/${shard.identity.case_id}`;
  if (isSwapCase(requested) || isKvCase(measured) !== isKvCase(requested)) {
    throw new Error(`CollectiveX suite mismatch for ${id} / ${id} 的测试套件与 cases.json 不符`);
  }
  if (isKvCase(requested)) return;
  const mismatch = epWorkloadMismatch(measured, requested);
  if (mismatch) {
    const { field, actual, expected } = mismatch;
    throw new Error(
      `CollectiveX workload mismatch for ${id} / ${id} 的工作负载与 cases.json 不符 (${field}: ${actual}, cases.json: ${expected})`,
    );
  }
}

function buildKvCases(
  requestedCases: RawMatrix['requested_cases'],
  successful: Map<string, SupportedShard>,
  terminal: Map<string, SupportedShard>,
  hiddenCaseIds: Set<string>,
): CollectiveXKvCase[] {
  return requestedCases.flatMap((requested) => {
    const kase = requested.case;
    const caseId = kase.case_id;
    const key = caseKey(requested.sku, caseId);
    if (!isKvCase(kase) || !caseId || hiddenCaseIds.has(key)) return [];
    const measured = successful.get(key);
    const failed = terminal.get(key);
    let outcome: CollectiveXOutcome;
    let reason: string | null;
    if (measured) {
      outcome = 'success';
      reason = null;
    } else if (failed) {
      outcome = toOutcome(failed.shard.outcome.status);
      reason = reasonId(failed.shard.outcome.reasons?.[0] ?? outcome);
    } else if (requested.disposition === 'unsupported') {
      outcome = 'unsupported';
      reason = reasonId(requested.reason ?? outcome);
    } else {
      outcome = 'pending';
      reason = 'pending';
    }
    const fabric = kase.mode ?? 'rdma';
    const workload = kase.workload ?? 'kv';
    const precision = toPrecision(kase.precision);
    const shard = measured ?? failed;
    const maturity = shard?.shard.implementation.maturity;
    return [
      {
        case_id: caseId,
        label: `${requested.sku} · ${kase.backend} · ${fabric} · ${workload} · ${precision}`,
        disposition: requested.disposition,
        sku: requested.sku,
        vendor: shard?.vendor ?? null,
        backend: kase.backend,
        fabric,
        workload,
        precision,
        topology: topologyOf(kase),
        outcome,
        reason,
        detail: requested.detail ?? null,
        library_version: shard ? libraryVersionOf(shard.shard) : null,
        maturity: maturity === 'production' || maturity === 'candidate' ? maturity : null,
        network: textOf(shard?.shard.topology?.network),
        transport: textOf(shard?.shard.implementation.transport),
        rows: measured
          ? (measured.shard.measurement.rows as unknown as RawKvRow[]).flatMap(mapKvRow)
          : [],
      },
    ];
  });
}

export function buildDatasetFromNeutral(
  matrixRaw: unknown,
  docs: unknown[],
  run: CollectiveXNeutralRunMeta,
): CollectiveXDataset {
  const matrix = matrixOf(matrixRaw);
  const requestedByKey = indexRequestedCases(matrix.requested_cases);
  const swapRequested = matrix.requested_cases.filter((requested) => isSwapCase(requested.case));
  const swap = readSwapResults(matrix.requested_cases, docs);
  const swapPoints = swap.reduce((count, result) => count + result.points.length, 0);
  const shards = docs.flatMap((doc) => {
    const shard = shardOf(doc);
    if (!shard) return [];
    if (Number(shard.version) !== matrix.version) {
      throw new Error(
        `CollectiveX version mismatch: ${shard.identity.case_id} has version ${String(shard.version)}, cases.json has ${matrix.version}`,
      );
    }
    const requested = requestedByKey.get(shardKey(shard))?.case;
    if (!requested) {
      const id = `${shard.identity.case_factors.sku}/${shard.identity.case_id}`;
      throw new Error(`No requested case for ${id} / cases.json 中没有与 ${id} 对应的用例`);
    }
    validateWorkload(shard, requested);
    return [shard];
  });
  const supportedShards = shards.flatMap((shard): SupportedShard[] => {
    const vendor = toSupportedVendor(shard.runtime.vendor);
    return vendor ? [{ shard, vendor }] : [];
  });
  const supportedCaseIds = new Set(supportedShards.map(({ shard }) => shardKey(shard)));
  const hiddenCaseIds = new Set(
    shards
      .filter(
        (shard) =>
          !toSupportedVendor(shard.runtime.vendor) && !supportedCaseIds.has(shardKey(shard)),
      )
      .map(shardKey),
  );
  const successful = new Map<string, SupportedShard>();
  const terminal = new Map<string, SupportedShard>();
  for (const supported of supportedShards) {
    const { shard } = supported;
    const target = shard.outcome.status === 'success' ? successful : terminal;
    const key = shardKey(shard);
    if (!target.has(key)) target.set(key, supported);
  }

  const coverage: CollectiveXCoverage[] = matrix.requested_cases.flatMap((requested) => {
    const kase = requested.case;
    const caseId = kase.case_id;
    const key = caseKey(requested.sku, caseId);
    if (isKvCase(kase) || isSwapCase(kase) || !caseId || hiddenCaseIds.has(key)) return [];
    const identity = epWorkload(kase);
    const measured = successful.get(key)?.shard;
    const failed = terminal.get(key)?.shard;
    let outcome: CollectiveXOutcome;
    let reason: string | null;
    let points: CollectiveXCoveragePoint[];
    if (measured) {
      outcome = 'success';
      reason = null;
      points = measuredPoints(measured, kase);
    } else if (failed) {
      outcome = toOutcome(failed.outcome.status);
      reason = reasonId(failed.outcome.reasons?.[0] ?? outcome);
      points = terminalPoints(kase, toTerminalStatus(outcome), reason);
    } else if (requested.disposition === 'unsupported') {
      outcome = 'unsupported';
      reason = reasonId(requested.reason ?? outcome);
      points = terminalPoints(kase, 'unsupported', reason);
    } else {
      outcome = 'pending';
      reason = 'pending';
      points = terminalPoints(kase, 'pending', reason);
    }
    const model =
      identity.workload ??
      `unknown (${identity.routing ?? '–'}, hidden=${identity.hidden ?? '–'}, topk=${identity.topk ?? '–'}, experts=${identity.experts ?? '–'})`;
    const mode = toMode(kase.mode);
    const precision = toPrecision(kase.precision);
    return [
      {
        case_id: caseId,
        ...identity,
        label: `${requested.sku} · ${model} · ${kase.backend} · ${mode} · ${kase.phase} · EP${kase.ep} · ${precision}`,
        disposition: requested.disposition,
        sku: requested.sku,
        backend: kase.backend,
        phase: kase.phase === 'prefill' ? 'prefill' : 'decode',
        mode,
        precision,
        topology: topologyOf(kase),
        points,
        outcome,
        reason,
        detail: requested.detail ?? null,
      },
    ];
  });
  const kv = buildKvCases(matrix.requested_cases, successful, terminal, hiddenCaseIds);
  const points = coverage.flatMap((item) => item.points);
  return {
    version: matrix.version,
    run: {
      ...run,
      requested_cases: coverage.length + kv.length + swapRequested.length,
      terminal_cases:
        coverage.filter((item) => item.points.every((point) => point.terminal_status !== 'pending'))
          .length +
        kv.filter((item) => item.outcome !== 'pending').length +
        swap.length,
      measured_cases:
        coverage.filter((item) => item.outcome === 'success').length +
        kv.filter((item) => item.outcome === 'success').length +
        swap.length,
      unsupported_cases:
        coverage.filter((item) => item.outcome === 'unsupported').length +
        kv.filter((item) => item.outcome === 'unsupported').length,
      failed_cases:
        coverage.filter((item) => ['failed', 'invalid', 'diagnostic'].includes(item.outcome))
          .length +
        kv.filter((item) => ['failed', 'invalid', 'diagnostic'].includes(item.outcome)).length,
      requested_points: points.length + swapPoints,
      terminal_points:
        points.filter((point) => point.terminal_status !== 'pending').length + swapPoints,
      measured_points:
        points.filter((point) => point.terminal_status === 'measured').length + swapPoints,
      // Pools with at least one measured result; requested-only pools are not covered.
      covered_skus: [
        ...new Set([
          ...coverage.filter((item) => item.outcome === 'success').map((item) => item.sku),
          ...kv.filter((item) => item.outcome === 'success').map((item) => item.sku),
          ...swap.map((item) => item.sku),
        ]),
      ].toSorted(),
      swap_requested_cases: swapRequested.length,
      swap_measured_cases: swap.length,
      kv_requested_cases: kv.length,
      kv_measured_cases: kv.filter((item) => item.outcome === 'success').length,
    },
    coverage,
    series: [...successful.values()]
      .filter(({ shard }) => !isKvCase(shard.identity.case_factors.case))
      .map(buildSeries),
    kv,
    swap_blocks: swap,
  };
}

export function buildRunSummary(dataset: CollectiveXDataset): CollectiveXRunSummary {
  const { run } = dataset;
  return {
    run_id: run.run_id,
    run_attempt: run.run_attempt,
    generated_at: run.generated_at,
    conclusion: run.conclusion,
    source_repository: run.source_repository,
    covered_skus: run.covered_skus,
    requested_cases: run.requested_cases,
    measured_cases: run.measured_cases,
    requested_points: run.requested_points,
    terminal_points: run.terminal_points,
    terminal_counts: {
      measured: run.measured_cases,
      unsupported: run.unsupported_cases,
      failed: run.failed_cases,
    },
    swap_cases: {
      requested: run.swap_requested_cases ?? 0,
      measured: run.swap_measured_cases ?? 0,
    },
    kv_cases: {
      requested: run.kv_requested_cases ?? 0,
      measured: run.kv_measured_cases ?? 0,
    },
  };
}
