/**
 * The Rubin microbenchmark views, in menu order. This module holds no measurement data, so the hub
 * can import it on every uBenchX route.
 */
export const RUBIN_TESTS = [
  { slug: 'mma-best-k' },
  { slug: 'sm-l2-latency' },
  { slug: 'latency-sweep' },
  { slug: 'mma-shapes' },
  { slug: 'power-throttling' },
] as const;

export type RubinTestSlug = (typeof RUBIN_TESTS)[number]['slug'];

export const RUBIN_TEST_SLUGS: readonly RubinTestSlug[] = RUBIN_TESTS.map((test) => test.slug);

/** The view the hub's benchmark-set switcher opens when Rubin is chosen. */
export const RUBIN_DEFAULT_TEST: RubinTestSlug = RUBIN_TESTS[0].slug;

export function rubinTestPath(slug: RubinTestSlug): string {
  return `/ubx/rubin/${slug}`;
}
