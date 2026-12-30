import { type OperatorXRawBundle, type OperatorXRunPlan, planFromManifest } from './bundle';
import { attentionTokens, opLabels, usefulFlops } from './describe';
import { canonicalArgs } from './parallel';

export type OperatorXStatus = 'ok' | 'unsupported' | 'error' | 'missing';

export interface OperatorXTimingShape {
  spanUs: number;
  busyUs: number;
  gapUs: number;
  overlapUs: number;
  streams: number;
}

export interface OperatorXSource {
  model: string;
  role: string;
}

export interface OperatorXResult {
  index: number;
  testlist: string;
  opType: string;
  sources: OperatorXSource[];
  backend: string;
  shard: string;
  cluster: string | null;
  args: Record<string, unknown>;
  shape: string;
  precision: string;
  status: OperatorXStatus;
  message: string | null;
  latencyUs: number | null;
  tflops: number | null;
  cudaGraph: boolean | null;
  kernel: string | null;
  timing: OperatorXTimingShape | null;
  capped: boolean | null;
}

export interface OperatorXRunSummary {
  runId: string;
  runAttempt: number;
  revision: string;
  sourceSha: string;
  sourceBranch: string | null;
  generatedAt: string;
  conclusion: string | null;
  plan: OperatorXRunPlan | null;
  clusters: string[];
  testlists: string[];
  opTypes: string[];
  backends: string[];
  counts: Record<OperatorXStatus, number> & { requested: number };
  environment: Record<string, unknown> | null;
}

export interface OperatorXDataset {
  run: OperatorXRunSummary;
  results: OperatorXResult[];
}

export interface OperatorXResultDetail {
  result: OperatorXResult;
  metrics: Record<string, unknown>;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (isObj(value))
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`)
      .join(',')}}`;
  return JSON.stringify(value);
}

function chosenKernel(metrics: Obj): string | null {
  const meta = isObj(metrics.backend_meta) ? metrics.backend_meta : null;
  if (meta) {
    const modules = isObj(meta.vllm_modules) ? meta.vllm_modules : null;
    const routed =
      modules && isObj(modules['experts.routed_experts'])
        ? modules['experts.routed_experts']
        : null;
    if (routed) {
      const experts = routed['moe_kernel.fused_experts'] ?? routed.method;
      if (typeof experts === 'string') return experts;
    }
    const kernels = isObj(meta.vllm_kernels) ? Object.values(meta.vllm_kernels) : [];
    const k = kernels.find((v): v is string => typeof v === 'string');
    if (k) return k;
    if (typeof meta.vllm_quant_method === 'string') return meta.vllm_quant_method;
  }
  const profile = isObj(metrics.profile) ? metrics.profile : null;
  const top =
    profile && Array.isArray(profile.kernels) && isObj(profile.kernels[0])
      ? profile.kernels[0]
      : null;
  return top && typeof top.name === 'string' ? top.name.replace(/^void /, '').slice(0, 80) : null;
}

function timingShape(metrics: Obj): OperatorXTimingShape | null {
  const p = isObj(metrics.profile) ? metrics.profile : null;
  if (!p || num(p.span_us) === null) return null;
  return {
    spanUs: num(p.span_us)!,
    busyUs: num(p.busy_us) ?? 0,
    gapUs: num(p.gap_us) ?? 0,
    overlapUs: num(p.overlap_us) ?? 0,
    streams: num(p.streams) ?? 1,
  };
}

function caseSources(sources: unknown): OperatorXSource[] {
  if (!Array.isArray(sources)) return [];
  return sources.flatMap((s) => {
    const cut = typeof s === 'string' ? s.lastIndexOf('/') : -1;
    return cut > 0 ? [{ model: s.slice(0, cut), role: s.slice(cut + 1) }] : [];
  });
}

/**
 * Whether telemetry saw clock/power capping in the timed window: on a split case, on any
 * of its ranks (rank 0's own telemetry is `metrics.telemetry`; every rank's is under
 * `metrics.ranks.per_rank`).
 */
function cappedOnAnyRank(metrics: Obj): boolean | null {
  const ranks =
    isObj(metrics.ranks) && Array.isArray(metrics.ranks.per_rank) ? metrics.ranks.per_rank : [];
  const flags = [metrics.telemetry, ...ranks.map((r) => (isObj(r) ? r.telemetry : null))].flatMap(
    (t) => (isObj(t) && typeof t.capped === 'boolean' ? [t.capped] : []),
  );
  return flags.length > 0 ? flags.some(Boolean) : null;
}

function toStatus(v: unknown): OperatorXStatus {
  return v === 'ok' || v === 'unsupported' ? v : 'error';
}

function calledRows(metrics: Obj, method: string): number | null {
  const meta = isObj(metrics.backend_meta) ? metrics.backend_meta : {};
  const calls = Array.isArray(meta.module_calls) ? meta.module_calls.filter(isObj) : [];
  const hidden = calls.find((c) => c.call === method)?.arg1;
  return Array.isArray(hidden) ? num(hidden[0]) : null;
}

/** vLLM leaves out rows of DeepSeek-V4.1's last layers since 0.32. */
function leavesOutRows(vllm: unknown): boolean {
  const [major, minor] = String(vllm).split('.').map(Number);
  return major > 0 || minor >= 32;
}

/** What a layer computed of its batch, null if unrecorded: V4.1's last layers attend only on each request's last `window` tokens. */
function computedArgs(args: Obj, metrics: Obj, vllm: unknown): Obj | null {
  const window = num(args.window) ?? Infinity;
  const batch = isObj(args.batch) ? args.batch : {};
  const groups = (Array.isArray(batch.groups) ? batch.groups : []) as { q: number; ctx: number }[];
  if (args.compress_ratio !== 1 || groups.every((g) => g.q <= window)) return args;
  const rows = calledRows(metrics, 'forward');
  if (rows === null) return leavesOutRows(vllm) ? null : args;
  if (rows === attentionTokens(args)) return args;
  const writesAll = calledRows(metrics, 'forward_kv') !== null;
  return {
    ...args,
    batch: {
      ...batch,
      groups: groups.map((g) =>
        g.q > window
          ? { ...g, q: window, ctx: g.ctx + g.q - window, ...(writesAll && { kv: g.q }) }
          : g,
      ),
    },
  };
}

interface Normalized extends OperatorXDataset {
  metrics: (Obj | null)[];
}

export function normalizeBundle(bundle: OperatorXRawBundle): Normalized {
  const results: OperatorXResult[] = [];
  const metrics: (Obj | null)[] = [];
  const seen = new Set<string>();
  const clusters = new Set<string>();
  let environment: Obj | null = null;

  const push = (r: Omit<OperatorXResult, 'index'>, m: Obj | null) => {
    results.push({ ...r, index: results.length });
    metrics.push(m);
  };

  for (const shard of bundle.shards) {
    for (const doc of shard.docs) {
      if (!isObj(doc) || !Array.isArray(doc.rows)) continue;
      const run = isObj(doc.run) ? doc.run : {};
      const cluster = typeof run.cluster === 'string' ? run.cluster : null;
      const vllm = isObj(run.software) ? run.software.vllm : null;
      if (cluster) clusters.add(cluster);
      environment ??= {
        container_image: run.container_image ?? null,
        software: run.software ?? null,
        hostname: run.hostname ?? null,
        operatorx_git_sha: run.operatorx_git_sha ?? null,
      };
      for (const row of doc.rows) {
        if (!isObj(row) || !isObj(row.op)) continue;
        const op = row.op;
        const type = String(op.type ?? 'unknown');
        const scheduled = canonicalArgs(isObj(op.args) ? op.args : {});
        const backend = String(op.backend ?? 'unknown');
        const testlist = String(row.testlist ?? '');
        const m = isObj(row.metrics) ? row.metrics : {};
        const outcome = toStatus(row.status);
        const computed =
          type === 'dsv4_attn' && outcome !== 'unsupported'
            ? computedArgs(scheduled, m, vllm)
            : scheduled;
        const args = computed ?? scheduled;
        const status = computed ? outcome : 'missing';
        const latencyUs = status === 'ok' ? num(m.latency_us) : null;
        const flops = usefulFlops(type, args);
        const capped = cappedOnAnyRank(m);
        seen.add(`${testlist}|${type}|${stableJson(scheduled)}|${backend}`);
        push(
          {
            testlist,
            opType: type,
            sources: caseSources(op.sources),
            backend,
            shard: shard.id,
            cluster,
            args,
            ...opLabels(type, args),
            status,
            message:
              typeof row.message === 'string'
                ? row.message
                : typeof row.error === 'string'
                  ? row.error
                  : computed
                    ? null
                    : 'vLLM may have computed only part of this batch, and the run did not record which',
            latencyUs,
            tflops: latencyUs && flops ? flops / (latencyUs * 1e6) : null,
            cudaGraph: typeof m.cuda_graph === 'boolean' ? m.cuda_graph : null,
            kernel: status === 'ok' ? chosenKernel(m) : null,
            timing: timingShape(m),
            capped,
          },
          m,
        );
      }
    }
  }

  const manifest = isObj(bundle.manifest) ? bundle.manifest : {};
  const cells = Array.isArray(manifest.include) ? manifest.include.filter(isObj) : [];
  const shardIds = new Set(bundle.shards.map((s) => s.id));
  for (const cell of cells) {
    const backends = Array.isArray(cell.backends) ? cell.backends.map(String) : ['unknown'];
    for (const c of Array.isArray(cell.cases) ? cell.cases.filter(isObj) : []) {
      const shape = isObj(c.shape) ? c.shape : {};
      const type = String(shape.type ?? 'unknown');
      const args = canonicalArgs(isObj(shape.args) ? shape.args : {});
      for (const backend of backends) {
        const key = `${String(c.testlist ?? '')}|${type}|${stableJson(args)}|${backend}`;
        if (seen.has(key)) continue;
        seen.add(key);
        push(
          {
            testlist: String(c.testlist ?? ''),
            opType: type,
            sources: caseSources(c.sources ?? shape.sources),
            backend,
            shard: String(cell.id ?? ''),
            cluster: typeof cell.cluster === 'string' ? cell.cluster : null,
            args,
            ...opLabels(type, args),
            status: 'missing',
            message: shardIds.has(String(cell.id))
              ? 'No result row for this case'
              : 'Shard produced no results',
            latencyUs: null,
            tflops: null,
            cudaGraph: null,
            kernel: null,
            timing: null,
            capped: null,
          },
          null,
        );
      }
    }
  }

  const counts = { ok: 0, unsupported: 0, error: 0, missing: 0, requested: results.length };
  for (const r of results) counts[r.status]++;
  const uniq = (f: (r: OperatorXResult) => string) =>
    [...new Set(results.map(f))].filter(Boolean).sort();
  return {
    run: {
      runId: bundle.run.run_id,
      runAttempt: bundle.run.run_attempt,
      revision: bundle.run.revision ?? String(bundle.run.run_attempt),
      sourceSha: bundle.run.source_sha,
      sourceBranch: bundle.run.source_branch,
      generatedAt: bundle.run.generated_at,
      conclusion: bundle.run.conclusion,
      plan: planFromManifest(bundle.manifest),
      clusters: [...clusters].sort(),
      testlists: uniq((r) => r.testlist),
      opTypes: uniq((r) => r.opType),
      backends: uniq((r) => r.backend),
      counts,
      environment,
    },
    results,
    metrics,
  };
}
