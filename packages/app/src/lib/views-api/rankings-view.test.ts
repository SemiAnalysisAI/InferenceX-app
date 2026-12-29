import { describe, expect, it } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';
import { getAllRankingPageEntries } from '@/lib/live-seo/rankings';
import { selectRankingTier, unrankedHardwareLabels } from '@/lib/live-seo/ranking-tier';

import { buildRankingsViewEntries, newestRowDate, rankingsViewCsvRows } from './rankings-view';

let nextId = 1;

function row(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: nextId++,
    hardware: 'b200',
    framework: 'sglang',
    model: 'qwen3.5',
    precision: 'fp8',
    spec_method: 'mtp',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 1,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 1,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    isl: 8192,
    osl: 1024,
    conc: 16,
    offload_mode: 'off',
    image: null,
    metrics: { median_intvty: 50, tput_per_gpu: 1000 },
    date: '2026-07-20',
    run_url: null,
    ...overrides,
  } as BenchmarkRow;
}

function frontier(
  hardware: string,
  totals: [number, number, number, number],
  interactivity: [number, number, number, number] = [30, 50, 75, 100],
): BenchmarkRow[] {
  return interactivity.map((intvty, index) =>
    row({
      hardware,
      conc: index + 1,
      metrics: { median_intvty: intvty, tput_per_gpu: totals[index] },
    }),
  );
}

function entryFor(kind: 'fastest-gpu' | 'cheapest-gpu', slug: string) {
  const entry = getAllRankingPageEntries().find(
    (candidate) => candidate.kind === kind && candidate.model.slug === slug,
  );
  if (!entry) throw new Error(`no ranking entry for ${kind}/${slug}`);
  return entry;
}

const ROWS = [
  ...frontier('b200', [1400, 1000, 700, 500]),
  ...frontier('mi355x', [1100, 800, 500, 300]),
];

describe('buildRankingsViewEntries', () => {
  it('pins a single entry when a scenario is explicit', () => {
    const entries = buildRankingsViewEntries(
      entryFor('fastest-gpu', 'qwen-3-5'),
      ROWS,
      'single_turn_8k1k',
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].scenario).toBe('single_turn_8k1k');
    expect(entries[0].tier).toBe(50);
    expect(entries[0].rows.map((r) => [r.rank, r.hardware, r.value])).toEqual([
      [1, 'b200', 1000],
      [2, 'mi355x', 800],
    ]);
    expect(entries[0].rows[0].unit).toBe('tokens_per_second_per_gpu');
  });

  it('leaves the standard tier when another tier ranks more chips', () => {
    const entries = buildRankingsViewEntries(
      entryFor('fastest-gpu', 'qwen-3-5'),
      [
        ...frontier('b200', [1400, 1000, 700, 500], [80, 100, 105, 110]),
        ...frontier('mi355x', [1100, 800, 500, 300], [90, 100, 105, 110]),
      ],
      'single_turn_8k1k',
    );
    expect(entries[0].tier).toBe(100);
    expect(entries[0].rows.map((r) => [r.rank, r.hardware, r.value])).toEqual([
      [1, 'b200', 1000],
      [2, 'mi355x', 800],
    ]);
  });

  it('ranks at the standard 125 tier, interpolated between runs', () => {
    const entries = buildRankingsViewEntries(
      entryFor('fastest-gpu', 'qwen-3-5'),
      [
        ...frontier('b200', [1400, 1000, 700, 500], [110, 120, 130, 140]),
        ...frontier('mi355x', [1100, 800, 500, 300], [120, 150, 175, 200]),
        ...frontier('b300', [1600, 1200, 900, 600], [60, 80, 100, 130]),
      ],
      'single_turn_8k1k',
    );
    expect(entries[0].tier).toBe(125);
    expect(entries[0].rows.map((r) => r.hardware).toSorted()).toEqual(['b200', 'b300', 'mi355x']);
    for (const ranked of entries[0].rows) expect(ranked.value).toBeGreaterThan(0);
  });

  it('names the chip whose best series starts just above the ranked speed', () => {
    const entries = buildRankingsViewEntries(
      entryFor('fastest-gpu', 'qwen-3-5'),
      [
        ...frontier('b300', [900, 800, 760, 700], [75, 110, 125, 150]),
        ...frontier('gb300', [620, 515, 460, 390], [75, 100, 125, 160]),
        ...frontier('gb300', [1355, 1314, 1267, 1132], [125.5, 135, 160, 216]).map((ranked) => ({
          ...ranked,
          framework: 'dynamo-sglang',
        })),
      ],
      'single_turn_8k1k',
    );
    expect(entries[0].rows.map((r) => [r.rank, r.hardware, r.value, r.framework])).toEqual([
      [1, 'gb300', 1355, 'Dynamo SGLang'],
      [2, 'b300', 760, 'SGLang'],
    ]);
  });

  it('follows the curated overview scenarios when no scenario is given', () => {
    const entries = buildRankingsViewEntries(
      entryFor('cheapest-gpu', 'kimi-k3'),
      ROWS.map((r) => ({ ...r, model: 'kimik3' })),
      null,
    );
    expect(entries.map((entry) => entry.scenario)).toEqual(['agentx']);
  });
});

describe('ranking row metrics and unranked hardware', () => {
  it('reports both metrics whichever one the kind ranks by', () => {
    const [fastest] = buildRankingsViewEntries(
      entryFor('fastest-gpu', 'qwen-3-5'),
      ROWS,
      'single_turn_8k1k',
    );
    const [cheapest] = buildRankingsViewEntries(
      entryFor('cheapest-gpu', 'qwen-3-5'),
      ROWS,
      'single_turn_8k1k',
    );
    for (const ranked of fastest.rows) {
      const other = cheapest.rows.find((candidate) => candidate.hardware === ranked.hardware);
      expect(ranked.throughputPerGpu).toBe(ranked.value);
      expect(ranked.costPerMtok).toBe(other!.value);
      expect(other!.throughputPerGpu).toBe(ranked.value);
    }
  });

  it('lists the hardware the page calls unranked at the tier', () => {
    const rows = [...ROWS, ...frontier('b300', [1600, 1200, 900, 600], [10, 15, 20, 25])];
    const entry = entryFor('fastest-gpu', 'qwen-3-5');
    const [view] = buildRankingsViewEntries(entry, rows, 'single_turn_8k1k');
    expect(view.unranked).toEqual(['B300']);
    expect(view.unranked).toEqual(
      unrankedHardwareLabels(selectRankingTier(entry.model.model, rows, 'single_turn_8k1k')),
    );
    expect(view.rows.map((ranked) => ranked.hardware)).not.toContain('b300');
  });

  it('names lone measured hardware when no tier can rank anything', () => {
    const [view] = buildRankingsViewEntries(
      entryFor('fastest-gpu', 'qwen-3-5'),
      frontier('b200', [1400, 1000, 700, 500]),
      'single_turn_8k1k',
    );
    expect(view.rows).toEqual([]);
    expect(view.unranked).toEqual(['B200']);
  });
});

describe('newestRowDate', () => {
  it('keeps the running max across batches', () => {
    expect(newestRowDate([row({ date: '2026-07-01' })], null)).toBe('2026-07-01');
    expect(newestRowDate([row({ date: '2026-06-01' })], '2026-07-01')).toBe('2026-07-01');
    expect(newestRowDate([], null)).toBeNull();
  });
});

describe('rankingsViewCsvRows', () => {
  it('flattens entries to one row per ranked hardware', () => {
    const entries = buildRankingsViewEntries(
      entryFor('cheapest-gpu', 'qwen-3-5'),
      ROWS,
      'single_turn_8k1k',
    );
    const csvRows = rankingsViewCsvRows('cheapest-gpu', entries);
    expect(csvRows).toHaveLength(2);
    expect(csvRows[0]).toMatchObject({
      kind: 'cheapest-gpu',
      model_slug: 'qwen-3-5',
      scenario: 'single_turn_8k1k',
      tier: 50,
      rank: 1,
      unit: 'usd_per_million_tokens',
    });
  });
});
