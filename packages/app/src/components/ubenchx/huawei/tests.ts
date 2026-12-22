/**
 * The Huawei Ascend 950PR microbenchmark views. The menu lists them under two sections: memory
 * and compute; a section without a view is left out of the menu. This module holds no measurement
 * data, so the hub can import it on every uBenchX route.
 */
export const HUAWEI_TEST_GROUPS = ['memory', 'compute'] as const;

export type HuaweiTestGroup = (typeof HUAWEI_TEST_GROUPS)[number];

export const HUAWEI_TESTS = [
  { slug: 'concurrent-pointer-chases', group: 'memory' },
  { slug: 'core-memory-profile', group: 'memory' },
  { slug: 'die-sharing-groups', group: 'memory' },
  { slug: 'gemm', group: 'compute' },
  { slug: 'aicpu-offload', group: 'compute' },
] as const satisfies readonly {
  slug: string;
  group: HuaweiTestGroup;
}[];

export type HuaweiTestSlug = (typeof HUAWEI_TESTS)[number]['slug'];

export const HUAWEI_TEST_SLUGS: readonly HuaweiTestSlug[] = HUAWEI_TESTS.map((test) => test.slug);

/** The view the hub's benchmark-set switcher opens when Ascend 950PR is chosen: the first of the menu. */
export const HUAWEI_DEFAULT_TEST: HuaweiTestSlug = HUAWEI_TESTS[0].slug;

export const HUAWEI_ROUTE_PREFIX = '/ubx/huawei';

export function huaweiTestPath(slug: HuaweiTestSlug): string {
  return `${HUAWEI_ROUTE_PREFIX}/${slug}`;
}
