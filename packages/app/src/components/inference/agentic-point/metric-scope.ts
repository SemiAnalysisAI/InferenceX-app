import type { MetricSource, TraceServerMetrics } from '@/hooks/api/use-trace-server-metrics';
import { withholdsLayout } from '@/lib/benchmarks/partner-preview';
import { counterStatus, countersUnavailable } from '@/lib/benchmarks/server-evidence';
import { frameworkFamily } from '@/lib/catalog/framework-family';
import type { Locale } from '@/lib/i18n/i18n';

import { traceBlockReason } from './counter-availability';

const SOURCE_ROLE_LABEL: Record<Locale, Record<MetricSource['role'], string>> = {
  en: {
    router: 'Router',
    prefill: 'Prefill',
    decode: 'Decode',
    combined: 'Combined',
    unknown: 'Unknown',
  },
  zh: { router: '路由', prefill: '预填充', decode: '解码', combined: '合并', unknown: '未知' },
};

export const TOOLBAR_STRINGS = {
  en: {
    stage: 'Stage',
    profiling: 'Profiling',
    warmup: 'Warmup',
    stageAria: 'Stage phase',
    metrics: 'Server metrics',
    sourceAria: 'Server metrics source',
    service: 'Service',
    frontend: 'Validated frontend',
    frontendNote:
      'Input and output use frontend counts checked against the client. Combined hits do not identify a cache tier.',
    aggregate: 'Server aggregate',
    worker: 'Worker and role totals',
    prefill: 'Prefill total',
    decode: 'Decode total',
    serviceChoice: 'Service · count prompts once',
    unavailableChoice: 'Service · rates unavailable',
    coverage: 'Reporting endpoints / configured workers',
    unknown: 'The configuration omits a worker count.',
    different: 'Endpoint counts differ from the configuration.',
    mismatch:
      'Service rates are hidden because server token counts disagree with the completed profiling requests.',
    missing: 'Service rates are hidden because token or request counts are missing.',
    unverified:
      'Service rates are hidden because the server totals could not be verified against completed requests.',
    serviceNote: 'Input and cache use prefill counters. Output uses reported decode generation.',
    atomNote: 'Input and cache use prefill counters. Output includes generation on both roles.',
    tokenSpeedNote: 'Throughput uses completed tokens. Cache hit rates use admitted prompts.',
    queue: 'Queue depth counts running and waiting tasks per worker, not unique client requests.',
    pooledNote:
      'The run totals are verified, but the samples do not show which prompts each stage counted. Service rates are hidden to avoid double counting.',
    diagnosticNote:
      'Worker counts can include the same prompt at prefill and again when decode receives its KV cache.',
  },
  zh: {
    stage: '阶段',
    profiling: 'profiling',
    warmup: 'warmup',
    stageAria: '运行阶段',
    metrics: '服务器指标',
    sourceAria: '服务器指标来源',
    service: '服务指标',
    frontend: '已核实的前端计数',
    frontendNote: '输入和输出取自与客户端核对过的前端计数器。综合命中量无法区分 cache 层级。',
    aggregate: '服务端汇总',
    worker: 'worker 与阶段合计',
    prefill: '预填充合计',
    decode: '解码合计',
    serviceChoice: '服务指标 · 每条 prompt 只计一次',
    unavailableChoice: '服务指标 · 暂无吞吐率',
    coverage: '上报数据的端点数 / 配置的 worker 数',
    unknown: '配置中缺少 worker 数量。',
    different: '上报数据的端点数与配置的 worker 数不一致。',
    mismatch: '服务端的 token 计数与 profiling 阶段已完成请求的用量不符，因此不显示服务吞吐率。',
    missing: '缺少 token 数或请求数，因此不显示服务吞吐率。',
    unverified: '无法用已完成的请求核实服务端总量，因此不显示服务吞吐率。',
    serviceNote: '输入和 cache 指标取自预填充端，输出取自解码端上报的生成量。',
    atomNote: '输入和 cache 指标取自预填充端，输出包含预填充和解码两端的生成量。',
    tokenSpeedNote: '吞吐量按已完成的 token 统计，cache 命中率按已接纳的 prompt 统计。',
    queue: '队列深度统计各 worker 上正在运行和等待的任务，不按客户端请求去重。',
    pooledNote:
      '已核实整次运行的总量，但无法从分时段采样中判断两个阶段各自统计了哪些 prompt。为避免重复计数，不显示服务吞吐率。',
    diagnosticNote: '预填充端统计过的 prompt，在解码端接收 KV cache 时可能再次计入。',
  },
} as const;

export interface SourceOption {
  source: MetricSource;
  label: string;
  key: string;
}

export function metricScope(metrics: TraceServerMetrics | null | undefined, locale: Locale) {
  const t = TOOLBAR_STRINGS[locale];
  const meta = metrics?.meta;
  const scope = metrics?.scope ?? (meta?.disagg ? 'pooled' : 'aggregate');
  const layoutWithheld = Boolean(meta && withholdsLayout(meta.model));
  const withheld = Boolean(meta && countersUnavailable(meta));
  const counts = { prefill: 0, decode: 0, router: 0, combined: 0, unknown: 0 };
  // A legacy summary has no availability information. Do not offer unverified URL aliases.
  const descriptors = metrics?.scope && !traceBlockReason(meta) ? metrics.metricSources : [];
  // Older API responses expose a cross-stage sum that double counts handoffs.
  const sources: SourceOption[] = descriptors
    .filter(({ source }) => source.id !== 'physical')
    .map(({ source }) => {
      const { id, role } = source;
      if (id === 'role:prefill') return { source, label: t.prefill, key: id };
      if (id === 'role:decode') return { source, label: t.decode, key: id };
      const index = ++counts[role];
      const label = `${SOURCE_ROLE_LABEL[locale][role]} · worker ${index}`;
      return { source, label, key: `${role}:${index}` };
    });
  const p = meta?.prefill_num_workers || null;
  const d = meta?.decode_num_workers || null;
  const prefillComplete =
    (scope === 'service' || scope === 'frontend') && counts.prefill > 0 && counts.prefill === p;
  const incomplete = !p || !d || counts.prefill !== p || counts.decode !== d;
  const coverage = `${t.coverage}: ${SOURCE_ROLE_LABEL[locale].prefill} ${counts.prefill}/${p ?? '?'} · ${SOURCE_ROLE_LABEL[locale].decode} ${counts.decode}/${d ?? '?'}`;
  const status = meta && counterStatus(meta);
  const reason =
    status && status !== 'verified'
      ? t[status]
      : scope === 'pooled'
        ? status === 'verified'
          ? t.pooledNote
          : t.unverified
        : null;
  const family = frameworkFamily(meta?.framework);
  const label = withheld || scope === 'pooled' ? t.service : t[scope];
  return {
    scope,
    responseOnly:
      layoutWithheld ||
      (metrics?.timeslicesCount === 0 &&
        metrics.startNs === 0 &&
        metrics.endNs === 0 &&
        meta?.server_response_requests !== undefined),
    layoutWithheld,
    pooledGauges: scope !== 'aggregate' || withheld || meta?.server_partial_capture === 1,
    partial: meta?.server_partial_capture === 1,
    label,
    sources,
    coverage,
    countNote: !p || !d ? t.unknown : incomplete ? t.different : null,
    reason,
    choice: reason ? t.unavailableChoice : scope === 'service' ? t.serviceChoice : label,
    incomplete,
    prefillComplete,
    family,
    withheld,
  };
}

export type MetricScope = ReturnType<typeof metricScope>;

/** What the counters of the shown source count, or null when nothing needs explaining. */
export function metricScopeNote(
  scope: MetricScope,
  diagnostic: boolean,
  locale: Locale,
): string | null {
  const t = TOOLBAR_STRINGS[locale];
  if (diagnostic && scope.scope !== 'aggregate') return t.diagnosticNote;
  if (scope.reason || scope.scope === 'aggregate') return null;
  if (scope.scope === 'service' && scope.family === 'atom') return t.atomNote;
  if (scope.scope === 'service' && scope.family === 'tokenspeed') return t.tokenSpeedNote;
  return t[`${scope.scope}Note`];
}

/** Whether the hits and the prompts of the shown source are counted over the same requests. */
export function usesPromptDenominator(scope: MetricScope, sourceId: string | null): boolean {
  return sourceId === null
    ? scope.scope === 'service' && scope.family !== 'atom' && scope.family !== 'tokenspeed'
    : ['role:prefill', 'role:decode'].includes(sourceId);
}
