/**
 * The Blackwell microbenchmark views. They follow the order of the SemiAnalysis article
 * "Dissecting Nvidia Blackwell" and read the result files of the microbench-blackwell repository.
 * The menu lists them under two sections: memory (the ways a kernel loads HBM data into shared
 * memory) and compute (the tensor core). This module holds no measurement data, so the hub can
 * import it on every uBenchX route.
 */
export const BLACKWELL_TEST_GROUPS = ['memory', 'compute'] as const;

export type BlackwellTestGroup = (typeof BLACKWELL_TEST_GROUPS)[number];

export const BLACKWELL_TESTS = [
  { slug: 'async-copy', group: 'memory' },
  { slug: 'tma', group: 'memory' },
  { slug: 'async-copy-vs-tma', group: 'memory' },
  { slug: 'tma-multicast', group: 'memory' },
] as const satisfies readonly {
  slug: string;
  group: BlackwellTestGroup;
}[];

export type BlackwellTestSlug = (typeof BLACKWELL_TESTS)[number]['slug'];

export const BLACKWELL_TEST_SLUGS: readonly BlackwellTestSlug[] = BLACKWELL_TESTS.map(
  (test) => test.slug,
);

/** The view the hub's benchmark-set switcher opens when Blackwell is chosen: the first of the menu. */
export const BLACKWELL_DEFAULT_TEST: BlackwellTestSlug = BLACKWELL_TESTS[0].slug;

export const BLACKWELL_ROUTE_PREFIX = '/ubx/blackwell';

export function blackwellTestPath(slug: BlackwellTestSlug): string {
  return `${BLACKWELL_ROUTE_PREFIX}/${slug}`;
}
