import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedText: (data: string, contentType: string) =>
    new Response(data, { headers: { 'Content-Type': contentType } }),
}));

import { normalizeGpuData } from '@/components/gpu-specs/gpu-specs-radar-chart';
import { GPU_CHART_METRICS, GPU_SPECS, parseNumericFromString } from '@/lib/catalog/gpu-specs';
import { RADAR_METRICS } from '@/lib/catalog/gpu-specs-radar';

import { GET } from './route';

function request(path: string): NextRequest {
  return new NextRequest(new URL(path, 'http://localhost'));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/v1/views/gpu-specs', () => {
  it('returns every chip with raw fields plus numeric projections', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs'));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.view).toBe('gpu-specs');
    expect(body.apiVersion).toBe('v1');
    expect(body.params).toEqual({ metric: null, format: 'json', chips: [] });
    expect(body.chips).toHaveLength(GPU_SPECS.length);
    expect(body.ranking).toBeUndefined();

    const h100 = body.chips.find((chip: { key: string }) => chip.key === 'h100-sxm');
    expect(h100).toMatchObject({
      label: 'H100 SXM',
      name: 'H100 SXM',
      vendor: 'nvidia',
      memory: '80 GB',
      memoryGB: 80,
      memoryBandwidthTBs: 3.35,
      fp4Tflops: null,
      fp8Tflops: 1979,
      bf16Tflops: 989,
      scaleUpBandwidthGBs: 450,
      scaleUpWorldSize: 8,
    });
    expect(h100.domainMemoryTB).toBeCloseTo(0.64, 10);
    expect(h100.domainMemoryBandwidthTBs).toBeCloseTo(26.8, 10);
  });

  it('exposes NVL72 NICs in the same bandwidth ranking as the UI, without inventing topology', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs?metric=scaleOutBandwidth'));
    const body = await res.json();
    for (const [name, bandwidth, nic] of [
      ['GB200 NVL72', 400, 'ConnectX-7 400G'],
      ['GB300 NVL72', 800, 'ConnectX-8 800G'],
    ] as const) {
      const spec = GPU_SPECS.find((row) => row.name === name)!;
      const chip = body.chips.find((row: { name: string }) => row.name === name);
      expect(chip).toMatchObject({
        nic,
        scaleOutBandwidthGbits: bandwidth,
        scaleOutSwitch: null,
        scaleOutTopology: null,
      });
      const metric = GPU_CHART_METRICS.find((row) => row.key === 'scaleOutBandwidth')!;
      expect(body.ranking.find((row: { chip: string }) => row.chip === chip.key).value).toBe(
        metric.getValue(spec),
      );
    }
    expect(body.chips.find((row: { name: string }) => row.name === 'MI355X').scaleUpTech).toBe(
      '4th Gen Infinity Fabric',
    );
  });

  it('exposes the chart-metric metadata', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs'));
    const body = await res.json();
    expect(body.metrics).toEqual(
      GPU_CHART_METRICS.map(({ key, label, unit }) => ({ key, label, unit })),
    );
  });

  it('adds a descending ranking when metric is set (parity with getValue)', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs?metric=memory'));
    const body = await res.json();
    expect(body.params.metric).toBe('memory');

    const metric = GPU_CHART_METRICS.find((entry) => entry.key === 'memory')!;
    const expected = GPU_SPECS.map((spec) => metric.getValue(spec))
      .filter((value): value is number => value !== null)
      .toSorted((a, b) => b - a);
    expect(body.ranking.map((entry: { value: number }) => entry.value)).toEqual(expected);
    expect(body.ranking[0].rank).toBe(1);
    expect(body.ranking.at(-1).rank).toBe(body.ranking.length);
  });

  it('omits chips without a value from the ranking (fp4 on Hopper)', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs?metric=fp4'));
    const body = await res.json();
    const chips = body.ranking.map((entry: { chip: string }) => entry.chip);
    expect(chips).not.toContain('h100-sxm');
    expect(body.ranking.length).toBe(GPU_SPECS.filter((spec) => spec.fp4 !== null).length);
  });

  it('resolves metric case-insensitively', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs?metric=memoryBANDWIDTH'));
    const body = await res.json();
    expect(body.params.metric).toBe('memoryBandwidth');
  });

  it('rejects an unknown metric with the allowed list', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs?metric=tdp'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.param).toBe('metric');
    expect(body.allowed).toEqual(GPU_CHART_METRICS.map((entry) => entry.key));
  });

  it('returns a CSV representation with one row per chip', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs?format=csv'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
    const resText = await res.text();
    const lines = resText.trim().split('\r\n');
    expect(lines).toHaveLength(GPU_SPECS.length + 1);
    expect(lines[0].startsWith('key,label,name,vendor,')).toBe(true);
    expect(lines.find((line) => line.startsWith('gb200-nvl72,'))).toContain('ConnectX-7 400G');
    expect(lines.find((line) => line.startsWith('gb300-nvl72,'))).toContain('ConnectX-8 800G');
  });

  it('adds metric value and rank columns to CSV when metric is set', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs?metric=memory&format=csv'));
    const resText = await res.text();
    const lines = resText.trim().split('\r\n');
    expect(lines[0]).toContain('metricValue');
    expect(lines[0]).toContain('metricRank');
    const h100 = lines.find((line) => line.startsWith('h100-sxm,'))!;
    expect(h100).toContain(String(parseNumericFromString('80 GB')));
  });

  it('returns the radar the page draws, null where a chip has no value', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs'));
    const { radar } = await res.json();
    expect(radar.normalization).toBe('all-chips');
    expect(radar.metrics.map((metric: { key: string }) => metric.key)).toEqual(
      RADAR_METRICS.map((metric) => metric.key),
    );
    const drawn = normalizeGpuData(GPU_SPECS, RADAR_METRICS);
    expect(radar.series.map(({ label, values }: any) => ({ label, values }))).toEqual(
      drawn.map(({ gpu, values }) => ({ label: gpu.name, values })),
    );
    const fp4 = RADAR_METRICS.findIndex((metric) => metric.key === 'fp4');
    expect(radar.series.find((row: any) => row.chip === 'h100-sxm').values[fp4]).toBeNull();
  });

  it('filters chips, ranking and radar without rescaling or re-ranking', async () => {
    const unfiltered = await GET(request('/api/v1/views/gpu-specs?metric=memory'));
    const all = await unfiltered.json();
    const res = await GET(request('/api/v1/views/gpu-specs?metric=memory&chips=H200-SXM,h100-sxm'));
    const body = await res.json();
    const wanted = ['h100-sxm', 'h200-sxm'];
    expect(body.params.chips.toSorted()).toEqual(wanted);
    expect(body.chips.map((chip: any) => chip.key)).toEqual(wanted);
    expect(body.ranking).toEqual(all.ranking.filter((row: any) => wanted.includes(row.chip)));
    expect(body.ranking[0].rank).toBeGreaterThan(1);
    expect(body.radar).toEqual({
      ...all.radar,
      series: all.radar.series.filter((row: any) => wanted.includes(row.chip)),
    });
    const csv = await GET(request('/api/v1/views/gpu-specs?chips=h100-sxm&format=csv'));
    const csvText = await csv.text();
    const lines = csvText.trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toStartWith('h100-sxm,');
  });

  it('rejects an unknown chip with the allowed list and a repeated chips key', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs?chips=h100-sxm,nope'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.param).toBe('chips');
    expect(body.allowed).toHaveLength(GPU_SPECS.length);
    const repeated = await GET(request('/api/v1/views/gpu-specs?chips=h100-sxm&chips=h200-sxm'));
    expect(repeated.status).toBe(400);
  });

  it('rejects an unknown format', async () => {
    const res = await GET(request('/api/v1/views/gpu-specs?format=xlsx'));
    expect(res.status).toBe(400);
    const resBody = await res.json();
    expect(resBody.param).toBe('format');
  });
});
