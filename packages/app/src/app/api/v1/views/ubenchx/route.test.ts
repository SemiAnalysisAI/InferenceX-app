import originalHuawei from '@/components/ubenchx/data/huawei-bandwidth.json';
import trainium3 from '@/components/ubenchx/data/trainium3-bandwidth.json';
import {
  MMA_DEFAULT_SELECTION,
  MMA_METRICS,
  mmaSeries,
} from '@/components/ubenchx/blackwell/mma/view-model';
import { BLACKWELL_RESULTS } from '@/components/ubenchx/blackwell/results';
import { BLACKWELL_TEST_SLUGS } from '@/components/ubenchx/blackwell/tests';
import { ASCEND_CORE_MEMORY_PROFILE } from '@/components/ubenchx/huawei/core-memory-profile/result';
import { HUAWEI_RESULTS } from '@/components/ubenchx/huawei/results';
import { HUAWEI_TEST_SLUGS } from '@/components/ubenchx/huawei/tests';
import { LATENCY_SWEEP_RESULT } from '@/components/ubenchx/rubin/latency-sweep/result';
import { MMA_BEST_K_RESULT } from '@/components/ubenchx/rubin/mma-best-k/result';
import {
  isaPeakFlopPerCycleSm,
  MMA_SHAPES_RESULT,
  mmaSolBound,
} from '@/components/ubenchx/rubin/mma-shapes/result';
import { RUBIN_POWER_THROTTLING_RESULT } from '@/components/ubenchx/rubin/power-throttling/result';
import { SM_L2_LATENCY_RESULT } from '@/components/ubenchx/rubin/sm-l2-latency/result';
import { SM_L2_RUNS } from '@/components/ubenchx/sm-l2-data';
import { transformSmL2Run } from '@/components/ubenchx/sm-l2-transform';
import { TRAINIUM3_RESULTS } from '@/components/ubenchx/trainium3/results';
import {
  crossIndexRow,
  GPSIMD_ROW,
  measureChips,
  measureLink,
  measurePair,
  topologyLinks,
} from '@/components/ubenchx/trainium3/topology/measure';
import { TRAINIUM3_TEST_SLUGS } from '@/components/ubenchx/trainium3/tests';
import { TPC_SKYLINE_RUNS } from '@/components/ubenchx/tpc-skyline-data';
import { transformTpcSkylineRun } from '@/components/ubenchx/tpc-skyline-transform';
import { UBENCHX_GPU_KEYS, UBENCHX_RUNS } from '@/components/ubenchx/ubenchx-data';
import { transformUbenchxRun } from '@/components/ubenchx/ubenchx-transform';
import { operations } from '@/lib/views-api/docs/extensions';
import { NextRequest } from 'next/server';
import { describe, expect, it, mock } from 'bun:test';
import { GET } from './route';

mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedQuery: (fn: unknown) => fn,
}));

const request = (params: Record<string, string> = {}) =>
  new NextRequest(`http://localhost/api/v1/views/ubenchx?${new URLSearchParams(params)}`);

describe('ubenchx view', () => {
  it('returns all tests when no test selector is provided', async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.view).toBe('ubenchx');
    expect(body.apiVersion).toBe('v1');
    expect(body.test).toBe('all');
    expect(body.tests).toEqual(['mem-bw', 'sm-l2-distance', 'tpc-skyline', 'core-memory-profiles']);
    expect(body.memBw.gpus).toHaveLength(1);
    expect(body.smL2Distance.gpus.length).toBeGreaterThanOrEqual(1);
    expect(body.tpcSkyline.gpus).toHaveLength(Object.keys(TPC_SKYLINE_RUNS).length);
  });

  it('returns only mem-bw data when test=mem-bw', async () => {
    const response = await GET(request({ test: 'mem-bw' }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.test).toBe('mem-bw');
    expect(body.params.test).toBe('mem-bw');
    expect(body.gpus).toHaveLength(1);
    expect(body.gpus[0].gpu).toBe('H100 SXM');
    expect(body.gpus[0].rows.length).toBe(32);
  });

  it('returns all mem-bw GPUs when test=mem-bw&gpu=all', async () => {
    const response = await GET(request({ test: 'mem-bw', gpu: 'all' }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.params.gpu).toBe('all');
    expect(body.gpus).toHaveLength(Object.keys(UBENCHX_RUNS).length);
  });

  it('returns a specific GPU by name for mem-bw', async () => {
    const response = await GET(request({ test: 'mem-bw', gpu: 'B300 SXM' }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.params.gpu).toBe('B300 SXM');
    expect(body.gpus).toHaveLength(1);
    expect(body.gpus[0].gpu).toBe('B300 SXM');
    expect(body.gpus[0].rows.length).toBe(32);
  });

  it('returns sm-l2-distance data when test=sm-l2-distance', async () => {
    const response = await GET(request({ test: 'sm-l2-distance' }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.test).toBe('sm-l2-distance');
    expect(body.params.test).toBe('sm-l2-distance');
    expect(body.gpus).toHaveLength(1);
    const first = body.gpus[0];
    expect(first.numSms).toBeGreaterThan(0);
    expect(first.matrix.length).toBe(first.numSms);
    expect(first.stats.intraGpcMean).toBeGreaterThan(0);
    expect(first.stats.crossDieMean).toBeGreaterThan(first.stats.intraGpcMean);
  });

  it('returns every TPC Skyline grouping by default when test=tpc-skyline', async () => {
    const response = await GET(request({ test: 'tpc-skyline' }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.test).toBe('tpc-skyline');
    expect(body.params).toEqual({ hardware: 'all', test: 'tpc-skyline', gpu: 'all' });
    expect(body.gpus.map((g: { gpu: string }) => g.gpu)).toEqual(Object.keys(TPC_SKYLINE_RUNS));
    const b200 = body.gpus.find((g: { gpu: string }) => g.gpu === 'B200 SXM');
    expect(b200.tpcsPerGpc).toEqual([10, 10, 10, 9, 9, 9, 9, 5, 1, 1, 1]);
    expect(b200).toMatchObject({ gpcCount: 11, tpcCount: 74, smCount: 148 });
  });

  it('returns one GPU and rejects unknown GPUs for tpc-skyline', async () => {
    const oneResponse = await GET(request({ test: 'tpc-skyline', gpu: 'H100 SXM' }));
    const one = await oneResponse.json();
    expect(one.gpus).toHaveLength(1);
    expect(one.gpus[0].tpcsPerGpc).toEqual([9, 9, 8, 8, 8, 8, 8, 4, 1, 1, 1, 1]);
    const bad = await GET(request({ test: 'tpc-skyline', gpu: 'MI355X' }));
    expect(bad.status).toBe(400);
  });

  it('filters the test=all TPC Skyline section by a case-insensitive GPU key', async () => {
    const response = await GET(request({ gpu: 'b200 sxm' }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.memBw.gpus.map((g: { gpu: string }) => g.gpu)).toEqual(['B200 SXM']);
    expect(body.tpcSkyline.gpus.map((g: { gpu: string }) => g.gpu)).toEqual(['B200 SXM']);
  });

  it('matches the shared UI transform for every TPC Skyline grouping (parity)', async () => {
    const response = await GET(request({ test: 'tpc-skyline' }));
    const body = await response.json();
    expect(body.gpus).toEqual(
      Object.entries(TPC_SKYLINE_RUNS).map(([key, run]) => transformTpcSkylineRun(key, run)),
    );
  });

  it('rejects unknown query keys', async () => {
    const response = await GET(request({ unknown: 'test' }));
    expect(response.status).toBe(400);
  });

  it('produces the same rows as the shared UI transform (mem-bw parity) for every GPU', async () => {
    for (const gpuKey of UBENCHX_GPU_KEYS) {
      if (!(gpuKey in UBENCHX_RUNS)) continue;
      const response = await GET(request({ test: 'mem-bw', gpu: gpuKey }));
      const body = await response.json();
      const uiResult = transformUbenchxRun(gpuKey, UBENCHX_RUNS[gpuKey]);
      expect(body.gpus[0].rows).toEqual(uiResult.rows);
      expect(body.gpus[0].peakBandwidthGbps).toBe(uiResult.peakBandwidthGbps);
      expect(body.gpus[0].peakBandwidthSource).toBe(uiResult.peakBandwidthSource);
    }
  });

  it('produces the same stats as the shared UI transform (sm-l2 parity)', async () => {
    for (const gpuKey of Object.keys(SM_L2_RUNS)) {
      const response = await GET(request({ test: 'sm-l2-distance', gpu: gpuKey }));
      const body = await response.json();
      const uiResult = transformSmL2Run(gpuKey, SM_L2_RUNS[gpuKey]);
      expect(body.gpus[0].stats.intraGpcMean).toBeCloseTo(uiResult.stats.intraGpcMean, 4);
      expect(body.gpus[0].stats.crossDieMean).toBeCloseTo(uiResult.stats.crossDieMean, 4);
      expect(body.gpus[0].stats.interGpcSameDieMean).toBeCloseTo(
        uiResult.stats.interGpcSameDieMean,
        4,
      );
    }
  });

  it("derives MBU from each GPU's own peak bandwidth", async () => {
    const h100Res = await GET(request({ test: 'mem-bw', gpu: 'H100 SXM' }));
    const h100Body = await h100Res.json();
    const h100Last = h100Body.gpus[0].rows.at(-1);
    expect(h100Last.mbuPercent).toBeCloseTo((3053.14 / 3350) * 100, 4);

    const b300Res = await GET(request({ test: 'mem-bw', gpu: 'B300 SXM' }));
    const b300Body = await b300Res.json();
    const b300Last = b300Body.gpus[0].rows.at(-1);
    expect(b300Last.mbuPercent).toBeCloseTo((6655.8 / 8000) * 100, 4);

    const h200Res = await GET(request({ test: 'mem-bw', gpu: 'H200 SXM' }));
    const h200Body = await h200Res.json();
    const h200Last = h200Body.gpus[0].rows.at(-1);
    expect(h200Last.mbuPercent).toBeCloseTo((4305.39 / 4800) * 100, 4);
  });
});

it('returns the Ascend core profiles with raw timer units and leaves unavailable tests empty', async () => {
  const response = await GET(request({ test: 'all', gpu: 'ascend 950pr_9579' }));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.memBw.gpus).toEqual([]);
  expect(body.smL2Distance.gpus).toEqual([]);
  expect(body.tpcSkyline.gpus).toEqual([]);
  const run = body.coreMemoryProfiles.gpus[0];
  expect(run.gpu).toBe('Ascend 950PR_9579');
  expect(run.panels.map((panel: { coreIds: number[] }) => panel.coreIds.length)).toEqual([
    28, 28, 56, 56,
  ]);
  expect(run.panels[0].unit).toBe('SYS_CNT ticks');
  expect(run.panels[0].coreIds.slice(12, 16)).toEqual([14, 15, 54, 55]);
  expect(run.panels[0].stats.withinDieGroupMean).toBeCloseTo(18.55499211685, 8);
  expect(run.panels[0].stats.betweenDieGroupMean).toBeCloseTo(93.12987720723, 8);
  expect(run.panels[0].matrix[0][14]).toBeCloseTo(96.70648193359, 8);
  const onlyResponse = await GET(
    request({ test: 'core-memory-profiles', gpu: 'Ascend 950PR_9579' }),
  );
  const only = await onlyResponse.json();
  expect(only.gpus).toEqual(body.coreMemoryProfiles.gpus);
  const missing = await GET(request({ test: 'core-memory-profiles', gpu: 'H100 SXM' }));
  expect(missing.status).toBe(400);
});

it('combines both hardware profiles without converting or pooling their units', async () => {
  const response = await GET(request({ test: 'core-memory-profiles' }));
  const body = await response.json();
  expect(body.params).toEqual({ hardware: 'all', test: 'core-memory-profiles', gpu: 'all' });
  expect(body.gpus.map((run: { gpu: string }) => run.gpu)).toEqual([
    'Ascend 950PR_9579',
    'B200 SXM',
  ]);
  const b200 = body.gpus[1];
  expect(b200).toMatchObject(transformSmL2Run('B200 SXM', SM_L2_RUNS['B200 SXM']));
  expect(b200.unit).toBe('clock64 cycles');
  expect(b200.colorLimits).toEqual([0, b200.stats.max]);
  expect(body.gpus[0].panels[0].unit).toBe('SYS_CNT ticks');
  const filteredResponse = await GET(request({ test: 'core-memory-profiles', gpu: 'b200 sxm' }));
  const filtered = await filteredResponse.json();
  expect(filtered.params.gpu).toBe('B200 SXM');
  expect(filtered.gpus).toEqual([b200]);
  const allResponse = await GET(request({ test: 'all', gpu: 'B200 SXM' }));
  const all = await allResponse.json();
  expect(all.coreMemoryProfiles.gpus).toEqual([b200]);
  const legacyResponse = await GET(request({ test: 'sm-l2-distance', gpu: 'B200 SXM' }));
  const legacy = await legacyResponse.json();
  expect(legacy.gpus[0]).toEqual(transformSmL2Run('B200 SXM', SM_L2_RUNS['B200 SXM']));
});

it('exposes Huawei rotating-copy evidence without inventing missing tests or sizes', async () => {
  const response = await GET(request({ test: 'all', gpu: 'huawei 950pr' }));
  expect(response.status).toBe(200);
  const body = await response.json();
  const run = body.memBw.gpus[0];
  expect(run.gpu).toBe('Huawei 950PR');
  expect(run.peakBandwidthGbps).toBe(1638.4);
  expect(run.peakBandwidthSource).toContain('256 bits × 6.4 Gbps');
  expect(run.metadata).toMatchObject({
    protocol: 'rotating-pool-npu-graph',
    dtype: 'float16',
    missingSizesBytes: [],
  });
  expect(run.rows).toHaveLength(51);
  expect(run.rows.slice(0, 9).map((row: { bytes: number }) => row.bytes)).toEqual([
    8, 16, 32, 64, 128, 256, 512, 1024, 2048,
  ]);
  expect(run.metadata.smallMessageExtension).toMatchObject({
    cann: '9.2.1',
    date: '2026-10-30',
    slotStrideBytes: 4096,
    sizeRangeBytes: [8, 2048],
  });
  expect(run.metadata.cann).toBe('9.1.0');
  expect(run.rows[0].timeMs).toBeCloseTo(0.000465661971247755, 10);
  for (const original of originalHuawei.curves['Huawei 950PR']) {
    const actual = run.rows.find((row: { bytes: number }) => row.bytes === original.size_bytes);
    expect(actual.timeMs).toBe(original.amortized_copy_ms);
    expect(actual.bandwidthGbps).toBe(original.effective_GBps);
    expect(actual.processBandwidthGbps).toEqual(original.process_GBps);
  }
  expect(run.rows.some((row: { bytes: number }) => row.bytes === 17179869184)).toBe(true);
  const endpoint = run.rows.find((row: { bytes: number }) => row.bytes === 17179869184);
  expect(endpoint.bandwidthGbps).toBeCloseTo(1447.2735584561165, 6);
  expect(endpoint.mbuPercent).toBeCloseTo(88.33456777686257, 6);
  expect(endpoint.observations).toBe(360);
  expect(body.smL2Distance.gpus).toEqual([]);
  expect(body.tpcSkyline.gpus).toEqual([]);
});

it('preserves full-precision Huawei bandwidth arithmetic and API/UI normalization', async () => {
  for (const gpu of ['Huawei 950PR']) {
    const response = await GET(request({ test: 'mem-bw', gpu }));
    const body = await response.json();
    const run = body.gpus[0];
    expect(run).toEqual(transformUbenchxRun(gpu, UBENCHX_RUNS[gpu]));
    for (const row of run.rows) {
      expect(row.bandwidthGbps).toBeCloseTo((2 * row.bytes) / row.timeMs / 1e6, 6);
      expect(row.bandwidthP10Gbps).toBeLessThanOrEqual(row.bandwidthGbps);
      expect(row.bandwidthP90Gbps).toBeGreaterThanOrEqual(row.bandwidthGbps);
    }
  }
});

describe('Trainium3 copy bandwidth', () => {
  it('returns the full chip with its on-device protocol, source and chip-bin context', async () => {
    const response = await GET(request({ test: 'all', gpu: 'trainium3 (1 chip)' }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.params.gpu).toBe('Trainium3 (1 chip)');
    const run = body.memBw.gpus[0];
    expect(body.memBw.gpus).toHaveLength(1);
    expect(run.gpu).toBe('Trainium3 (1 chip)');
    expect(run.peakBandwidthGbps).toBe(4900);
    expect(run.peakBandwidthSource).toBe('Amazon Trainium3 spec, 4.9 TB/s per chip');
    expect(run.metadata).toMatchObject({
      gpu: 'Amazon Trainium3 (NDv4), trn3 UltraServer, 144 GB HBM per chip',
      protocol: 'nki-dma-copy-static-device-time',
      dtype: 'float32',
      unit: 'chip',
      chipIndex: 0,
      node: 'node 3',
      kernel: 'copy_h2h_static_spmd',
      sourceSeries: 'Trainium3 (full chip)',
      nki: '0.7.0',
      runtimeLib: 'aws-neuronx-runtime-lib 2.35.30.0',
      date: '2026-11-11',
      plateauGbps: 4284.408,
      sourceSha256: '5784c1810b6d081e26683387e7764068ee9bc9ea0ceecb31befea131a1d06041',
      sourceUrl:
        'https://github.com/SemiAnalysisAI/InferenceX/blob/4c5d218bad162b50c1874057f376f6f88d7fa811/ubenchX/trn3_core_membw/results/mem-bw.json',
    });
    expect(run.metadata.timing).toContain('on-device');
    expect(run.metadata.chipVariation).toMatchObject({
      plottedChip: 0,
      slowBinChip: 8,
      slowBinPlateauGbps: { chip: 3947.462, core: 972.622 },
      survey: {
        chips: 48,
        fastBinChips: 17,
        slowBinChips: 31,
        fastBinCoreGbps: [1068.2, 1072.6],
        slowBinCoreGbps: [972.9, 987.8],
      },
    });
    expect(run.rows).toHaveLength(390);
    expect(run.rows[0]).toMatchObject({ bytes: 32, timeMs: 0.0115095, sizeLabel: '32 B' });
    const endpoint = run.rows.at(-1);
    expect(endpoint).toMatchObject({
      bytes: 17179869184,
      timeMs: 7.977007,
      bandwidthGbps: 4307.347,
      bandwidthP10Gbps: 4294.128,
      bandwidthP90Gbps: 4312.687,
      observations: 14,
      bytesCapturedFraction: 1,
      sizeLabel: '16 GiB',
    });
    expect(endpoint.mbuPercent).toBeCloseTo((4307.347 / 4900) * 100, 10);
    expect(run.rows.find((row: { bytes: number }) => row.bytes === 4784128).sizeLabel).toBe(
      '4.56 MiB',
    );
    // Tests this device was not measured on stay empty.
    expect(body.smL2Distance.gpus).toEqual([]);
    expect(body.coreMemoryProfiles.gpus).toEqual([]);
    expect(body.tpcSkyline.gpus).toEqual([]);
    expect(body.tpcSkyline.skuConfigurations).toEqual([]);
  });

  it('normalizes one NeuronCore by the HBM stack it copies within', async () => {
    const response = await GET(request({ test: 'mem-bw', gpu: 'trainium3 (1 neuroncore)' }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.params.gpu).toBe('Trainium3 (1 NeuronCore)');
    const run = body.gpus[0];
    expect(run.gpu).toBe('Trainium3 (1 NeuronCore)');
    expect(run.peakBandwidthGbps).toBe(1225);
    expect(run.peakBandwidthSource).toBe(
      'Amazon Trainium3 spec 4.9 TB/s per chip / 4 HBM stacks (the stack one NeuronCore copies within)',
    );
    // One physical NeuronCore at LNC=1, not the LNC=2 logical core (two NeuronCores) of a stack.
    expect(run.metadata).toMatchObject({
      unit: 'core',
      chipIndex: 0,
      kernel: 'copy_h2h_static',
      sourceSeries: 'Trainium3 (one NeuronCore)',
      plateauGbps: 1063.712,
    });
    expect(run.rows).toHaveLength(431);
    expect(run.rows[0]).toMatchObject({ bytes: 8, timeMs: 0.0090805, observations: 18 });
    const endpoint = run.rows.at(-1);
    expect(endpoint).toMatchObject({
      bytes: 8589934592,
      timeMs: 16.358614,
      bandwidthGbps: 1050.203,
      observations: 6,
      bytesCapturedFraction: 1,
      sizeLabel: '8 GiB',
    });
    expect(endpoint.mbuPercent).toBeCloseTo((1050.203 / 1225) * 100, 10);
  });

  it('keeps every source row and matches the shared UI transform (parity)', async () => {
    expect(trainium3.series.map((series) => [series.gpu, series.unit])).toEqual([
      ['Trainium3 (1 chip)', 'chip'],
      ['Trainium3 (1 NeuronCore)', 'core'],
    ]);
    for (const series of trainium3.series) {
      const response = await GET(request({ test: 'mem-bw', gpu: series.gpu }));
      const body = await response.json();
      const run = body.gpus[0];
      expect(run).toEqual(transformUbenchxRun(series.gpu, UBENCHX_RUNS[series.gpu]));
      expect(run.rows).toHaveLength(series.rows.length);
      for (const [index, source] of series.rows.entries()) {
        const [bytes, timeMs, bandwidthGbps, p10, p90, observations, captured] = source;
        const row = run.rows[index];
        expect(row).toMatchObject({
          bytes,
          timeMs,
          bandwidthGbps,
          bandwidthP10Gbps: p10,
          bandwidthP90Gbps: p90,
          observations,
          bytesCapturedFraction: captured,
        });
        // The source rounds bandwidth to 0.001 GB/s; it is 2 * bytes / device time.
        expect(Math.abs(bandwidthGbps - (2 * bytes) / timeMs / 1e6)).toBeLessThan(0.00051);
        expect(p10).toBeLessThanOrEqual(bandwidthGbps);
        expect(p90).toBeGreaterThanOrEqual(bandwidthGbps);
        expect(captured).toBe(1);
        expect(row.mbuPercent).toBeCloseTo((bandwidthGbps / series.peakBandwidthGbps) * 100, 10);
        if (index > 0) expect(bytes).toBeGreaterThan(series.rows[index - 1][0]);
      }
    }
  });

  it('lists both series after the existing devices for gpu=all', async () => {
    const response = await GET(request({ test: 'mem-bw', gpu: 'all' }));
    const body = await response.json();
    expect(body.gpus.map((run: { gpu: string }) => run.gpu).slice(-3)).toEqual([
      'Huawei 950PR',
      'Trainium3 (1 chip)',
      'Trainium3 (1 NeuronCore)',
    ]);
    expect(UBENCHX_GPU_KEYS.slice(-2)).toEqual(['Trainium3 (1 chip)', 'Trainium3 (1 NeuronCore)']);
    // Trainium3 has no TPC Skyline or core-profile data, so those tests reject the keys.
    for (const test of ['tpc-skyline', 'core-memory-profiles', 'sm-l2-distance']) {
      for (const gpu of ['Trainium3 (1 chip)', 'Trainium3 (1 NeuronCore)']) {
        const missing = await GET(request({ test, gpu }));
        expect(missing.status).toBe(400);
      }
    }
    // Each series is selected by its full key; the bare device name is not a key.
    const bare = await GET(request({ test: 'mem-bw', gpu: 'Trainium3' }));
    expect(bare.status).toBe(400);
  });

  it('names both series keys in the English and Chinese API reference', () => {
    const { description } = operations.find((operation) => operation.id === 'get-ubenchx-view')!;
    for (const copy of [description.en, description.zh]) {
      for (const key of trainium3.series.map((series) => series.gpu))
        expect(copy).toContain(`gpu=${key} `);
      expect(copy).not.toContain('${');
      expect(copy).not.toContain('HBM stack)');
    }
  });
});

it('does not expose the removed 910B3 bandwidth series', async () => {
  const all = await GET(request({ test: 'mem-bw', gpu: 'all' }));
  const body = await all.json();
  expect(body.gpus.some((run: { gpu: string }) => run.gpu === 'Ascend 910B3')).toBe(false);
  const removed = await GET(request({ test: 'mem-bw', gpu: 'Ascend 910B3' }));
  expect(removed.status).toBe(400);
});

describe('Huawei SKU configuration evidence', () => {
  it('keeps configuration rows separate from measured NVIDIA groupings', async () => {
    const bodyResponse = await GET(request({ test: 'tpc-skyline' }));
    const body = await bodyResponse.json();
    expect(body.gpus).toHaveLength(Object.keys(TPC_SKYLINE_RUNS).length);
    expect(body.skuConfigurations).toHaveLength(9);
    expect(
      body.skuConfigurations.find((row: { sku: string }) => row.sku === 'PR_957c'),
    ).toMatchObject({
      cubeCores: 28,
      vectorCores: 56,
      memoryGiB: 84,
      l2MiB: 112,
      ddrRate: { base: 14, read: 14, write: 14, unit: null },
      source: { vendorSourceVerified: false, kind: 'provided-sku-table' },
    });
    expect(
      body.skuConfigurations
        .filter((row: { hasCoreProfileMeasurements: boolean }) => row.hasCoreProfileMeasurements)
        .map((row: { sku: string }) => row.sku),
    ).toEqual(['PR_9579']);
  });

  it('filters the family or exact SKU case-insensitively without inventing measurements', async () => {
    const familyResponse = await GET(request({ test: 'tpc-skyline', gpu: 'huawei 950pr' }));
    const family = await familyResponse.json();
    expect(family.gpus).toEqual([]);
    expect(family.skuConfigurations).toHaveLength(9);
    const oneResponse = await GET(request({ test: 'all', gpu: 'ascend 950pr_9599' }));
    const one = await oneResponse.json();
    expect(one.params.gpu).toBe('Ascend 950PR_9599');
    expect(one.tpcSkyline.skuConfigurations).toHaveLength(1);
    expect(one.tpcSkyline.skuConfigurations[0]).toMatchObject({
      cubeCores: 36,
      vectorCores: 72,
      cubeClockMHz: 1800,
    });
    expect(one.tpcSkyline.gpus).toEqual([]);
    expect(one.memBw.gpus).toEqual([]);
    expect(one.coreMemoryProfiles.gpus).toEqual([]);
    const nvidiaResponse = await GET(request({ test: 'tpc-skyline', gpu: 'B200 SXM' }));
    const nvidia = await nvidiaResponse.json();
    expect(nvidia.skuConfigurations).toEqual([]);
    const allResponse = await GET(request());
    const all = await allResponse.json();
    expect(all.tpcSkyline.skuConfigurations).toHaveLength(9);
    const unknown = await GET(request({ test: 'tpc-skyline', gpu: 'Ascend 950PR_unknown' }));
    expect(unknown.status).toBe(400);
  });
});

/** What a Trainium3 page draws from: its result module without the test slug. */
const drawn = (slug: (typeof TRAINIUM3_TEST_SLUGS)[number]) => {
  const { test: _slug, ...result } = TRAINIUM3_RESULTS[slug];
  return result;
};

const json = async (params: Record<string, string> = {}) => {
  const response = await GET(request(params));
  return response.json();
};

describe('ubenchx Trainium3 set (hardware=trainium3)', () => {
  it('keeps the cross-vendor response for hardware=all and reports the resolved set', async () => {
    const implicit = await json({ test: 'mem-bw', gpu: 'all' });
    const explicit = await json({ hardware: 'ALL', test: 'mem-bw', gpu: 'all' });
    expect(explicit).toEqual(implicit);
    expect(implicit.params).toEqual({ hardware: 'all', test: 'mem-bw', gpu: 'all' });
    expect(implicit).not.toHaveProperty('charts');
    const everything = await json();
    expect(everything.params.hardware).toBe('all');
    expect(everything.tests).not.toContain('hbm-bandwidth');
  });

  it.each(TRAINIUM3_TEST_SLUGS)('returns exactly what the %s page draws', async (slug) => {
    const response = await GET(request({ hardware: 'trainium3', test: slug }));
    expect(response.status).toBe(200);
    const { apiVersion, view, hardware, test, params, ...result } = await response.json();
    expect({ apiVersion, view, hardware, test }).toEqual({
      apiVersion: 'v1',
      view: 'ubenchx',
      hardware: 'trainium3',
      test: slug,
    });
    expect(params).toEqual({ hardware: 'trainium3', test: slug });
    expect(result).toEqual(drawn(slug));
    for (const source of result.metadata.sources)
      expect(source.url).toBe(
        `https://github.com/${source.repository}/blob/${source.commit}/${source.path}`,
      );
  });

  it('returns every Trainium3 test keyed by slug by default, case-insensitively', async () => {
    const body = await json({ hardware: 'Trainium3' });
    expect(body.params).toEqual({ hardware: 'trainium3', test: 'all' });
    expect(body.tests[0]).toBe('matmul-performance');
    expect(body.tests).toEqual([...TRAINIUM3_TEST_SLUGS]);
    expect(Object.keys(body.results)).toEqual([...TRAINIUM3_TEST_SLUGS]);
    for (const slug of TRAINIUM3_TEST_SLUGS) expect(body.results[slug]).toEqual(drawn(slug));
    expect(body).not.toHaveProperty('memBw');
  });

  it('serves the HBM bandwidth rows with their derived share of the reference', async () => {
    const body = await json({ hardware: 'trainium3', test: 'hbm-bandwidth' });
    expect(body.charts.map((chart: { id: string }) => chart.id)).toEqual([
      'one-neuroncore',
      'full-chip',
    ]);
    const [one, chip] = body.charts;
    expect(one.references[0].value).toBe(612.5);
    const store = one.series.find((series: { key: string }) => series.key === 'store_static');
    expect(store.dimensions).toEqual({ direction: 'store', descriptor_mode: 'static' });
    expect(store.rows[0]).toMatchObject({
      transfer_bytes: 65536,
      bandwidth_gbps: 544.4982433934555,
      captured_fraction: 1,
    });
    expect(store.rows[0].mbu_pct).toBeCloseTo((544.4982433934555 / 612.5) * 100, 12);
    expect(store.rows[1]).toMatchObject({ transfer_bytes: 131072, captured_fraction: 0.5 });
    const load = chip.series.find((series: { key: string }) => series.key === 'load_static');
    const row = load.rows.find((r: { transfer_bytes: number }) => r.transfer_bytes === 2097152);
    expect(row.bandwidth_gbps).toBeCloseTo(4805.787685254275, 9);
    expect(row.mbu_pct).toBeCloseTo((row.bandwidth_gbps / 4900) * 100, 12);
    expect(row.change_from_alone_pct).toBeCloseTo(
      (row.bandwidth_gbps / 8 / row.alone_gbps - 1) * 100,
      12,
    );
  });

  it('rejects a cross-vendor test, an unknown test, a gpu filter and an unknown set', async () => {
    const crossVendor = await GET(request({ hardware: 'trainium3', test: 'mem-bw' }));
    expect(crossVendor.status).toBe(400);
    expect(await crossVendor.json()).toMatchObject({
      param: 'test',
      allowed: ['all', ...TRAINIUM3_TEST_SLUGS],
    });
    const trainiumOnly = await GET(request({ test: 'hbm-bandwidth' }));
    expect(trainiumOnly.status).toBe(400);
    expect(await trainiumOnly.json()).toMatchObject({ param: 'test' });
    const gpu = await GET(request({ hardware: 'trainium3', gpu: 'Trainium3 (1 chip)' }));
    expect(gpu.status).toBe(400);
    expect(await gpu.json()).toEqual({
      error: 'gpu does not apply to hardware=trainium3',
      param: 'gpu',
    });
    const set = await GET(request({ hardware: 'tpu' }));
    expect(set.status).toBe(400);
    expect(await set.json()).toMatchObject({
      param: 'hardware',
      allowed: ['all', 'trainium3', 'blackwell', 'rubin', 'huawei'],
    });
  });

  it('documents the hardware parameter and every Trainium3 test in both languages', () => {
    const operation = operations.find((candidate) => candidate.id === 'get-ubenchx-view')!;
    const hardware = operation.parameters!.find((parameter) => parameter.name === 'hardware')!;
    expect(hardware.description.en).toContain('trainium3');
    expect(hardware.description.zh).toContain('trainium3');
    expect(hardware.description.en).not.toContain('Image-view');
    for (const slug of TRAINIUM3_TEST_SLUGS) {
      expect(operation.description.en).toContain(slug);
      expect(operation.description.zh).toContain(slug);
      expect(hardware.description.en).toContain(slug);
    }
    expect(operation.description.en).toContain('hardware=trainium3');
    expect(operation.description.zh).toContain('hardware=trainium3');
  });
});

/** What a Blackwell page draws from: its result module without the test slug. */
const drawnBlackwell = (slug: (typeof BLACKWELL_TEST_SLUGS)[number]) => {
  const { test: _slug, ...result } = BLACKWELL_RESULTS[slug];
  return result;
};

type BlackwellRow = Record<string, number | string | boolean>;
interface BlackwellChart {
  id: string;
  references: { key: string; value: number }[];
  series: { key: string; rows: BlackwellRow[] }[];
}

async function blackwellCharts(test: string): Promise<BlackwellChart[]> {
  const body = await json({ hardware: 'blackwell', test });
  return body.charts;
}

const seriesOf = (chart: BlackwellChart, key: string) =>
  chart.series.find((entry) => entry.key === key)!;

describe('ubenchx Blackwell set (hardware=blackwell)', () => {
  it.each(BLACKWELL_TEST_SLUGS)('returns exactly what the %s page draws', async (slug) => {
    const response = await GET(request({ hardware: 'blackwell', test: slug }));
    expect(response.status).toBe(200);
    const { apiVersion, view, hardware, test, params, ...result } = await response.json();
    expect({ apiVersion, view, hardware, test }).toEqual({
      apiVersion: 'v1',
      view: 'ubenchx',
      hardware: 'blackwell',
      test: slug,
    });
    expect(params).toEqual({ hardware: 'blackwell', test: slug });
    expect(result).toEqual(drawnBlackwell(slug));
    // TPC Skyline has a table and a heatmap, each entry with its own source, and no charts.
    if (slug === 'tpc-skyline') return;
    for (const source of result.metadata.sources) {
      expect(source.repository).toBe('SemiAnalysisAI/microbench-blackwell');
      expect(source.url).toBe(
        `https://github.com/${source.repository}/blob/${source.commit}/${source.path}`,
      );
    }
  });

  it('returns every Blackwell test keyed by slug by default, case-insensitively', async () => {
    const body = await json({ hardware: 'Blackwell' });
    expect(body.params).toEqual({ hardware: 'blackwell', test: 'all' });
    expect(body.tests).toEqual([...BLACKWELL_TEST_SLUGS]);
    expect(Object.keys(body.results)).toEqual([...BLACKWELL_TEST_SLUGS]);
    for (const slug of BLACKWELL_TEST_SLUGS)
      expect(body.results[slug]).toEqual(drawnBlackwell(slug));
    expect(body).not.toHaveProperty('memBw');
  });

  it('keeps the tests of one set out of the others', async () => {
    for (const slug of BLACKWELL_TEST_SLUGS) {
      // The cross-hardware set has a tpc-skyline test of its own.
      const crossHardware = await GET(request({ test: slug }));
      expect(crossHardware.status).toBe(slug === 'tpc-skyline' ? 200 : 400);
      const otherSet = await GET(request({ hardware: 'trainium3', test: slug }));
      expect(otherSet.status).toBe(400);
    }
    const trainium = await GET(request({ hardware: 'blackwell', test: 'hbm-bandwidth' }));
    expect(trainium.status).toBe(400);
    expect(await trainium.json()).toMatchObject({
      param: 'test',
      allowed: ['all', ...BLACKWELL_TEST_SLUGS],
    });
    const gpu = await GET(request({ hardware: 'blackwell', gpu: 'B200 SXM' }));
    expect(gpu.status).toBe(400);
    expect(await gpu.json()).toEqual({
      error: 'gpu does not apply to hardware=blackwell',
      param: 'gpu',
    });
  });

  it('serves the asynchronous copy charts: every configuration, the envelope rows marked', async () => {
    const body = await json({ hardware: 'blackwell', test: 'async-copy' });
    expect(body.charts.map((chart: { id: string }) => chart.id)).toEqual([
      'mha-throughput',
      'mla-throughput',
      'mha-latency',
      'mla-latency',
    ]);
    type Row = Record<string, number | string | boolean>;
    const [mha, mla, latency, mlaLatency] = body.charts as {
      x: { scale: string };
      metrics: { key: string }[];
      references: { key: string; value: number }[];
      series: { key: string; dimensions: Record<string, string>; rows: Row[] }[];
    }[];
    expect(mha.references[0]).toMatchObject({ key: 'hbm_peak', value: 8 });
    expect(mha.metrics.map((metric) => metric.key)).toEqual(['throughput_tbps']);
    expect(mha.x.scale).toBe('linear');
    const wide = mha.series.find((series) => series.key === 'load_16b')!;
    expect(wide.dimensions).toEqual({ load_type: 'float4', load_bytes: '16' });
    const peak = wide.rows.find((row) => row.bytes_in_flight === 32768 && row.best)!;
    expect(peak).toMatchObject({ ctas_per_sm: 4, stages: 2, load_warps: 8, load_type: 'float4' });
    expect(peak.throughput_tbps).toBeCloseTo(6.553, 3);
    expect(peak).not.toHaveProperty('mbu_pct');
    // The MLA sweep is one series; its envelope is seven of the eleven rows.
    expect(mla.series.map((series) => [series.key, series.rows.length])).toEqual([['ldgsts', 11]]);
    expect(mla.series[0].rows.filter((row) => row.best)).toHaveLength(7);
    // Latency is one series over every load size, and the MLA option reads four rows of it.
    expect(latency.series.map((series) => series.key)).toEqual(['ldgsts']);
    expect(latency.x.scale).toBe('log');
    const first = latency.series[0].rows[0];
    expect(first).toMatchObject({ bytes_in_flight: 128, latency_cycles: 1200, best: true });
    expect(first.latency_ns).toBeCloseTo(1200 / 1.965, 9);
    expect(mlaLatency.series[0].rows.map((row) => row.threads_per_cta)).toEqual([32, 64, 128, 256]);
    expect(mlaLatency.series[0].rows[0].latency_ns).toBeCloseTo(1085 / 1.965, 9);
    // What the plotted points of a chart have in common, and the MLA kernel's own row.
    expect(body.extras.configuration['mla-throughput']).toEqual({
      ctas_per_sm: [1],
      threads_per_cta: [64, 128, 256],
      stages: [4, 8, 12, 16],
      load_bytes: [16],
    });
    expect(Object.keys(body.extras.configuration)).toEqual(
      body.charts.map((chart: { id: string }) => chart.id),
    );
    expect(body.extras.mla_kernel).toEqual({ stages: 12, threads_per_cta: 64 });
  });

  it('serves the TMA, comparison and multicast rows with their derived columns', async () => {
    const KIB = 1024;

    const [tmaThroughput, tmaLatency] = await blackwellCharts('tma');
    expect(tmaThroughput.series.map((entry) => entry.key)).toEqual([
      'stages_1',
      'stages_2',
      'stages_4',
    ]);
    const tmaPeak = seriesOf(tmaThroughput, 'stages_1').rows.at(-1)!;
    expect(tmaPeak).toMatchObject({ bytes_in_flight: 128 * KIB, box_height: 256, best: true });
    expect(tmaPeak.throughput_tbps).toBeCloseTo(7.26, 2);
    // One row per bytes in flight is the best: the line the page draws through the dots.
    const tmaBest = tmaThroughput.series.flatMap((entry) =>
      entry.rows.filter((row) => row.best === true),
    );
    expect(tmaBest).toHaveLength(9);
    expect(new Set(tmaBest.map((row) => row.bytes_in_flight)).size).toBe(9);
    // The text under the page title is served too.
    const tmaBody = await json({ hardware: 'blackwell', test: 'tma' });
    expect(tmaBody.extras.configuration.throughput).toMatchObject({
      ctas_per_sm: 1,
      threads_per_cta: 32,
      tile_width_float32: 128,
      pipeline_stages: [1, 2, 4],
    });
    expect(tmaBody.extras.configuration.latency).toMatchObject({
      ctas_per_sm: 1,
      threads_per_cta: 32,
      loads_per_cta: 1,
    });
    expect(seriesOf(tmaLatency, 'tma').rows[1]).toMatchObject({
      latency_cycles: 1413,
      latency_min_cycles: 1521,
    });

    // The comparison serves every configuration; best marks the envelope the page joins.
    const [compared, comparedLatency] = await blackwellCharts('async-copy-vs-tma');
    expect(compared.series.map((entry) => [entry.key, entry.rows.length])).toEqual([
      ['ldgsts', 116],
      ['tma', 24],
    ]);
    expect(comparedLatency.series.map((entry) => [entry.key, entry.rows.length])).toEqual([
      ['ldgsts', 48],
      ['tma', 9],
    ]);
    expect(compared.references[0]).toMatchObject({ key: 'hbm_peak', value: 8 });
    const tmaAt64 = seriesOf(compared, 'tma').rows.filter(
      (row) => row.bytes_in_flight === 64 * KIB,
    );
    expect(tmaAt64).toHaveLength(3);
    expect(tmaAt64.find((row) => row.best === true)).toMatchObject({
      ctas_per_sm: 1,
      threads_per_cta: 32,
      stages: 4,
      box_width: 128,
      box_height: 32,
      load_bytes: null,
    });
    const ldgstsAt3 = seriesOf(comparedLatency, 'ldgsts').rows.filter(
      (row) => row.bytes_in_flight === 3 * KIB,
    );
    expect(ldgstsAt3.map((row) => [row.latency_cycles, row.best])).toEqual([
      [1895, false],
      [1958, false],
      [1154, true],
    ]);
    expect(ldgstsAt3[2].latency_ns).toBeCloseTo(1154 / 1.965, 9);
    expect(ldgstsAt3[2].latency_min_ns).toBeCloseTo(343 / 1.965, 9);
    const comparison = await json({ hardware: 'blackwell', test: 'async-copy-vs-tma' });
    expect(comparison.extras.configuration.latency).toEqual({
      ldgsts: {
        ctas_per_sm: [1, 2, 3, 4],
        threads_per_cta: [32, 64, 128, 256],
        load_bytes: [4, 8, 16],
      },
      tma: {
        ctas_per_sm: [1],
        threads_per_cta: [32],
        box_width: [128],
        box_height: [1, 2, 4, 8, 16, 32, 64, 128, 256],
      },
    });

    const [multicast] = await blackwellCharts('tma-multicast');
    expect(multicast.series.map((entry) => [entry.key, entry.rows.length])).toEqual([
      ['baseline', 45],
      ['explicit', 45],
      ['implicit', 45],
    ]);
    const explicitBest = seriesOf(multicast, 'explicit').rows.filter((row) => row.best === true);
    expect(explicitBest).toHaveLength(20);
    expect(explicitBest.at(-1)).toMatchObject({
      bytes_in_flight: 224 * KIB,
      l2_bytes_per_smem_byte: 0.5,
    });
    expect(explicitBest.at(-1)!.smem_fill_tbps).toBeCloseTo(13.118, 3);
    // As the source figure, the chart has no reference line, and the text under the page title
    // is served too.
    expect(multicast.references).toEqual([]);
    const multicastBody = await json({ hardware: 'blackwell', test: 'tma-multicast' });
    expect(multicastBody.extras.configuration.multicast).toEqual({
      ctas_per_sm: 1,
      threads_per_cta: 128,
      load_warps_per_cta: 4,
      tiles_in_flight_per_warp: 1,
      tile_widths_float32: [32, 64, 128],
      cluster_sizes: [1, 2],
      kernel: 'tma2dmcast_throughput/tma2dmcast_tput.cu',
    });
  });

  it('serves the in-flight MMA charts: one per precision and mode, the drawn rows marked', async () => {
    const body = await json({ hardware: 'blackwell', test: 'mma-in-flight' });
    const charts = body.charts as BlackwellChart[];
    expect(charts.map((chart) => chart.id)).toEqual([
      '4-bit-1sm',
      '4-bit-2sm',
      '8-bit-1sm',
      '8-bit-2sm',
      '16-bit-1sm',
      '16-bit-2sm',
    ]);
    // The peak of each panel of the source figures: 512 x K for 1SM, 1,024 x K for 2SM.
    expect(charts.map((chart) => chart.references)).toEqual(
      [32768, 65536, 16384, 32768, 8192, 16384].map((value) => [
        expect.objectContaining({ key: 'peak', metric: 'throughput_flops_per_cycle', value }),
      ]),
    );
    const eightBit = charts[2];
    // Per N: 10 burst sizes of E4M3 and S8 at M 64 and 128 and of MXF8 at M 128.
    expect(eightBit.series.map((entry) => [entry.key, entry.rows.length])).toEqual(
      [64, 80, 96, 112, 128, 256].map((n) => [`n${n}`, 50]),
    );
    const drawnAtFour = eightBit.series.map((entry) =>
      entry.rows.find((row) => row.best === true && row.in_flight_mmas === 4)!,
    );
    // The labels depth_scaling_8bit.png prints on its 1SM panel at 4 in-flight MMAs.
    expect(
      drawnAtFour.map((row) => Number((row.flop_utilization_pct as number).toFixed(1))),
    ).toEqual([52.7, 58.2, 62.6, 66.1, 69, 81.7]);
    // S8,TS,1,128,64,32,4,242794,60.6985,8637.577534864948
    expect(drawnAtFour[0]).toMatchObject({
      format: 'S8',
      m: 128,
      throughput_flops_per_cycle: 8637.577534864948,
      cycles: 242794,
      latency_cycles: 242.794,
    });
    expect(drawnAtFour[0].cycles_per_mma).toBeCloseTo(60.6985, 10);
    expect(seriesOf(eightBit, 'n64').rows.filter((row) => row.best === true)).toHaveLength(10);
    // The text under the page title is served too, per chart.
    expect(body.extras.configuration['8-bit-2sm']).toEqual({
      ab_layout: 'TS',
      cluster_ctas: 2,
      threads_per_cta: 128,
      bursts_per_run: 1000,
      formats: ['E4M3', 'S8', 'MXF8'],
      format: 'S8',
      m: 256,
      k: 32,
      kernel: 'umma_throughput/umma_tput.cu',
    });
    expect(Object.keys(body.extras.configuration)).toEqual(charts.map((chart) => chart.id));
  });

  it('serves the tensor core MMA sweep: every format of every measured combination, by N', async () => {
    const body = await json({ hardware: 'blackwell', test: 'mma' });
    const [sweep] = body.charts as BlackwellChart[];
    expect(body.charts).toHaveLength(1);
    expect(sweep.id).toBe('n-sweep');
    expect(sweep.references).toEqual([]);
    // Eight combinations of MMA mode, AB layout and M: M = 64 exists for 1SM only, for four
    // formats, and M = 256 for 2SM only.
    expect(sweep.series).toHaveLength(44);
    expect(body.extras.combinations).toHaveLength(8);
    expect(seriesOf(sweep, 'bf16_1sm_ts_m64').rows[0]).toMatchObject({
      throughput_flops_per_cycle: 4033.9651792281816,
      latency_cycles: 136,
      peak_flops_per_cycle: 8192,
    });
    const rows = seriesOf(sweep, 'e4m3_1sm_ss_m128').rows;
    expect(rows.map((row) => row.n)).toEqual([64, 80, 96, 112, 128, 256]);
    expect(rows[0]).toMatchObject({
      throughput_flops_per_cycle: 10859.927957860113,
      latency_cycles: 168,
      peak_flops_per_cycle: 16384,
      k: 32,
      pipeline_depth: 512,
    });
    // FLOP utilization is the share of the peak of the row's format and MMA mode.
    for (const series of sweep.series)
      for (const row of series.rows)
        expect(row.flop_utilization_pct).toBe(
          ((row.throughput_flops_per_cycle as number) / (row.peak_flops_per_cycle as number)) * 100,
        );
    expect(rows[0].flop_utilization_pct).toBeCloseTo(66.28, 2);
    // What the page draws for each Y-axis choice is a served series, value for value.
    for (const metric of MMA_METRICS) {
      const plotted = mmaSeries(BLACKWELL_RESULTS.mma, metric, MMA_DEFAULT_SELECTION);
      expect(plotted).toHaveLength(12);
      for (const entry of plotted)
        expect(entry.points.map((point) => point.y)).toEqual(
          seriesOf(sweep, entry.key.replace('n-sweep/', '')).rows.map(
            (row) => row[metric] as number,
          ),
        );
    }
    // The text under the page title.
    expect(body.extras.configuration).toMatchObject({
      threads_per_cta: 128,
      clusters: 1,
      bursts_per_run: 1000,
      latency_samples: 100,
    });
  });

  it('serves the SM-to-SM Latency page: the B200 TPC skyline, then its SM-to-SM heatmap', async () => {
    const body = await json({ hardware: 'blackwell', test: 'tpc-skyline' });
    expect(body).not.toHaveProperty('charts');
    expect(body).not.toHaveProperty('skuConfigurations');
    expect(body.tpcSkyline.gpus).toEqual([
      transformTpcSkylineRun('B200 SXM', TPC_SKYLINE_RUNS['B200 SXM']),
    ]);
    const [b200] = body.tpcSkyline.gpus;
    expect(b200).toMatchObject({ gpcCount: 11, tpcCount: 74, smCount: 148 });
    expect(body.smL2Distance.gpus).toEqual([transformSmL2Run('B200 SXM', SM_L2_RUNS['B200 SXM'])]);
    const [heatmap] = body.smL2Distance.gpus;
    expect(heatmap.matrix).toHaveLength(heatmap.numSms);
    expect(heatmap.metadata.sourceUrl).toStartWith('https://github.com/SemiAnalysisAI/');
    // The cross-hardware request keeps every NVIDIA product, the B200 entry among them.
    const groupings = await json({ test: 'tpc-skyline' });
    expect(groupings.gpus).toEqual(
      Object.entries(TPC_SKYLINE_RUNS).map(([gpu, run]) => transformTpcSkylineRun(gpu, run)),
    );
    expect(groupings.gpus).toContainEqual(b200);
    const distance = await json({ test: 'sm-l2-distance' });
    expect(distance.gpus).toEqual(body.smL2Distance.gpus);
    // The Huawei SKU table stays with the cross-hardware TPC Skyline request alone.
    expect(groupings.skuConfigurations).toHaveLength(9);
    expect(await json({ test: 'core-memory-profiles' })).not.toHaveProperty('skuConfigurations');
  });

  it('documents the Blackwell set and every test of it in both languages', () => {
    const operation = operations.find((candidate) => candidate.id === 'get-ubenchx-view')!;
    const hardware = operation.parameters!.find((parameter) => parameter.name === 'hardware')!;
    for (const copy of [operation.description.en, operation.description.zh]) {
      expect(copy).toContain('hardware=blackwell');
      expect(copy).toContain('SemiAnalysisAI/microbench-blackwell');
      for (const slug of BLACKWELL_TEST_SLUGS) expect(copy).toContain(slug);
    }
    for (const copy of [hardware.description.en, hardware.description.zh]) {
      expect(copy).toContain('trainium3');
      expect(copy).toContain('blackwell');
      for (const slug of BLACKWELL_TEST_SLUGS) expect(copy).toContain(slug);
    }
  });
});

/** What a Huawei page draws from: its result module without the test slug. */
const drawnHuawei = (slug: (typeof HUAWEI_TEST_SLUGS)[number]) => {
  const { test: _slug, ...result } = HUAWEI_RESULTS[slug];
  return result;
};

describe('ubenchx Huawei set (hardware=huawei)', () => {
  it.each(HUAWEI_TEST_SLUGS)('returns exactly what the %s page draws', async (slug) => {
    const response = await GET(request({ hardware: 'huawei', test: slug }));
    expect(response.status).toBe(200);
    const { apiVersion, view, hardware, test, params, ...result } = await response.json();
    expect({ apiVersion, view, hardware, test }).toEqual({
      apiVersion: 'v1',
      view: 'ubenchx',
      hardware: 'huawei',
      test: slug,
    });
    expect(params).toEqual({ hardware: 'huawei', test: slug });
    expect(result).toEqual(drawnHuawei(slug));
    expect(result.metadata.sources.length).toBeGreaterThan(0);
    for (const source of result.metadata.sources)
      expect(source.url).toBe(
        `https://github.com/${source.repository}/blob/${source.commit}/${source.path}`,
      );
  });

  it('returns every Huawei test keyed by slug by default, case-insensitively', async () => {
    const body = await json({ hardware: 'Huawei' });
    expect(body.params).toEqual({ hardware: 'huawei', test: 'all' });
    expect(body.tests).toEqual([...HUAWEI_TEST_SLUGS]);
    expect(Object.keys(body.results)).toEqual([...HUAWEI_TEST_SLUGS]);
    for (const slug of HUAWEI_TEST_SLUGS) expect(body.results[slug]).toEqual(drawnHuawei(slug));
    expect(body).not.toHaveProperty('memBw');
  });

  it('keeps the tests of one set out of the others', async () => {
    for (const slug of HUAWEI_TEST_SLUGS) {
      const crossHardware = await GET(request({ test: slug }));
      expect(crossHardware.status).toBe(400);
      const otherSet = await GET(request({ hardware: 'trainium3', test: slug }));
      expect(otherSet.status).toBe(400);
    }
    const trainium = await GET(request({ hardware: 'huawei', test: 'hbm-bandwidth' }));
    expect(trainium.status).toBe(400);
    expect(await trainium.json()).toMatchObject({
      param: 'test',
      allowed: ['all', ...HUAWEI_TEST_SLUGS],
    });
    const crossVendor = await GET(request({ hardware: 'huawei', test: 'core-memory-profiles' }));
    expect(crossVendor.status).toBe(400);
    const gpu = await GET(request({ hardware: 'huawei', gpu: 'Ascend 950PR_9579' }));
    expect(gpu.status).toBe(400);
    expect(await gpu.json()).toEqual({
      error: 'gpu does not apply to hardware=huawei',
      param: 'gpu',
    });
  });

  it('serves the Ascend profile the page draws, the same object as the cross-vendor read', async () => {
    const body = await json({ hardware: 'huawei', test: 'core-memory-profile' });
    expect(body.charts).toEqual([]);
    const { profile } = body.extras;
    expect(profile).toEqual(ASCEND_CORE_MEMORY_PROFILE);
    expect(profile.gpu).toBe('Ascend 950PR_9579');
    expect(profile.panels.map((panel: { condition: string }) => panel.condition)).toEqual([
      'scalar_128MiB_cube_isolated',
      'scalar_128MiB_cube_concurrent',
      'scalar_128MiB_vector_isolated',
      'scalar_128MiB_vector_concurrent',
    ]);
    const [cube] = profile.panels;
    expect(cube.unit).toBe('SYS_CNT ticks');
    // The cells the page shows as 19.03 and 15.30 for the core pairs 0 ↔ 1 and 0 ↔ 2.
    expect(cube.coreIds.slice(0, 3)).toEqual([0, 1, 2]);
    expect(cube.matrix[0][1]).toBe(19.027974446614582);
    expect(cube.matrix[0][2]).toBe(15.300923665364582);
    expect(profile.colorLimits).toEqual([0, 113.63708496093749]);
    const crossVendor = await json({ test: 'core-memory-profiles', gpu: 'Ascend 950PR_9579' });
    expect(crossVendor.gpus).toEqual([profile]);
  });

  it('serves the views read from the article’s figures with how their values were obtained', async () => {
    const kinds: Record<string, string> = {};
    for (const slug of [
      'concurrent-pointer-chases',
      'die-sharing-groups',
      'gemm',
      'aicpu-offload',
    ]) {
      const body = await json({ hardware: 'huawei', test: slug });
      kinds[slug] = body.extras.provenance.kind;
    }
    expect(kinds).toEqual({
      'concurrent-pointer-chases': 'digitized',
      'die-sharing-groups': 'transcribed',
      gemm: 'transcribed',
      'aicpu-offload': 'digitized',
    });

    // Digitized: the stored column, the derived one beside it, and the precision of the reading.
    const chases = await json({ hardware: 'huawei', test: 'concurrent-pointer-chases' });
    const [chart] = chases.charts;
    expect(chart.id).toBe('whole-launch');
    expect(chart.metrics).toEqual([
      { key: 'whole_launch_ns_per_step', unit: 'ns/step' },
      { key: 'aggregate_mloads_per_s', unit: 'M loads/s', derived: true },
    ]);
    const last = chart.series[0].rows.at(-1);
    expect(last.launched_blocks).toBe(64);
    expect(last.whole_launch_ns_per_step).toBe(390.5);
    expect(last.aggregate_mloads_per_s).toBe((64 / 390.5) * 1000);
    expect(chases.extras.provenance.columns).toEqual(['whole_launch_ns_per_step']);
    expect(chases.extras.provenance.precision.whole_launch_ns_per_step).toBeGreaterThan(0.1);
    expect(chases.extras.vector_cores.value).toBe(56);
    expect(chases.metadata.limitations[0]).toContain('Digitized from a published figure');

    // A whisker end the figure hides stays null, and batch and capacity are their own columns.
    const aicpu = await json({ hardware: 'huawei', test: 'aicpu-offload' });
    const host = aicpu.charts[0].series.find((entry: { key: string }) => entry.key === 'host');
    expect(host.rows[4]).toMatchObject({
      configuration: 'B4 | 32K capacity',
      batch: 4,
      capacity: '32K',
      host_minus_aicpu_us: -21.08,
      whisker_low_us: -21.44,
      whisker_high_us: null,
    });
    expect(aicpu.charts[0].references[0]).toMatchObject({ key: 'no_difference', value: 0 });

    // Transcribed: tables without a chart, as printed.
    const gemm = await json({ hardware: 'huawei', test: 'gemm' });
    expect(gemm.charts).toEqual([]);
    const accelerators = gemm.tables.find((table: { id: string }) => table.id === 'accelerators');
    expect(accelerators.rows).toHaveLength(8);
    expect(accelerators.rows[0]).toMatchObject({
      accelerator: 'ascend950pr',
      median_flop_utilization_pct: 86,
      best_flop_utilization_pct: 99.7,
      median_tflops: 325,
      best_tflops: 377,
    });
    const dies = await json({ hardware: 'huawei', test: 'die-sharing-groups' });
    expect(dies.charts).toEqual([]);
    expect(dies.tables.map((table: { id: string }) => table.id)).toEqual([
      'subsystems',
      'groups',
      'ai_cpu_clusters',
    ]);
    expect(dies.tables[0].rows).toHaveLength(36);
    expect(dies.metadata.limitations.join(' ')).toContain('Positions are schematic');
  });

  it('documents the Huawei set and every test of it in both languages', () => {
    const operation = operations.find((candidate) => candidate.id === 'get-ubenchx-view')!;
    const hardware = operation.parameters!.find((parameter) => parameter.name === 'hardware')!;
    for (const copy of [operation.description.en, operation.description.zh]) {
      expect(copy).toContain('hardware=huawei');
      expect(copy).toContain('/ubx/huawei');
      for (const slug of HUAWEI_TEST_SLUGS) expect(copy).toContain(slug);
    }
    for (const copy of [hardware.description.en, hardware.description.zh]) {
      expect(copy).toContain('huawei');
      for (const slug of HUAWEI_TEST_SLUGS) expect(copy).toContain(slug);
    }
  });
});

describe('core memory-access profiles under their hardware sets', () => {
  it('serves the B200 SM matrix under hardware=blackwell with TPC Skyline, the matrix of the cross-vendor read', async () => {
    const body = await json({ hardware: 'blackwell', test: 'tpc-skyline' });
    expect(body.smL2Distance.gpus).toHaveLength(1);
    const [heatmap] = body.smL2Distance.gpus;
    expect(heatmap.gpu).toBe('B200 SXM');
    expect(heatmap.matrix).toHaveLength(148);
    // The statistics the page prints are those of the shared transform.
    const transformed = transformSmL2Run('B200 SXM', SM_L2_RUNS['B200 SXM']);
    expect(heatmap.stats).toEqual(transformed.stats);
    // The cross-vendor collection serves the same matrix, with its own unit and colour limits.
    const crossVendor = await json({ test: 'core-memory-profiles', gpu: 'B200 SXM' });
    expect(crossVendor.gpus).toHaveLength(1);
    const [profile] = crossVendor.gpus;
    expect(profile).toMatchObject(heatmap);
    expect(profile.unit).toBe('clock64 cycles');
    expect(profile.colorLimits).toEqual([0, transformed.stats.max]);
    const legacy = await json({ test: 'sm-l2-distance', gpu: 'B200 SXM' });
    expect(profile).toMatchObject(legacy.gpus[0]);
    // The Blackwell set has no profile test of its own: the matrix is part of TPC Skyline.
    const own = await GET(request({ hardware: 'blackwell', test: 'core-memory-profile' }));
    expect(own.status).toBe(400);
  });

  it('keeps the cross-vendor reads as they were: both devices, Huawei first', async () => {
    const collection = await json({ test: 'core-memory-profiles' });
    expect(collection.params).toEqual({
      hardware: 'all',
      test: 'core-memory-profiles',
      gpu: 'all',
    });
    expect(collection.gpus.map((entry: { gpu: string }) => entry.gpu)).toEqual([
      'Ascend 950PR_9579',
      'B200 SXM',
    ]);
    expect(collection.gpus).toHaveLength(2);
    expect(collection.gpus[0]).toEqual(ASCEND_CORE_MEMORY_PROFILE);
    expect(collection.gpus[1]).toMatchObject(
      transformSmL2Run('B200 SXM', SM_L2_RUNS['B200 SXM']) as unknown as Record<string, unknown>,
    );
    const everything = await json();
    expect(everything.tests).toEqual([
      'mem-bw',
      'sm-l2-distance',
      'tpc-skyline',
      'core-memory-profiles',
    ]);
    expect(everything.coreMemoryProfiles.gpus).toEqual(collection.gpus);
    const unknown = await GET(request({ test: 'core-memory-profiles', gpu: 'H100 SXM' }));
    expect(unknown.status).toBe(400);
  });

  it('keeps the cross-vendor collection out of the hardware sets, and the set test out of the cross-vendor read', async () => {
    for (const hardware of ['huawei', 'blackwell']) {
      const plural = await GET(request({ hardware, test: 'core-memory-profiles' }));
      expect(plural.status).toBe(400);
    }
    const crossHardware = await GET(request({ test: 'core-memory-profile' }));
    expect(crossHardware.status).toBe(400);
  });
});

const readPair = (params: Record<string, string>) =>
  json({ hardware: 'trainium3', test: 'topology', ...params });

describe('ubenchx Trainium3 topology pair (a, b, unit)', () => {
  it.each([
    [0, 1],
    [1, 0],
    [0, 7],
    [0, 8],
    [3, 9],
    [0, 128],
    [0, 511],
  ])('returns the measurement the page shows for NeuronCores %i and %i', async (a, b) => {
    const body = await readPair({ a: String(a), b: String(b) });
    expect(body.params).toEqual({ hardware: 'trainium3', test: 'topology', unit: 'core', a, b });
    const { selection } = body;
    expect(selection.ends.map((end: { id: number }) => end.id)).toEqual([a, b]);
    expect(selection.measurement).toEqual(structuredClone(measurePair(a, b)));
    expect(selection.crossIndex).toEqual(structuredClone(crossIndexRow(a, b)));
    expect(selection.gpsimd).toEqual(
      selection.measurement.class.class === 'seng' ? structuredClone(GPSIMD_ROW) : null,
    );
  });

  it('returns every direct link between two chips with its own measurement', async () => {
    const crossing = topologyLinks().filter(({ chips }) => chips[0] !== chips[1]);
    const [a, b] = crossing[0].chips;
    const { selection: forward } = await readPair({ unit: 'chip', a: String(a), b: String(b) });
    expect(forward.measurement).toEqual(structuredClone(measureChips(a, b)));
    expect(forward.links.map(({ id, measurement }: any) => ({ id, measurement }))).toEqual(
      structuredClone(
        crossing
          .filter(({ chips }) => chips.includes(a) && chips.includes(b))
          .map((link) => ({ id: link.id, measurement: measureLink(link) })),
      ),
    );
    const { selection: backward } = await readPair({ unit: 'chip', a: String(b), b: String(a) });
    expect(backward.links).toEqual(forward.links);
    expect(forward.ends[0]).not.toHaveProperty('core');
  });

  it('leaves the topology response unchanged without a pair', async () => {
    const { selection, params, ...withPair } = await readPair({ a: '0', b: '1' });
    const { params: defaults, ...without } = await readPair({});
    expect(selection).toBeDefined();
    expect(params).toMatchObject(defaults);
    expect(without).toEqual(withPair);
    expect(defaults).toEqual({ hardware: 'trainium3', test: 'topology' });
  });

  it.each([
    ['b', { a: '0' }],
    ['a', { b: '0' }],
    ['a', { unit: 'chip' }],
    ['a', { a: ' ', b: '1' }],
    ['b', { a: '3', b: '3' }],
    ['b', { a: '0', b: '512' }],
    ['b', { unit: 'chip', a: '0', b: '64' }],
    ['a', { a: '-1', b: '1' }],
    ['a', { a: '1.5', b: '1' }],
    ['unit', { unit: 'node', a: '0', b: '1' }],
    ['a', { test: 'heatmap', a: '0', b: '1' }],
    ['a', { test: 'all', a: '0', b: '1' }],
    ['a', { hardware: 'all', test: 'mem-bw', a: '0', b: '1' }],
    ['unit', { hardware: 'rubin', test: 'all', unit: 'core' }],
  ] as [string, Record<string, string>][])('rejects %s in %j', async (param, params) => {
    const response = await GET(request({ hardware: 'trainium3', test: 'topology', ...params }));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.param).toBe(param);
  });
});

describe('ubenchx Rubin set (hardware=rubin)', () => {
  it('serves the heatmap the page draws and rejects a gpu filter', async () => {
    const body = await json({ hardware: 'rubin', test: 'sm-l2-latency' });
    expect(body.params).toEqual({ hardware: 'rubin', test: 'sm-l2-latency' });
    expect(body.smL2Distance).toEqual(SM_L2_LATENCY_RESULT.smL2Distance);
    const rejected = await GET(request({ hardware: 'rubin', gpu: 'all' }));
    expect(rejected.status).toBe(400);
  });

  it('serves the latency sweep the page draws', async () => {
    const body = await json({ hardware: 'rubin', test: 'latency-sweep' });
    expect(body.params).toEqual({ hardware: 'rubin', test: 'latency-sweep' });
    expect(body.latencySweep).toEqual(LATENCY_SWEEP_RESULT.latencySweep);
    expect(body.charts).toBeUndefined();
  });

  it('serves the MMA shapes the page draws, with the marketed rates beside them', async () => {
    const body = await json({ hardware: 'rubin', test: 'mma-shapes' });
    expect(body.params).toEqual({ hardware: 'rubin', test: 'mma-shapes' });
    expect(body.mmaShapes.series).toEqual(
      MMA_SHAPES_RESULT.mmaShapes.series.map((series) => ({
        ...series,
        isaPeakFlopPerCycleSm: isaPeakFlopPerCycleSm(series.k),
        points: series.points.map((point) => ({ ...point, sol: mmaSolBound(series, point.n) })),
      })),
    );
    expect(body.marketedFlopPerCycleSm).toEqual(MMA_SHAPES_RESULT.marketedFlopPerCycleSm);
    expect(body.sms).toBe(212);
    expect(body.charts).toBeUndefined();
  });

  it('serves the best MMA rate per format and K the page draws', async () => {
    const body = await json({ hardware: 'rubin', test: 'mma-best-k' });
    expect(body.params).toEqual({ hardware: 'rubin', test: 'mma-best-k' });
    expect(body.mmaBestPerK).toEqual(MMA_BEST_K_RESULT.mmaBestPerK);
    expect(body.mmaBestPerK).toHaveLength(10);
    expect(body.marketedFlopPerCycleSm).toEqual(MMA_BEST_K_RESULT.marketedFlopPerCycleSm);
    expect(body.charts).toBeUndefined();
  });

  it('serves the power throttling timelines the page draws', async () => {
    const body = await json({ hardware: 'rubin', test: 'power-throttling' });
    expect(body.params).toEqual({ hardware: 'rubin', test: 'power-throttling' });
    expect(body.powerThrottling).toEqual(RUBIN_POWER_THROTTLING_RESULT.powerThrottling);
    expect(body.powerThrottling.series).toHaveLength(10);
    // Every point is a window that ends above zero, so the page can draw time on a log axis.
    for (const entry of body.powerThrottling.series) {
      expect(entry.points[0].t).toBe(0.01);
      expect(entry.points.at(-1).t).toBe(body.loadSeconds);
    }
    expect(body.sms).toBe(212);
    expect(body.gpus).toBe(4);
    expect(body.boardPowerLimitW).toBe(2300);
    expect(body.sustainedSeconds).toBe(60);
    expect(body.charts).toBeUndefined();
  });

  it('documents the set in both languages', () => {
    const operation = operations.find((candidate) => candidate.id === 'get-ubenchx-view')!;
    for (const copy of [operation.description.en, operation.description.zh])
      expect(copy).toContain('hardware=rubin');
  });
});
