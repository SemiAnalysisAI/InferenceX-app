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
  { slug: 'intra-chip-collectives', group: 'communication' },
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

export const TRAINIUM3_ROUTE_PREFIX = '/ubx/trainium3';

export function trainium3TestPath(slug: Trainium3TestSlug): string {
  return `${TRAINIUM3_ROUTE_PREFIX}/${slug}`;
}
