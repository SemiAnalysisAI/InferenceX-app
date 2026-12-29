import { describe, expect, it, vi, mock } from 'bun:test';

mock.module('@/lib/benchmarks/benchmark-data.server', () => ({ getCachedBenchmarks: vi.fn() }));

import type { BenchmarkRow } from '@/lib/api/api';
import { computeCompareTableData } from '@/lib/compare/compare-ssr';

import {
  buildCompareTable,
  buildPrecisionBreakdown,
  buildSpecDecodeBreakdown,
  compareRowsAtTiers,
  compareViewCsvRows,
} from './compare-view';

let nextId = 1;

function stubRow(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: nextId++,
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
  } as BenchmarkRow;
}

function pairRows(precision = 'fp8'): BenchmarkRow[] {
  const rows: BenchmarkRow[] = [];
  const knots: [number, number][] = [
    [16, 40],
    [32, 30],
    [64, 20],
    [128, 10],
  ];
  for (const hardware of ['b200', 'h200']) {
    const scale = hardware === 'b200' ? 1.5 : 1;
    for (const [conc, intvty] of knots) {
      rows.push(
        stubRow({
          hardware,
          precision,
          conc,
          metrics: { tput_per_gpu: conc * 10 * scale, median_intvty: intvty },
        }),
      );
    }
  }
  return rows;
}

const ROWS = pairRows();
const TABLE_DATA = computeCompareTableData(ROWS, 'b200', 'h200', '1k/1k', 'fp8');

describe('buildCompareTable', () => {
  it('picks the higher-throughput side by default and strips nearestPoints', () => {
    const table = buildCompareTable(TABLE_DATA.ssrRows, 'default', 'b200', 'h200');
    expect(table.length).toBeGreaterThan(0);
    for (const row of table) {
      expect(row.basis).toBe('throughputPerGpu');
      expect(row.winner).toBe('b200');
      expect(row.deltaPct).toBeGreaterThan(0);
      expect(row.a).not.toHaveProperty('nearestPoints');
      expect(row.a?.hardware).toBe('b200');
      expect(row.a?.configKey).toBe('b200_sglang');
    }
  });

  it('flips the basis to cost for per-dollar and marks single-sided rows', () => {
    const perDollar = buildCompareTable(TABLE_DATA.ssrRows, 'per-dollar', 'b200', 'h200');
    for (const row of perDollar) {
      expect(row.basis).toBe('costPerMtok');
      expect(row.winner).toBe(
        (row.a?.costPerMtok ?? Infinity) < (row.b?.costPerMtok ?? Infinity) ? 'b200' : 'h200',
      );
    }
    const oneSided = buildCompareTable(
      TABLE_DATA.ssrRows.map((row) => ({ ...row, b: null })),
      'default',
      'b200',
      'h200',
    );
    for (const row of oneSided) {
      expect(row.winner).toBe('b200');
      expect(row.deltaPct).toBeNull();
    }
  });

  describe('with a chip that has no published rate', () => {
    // 950PR is registered without a cost tier, so its costs are stored as 0.
    const rows = ROWS.map((row) =>
      row.hardware === 'h200' ? { ...row, hardware: '950pr' as const } : row,
    );
    const { ssrRows } = computeCompareTableData(rows, 'b200', '950pr', '1k/1k', 'fp8');

    it('returns null costs and no per-dollar winner on either side', () => {
      expect(ssrRows.length).toBeGreaterThan(0);
      expect(ssrRows.every((row) => row.b?.cost === 0)).toBe(true);
      const flipped = ssrRows.map((row) => ({ ...row, a: row.b, b: row.a }));
      for (const table of [
        buildCompareTable(ssrRows, 'per-dollar', 'b200', '950pr'),
        buildCompareTable(flipped, 'per-dollar', '950pr', 'b200'),
      ]) {
        for (const row of table) {
          const unpriced = row.a?.hardware === '950pr' ? row.a : row.b;
          const priced = row.a?.hardware === '950pr' ? row.b : row.a;
          expect(unpriced).toMatchObject({
            costPerMtok: null,
            costPerMtokInput: null,
            costPerMtokOutput: null,
          });
          expect(unpriced?.throughputPerGpu).toBeGreaterThan(0);
          expect(priced?.costPerMtok).toBeGreaterThan(0);
          expect(row.winner).toBeNull();
          expect(row.deltaPct).toBeNull();
        }
      }
    });

    it('does not win a tier it holds alone, but still competes on throughput', () => {
      const alone = ssrRows.map((row) => ({ ...row, a: null }));
      for (const row of buildCompareTable(alone, 'per-dollar', 'b200', '950pr')) {
        expect(row.winner).toBeNull();
      }
      for (const row of buildCompareTable(alone, 'default', 'b200', '950pr')) {
        expect(row.winner).toBe('950pr');
      }
      for (const row of buildCompareTable(ssrRows, 'default', 'b200', '950pr')) {
        expect(row.winner).toBe('b200');
        expect(row.deltaPct).toBeGreaterThan(0);
      }
    });
  });
});

describe('compareRowsAtTiers', () => {
  it('returns exactly the in-range requested tiers', () => {
    const rows = compareRowsAtTiers(
      ROWS,
      'b200',
      'h200',
      '1k/1k',
      'fp8',
      TABLE_DATA.interactivityRange,
      [15, 25, 500],
    );
    expect(rows.map((row) => row.target)).toEqual([15, 25]);
  });
});

describe('buildPrecisionBreakdown', () => {
  it('emits one entry per precision that has pair data', () => {
    const mixed = [...ROWS, ...pairRows('bf16')];
    const breakdown = buildPrecisionBreakdown(mixed, 'b200', 'h200', '1k/1k');
    expect(breakdown.map((entry) => entry.precision).toSorted()).toEqual(['bf16', 'fp8']);
    for (const entry of breakdown) {
      expect(entry.tiers.length).toBeGreaterThan(0);
      expect(entry.headToHead?.faster).toBe('B200');
    }
  });
});

describe('buildSpecDecodeBreakdown', () => {
  it('splits by spec method at the middle default target', () => {
    const breakdown = buildSpecDecodeBreakdown(
      ROWS,
      'b200',
      'h200',
      '1k/1k',
      ['fp8'],
      TABLE_DATA.defaultTargets,
    );
    expect(breakdown).toHaveLength(1);
    expect(breakdown[0].specMethod).toBe('none');
    expect(breakdown[0].tier).toBe(TABLE_DATA.defaultTargets[1]);
    expect(breakdown[0].a?.throughputPerGpu).toBeGreaterThan(breakdown[0].b?.throughputPerGpu ?? 0);
  });
});

describe('compareViewCsvRows', () => {
  it('flattens one row per tier with a_/b_ prefixes', () => {
    const table = buildCompareTable(TABLE_DATA.ssrRows, 'default', 'b200', 'h200');
    const csvRows = compareViewCsvRows(
      table,
      'DeepSeek-R1-0528',
      { id: 'b200', hardware: 'b200' },
      { id: 'h200', hardware: 'h200' },
      '1k/1k',
    );
    expect(csvRows).toHaveLength(table.length);
    expect(csvRows[0]).toMatchObject({
      model: 'DeepSeek-R1-0528',
      scenario: '1k/1k',
      a_hardware: 'b200',
      b_hardware: 'h200',
      winner: 'b200',
      a_side: 'b200',
      b_side: 'h200',
    });
    // Existing consumers read columns by position, so new ones stay last.
    expect(Object.keys(csvRows[0]).slice(-3)).toEqual(['b_clamped', 'a_side', 'b_side']);
  });
});
