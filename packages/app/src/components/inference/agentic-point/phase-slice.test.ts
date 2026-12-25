import { describe, expect, it } from 'bun:test';

import type { RequestRecord, RequestTimeline } from '@/hooks/api/use-request-timeline';
import {
  phaseBoundarySec,
  requestsForPhase,
  sliceServerSeriesByPhase,
  sliceTimelineByPhase,
  type ServerSeriesLike,
} from './phase-slice';

function req(overrides: Partial<RequestRecord>): RequestRecord {
  return {
    cid: 'c',
    ti: 0,
    wid: 'w',
    ad: 0,
    phase: 'profiling',
    credit: 0,
    start: 0,
    ack: null,
    end: 1,
    ttftMs: null,
    tpotMs: null,
    isl: null,
    osl: null,
    cancelled: false,
    ...overrides,
  };
}

function timeline(requests: RequestRecord[], startNs = 1_000): RequestTimeline {
  return { version: 3, startNs, endNs: startNs + 1, durationS: 1, requests };
}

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

describe('requestsForPhase', () => {
  const rs = [
    req({ phase: 'warmup', isl: 1 }),
    req({ phase: 'profiling', isl: 2 }),
    req({ phase: 'unknown', isl: 3 }),
  ];

  it('profiling selects only profiling rows', () => {
    expect(requestsForPhase(rs, 'profiling').map((r) => r.isl)).toEqual([2]);
  });

  it('warmup selects everything that is not profiling', () => {
    expect(requestsForPhase(rs, 'warmup').map((r) => r.isl)).toEqual([1, 3]);
  });
});

describe('sliceTimelineByPhase', () => {
  const tl = timeline(
    [
      req({ phase: 'warmup', credit: 0, start: 0, ack: 10, end: 50, isl: 1 }),
      req({ phase: 'profiling', credit: 90, start: 100, ack: 120, end: 300, isl: 2 }),
    ],
    1_000,
  );
  const tlDur: RequestTimeline = { ...tl, durationS: 3 };

  it('returns the input unchanged for a single-phase timeline', () => {
    const single = timeline([req({ phase: 'profiling', start: 5 })]);
    expect(sliceTimelineByPhase(single, 'profiling')).toBe(single);
  });

  it('warmup keeps pre-boundary requests, no rebase, startNs unchanged', () => {
    const out = sliceTimelineByPhase(tlDur, 'warmup');
    expect(out.requests.map((r) => r.isl)).toEqual([1]);
    expect(out.requests[0]!.start).toBe(0);
    expect(out.startNs).toBe(1_000);
  });

  it('profiling keeps post-boundary requests and rebases offsets + startNs', () => {
    const out = sliceTimelineByPhase(tlDur, 'profiling');
    expect(out.requests.map((r) => r.isl)).toEqual([2]);
    expect(out.requests[0]!.start).toBe(0);
    expect(out.requests[0]!.end).toBe(200);
    expect(out.requests[0]!.ack).toBe(20);
    expect(out.startNs).toBe(1_100);
  });

  it('keeps the first profiling request at epoch scale (#440016)', () => {
    const boundary = 323_544_655_000;
    const epoch = timeline(
      [req({ phase: 'warmup', start: boundary - 1000 }), req({ start: boundary })],
      1_790_000_000_000_000_000,
    );
    expect(sliceTimelineByPhase(epoch, 'profiling').requests.map((r) => r.start)).toEqual([0]);
  });
});
