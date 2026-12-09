import { describe, expect, it } from 'bun:test';

import { stockGoals } from '@/components/effects/chart-goals';
import {
  computeVisibleParetoRuns,
  rankVisibleRuns,
  selectRunnerUpFromData,
  selectVisibleLeader,
  selectVisibleRuns,
  type VisibleRunCandidate,
} from './visible-runs';

const tputGoals = stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'interactivity' })!;
const costGoals = stockGoals({ yMetric: 'costh', xAxisMode: 'interactivity' })!;
const e2eGoals = stockGoals({ yMetric: 'tpPerGpu', xAxisMode: 'e2e' })!;

function makeCandidate(overrides: Partial<VisibleRunCandidate>): VisibleRunCandidate {
  return {
    key: 'run-default',
    runId: overrides.key ?? 'run-default',
    x: 100,
    y: 100,
    hw: 'gb300_dynamo-sglang',
    hwLabel: 'GB300 NVL72 (Dynamo SGLang, MTP)',
    displayName: 'GB300 NVL72 (Dynamo SGLang, MTP)',
    shortName: 'GB300 NVL72',
    precision: 'fp4',
    ammo: 'cell',
    yVal: 13_370_021,
    xVal: 18.4,
    rate: 13_370_021,
    outputRate: 13_370_021,
    totalRate: 13_370_021,
    cost: 0.0748,
    costOutput: 0.0748,
    costTotal: 0.0748,
    totalTokPerDollar: 13_370_021,
    joulesOut: 0,
    joulesMeasured: 0,
    joulesModeled: 0,
    joulesIsMeasured: false,
    tpPerMw: 0,
    conc: 4096,
    tp: 72,
    physicalChips: 72,
    disagg: true,
    preGpu: 36,
    decGpu: 36,
    preTp: 4,
    decTp: 8,
    medInt: 18.4,
    p90Int: 21,
    p99Int: 25,
    medTtft: 0.4,
    p90Ttft: 0.6,
    p99Ttft: 0.9,
    medE2e: 8.2,
    p90E2e: 9.5,
    p99E2e: 11.1,
    opacity: 1,
    interactive: true,
    ...overrides,
  };
}

describe('visible-runs shared selector', () => {
  it('excludes hidden opacity-0 runs sitting near the 390px Pareto polyline across throughput, Log Scale, cost, and legend isolate', () => {
    // Mirrors the 390px DeepSeek R1 plot where hidden gb300_dynamo-trt (conc 2,151, 14.00M, opacity 0)
    // sits within 5px of the drawn gb300_dynamo-sglang frontier (conc 4,096, 13.37M, opacity 1).
    const hiddenTrtRun = makeCandidate({
      key: 'gb300_dynamo-trt|fp4|2151',
      hw: 'gb300_dynamo-trt',
      displayName: 'GB300 NVL72 (Dynamo TRTLLM, MTP)',
      conc: 2151,
      x: 42,
      y: 28,
      xVal: 22.1,
      yVal: 13_995_291,
      cost: 0.0715,
      opacity: 0,
      interactive: false,
    });

    const drawnSglangApex = makeCandidate({
      key: 'gb300_dynamo-sglang|fp4|4096',
      hw: 'gb300_dynamo-sglang',
      conc: 4096,
      x: 45,
      y: 32,
      xVal: 18.4,
      yVal: 13_370_021,
      cost: 0.0748,
      opacity: 1,
      interactive: true,
    });

    const drawnSglangMid = makeCandidate({
      key: 'gb300_dynamo-sglang|fp4|256',
      hw: 'gb300_dynamo-sglang',
      conc: 256,
      x: 138,
      y: 112,
      xVal: 98.5,
      yVal: 6_420_000,
      cost: 0.1558,
      opacity: 1,
      interactive: true,
    });

    const drawnB300Tail = makeCandidate({
      key: 'b300_trtllm|fp4|8',
      hw: 'b300_trtllm',
      displayName: 'B300 NVL72 (TRTLLM, MTP)',
      conc: 8,
      x: 224,
      y: 196,
      xVal: 192.4,
      yVal: 2_180_000,
      cost: 0.4587,
      opacity: 1,
      interactive: true,
    });

    const pool = [hiddenTrtRun, drawnSglangApex, drawnSglangMid, drawnB300Tail];

    // 1. Throughput on 390px
    const tpState = computeVisibleParetoRuns(pool, tputGoals);
    expect(tpState).not.toBeNull();
    expect(tpState!.apex.key).toBe('gb300_dynamo-sglang|fp4|4096');
    expect(tpState!.apex.conc).toBe(4096);
    expect(tpState!.tail.xVal).toBe(192.4);
    expect(tpState!.visibleRuns.some((d) => d.conc === 2151)).toBe(false);

    // 2. Log Scale X projection (tight horizontal compression on 390px)
    const logPool = pool.map((d) => ({ ...d, x: Math.log10(Math.max(1, d.xVal)) * 90 }));
    const logState = computeVisibleParetoRuns(logPool, tputGoals);
    expect(logState!.apex.conc).toBe(4096);
    expect(logState!.tail.xVal).toBe(192.4);

    // 3. Y-metric switched to Cost ($/M total tokens): lower positive yVal wins ($0.0748 drawn, never $0.0715 hidden)
    const costPool = pool.map((d) => ({ ...d, yVal: d.cost }));
    const costState = computeVisibleParetoRuns(costPool, costGoals);
    expect(costState!.apex.conc).toBe(4096);
    expect(costState!.apex.yVal).toBeCloseTo(0.0748, 4);

    // 4. Legend isolate to gb300_dynamo-sglang only -> tail updates to 98.5 tok/s/user
    const isolatedLegend = new Map<string, boolean>([
      ['gb300_dynamo-trt', false],
      ['gb300_dynamo-sglang', true],
      ['b300_trtllm', false],
    ]);
    const isolatedState = computeVisibleParetoRuns(pool, tputGoals, {
      legendState: isolatedLegend,
    });
    expect(isolatedState!.apex.conc).toBe(4096);
    expect(isolatedState!.tail.xVal).toBeCloseTo(98.5, 2);
  });

  it('recomputes cleanly when switching models and never retains cached runs from a prior model', () => {
    const qwenHidden = makeCandidate({
      key: 'qwen-hidden',
      hw: 'gb200_trt',
      conc: 2151,
      xVal: 1.2,
      yVal: 19_000_000,
      opacity: 0,
      interactive: false,
    });
    const qwenApex = makeCandidate({
      key: 'qwen-apex',
      hw: 'gb300_dynamo-sglang',
      conc: 1024,
      xVal: 12.8,
      yVal: 16_450_000,
      opacity: 1,
      interactive: true,
    });
    const qwenTail = makeCandidate({
      key: 'qwen-tail',
      hw: 'h200_sglang',
      conc: 1,
      xVal: 4.31,
      yVal: 3_120_000,
      opacity: 1,
      interactive: true,
    });

    const state = computeVisibleParetoRuns([qwenHidden, qwenTail, qwenApex], e2eGoals);
    expect(state!.apex.key).toBe('qwen-apex');
    expect(state!.tail.xVal).toBeCloseTo(4.31, 2);
  });

  it('filters out legend-unchecked series even mid-fade when opacity has not reached zero yet', () => {
    const fadingOut = makeCandidate({
      key: 'fading-series',
      hw: 'mi355x_sglang',
      yVal: 25_000_000,
      opacity: 0.42,
      interactive: true,
    });
    const activeLeader = makeCandidate({
      key: 'active-series',
      hw: 'gb300_dynamo-sglang',
      yVal: 13_370_021,
      opacity: 1,
      interactive: true,
    });
    const legendState = new Map<string, boolean>([
      ['mi355x_sglang', false],
      ['gb300_dynamo-sglang', true],
    ]);

    const visible = selectVisibleRuns([fadingOut, activeLeader], { legendState });
    expect(visible.map((d) => d.key)).toEqual(['active-series']);
    expect(selectVisibleLeader([fadingOut, activeLeader], tputGoals, { legendState })?.key).toBe(
      'active-series',
    );
  });

  it('produces identical ranking and runner-up pairs regardless of DOM order, scale, or viewport width', () => {
    const a = makeCandidate({
      key: 'lead-gb300',
      hw: 'gb300_dynamo-sglang',
      x: 50,
      y: 40,
      xVal: 18.4,
      yVal: 13_370_021,
    });
    const bSameHw = makeCandidate({
      key: 'second-gb300',
      hw: 'gb300_dynamo-sglang',
      x: 54,
      y: 43,
      xVal: 24,
      yVal: 12_900_000,
    });
    // On 390px, runnerB300 is only 6px away from lead (< 34px), whereas on 1440px it is 92px away.
    const cRunnerB300 = makeCandidate({
      key: 'runner-b300',
      hw: 'b300_trtllm',
      x: 55,
      y: 44,
      xVal: 29.1,
      yVal: 10_760_000,
    });
    const dFarH200 = makeCandidate({
      key: 'far-h200',
      hw: 'h200_vllm',
      x: 210,
      y: 190,
      xVal: 84,
      yVal: 5_200_000,
    });

    const mobilePair = selectRunnerUpFromData(
      [dFarH200, cRunnerB300, bSameHw, a],
      tputGoals,
      (d) => d.hw,
    );
    const desktopPair = selectRunnerUpFromData(
      [
        { ...a, x: 140, y: 80 },
        { ...bSameHw, x: 190, y: 95 },
        { ...cRunnerB300, x: 260, y: 132 },
        { ...dFarH200, x: 680, y: 410 },
      ],
      tputGoals,
      (d) => d.hw,
    );

    expect(mobilePair?.lead.key).toBe('lead-gb300');
    expect(mobilePair?.runner.key).toBe('runner-b300');
    expect(desktopPair?.lead.key).toBe(mobilePair?.lead.key);
    expect(desktopPair?.runner.key).toBe(mobilePair?.runner.key);

    const forwardRank = rankVisibleRuns([a, bSameHw, cRunnerB300, dFarH200], tputGoals).map(
      (d) => d.key,
    );
    const reverseRank = rankVisibleRuns([dFarH200, cRunnerB300, bSameHw, a], tputGoals).map(
      (d) => d.key,
    );
    expect(forwardRank).toEqual(reverseRank);
  });
});

describe('visible-runs on lower-is-better metrics', () => {
  // Cost per million tokens against interactivity: the stock roofline points to high x, low y.
  const cheapFast = makeCandidate({ key: 'cheap-fast', hw: 'b300_trt', xVal: 20, yVal: 0.5 });
  const dearSlow = makeCandidate({ key: 'dear-slow', hw: 'h200_vllm', xVal: 10, yVal: 1 });
  const dearFast = makeCandidate({
    key: 'dear-fast',
    hw: 'gb300_dynamo-sglang',
    xVal: 30,
    yVal: 2,
  });
  const runs = [dearSlow, cheapFast, dearFast];

  it('crowns the cheapest run on a cost chart, not the highest value', () => {
    expect(rankVisibleRuns(runs, costGoals).map((d) => d.key)).toEqual([
      'cheap-fast',
      'dear-slow',
      'dear-fast',
    ]);
    expect(selectVisibleLeader(runs, costGoals)?.key).toBe('cheap-fast');
    expect(selectVisibleLeader(runs, tputGoals)?.key).toBe('dear-fast');
  });

  it('keeps the stock cost frontier: dominated runs out, apex at the lowest cost', () => {
    const state = computeVisibleParetoRuns(runs, costGoals)!;
    expect(state.frontierDots.map((d) => d.key)).toEqual(['cheap-fast', 'dear-fast']);
    expect(state.apex.key).toBe('cheap-fast');
    expect(state.tail.key).toBe('dear-fast');
  });

  it('ranks energy per token lower-first even though its label has no cost word', () => {
    const energy = stockGoals({ yMetric: 'jTotal', xAxisMode: 'interactivity' })!;
    expect(selectVisibleLeader(runs, energy)?.key).toBe('cheap-fast');
    expect(selectRunnerUpFromData(runs, energy, (d) => d.hw)?.runner.key).toBe('dear-slow');
  });

  it('puts runs without a positive value last whichever way the metric points', () => {
    const missing = makeCandidate({ key: 'missing', hw: 'mi355x_sglang', xVal: 25, yVal: 0 });
    expect(rankVisibleRuns([missing, ...runs], costGoals).at(-1)?.key).toBe('missing');
    expect(rankVisibleRuns([missing, ...runs], tputGoals).at(-1)?.key).toBe('missing');
  });
});
