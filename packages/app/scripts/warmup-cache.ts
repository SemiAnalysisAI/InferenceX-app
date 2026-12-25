import { MODEL_OPTIONS, SCENARIO_OPTIONS } from '@/lib/catalog/data-mappings';
import { scenarioToIslOsl } from '@semianalysisai/inferencex-constants';
import { createAdminSql } from '@semianalysisai/inferencex-db/etl/db-utils';

const MODELS = MODEL_OPTIONS;
const SEQUENCES = SCENARIO_OPTIONS.map((s) => scenarioToIslOsl(s)).filter(
  (s): s is { isl: number; osl: number } => s !== null,
);

const LARGE_RESULT_REQUESTS = 500_000;

// `--dashboard` warms only what dashboards request on first load (after a
// deploy or an ingest); the default also walks history and recent dates.
// `--large-results` only prepares the detail pages of very large AgentX results.
const args = process.argv.slice(2).filter((a) => a !== '--');
const dashboardOnly = args.includes('--dashboard');
const largeResultsOnly = args.includes('--large-results');
const rawUrl = args.find((a) => !a.startsWith('--')) ?? 'http://localhost:3000';
const origin = new URL(rawUrl).origin;
const bypassSecret = process.env.VERCEL_PROTECTION_BYPASS_SECRET;
// The CDN caches one variant per Accept-Encoding, so warm the one browsers ask for.
const headers: Record<string, string> = {
  'Accept-Encoding': 'gzip, deflate, br, zstd',
  ...(bypassSecret ? { 'x-vercel-protection-bypass': bypassSecret } : {}),
};
// After an ingest the CDN may still hold the stale payload; this asks it to revalidate first.
const freshHeaders = { ...headers, Pragma: 'no-cache', 'Cache-Control': 'no-cache' };

let total = 0;
let ok = 0;
let failed = 0;

/** Build the URL exactly as `lib/api/api.ts` does, so it shares the browser's cache key. */
function apiPath(path: string, params: Record<string, string> = {}): string {
  const search = new URLSearchParams(params).toString();
  return search ? `${path}?${search}` : path;
}

async function hit(path: string, init?: RequestInit): Promise<void> {
  const url = `${origin}${path}`;
  total++;
  try {
    const start = performance.now();
    const res = await fetch(url, { headers, ...init });
    // The CDN only stores a streamed response that was read to the end.
    await res.arrayBuffer();
    const ms = Math.round(performance.now() - start);
    if (res.ok || res.status === 307) {
      ok++;
      console.log(`  ✓ ${path}  (${ms}ms${res.status === 307 ? ', stored' : ''})`);
    } else {
      failed++;
      console.log(`  ✗ ${path}  ${res.status} (${ms}ms)`);
    }
  } catch (error) {
    failed++;
    console.log(`  ✗ ${path}  ${(error as Error).message}`);
  }
}

async function hitBatched(paths: string[]): Promise<void> {
  for (let i = 0; i < paths.length; i += 4) {
    await Promise.all(paths.slice(i, i + 4).map((p) => hit(p)));
  }
}

async function availableDates(): Promise<{ all: string[]; latestPerModel: string[] }> {
  try {
    const res = await fetch(`${origin}/api/v1/availability`, { headers: freshHeaders });
    if (!res.ok) return { all: [], latestPerModel: [] };
    const rows = (await res.json()) as { model: string; date: string }[];
    const latest = new Map<string, string>();
    for (const row of rows) {
      if (row.date > (latest.get(row.model) ?? '')) latest.set(row.model, row.date);
    }
    return {
      all: [...new Set(rows.map((r) => r.date))].toSorted().toReversed(),
      latestPerModel: [...new Set(latest.values())].toSorted().toReversed(),
    };
  } catch {
    return { all: [], latestPerModel: [] };
  }
}

/**
 * The first request for a very large run computes its response for up to 30 s and stores it. That
 * takes up to 1.3 GB of server memory, so they go one at a time. A stored one only redirects.
 */
async function prepareLargeResults(): Promise<void> {
  const sql = createAdminSql({ max: 1 });
  const results = await sql<{ id: string }[]>`
    select br.id
    from benchmark_results br
    join agentic_trace_replay atr on atr.id = br.trace_replay_id
    where atr.request_count > ${LARGE_RESULT_REQUESTS}
    order by br.id desc
  `;
  await sql.end();
  // Stale redirects would answer at once and leave the CDN to refresh every result in parallel.
  const init: RequestInit = { headers: freshHeaders, redirect: 'manual' };
  for (const { id } of results) {
    await hit(apiPath('/api/v1/request-chart-data', { id, charts: '1' }), init);
    await hit(apiPath('/api/v1/request-timeline-lanes', { id }), init);
  }
}

async function warmDashboards(): Promise<void> {
  console.log('Singleton endpoints:');
  await Promise.all([
    hit('/api/v1/availability'),
    hit('/api/v1/availability/compact'),
    hit('/api/v1/benchmark-presence'),
    hit('/api/v1/reliability'),
    hit('/api/v1/reliability/daily'),
    hit('/api/v1/evaluations'),
    hit('/api/v1/evaluations/compact'),
    hit('/api/v1/submissions'),
  ]);

  console.log('\nBenchmarks (latest) per model:');
  await hitBatched(MODELS.map((model) => apiPath('/api/v1/benchmarks', { model })));

  const dates = await availableDates();
  // Dashboards ask for the latest run date of the selected model.
  console.log('\nWorkflow info (latest date of each model):');
  await hitBatched(dates.latestPerModel.map((date) => apiPath('/api/v1/workflow-info', { date })));

  if (!dashboardOnly) {
    console.log('\nBenchmark history (published and trends) per model × sequence:');
    await hitBatched(
      MODELS.flatMap((model) =>
        SEQUENCES.flatMap(({ isl, osl }) =>
          ['/api/v1/benchmarks/history', '/api/v1/benchmarks/history/trends'].map((path) =>
            apiPath(path, { model, isl: String(isl), osl: String(osl) }),
          ),
        ),
      ),
    );

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 60);
    const cutoffStr = cutoff.toISOString().split('T')[0]!;
    const recentDates = dates.all.filter((d) => d >= cutoffStr);

    console.log('\nBenchmarks per model × date (exact):');
    await hitBatched(
      MODELS.flatMap((model) =>
        recentDates.map((date) => apiPath('/api/v1/benchmarks', { model, date, exact: 'true' })),
      ),
    );

    console.log(`\nWorkflow info (${recentDates.length} dates from availability):`);
    await hitBatched(recentDates.map((date) => apiPath('/api/v1/workflow-info', { date })));
  }
}

async function warmupCaches() {
  const start = performance.now();
  const target = largeResultsOnly ? ' large results' : dashboardOnly ? ' dashboards' : '';
  console.log(`Warming up${target}: ${origin}\n`);
  await (largeResultsOnly ? prepareLargeResults() : warmDashboards());

  const elapsed = ((performance.now() - start) / 1000).toFixed(1);
  console.log(`\nDone: ${ok}/${total} succeeded, ${failed} failed (${elapsed}s)`);
  if (failed > 0) {
    throw new Error(`${failed} cache warmup request${failed === 1 ? '' : 's'} failed`);
  }
}

warmupCaches().catch((error) => {
  console.error('warmup-cache failed:', error);
  process.exitCode = 1;
});
