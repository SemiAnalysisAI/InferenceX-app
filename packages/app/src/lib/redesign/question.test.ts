import { describe, expect, it } from 'bun:test';

import {
  curateSeries,
  formatQuestionNumber,
  headlineDelta,
  leadRatio,
  metricDirection,
  nestedMetric,
  seriesChip,
  summarizeSeries,
} from './question';

const point = (hwKey: string, x: number, y: number, extra: object = {}) => ({
  hwKey,
  x,
  tpPerGpu: { y, roof: false },
  costh: { y: 1000 / y, roof: false },
  date: '2026-12-20',
  ...extra,
});

const DATA = [
  point('b200_sglang', 20, 900),
  point('b200_sglang', 60, 400),
  point('b200_vllm', 20, 800),
  point('mi355x_vllm', 25, 700),
  point('gb300_dynamo-sglang', 30, 1500),
  point('h200_vllm', 15, 300, { hidden: true }),
  point('h100_vllm', 15, 0),
  point('tpu7x_sglang', 18, 650),
  point('trainium3_vllm', 12, 500),
  point('vera-rubin_vllm', 40, 1200),
];

describe('nestedMetric', () => {
  it('reads nested and flat paths and rejects non-numbers', () => {
    expect(nestedMetric(DATA[0], 'tpPerGpu.y')).toBe(900);
    expect(nestedMetric(DATA[0], 'x')).toBe(20);
    expect(nestedMetric(DATA[0], 'missing.y')).toBeNull();
    expect(nestedMetric({ a: Number.NaN }, 'a')).toBeNull();
  });
});

describe('metricDirection', () => {
  it('treats a lower roofline as lower-is-better', () => {
    expect(metricDirection('y_costh', { y_costh_roofline: 'lower_right' })).toBe('lower');
    expect(metricDirection('y_tpPerGpu', { y_tpPerGpu_roofline: 'upper_right' })).toBe('higher');
    expect(metricDirection('y_tpPerGpu', {})).toBe('higher');
  });
});

describe('summarizeSeries', () => {
  it('ranks series by their best point and skips hidden or empty points', () => {
    const ranked = summarizeSeries(DATA, 'tpPerGpu.y', 'higher');
    expect(ranked.map((series) => series.hwKey)).toEqual([
      'gb300_dynamo-sglang',
      'vera-rubin_vllm',
      'b200_sglang',
      'b200_vllm',
      'mi355x_vllm',
      'tpu7x_sglang',
      'trainium3_vllm',
    ]);
    expect(ranked[2]).toMatchObject({
      best: 900,
      bestX: 20,
      date: '2026-12-20',
    });
    expect(ranked[2].points).toEqual([
      { x: 20, y: 900 },
      { x: 60, y: 400 },
    ]);
  });

  it('ranks the lowest value first for a cost metric', () => {
    const ranked = summarizeSeries(DATA, 'costh.y', 'lower');
    expect(ranked[0].hwKey).toBe('gb300_dynamo-sglang');
    expect(ranked[0].best).toBeCloseTo(1000 / 1500);
  });
});

describe('curateSeries', () => {
  it('keeps one series per chip and caps the list', () => {
    const curated = curateSeries(summarizeSeries(DATA, 'tpPerGpu.y', 'higher'));
    expect(curated.map((series) => series.hwKey)).toEqual([
      'gb300_dynamo-sglang',
      'vera-rubin_vllm',
      'b200_sglang',
      'mi355x_vllm',
      'tpu7x_sglang',
    ]);
    expect(curateSeries(summarizeSeries(DATA, 'tpPerGpu.y', 'higher'), 2)).toHaveLength(2);
  });

  it('groups hyphenated variants under their chip', () => {
    expect(seriesChip('b200-trt_vllm')).toBe('b200');
    expect(seriesChip('gb300_dynamo-sglang')).toBe('gb300');
    expect(seriesChip('h100')).toBe('h100');
  });
});

describe('leadRatio', () => {
  const [first, second] = summarizeSeries(DATA, 'tpPerGpu.y', 'higher');
  it('divides the right way round for each direction', () => {
    expect(leadRatio(first, second, 'higher')).toBeCloseTo(1.25);
    const [cheap, next] = summarizeSeries(DATA, 'costh.y', 'lower');
    expect(leadRatio(cheap, next, 'lower')).toBeCloseTo(1.25);
  });
  it('is null without a runner-up or on a tie', () => {
    expect(leadRatio(first, undefined, 'higher')).toBeNull();
    expect(leadRatio(first, first, 'higher')).toBeNull();
  });
});

describe('formatQuestionNumber', () => {
  it('scales the precision to the magnitude', () => {
    expect(formatQuestionNumber(4_213_000)).toBe('4.21M');
    expect(formatQuestionNumber(123_400)).toBe('123K');
    expect(formatQuestionNumber(12_340)).toBe('12.3K');
    expect(formatQuestionNumber(2340.4)).toBe('2,340');
    expect(formatQuestionNumber(41.52)).toBe('41.5');
    expect(formatQuestionNumber(1.234)).toBe('1.23');
    expect(formatQuestionNumber(0.4123)).toBe('0.412');
  });
});

describe('headlineDelta', () => {
  it('pulls the multiplier or percentage a headline states', () => {
    expect(headlineDelta('GLM-5.3 on MI355X TokenSpeed: 2.4x peak throughput per GPU')).toBe(
      '2.4x',
    );
    expect(headlineDelta('TPU7x SGLang 2.2x to 3.8x better tokens per dollar')).toBe('2.2-3.8x');
    expect(headlineDelta('perf by up to 1.5x')).toBe('1.5x');
    expect(headlineDelta('吞吐量提升 2.4 倍')).toBe('2.4x');
    expect(headlineDelta('Cost falls 37% on B200')).toBe('37%');
    expect(headlineDelta('vLLM DeepSeek V4.1 Flash RTX Pro Servers Join AgentX')).toBeNull();
  });
});
