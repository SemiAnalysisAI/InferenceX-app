import { beforeEach, describe, expect, it } from 'bun:test';

import {
  crossTabParams,
  getProfitHardwareSeed,
  recordProfitPick,
  resetCrossTabSelection,
  seededHardwareVisibility,
  selectionTabKind,
  setProfitHardwareSeed,
} from './cross-tab-selection';

const inferenceLive = () =>
  new URLSearchParams({
    g_model: 'DeepSeek-V4-Pro',
    i_seq: 'agentic-traces',
    i_prec: 'fp8',
    i_active: 'b200_sglang,gb300_dynamo-sglang',
    i_metric: 'y_tokensPerDollarH',
    g_rundate: '2026-11-20',
    g_runid: '123',
  });

describe('cross-tab selection', () => {
  beforeEach(() => resetCrossTabSelection());

  it('drops the old guide on an explicit model, hardware or precision pick in Token profit', () => {
    for (const [key, value] of [
      ['g_model', 'Kimi-K3'],
      ['i_active', 'b200_sglang'],
      ['i_prec', 'fp8'],
    ] as const) {
      resetCrossTabSelection();
      const pins = new URLSearchParams(
        'g_model=DeepSeek-V4.1-Flash&i_prec=fp4&i_seq=agentic-traces&i_full=1&i_accelerators=b200%2Cmi355x&i_speed=400',
      );
      const profit = crossTabParams('inference', 'profit', pins);
      recordProfitPick(key, value);
      const next = crossTabParams('profit', 'inference', profit);
      expect(next.has('i_accelerators')).toBe(false);
      expect(next.has('i_speed')).toBe(false);
      expect(next.has('i_full')).toBe(false);
      expect(next.get(key)).toBe(value);
    }
  });

  it('maps only inference and the profit estimators', () => {
    expect(selectionTabKind('inference')).toBe('inference');
    expect(selectionTabKind('profit-estimator')).toBe('profit');
    expect(selectionTabKind('profit-estimator-per-gigawatt')).toBe('profit');
    expect(selectionTabKind('calculator')).toBeNull();
  });

  it('hands the inference model, precision, date and hardware to the profit estimator', () => {
    const params = crossTabParams('inference', 'profit', inferenceLive());
    expect(params.get('g_model')).toBe('DeepSeek-V4-Pro');
    expect(params.get('i_prec')).toBe('fp8');
    expect(params.get('g_rundate')).toBe('2026-11-20');
    expect(params.has('g_runid')).toBe(false);
    expect(params.has('i_seq')).toBe(false);
    expect(getProfitHardwareSeed()).toEqual({
      model: 'DeepSeek-V4-Pro',
      keys: ['b200_sglang', 'gb300_dynamo-sglang'],
    });
  });

  it('keeps the profit model when inference shows one it does not offer', () => {
    crossTabParams(
      'profit',
      'inference',
      new URLSearchParams({ g_model: 'GLM-5.2', c_ivtarget: '30' }),
    );
    const live = inferenceLive();
    live.set('g_model', 'Not-A-Profit-Model');
    const params = crossTabParams('inference', 'profit', live);
    expect(params.get('g_model')).toBe('GLM-5.2');
    expect(params.get('c_ivtarget')).toBe('30');
  });

  it('restores the full inference view on return when nothing was picked on profit', () => {
    crossTabParams('inference', 'profit', inferenceLive());
    const back = crossTabParams('profit', 'inference', new URLSearchParams({ g_model: 'Kimi-K3' }));
    expect(Object.fromEntries(back)).toEqual(Object.fromEntries(inferenceLive()));
  });

  it('applies picks made on the profit estimator when returning to inference', () => {
    const live = inferenceLive();
    live.set('i_best', '1');
    crossTabParams('inference', 'profit', live);
    recordProfitPick('i_prec', 'fp4');
    recordProfitPick('i_active', 'b200_sglang');
    const back = crossTabParams('profit', 'inference', new URLSearchParams());
    expect(back.get('i_prec')).toBe('fp4');
    expect(back.get('i_active')).toBe('b200_sglang');
    expect(back.has('i_best')).toBe(false);
    expect(back.get('i_seq')).toBe('agentic-traces');
  });

  it('drops inference hardware when the profit estimator picked another model', () => {
    const live = inferenceLive();
    live.set('i_best', '0');
    crossTabParams('inference', 'profit', live);
    recordProfitPick('i_active', 'b200_sglang');
    recordProfitPick('g_model', 'Kimi-K3');
    const back = crossTabParams('profit', 'inference', new URLSearchParams());
    expect(back.get('g_model')).toBe('Kimi-K3');
    expect(back.has('i_active')).toBe(false);
    expect(back.has('i_best')).toBe(false);
  });

  it('asks for the default lines after the reader reset the legend on the profit estimator', () => {
    crossTabParams('inference', 'profit', inferenceLive());
    recordProfitPick('i_active', '');
    const back = crossTabParams('profit', 'inference', new URLSearchParams());
    expect(back.get('i_active')).toBe('');
  });

  it('keeps the profit hardware when inference shows a model the profit estimator lacks', () => {
    setProfitHardwareSeed({ model: 'MiniMax-M3', keys: ['b300_trt'] });
    const llama = new URLSearchParams({
      g_model: 'Llama-3.3-70B-Instruct-FP8',
      i_active: 'h100_vllm',
    });
    crossTabParams('inference', 'profit', llama);
    expect(getProfitHardwareSeed()).toEqual({ model: 'MiniMax-M3', keys: ['b300_trt'] });
  });

  it('takes the profit model back to inference when the reader picked hardware on it', () => {
    crossTabParams(
      'inference',
      'profit',
      new URLSearchParams({ g_model: 'Llama-3.3-70B-Instruct-FP8' }),
    );
    recordProfitPick('i_active', 'b300_trt');
    const back = crossTabParams(
      'profit',
      'inference',
      new URLSearchParams({ g_model: 'MiniMax-M3', i_prec: 'fp8' }),
    );
    expect(back.get('g_model')).toBe('MiniMax-M3');
    expect(back.get('i_prec')).toBe('fp8');
    expect(back.get('i_active')).toBe('b300_trt');
    expect(back.get('i_seq')).toBe('agentic-traces');
  });

  it('returns to the inference model when nothing was picked on another profit model', () => {
    crossTabParams(
      'inference',
      'profit',
      new URLSearchParams({ g_model: 'Llama-3.3-70B-Instruct-FP8' }),
    );
    const back = crossTabParams(
      'profit',
      'inference',
      new URLSearchParams({ g_model: 'MiniMax-M3' }),
    );
    expect(back.get('g_model')).toBe('Llama-3.3-70B-Instruct-FP8');
  });

  it('carries unofficial runs between tabs', () => {
    const live = inferenceLive();
    live.set('unofficialruns', '42');
    expect(crossTabParams('inference', 'profit', live).get('unofficialruns')).toBe('42');
  });

  it('seeds only chips the legend has, for the same model', () => {
    const seed = { model: 'Kimi-K3', keys: ['b200_sglang', 'h100_vllm'] };
    expect(seededHardwareVisibility(seed, 'Kimi-K3', ['b200_sglang', 'mi355x_sglang'])).toEqual(
      new Set(['b200_sglang']),
    );
    expect(seededHardwareVisibility(seed, 'GLM-5.2', ['b200_sglang'])).toBeNull();
    expect(seededHardwareVisibility(seed, 'Kimi-K3', ['mi355x_sglang'])).toBeNull();
    setProfitHardwareSeed({ model: 'Kimi-K3', keys: [] });
    expect(getProfitHardwareSeed()).toBeNull();
  });
});
