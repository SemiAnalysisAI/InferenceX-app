/**
 * The Trainium3 microbenchmark views and the pages that draw them. The views follow the order of
 * the SemiAnalysis Trainium3 article (Section 2: Microbenchmarks) in three groups: memory, compute
 * (the tensor engine and the transcendental functions) and communication (the collectives, the
 * topology and its heatmaps). The menu lists one page per group, and a page draws the views of
 * its group one after another, each with its own controls. This module holds no measurement
 * data, so the hub can import it on every uBenchX route.
 */
export const TRAINIUM3_TEST_GROUPS = ['memory', 'compute', 'communication'] as const;

export type Trainium3TestGroup = (typeof TRAINIUM3_TEST_GROUPS)[number];

export const TRAINIUM3_TESTS = [
  { slug: 'hbm-bandwidth', group: 'memory' },
  { slug: 'psum-sbuf-bandwidth', group: 'memory' },
  { slug: 'systolic-array', group: 'compute' },
  { slug: 'matmul-performance', group: 'compute' },
  { slug: 'power-throttling', group: 'compute' },
  { slug: 'transcendental-functions', group: 'compute' },
  { slug: 'intra-lnc-communication', group: 'communication', unlisted: true },
  { slug: 'collectives', group: 'communication' },
  { slug: 'topology', group: 'communication' },
  { slug: 'heatmap', group: 'communication' },
] as const satisfies readonly {
  slug: string;
  group: Trainium3TestGroup;
  /** On no page of the menu. The view stays on a page of its own and its result in the API. */
  unlisted?: true;
}[];

export type Trainium3TestSlug = (typeof TRAINIUM3_TESTS)[number]['slug'];

export const TRAINIUM3_TEST_SLUGS: readonly Trainium3TestSlug[] = TRAINIUM3_TESTS.map(
  (test) => test.slug,
);

/** The pages of the menu, one per group, in menu order. */
export const TRAINIUM3_PAGES = [
  { slug: 'memory-bandwidth', group: 'memory' },
  { slug: 'compute-throughput', group: 'compute' },
  { slug: 'communication-bandwidth', group: 'communication' },
] as const satisfies readonly { slug: string; group: Trainium3TestGroup }[];

export type Trainium3PageSlug = (typeof TRAINIUM3_PAGES)[number]['slug'];

export const TRAINIUM3_PAGE_SLUGS: readonly Trainium3PageSlug[] = TRAINIUM3_PAGES.map(
  (page) => page.slug,
);

/** The views kept out of the pages: each stays on a page of its own, at its own slug. */
export const TRAINIUM3_UNLISTED_TESTS = TRAINIUM3_TESTS.filter(
  (test): test is Extract<(typeof TRAINIUM3_TESTS)[number], { unlisted: true }> =>
    'unlisted' in test,
);

export type Trainium3UnlistedSlug = (typeof TRAINIUM3_UNLISTED_TESTS)[number]['slug'];

/** What the hub's menu can name: a page, or the page of an unlisted view. */
export type Trainium3MenuSlug = Trainium3PageSlug | Trainium3UnlistedSlug;

/** The views a page draws, in order: the listed views of its group. */
export function trainium3PageTests(page: Trainium3PageSlug): Trainium3TestSlug[] {
  const { group } = TRAINIUM3_PAGES.find((candidate) => candidate.slug === page)!;
  return TRAINIUM3_TESTS.filter((test) => test.group === group && !('unlisted' in test)).map(
    (test) => test.slug,
  );
}

/**
 * The entries the menu of a page offers, in menu order: every page, and the page's own view when
 * that one is unlisted, so the selector always names the page the reader is on.
 */
export function trainium3MenuEntries(current?: Trainium3MenuSlug): Trainium3MenuSlug[] {
  const unlisted = TRAINIUM3_UNLISTED_TESTS.find((test) => test.slug === current);
  return unlisted ? [...TRAINIUM3_PAGE_SLUGS, unlisted.slug] : [...TRAINIUM3_PAGE_SLUGS];
}

/** The page the hub's benchmark-set switcher opens when Trainium3 is chosen: the first of the menu. */
export const TRAINIUM3_DEFAULT_PAGE: Trainium3PageSlug = TRAINIUM3_PAGES[0].slug;

export const TRAINIUM3_ROUTE_PREFIX = '/ubx/trainium3';

/** The path of a menu entry: a page, or the page of an unlisted view. */
export function trainium3PagePath(slug: Trainium3MenuSlug): string {
  return `${TRAINIUM3_ROUTE_PREFIX}/${slug}`;
}

/**
 * Where a view is drawn: its section on the page of its group, which the view's slug anchors, or
 * its own page when it is unlisted.
 */
export function trainium3TestPath(slug: Trainium3TestSlug): string {
  const test = TRAINIUM3_TESTS.find((candidate) => candidate.slug === slug)!;
  if ('unlisted' in test) return trainium3PagePath(test.slug);
  const page = TRAINIUM3_PAGES.find((candidate) => candidate.group === test.group)!;
  return `${trainium3PagePath(page.slug)}#${slug}`;
}
