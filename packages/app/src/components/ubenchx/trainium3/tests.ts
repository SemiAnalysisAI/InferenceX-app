/**
 * The Trainium3 microbenchmark menu. It follows the order of the SemiAnalysis Trainium3 article
 * (Section 2: Microbenchmarks). This module holds no measurement data, so the hub can import it on
 * every uBenchX route.
 */
export const TRAINIUM3_TEST_GROUPS = [
  'memory',
  'tensorEngine',
  'transcendental',
  'communication',
  'topology',
] as const;

export type Trainium3TestGroup = (typeof TRAINIUM3_TEST_GROUPS)[number];

export const TRAINIUM3_TESTS = [
  { slug: 'hbm-bandwidth', group: 'memory' },
  { slug: 'psum-sbuf-bandwidth', group: 'memory' },
  { slug: 'systolic-array', group: 'tensorEngine' },
  { slug: 'matmul-performance', group: 'tensorEngine' },
  { slug: 'power-throttling', group: 'tensorEngine' },
  { slug: 'transcendental-functions', group: 'transcendental' },
  { slug: 'intra-lnc-communication', group: 'communication' },
  { slug: 'collectives', group: 'communication' },
  { slug: 'topology', group: 'topology' },
] as const satisfies readonly {
  slug: string;
  group: Trainium3TestGroup;
}[];

export type Trainium3TestSlug = (typeof TRAINIUM3_TESTS)[number]['slug'];

export const TRAINIUM3_TEST_SLUGS: readonly Trainium3TestSlug[] = TRAINIUM3_TESTS.map(
  (test) => test.slug,
);

/** The view the hub's benchmark-set switcher opens when Trainium3 is chosen. */
export const TRAINIUM3_DEFAULT_TEST: Trainium3TestSlug = TRAINIUM3_TESTS[0].slug;

/**
 * Whether a view is in the menu. Views are added one by one, so a note that links to another view
 * checks this first instead of linking to a page that does not exist yet.
 */
export function hasTrainium3Test(slug: string): boolean {
  return TRAINIUM3_TEST_SLUGS.some((candidate) => candidate === slug);
}

export const TRAINIUM3_ROUTE_PREFIX = '/ubx/trainium3';

export function trainium3TestPath(slug: Trainium3TestSlug): string {
  return `${TRAINIUM3_ROUTE_PREFIX}/${slug}`;
}
