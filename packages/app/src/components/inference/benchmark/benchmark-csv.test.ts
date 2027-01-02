import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '../types';
import { benchmarkCsv } from './benchmark-csv';
import { compareAt, type Reading } from './benchmark-data';

const target = {
  model: 'DeepSeek-V4.1-Flash',
  date: '2026-12-23',
  metric: 'y_tokensPerDollarH',
  tcoBasis: 'external',
  memoryBasis: 'provisioned',
  speed: 350,
  bestPerSku: true,
  selectedRunId: '38010010011',
  selectedPrecisions: ['fp4'],
  quickFilters: { vendors: [], frameworks: [], deployment: [], spec: [], power: [] },
};

function read(gpu: string, value: number, framework = 'dynamo-sglang'): Reading {
  return {
    source: 'official',
    runIndex: null,
    name: gpu.toUpperCase(),
    gpu,
    framework,
    hwKey: `${gpu}_${framework}`,
    label: framework,
    precision: 'fp4',
    preview: false,
    points: [],
    date: target.date,
    value,
  };
}
const subject = read('b300', 136352226.01);
const baseline = read('b200', 156554344.02);
function point(row: Reading, x: number, actualDate: string): InferenceData {
  const metric = { y: row.value, roof: false };
  return {
    x,
    y: row.value,
    hwKey: row.hwKey,
    date: row.date,
    actualDate,
    precision: row.precision,
    tp: 4,
    conc: 32,
    tpPerGpu: metric,
    tpPerMw: metric,
    costh: metric,
    costr: metric,
    costhi: metric,
    costri: metric,
  };
}

function dataLines(csv: string) {
  return csv.split('\n').filter((line) => !line.startsWith('#'));
}

function exportPair(ranked: Reading[]) {
  const comparison = compareAt(ranked, { subject: 'b300', baseline: 'b200' });
  const csv = benchmarkCsv({ ...target, curves: ranked, ranked, comparison });
  return dataLines(csv)
    .slice(1)
    .map((line) => line.split(','));
}
describe('accelerator benchmark CSV', () => {
  it('localizes explanatory notes without changing the exported schema or measurements', () => {
    const options = {
      ...target,
      quickFilters: { ...target.quickFilters, vendors: ['NVIDIA'] },
      curves: [subject, baseline],
      ranked: [subject, baseline],
      comparison: null,
    };
    const zh = benchmarkCsv({ ...options, locale: 'zh' });
    expect(zh).toContain('整条曲线');
    expect(benchmarkCsv(options)).toContain('preview and baseline_preview flag the entire curve');
    expect(zh).toContain('所选精度：fp4');
    expect(zh).toContain('筛选条件 vendors：NVIDIA');
    expect(zh).not.toContain('Each accelerator contributes');
    expect(dataLines(zh)).toEqual(dataLines(benchmarkCsv(options)));
  });

  it('retains the ranking scope, source, precision, preview and unrounded reading', () => {
    const source = 'https://github.com/org/repo/actions/runs/42';
    const overlay = { ...subject, source, runIndex: 0, date: '2026-12-21~r42' };
    const csv = benchmarkCsv({
      ...target,
      memoryBasis: 'by-use',
      curves: [overlay],
      ranked: [overlay],
      comparison: null,
    });
    expect(csv).toContain('Licensed under Apache License');
    expect(csv).toContain(
      `DeepSeek-V4.1-Flash,2026-12-21,agentic-traces,${source},350,y_tokensPerDollarH,external,by-use,best_visible_at_speed,b300,b300_dynamo-sglang,fp4,136352226.01,false,`,
    );
    expect(csv).not.toContain(target.selectedRunId);
  });
  it('leaves the snapshot date blank for an unofficial run spanning multiple dates', () => {
    const curves = [subject, baseline].map((reading, i) => ({
      ...reading,
      source: 'unofficial',
      runIndex: 0,
      date: i ? '2026-12-20' : '2026-12-21',
    }));
    const csv = benchmarkCsv({ ...target, curves, ranked: curves, comparison: null });
    expect(csv.match(/DeepSeek-V4.1-Flash,,agentic-traces,unofficial,/gu)).toHaveLength(2);
    expect(csv).toContain('2026-12-20');
    expect(csv).toContain('2026-12-21');
  });
  it('exports one row per accelerator pair, including the signed fraction', () => {
    const lines = exportPair([subject, baseline]);
    expect(lines).toHaveLength(1);
    expect(lines[0].slice(14, 20)).toEqual([
      'b200',
      baseline.hwKey,
      'fp4',
      String(baseline.value),
      'false',
      String(subject.value / baseline.value - 1),
    ]);
  });
  it('exports only the winning configuration of each accelerator when the software differs', () => {
    const lines = exportPair([read('b300', 200000000, 'vllm'), subject, baseline]);
    expect(lines).toHaveLength(1);
    expect(lines[0].slice(8, 12)).toEqual(['best_visible_at_speed', 'b300', 'b300_vllm', 'fp4']);
    expect(lines[0].slice(14, 17)).toEqual(['b200', baseline.hwKey, 'fp4']);
    expect(Number(lines[0][19])).toBe(200000000 / baseline.value - 1);
  });

  it('distinguishes the snapshot and the curve dates from exact and interpolated test dates', () => {
    const a = {
      ...subject,
      preview: true,
      points: [point(subject, 300, '2026-12-20~r123~1of2'), point(subject, 400, '2026-12-23')],
    };
    const b = {
      ...baseline,
      date: '2026-12-21~r456',
      points: [point(baseline, 300, '2026-12-18'), point(baseline, 350, '2026-12-21')],
    };
    const [line] = exportPair([a, b]);
    expect(line[13]).toBe('true');
    expect(line.slice(20)).toEqual([
      'true',
      target.selectedRunId,
      '2026-12-23',
      '2026-12-21',
      '2026-12-20|2026-12-23',
      '2026-12-21',
    ]);
  });

  it('records the actual chart scope even when a visible curve has no reading at this speed', () => {
    const csv = benchmarkCsv({
      ...target,
      bestPerSku: false,
      selectedPrecisions: ['fp4', 'fp8'],
      quickFilters: { ...target.quickFilters, vendors: ['NVIDIA'] },
      curves: [subject, baseline, { ...subject, precision: 'fp8' }],
      ranked: [subject],
      comparison: null,
    });
    expect(csv).toContain('# Selected precisions: fp4|fp8');
    expect(csv).toContain('# Filter vendors: NVIDIA');
    expect(csv).not.toContain('# Filter frameworks');
    expect(csv).toContain('# Visible hardware keys: b200_dynamo-sglang|b300_dynamo-sglang\n');
    const [header, row] = dataLines(csv);
    expect(row.split(',')[header.split(',').indexOf('best_per_sku')]).toBe('false');
    expect(row).not.toContain('b200');
  });

  it('only describes mixed hardware used by an exported reading at the target speed', () => {
    const mixed = read('sn50', 125000000);
    mixed.points = [
      {
        ...point(mixed, 300, target.date),
        disagg: true,
        num_prefill_gpu: 192,
        num_decode_gpu: 128,
        prefill_hw: 'b200',
        decode_hw: 'sn50',
      },
      point(mixed, 400, target.date),
    ];
    const ranked = [subject, baseline, mixed];
    const options = { ...target, curves: ranked, ranked, comparison: null };
    const note = 'B200 for prefill and SN50 for decoding';
    expect(benchmarkCsv(options)).toContain(note);
    expect(benchmarkCsv({ ...options, speed: 400 })).not.toContain(note);
    const comparison = compareAt(ranked, { subject: 'b300', baseline: 'b200' });
    expect(benchmarkCsv({ ...options, comparison })).not.toContain(note);
  });

  it('includes the accuracy warning only for an exported configuration with an affected run', () => {
    const affected = read('mi355x', 128000000, 'mori-sglang_mtp');
    affected.points = [
      {
        ...point(affected, 350, '2026-06-03'),
        run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/23052579053',
      },
    ];
    const options = {
      ...target,
      model: 'DeepSeek-R1-0528',
      comparison: null,
      curves: [subject, affected],
    };
    const issue = 'https://github.com/sgl-project/sglang/issues/27194';
    const zh = benchmarkCsv({ ...options, ranked: [affected], locale: 'zh' });
    expect(zh).toContain('准确性问题');
    expect(zh).toContain(issue);
    expect(benchmarkCsv({ ...options, ranked: [affected] })).toContain(issue);
    expect(benchmarkCsv({ ...options, ranked: [subject] })).not.toContain(issue);
  });
});
