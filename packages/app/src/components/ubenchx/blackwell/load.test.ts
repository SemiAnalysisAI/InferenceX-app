import { describe, expect, it } from 'bun:test';

import type { Trainium3Result } from '../trainium3/dataset';
import {
  BLACKWELL_LATENCY_DERIVATION,
  BLACKWELL_LOAD_METRICS,
  BLACKWELL_THROUGHPUT_DERIVATION,
  blackwellLoadReference,
} from './load';

const CHART = {
  id: 'throughput',
  x: { key: 'bytes_in_flight', unit: 'B', scale: 'log' as const },
  metrics: [{ key: 'throughput_tbps', unit: 'TB/s' }],
  dimensions: [],
  references: [{ key: 'hbm_peak', metric: 'throughput_tbps', value: 8, source: 'spec' }],
};
const RESULT: Trainium3Result = {
  test: 'sample',
  metadata: { sources: [], run: {}, method: '', limitations: [] },
  charts: [{ ...CHART, series: [] }],
};

describe('Blackwell load metrics', () => {
  it('offers throughput, utilization and latency, in that order', () => {
    expect(BLACKWELL_LOAD_METRICS).toEqual(['throughput_tbps', 'mbu_pct', 'latency_ns']);
  });

  it('derives utilization as the share of the chart reference', () => {
    expect(BLACKWELL_THROUGHPUT_DERIVATION.metrics).toEqual([{ key: 'mbu_pct', unit: '%' }]);
    expect(
      BLACKWELL_THROUGHPUT_DERIVATION.row({ throughput_tbps: 6 }, { key: 'any' }, CHART),
    ).toEqual({ mbu_pct: 75 });
  });

  it('converts each latency column a row has to nanoseconds, and no other', () => {
    expect(BLACKWELL_LATENCY_DERIVATION.metrics).toEqual([{ key: 'latency_ns', unit: 'ns' }]);
    expect(
      BLACKWELL_LATENCY_DERIVATION.row(
        { latency_cycles: 1965, latency_min_cycles: 982.5, latency_max_cycles: 3930 },
        { key: 'any' },
        CHART,
      ),
    ).toEqual({ latency_ns: 1000, latency_min_ns: 500, latency_max_ns: 2000 });
    // A chart of medians only has no fastest and slowest to convert.
    expect(
      BLACKWELL_LATENCY_DERIVATION.row({ latency_cycles: 1965 }, { key: 'any' }, CHART),
    ).toEqual({ latency_ns: 1000 });
  });

  it('gives the HBM reference in the unit of the Y-axis, and none for latency', () => {
    expect(blackwellLoadReference(RESULT, 'throughput', 'throughput_tbps')).toEqual({
      key: 'hbm_peak',
      value: 8,
    });
    expect(blackwellLoadReference(RESULT, 'throughput', 'mbu_pct')).toEqual({
      key: 'mbu_reference',
      value: 100,
    });
    expect(blackwellLoadReference(RESULT, 'throughput', 'latency_ns')).toBeNull();
  });
});
