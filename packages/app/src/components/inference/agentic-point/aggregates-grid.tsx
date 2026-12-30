'use client';

import type { AgenticAggregateMap, MetricPercentiles } from '@/hooks/api/use-agentic-aggregates';
import type { BenchmarkSibling } from '@/hooks/api/use-benchmark-siblings';
import { EmptyState } from '@/components/ui/empty-state';

import { AggregateChart, type AggregatePoint, type PercentileKey } from './aggregate-chart';
import { ExpandableChart } from './expandable-chart';
import { chipLabel } from './sibling-nav';
import { useLocale } from '@/lib/i18n/use-locale';

function toAggPoint(
  sibling: { id: number; label: string },
  pct: MetricPercentiles | null | undefined,
  max = Infinity,
): AggregatePoint {
  const values: Partial<Record<PercentileKey, number>> = {};
  if (pct && pct.n > 0) {
    for (const key of ['mean', 'p50', 'p75', 'p90', 'p95', 'p99'] as const) {
      const value = pct[key];
      if (Number.isFinite(value) && value >= 0 && value <= max) values[key] = value;
    }
  }
  return { id: sibling.id, label: sibling.label, values };
}

export function AggregatesGrid({
  siblings,
  aggregates,
  isLoading,
  blockedPrefixId,
  framework,
}: {
  siblings: BenchmarkSibling[];
  aggregates: AgenticAggregateMap | undefined;
  isLoading: boolean;
  blockedPrefixId?: number;
  /** Engine of the SKU, so each label follows the same layout rule as the sibling strip. */
  framework?: string;
}) {
  const locale = useLocale();
  const t =
    locale === 'zh'
      ? {
          missing: '尚未加载同一 SKU 下的数据点。请先打开任一数据点。',
          loading: (count: number) => `正在解析 trace 数据，并汇总 ${count} 个配置……`,
          isl: '各配置的 ISL 分布',
          osl: '各配置的 OSL 分布',
          kv: '各配置的 KV cache 利用率',
          prefix: '各配置的 Prefix cache 命中率（已核实的区间）',
          noRequests: '数据不可用。没有有效的请求样本。',
          noKv: '数据不可用。没有有效的 KV cache 利用率样本。',
          noPrefix: '数据不可用。没有经过核实的 cache 命中率采样区间。',
          islHelp: '每个请求按输入 token 数统计。P95 表示 95% 的样本请求的输入长度不超过这个值。',
          oslHelp: '每个请求按实际生成的 token 数统计。图表不计入预热请求和已取消的请求。',
          kvHelp:
            '每次采样记录已占用的 KV cache 容量占比。利用率高表示剩余空间少，并不代表大部分请求都命中了缓存。',
          prefixHelp:
            '每个采样区间的权重相同，与处理的 token 数无关。如果命中的 token 数无法与同一时段内可复用的输入 token 数配对，或超过该数值，就排除这个区间。',
        }
      : {
          missing: 'SKU sibling list not loaded yet — open a point to populate.',
          loading: (count: number) =>
            `Computing aggregates across ${count} configs… (parsing trace blobs)`,
          isl: 'ISL Distribution (Across Configs)',
          osl: 'OSL Distribution (Across Configs)',
          kv: 'KV Cache Utilization (Across Configs)',
          prefix: 'Prefix Cache Hit Rate (Verified Intervals)',
          noRequests: 'Unavailable. No valid request samples.',
          noKv: 'Unavailable. No valid KV utilization samples.',
          noPrefix: 'Unavailable. No verified cache intervals.',
          islHelp:
            'Each request contributes its input length in tokens. P95 shows the input length at or below which 95% of sampled requests fall.',
          oslHelp:
            'Each request contributes the number of tokens it generated. The chart excludes warmup and cancelled requests.',
          kvHelp:
            'This shows the fraction of KV cache capacity in use at each sample. High utilization means the cache is full or nearly full, not that most prompts hit the cache.',
          prefixHelp:
            'Each interval counts equally, even if it processed fewer tokens. We omit intervals where cache hits cannot be matched to eligible prompt tokens or exceed that count.',
        };
  if (siblings.length === 0) {
    return <EmptyState>{t.missing}</EmptyState>;
  }
  if (isLoading && !aggregates) {
    return <EmptyState>{t.loading(siblings.length)}</EmptyState>;
  }
  const labeled = siblings.map((s) => ({ id: s.id, label: chipLabel(s, framework) }));
  const islPoints = labeled.map((s) => toAggPoint(s, aggregates?.[s.id]?.isl));
  const oslPoints = labeled.map((s) => toAggPoint(s, aggregates?.[s.id]?.osl));
  const serverPoints = (key: 'kvCacheUtil' | 'prefixCacheHitRate') =>
    labeled.map((s) => {
      const aggregate = aggregates?.[s.id];
      const blocked = key === 'prefixCacheHitRate' && s.id === blockedPrefixId;
      const point = toAggPoint(s, blocked ? null : aggregate?.[key], 1);
      if (aggregate?.serverChartWindow?.[key] && Object.keys(point.values).length > 0) {
        point.chartSample = true;
        point.missingEndSeconds = aggregate.serverChartWindow.missingEndSeconds;
      }
      return point;
    });
  const kvPoints = serverPoints('kvCacheUtil');
  const prefixPoints = serverPoints('prefixCacheHitRate');
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-10 lg:grid-cols-2">
      <ExpandableChart
        title={t.isl}
        help={t.islHelp}
        render={(size) => (
          <AggregateChart
            points={islPoints}
            unavailable={t.noRequests}
            unit={locale === 'zh' ? 'token' : 'tokens'}
            {...size}
          />
        )}
      />
      <ExpandableChart
        title={t.osl}
        help={t.oslHelp}
        render={(size) => (
          <AggregateChart
            points={oslPoints}
            unavailable={t.noRequests}
            unit={locale === 'zh' ? 'token' : 'tokens'}
            {...size}
          />
        )}
      />
      <ExpandableChart
        title={t.kv}
        help={t.kvHelp}
        render={(size) => (
          <AggregateChart
            points={kvPoints}
            unavailable={t.noKv}
            unit="%"
            yMax={1}
            yFmt={(v) => `${(v * 100).toFixed(0)}%`}
            {...size}
          />
        )}
      />
      <ExpandableChart
        title={t.prefix}
        help={t.prefixHelp}
        render={(size) => (
          <AggregateChart
            points={prefixPoints}
            unavailable={t.noPrefix}
            unit="%"
            yMax={1}
            yFmt={(v) => `${(v * 100).toFixed(0)}%`}
            {...size}
          />
        )}
      />
    </div>
  );
}
