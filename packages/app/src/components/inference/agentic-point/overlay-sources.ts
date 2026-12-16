import type { TraceServerMetrics } from '@/hooks/api/use-trace-server-metrics';
import { chartAvailability } from './counter-availability';

export interface OverlaySource {
  key: string;
  label: { en: string; zh: string };
  unit: string;
  color: string;
  points: (metrics: TraceServerMetrics) => { t: number; value: number }[];
}

const percent = (points: readonly { t: number; value: number }[]) =>
  points
    .filter(({ value }) => Number.isFinite(value) && value >= 0 && value <= 1)
    .map((p) => ({ t: p.t, value: p.value * 100 }));

export const OVERLAY_SOURCES: readonly OverlaySource[] = [
  {
    key: 'decodeTps',
    label: { en: 'Decode throughput', zh: 'Decode 吞吐量' },
    unit: 'tok/s',
    color: '#8b5cf6',
    points: (m) => m.decodeTps,
  },
  {
    key: 'prefillTps',
    label: { en: 'Prefill throughput', zh: 'Prefill 吞吐量' },
    unit: 'tok/s',
    color: '#06b6d4',
    points: (m) => m.prefillTps,
  },
  {
    key: 'kvCacheUsage',
    label: { en: 'KV cache utilization', zh: 'KV cache 利用率' },
    unit: '%',
    color: '#f59e0b',
    points: (m) => percent(m.kvCacheUsage),
  },
  {
    key: 'hostKvCacheUsage',
    label: { en: 'Host KV cache utilization', zh: '主机 KV cache 利用率' },
    unit: '%',
    color: '#d97706',
    points: (m) => percent(m.hostKvCacheUsage),
  },
  {
    key: 'prefixCacheHitRate',
    label: { en: 'Prefix cache hit rate', zh: 'Prefix cache 命中率' },
    unit: '%',
    color: '#10b981',
    points: (m) => percent(m.prefixCacheHitRate),
  },
  {
    key: 'prefixCacheHitsTps',
    label: { en: 'Prefix cache hits', zh: 'Prefix cache 命中量' },
    unit: 'tok/s',
    color: '#14b8a6',
    points: (m) => m.prefixCacheHitsTps,
  },
  {
    key: 'queueDepth',
    label: { en: 'Physical queue (running + waiting)', zh: '物理队列（运行中 + 等待中）' },
    unit: 'req',
    color: '#ec4899',
    points: (m) => m.queueDepth.map((p) => ({ t: p.t, value: p.total })),
  },
];

export function availableOverlaySources(
  metrics: TraceServerMetrics | null | undefined,
): OverlaySource[] {
  if (!metrics || metrics.meta?.server_trace_identity_mismatch === 1) return [];
  const unavailable = chartAvailability(metrics, 'en');
  return OVERLAY_SOURCES.filter((source) => {
    if (unavailable.throughput && (source.key === 'prefillTps' || source.key === 'decodeTps'))
      return false;
    if (
      unavailable.cache &&
      (source.key === 'prefixCacheHitRate' || source.key === 'prefixCacheHitsTps')
    )
      return false;
    return source.points(metrics).length > 0;
  });
}
