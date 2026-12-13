/**
 * The Blackwell microbenchmark views. They cover the SemiAnalysis article "Dissecting Nvidia
 * Blackwell" and read the result files of the microbench-blackwell repository. The menu lists them
 * under two sections: the memory subsystem (the ways a kernel loads HBM data into shared memory,
 * led by the comparison of the two) and compute (the tensor core). After the sections comes TPC
 * Skyline, a view of its own that stands at the level of the section titles: the measured TPC
 * groupings and the SM-to-SM L2 latency differences, which the app measured itself rather than
 * read from the repository. The B200 core memory-access profile follows it, also on its own: the
 * SM-to-SM matrix as the page the former `/ubx/sm-l2-distance` opens. This module holds no
 * measurement data, so the hub can import it on every uBenchX route.
 */
export const BLACKWELL_TEST_GROUPS = ['memory', 'compute'] as const;

export type BlackwellTestGroup = (typeof BLACKWELL_TEST_GROUPS)[number];

export const BLACKWELL_TESTS = [
  { slug: 'async-copy-vs-tma', group: 'memory' },
  { slug: 'async-copy', group: 'memory' },
  { slug: 'tma', group: 'memory' },
  { slug: 'tma-multicast', group: 'memory' },
  { slug: 'mma', group: 'compute' },
  { slug: 'mma-in-flight', group: 'compute' },
  { slug: 'tpc-skyline', group: null },
  { slug: 'core-memory-profile', group: null },
] as const satisfies readonly {
  slug: string;
  /** The menu section of the view; `null` for a view of its own, listed after the sections. */
  group: BlackwellTestGroup | null;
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
