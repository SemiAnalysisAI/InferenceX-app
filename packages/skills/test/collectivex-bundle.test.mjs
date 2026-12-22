import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

import * as collectivex from '../skills/inferencex-api/scripts/compare-collectivex.mjs';
import { bundleSuite } from './bundle-harness.mjs';
import {
  COLLECTIVEX_BUNDLE_VARIANTS,
  COLLECTIVEX_IDS,
  collectivexDataset,
  collectivexKvDataset,
} from './collectivex-bundle-fixtures.mjs';

const coverageVariants = ['zero-samples', 'positive-samples', 'zero-performance'];
const coverageFixtures = Object.fromEntries(
  coverageVariants.map((variant) => {
    const fixture = structuredClone(COLLECTIVEX_BUNDLE_VARIANTS['kv-positive']);
    for (const response of fixture.responses.slice(1)) {
      const row = response.body.kv[0].rows[0];
      row.prep_ms = variant === 'zero-performance' ? 0 : null;
      row.latency_ms = { n: variant === 'positive-samples' ? 5 : 0 };
      row.request_ms = { ...row.latency_ms };
      row.gbps_p50 = null;
    }
    return [variant, fixture];
  }),
);
const bundles = bundleSuite({
  collectivex: { ...COLLECTIVEX_BUNDLE_VARIANTS, ...coverageFixtures },
});
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function manifest(directory) {
  return JSON.parse(readFileSync(join(directory, 'manifest.json'), 'utf8'));
}

function saveManifest(directory, value) {
  writeFileSync(join(directory, 'manifest.json'), `${JSON.stringify(value, null, 2)}\n`);
}

function replaceResponse(directory, requestIndex, body) {
  const value = manifest(directory);
  const request = value.requests[requestIndex];
  const bytes = Buffer.from(JSON.stringify(body));
  const responseId = sha256(bytes);
  writeFileSync(join(directory, 'responses', `${responseId}.body`), bytes);
  request.response = {
    ...request.response,
    id: responseId,
    path: `responses/${responseId}.body`,
    sha256: responseId,
    size: bytes.length,
  };
  request.attempts.at(-1).consumedBytes = bytes.length;
  saveManifest(directory, value);
}

function savedResponse(body, index = 0) {
  const bytes = Buffer.from(JSON.stringify(body));
  return {
    id: String(index).padStart(64, '0'),
    status: 200,
    retrievedAt: '2026-09-07T00:00:00.000Z',
    bytes,
    body,
  };
}

async function collectDatasets(
  left,
  right,
  options = collectivex.normalizeArgs([
    '--left',
    COLLECTIVEX_IDS[0],
    '--right',
    COLLECTIVEX_IDS[1],
  ]),
) {
  const responses = [COLLECTIVEX_BUNDLE_VARIANTS.positive.responses[0].body, left, right];
  let cursor = 0;
  const collected = await collectivex.collect(options, {
    producerVersion: '1.0.0',
    get: () => Promise.resolve(savedResponse(responses[cursor], cursor++)),
  });
  assert.equal(cursor, 3);
  return JSON.parse(collected.bytes);
}

test('dashboard instructions distinguish individual swap curves from groups in both languages', () => {
  const guide = readFileSync(
    new URL('../skills/inferencex-api/references/collectivex.md', import.meta.url),
    'utf8',
  )
    .split('### Match a dashboard selection')[1]
    .split('\n#')[0];
  assert.match(
    guide,
    /`params.swapSeedSeries` for individual curves.*`params.swapSeries` for entire groups/u,
  );
  assert.match(guide, /单条曲线.*`params.swapSeedSeries`.*整组曲线.*`params.swapSeries`/u);
});

function cookbookCounts(dataset, selection) {
  const cookbook = readFileSync(
    new URL('../skills/inferencex-api/references/collectivex.md', import.meta.url),
    'utf8',
  );
  const example = cookbook.match(/```js\n(?<code>[^]+?)\n```/u);
  assert.ok(example, 'missing executable EP count recipe');
  const counts = runInNewContext(
    `${example.groups.code}\n[series.length, byEpSize[8]?.length ?? 0, byEpSize[16]?.length ?? 0, coverage.length]`,
    { dataset, selection },
  );
  return [...counts];
}

test('the cookbook counts both EP models in legacy evidence without a workload', async () => {
  const [, left, right] = COLLECTIVEX_BUNDLE_VARIANTS.mixed.responses;
  const report = await collectDatasets(left.body, right.body, {
    left: COLLECTIVEX_IDS[0],
    right: COLLECTIVEX_IDS[1],
  });
  assert.equal(Object.hasOwn(report.selection, 'workload'), false);
  assert.equal(report.summary.matched, 2);
  for (const { body } of [left, right]) {
    assert.deepEqual(cookbookCounts(body, report.selection), [2, 2, 0, 2]);
  }
});

test('the cookbook counts EP series, topology and coverage within each selected workload', () => {
  // Mirror the committed mixed run's EP sizes and pending Kimi case. The
  // packed-skills CI checkout contains only packages/skills.
  const dataset = structuredClone(COLLECTIVEX_BUNDLE_VARIANTS.mixed.responses[1].body);
  const [deepseek, kimi] = dataset.series;
  dataset.series.push(
    { ...kimi, backend: 'deepep-v26' },
    { ...deepseek, system: { ...deepseek.system, ep_size: 16, nodes: 2 } },
  );
  dataset.coverage.push(
    { ...dataset.coverage[1], case_id: 'candidate' },
    { ...dataset.coverage[0], case_id: 'ep16' },
    { ...dataset.coverage[1], case_id: 'pending', outcome: 'pending' },
  );
  for (const [workload, ep8, ep16, requested] of [
    ['kimi-k3.1-pro', 2, 0, 3],
    ['deepseek-v4-pro', 1, 1, 2],
  ]) {
    assert.deepEqual(cookbookCounts(dataset, { workload }), [2, ep8, ep16, requested]);
  }
});

test('uses distinct reader URLs for new comparisons and replays the original URLs for legacy evidence', async () => {
  const { responses } = COLLECTIVEX_BUNDLE_VARIANTS.mixed;
  for (const legacy of [false, true]) {
    const options = { left: COLLECTIVEX_IDS[0], right: COLLECTIVEX_IDS[1] };
    if (!legacy) options.workload = null;
    let cursor = 0;
    await collectivex.collect(options, {
      producerVersion: '1.0.0',
      get: ({ operation, url }) => {
        if (operation === 'collectivex-run') {
          assert.equal(new URL(url).search, legacy ? '?version=1' : '?version=1&v=2');
        }
        return Promise.resolve(savedResponse(responses[cursor].body, cursor++));
      },
    });
    assert.equal(cursor, 3);
  }
});

test('CollectiveX exposes the formal collector', () => {
  assert.equal(typeof collectivex.normalizeArgs, 'function');
  assert.equal(typeof collectivex.collect, 'function');
  assert.deepEqual(collectivex.normalizeArgs([]), { left: null, right: null, workload: null });
  assert.deepEqual(
    collectivex.normalizeArgs([
      '--left',
      '90071992547409930001',
      '--right',
      '90071992547409930002',
    ]),
    { left: '90071992547409930001', right: '90071992547409930002', workload: null },
  );
  for (const args of [
    ['--workload', ' '],
    ['--workload', 'x', '--workload', 'y'],
  ]) {
    assert.throws(() => collectivex.normalizeArgs(args), { code: 'INVALID_ARGUMENT' });
  }
  assert.throws(() => collectivex.normalizeArgs(['--left', '1']), {
    code: 'INVALID_ARGUMENT',
  });
});

test('selects one EP workload across both runs and preserves original pointers on replay', () => {
  for (const [variant, workload, index] of [
    ['mixed', 'kimi-k3.1-pro', 1],
    ['mixed-deepseek', 'deepseek-v4-pro', 0],
  ]) {
    const saved = bundles.create('collectivex', variant);
    assert.equal(saved.result.status, 0, saved.result.stderr);
    const report = bundles.readResult(saved.directory);
    assert.equal(report.selection.workload, workload);
    assert.equal(report.summary.matched, 1);
    assert.equal(report.comparisons.length, 4);
    const { metrics, identity } = report.comparisons.find((row) => row.status === 'matched');
    assert.equal(metrics.find((m) => m.name === 'latency_us.p50').left.value, index ? 10 : 20);
    assert.equal(identity.payload_bytes, index ? 4096 : 8192);
    for (const row of report.comparisons) {
      assert.equal(row.identity.configuration.workload, workload);
      assert.ok(row.left[0].json_pointer.startsWith(`/series/${index}/`));
      assert.ok(row.right[0].json_pointer.startsWith(`/series/${index}/`));
    }
    assert.equal(bundles.verify(saved.directory).status, 0);
  }
  const added = bundles.create('collectivex', 'new-model', {
    policy: ['--min-comparable-pairs', '1'],
  });
  assert.equal(added.result.status, 3);
  const report = bundles.readResult(added.directory);
  assert.equal(report.summary.matched, 0);
  assert.equal(report.summary.only_right, 1);
  assert.ok(
    report.comparisons.every((row) => row.identity.configuration.workload === 'kimi-k3.1-pro'),
  );
});

test('replays pre-selector arguments byte for byte against new EP and KV responses', async () => {
  const { responses } = COLLECTIVEX_BUNDLE_VARIANTS['mixed-kv'];
  let cursor = 0;
  const saved = await collectivex.collect(
    { left: COLLECTIVEX_IDS[0], right: COLLECTIVEX_IDS[1] },
    {
      producerVersion: '1.0.0',
      get: () => Promise.resolve(savedResponse(responses[cursor].body, cursor++)),
    },
  );
  // Recorded with the collector from 30bbf0a4f, including both EP models and the KV row.
  assert.equal(
    sha256(saved.bytes),
    'b900e3390d9634ff1770726a33b4d3a6a0ad0a537694f287f981e32fd605c40d',
  );
  assert.equal(JSON.parse(saved.bytes).summary.matched, 3);
});

test('includes archived KV independently of the default EP model', () => {
  const saved = bundles.create('collectivex', 'mixed-kv');
  assert.equal(saved.result.status, 0, saved.result.stderr);
  const report = bundles.readResult(saved.directory);
  assert.equal(report.selection.workload, 'kimi-k3.1-pro');
  assert.equal(report.summary.matched, 2);
  const matched = report.comparisons.filter((row) => row.status === 'matched');
  assert.deepEqual(matched.map((row) => row.left[0].json_pointer).sort(), [
    '/kv/0/rows/0',
    '/series/1/points/0/components/dispatch',
  ]);
  assert.equal(bundles.verify(saved.directory).status, 0);
});

test('keeps old evidence replayable without treating fresh unidentified series as DeepSeek', async () => {
  const fixture = structuredClone(COLLECTIVEX_BUNDLE_VARIANTS.positive);
  const [schema, left, right] = fixture.responses.map((response) => response.body);
  for (const body of [left, right]) {
    for (const item of [...body.series, ...body.coverage]) {
      for (const key of ['workload', 'routing', 'hidden', 'topk', 'experts']) delete item[key];
    }
  }
  let index = 0;
  const saved = await collectivex.collect(
    { left: COLLECTIVEX_IDS[0], right: COLLECTIVEX_IDS[1] },
    {
      producerVersion: '1.0.0',
      get: () => Promise.resolve(savedResponse([schema, left, right][index], index++)),
    },
  );
  const oldReport = JSON.parse(saved.bytes);
  assert.equal(Object.hasOwn(oldReport.selection, 'workload'), false);
  assert.equal(oldReport.summary.matched, 1);
  await assert.rejects(collectDatasets(left, right), /stale collectiveX/i);
  // The current reader distinguishes genuine gaps with explicit nulls.
  for (const body of [left, right]) {
    for (const item of [...body.series, ...body.coverage]) {
      Object.assign(item, {
        workload: null,
        routing: null,
        hidden: null,
        topk: null,
        experts: null,
      });
    }
  }
  const current = await collectDatasets(left, right);
  assert.equal(current.selection.workload, 'unknown');
  assert.equal(current.summary.matched, 0);
  assert.equal(current.summary.incomparable, 4);
});

test('matches EP across measurement revisions but distinguishes replay and kernel generation', async () => {
  const pair = COLLECTIVEX_IDS.map((id) => collectivexDataset(id));
  for (const body of pair) {
    const series = body.series[0];
    Object.assign(series, {
      source_sha: `measurement-${body.run.run_id}`,
      kernel_generation: 'v2',
      cuda_graph_replay: false,
    });
    series.points[0].components.pair_period = {
      origin: 'chain',
      trials: { count: 3, multimodal: true, level_range_fraction: 0.3, tail_excluded_count: 1 },
    };
  }
  const baseline = await collectDatasets(...pair);
  assert.equal(baseline.summary.matched, 1);
  pair[1].series[0].cuda_graph_replay = true;
  const replay = await collectDatasets(...pair);
  assert.equal(replay.summary.matched, 0);
  pair[1].series[0].cuda_graph_replay = false;
  pair[1].series[0].kernel_generation = 'v3';
  const kernel = await collectDatasets(...pair);
  assert.equal(kernel.summary.matched, 0);
});

test('never compares two incomplete EP identities as known matches', async () => {
  for (const key of ['workload', 'routing', 'topk', 'hidden', 'experts']) {
    const pair = COLLECTIVEX_IDS.map((id) => collectivexDataset(id));
    for (const body of pair) {
      delete body.series[0][key];
      delete body.coverage[0][key];
    }
    const report = await collectDatasets(...pair);
    assert.equal(report.summary.matched, 0);
    assert.ok(report.comparisons.every((row) => row.issues.includes(`missing_or_invalid_${key}`)));
  }
});

test('topology mismatches remain valid evidence with no comparable pair', () => {
  const saved = bundles.create('collectivex', 'topology-mismatch');
  const report = bundles.readResult(saved.directory);
  assert.equal(report.summary.matched, 0);
  assert.equal(bundles.verify(saved.directory, []).status, 0);
  assert.equal(bundles.verify(saved.directory, ['--min-comparable-pairs', '1']).status, 3);
});

for (const variant of coverageVariants) {
  test(`CollectiveX performance coverage excludes sample counts: ${variant}`, () => {
    const usable = variant === 'zero-performance';
    const policy = ['--min-comparable-pairs', '1'];
    const saved = bundles.create('collectivex', variant, { policy });
    assert.equal(saved.result.status, usable ? 0 : 3, saved.result.stdout);
    const report = bundles.readResult(saved.directory);
    assert.equal(report.summary.matched, 1);
    const samples = report.comparisons[0].metrics.filter((metric) => metric.unit === 'samples');
    assert.equal(samples.length, 2);
    for (const sample of samples) {
      assert.deepEqual(sample.left, {
        status: 'value',
        value: variant === 'positive-samples' ? 5 : 0,
      });
      assert.deepEqual(sample.right, sample.left);
      assert.equal(sample.difference_right_minus_left, 0);
    }
    const verified = bundles.verify(saved.directory, policy);
    assert.equal(verified.status, usable ? 0 : 3, verified.stderr);
    const summary = JSON.parse(verified.stdout);
    assert.equal(summary.validity, 'valid');
    assert.equal(summary.policy.status, usable ? 'passed' : 'failed');
    assert.equal(summary.coverage.comparable_pairs, usable ? 1 : 0);
    assert.deepEqual(
      summary.coverage.reasons,
      usable ? [] : [{ code: 'matched_without_usable_metric', count: 1 }],
    );
  });
}

test('explicit and one-list bundles reconstruct exact identities, metrics, units and sources', () => {
  for (const variant of ['positive', 'one-list']) {
    const saved = bundles.create('collectivex', variant);
    const report = bundles.readResult(saved.directory);
    assert.equal(saved.result.status, 0, saved.result.stderr);
    assert.equal(report.kind, 'collectivex');
    assert.equal(report.contract_version, 1);
    assert.equal(report.summary.matched, 1);
    assert.deepEqual(report.selection.run_ids, ['90071992547409930001', '90071992547409930002']);
    assert.ok(report.sources.every((source) => /^[a-f\d]{64}$/u.test(source.response_id)));
    assert.equal(
      report.sources.some((source) => Object.hasOwn(source, 'body_text')),
      false,
    );
    const matched = report.comparisons.find((row) => row.status === 'matched');
    assert.equal(matched.identity.operation, 'dispatch');
    assert.deepEqual(
      matched.metrics.find((metric) => metric.name === 'latency_us.p50'),
      {
        name: 'latency_us.p50',
        unit: 'us',
        left: { status: 'value', value: 20 },
        right: { status: 'value', value: 10 },
        difference_right_minus_left: -10,
        ratio_right_over_left: 0.5,
      },
    );
    const before = bundles.fingerprint(saved.directory);
    const verified = bundles.verify(saved.directory);
    assert.equal(verified.status, 0, verified.stderr);
    assert.deepEqual(bundles.fingerprint(saved.directory), before);
  }
  const listed = bundles.readResult(bundles.create('collectivex', 'one-list').directory);
  assert.equal(listed.selection.mode, 'newest_two_measured_from_one_list');
  assert.equal(listed.discovery.response_id, listed.sources[1].response_id);

  const kv = bundles.readResult(bundles.create('collectivex', 'kv-positive').directory);
  const kvMetrics = kv.comparisons[0].metrics;
  assert.equal(kvMetrics.find((metric) => metric.name === 'latency_ms.p50').unit, 'ms per burst');
  assert.equal(kvMetrics.find((metric) => metric.name === 'request_ms.p50').unit, 'ms per request');
  assert.equal(kvMetrics.find((metric) => metric.name === 'gbps_p50').unit, 'GB/s');

  const zero = bundles.readResult(bundles.create('collectivex', 'zero-denominator').directory);
  const zeroMetric = zero.comparisons[0].metrics.find((metric) => metric.name === 'latency_us.p50');
  assert.equal(zeroMetric.left.value, 0);
  assert.equal(zeroMetric.difference_right_minus_left, 10);
  assert.equal(zeroMetric.ratio_right_over_left, null);
});

test('a complete list with fewer than two measured runs is valid empty evidence', () => {
  const saved = bundles.create('collectivex', 'empty');
  const report = bundles.readResult(saved.directory);
  assert.equal(report.outcome, 'fewer_than_two_measured_runs');
  assert.deepEqual(report.selection.run_ids, ['90071992547409930001']);
  assert.deepEqual(report.comparisons, []);
  assert.equal(manifest(saved.directory).coverage.status, 'empty');
  assert.equal(bundles.verify(saved.directory).status, 0);
  assert.equal(bundles.verify(saved.directory, ['--min-comparable-pairs', '1']).status, 3);
});

test('CollectiveX replay rejects missing discovery, wrong runs, altered topology and rehashed output', () => {
  {
    const saved = bundles.create('collectivex', 'one-list');
    const value = manifest(saved.directory);
    rmSync(join(saved.directory, value.requests[1].response.path));
    assert.notEqual(bundles.verify(saved.directory).status, 0);
  }
  {
    const saved = bundles.create('collectivex', 'positive');
    const response = structuredClone(COLLECTIVEX_BUNDLE_VARIANTS.positive.responses[1].body);
    response.run.run_id = '90071992547409939999';
    replaceResponse(saved.directory, 1, response);
    assert.notEqual(bundles.verify(saved.directory).status, 0);
  }
  {
    const saved = bundles.create('collectivex', 'positive');
    const response = structuredClone(COLLECTIVEX_BUNDLE_VARIANTS.positive.responses[2].body);
    response.series[0].system.nodes = 2;
    replaceResponse(saved.directory, 2, response);
    assert.notEqual(bundles.verify(saved.directory).status, 0);
  }
  {
    const saved = bundles.create('collectivex', 'positive');
    const value = manifest(saved.directory);
    const path = join(saved.directory, value.result.path);
    const report = JSON.parse(readFileSync(path, 'utf8'));
    report.summary.matched = 0;
    const bytes = Buffer.from(`${JSON.stringify(report, null, 2)}\n`);
    writeFileSync(path, bytes);
    value.result.size = bytes.length;
    value.result.sha256 = sha256(bytes);
    saveManifest(saved.directory, value);
    assert.notEqual(bundles.verify(saved.directory).status, 0);
  }
});

test('an unavailable required explicit run leaves incomplete evidence', () => {
  const root = mkdtempSync(join(tmpdir(), 'collectivex-unavailable-'));
  const directory = join(root, 'evidence');
  const fixturePath = join(root, 'fixture.json');
  const requestPath = join(root, 'requests.jsonl');
  const responses = structuredClone(COLLECTIVEX_BUNDLE_VARIANTS.positive.responses);
  responses.at(-1).status = 404;
  responses.at(-1).body = { error: 'Not found' };
  writeFileSync(fixturePath, JSON.stringify({ responses }));
  const result = bundles.invoke(
    [
      ...COLLECTIVEX_BUNDLE_VARIANTS.positive.args,
      '--output-dir',
      directory,
      '--max-attempts',
      '1',
    ],
    {
      cwd: root,
      env: {
        INFERENCEX_BUNDLE_FIXTURE: fixturePath,
        INFERENCEX_BUNDLE_REQUESTS: requestPath,
      },
    },
  );
  assert.equal(result.status, 1);
  assert.equal(existsSync(directory), true);
  assert.equal(existsSync(join(directory, 'manifest.json')), false);
});
test('malformed CollectiveX lists and details fail after valid OpenAPI validation', async () => {
  const schema = COLLECTIVEX_BUNDLE_VARIANTS.positive.responses[0].body;
  for (const { name, options, responses, expectedRequests } of [
    {
      name: 'malformed run list',
      options: collectivex.normalizeArgs([]),
      responses: [schema, {}],
      expectedRequests: 2,
    },
    {
      name: 'malformed run detail',
      options: collectivex.normalizeArgs(['--left', '101', '--right', '102']),
      responses: [schema, {}],
      expectedRequests: 2,
    },
    {
      name: 'mismatched requested run identity',
      options: collectivex.normalizeArgs(['--left', '101', '--right', '102']),
      responses: [schema, collectivexDataset('103')],
      expectedRequests: 2,
    },
  ]) {
    let cursor = 0;
    await assert.rejects(
      collectivex.collect(options, {
        producerVersion: '1.0.0',
        get: () => Promise.resolve(savedResponse(responses[cursor], cursor++)),
      }),
      (error) => error.code === 'INVALID_RESPONSE',
      name,
    );
    assert.equal(cursor, expectedRequests, name);
  }
});

test('CollectiveX EP and KV identity dimensions never acquire cross-configuration metrics', async () => {
  const epChanges = [
    ['routing', (data) => (data.series[0].routing = 'different')],
    ['hidden', (data) => (data.series[0].hidden = 3584)],
    ['topk', (data) => (data.series[0].topk = 16)],
    ['experts', (data) => (data.series[0].experts = 896)],
    ['backend', (data) => (data.series[0].backend = 'uccl')],
    ['precision', (data) => (data.series[0].precision = 'fp8')],
    ['phase', (data) => (data.series[0].phase = 'prefill')],
    ['mode', (data) => (data.series[0].mode = 'low-latency')],
    ['series ID', (data) => (data.series[0].series_id = 'different-case')],
    ['hardware SKU', (data) => (data.series[0].system.sku = 'b200')],
    [
      'EP rank topology',
      (data) => {
        data.series[0].system.ep_size = 16;
        data.series[0].points[0].global_tokens = 512;
      },
    ],
    ['node topology', (data) => (data.series[0].system.nodes = 2)],
    [
      'transport topology',
      (data) => (data.series[0].system.scale_up_transport = 'different-fabric'),
    ],
    [
      'tokens per rank',
      (data) => {
        data.series[0].points[0].tokens_per_rank = 64;
        data.series[0].points[0].global_tokens = 512;
      },
    ],
    [
      'payload bytes',
      (data) => (data.series[0].points[0].components.dispatch.payload_bytes = 16_384),
    ],
    [
      'future point configuration',
      (data) => (data.series[0].points[0].future_configuration = 'different'),
    ],
    [
      'operation',
      (data) => {
        data.series[0].points[0].components.combine = data.series[0].points[0].components.dispatch;
        data.series[0].points[0].components.dispatch = null;
      },
    ],
  ];
  for (const [name, change] of epChanges) {
    const left = collectivexDataset(COLLECTIVEX_IDS[0]);
    const right = collectivexDataset(COLLECTIVEX_IDS[1], 10);
    change(right);
    const report = await collectDatasets(left, right);
    assert.equal(report.summary.matched, 0, name);
    assert.ok(report.summary.only_left > 0, name);
    assert.ok(report.summary.only_right > 0, name);
    assert.ok(
      report.comparisons.every((row) => row.metrics.length === 0),
      name,
    );
  }

  const kvChanges = [
    ['request bytes', (data) => (data.kv[0].rows[0].req_bytes = 2_000_000)],
    ['batch', (data) => (data.kv[0].rows[0].batch = 8)],
    ['operation', (data) => (data.kv[0].rows[0].op = 'push')],
    ['page size', (data) => (data.kv[0].rows[0].page_tokens = 32)],
    ['fabric', (data) => (data.kv[0].fabric = 'mnnvl')],
    ['workload', (data) => (data.kv[0].workload = 'kv-other')],
    ['future row configuration', (data) => (data.kv[0].rows[0].future_configuration = 'different')],
  ];
  for (const [name, change] of kvChanges) {
    const left = collectivexKvDataset(COLLECTIVEX_IDS[0]);
    const right = collectivexKvDataset(COLLECTIVEX_IDS[1], 2);
    change(right);
    const report = await collectDatasets(left, right);
    assert.equal(report.summary.matched, 0, name);
    assert.equal(report.summary.only_left, 1, name);
    assert.equal(report.summary.only_right, 1, name);
    assert.ok(
      report.comparisons.every((row) => row.metrics.length === 0),
      name,
    );
  }
});

test('CollectiveX metrics distinguish omitted, null, zero and positive values', async () => {
  const left = collectivexDataset(COLLECTIVEX_IDS[0], 0);
  const right = collectivexDataset(COLLECTIVEX_IDS[1], 10);
  left.series[0].points[0].components.dispatch.latency_us.p90 = null;
  delete left.series[0].points[0].components.dispatch.latency_us.p95;
  left.series[0].points[0].components.dispatch.latency_us.p99 = 5;
  right.series[0].points[0].components.dispatch.latency_us.p99 = 15;
  const report = await collectDatasets(left, right);
  const metrics = report.comparisons.find((row) => row.status === 'matched').metrics;
  assert.deepEqual(
    metrics.find((row) => row.name === 'latency_us.p50'),
    {
      name: 'latency_us.p50',
      unit: 'us',
      left: { status: 'value', value: 0 },
      right: { status: 'value', value: 10 },
      difference_right_minus_left: 10,
      ratio_right_over_left: null,
    },
  );
  assert.deepEqual(metrics.find((row) => row.name === 'latency_us.p90').left, {
    status: 'null',
    value: null,
  });
  assert.deepEqual(metrics.find((row) => row.name === 'latency_us.p95').left, {
    status: 'missing',
  });
  assert.deepEqual(
    metrics.find((row) => row.name === 'latency_us.p99'),
    {
      name: 'latency_us.p99',
      unit: 'us',
      left: { status: 'value', value: 5 },
      right: { status: 'value', value: 15 },
      difference_right_minus_left: 10,
      ratio_right_over_left: 3,
    },
  );
});
