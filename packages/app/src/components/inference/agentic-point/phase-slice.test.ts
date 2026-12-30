import { describe, expect, it } from 'bun:test';

import { phaseBoundarySec, sliceServerSeriesByPhase, type ServerSeriesLike } from './phase-slice';

function makeSeries(ts: number[]): ServerSeriesLike {
  const pts = ts.map((t) => ({ t, value: t * 10 }));
  return {
    kvCacheUsage: pts,
    prefixCacheHitRate: pts,
    queueDepth: ts.map((t) => ({ t, running: t, waiting: t + 1, total: 2 * t + 1 })),
    promptTokensBySource: { src: pts },
    prefillTps: pts,
    decodeTps: pts,
    prefixCacheHitsTps: pts,
    hostKvCacheUsage: pts,
    kvCacheUsageByEngine: [{ engineLabel: 'e0', points: pts }],
  };
}

describe('phaseBoundarySec', () => {
  it('rebases through absolute ns by subtracting serverMetrics.startNs (origin gap)', () => {
    expect(phaseBoundarySec({ startNs: 76 * 1e9 }, 800 * 1e9)).toBe(724);
  });

  it('clamps a negative mapping to 0', () => {
    expect(phaseBoundarySec({ startNs: 5 * 1e9 }, 0)).toBe(0);
  });

  it('returns null when serverMetrics missing or no split', () => {
    expect(phaseBoundarySec(null, 1e9)).toBeNull();
    expect(phaseBoundarySec({ startNs: 0 }, null)).toBeNull();
  });
});

describe('sliceServerSeriesByPhase', () => {
  it('is an identity passthrough (full duration) when boundary is null', () => {
    const s = makeSeries([0, 1, 2]);
    const out = sliceServerSeriesByPhase(s, 'profiling', null, 99);
    expect(out.series).toBe(s);
    expect(out.durationS).toBe(99);
  });

  it('warmup keeps t < boundary, no rebase, durationS = boundary', () => {
    const s = makeSeries([0, 1, 2, 3, 4]);
    const out = sliceServerSeriesByPhase(s, 'warmup', 2, 5);
    expect(out.series.kvCacheUsage.map((p) => p.t)).toEqual([0, 1]);
    expect(out.durationS).toBe(2);
  });

  it('profiling keeps t >= boundary and rebases to start at 0', () => {
    const s = makeSeries([0, 1, 2, 3, 4]);
    const out = sliceServerSeriesByPhase(s, 'profiling', 2, 5);
    expect(out.series.kvCacheUsage.map((p) => p.t)).toEqual([0, 1, 2]);
    expect(out.series.kvCacheUsage.map((p) => p.value)).toEqual([20, 30, 40]);
    expect(out.durationS).toBe(3);
  });

  it('slices queueDepth, promptTokensBySource, and kvCacheUsageByEngine; preserves queue fields', () => {
    const s = makeSeries([0, 1, 2, 3]);
    const out = sliceServerSeriesByPhase(s, 'profiling', 2, 4);
    expect(out.series.queueDepth).toEqual([
      { t: 0, running: 2, waiting: 3, total: 5 },
      { t: 1, running: 3, waiting: 4, total: 7 },
    ]);
    expect(out.series.promptTokensBySource.src.map((p) => p.t)).toEqual([0, 1]);
    expect(out.series.kvCacheUsageByEngine[0]!.points.map((p) => p.t)).toEqual([0, 1]);
    expect(out.series.kvCacheUsageByEngine[0]!.engineLabel).toBe('e0');
  });

  it('does not mutate the input series', () => {
    const s = makeSeries([0, 1, 2]);
    const before = s.kvCacheUsage.map((p) => p.t);
    sliceServerSeriesByPhase(s, 'profiling', 1, 3);
    expect(s.kvCacheUsage.map((p) => p.t)).toEqual(before);
  });
});
