/**
 * The Trainium3 microbenchmark views, in menu order. They follow the SemiAnalysis Trainium3 article
 * (Section 2: Microbenchmarks) with one exception: the compute section opens on the matmul
 * measurements, and the systolic array model that explains them comes second. The menu lists the
 * views not marked `unlisted` under three sections: memory, compute (the tensor engine and the
 * transcendental functions) and communication (the collectives, the topology and its heatmaps).
 * This module holds no measurement data, so the hub can import it on every uBenchX route.
 */
export const TRAINIUM3_TEST_GROUPS = ['memory', 'compute', 'communication'] as const;

export type Trainium3TestGroup = (typeof TRAINIUM3_TEST_GROUPS)[number];

export const TRAINIUM3_TESTS = [
  { slug: 'hbm-bandwidth', group: 'memory' },
  { slug: 'psum-sbuf-bandwidth', group: 'memory' },
  { slug: 'matmul-performance', group: 'compute' },
  { slug: 'systolic-array', group: 'compute' },
  { slug: 'power-throttling', group: 'compute' },
  { slug: 'transcendental-functions', group: 'compute' },
  { slug: 'intra-lnc-communication', group: 'communication', unlisted: true },
  { slug: 'collectives', group: 'communication' },
  { slug: 'topology', group: 'communication' },
  { slug: 'heatmap', group: 'communication' },
] as const satisfies readonly {
  slug: string;
  group: Trainium3TestGroup;
  /** Out of the menu. The page stays at its URL and its result stays in the API. */
  unlisted?: true;
}[];

export type Trainium3TestSlug = (typeof TRAINIUM3_TESTS)[number]['slug'];

export const TRAINIUM3_TEST_SLUGS: readonly Trainium3TestSlug[] = TRAINIUM3_TESTS.map(
  (test) => test.slug,
);

/**
 * The views the menu of a page offers, in menu order: every listed view, and the page's own view
 * when that one is unlisted, so the selector always names the page the reader is on.
 */
export function trainium3MenuTests(current?: Trainium3TestSlug) {
  return TRAINIUM3_TESTS.filter((test) => !('unlisted' in test) || test.slug === current);
}

/** The view the hub's benchmark-set switcher opens when Trainium3 is chosen: the first of the menu. */
export const TRAINIUM3_DEFAULT_TEST: Trainium3TestSlug = trainium3MenuTests()[0].slug;

export const TRAINIUM3_ROUTE_PREFIX = '/ubx/trainium3';

export function trainium3TestPath(slug: Trainium3TestSlug): string {
  return `${TRAINIUM3_ROUTE_PREFIX}/${slug}`;
}
