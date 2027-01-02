import { describe, expect, it } from 'bun:test';
import { Model } from '@/lib/catalog/data-mappings';
import { benchmarkWarnings, isNonstandardPreview } from './benchmark-warnings';

const sn50 = {
  name: 'SN50',
  hwKey: 'sn50_vllm',
  precision: 'fp4',
  preview: true,
  source: 'official',
  points: [{ x: 300, y: 100 }],
};
const affected = {
  ...sn50,
  name: 'MI355X',
  hwKey: 'mi355x_mori-sglang_mtp',
  preview: false,
  points: [
    { x: 300, y: 100 },
    {
      x: 400,
      y: 80,
      run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/23052579053',
    },
  ],
};

describe('benchmark accuracy warnings', () => {
  it('retains one non-standard precision warning for SN50, including mixed deployments', () => {
    const mixed = {
      ...sn50,
      points: [{ x: 350, y: 90, prefill_hw: 'b200', decode_hw: 'sn50' }],
    };
    const model = Model.DeepSeek_V4_1_Flash;
    const en = benchmarkWarnings([mixed, sn50], model, 'en');
    expect(en).toHaveLength(1);
    expect(en[0].text).toContain('SN50');
    expect(en[0].text).toContain('may have numerical accuracy issues');
    expect(benchmarkWarnings([mixed], model, 'zh')[0].text).toContain('数值准确性可能存在问题');
  });

  it('names both roles once for the selected measurements and keeps accuracy notices separate', () => {
    const model = Model.DeepSeek_V4_1_Flash;
    const mixed = {
      disagg: true,
      prefill_hw: 'b200',
      decode_hw: 'sn50',
      num_prefill_gpu: 192,
      num_decode_gpu: 128,
    };
    const row = {
      ...sn50,
      points: [
        { x: 300, y: 120, ...mixed },
        { x: 350, y: 100, ...mixed },
        { x: 400, y: 80 },
      ],
    };
    const en = benchmarkWarnings([row], model, 'en', 325);
    expect(en).toHaveLength(2);
    expect(en[0].text).toContain('numerical accuracy');
    expect(en[1].text).toContain('B200 for prefill and SN50 for decoding');
    expect(benchmarkWarnings([row], model, 'en', 375)).toEqual(en);
    for (const speed of [undefined, 299, 400, 401]) {
      expect(benchmarkWarnings([row], model, 'en', speed)).toEqual([en[0]]);
    }
    const overlay = { ...row, source: 'unofficial' };
    expect(benchmarkWarnings([overlay], model, 'zh', 350)).toEqual([
      { text: '其中一组测试由 B200 负责预填充，SN50 负责解码。' },
    ]);
  });

  it('does not apply the non-standard notice to other previews or unofficial runs', () => {
    const ordinary = { ...sn50, hwKey: 'trn3_vllm', name: 'Trainium3' };
    expect(isNonstandardPreview(ordinary)).toBe(false);
    expect(
      benchmarkWarnings([ordinary, { ...sn50, source: 'unofficial' }], Model.DeepSeek_R1, 'en'),
    ).toEqual([]);
  });

  it('preserves the issue link for a matching run on a stitched curve in both locales', () => {
    const [en] = benchmarkWarnings([affected], Model.DeepSeek_R1, 'en');
    expect(en.text).toContain('MI355X');
    expect(en.href).toBe('https://github.com/sgl-project/sglang/issues/27194');
    expect(en.ref).toBe('sgl-project/sglang#27194');
    const [zh] = benchmarkWarnings([affected], Model.DeepSeek_R1, 'zh');
    expect(zh.text).toContain('准确性问题');
    expect(zh.href).toBe(en.href);
  });

  it('scopes known issues to official runs, hardware, precision and model', () => {
    const others = [
      { ...affected, source: 'unofficial' },
      { ...affected, hwKey: 'mi355x_vllm' },
      { ...affected, precision: 'fp8' },
      { ...affected, points: [{ x: 300, y: 100, run_url: '/runs/42' }] },
    ];
    expect(benchmarkWarnings(others, Model.DeepSeek_R1, 'en')).toEqual([]);
    expect(benchmarkWarnings([affected], Model.DeepSeek_V4_1_Flash, 'en')).toEqual([]);
  });
});
