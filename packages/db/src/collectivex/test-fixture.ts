import { buildDatasetFromNeutral, type CollectiveXNeutralRunMeta } from './reader';
import type { CollectiveXDataset, CollectiveXSeries } from './types';

type Json = Record<string, unknown>;

const SOURCE_SHA = 'c'.repeat(40);
const TOKEN_LADDERS = {
  decode: '1 2 4 8 16 32 64 128 256 512',
  prefill: '256 512 1024 2048',
} as const;

export interface RowOverrides {
  tokensPerRank?: number;
  globalTokens?: number;
  stageUnavailable?: boolean;
  stageZeroBytes?: boolean;
  wireBytesFactor?: number;
  pairUs?: number;
  payloadPerGpu?: number;
}

export interface ShardOverrides {
  caseId?: string;
  variant?: string;
  sku?: string;
  backend?: string;
  implName?: string;
  libraryVersion?: string;
  ep?: number;
  phase?: string;
  mode?: string | null;
  precision?: string | null;
  scaleUpTransport?: string;
  scaleOutTransport?: string | null;
  topologyClass?: string;
  nodes?: number;
  gpusPerNode?: number;
  scaleUpDomain?: number;
  vendor?: string;
  workload?: string;
  maturity?: 'candidate' | 'production';
  ladder?: string;
  status?: string;
  reasons?: string[];
  rows?: RowOverrides[];
}

function percentiles(base: number): Json {
  return { p50: base, p90: base * 1.08, p95: base * 1.12, p99: base * 1.2 };
}

function component(base: number): Json {
  return { availability: 'measured', percentiles_us: percentiles(base) };
}

function bytes(activation: number, total: number = activation): Json {
  return { activation_data_bytes: activation, total_logical_bytes: total };
}

function makeRawRow(index: number, row: RowOverrides, worldSize: number): Json {
  const tokensPerRank = row.tokensPerRank ?? 128 * (index + 1);
  const latency = (base: number, fraction: number) =>
    component(row.pairUs === undefined ? base + index : row.pairUs * fraction);
  const components: Json = {
    dispatch: latency(417, 0.48),
    combine: latency(392, 0.45),
    roundtrip: latency(921, 1.1),
    pair_period: latency(871, 1),
    stage: row.stageUnavailable
      ? { availability: 'unavailable', percentiles_us: null }
      : latency(120, 0.17),
  };
  const byteProvenance: Json = {
    dispatch: bytes(384763904, 400000000),
    combine: bytes(384763904),
    roundtrip: bytes(769527808, 784763904),
  };
  if (!row.stageUnavailable) {
    byteProvenance.stage = bytes(row.stageZeroBytes ? 0 : 192381952);
  }
  if (row.payloadPerGpu !== undefined) {
    const payload = row.payloadPerGpu * worldSize;
    byteProvenance.dispatch = bytes(payload / 2);
    byteProvenance.combine = bytes(payload / 2);
    byteProvenance.roundtrip = bytes(payload);
    byteProvenance.stage = bytes(payload / 4);
  }
  const raw: Json = {
    tokens_per_rank: tokensPerRank,
    global_tokens: row.globalTokens ?? tokensPerRank * worldSize,
    token_rate_at_latency_percentile:
      row.pairUs === undefined
        ? percentiles(8_338_218)
        : Object.fromEntries(
            Object.entries(percentiles(row.pairUs * 1.1)).map(([key, us]) => [
              key,
              (tokensPerRank * worldSize * 1e6) / Number(us),
            ]),
          ),
    components,
    byte_provenance: byteProvenance,
  };
  if (row.wireBytesFactor !== undefined) {
    const scaled = (entry: Json): Json => ({
      activation_data_bytes:
        (entry as { activation_data_bytes: number }).activation_data_bytes * row.wireBytesFactor!,
      total_logical_bytes:
        ((entry as { total_logical_bytes?: number }).total_logical_bytes ?? 0) *
        row.wireBytesFactor!,
    });
    raw.wire_byte_provenance = Object.fromEntries(
      Object.entries(byteProvenance as Record<string, Json>).map(([name, entry]) => [
        name,
        scaled(entry),
      ]),
    );
  }
  return raw;
}

const DEEPSEEK = {
  workload: 'deepseek-v4-pro',
  routing: 'uniform',
  hidden: 7168,
  topk: 6,
  experts: 384,
};
const KIMI = {
  workload: 'kimi-k3.1-pro',
  routing: 'speedbench-coding',
  hidden: 3584,
  topk: 16,
  experts: 896,
};

function workloadOf(options: ShardOverrides) {
  if (options.workload === KIMI.workload) return KIMI;
  return options.workload && options.workload !== DEEPSEEK.workload
    ? { workload: options.workload, routing: undefined }
    : DEEPSEEK;
}

function makeRawCase(options: ShardOverrides, caseId: string): Json {
  const phase = options.phase === 'prefill' ? 'prefill' : 'decode';
  return {
    case_id: caseId,
    suite: 'ep-core',
    ...workloadOf(options),
    backend: options.backend ?? 'deepep-v2',
    ep: options.ep ?? 8,
    gpus_per_node: options.gpusPerNode ?? 8,
    ladder: options.ladder ?? TOKEN_LADDERS[phase],
    nodes: options.nodes ?? 1,
    ...(options.mode === null ? {} : { mode: options.mode ?? 'normal' }),
    phase,
    ...(options.precision === null ? {} : { precision: options.precision ?? 'bf16' }),
    topology_class: options.topologyClass ?? 'h200-nvlink-island',
    scale_up_domain: options.scaleUpDomain ?? 8,
    scale_up_transport: options.scaleUpTransport ?? 'nvlink',
    scale_out_transport: options.scaleOutTransport ?? null,
  };
}

function caseIdOf(options: ShardOverrides = {}): string {
  if (options.caseId) return options.caseId;
  const { workload, routing } = workloadOf(options);
  const tail = options.variant ? `-${options.variant}` : '';
  const mode = options.mode === null ? 'normal' : (options.mode ?? 'normal');
  const precision = options.precision === null ? '' : `-${options.precision ?? 'bf16'}`;
  return `${options.sku ?? 'h200-dgxc'}-${options.backend ?? 'deepep-v2'}-${workload.replaceAll('.', '-')}-${mode}-${options.phase ?? 'decode'}-ep${options.ep ?? 8}-${routing ?? 'unknown'}${precision}${tail}`;
}

export function makeRawShard(options: ShardOverrides = {}): Json {
  const caseId = caseIdOf(options);
  const sku = options.sku ?? 'h200-dgxc';
  const backend = options.backend ?? 'deepep-v2';
  const phase = options.phase === 'prefill' ? 'prefill' : 'decode';
  const ladder = options.ladder ?? TOKEN_LADDERS[phase];
  const worldSize = (options.nodes ?? 1) * (options.gpusPerNode ?? 8);
  const rows =
    options.rows ?? ladder.split(/\s+/).map((tokens) => ({ tokensPerRank: Number(tokens) }));
  return {
    version: 1,
    record_type: 'case-attempt',
    identity: {
      case_id: caseId,
      case_factors: { sku, case: makeRawCase({ ...options, backend }, caseId) },
    },
    implementation: {
      name: options.implName ?? backend,
      ...(options.maturity ? { maturity: options.maturity } : {}),
      ...(options.libraryVersion ? { library_version: options.libraryVersion } : {}),
    },
    runtime: { vendor: options.vendor ?? 'nvidia' },
    measurement: { rows: rows.map((row, index) => makeRawRow(index, row, worldSize)) },
    outcome: {
      status: options.status ?? 'success',
      ...(options.reasons ? { reasons: options.reasons } : {}),
    },
  };
}

export function makeInvalidCaseAttempt(options: ShardOverrides = {}): Json {
  return makeRawShard({ status: 'invalid', reasons: ['capability-gate'], ...options });
}

interface RequestedCaseSpec {
  caseId: string;
  sku: string;
  disposition?: 'runnable' | 'unsupported';
  reason?: string;
  case: Json;
}

function requestedFromShard(shard: Json): RequestedCaseSpec {
  const identity = shard.identity as Json;
  const factors = identity.case_factors as Json;
  return {
    caseId: identity.case_id as string,
    sku: factors.sku as string,
    case: factors.case as Json,
  };
}

/** The shape of a CollectiveX results directory's `cases.json`. */
export function makeRawMatrix(requested: RequestedCaseSpec[], version = 1): Json {
  return {
    version,
    requested_cases: requested.map((entry) => ({
      case: entry.case,
      sku: entry.sku,
      disposition: entry.disposition ?? 'runnable',
      reason: entry.reason ?? null,
      detail: entry.reason ? 'unsupported by the selected backend/platform' : null,
    })),
  };
}

export interface KvOverrides {
  sku?: string;
  backend?: string;
  fabric?: string;
  workload?: string;
  precision?: string;
  vendor?: string;
  status?: string;
  reasons?: string[];
  disposition?: 'runnable' | 'unsupported';
  reason?: string;
  version?: number | string;
  rows?: Partial<KvRowSpec>[];
  omitShard?: boolean;
  /** Extra `implementation` fields (library_version, maturity, transport, library_config). */
  implementation?: Json;
  network?: string;
}

interface KvRowSpec {
  kind: string;
  isl: number;
  page_tokens: number | null;
  batch: number;
  op: string;
  gbps_p50: number;
  latency_p50: number;
  verify_passed: boolean;
  posted_bytes: number;
  /** The row's first burst failed: no samples. */
  failed: boolean;
}

function makeRawKvRow(spec: Partial<KvRowSpec>): Json {
  const latency = spec.latency_p50 ?? 24.77;
  return {
    kind: spec.kind ?? 'paged',
    preset: 'dsv4',
    isl: spec.isl ?? 32768,
    page_tokens: spec.page_tokens === undefined ? 256 : spec.page_tokens,
    layers: 61,
    page_bytes: spec.kind === 'bulk' ? null : 9216,
    descs: spec.kind === 'bulk' ? 1 : 20302,
    req_bytes: 183000000,
    batch: spec.batch ?? 1,
    op: spec.op ?? 'pull',
    ...(spec.posted_bytes === undefined ? {} : { posted_bytes: spec.posted_bytes }),
    prep_ms: 1.2,
    latency_ms: spec.failed
      ? null
      : {
          p50: latency,
          p95: latency * 1.05,
          min: latency * 0.98,
          max: latency * 1.1,
          n: 24,
        },
    gbps_p50: spec.failed ? null : (spec.gbps_p50 ?? 7.39),
    verify: spec.failed
      ? { passed: false, detail: "transfer raised RuntimeError('boom')" }
      : { passed: spec.verify_passed ?? true, detail: '' },
  };
}

function kvCaseIdOf(options: KvOverrides): string {
  return `${options.sku ?? 'gb200'}-${options.backend ?? 'nixl'}-${options.workload ?? 'kv-dsv4'}-${options.fabric ?? 'rdma'}-xfer-ep2-paged-${options.precision ?? 'fp8'}`;
}

export function makeKvFixture(options: KvOverrides = {}): {
  shard: Json | null;
  requested: RequestedCaseSpec;
} {
  const caseId = kvCaseIdOf(options);
  const sku = options.sku ?? 'gb200';
  const identityCase: Json = {
    backend: options.backend ?? 'nixl',
    workload: options.workload ?? 'kv-dsv4',
    mode: options.fabric ?? 'rdma',
    phase: 'xfer',
    ep: 2,
    routing: 'paged',
    precision: options.precision ?? 'fp8',
    suite: 'kv-transfer',
  };
  const rows = options.rows ?? [
    { kind: 'paged', batch: 1 },
    { kind: 'paged', batch: 4, gbps_p50: 15.12, latency_p50: 193.7 },
    { kind: 'paged', batch: 1, op: 'push', gbps_p50: 8.02, latency_p50: 22.82 },
    { kind: 'bulk', page_tokens: null, batch: 1, gbps_p50: 89.41, latency_p50: 2.05 },
    { kind: 'bulk', page_tokens: null, batch: 1, op: 'push', gbps_p50: 92.1, latency_p50: 1.99 },
  ];
  const shard: Json | null = options.omitShard
    ? null
    : {
        version: options.version ?? '1',
        record_type: 'case-attempt',
        identity: { case_id: caseId, case_factors: { sku, case: identityCase } },
        implementation: { name: options.backend ?? 'nixl', ...options.implementation },
        ...(options.network ? { topology: { network: options.network } } : {}),
        runtime: { vendor: options.vendor ?? 'nvidia' },
        measurement: { rows: rows.map(makeRawKvRow) },
        outcome: {
          status: options.status ?? 'success',
          ...(options.reasons ? { reasons: options.reasons } : {}),
        },
      };
  const requested: RequestedCaseSpec = {
    caseId,
    sku,
    disposition: options.disposition,
    reason: options.reason,
    case: {
      ...identityCase,
      case_id: caseId,
      isl_ladder: '512 4096 32768',
      page_tokens: '16 64',
      batch_sizes: '1 4 16',
      ops: 'pull push',
      nodes: 2,
      gpus_per_node: 1,
      scale_up_domain: 72,
      scope: 'scale-out',
      scale_up_transport: 'mnnvl',
      scale_out_transport: options.fabric ?? 'rdma',
      transport: options.fabric ?? 'rdma',
      topology_class: `${sku}-kv-${options.fabric ?? 'rdma'}`,
    },
  };
  return { shard, requested };
}

export function makeRunMeta(
  overrides: Partial<CollectiveXNeutralRunMeta> = {},
): CollectiveXNeutralRunMeta {
  return {
    run_id: '160',
    run_attempt: 1,
    generated_at: '2026-07-08T12:20:00Z',
    conclusion: 'success',
    source_sha: SOURCE_SHA,
    ...overrides,
  };
}

export function buildDataset(
  options: {
    shards?: Json[];
    requestedCases?: RequestedCaseSpec[];
    kv?: KvOverrides[];
    meta?: Partial<CollectiveXNeutralRunMeta>;
  } = {},
): CollectiveXDataset {
  const shards = options.shards ?? [makeRawShard()];
  const kvFixtures = (options.kv ?? []).map(makeKvFixture);
  const requested = [
    ...shards.map(requestedFromShard),
    ...kvFixtures.map((fixture) => fixture.requested),
    ...(options.requestedCases ?? []),
  ];
  const docs = [...shards, ...kvFixtures.flatMap((fixture) => fixture.shard ?? [])];
  return buildDatasetFromNeutral(makeRawMatrix(requested), docs, makeRunMeta(options.meta));
}

export function makeCollectiveXSeries(overrides: ShardOverrides = {}): CollectiveXSeries {
  return buildDataset({ shards: [makeRawShard(overrides)] }).series[0];
}

// Linear synthetic curves give every workload a known intercept and per-GPU bandwidth.
const curve = (alpha: number, slope: number, bytesPerToken: number) =>
  TOKEN_LADDERS.decode
    .split(' ')
    .map(Number)
    .map((tokensPerRank) => ({
      tokensPerRank,
      pairUs: alpha + slope * tokensPerRank,
      payloadPerGpu: bytesPerToken * tokensPerRank,
    }));

/** Same pool, backend and ladder for two models, plus a Kimi-only candidate and pending case. */
export function makeMixedWorkloadDataset(
  meta?: Partial<CollectiveXNeutralRunMeta>,
): CollectiveXDataset {
  const shared = { sku: 'b200-nscale', topologyClass: 'b200-nvlink-island' };
  const kimi = { ...shared, workload: KIMI.workload, rows: curve(400, 1, 64_000) };
  const deepseek = { ...shared, rows: curve(800, 2, 192_000) };
  return buildDataset({
    meta,
    shards: [
      makeRawShard({ ...deepseek, libraryVersion: 'deepseek-build' }),
      makeRawShard({ ...kimi, libraryVersion: 'kimi-build' }),
      makeRawShard({
        ...kimi,
        backend: 'deepep-v26',
        rows: curve(300, 0.5, 64_000),
        maturity: 'candidate',
        libraryVersion: '2.6',
      }),
      makeRawShard({ ...deepseek, ep: 16, precision: 'fp8', nodes: 2 }),
    ],
    requestedCases: [requestedFromShard(makeRawShard({ ...kimi, ep: 16, nodes: 2 }))],
  });
}

export function makeCollectiveXDataset(): CollectiveXDataset {
  const shardA = makeRawShard();
  const shardB = makeRawShard({
    sku: 'mi355x',
    backend: 'mori',
    implName: 'mori',
    vendor: 'amd',
    ep: 16,
    scaleUpTransport: 'xgmi',
    scaleOutTransport: 'rdma',
    topologyClass: 'mi355x-xgmi-rdma',
    nodes: 2,
  });
  const shardC = makeRawShard({ precision: 'fp8' });
  const unsupportedId = 'b300-deepep-v2-deepseek-v4-pro-normal-decode-ep16-uniform-bf16';
  const pendingId = 'b200-dgxc-deepep-v2-deepseek-v4-pro-normal-decode-ep8-uniform-bf16';
  return buildDataset({
    shards: [shardA, shardB, shardC],
    requestedCases: [
      {
        caseId: unsupportedId,
        sku: 'b300',
        disposition: 'unsupported',
        reason: 'backend-platform-unsupported',
        case: makeRawCase(
          {
            backend: 'deepep-v2',
            ep: 16,
            nodes: 2,
            scaleOutTransport: 'rdma',
            topologyClass: 'b300-nvlink-rdma',
          },
          unsupportedId,
        ),
      },
      {
        caseId: pendingId,
        sku: 'b200-dgxc',
        case: makeRawCase({ backend: 'deepep-v2', topologyClass: 'b200-nvlink-island' }, pendingId),
      },
    ],
  });
}
