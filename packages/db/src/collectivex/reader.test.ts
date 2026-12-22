import { describe, expect, it } from 'bun:test';

import { buildDatasetFromNeutral, buildRunSummary } from './reader';
import {
  buildDataset,
  makeCollectiveXDataset,
  makeMixedWorkloadDataset,
  makeCollectiveXSeries,
  makeInvalidCaseAttempt,
  makeRawMatrix,
  makeRawShard,
  makeRunMeta,
} from './test-fixture';

function requestedOf(shard: Record<string, unknown>) {
  const identity = shard.identity as {
    case_id: string;
    case_factors: { sku: string; case: Record<string, unknown> };
  };
  return {
    caseId: identity.case_id,
    sku: identity.case_factors.sku,
    disposition: 'runnable' as const,
    case: identity.case_factors.case,
  };
}

const seriesWithMaturity = (maturity?: string) =>
  buildDatasetFromNeutral(
    makeRawMatrix([requestedOf(makeRawShard({}))]),
    [
      (() => {
        const shard = makeRawShard({});
        if (maturity) (shard.implementation as Record<string, unknown>).maturity = maturity;
        return shard;
      })(),
    ],
    makeRunMeta(),
  ).series[0];

describe('CollectiveX artifact assembly', () => {
  it('builds the current view from matrix cases and result shards', () => {
    const dataset = makeCollectiveXDataset();
    expect(dataset.version).toBe(1);
    expect(dataset.series).toHaveLength(3);
    expect(dataset.coverage).toHaveLength(5);
    expect(dataset.run).toMatchObject({
      requested_cases: 5,
      measured_cases: 3,
      unsupported_cases: 1,
      terminal_cases: 4,
      measured_points: 30,
      terminal_points: 40,
      requested_points: 50,
    });
  });

  it('preserves the EP workload in measured shards and every requested case, including pending ones', () => {
    const { series, coverage } = makeMixedWorkloadDataset();
    const kimi = {
      workload: 'kimi-k3.1-pro',
      routing: 'speedbench-coding',
      hidden: 3584,
      topk: 16,
      experts: 896,
    };
    const deepseek = {
      workload: 'deepseek-v4-pro',
      routing: 'uniform',
      hidden: 7168,
      topk: 6,
      experts: 384,
    };
    expect(series[0]).toMatchObject(deepseek);
    expect(series[1]).toMatchObject({
      ...kimi,
      series_id: 'b200-nscale-deepep-v2-kimi-k3-1-pro-normal-decode-ep8-speedbench-coding-bf16',
    });
    expect(series[2]).toMatchObject({ ...kimi, backend: 'deepep-v26', maturity: 'candidate' });
    expect(coverage[0]).toMatchObject(deepseek);
    expect(coverage[1]).toMatchObject(kimi);
    expect(coverage[0].label).not.toBe(coverage[1].label);
    expect(coverage.at(-1)).toMatchObject({ ...kimi, outcome: 'pending' });
  });

  it('does not infer missing EP fields from a case ID or the other cases', () => {
    const shard = makeRawShard();
    const raw = requestedOf(shard).case;
    const missing = { workload: null, routing: null, hidden: null, topk: null, experts: null };
    for (const key of Object.keys(missing)) delete raw[key];
    const dataset = buildDataset({ shards: [shard, makeRawShard({ variant: 'other' })] });
    expect(dataset.series[0]).toMatchObject(missing);
    expect(dataset.coverage[0]).toMatchObject(missing);
    expect(dataset.series[1].workload).toBe('deepseek-v4-pro');
  });

  it('does not credit a different or unidentified result to a named request with the same ID', () => {
    const requested = makeRawShard();
    const matrix = makeRawMatrix([requestedOf(requested)]);
    for (const workload of ['kimi-k3.1-pro', undefined]) {
      const stored = structuredClone(requested);
      requestedOf(stored).case.workload = workload;
      expect(() => buildDatasetFromNeutral(matrix, [stored], makeRunMeta())).toThrow(
        /workload mismatch/,
      );
    }
  });

  it('rejects duplicate requests before one result can count for both models', () => {
    const deepseek = makeRawShard({ caseId: 'shared' });
    const kimi = makeRawShard({ caseId: 'shared', workload: 'kimi-k3.1-pro' });
    for (const first of [deepseek, kimi]) {
      const matrix = makeRawMatrix([requestedOf(first), requestedOf(kimi)]);
      for (const docs of [[kimi], []]) {
        expect(() => buildDatasetFromNeutral(matrix, docs, makeRunMeta())).toThrow(
          /duplicate.*h200-dgxc\/shared/iu,
        );
      }
    }
  });

  it('does not emit a measurement without a coverage row for the same pool', () => {
    const requested = makeRawShard({ sku: 'h200-dgxc', caseId: 'shared' });
    const other = makeRawShard({ sku: 'b200-nscale', caseId: 'shared' });
    const matrix = makeRawMatrix([requestedOf(requested)]);
    expect(() => buildDatasetFromNeutral(matrix, [other], makeRunMeta())).toThrow(
      'No requested case for b200-nscale/shared',
    );
  });

  it('isolates successful, failed and unsupported vendor attempts sharing a case ID across pools', () => {
    const caseId = 'shared-id';
    const dataset = buildDataset({
      shards: [
        makeRawShard({ caseId, sku: 'h200-dgxc' }),
        makeRawShard({ caseId, sku: 'b200-nscale', workload: 'kimi-k3.1-pro' }),
        makeRawShard({ caseId, sku: 'gb200', status: 'failed' }),
        makeRawShard({ caseId, sku: 'gb300', status: 'invalid' }),
        makeRawShard({ caseId, sku: 'other', vendor: 'other' }),
      ],
    });
    expect(dataset.series.map((item) => item.system.sku)).toEqual(['h200-dgxc', 'b200-nscale']);
    expect(dataset.coverage.map((item) => [item.sku, item.outcome])).toEqual([
      ['h200-dgxc', 'success'],
      ['b200-nscale', 'success'],
      ['gb200', 'failed'],
      ['gb300', 'invalid'],
    ]);
    expect(dataset.run).toMatchObject({ requested_cases: 4, measured_cases: 2, failed_cases: 2 });
  });

  it('maps series identity and points', () => {
    const series = makeCollectiveXSeries();
    expect(series.series_id).toBe(
      'h200-dgxc-deepep-v2-deepseek-v4-pro-normal-decode-ep8-uniform-bf16',
    );
    expect(series.backend).toBe('deepep-v2');
    expect(series.precision).toBe('bf16');
    expect(series.points).toHaveLength(10);
  });

  it('keeps bf16 and fp8 measurements of one cell as distinct labeled cases', () => {
    const dataset = makeCollectiveXDataset();
    const h200 = dataset.series.filter((series) => series.system.sku === 'h200-dgxc');
    expect(h200.map((series) => series.precision).toSorted()).toEqual(['bf16', 'fp8']);
    expect(new Set(h200.map((series) => series.series_id)).size).toBe(2);
    expect(dataset.coverage.find((row) => row.precision === 'fp8')).toMatchObject({
      case_id: 'h200-dgxc-deepep-v2-deepseek-v4-pro-normal-decode-ep8-uniform-fp8',
      label: 'h200-dgxc · deepseek-v4-pro · deepep-v2 · normal · decode · EP8 · fp8',
    });
    expect(
      dataset.coverage.find(
        (row) =>
          row.case_id === 'h200-dgxc-deepep-v2-deepseek-v4-pro-normal-decode-ep8-uniform-bf16',
      ),
    ).toMatchObject({
      precision: 'bf16',
      label: 'h200-dgxc · deepseek-v4-pro · deepep-v2 · normal · decode · EP8 · bf16',
    });
  });

  it('defaults pre-FP8 artifacts without a precision field to bf16', () => {
    const dataset = buildDataset({ shards: [makeRawShard({ precision: null })] });
    expect(dataset.series[0].series_id).toBe(
      'h200-dgxc-deepep-v2-deepseek-v4-pro-normal-decode-ep8-uniform',
    );
    expect(dataset.series[0].precision).toBe('bf16');
    expect(dataset.coverage[0]).toMatchObject({
      precision: 'bf16',
      label: 'h200-dgxc · deepseek-v4-pro · deepep-v2 · normal · decode · EP8 · bf16',
    });
  });

  it('keeps normal and low-latency measurements of one cell as distinct labeled cases', () => {
    const dataset = buildDataset({
      shards: [makeRawShard(), makeRawShard({ mode: 'low-latency' })],
    });
    expect(new Set(dataset.series.map((series) => series.series_id)).size).toBe(2);
    expect(dataset.series.map((series) => series.mode).toSorted()).toEqual([
      'low-latency',
      'normal',
    ]);
    expect(dataset.coverage.find((row) => row.mode === 'low-latency')).toMatchObject({
      case_id: 'h200-dgxc-deepep-v2-deepseek-v4-pro-low-latency-decode-ep8-uniform-bf16',
      label: 'h200-dgxc · deepseek-v4-pro · deepep-v2 · low-latency · decode · EP8 · bf16',
    });
  });

  it('defaults pre-LL artifacts without a mode field to normal kernels', () => {
    const dataset = buildDataset({ shards: [makeRawShard({ mode: null })] });
    expect(dataset.series[0].mode).toBe('normal');
    expect(dataset.coverage[0].mode).toBe('normal');
  });

  it('ignores non-result documents', () => {
    const shard = makeRawShard();
    const dataset = buildDatasetFromNeutral(
      makeRawMatrix([requestedOf(shard)]),
      [shard, { record_type: 'samples', rows: [] }],
      makeRunMeta(),
    );
    expect(dataset.series).toHaveLength(1);
  });

  it('normalizes in-band failure reasons', () => {
    const dataset = buildDataset({
      shards: [
        makeInvalidCaseAttempt({ reasons: ['semantic correctness or routing identity failed'] }),
      ],
    });
    expect(dataset.series).toHaveLength(0);
    expect(dataset.coverage[0]).toMatchObject({
      outcome: 'invalid',
      reason: 'semantic-correctness-or-routing-identity-failed',
    });
  });

  it.each([{ ladder_cap: 512 }, { ladder_dropped: [1024, 2048] }])(
    'keeps capacity-limited points with %j',
    (workload) => {
      const dataset = buildDataset({
        shards: [
          {
            ...makeRawShard({
              phase: 'prefill',
              rows: [{ tokensPerRank: 256 }, { tokensPerRank: 512 }],
            }),
            workload,
          },
        ],
      });
      expect(dataset.coverage[0].points.map((point) => point.terminal_status)).toEqual([
        'measured',
        'measured',
        'unsupported',
        'unsupported',
      ]);
      expect(dataset.coverage[0].points.at(-1)).toMatchObject({
        tokens_per_rank: 2048,
        reason: 'backend-token-capacity',
      });
    },
  );

  it('leaves missing higher tokens pending when the ladder record shows no cap', () => {
    const shard = {
      ...makeRawShard({ phase: 'prefill', rows: [{ tokensPerRank: 256 }] }),
      workload: { ladder_cap: null, ladder_dropped: [] },
    };
    expect(buildDataset({ shards: [shard] }).coverage[0].points.at(-1)?.terminal_status).toBe(
      'pending',
    );
  });

  it('infers the cap for documents that predate the ladder record', () => {
    const shard = makeRawShard({ phase: 'prefill', rows: [{ tokensPerRank: 256 }] });
    delete (shard as { workload?: unknown }).workload;
    expect(buildDataset({ shards: [shard] }).coverage[0].points.at(-1)).toMatchObject({
      terminal_status: 'unsupported',
      reason: 'backend-token-capacity',
    });
  });

  it('projects only the trial summary and keeps eager execution distinct from unknown', () => {
    const shard = makeRawShard({ rows: [{}] });
    const trials = {
      count: 3,
      multimodal: true,
      level_range_fraction: 0.25,
      tail_excluded_count: 1,
    };
    const row = (shard.measurement as { rows: Record<string, any>[] }).rows[0];
    row.chain_health = { trials: { ...trials, span_us: [1] } };
    row.components.pair_period.origin = 'chain';
    shard.provenance = { source_sha: 'abc' };
    Object.assign(shard.implementation as object, {
      kernel_generation: 'v2',
      cuda_graph_replay: false,
    });
    const series = buildDataset({ shards: [shard] }).series[0];
    expect(series).toMatchObject({
      source_sha: 'abc',
      kernel_generation: 'v2',
      cuda_graph_replay: false,
    });
    const pair = series.points[0].components.pair_period;
    expect(pair?.origin).toBe('chain');
    expect(pair?.trials).toEqual(trials);
  });

  it('does not read a success shard with no rows as a capacity wall', () => {
    const dataset = buildDataset({ shards: [makeRawShard({ rows: [] })] });
    const points = dataset.coverage[0].points;
    expect(points.map((point) => point.terminal_status)).toEqual(points.map(() => 'pending'));
    expect(points.every((point) => point.reason === 'not-measured')).toBe(true);
  });

  it('keeps unsupported and pending cases distinct', () => {
    const dataset = makeCollectiveXDataset();
    expect(dataset.coverage.find((row) => row.sku === 'b300')).toMatchObject({
      outcome: 'unsupported',
      reason: 'backend-platform-unsupported',
      detail: 'unsupported by the selected backend/platform',
    });
    expect(dataset.coverage.find((row) => row.sku === 'b200-dgxc')).toMatchObject({
      outcome: 'pending',
      reason: 'pending',
    });
  });

  it('maps an nccl-ep backend series (the 4th pluggable backend)', () => {
    const series = makeCollectiveXSeries({ backend: 'nccl-ep', implName: 'nccl-ep' });
    expect(series.backend).toBe('nccl-ep');
    expect(series.series_id).toContain('nccl-ep');
    expect(series.points).toHaveLength(10);
  });

  it('carries the recorded backend version, and null where a result has none', () => {
    expect(
      makeCollectiveXSeries({ libraryVersion: ' 2.1.0+local@01dc3aaac820 ' }).library_version,
    ).toBe('2.1.0+local@01dc3aaac820');
    expect(makeCollectiveXSeries().library_version).toBeNull();
  });

  it('displays only AMD and NVIDIA vendor cases', () => {
    const dataset = buildDataset({
      shards: [
        makeRawShard(),
        makeRawShard({ sku: 'mi355x', vendor: 'AMD' }),
        makeRawShard({ sku: 'www', vendor: 'www' }),
      ],
    });

    expect(dataset.series.map((series) => series.system.vendor).toSorted()).toEqual([
      'amd',
      'nvidia',
    ]);
    expect(dataset.series.map((series) => series.system.sku).toSorted()).toEqual([
      'h200-dgxc',
      'mi355x',
    ]);
    expect(dataset.coverage.map((row) => row.sku).toSorted()).toEqual(['h200-dgxc', 'mi355x']);
    expect(dataset.run).toMatchObject({
      requested_cases: 2,
      measured_cases: 2,
      covered_skus: ['h200-dgxc', 'mi355x'],
    });
  });

  it('carries the recorded source repository into the run and its summary', () => {
    const dataset = buildDataset({ meta: { source_repository: 'ExampleOrg/ExampleBench' } });
    expect(dataset.run.source_repository).toBe('ExampleOrg/ExampleBench');
    expect(buildRunSummary(dataset).source_repository).toBe('ExampleOrg/ExampleBench');

    const legacy = buildDataset();
    expect(JSON.stringify(legacy.run)).not.toContain('source_repository');
    expect(JSON.stringify(buildRunSummary(legacy))).not.toContain('source_repository');
  });

  it('derives a per-GPU payload bandwidth from total_logical_bytes', () => {
    const dispatch = makeCollectiveXSeries().points[0].components.dispatch;
    expect(dispatch?.payload_data_rate_gbps_at_latency_percentile?.p50).toBeCloseTo(
      (400000000 / 8 / 417) * 1e-3,
      3,
    );
    expect(dispatch?.payload_data_rate_gbps_at_latency_percentile?.p50).not.toBeCloseTo(
      dispatch?.activation_data_rate_gbps_at_latency_percentile?.p50 ?? 0,
      1,
    );
  });

  it('prefers wire_byte_provenance when the artifact carries it', () => {
    const dispatch = makeCollectiveXSeries({ rows: [{ wireBytesFactor: 1.5 }] }).points[0]
      .components.dispatch;
    expect(dispatch?.payload_data_rate_gbps_at_latency_percentile?.p50).toBeCloseTo(
      ((400000000 * 1.5) / 8 / 417) * 1e-3,
      3,
    );
    expect(dispatch?.payload_bytes).toBe(400000000 * 1.5);
  });

  it('does not invent rates for zero-byte or unavailable components', () => {
    const zeroStage = makeCollectiveXSeries({ rows: [{ stageZeroBytes: true }] }).points[0]
      .components.stage;
    expect(zeroStage?.activation_data_rate_gbps_at_latency_percentile?.p50).toBe(0);
    expect(
      makeCollectiveXSeries({ rows: [{ stageUnavailable: true }] }).points[0].components.stage,
    ).toBeNull();
  });

  it('maps the chained pair period with the round trip bytes, and null when a result lacks it', () => {
    const shard = makeRawShard({ rows: [{}] });
    const built = () =>
      buildDatasetFromNeutral(makeRawMatrix([requestedOf(shard)]), [shard], makeRunMeta()).series[0]
        .points[0].components.pair_period;
    const period = built();
    expect(period).toMatchObject({ origin: null, trials: null });
    expect(period?.latency_us.p50).toBe(871);
    expect(period?.payload_bytes).toBe(784763904);
    expect(period?.payload_data_rate_gbps_at_latency_percentile?.p50).toBeCloseTo(
      (784763904 / 8 / 871) * 1e-3,
      3,
    );
    delete (shard.measurement as { rows: Record<string, any>[] }).rows[0].components.pair_period;
    expect(built()).toBeNull();
  });

  it('carries a result maturity onto its series, null when the result names none', () => {
    expect(seriesWithMaturity('candidate').maturity).toBe('candidate');
    expect(seriesWithMaturity().maturity).toBeNull();
  });

  it('keeps a withheld tail null through the derived rates', () => {
    const shard = makeRawShard({ rows: [{}] });
    const row = (shard.measurement as { rows: Record<string, any>[] }).rows[0];
    row.components.dispatch.percentiles_us.p99 = null;
    row.token_rate_at_latency_percentile.p99 = null;
    const point = buildDatasetFromNeutral(
      makeRawMatrix([requestedOf(shard)]),
      [shard],
      makeRunMeta(),
    ).series[0].points[0];
    const dispatch = point.components.dispatch;
    expect(dispatch?.latency_us.p99).toBeNull();
    expect(dispatch?.activation_data_rate_gbps_at_latency_percentile?.p99).toBeNull();
    expect(dispatch?.payload_data_rate_gbps_at_latency_percentile?.p99).toBeNull();
    expect(dispatch?.payload_data_rate_gbps_at_latency_percentile?.p50).toBeCloseTo(
      (400000000 / 8 / 417) * 1e-3,
      3,
    );
    expect(point.roundtrip_token_rate_at_latency_percentile.p99).toBeNull();
  });

  it('rejects malformed and cross-version artifacts, naming the mismatched case', () => {
    expect(() => buildDatasetFromNeutral({}, [], makeRunMeta())).toThrow(/matrix/);
    const shard = makeRawShard();
    shard.version = 2;
    expect(() =>
      buildDatasetFromNeutral(makeRawMatrix([requestedOf(shard)]), [shard], makeRunMeta()),
    ).toThrow(
      'CollectiveX version mismatch: h200-dgxc-deepep-v2-deepseek-v4-pro-normal-decode-ep8-uniform-bf16 has version 2, cases.json has 1',
    );
  });
});

describe('CollectiveX kv-transfer assembly', () => {
  it('assembles kv cases beside EP coverage without cross-contamination', () => {
    const dataset = buildDataset({ shards: [makeRawShard()], kv: [{}] });
    expect(dataset.coverage).toHaveLength(1);
    expect(dataset.series).toHaveLength(1);
    expect(dataset.kv).toHaveLength(1);
    const kase = dataset.kv![0];
    expect(kase).toMatchObject({
      sku: 'gb200',
      backend: 'nixl',
      fabric: 'rdma',
      workload: 'kv-dsv4',
      precision: 'fp8',
      outcome: 'success',
      vendor: 'nvidia',
    });
    expect(kase.rows).toHaveLength(5);
    expect(kase.rows[0]).toMatchObject({
      kind: 'paged',
      isl: 32768,
      page_tokens: 256,
      batch: 1,
      op: 'pull',
      gbps_p50: 7.39,
      verify_passed: true,
    });
    expect(dataset.run).toMatchObject({
      requested_cases: 2,
      measured_cases: 2,
      kv_requested_cases: 1,
      kv_measured_cases: 1,
    });
    expect(dataset.run.covered_skus).toContain('gb200');
    expect(dataset.run.requested_points).toBe(10);
  });

  it('carries the library build, maturity, network and posted bytes of a measured case', () => {
    const dataset = buildDataset({
      kv: [
        {
          backend: 'mooncake',
          implementation: {
            library_version: '0.3.13.post1',
            maturity: 'candidate',
            transport: 'verbs',
          },
          network: 'infiniband',
          rows: [
            { op: 'push', posted_bytes: 43153792 },
            { op: 'push', batch: 32, failed: true },
          ],
        },
      ],
    });
    const kase = dataset.kv![0];
    expect(kase).toMatchObject({
      library_version: '0.3.13.post1',
      maturity: 'candidate',
      network: 'infiniband',
      transport: 'verbs',
    });
    // A row whose first burst failed has no samples to plot; the case outcome reports it.
    expect(kase.rows).toHaveLength(1);
    expect(kase.rows[0]).toMatchObject({ op: 'push', posted_bytes: 43153792 });
  });

  it('leaves the build and network null when nothing measured the case', () => {
    expect(buildDataset({ kv: [{ omitShard: true }] }).kv![0]).toMatchObject({
      library_version: null,
      maturity: null,
      network: null,
      transport: null,
    });
  });

  it('coerces the kv entrypoint string version against the numeric matrix version', () => {
    const dataset = buildDataset({ kv: [{ version: '1' }] });
    expect(dataset.kv![0].outcome).toBe('success');
  });

  it('carries a failed kv shard outcome and reason without rows', () => {
    const dataset = buildDataset({
      kv: [{ status: 'invalid', reasons: ['transfer verification failed'] }],
    });
    const kase = dataset.kv![0];
    expect(kase.outcome).toBe('invalid');
    expect(kase.reason).toBe('transfer-verification-failed');
    expect(kase.rows).toHaveLength(0);
    expect(dataset.run.failed_cases).toBe(1);
  });

  it('marks a requested kv case with no shard as pending', () => {
    const dataset = buildDataset({ kv: [{ omitShard: true }] });
    expect(dataset.kv![0]).toMatchObject({ outcome: 'pending', vendor: null, rows: [] });
    expect(dataset.run.terminal_cases).toBe(1);
  });

  it('summarizes kv case counts for the run picker', () => {
    const dataset = buildDataset({
      kv: [{}, { sku: 'mi355x', backend: 'mori-io', vendor: 'amd' }],
    });
    const summary = buildRunSummary(dataset);
    expect(summary.kv_cases).toEqual({ requested: 2, measured: 2 });
    expect(summary.requested_cases).toBe(3);
  });

  it('keeps a kv-only run visible through the case totals', () => {
    const kv = buildDataset({ shards: [], kv: [{}] });
    expect(kv.coverage).toHaveLength(0);
    expect(kv.series).toHaveLength(0);
    expect(kv.run.requested_cases).toBe(1);
    expect(kv.run.covered_skus).toEqual(['gb200']);
  });
});
