import type { PointMeta, TraceServerMetrics } from '@/hooks/api/use-trace-server-metrics';
import { withholdsLayout } from '@/lib/benchmarks/partner-preview';
import { counterStatus } from '@/lib/benchmarks/server-evidence';
import type { Locale } from '@/lib/i18n/i18n';

const COPY = {
  en: {
    preview: 'Server metrics withheld. The deployment behind this preview result is not published.',
    pooled: 'Service intervals unavailable. Pooled counters can count the same prompt twice.',
    throughput:
      'Throughput unavailable. Server samples are incomplete or inconsistent with profiling totals.',
    identity: 'Trace charts unavailable. The attached trace does not match this benchmark point.',
    population:
      'Trace charts unavailable. Missing or invalid profiling counts: completed requests, mean input tokens or mean output tokens.',
    absent:
      'Server metrics unavailable. No server trace was returned. The metrics CSV may be missing.',
    service: 'Service throughput and cache hits unavailable. ',
    missing: 'Required token or request counts are missing or invalid.',
    mismatch: 'Server token counts disagree with the client profiling window.',
    unverified: 'The server capture has not been verified.',
    cache: 'Cache hits unavailable. The profiling counters are incomplete or inconsistent.',
    intervals:
      'Cache intervals unavailable. A profiling total cannot establish per-interval values.',
  },
  zh: {
    preview: '服务端指标暂不公开。该预览结果的部署配置尚未发布。',
    pooled: '服务端分时段指标不可用。合并各端点计数可能重复统计同一条 prompt。',
    throughput: '吞吐量不可用。服务端采样不完整或与 profiling 汇总值不一致。',
    identity: 'trace 图表不可用。关联的 trace 与当前基准测试数据点不匹配。',
    population:
      'trace 图表不可用。profiling 阶段的已完成请求数、平均输入或平均输出 token 数中至少有一项缺失或无效。',
    absent: '服务端指标不可用。未返回服务端 trace，可能缺少指标 CSV。',
    service: '服务吞吐量和 cache 命中数据不可用。',
    missing: '必要的 token 数或请求数缺失或无效。',
    mismatch: '服务端 token 计数与客户端 profiling 阶段的统计不符。',
    unverified: '服务端采集数据尚未核实。',
    cache: 'cache 命中数据不可用。profiling 计数器不完整或不一致。',
    intervals: '分时段 cache 数据不可用。无法从 profiling 汇总值推算各区间的数据。',
  },
} as const;

export function traceBlockReason(meta: PointMeta | null | undefined) {
  if (meta?.server_trace_identity_mismatch === 1) return 'identity';
  if (meta?.server_profile_invalid === 1) return 'population';
  return undefined;
}

// A null response has no trace. A missing counter on a returned trace says
// nothing about the presence of the CSV or the independent KV and queue gauges.
export function counterAvailability(meta: PointMeta | null | undefined, locale: Locale) {
  const t = COPY[locale];
  const blocked = traceBlockReason(meta);
  if (blocked) return { throughput: t[blocked], cache: t[blocked], intervals: undefined };
  if (meta && withholdsLayout(meta.model))
    return { throughput: t.preview, cache: t.preview, intervals: undefined };
  const status = meta ? counterStatus(meta) : undefined;
  const throughput =
    meta === null ? t.absent : status && status !== 'verified' ? t.service + t[status] : undefined;
  const cache =
    throughput ??
    (meta?.server_cache_incomplete === 1 || (status === 'verified' && !meta?.server_cache_available)
      ? t.cache
      : undefined);
  return { throughput, cache, intervals: status === 'verified' ? t.intervals : undefined };
}

// A verified profiling total does not establish the scope of the stored series.
function pooledScope(metrics: TraceServerMetrics) {
  return metrics.scope === 'pooled' || (!metrics.scope && metrics.meta?.disagg);
}

export function chartAvailability(
  metrics: TraceServerMetrics | null | undefined,
  locale: Locale,
  diagnostic = false,
) {
  const base = counterAvailability(metrics === null ? null : metrics?.meta, locale);
  if (!metrics || traceBlockReason(metrics.meta) || withholdsLayout(metrics.meta?.model ?? ''))
    return base;
  if (diagnostic) return { throughput: undefined, cache: base.cache, intervals: undefined };
  const t = COPY[locale];
  if (pooledScope(metrics))
    return {
      throughput: base.throughput ?? t.pooled,
      cache: base.cache ?? t.pooled,
      intervals: undefined,
    };
  if (
    metrics.meta?.server_counter_status === 'verified' &&
    metrics.prefillTps.length === 0 &&
    metrics.decodeTps.length === 0
  )
    return { ...base, throughput: t.throughput };
  return base;
}
