import { createHash } from 'node:crypto';

import { describe, expect, it } from 'bun:test';

import { compactDataset, expandDataset } from './compact';
import { buildDatasetFromNeutral } from './reader';
import { makeSwapDoc, swapMatrix, swapMeta } from './swap-test-fixture';
import {
  buildDataset,
  makeCollectiveXDataset,
  makeMixedWorkloadDataset,
  makeRawShard,
} from './test-fixture';
import { COLLECTIVEX_READER_VERSION } from './types';

const roundtripUs = {
  p50: 2699.199914932251,
  p90: 2713.536024093628,
  p95: 2717.632055282593,
  p99: null,
};
const recordedRate = {
  p50: 12139893.684318846,
  p90: 12075756.396469854,
  p95: 12057555.74464352,
  p99: null,
};

/** One row as the benchmark recorded it on B200: p99 withheld, trial statistics kept. */
function measuredShard(rate: Record<string, number | null> = recordedRate) {
  const shard = makeRawShard({ sku: 'b200-nscale', phase: 'prefill', ep: 16, nodes: 2 });
  const bytes = { activation_data_bytes: 4850069504, total_logical_bytes: 4850069504 };
  const pairUs = {
    p50: 2682.315656117031,
    p90: 2694.507547787258,
    p95: 2698.569553239005,
    p99: 2707.8196491513936,
  };
  const row = {
    tokens_per_rank: 2048,
    global_tokens: 32768,
    token_rate_at_latency_percentile: rate,
    components: {
      pair_period: {
        availability: 'measured',
        origin: 'chained-span-median',
        percentiles_us: pairUs,
      },
      roundtrip: { availability: 'measured', percentiles_us: roundtripUs },
      dispatch: { availability: 'unavailable', percentiles_us: null },
    },
    byte_provenance: { roundtrip: bytes },
    chain_health: {
      trials: {
        count: 7,
        multimodal: false,
        level_range_fraction: 0.0121,
        tail_excluded_count: 1,
      },
    },
  };
  return { ...shard, measurement: { rows: [row] } };
}

const measuredPoint = (rate?: Record<string, number | null>) =>
  compactDataset(buildDataset({ shards: [measuredShard(rate)] })).series[0].points[0];

const datasets = {
  'a measured row with a withheld tail': buildDataset({ shards: [measuredShard()] }),
  'two models with pending cases': makeMixedWorkloadDataset(),
  'both vendors with unsupported cases': makeCollectiveXDataset(),
  'rows without a stage or its bytes': buildDataset({
    shards: [makeRawShard({ rows: [{ stageUnavailable: true }, { stageZeroBytes: true }] })],
    kv: [{}],
  }),
  'swap_blocks results': buildDatasetFromNeutral(swapMatrix, [makeSwapDoc()], swapMeta),
};

describe('compactDataset', () => {
  it.each(Object.entries(datasets))('restores %s exactly', (_name, dataset) => {
    const stored = JSON.stringify(compactDataset(dataset));
    expect(JSON.stringify(expandDataset(JSON.parse(stored)))).toBe(JSON.stringify(dataset));
  });

  it('stores a token rate only where it does not follow from the round trip', () => {
    expect(measuredPoint()).not.toHaveProperty('token_rate');
    const other = { ...recordedRate, p95: 12000000 };
    expect(measuredPoint(other).token_rate).toEqual(other);
  });

  it('changes only together with COLLECTIVEX_READER_VERSION', () => {
    const hash = createHash('sha256');
    for (const dataset of Object.values(datasets)) {
      hash.update(JSON.stringify(compactDataset(dataset)));
    }
    // Runs stored under the current version keep their old form. If this digest changed because
    // the reader did, raise the version; if only a fixture did, just record the new digest.
    expect([COLLECTIVEX_READER_VERSION, hash.digest('hex').slice(0, 16)]).toEqual([
      2,
      'c6b3e08e4c09f485',
    ]);
  });
});
