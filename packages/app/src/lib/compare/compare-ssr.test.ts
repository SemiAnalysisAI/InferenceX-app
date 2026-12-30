import { describe, expect, it } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import type { BenchmarkRow } from '@/lib/api/api';
import type { InterpolatedResult } from '@/components/calculator/types';
import { CompareInterpolatedTable } from '@/components/compare/compare-interpolated-table';

import { META_DESCRIPTION_MAX } from '@/lib/seo/meta-text';

import { COMPARE_MODEL_SLUGS } from './compare-slug';
import {
  compareMetaDescription,
  computeCompareImageRows,
  computeCompareTableData,
  compareTableNarrative,
  type SsrInterpolatedRow,
} from './compare-ssr';
import {
  buildJsonLdZh,
  compareMetaDescriptionZh,
  compareTableNarrativeZh,
  formatModelListZh,
} from './compare-ssr-zh';

let nextStubId = 1;

describe('Chinese compare formatting', () => {
  it('formats model lists with Chinese delimiters', () => {
    const models = COMPARE_MODEL_SLUGS.slice(0, 3);
    expect(formatModelListZh(models)).toBe(models.map((model) => model.label).join('、'));
  });
});

function stubRow(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: nextStubId++,
    hardware: 'h200',
    framework: 'sglang',
    model: 'dsr1',
    precision: 'fp8',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    offload_mode: 'off',
    isl: 1024,
    osl: 1024,
    conc: 128,
    image: null,
    metrics: { tput_per_gpu: 100, median_intvty: 30 },
    date: '2026-03-01',
    run_url: null,
    ...overrides,
  };
}

function pairRows(): BenchmarkRow[] {
  return [
    stubRow({ hardware: 'h200', conc: 16, metrics: { tput_per_gpu: 800, median_intvty: 10 } }),
    stubRow({ hardware: 'h200', conc: 32, metrics: { tput_per_gpu: 600, median_intvty: 20 } }),
    stubRow({ hardware: 'h200', conc: 64, metrics: { tput_per_gpu: 400, median_intvty: 30 } }),
    stubRow({ hardware: 'h200', conc: 128, metrics: { tput_per_gpu: 200, median_intvty: 40 } }),
    stubRow({ hardware: 'b200', conc: 16, metrics: { tput_per_gpu: 900, median_intvty: 10 } }),
    stubRow({ hardware: 'b200', conc: 32, metrics: { tput_per_gpu: 700, median_intvty: 20 } }),
    stubRow({ hardware: 'b200', conc: 64, metrics: { tput_per_gpu: 500, median_intvty: 30 } }),
    stubRow({ hardware: 'b200', conc: 128, metrics: { tput_per_gpu: 250, median_intvty: 40 } }),
  ];
}

function agenticPairRows(): BenchmarkRow[] {
  return [
    stubRow({
      hardware: 'h200',
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
      conc: 16,
      metrics: { tput_per_gpu: 800, p90_itl: 0.1 },
    }),
    stubRow({
      hardware: 'h200',
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
      conc: 32,
      metrics: { tput_per_gpu: 600, p90_itl: 0.05 },
    }),
    stubRow({
      hardware: 'b200',
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
      conc: 16,
      metrics: { tput_per_gpu: 900, p90_itl: 0.1 },
    }),
    stubRow({
      hardware: 'b200',
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
      conc: 32,
      metrics: { tput_per_gpu: 700, p90_itl: 0.05 },
    }),
  ];
}

describe('computeCompareTableData', () => {
  it('builds AgentX comparison rows from p90 full-response interactivity', () => {
    const result = computeCompareTableData(
      agenticPairRows(),
      'h200',
      'b200',
      'agentic-traces',
      'fp8',
    );

    expect(result.interactivityRange).toEqual({ min: 10, max: 20 });
    expect(result.defaultTargets).toEqual([13, 15, 18]);
    expect(result.ssrRows).toHaveLength(3);
    expect(result.ssrRows.every((row) => row.a !== null && row.b !== null)).toBe(true);
  });
});

describe('computeCompareImageRows', () => {
  const range = { min: 10, max: 40 };

  it('returns 17 evenly-spaced samples when no includeTargets are passed', () => {
    const rows = computeCompareImageRows(pairRows(), 'h200', 'b200', '1k/1k', 'fp8', range);
    expect(rows.length).toBe(17);
    expect(rows.at(0)?.target).toBe(10);
    expect(rows.at(-1)?.target).toBe(40);
  });

  it('inserts includeTargets as exact samples without dropping the even grid', () => {
    const rows = computeCompareImageRows(
      pairRows(),
      'h200',
      'b200',
      '1k/1k',
      'fp8',
      range,
      [17, 25, 33],
    );
    const targets = rows.map((r) => r.target);
    expect(targets).toContain(17);
    expect(targets).toContain(25);
    expect(targets).toContain(33);
    expect(targets).toContain(10);
    expect(targets).toContain(40);
    for (let i = 1; i < targets.length; i++) {
      expect(targets[i]).toBeGreaterThan(targets[i - 1]);
    }
  });

  it('drops includeTargets that fall outside the interactivity range', () => {
    const rows = computeCompareImageRows(
      pairRows(),
      'h200',
      'b200',
      '1k/1k',
      'fp8',
      range,
      [-5, 9, 41, 1000],
    );
    const targets = rows.map((r) => r.target);
    expect(targets).not.toContain(-5);
    expect(targets).not.toContain(9);
    expect(targets).not.toContain(41);
    expect(targets).not.toContain(1000);
    expect(rows.length).toBe(17);
  });

  it('ends the curve of a chip at its top speed', () => {
    const rows = computeCompareImageRows(
      [
        ...pairRows(),
        stubRow({ hardware: 'b200', conc: 256, metrics: { tput_per_gpu: 90, median_intvty: 90 } }),
      ],
      'h200',
      'b200',
      '1k/1k',
      'fp8',
      { min: 10, max: 90 },
    );
    expect(rows.findLast((row) => row.a !== null)?.target).toBe(40);
    expect(rows.every((row) => row.b !== null)).toBe(true);
  });

  it('dedupes includeTargets that already coincide with an even-grid sample', () => {
    const rows = computeCompareImageRows(
      pairRows(),
      'h200',
      'b200',
      '1k/1k',
      'fp8',
      range,
      [10, 40],
    );
    expect(rows.length).toBe(17);
    expect(rows.filter((r) => r.target === 10).length).toBe(1);
    expect(rows.filter((r) => r.target === 40).length).toBe(1);
  });

  it('returns an empty array when the interactivity range is degenerate', () => {
    expect(
      computeCompareImageRows(
        pairRows(),
        'h200',
        'b200',
        '1k/1k',
        'fp8',
        { min: 20, max: 20 },
        [20],
      ),
    ).toEqual([]);
  });
});

const zeroCost = /\$0\.0+(?!\d*[1-9])/;

describe('a chip with no published rate', () => {
  const rows = pairRows().map((row) =>
    row.hardware === 'h200' ? { ...row, hardware: '950pr' as const } : row,
  );
  const table = computeCompareTableData(rows, 'b200', '950pr', '1k/1k', 'fp8');
  const alone = table.ssrRows.map((row) => ({ ...row, a: null }));
  const narrate = (
    narrative: typeof compareTableNarrative,
    variant: 'full' | 'per-dollar',
    ssrRows: typeof table.ssrRows,
  ) => narrative(variant, 'DeepSeek R1', 'B200', 'Ascend 950PR', ssrRows, table.interactivityRange);

  it('never prints a zero cost in the summary', () => {
    expect(table.ssrRows.every((row) => row.b?.cost === 0)).toBe(true);
    for (const narrative of [compareTableNarrative, compareTableNarrativeZh]) {
      for (const variant of ['full', 'per-dollar'] as const) {
        const paragraphs = narrate(narrative, variant, table.ssrRows);
        expect(paragraphs).toHaveLength(table.ssrRows.length);
        for (const paragraph of paragraphs) {
          expect(paragraph).toContain('N/A');
          expect(paragraph).not.toMatch(zeroCost);
        }
      }
      // With no cost on either side there is nothing to say about cost.
      expect(narrate(narrative, 'per-dollar', alone)).toEqual([]);
    }
  });
});

describe('a chip with no total throughput', () => {
  // Output-only sources, like the July Vera Rubin rows, publish output throughput and no total.
  const rows = [
    ...pairRows().filter((row) => row.hardware === 'b200'),
    ...[10, 20, 30, 40].map((intvty, i) =>
      stubRow({
        hardware: 'vr200',
        framework: 'rubin-july',
        conc: 50 * (i + 1),
        metrics: { output_tput_per_gpu: 4000 - intvty * 50, median_intvty: intvty },
      }),
    ),
  ];
  const table = computeCompareTableData(rows, 'b200', 'vr200', '1k/1k', 'fp8');
  const missing =
    /hasn't been benchmarked|no Vera Rubin NVL72 (?:benchmark )?data|Vera Rubin NVL72 is unmeasured/i;
  const missingZh = /暂无基准测试数据|暂无数据|尚未测试|尚未在该运行点进行基准测试/;

  it('leaves that chip empty instead of interpolating zeros', () => {
    expect(table.defaultTargets).toHaveLength(3);
    expect(table.ssrRows.every((row) => row.a !== null && row.b === null)).toBe(true);
  });

  it('renders that chip as dashes in the table', () => {
    const html = renderToStaticMarkup(
      createElement(CompareInterpolatedTable, {
        model: 'DeepSeek-R1-0528',
        aLabel: 'B200',
        bLabel: 'Vera Rubin NVL72',
        ssrRows: table.ssrRows,
        defaultTargets: table.defaultTargets,
        interactivityRange: table.interactivityRange,
        gpuDataPointsA: [],
        gpuDataPointsB: [],
      }),
    );
    const cells = [...html.matchAll(/Vera Rubin NVL72<\/span><span[^>]*>(?<cell>[^<]*)</g)].map(
      (match) => match.groups?.cell,
    );
    expect(cells).toHaveLength(5 * 3);
    expect(cells.every((cell) => cell === '—')).toBe(true);
  });

  it('says the chip has no data in the summary', () => {
    for (const variant of ['full', 'per-dollar'] as const) {
      const en = compareTableNarrative(
        variant,
        'DeepSeek R1',
        'B200',
        'Vera Rubin NVL72',
        table.ssrRows,
        table.interactivityRange,
      );
      expect(en).toHaveLength(3);
      for (const paragraph of en) {
        expect(paragraph).toMatch(missing);
        expect(paragraph).not.toMatch(zeroCost);
      }
      const zh = compareTableNarrativeZh(
        variant,
        'DeepSeek R1',
        'B200',
        'Vera Rubin NVL72',
        table.ssrRows,
        table.interactivityRange,
      );
      expect(zh).toHaveLength(3);
      for (const paragraph of zh) {
        expect(paragraph).toMatch(missingZh);
        expect(paragraph).not.toMatch(zeroCost);
      }
    }
  });

  it('draws no line for that chip in the share image', () => {
    const imageRows = computeCompareImageRows(
      rows,
      'b200',
      'vr200',
      '1k/1k',
      'fp8',
      table.interactivityRange,
    );
    expect(imageRows.length).toBeGreaterThan(0);
    expect(imageRows.every((row) => row.b === null)).toBe(true);
  });

  it('skips rows that are missing interactivity', () => {
    const noInteractivity = stubRow({ hardware: 'vr200', metrics: { tput_per_gpu: 900 } });
    const result = computeCompareTableData(
      [...pairRows(), noInteractivity].filter((row) => row.hardware !== 'h200'),
      'b200',
      'vr200',
      '1k/1k',
      'fp8',
    );
    expect(result.ssrRows.every((row) => row.b === null)).toBe(true);
  });
});

const GLM = COMPARE_MODEL_SLUGS.find((m) => m.slug === 'glm-5-1')!;
const DSV4 = COMPARE_MODEL_SLUGS.find((m) => m.slug === 'deepseek-v4')!;

function ir(value: number, cost: number): InterpolatedResult {
  return {
    hwKey: 'x',
    resultKey: 'x',
    value,
    outputTputValue: value,
    inputTputValue: 0,
    cost,
    costInput: 0,
    costOutput: cost,
    tpPerMw: 0,
    inputTpPerMw: 0,
    outputTpPerMw: 0,
    concurrency: 0,
    nearestPoints: [],
  };
}

function makeSsrRows(
  triples: [number, InterpolatedResult | null, InterpolatedResult | null][],
): SsrInterpolatedRow[] {
  return triples.map(([target, a, b]) => ({ target, a, b }));
}

describe('compare table narrative fallbacks', () => {
  it('states unavailable comparisons once in both locales', () => {
    const rows = makeSsrRows([[40, ir(0, 0), ir(0, 0)]]);
    const range = { min: 20, max: 60 };

    const en = compareTableNarrative('full', 'Model 3', 'A', 'B', rows, range)[0];
    expect(en).toContain('Comparable data is unavailable at this point.');
    expect(en).not.toContain('at this point at this point');

    const zh = compareTableNarrativeZh('full', 'Model 3', 'A', 'B', rows, range)[0];
    expect(zh).toContain('缺少可比较的有效数据。');
  });

  it('states the cheaper side as a share of the pricier cost, never above 100%', () => {
    const rows = makeSsrRows([[40, ir(100, 0.033), ir(60, 0.057)]]);
    const range = { min: 20, max: 60 };
    const en = compareTableNarrative('full', 'Model 3', 'A', 'B', rows, range).join(' ');
    expect(en).toContain('A is 42% cheaper per token');
    const zh = compareTableNarrativeZh('full', 'Model 3', 'A', 'B', rows, range).join(' ');
    expect(zh).toContain('A 的每 token 成本低 42%');
  });

  it('never rounds a nonzero cost up to 100% cheaper', () => {
    const rows = makeSsrRows([[40, ir(100, 0.097), ir(60, 20)]]);
    const range = { min: 20, max: 60 };
    const en = compareTableNarrative('full', 'Model 3', 'A', 'B', rows, range).join(' ');
    expect(en).toContain('A is 99.5% cheaper per token');
    expect(en).not.toContain('100% cheaper');
  });

  it('states very large gaps as a multiple instead of a five-digit percentage', () => {
    const rows = makeSsrRows([[40, ir(2100, 0.1), ir(10, 21)]]);
    const range = { min: 20, max: 60 };
    const en = compareTableNarrative('full', 'Model 3', 'A', 'B', rows, range).join(' ');
    expect(en).toContain('A delivers 210× the tok/s/chip');
    expect(en).not.toMatch(/\d{4,}%/);
    const zh = compareTableNarrativeZh('full', 'Model 3', 'A', 'B', rows, range).join(' ');
    expect(zh).toContain('A 的单芯片吞吐量为对方的 210 倍');
  });
});

describe('compareMetaDescription', () => {
  it('leads with the throughput + cost stat when both dimensions differ', () => {
    const ssr = makeSsrRows([
      [20, ir(60, 2), ir(50, 1.7)],
      [40, ir(134, 1.12), ir(100, 1)],
      [60, ir(200, 0.9), ir(160, 0.85)],
    ]);
    const desc = compareMetaDescription(GLM, 'b200', 'b300', ssr);
    expect(desc).toBe(
      'B200 delivers 34% more tok/s/chip than B300 on GLM-5; B300 is 12% more cost-efficient than B200. Verified open-source InferenceX benchmarks.',
    );
    expect(desc.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX.en);
    expect(desc.startsWith('B200 delivers 34% more tok/s/chip than B300 on GLM-5')).toBe(true);
  });

  it('emits only the throughput clause when cost is within 1% (tied)', () => {
    const ssr = makeSsrRows([[40, ir(134, 1), ir(100, 1)]]);
    const desc = compareMetaDescription(GLM, 'b200', 'b300', ssr);
    expect(desc.includes('34% more tok/s/chip')).toBe(true);
    expect(desc.includes('cheaper per token')).toBe(false);
    expect(desc.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX.en);
  });

  it('emits only the cost clause (with "than") when throughput is tied', () => {
    const ssr = makeSsrRows([[40, ir(100, 1.5), ir(100, 1)]]);
    const desc = compareMetaDescription(GLM, 'b200', 'b300', ssr);
    expect(desc).toContain('B300 is 50% more cost-efficient than B200 on GLM-5');
    expect(desc.includes('more tok/s/chip')).toBe(false);
    expect(desc.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX.en);
  });

  it('falls back to boilerplate when there is no comparable data', () => {
    const empty = compareMetaDescription(GLM, 'b200', 'b300', []);
    expect(empty.startsWith('B200 vs B300 inference benchmark on GLM-5')).toBe(true);
    expect(empty.includes('tok/s/chip')).toBe(false);
    expect(empty.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX.en);

    const oneSided = compareMetaDescription(
      GLM,
      'b200',
      'b300',
      makeSsrRows([[40, ir(100, 1), null]]),
    );
    expect(oneSided.startsWith('B200 vs B300 inference benchmark on GLM-5')).toBe(true);
  });

  it('falls back when both dimensions are within 1%', () => {
    const ssr = makeSsrRows([[40, ir(100, 1), ir(100, 1)]]);
    const desc = compareMetaDescription(GLM, 'b200', 'b300', ssr);
    expect(desc.startsWith('B200 vs B300 inference benchmark on GLM-5')).toBe(true);
  });

  it('prefers the middle (default) target row', () => {
    const ssr = makeSsrRows([
      [20, null, null],
      [40, ir(134, 1.12), ir(100, 1)],
      [60, null, null],
    ]);
    const desc = compareMetaDescription(GLM, 'b200', 'b300', ssr);
    expect(desc.includes('34% more tok/s/chip')).toBe(true);
  });

  it('falls back to an outer usable row when the middle target is degenerate', () => {
    const ssr = makeSsrRows([
      [20, ir(134, 1.12), ir(100, 1)],
      [40, null, null],
      [60, null, null],
    ]);
    const desc = compareMetaDescription(GLM, 'b200', 'b300', ssr);
    expect(desc.includes('34% more tok/s/chip')).toBe(true);
  });

  it('stays ≤155 chars even with long GPU labels, model name, and huge ratios', () => {
    const ssr = makeSsrRows([[40, ir(9999, 99.9), ir(10, 0.5)]]);
    const desc = compareMetaDescription(DSV4, 'gb200', 'gb300', ssr);
    expect(desc.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX.en);
    expect(desc.includes('tok/s/chip') || desc.includes('cheaper per token')).toBe(true);
  });
});

describe('compareMetaDescriptionZh — structural 1:1 port', () => {
  const ssr = makeSsrRows([
    [20, ir(60, 2), ir(50, 1.7)],
    [40, ir(134, 1.12), ir(100, 1)],
    [60, ir(200, 0.9), ir(160, 0.85)],
  ]);

  it('surfaces the same numbers, model name, and GPU labels as the English version', () => {
    const zh = compareMetaDescriptionZh(GLM, 'b200', 'b300', ssr);
    expect(zh).toContain('GLM-5');
    expect(zh).toContain('B200');
    expect(zh).toContain('B300');
    expect(zh).toContain('34%');
    expect(zh).toContain('12%');
    expect(zh).toContain('单芯片吞吐量');
    expect(zh).toContain('成本效率');
    expect(zh.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX.zh);
  });

  it('is stat-led exactly when the English version is (and boilerplate otherwise)', () => {
    const en = compareMetaDescription(GLM, 'b200', 'b300', ssr);
    const zh = compareMetaDescriptionZh(GLM, 'b200', 'b300', ssr);
    expect(en.includes('34%')).toBe(true);
    expect(zh.includes('34%')).toBe(true);

    const enFb = compareMetaDescription(GLM, 'b200', 'b300', []);
    const zhFb = compareMetaDescriptionZh(GLM, 'b200', 'b300', []);
    expect(enFb.includes('inference benchmark')).toBe(true);
    expect(zhFb.includes('推理基准测试')).toBe(true);
    expect(zhFb.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX.zh);
  });

  it('stays ≤120 chars with long labels + huge ratios', () => {
    const big = makeSsrRows([[40, ir(9999, 99.9), ir(10, 0.5)]]);
    expect(compareMetaDescriptionZh(DSV4, 'gb200', 'gb300', big).length).toBeLessThanOrEqual(
      META_DESCRIPTION_MAX.zh,
    );
  });
});

describe('Chinese compare JSON-LD', () => {
  it('uses localized human-readable property names', () => {
    const summary = {
      hardware: 'b200',
      configCount: 1,
      bestThroughputPerGpu: 100,
      bestMedianTtft: 0.2,
      bestMedianTpot: 0.01,
    };
    const jsonLd = buildJsonLdZh(
      'full',
      GLM,
      'b200',
      'b300',
      'https://inferencex.ai/zh/compare/example',
      summary,
      { ...summary, hardware: 'b300' },
      makeSsrRows([[40, ir(134, 1.12), ir(100, 1)]]),
    );
    const serialized = JSON.stringify(jsonLd);

    for (const name of [
      '类别',
      '厂商',
      '架构',
      '最高单芯片吞吐量（tok/s）',
      '最低 TTFT 中位数（s）',
      '最低 TPOT 中位数（s）',
      '基准测试配置数',
      '模型',
      '目标交互性（tok/s/user）',
    ]) {
      expect(serialized).toContain(`"name":"${name}"`);
    }
    for (const name of [
      'Category',
      'Vendor',
      'Architecture',
      'Best Throughput per Chip (tok/s)',
      'Best Median TTFT (s)',
      'Best Median TPOT (s)',
      'Benchmark Configurations',
      'Model',
      'Target Interactivity (tok/s/user)',
    ]) {
      expect(serialized).not.toContain(`"name":"${name}"`);
    }
  });
});
