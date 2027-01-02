import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';
import { afterEach, describe, expect, it } from 'bun:test';

import { mixedPoolHardware } from '@/lib/catalog/pool-specs';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';
import {
  type AcceleratorCurve,
  featuredComparison,
  fetchAcceleratorSnapshot,
  landingReadings,
  landingTestDate,
} from './accelerator-data';

const model = 'DeepSeek-V4.1-Flash';
const signal = new AbortController().signal;

function point(x: number, y: number, date = '2026-12-21') {
  return { x, y, date, precision: 'fp4', preview: false, frontier: true };
}

function series(hwKey: string, points: ReturnType<typeof point>[], bestPerSku = true) {
  return { hwKey, points, bestPerSku, preview: points.some((p) => p.preview) };
}

function reply(body: unknown) {
  return Promise.resolve(Response.json(body));
}

afterEach(unstubAllGlobals);

describe('landing accelerator snapshot', () => {
  it('requests the live official AgentX ownership view and keeps preview status on the result', async () => {
    const sample = [point(300, 160), point(400, 100)].map((p) => ({ ...p, preview: true }));
    stubGlobal('fetch', (url: string, init: RequestInit) => {
      expect(init.signal).toBe(signal);
      const { pathname, searchParams } = new URL(url, 'https://example.org');
      expect(pathname).toBe('/api/v1/views/inference');
      expect(Object.fromEntries(searchParams)).toEqual({
        model,
        scenario: 'agentic-traces',
        precisions: 'fp4',
        percentile: 'p90',
        xmode: 'interactivity',
        metric: 'y_tokensPerDollarH',
        tokenBasis: 'total',
        tcoBasis: 'external',
        memoryBasis: 'provisioned',
        best: 'true',
        optimal: 'true',
      });
      return reply({
        params: { model, date: null },
        series: [
          series('vr200_dynamo-vllm', sample),
          series('b200_dynamo-sglang', [
            point(300, 140, '2026-12-23'),
            point(400, 80, '2026-12-23'),
          ]),
        ],
        overlays: [{ series: [series('b300_vllm', sample)] }],
      });
    });
    const snapshot = await fetchAcceleratorSnapshot(signal);
    expect(snapshot.model).toBe(model);
    expect(snapshot.date).toBe('2026-12-23');
    const results = landingReadings(snapshot.curves, 350);
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      name: 'Vera Rubin NVL72',
      vendor: 'NVIDIA',
      source: 'official',
      runIndex: null,
      preview: true,
      date: '2026-12-21',
      value: 130,
    });
    expect(results[1]).toMatchObject({ gpu: 'b200', name: 'B200', preview: false, value: 110 });
  });

  it('ranks the best covered curve per chip at the chosen speed, including a sibling of a lone TileRT point', async () => {
    stubGlobal('fetch', () =>
      reply({
        params: { model, date: '2026-12-23' },
        series: [
          series('mi355x_tilert', [point(350, 2000)]),
          series('mi355x_vllm', [point(300, 140), point(400, 110)]),
          series('mi355x_sglang', [point(300, 300), point(400, 250)], false),
          series('gb300_tilert', [point(300, 200), point(400, 60)]),
          series('gb300_dynamo-tilert', [point(300, 140), point(400, 100)]),
        ],
      }),
    );
    const { curves, date } = await fetchAcceleratorSnapshot(signal);
    expect(date).toBe('2026-12-23');
    const first = landingReadings(curves, 350);
    expect(first.map((r) => r.hwKey)).toEqual(['gb300_tilert', 'mi355x_vllm']);
    expect(first[1]).toMatchObject({ vendor: 'AMD', name: 'MI355X', value: 125 });
    expect(landingReadings(curves, 400).map((r) => r.hwKey)).toEqual([
      'mi355x_vllm',
      'gb300_dynamo-tilert',
    ]);
    expect(landingReadings(curves, 401)).toEqual([]);
  });

  it('never constructs a reading across days, precisions, or non-frontier points', async () => {
    stubGlobal('fetch', () =>
      reply({
        params: { model, date: null },
        series: [
          series('b200_vllm', [
            point(300, 160),
            point(400, 100, '2026-12-22'),
            { ...point(400, 100), precision: 'fp8' },
            { ...point(400, 100), frontier: false },
          ]),
        ],
      }),
    );
    const { curves } = await fetchAcceleratorSnapshot(signal);
    expect(landingReadings(curves, 350)).toEqual([]);
  });

  it('labels stitched estimates with the producer dates of just the selected bracket', async () => {
    const curveDate = '2026-12-23';
    const older = '2026-12-21';
    const recent = '2026-12-22';
    const points = [
      { ...point(400, 100, recent), curveDate },
      { ...point(300, 180, older), curveDate },
      { ...point(350, 140, older), curveDate },
    ];
    stubGlobal('fetch', () =>
      reply({ params: { model, date: null }, series: [series('b200_vllm', points)] }),
    );
    const snapshot = await fetchAcceleratorSnapshot(signal);
    expect(snapshot.date).toBe(curveDate);
    expect(snapshot.curves).toHaveLength(1);
    const [row] = snapshot.curves;
    expect(landingTestDate(row, 325)).toBe(older);
    expect(landingTestDate(row, 350)).toBe(older);
    expect(landingTestDate(row, 375)).toBeNull();
    expect(landingTestDate(row, 400)).toBe(recent);
    expect(landingTestDate(curve('b200', 50), 300)).toBe(older);
  });

  it('keeps both chips on mixed points without inferring hardware from pool sizes alone', async () => {
    const counts = { prefillGpus: 8, decodeGpus: 8 };
    const points = [
      { ...point(300, 160), ...counts, prefillHw: 'b200', decodeHw: 'sn50' },
      { ...point(400, 100), ...counts, prefillHw: null, decodeHw: null },
    ];
    stubGlobal('fetch', () =>
      reply({ params: { model, date: null }, series: [series('sn50_vllm', points)] }),
    );
    const { curves } = await fetchAcceleratorSnapshot(signal);
    const [row] = landingReadings(curves, 350);
    expect(row.value).toBe(130);
    expect(mixedPoolHardware(row.points[0])).toEqual({
      prefillHw: 'b200',
      decodeHw: 'sn50',
      prefillChips: 8,
      decodeChips: 8,
    });
    expect(mixedPoolHardware(row.points[1])).toBeNull();
  });

  it('distinguishes an empty view from an unavailable one', async () => {
    stubGlobal('fetch', () => reply({ params: { model, date: null }, series: [] }));
    expect(await fetchAcceleratorSnapshot(signal)).toEqual({ model, date: '', curves: [] });
    stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 503 })));
    await expect(fetchAcceleratorSnapshot(signal)).rejects.toThrow('503');
  });

  it('rejects data for a different model instead of labeling it as the featured workload', async () => {
    stubGlobal('fetch', () =>
      reply({ params: { model: 'DeepSeek-V4-Pro', date: null }, series: [] }),
    );
    await expect(fetchAcceleratorSnapshot(signal)).rejects.toThrow('Unexpected model');
  });
});

function curve(gpu: string, value: number, from = 200, to = 400): AcceleratorCurve {
  return {
    gpu,
    name: HW_REGISTRY[gpu]?.label ?? gpu,
    vendor: HW_REGISTRY[gpu]?.vendor ?? '',
    hwKey: `${gpu}_vllm`,
    precision: 'fp4',
    source: 'official',
    runIndex: null,
    date: '2026-12-21',
    preview: false,
    points: [
      { x: from, y: value },
      { x: to, y: value },
    ],
  };
}

function expectPair(curves: AcceleratorCurve[], subject: string, baseline: string, speed = 300) {
  for (const order of [curves, curves.toReversed()]) {
    expect(featuredComparison(order)).toEqual({ speed, pair: { subject, baseline } });
  }
}

describe('featured accelerator comparison', () => {
  it('keeps the preferred subject and denominator even if both are outranked or tied', () => {
    const others = [curve('gb300', 500), curve('mi325x', 400)];
    for (const value of [75, 100, 125]) {
      expectPair([...others, curve('b200', value), curve('mi355x', 100)], 'b200', 'mi355x');
    }
  });

  it('chooses the highest ranked chip and its best cross-vendor alternative when either chip is missing', () => {
    const nvidia = [curve('gb300', 200), curve('b300', 190)];
    expectPair([...nvidia, curve('mi355x', 160), curve('mi325x', 140)], 'gb300', 'mi355x');
    expectPair([...nvidia, curve('b200', 170), curve('mi325x', 140)], 'gb300', 'mi325x');
    expectPair([...nvidia, curve('mi325x', 220), curve('mi300x', 210)], 'mi325x', 'gb300');
  });

  it('uses two distinct chips from a single vendor and breaks equal values by hardware key', () => {
    const b300 = curve('b300', 120);
    expectPair(
      [b300, { ...b300, hwKey: 'b300_sglang' }, curve('h200', 120), curve('h100', 120)],
      'b300',
      'h100',
    );
  });

  it('uses a supported pair at 300 before moving to a different speed for the preferred chips', () => {
    const preferred = [curve('b200', 400, 301), curve('mi355x', 350, 305)];
    expectPair([...preferred, curve('h200', 180), curve('mi325x', 140)], 'h200', 'mi325x');
    expectPair([...preferred, curve('h200', 180, 299, 302)], 'b200', 'h200', 301);
    expectPair(preferred, 'b200', 'mi355x', 305);
  });

  it('rounds inward to a shared whole speed and prefers the lower of two equally close overlaps', () => {
    const lower = [curve('b300', 120, 250, 290.9), curve('mi325x', 100, 289.1, 293)];
    const upper = [curve('b200', 120, 309.1, 320), curve('mi355x', 100, 307, 310.5)];
    expectPair(lower, 'b300', 'mi325x', 290);
    expectPair(upper, 'b200', 'mi355x', 310);
    expectPair([...upper, ...lower], 'b300', 'mi325x', 290);
  });

  it('requires two registered positive results at the same whole speed', () => {
    const b200 = curve('b200', 100);
    for (const curves of [
      [],
      [b200],
      [b200, { ...b200, hwKey: 'b200_sglang' }],
      [b200, curve('unknown-chip', 500)],
      [b200, curve('mi355x', 0), curve('mi325x', -50)],
      [b200, { ...curve('mi355x', 90), points: [{ x: 300, y: 90 }] }],
      [b200, curve('mi355x', 90, 400.1, 500)],
      [b200, curve('mi355x', 90, 299.1, 299.9)],
    ]) {
      expect(featuredComparison(curves)).toBeNull();
    }
  });
});
