import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { packedSkillSuite, succeeded } from './packed-skill.mjs';

const suite = packedSkillSuite();
const row = (id, metrics, overrides = {}) => ({
  id,
  model: 'dsv4',
  hardware: 'b200',
  benchmark_type: 'single_turn',
  isl: 8192,
  osl: 1024,
  conc: 8,
  disagg: false,
  date: '2026-08-07',
  run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/30937733020/attempts/1',
  metrics,
  ...overrides,
});

const counts = ({ rows, passed, failed, unknown }) => [rows, passed, failed, unknown];
const pool = ({ by_concurrency, cheapest_passing, ...total }) => ({
  counts: counts(total),
  by_concurrency: by_concurrency.map((entry) => [entry.concurrency, ...counts(entry)]),
  cheapest_passing: cheapest_passing.map((item) => [item.id, item.usd_per_million_output_tokens]),
});

test('installed tail-latency recipe evaluates actual P99 ITL and keeps unresolved rows', () => {
  const project = suite.project();
  const skill = suite.install('codex', project);
  const cookbook = readFileSync(join(skill, 'references/tco.md'), 'utf8');
  const section = cookbook.split('## Check a P99 ITL constraint\n')[1]?.split('\n## ')[0];
  const snippet = section?.match(
    /```bash\nnode --input-type=module - .* <<'JS'\n(?<code>[\s\S]*?)\nJS\n```/u,
  );
  assert.ok(snippet, 'the installed cookbook contains an executable P99 ITL recipe');
  const rows = [
    row(
      '438804',
      {
        p99_itl: 0.05700164780020714,
        p99_intvty: 50.79342177879253,
        output_tput_per_gpu: 1000,
      },
      { conc: 1024 },
    ),
    row(
      '434362',
      { p99_itl: 0.05607323992240702, p99_intvty: 53.10656552068859 },
      { hardware: 'mi355x', conc: 32 },
    ),
    row('below', { p99_itl: 0.019999, output_tput_per_gpu: 50 }, { conc: 1.5 }),
    row('boundary', { p99_itl: 0.02 }, { conc: 1 }),
    row('missing', {}, { conc: undefined }),
    row('null', { p99_itl: null }, { conc: null }),
    row('string', { p99_itl: '0.001' }, { conc: '8' }),
    row('negative', { p99_itl: -0.001 }, { conc: -1 }),
    row('overflow', { p99_itl: 'NONFINITE_FIXTURE' }, { conc: 0 }),
    row(
      'low-concurrency',
      { p99_itl: 0.01, output_tput_per_gpu: 100 },
      { conc: 1, spec_method: 'mtp' },
    ),
    row(
      'high-concurrency',
      { p99_itl: 0.001, output_tput_per_gpu: 200 },
      { conc: 2048, spec_method: 'none', disagg: true },
    ),
    row(
      'other-hardware',
      { p99_itl: 0.015, output_tput_per_gpu: 100 },
      { hardware: 'mi355x', conc: 128 },
    ),
    row(
      'withheld-deployment',
      { p99_itl: 0.001, output_tput_per_gpu: 100 },
      { hardware: 'vr200', disagg: undefined },
    ),
    row('other-workload', { p99_itl: 0.001 }, { isl: 1024 }),
  ];
  const input = join(project, 'history.body');
  const bytes = JSON.stringify(rows).replace('"NONFINITE_FIXTURE"', '1e400');
  writeFileSync(input, bytes);
  const result = succeeded(
    suite.node(['--input-type=module', '-', input], {
      cwd: project,
      input: snippet.groups.code,
    }),
  );
  const output = JSON.parse(result.stdout);
  assert.equal(output.matching_rows, 13);
  assert.deepEqual(
    output.rows.map(({ id, p99_itl_under_20ms }) => [id, p99_itl_under_20ms]),
    [
      ['438804', 'fail'],
      ['434362', 'fail'],
      ['below', 'pass'],
      ['boundary', 'fail'],
      ['missing', 'unknown'],
      ['null', 'unknown'],
      ['string', 'unknown'],
      ['negative', 'unknown'],
      ['overflow', 'unknown'],
      ['low-concurrency', 'pass'],
      ['high-concurrency', 'pass'],
      ['other-hardware', 'pass'],
      ['withheld-deployment', 'pass'],
    ],
  );
  assert.equal(output.rows[0].p99_itl_ms, 57.00164780020714);
  assert.equal(output.rows[1].p99_itl_ms, 56.07323992240702);
  assert.equal(output.rows[4].p99_itl_ms, null);
  assert.deepEqual(
    output.rows.map(({ concurrency }) => concurrency),
    [1024, 32, null, 1, null, null, null, null, null, 1, 2048, 128, 8],
  );
  const empty = { counts: [0, 0, 0, 0], by_concurrency: [], cheapest_passing: [] };
  assert.deepEqual(
    output.summary.map((entry) => ({
      hardware: entry.hardware,
      counts: counts(entry),
      one_pool: pool(entry.one_pool),
      disaggregated: pool(entry.disaggregated),
    })),
    [
      {
        hardware: 'b200',
        counts: [10, 3, 2, 5],
        one_pool: {
          counts: [9, 2, 2, 5],
          by_concurrency: [
            [null, 6, 1, 0, 5],
            [1, 2, 1, 1, 0],
            [1024, 1, 0, 1, 0],
          ],
          cheapest_passing: [
            ['low-concurrency', 10],
            ['below', 20],
          ],
        },
        disaggregated: {
          counts: [1, 1, 0, 0],
          by_concurrency: [[2048, 1, 1, 0, 0]],
          cheapest_passing: [['high-concurrency', 5]],
        },
      },
      {
        hardware: 'mi355x',
        counts: [2, 1, 1, 0],
        one_pool: {
          counts: [2, 1, 1, 0],
          by_concurrency: [
            [32, 1, 0, 1, 0],
            [128, 1, 1, 0, 0],
          ],
          cheapest_passing: [['other-hardware', 5]],
        },
        disaggregated: empty,
      },
      { hardware: 'vr200', counts: [1, 1, 0, 0], one_pool: empty, disaggregated: empty },
    ],
  );
  assert.equal(output.summary[0].one_pool.cheapest_passing[0].spec_method, 'mtp');
  assert.equal(output.summary[0].one_pool.cheapest_passing[0].recipe_fingerprint, null);
  for (const original of rows.slice(9, 12)) {
    const retained = output.rows.find(({ id }) => id === original.id);
    for (const [key, value] of Object.entries(original)) assert.deepEqual(retained[key], value);
  }
  assert.equal(output.rows[6].conc, '8', 'invalid raw concurrency is retained for diagnosis');
  assert.equal(output.rows[0].run_url, rows[0].run_url);
  assert.equal(readFileSync(input, 'utf8'), bytes, 'the complete capture remains unchanged');
});
