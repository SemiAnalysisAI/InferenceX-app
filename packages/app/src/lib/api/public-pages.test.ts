import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { GET } from '@/app/api/v1/site/route';
import { apiOperations, buildOpenApiDocument } from './api-documentation';
import { publicPages } from './public-pages';

// Keep exclusions explicit so a new page under an existing family still needs review.
const explorer = '/infx/agentic-workload-explorer';
const exclusions = [
  '/feedback', // User submissions are private and the form writes data.
  '/pwx/tutorial', // The full guide requires an unlocked PowerX session, unlike its published data views.
  // The separate ProxyTrace snapshot and individual request/session payloads are not published datasets.
  explorer,
  ...[
    'cache',
    'costs',
    'errors',
    'fast-mode',
    'graphs',
    'harnesses',
    'latency',
    'models',
    'platform',
    'proxy-health',
    'session-insights',
    'session-reuse',
    'sessions',
    'streaming',
    'tool-analytics',
    'traffic',
    'trends',
    'web-search',
  ].map((path) => `${explorer}/${path}`),
  `${explorer}/sessions/[id]`,
  ...[
    'conversation',
    'flamegraph',
    'flow',
    'prefill-vs-decode',
    'radix-tree',
    'raw',
    'statistics',
    'timeline',
    'tokens-over-time',
  ].map((path) => `${explorer}/sessions/[id]/${path}`),
];

describe('public page coverage', () => {
  it('requires a published read or an explicit exclusion for every page, in both locales', () => {
    const patterns = publicPages.map((page) => page.pattern);
    const expected = [...patterns, ...exclusions].toSorted();
    expect(new Set(expected).size).toBe(expected.length);
    const pages = readdirSync('src/app', { recursive: true, encoding: 'utf8' })
      .filter((path) => path.endsWith('/page.tsx') && path !== 'zh/[...notFound]/page.tsx')
      .map((path) =>
        path
          .split('/')
          .slice(0, -1)
          .filter((segment) => !segment.startsWith('('))
          .join('/'),
      );
    for (const locale of ['en', 'zh']) {
      const actual = pages
        .filter((path) => (path === 'zh' || path.startsWith('zh/')) === (locale === 'zh'))
        .map((path) => `/${path.replace(/^zh(?:\/|$)/u, '')}`);
      expect(actual.toSorted()).toEqual(expected);
    }
  });

  it.each(['en', 'zh'])(
    'publishes the landing comparison and supporting reads in %s',
    async (locale) => {
      const response = await GET(new Request(`https://example.org/api/v1/site?locale=${locale}`));
      expect(response.status).toBe(200);
      const { pages, params } = await response.json();
      expect(params.locale).toBe(locale);
      // Both languages use the canonical English path pattern.
      expect(pages).toContainEqual({
        pattern: '/',
        reads: [
          '/api/v1/news',
          '/api/v1/views/compare',
          '/api/v1/views/submissions',
          '/api/v1/views/inference',
        ],
      });
    },
  );

  it('maps pages only to public GETs and keeps all public parameters discoverable', async () => {
    const response = await GET(new Request('https://example.org/api/v1/site?locale=zh'));
    expect(response.status).toBe(200);
    const body = await response.json();
    const paths = buildOpenApiDocument().paths;
    for (const page of publicPages) {
      expect(page.reads.length).toBeGreaterThan(0);
      for (const read of page.reads) {
        if (read !== body.openapi) expect(paths[read]).toHaveProperty('get');
      }
    }
    expect(body.operations).toEqual(
      apiOperations.map((op) => ({
        id: op.id,
        path: op.path,
        summary: op.summary.zh,
        parameters: op.parameters.map((p) => p.name),
      })),
    );
    expect(JSON.stringify(body)).not.toMatch(
      /news\/notify|\/feedback|\/invalidate|\/unofficial-run|agentic-workload-explorer/u,
    );
    expect(body.pages).toContainEqual({ pattern: '/news', reads: ['/api/v1/news'] });
    expect(body.pages).toContainEqual({
      pattern: '/news/[slug]',
      reads: ['/api/v1/news/{slug}', '/api/v1/views/inference'],
    });
    for (const family of [
      'compare',
      'compare-per-dollar',
      'compare-precision',
      'compare-spec-decode',
    ])
      expect(body.pages).toContainEqual({
        pattern: `/${family}/[slug]`,
        reads: ['/api/v1/views/compare', '/api/v1/views/options'],
      });
    const bad = await GET(new Request('https://example.org/api/v1/site?locale=fr'));
    expect(bad.status).toBe(400);
  });
});
