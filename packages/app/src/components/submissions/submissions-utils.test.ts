import { describe, expect, it } from 'bun:test';

import type {
  SubmissionVolumeRow,
  SubmissionSummaryRow,
} from '@/lib/submissions/submissions-types';

import {
  buildInferenceCompareUrl,
  computeCumulative,
  computePreviousImages,
  computePreviousRuns,
  computeTotalStats,
  getVendor,
  groupVolumeByWeek,
  submissionRowKey,
  volumeVendors,
} from './submissions-utils';

describe('getVendor', () => {
  it('returns NVIDIA for NVIDIA GPUs', () => {
    expect(getVendor('h100')).toBe('NVIDIA');
    expect(getVendor('b200')).toBe('NVIDIA');
  });

  it('returns AMD for AMD GPUs', () => {
    expect(getVendor('mi300x')).toBe('AMD');
    expect(getVendor('mi355x')).toBe('AMD');
  });

  it('returns Google and OpenAI for TPU and Jalapeño', () => {
    expect(getVendor('tpuv7')).toBe('Google');
    expect(getVendor('trn3')).toBe('Amazon');
    expect(getVendor('jalapeno')).toBe('OpenAI');
  });

  it('returns Unknown for unrecognized hardware', () => {
    expect(getVendor('tpu-v5')).toBe('Unknown');
  });
});

describe('volumeVendors', () => {
  it('lists vendors with submissions in display order', () => {
    expect(
      volumeVendors([
        { date: '2026-01-05', hardware: 'tpuv7', datapoints: 1 },
        { date: '2026-01-05', hardware: 'jalapeno', datapoints: 1 },
        { date: '2026-01-05', hardware: 'mi355x', datapoints: 1 },
        { date: '2026-01-05', hardware: 'h200', datapoints: 1 },
      ]),
    ).toEqual(['nvidia', 'amd', 'openai', 'google']);
  });

  it('gives Trainium3 a line and counts it in the cumulative total', () => {
    const volume = [
      { date: '2026-01-05', hardware: 'h200', datapoints: 10 },
      { date: '2026-01-05', hardware: 'trn3', datapoints: 7 },
    ];
    expect(volumeVendors(volume)).toEqual(['nvidia', 'aws']);
    expect(computeCumulative(volume)).toEqual([
      { date: '2026-01-05', vendors: { nvidia: 10, aws: 7 }, total: 17 },
    ]);
  });
});

describe('groupVolumeByWeek', () => {
  const volume: SubmissionVolumeRow[] = [
    { date: '2026-01-05', hardware: 'h100', datapoints: 10 },
    { date: '2026-01-06', hardware: 'mi300x', datapoints: 5 },
    { date: '2026-01-07', hardware: 'tpuv7', datapoints: 3 },
    { date: '2026-01-12', hardware: 'h100', datapoints: 20 },
    { date: '2026-01-13', hardware: 'jalapeno', datapoints: 4 },
  ];

  it('groups by ISO week with one count per vendor', () => {
    expect(groupVolumeByWeek(volume)).toEqual([
      { date: '2026-01-05', vendors: { nvidia: 10, amd: 5, google: 3 }, total: 18 },
      { date: '2026-01-12', vendors: { nvidia: 20, openai: 4 }, total: 24 },
    ]);
  });

  it('returns empty for empty input', () => {
    expect(groupVolumeByWeek([])).toEqual([]);
  });
});

describe('computeCumulative', () => {
  const volume: SubmissionVolumeRow[] = [
    { date: '2026-01-01', hardware: 'h100', datapoints: 10 },
    { date: '2026-01-01', hardware: 'mi300x', datapoints: 5 },
    { date: '2026-01-02', hardware: 'h100', datapoints: 20 },
    { date: '2026-01-02', hardware: 'tpuv7', datapoints: 2 },
  ];

  it('computes running totals per vendor', () => {
    expect(computeCumulative(volume)).toEqual([
      { date: '2026-01-01', vendors: { nvidia: 10, amd: 5 }, total: 15 },
      { date: '2026-01-02', vendors: { nvidia: 30, amd: 5, google: 2 }, total: 37 },
    ]);
  });

  it('returns empty for empty input', () => {
    expect(computeCumulative([])).toEqual([]);
  });
});

describe('computeTotalStats', () => {
  const summary: SubmissionSummaryRow[] = [
    {
      model: 'dsr1',
      hardware: 'h100',
      framework: 'vllm',
      precision: 'fp8',
      spec_method: 'none',
      disagg: false,
      is_multinode: false,
      num_prefill_gpu: 4,
      num_decode_gpu: 4,
      prefill_tp: 4,
      prefill_ep: 1,
      decode_tp: 4,
      decode_ep: 1,
      date: '2026-01-10',
      total_datapoints: 100,
      distinct_sequences: 3,
      scenarios: ['1k/1k', '1k/8k', '8k/1k'],
      distinct_concurrencies: 10,
      max_concurrency: 30,
      image: null,
    },
    {
      model: 'dsr1',
      hardware: 'mi355x',
      framework: 'sglang',
      precision: 'fp4',
      spec_method: 'none',
      disagg: false,
      is_multinode: false,
      num_prefill_gpu: 8,
      num_decode_gpu: 8,
      prefill_tp: 8,
      prefill_ep: 1,
      decode_tp: 8,
      decode_ep: 1,
      date: '2026-01-05',
      total_datapoints: 50,
      distinct_sequences: 2,
      scenarios: ['1k/1k', '8k/1k'],
      distinct_concurrencies: 5,
      max_concurrency: 15,
      image: null,
    },
  ];

  it('computes correct totals', () => {
    const stats = computeTotalStats(summary);
    expect(stats.totalDatapoints).toBe(150);
    expect(stats.totalConfigs).toBe(2);
    expect(stats.uniqueModels).toBe(1);
    expect(stats.uniqueGpus).toBe(2);
  });
});

describe('computePreviousImages', () => {
  const base: Omit<SubmissionSummaryRow, 'date' | 'image'> = {
    model: 'dsr1',
    hardware: 'h200',
    framework: 'sglang',
    precision: 'fp8',
    spec_method: 'mtp',
    disagg: false,
    is_multinode: false,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    prefill_tp: 8,
    prefill_ep: 1,
    decode_tp: 8,
    decode_ep: 1,
    total_datapoints: 10,
    distinct_sequences: 2,
    scenarios: ['1k/1k', '8k/1k'],
    distinct_concurrencies: 5,
    max_concurrency: 64,
  };

  it('flags the row where the image changed, not the steady-state rows', () => {
    const oldImg = 'lmsysorg/sglang:v0.5.9-cu130';
    const newImg = 'lmsysorg/sglang:v0.5.11-cu130';
    const rows: SubmissionSummaryRow[] = [
      { ...base, date: '2026-05-10', image: oldImg },
      { ...base, date: '2026-05-11', image: oldImg },
      { ...base, date: '2026-05-12', image: newImg },
      { ...base, date: '2026-05-13', image: newImg },
    ];
    const map = computePreviousImages(rows);
    expect(map.size).toBe(1);
    expect(map.get(submissionRowKey(rows[2]))).toBe(oldImg);
  });

  it('does not cross config boundaries', () => {
    const rows: SubmissionSummaryRow[] = [
      { ...base, hardware: 'h200', date: '2026-05-10', image: 'img-a' },
      { ...base, hardware: 'b300', date: '2026-05-11', image: 'img-b' },
    ];
    expect(computePreviousImages(rows).size).toBe(0);
  });

  it('ignores rows missing image data', () => {
    const rows: SubmissionSummaryRow[] = [
      { ...base, date: '2026-05-10', image: null },
      { ...base, date: '2026-05-11', image: 'img-new' },
    ];
    expect(computePreviousImages(rows).size).toBe(0);
  });

  it('returns empty for a single-row config', () => {
    const rows: SubmissionSummaryRow[] = [{ ...base, date: '2026-05-10', image: 'img-a' }];
    expect(computePreviousImages(rows).size).toBe(0);
  });
});

describe('computePreviousRuns', () => {
  const base: Omit<SubmissionSummaryRow, 'date' | 'image'> = {
    model: 'dsr1',
    hardware: 'h200',
    framework: 'sglang',
    precision: 'fp8',
    spec_method: 'mtp',
    disagg: false,
    is_multinode: false,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    prefill_tp: 8,
    prefill_ep: 1,
    decode_tp: 8,
    decode_ep: 1,
    total_datapoints: 10,
    distinct_sequences: 2,
    scenarios: ['1k/1k', '8k/1k'],
    distinct_concurrencies: 5,
    max_concurrency: 64,
  };

  it('returns the immediately preceding run for each row of the same config', () => {
    const rows: SubmissionSummaryRow[] = [
      { ...base, date: '2026-05-10', image: 'img-a' },
      { ...base, date: '2026-05-11', image: 'img-a' },
      { ...base, date: '2026-05-12', image: 'img-b' },
    ];
    const map = computePreviousRuns(rows);
    expect(map.size).toBe(2);
    expect(map.get(submissionRowKey(rows[1]))?.date).toBe('2026-05-10');
    expect(map.get(submissionRowKey(rows[2]))?.date).toBe('2026-05-11');
    expect(map.has(submissionRowKey(rows[0]))).toBe(false);
  });

  it('does not cross config boundaries', () => {
    const rows: SubmissionSummaryRow[] = [
      { ...base, hardware: 'h200', date: '2026-05-10', image: 'img-a' },
      { ...base, hardware: 'b300', date: '2026-05-11', image: 'img-b' },
    ];
    expect(computePreviousRuns(rows).size).toBe(0);
  });

  it('returns empty for a single-row config', () => {
    const rows: SubmissionSummaryRow[] = [{ ...base, date: '2026-05-10', image: 'img-a' }];
    expect(computePreviousRuns(rows).size).toBe(0);
  });
});

describe('buildInferenceCompareUrl', () => {
  const base: Omit<SubmissionSummaryRow, 'date' | 'image'> = {
    model: 'dsr1',
    hardware: 'h200',
    framework: 'sglang',
    precision: 'fp8',
    spec_method: 'mtp',
    disagg: false,
    is_multinode: false,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    prefill_tp: 8,
    prefill_ep: 1,
    decode_tp: 8,
    decode_ep: 1,
    total_datapoints: 10,
    distinct_sequences: 2,
    scenarios: ['1k/1k', '8k/1k'],
    distinct_concurrencies: 5,
    max_concurrency: 64,
  };

  it('builds an /infx/inference URL with the expected params', () => {
    const previous: SubmissionSummaryRow = { ...base, date: '2026-05-10', image: 'img-a' };
    const current: SubmissionSummaryRow = { ...base, date: '2026-05-12', image: 'img-b' };
    const url = buildInferenceCompareUrl(current, previous);
    expect(url).not.toBeNull();
    const parsed = new URL(`https://example.com${url}`);
    expect(parsed.pathname).toBe('/infx/inference');
    expect(parsed.searchParams.get('g_model')).toBe('DeepSeek-R1-0528');
    expect(parsed.searchParams.get('g_rundate')).toBe('2026-05-12');
    expect(parsed.searchParams.get('i_dstart')).toBe('2026-05-10');
    expect(parsed.searchParams.get('i_dend')).toBe('2026-05-12');
    expect(parsed.searchParams.get('i_prec')).toBe('fp8');
    expect(parsed.searchParams.get('i_seq')).toBe('8k/1k');
    expect(parsed.searchParams.get('i_gpus')).toBe('h200_sglang_mtp');
  });

  const compareParams = (
    current: Partial<SubmissionSummaryRow>,
    previous: Partial<SubmissionSummaryRow> = current,
  ) => {
    const url = buildInferenceCompareUrl(
      { ...base, date: '2026-05-12', image: null, ...current },
      { ...base, date: '2026-05-10', image: null, ...previous },
    );
    return url === null ? null : new URL(url, 'https://example.com').searchParams;
  };

  it('names the AgentX line, which joins the spec methods of an engine', () => {
    const params = compareParams({ scenarios: ['agentic-traces'] });
    expect(params?.get('i_seq')).toBe('agentic-traces');
    expect(params?.get('i_gpus')).toBe('h200_sglang');
  });

  it('opens a workload that both runs measured', () => {
    const params = compareParams(
      { scenarios: ['1k/1k', 'agentic-traces'] },
      { scenarios: ['1k/1k', '8k/1k'] },
    );
    expect(params?.get('i_seq')).toBe('1k/1k');
    expect(params?.get('i_gpus')).toBe('h200_sglang_mtp');
    expect(compareParams({ scenarios: ['agentic-traces'] }, { scenarios: ['8k/1k'] })).toBeNull();
  });

  it('opens the engine graph that shows the row', () => {
    const kimi = { model: 'kimik3.1', scenarios: ['agentic-traces'] };
    expect(compareParams({ ...kimi, framework: 'vllm' })?.get('g_engine')).toBe('vllm');
    expect(
      compareParams({ ...kimi, framework: 'vllm', spec_method: 'draft_model' })?.get('g_engine'),
    ).toBe('csplash');
    expect(compareParams({ scenarios: ['agentic-traces'] })?.has('g_engine')).toBe(false);
  });

  it('returns null when the model prefix has no display mapping', () => {
    const previous: SubmissionSummaryRow = {
      ...base,
      model: 'unknown-model',
      date: '2026-05-10',
      image: 'img-a',
    };
    const current: SubmissionSummaryRow = {
      ...base,
      model: 'unknown-model',
      date: '2026-05-12',
      image: 'img-b',
    };
    expect(buildInferenceCompareUrl(current, previous)).toBeNull();
  });

  it('handles DB prefixes that include point-release suffix (gptoss120b, glm5.1, llama70b)', () => {
    const cases: [string, string][] = [
      ['gptoss120b', 'gpt-oss-120b'],
      ['glm5.1', 'GLM-5'],
      ['llama70b', 'Llama-3.3-70B-Instruct-FP8'],
      ['kimik2.6', 'Kimi-K2.5'],
      ['kimik2.7-code', 'Kimi-K2.5'],
      ['minimaxm2.7', 'MiniMax-M2.5'],
    ];
    for (const [dbModel, expectedDisplay] of cases) {
      const previous: SubmissionSummaryRow = {
        ...base,
        model: dbModel,
        date: '2026-05-10',
        image: 'img-a',
      };
      const current: SubmissionSummaryRow = {
        ...base,
        model: dbModel,
        date: '2026-05-12',
        image: 'img-b',
      };
      const url = buildInferenceCompareUrl(current, previous);
      expect(url, `expected URL for ${dbModel}`).not.toBeNull();
      const parsed = new URL(`https://example.com${url}`);
      expect(parsed.searchParams.get('g_model')).toBe(expectedDisplay);
    }
  });
});
