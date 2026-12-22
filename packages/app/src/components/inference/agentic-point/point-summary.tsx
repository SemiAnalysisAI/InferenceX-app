'use client';

import { useMemo, type ReactNode } from 'react';

import type { PointMeta, TraceServerMetrics } from '@/hooks/api/use-trace-server-metrics';
import { frameworkFamily } from '@/lib/catalog/framework-family';
import type { Locale } from '@/lib/i18n/i18n';
import { combinedCacheHit, engineCacheHit, isKvOffloadEnabled } from '@/lib/benchmarks/kv-offload';
import { useLocale } from '@/lib/i18n/use-locale';
import { CacheReuseLink } from '@/components/inference/ui/CacheReuseLink';
import { InfoHelp } from '@/components/ui/option-info';
import { counterAvailability, traceBlockReason } from './counter-availability';
import {
  offloadTypeLabel,
  versionedComponentLabel,
} from '@/components/inference/utils/runtime-metadata-labels';

export const POINT_SUMMARY_STRINGS = {
  en: {
    selectedPoint: 'Selected point',
    coverage: 'Server token totals are within 5% of the client totals.',
    coverageHelp:
      'This does not confirm that both counted the same requests. We check input and output separately against completed profiling requests.',
    disagg: 'disagg',
    multiNodeAggregate: 'multi-node aggregate',
    githubRun: 'GitHub Actions run →',
    offloadType: 'Offload Type',
    offloadBackend: 'KV Offload Engine',
    transferEngine: 'KV Transfer Engine',
    router: 'Router',
    concurrency: 'Concurrency',
    responseUsage: 'Completed response usage (profiling)',
    responseCounts: (input: string, output: string, requests: string) =>
      `${input} input tokens · ${output} output tokens · ${requests} ${requests === '1' ? 'request' : 'requests'}`,
    gpuCacheHit: 'Chip cache hit',
    cpuCacheHit: 'CPU cache hit',
    combinedCacheHit: 'Combined chip + CPU cache hit',
    profileLocal: 'Profiling · local cache hit',
    profileExternal: 'Profiling · external KV hit',
    profileHost: 'Profiling · CPU hit',
    profileCombined: 'Profiling · combined cache hit',
    hostIncluded: 'External KV hits include CPU hits.',
    incomplete: 'Profiling cache counters are incomplete.',
    cacheHelp: 'Why is the cache hit rate unavailable?',
    prefillChip: 'Prefill · HBM share',
    prefillCombined: 'Prefill · chip + CPU share',
    prefillExternal: 'Prefill · external KV share',
    prefillHost: 'Prefill · CPU share',
    sourceTotal: 'Shares use the sum of reported prefill source samples over the full trace.',
    enabledLegacy: 'Enabled (legacy data)',
    disabledLegacy: 'Disabled (legacy data)',
    none: 'None',
  },
  zh: {
    selectedPoint: '已选数据点',
    coverage: '服务端与客户端的 token 总数相差不超过 5%。',
    coverageHelp:
      '这并不能证明两端统计的是同一批请求。我们分别核对 profiling 阶段已完成请求的输入和输出 token 总数。',
    disagg: '分离式',
    multiNodeAggregate: '多节点聚合',
    githubRun: 'GitHub Actions 运行记录 →',
    offloadType: 'offload 类型',
    offloadBackend: 'KV offload 引擎',
    transferEngine: 'KV 传输引擎',
    router: '路由器',
    concurrency: '并发数',
    responseUsage: '已完成响应的用量（profiling 阶段）',
    responseCounts: (input: string, output: string, requests: string) =>
      `输入 ${input} 个 token · 输出 ${output} 个 token · ${requests} 个请求`,
    gpuCacheHit: '芯片 cache 命中率',
    cpuCacheHit: 'CPU cache 命中率',
    combinedCacheHit: '芯片 + CPU 综合 cache 命中率',
    profileLocal: 'profiling · 本地 cache 命中率',
    profileExternal: 'profiling · 外部 KV 命中率',
    profileHost: 'profiling · CPU 命中率',
    profileCombined: 'profiling · 综合 cache 命中率',
    hostIncluded: '外部 KV 命中已包含 CPU 命中。',
    incomplete: 'profiling 阶段的 cache 计数器不完整。',
    cacheHelp: '为什么没有 cache 命中率？',
    prefillChip: '预填充 · HBM 占比',
    prefillCombined: '预填充 · 芯片 + CPU 占比',
    prefillExternal: '预填充 · 外部 KV 占比',
    prefillHost: '预填充 · CPU 占比',
    sourceTotal: '占比以整段 trace 中预填充端各来源的采样值总和为分母。',
    enabledLegacy: '已启用（旧版数据）',
    disabledLegacy: '已禁用（旧版数据）',
    none: '无',
  },
} as const;

export const POINT_SUMMARY_HELP = {
  en: {
    local: 'Share of prompt tokens that reused KV data already on the chip.',
    external:
      'Share of prompt tokens that reused KV data from outside the chip. This can include CPU memory or a remote cache.',
    host: 'Share of prompt tokens served from CPU memory. If an external KV rate is shown, it already includes these hits.',
    combined:
      'The server reports one hit rate for chip and CPU memory together. It does not say how much each tier contributed.',
    prefillChip:
      'Share of reported prefill tokens that reused KV data in chip memory across the full trace.',
    prefillExternal:
      'Share of reported prefill tokens that reused KV data from outside the chip across the full trace. A transfer alone does not identify the memory tier.',
    prefillHost:
      'Share of reported prefill tokens that reused KV data from CPU memory across the full trace.',
    prefillCombined:
      'Share of reported prefill tokens that reused KV data on the chip or CPU across the full trace. The samples do not separate the two tiers.',
    pooled:
      'A missing rate does not mean zero hits. Adding prefill and decode counts can count the same prompt twice during a KV transfer.',
    missing:
      'The server did not report enough consistent counts to calculate this rate. A missing value does not mean zero hits.',
    responseUsage:
      'These token counts come from successful profiling responses. They exclude warmup, failed and cancelled requests, so the client timeline can show more requests.',
  },
  zh: {
    local: '在所有 prompt token 中，复用了芯片内已有 KV 数据的 token 占比。',
    external:
      '在所有 prompt token 中，复用了芯片外 KV 数据的 token 占比。数据可能来自 CPU 内存或远端 cache。',
    host: '在所有 prompt token 中，命中 CPU 内存的 token 占比。如果同时显示外部 KV 命中率，其中已包含这些命中。',
    combined: '服务端只上报芯片和 CPU 内存的综合命中率，无法区分各自的贡献。',
    prefillChip: '在整段 trace 上报的预填充 token 中，复用了芯片内 KV 数据的 token 占比。',
    prefillExternal:
      '在整段 trace 上报的预填充 token 中，复用了芯片外 KV 数据的 token 占比。仅凭传输记录无法判断数据来自哪一层存储。',
    prefillHost: '在整段 trace 上报的预填充 token 中，复用了 CPU 内存中 KV 数据的 token 占比。',
    prefillCombined:
      '在整段 trace 上报的预填充 token 中，复用了芯片或 CPU 内存中 KV 数据的 token 占比。采样数据未区分这两层。',
    pooled:
      '缺失不代表命中次数为零。交接 KV 数据时，如果把预填充端和解码端的计数相加，可能会重复统计同一条 prompt。',
    missing: '服务端上报的计数不完整或不一致，无法计算此命中率。缺失不代表命中次数为零。',
    responseUsage:
      '这些 token 数来自 profiling 阶段成功返回的响应，不含 warmup、失败或已取消的请求。因此客户端时间线上的请求数可能更多。',
  },
} as const;

const fmtPct = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) || v < 0 || v > 1
    ? '—'
    : `${(v * 100).toFixed(2)}%`;

function MetaLine({
  label,
  value,
  help,
}: {
  label: string;
  value: ReactNode;
  help?: keyof typeof POINT_SUMMARY_HELP.en;
}) {
  const locale = useLocale();
  return (
    <div className="flex min-w-0 flex-col gap-0.5 wrap-anywhere">
      <span className="flex items-center text-xs font-medium text-muted-foreground">
        {label}
        {help && (
          <InfoHelp label={label} value={`point-${help}`} analyticsEvent="selector_help_opened">
            {POINT_SUMMARY_HELP[locale][help]}
          </InfoHelp>
        )}
      </span>
      <span className="text-sm font-medium text-foreground">{value}</span>
    </div>
  );
}

const tokenCount = (value: number | undefined): value is number =>
  value !== undefined && Number.isSafeInteger(value) && value >= 0;

function CompletedResponseUsage({ meta, locale }: { meta: PointMeta; locale: Locale }) {
  const input = meta.server_response_prompt_tokens;
  const output = meta.server_response_generation_tokens;
  const requests = meta.server_response_requests;
  if (
    traceBlockReason(meta) ||
    !tokenCount(input) ||
    !tokenCount(output) ||
    !tokenCount(requests) ||
    requests === 0
  )
    return null;
  const t = POINT_SUMMARY_STRINGS[locale];
  const { format } = new Intl.NumberFormat(locale);
  return (
    <p className="mt-2 text-xs text-muted-foreground" data-testid="completed-response-usage">
      <span className="inline-flex items-center font-medium text-foreground">
        {t.responseUsage}:
        <InfoHelp
          label={t.responseUsage}
          value="point-responseUsage"
          analyticsEvent="selector_help_opened"
        >
          {POINT_SUMMARY_HELP[locale].responseUsage}
        </InfoHelp>
      </span>{' '}
      {t.responseCounts(format(input), format(output), format(requests))}
    </p>
  );
}

function offloadDisplay(meta: PointMeta, locale: Locale): string {
  const t = POINT_SUMMARY_STRINGS[locale];
  const type = meta.kv_offloading?.trim();
  if (type) return type.toLowerCase() === 'none' ? t.none : offloadTypeLabel(type);
  if (!meta.offload_mode) return t.none;
  return meta.offload_mode.toLowerCase() === 'on' ? t.enabledLegacy : t.disabledLegacy;
}

type PromptSources = TraceServerMetrics['promptTokensBySource'];

// A verified run summary does not upgrade older worker charts. Use the selected
// chart's own tier evidence, including explicitly measured zero-valued buckets.
export function combinedChartCache(meta: PointMeta, sources?: PromptSources) {
  return (
    isKvOffloadEnabled(meta) &&
    frameworkFamily(meta.framework) === 'trt' &&
    !['gpu', 'CPU offload', 'remote', 'connector'].some(
      (tier) => sources?.[`cache hit (${tier})`]?.length,
    )
  );
}

// The same denominator as the cumulative source chart, not a claim about all requests.
// A missing bucket can mean the counter was never exported; do not manufacture a zero.
function sourceShares(sources: PromptSources | undefined, atom: boolean) {
  if (!sources) return {};
  const totals = Object.fromEntries(
    Object.entries(sources)
      .filter(([, points]) => points.length > 0)
      .map(([name, points]) => [name, points.reduce((sum, point) => sum + point.value, 0)]),
  );
  const total = Object.values(totals).reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return {};
  const share = (count: number | undefined) => (count === undefined ? undefined : count / total);
  // Older ATOM charts stored LMCache counters under the CPU bucket. They
  // establish external reuse, not the memory tier that served it.
  const host = totals['cache hit (CPU offload)'];
  return {
    chip: share(totals.local_cache_hit ?? totals['cache hit (HBM)'] ?? totals['cache hit (gpu)']),
    external: share(
      totals.external_kv_transfer ?? totals['cache hit (LMCache)'] ?? (atom ? host : undefined),
    ),
    cpu: atom ? undefined : share(host),
  };
}

// Versioned counters and sampled source shares have different denominators.
// Never fill a missing profiling rate with a full-trace share.
function profilingRates(meta: PointMeta) {
  const family = frameworkFamily(meta.framework);
  const host =
    family === 'sglang' ||
    family === 'tokenspeed' ||
    ((family === 'trt' || family === 'vllm') && meta.server_cache_tiers_verified === 1);
  const local = meta.server_gpu_cache_hit_rate ?? null;
  const cpu = host ? (meta.server_cpu_cache_hit_rate ?? null) : null;
  const external = meta.server_external_cache_hit_rate ?? null;
  if (
    local === null ||
    [local, external, cpu].some((n) => n !== null && (!Number.isFinite(n) || n < 0 || n > 1)) ||
    local + (external ?? cpu ?? 0) > 1 + 1e-9 ||
    (external !== null && cpu !== null && cpu > external + 1e-9)
  )
    return null;
  return { local, cpu, external };
}

export function PointSummary({
  meta,
  prefillSources,
}: {
  meta: PointMeta;
  prefillSources?: PromptSources;
}) {
  const locale = useLocale();
  const t = POINT_SUMMARY_STRINGS[locale];
  const atom = frameworkFamily(meta.framework) === 'atom';
  const showCpuCacheHit = isKvOffloadEnabled(meta) && !atom;
  const versioned = typeof meta.server_metrics_ingest_version === 'number';
  const profile =
    meta.server_metrics_ingest_version === 1 &&
    meta.server_cache_hit_rate_source === 'trace_counters'
      ? profilingRates(meta)
      : null;
  const unavailable = counterAvailability(meta, locale).cache;
  const incomplete =
    Boolean(unavailable) || meta.server_cache_incomplete === 1 || (versioned && !profile);
  const sampled = !incomplete && !versioned && meta.disagg;
  const showCombinedCacheHit = sampled
    ? combinedChartCache(meta, prefillSources)
    : combinedCacheHit(meta);
  const recorded = engineCacheHit(meta);
  const shares = useMemo(
    () => sourceShares(sampled ? prefillSources : undefined, atom),
    [sampled, prefillSources, atom],
  );
  const offloadBackend = versionedComponentLabel(
    meta.kv_offload_backend,
    meta.kv_offload_backend_version,
  );
  const transferEngine = versionedComponentLabel(meta.kv_p2p_transfer, null);
  const router = versionedComponentLabel(meta.router_name, meta.router_version);
  const missingHelp = meta.disagg ? 'pooled' : 'missing';

  return (
    <div className="mb-4" data-testid="point-summary">
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <p className="text-sm text-muted-foreground">
          {t.selectedPoint}
          {meta.disagg ? ` · ${t.disagg}` : ''}
          {!meta.disagg && meta.is_multinode ? ` · ${t.multiNodeAggregate}` : ''}
          {meta.spec_method && meta.spec_method !== 'none' ? ` · spec=${meta.spec_method}` : ''}
        </p>
        <div className="flex flex-wrap items-baseline justify-end gap-x-4 gap-y-1">
          {meta.benchmark_type === 'agentic_traces' && (
            <CacheReuseLink
              point={meta}
              className="text-xs text-muted-foreground hover:text-foreground underline"
            />
          )}
          {meta.run_url && !meta.hardware.startsWith('tpu') && (
            <a
              href={meta.run_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-muted-foreground hover:text-foreground underline"
            >
              {t.githubRun}
            </a>
          )}
        </div>
      </div>
      {meta.server_counter_status === 'verified' && !traceBlockReason(meta) && (
        <div
          className="mb-2 flex items-center gap-1 text-xs text-muted-foreground"
          data-testid="token-coverage"
        >
          {t.coverage}
          <InfoHelp
            label={t.coverage}
            value="point-token-coverage"
            analyticsEvent="selector_help_opened"
          >
            {t.coverageHelp}
          </InfoHelp>
        </div>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <MetaLine label={t.offloadType} value={offloadDisplay(meta, locale)} />
        {offloadBackend && <MetaLine label={t.offloadBackend} value={offloadBackend} />}
        {transferEngine && <MetaLine label={t.transferEngine} value={transferEngine} />}
        {router && <MetaLine label={t.router} value={router} />}
        <MetaLine label={t.concurrency} value={meta.conc} />
        {incomplete ? null : profile ? (
          <>
            <MetaLine
              label={showCombinedCacheHit ? t.profileCombined : t.profileLocal}
              help={showCombinedCacheHit ? 'combined' : 'local'}
              value={fmtPct(profile.local)}
            />
            {profile.external !== null && (
              <MetaLine
                label={t.profileExternal}
                help="external"
                value={fmtPct(profile.external)}
              />
            )}
            {profile.cpu !== null && (
              <MetaLine label={t.profileHost} help="host" value={fmtPct(profile.cpu)} />
            )}
          </>
        ) : sampled ? (
          <>
            <MetaLine
              label={showCombinedCacheHit ? t.prefillCombined : t.prefillChip}
              help={
                shares.chip === undefined
                  ? missingHelp
                  : showCombinedCacheHit
                    ? 'prefillCombined'
                    : 'prefillChip'
              }
              value={fmtPct(shares.chip)}
            />
            {shares.external !== undefined && (
              <MetaLine
                label={t.prefillExternal}
                help="prefillExternal"
                value={fmtPct(shares.external)}
              />
            )}
            {showCpuCacheHit && !showCombinedCacheHit && shares.cpu !== undefined && (
              <MetaLine label={t.prefillHost} help="prefillHost" value={fmtPct(shares.cpu)} />
            )}
          </>
        ) : (
          <>
            <MetaLine
              label={showCombinedCacheHit ? t.combinedCacheHit : t.gpuCacheHit}
              help={recorded ? (showCombinedCacheHit ? 'combined' : 'local') : 'missing'}
              value={fmtPct(recorded?.chip)}
            />
            {showCpuCacheHit && !showCombinedCacheHit && (
              <MetaLine
                label={t.cpuCacheHit}
                help={typeof recorded?.cpu === 'number' ? 'host' : 'missing'}
                value={fmtPct(recorded?.cpu)}
              />
            )}
          </>
        )}
        {meta.isl !== null && <MetaLine label="ISL" value={meta.isl} />}
        {meta.osl !== null && <MetaLine label="OSL" value={meta.osl} />}
      </div>
      <CompletedResponseUsage meta={meta} locale={locale} />
      {incomplete ? (
        <p className="mt-2 flex items-center text-xs text-muted-foreground">
          {unavailable ?? t.incomplete}
          {!traceBlockReason(meta) && (
            <InfoHelp
              label={t.cacheHelp}
              value={`point-${missingHelp}`}
              analyticsEvent="selector_help_opened"
            >
              {POINT_SUMMARY_HELP[locale][missingHelp]}
            </InfoHelp>
          )}
        </p>
      ) : profile && profile.cpu !== null && profile.external !== null ? (
        <p className="mt-2 text-xs text-muted-foreground">{t.hostIncluded}</p>
      ) : (
        sampled &&
        Object.values(shares).some((value) => value !== undefined) && (
          <p className="mt-2 text-xs text-muted-foreground">{t.sourceTotal}</p>
        )
      )}
    </div>
  );
}
