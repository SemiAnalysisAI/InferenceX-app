import type {
  QueueDepthPoint,
  TimeSeriesPoint,
  TraceServerMetrics,
} from '@/hooks/api/use-trace-server-metrics';

export type StagePhase = 'warmup' | 'profiling';

export interface ServerSeriesLike {
  kvCacheUsage: TimeSeriesPoint[];
  prefixCacheHitRate: TimeSeriesPoint[];
  queueDepth: QueueDepthPoint[];
  promptTokensBySource: Record<string, TimeSeriesPoint[]>;
  prefillTps: TimeSeriesPoint[];
  decodeTps: TimeSeriesPoint[];
  prefixCacheHitsTps: TimeSeriesPoint[];
  hostKvCacheUsage: TimeSeriesPoint[];
  kvCacheUsageByEngine: { engineLabel: string; points: TimeSeriesPoint[] }[];
}

export function phaseBoundarySec(
  serverMetrics: Pick<TraceServerMetrics, 'startNs'> | null | undefined,
  boundaryNs: number | null | undefined,
): number | null {
  if (!serverMetrics || typeof boundaryNs !== 'number') return null;
  return Math.max(0, (boundaryNs - serverMetrics.startNs) / 1e9);
}

export interface PhaseSlicedSeries<S> {
  series: S;
  durationS: number;
}

export function sliceServerSeriesByPhase<S extends ServerSeriesLike>(
  series: S,
  phase: StagePhase,
  boundarySec: number | null,
  fullDurationS: number,
): PhaseSlicedSeries<S> {
  if (boundarySec === null) return { series, durationS: fullDurationS };
  const b = boundarySec;
  const keep = phase === 'warmup' ? (t: number) => t < b : (t: number) => t >= b;
  const rebase = phase === 'profiling' ? (t: number) => t - b : (t: number) => t;

  const sliceTs = (pts: TimeSeriesPoint[]): TimeSeriesPoint[] =>
    pts.filter((p) => keep(p.t)).map((p) => ({ ...p, t: rebase(p.t) }));
  const sliceQd = (pts: QueueDepthPoint[]): QueueDepthPoint[] =>
    pts.filter((p) => keep(p.t)).map((p) => ({ ...p, t: rebase(p.t) }));
  const sliceRecord = (
    rec: Record<string, TimeSeriesPoint[]>,
  ): Record<string, TimeSeriesPoint[]> => {
    const out: Record<string, TimeSeriesPoint[]> = {};
    for (const [k, v] of Object.entries(rec)) out[k] = sliceTs(v);
    return out;
  };

  const slicedFields: ServerSeriesLike = {
    kvCacheUsage: sliceTs(series.kvCacheUsage),
    prefixCacheHitRate: sliceTs(series.prefixCacheHitRate),
    queueDepth: sliceQd(series.queueDepth),
    promptTokensBySource: sliceRecord(series.promptTokensBySource),
    prefillTps: sliceTs(series.prefillTps),
    decodeTps: sliceTs(series.decodeTps),
    prefixCacheHitsTps: sliceTs(series.prefixCacheHitsTps),
    hostKvCacheUsage: sliceTs(series.hostKvCacheUsage),
    kvCacheUsageByEngine: series.kvCacheUsageByEngine.map((e) => ({
      engineLabel: e.engineLabel,
      points: sliceTs(e.points),
    })),
  };

  const durationS = phase === 'warmup' ? b : Math.max(1, fullDurationS - b);
  return { series: { ...series, ...slicedFields } as S, durationS };
}
