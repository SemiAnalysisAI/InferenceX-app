import { BLACKWELL_TEST_SLUGS, blackwellTestPath } from '@/components/ubenchx/blackwell/tests';
import { HUAWEI_TEST_SLUGS, huaweiTestPath } from '@/components/ubenchx/huawei/tests';
import { RUBIN_TEST_SLUGS, rubinTestPath } from '@/components/ubenchx/rubin/tests';
import { TRAINIUM3_TEST_SLUGS, trainium3TestPath } from '@/components/ubenchx/trainium3/tests';
import {
  AGENTX_ROUTE,
  DASHBOARD_ROUTES,
  getDashboardRoute,
  UBENCHX_ROUTE,
} from '@/lib/routing/dashboard-routes';
import { DASHBOARD_API_COVERAGE } from '@/lib/views-api/registry';

const api = (key: string) => `/api/v1/${key}`;
const view = (key: string) => api(`views/${key}`);
const content = api('content');
const inference = view('inference');
const agentx = AGENTX_ROUTE.path;
const page = (pattern: string, ...reads: string[]) => ({ pattern, reads });

// Page patterns use the English App Router segments. Their /zh siblings use the same reads.
export const publicPages = [
  page('/', api('news'), view('compare'), view('submissions'), inference),
  page('/api', '/api/openapi.json', api('site')),
  page('/news', api('news')),
  page('/news/[slug]', api('news/{slug}'), inference),
  ...[
    '/about',
    '/land-acknowledgement',
    '/quotes',
    '/vgx/quality',
    ...['methodology', 'quickstart', 'telemetry', 'optimizations', 'optimizations/[framework]'].map(
      (key) => `${agentx}/${key}`,
    ),
  ].map((path) => page(path, content)),
  ...['blog', 'glossary', 'whitepaper', 'hardware', 'chips', 'model'].flatMap((key) => {
    const reads = [content];
    if (key === 'model') reads.push(view('model-architectures'), inference);
    if (key === 'chips') reads.push(view('gpu-specs'), inference);
    return [page(`/${key}`, ...reads), page(`/${key}/[slug]`, ...reads)];
  }),
  page('/embed/model/[slug]', inference, view('model-architectures')),
  page('/overview', view('overview')),
  page('/run', api('run-pages')),
  page('/run/[slug]', api('run-pages')),
  page('/rankings', view('rankings')),
  page('/rankings/[slug]', view('rankings')),
  ...['/compare', '/compare-per-dollar', '/compare-precision', '/compare-spec-decode'].flatMap(
    (path) =>
      ['', '/[slug]', '/[slug]/[scenario]'].map((suffix) =>
        page(path + suffix, view('compare'), view('options')),
      ),
  ),
  page(agentx, api('datasets')),
  page(`${agentx}/[slug]`, api('datasets/{slug}'), api('datasets/{slug}/conversations')),
  page(`${agentx}/[slug]/conversations/[convId]`, api('datasets/{slug}/conversations/{convId}')),
  page(
    `${getDashboardRoute('inference').path}/logs/[id]`,
    api('server-log-files'),
    api('server-log'),
    api('server-log-search'),
  ),
  page(
    `${getDashboardRoute('inference').path}/agentic`,
    api('benchmarks'),
    api('agentic-aggregates'),
    view('agentx-catalog'),
  ),
  page(
    `${getDashboardRoute('inference').path}/agentic/[id]`,
    view('agentx-point'),
    api('request-timeline'),
    api('derived-agentic-metrics'),
    api('trace-histograms'),
    api('trace-server-metrics'),
    api('gpu-metrics-point/stats'),
  ),
  ...['mem-bw', 'sm-l2-distance', 'tpc-skyline', 'core-memory-profiles'].map((test) =>
    page(`${UBENCHX_ROUTE.path}/${test}`, view('ubenchx')),
  ),
  ...TRAINIUM3_TEST_SLUGS.map((test) => page(trainium3TestPath(test), view('ubenchx'))),
  ...BLACKWELL_TEST_SLUGS.map((test) => page(blackwellTestPath(test), view('ubenchx'))),
  ...RUBIN_TEST_SLUGS.map((test) => page(rubinTestPath(test), view('ubenchx'))),
  ...HUAWEI_TEST_SLUGS.map((test) => page(huaweiTestPath(test), view('ubenchx'))),
  ...DASHBOARD_ROUTES.flatMap(({ key, path }) => {
    const coverage = DASHBOARD_API_COVERAGE[key];
    if (!('view' in coverage)) return [];
    const reads = [view(coverage.view)];
    const paths: string[] = [path];
    if (
      [
        'inference',
        'historical',
        'calculator',
        'profit-estimator',
        'profit-estimator-per-gigawatt',
      ].includes(key)
    ) {
      paths.push(`${path}/[model]`);
    }
    if (key.startsWith('profit-estimator')) paths.push(`${path}/[model]/[...filters]`);
    if (key === 'operatorx') paths.push(`${path}/[category]`);
    if (key === 'powerx') reads.push(view('powerx-rating'), view('video'));
    if (key === 'evaluation')
      reads.push(api('evaluations'), api('evaluations/{evalResultId}/samples'));
    if (key === 'inference') reads.push(view('options'), api('benchmarks'), api('reproduce'));
    return paths.map((pattern) => page(pattern, ...reads));
  }),
];
