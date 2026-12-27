import { hasZhSibling, type Locale, zhPath } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE, DASHBOARD_ROUTES, getDashboardRoute } from '@/lib/routing/dashboard-routes';

import { extractSections, type SeedPage } from './extract';
import type { SearchDoc } from './search-index';

export const PREBUILT_INDEX_VERSION = 1;
export const MAX_INDEXED_PAGES = 160;
export const MAX_HTML_BYTES = 2_500_000;

const CORE_PATHS = [
  '/',
  AGENTX_ROUTE.path,
  getDashboardRoute('evaluation').path,
  getDashboardRoute('submissions').path,
  '/overview',
  '/about',
  '/blog',
  '/ubx',
];

export function prebuiltIndexUrl(locale: Locale): string {
  return `/site-search/${locale}.json`;
}

export interface PrebuiltIndex {
  version: typeof PREBUILT_INDEX_VERSION;
  locale: Locale;
  /** English path of every page in the corpus, including pages that only have a seed doc. */
  paths: string[];
  docs: SearchDoc[];
}

/** Pages search covers, in priority order: primary dashboard tabs, core pages, then llms.txt. */
export function corpusPaths(seeds: readonly SeedPage[]): string[] {
  const paths = new Set<string>();
  for (const route of DASHBOARD_ROUTES) {
    if (route.indexable && (route.navGroup === 'primary' || route.navGroup === 'merged')) {
      paths.add(route.path);
    }
  }
  for (const path of CORE_PATHS) paths.add(path);
  for (const seed of seeds) paths.add(seed.path);
  return [...paths].slice(0, MAX_INDEXED_PAGES);
}

export function seedDoc(page: SeedPage): SearchDoc {
  return {
    url: page.path,
    pageTitle: page.title,
    text: [page.description, page.group].filter(Boolean).join(' · '),
    source: 'seed',
  };
}

export function zhCandidate(path: string, locale: Locale): string | null {
  if (locale !== 'zh' || !hasZhSibling(path)) return null;
  return zhPath(path);
}

export function canonicalPath(path: string): string {
  if (path === '/zh') return '/';
  return path.startsWith('/zh/') ? path.slice(3) : path;
}

export interface RenderedPage {
  html: string;
  /** Final path after redirects. */
  path: string;
}

/**
 * Indexes rendered pages once, at build time. `render` returns the HTML a visitor would get for a
 * path (following redirects) or null when there is none; `parse` turns HTML into an inert Document.
 */
export async function buildPrebuiltIndex({
  locale,
  seeds,
  render,
  parse,
}: {
  locale: Locale;
  seeds: readonly SeedPage[];
  render: (path: string) => RenderedPage | null | Promise<RenderedPage | null>;
  parse: (html: string) => Document;
}): Promise<PrebuiltIndex> {
  const seedByPath = new Map(seeds.map((seed) => [seed.path, seed]));
  const paths = corpusPaths(seeds);
  const pages = new Map<string, SearchDoc[]>();
  const indexed = new Set<string>();

  for (const path of paths) {
    if (indexed.has(path)) continue;
    const zh = zhCandidate(path, locale);
    let page: RenderedPage | null = null;
    if (zh) {
      page = await render(zh);
      if (page && page.path !== zh && !page.path.startsWith(`${zh}/`)) page = null;
    }
    page ??= await render(path);
    const seed = seedByPath.get(path);
    if (page === null || page.html.length > MAX_HTML_BYTES) {
      if (seed) pages.set(path, [seedDoc(seed)]);
      indexed.add(path);
      continue;
    }
    const finalCanonical = canonicalPath(page.path);
    indexed.add(path);
    if (finalCanonical !== path && indexed.has(finalCanonical)) continue;
    const docs = extractSections(parse(page.html), page.path);
    if (docs.length === 0) {
      if (seed) pages.set(path, [seedDoc(seed)]);
      continue;
    }
    if (seed) for (const doc of docs) if (doc.pageTitle === page.path) doc.pageTitle = seed.title;
    pages.delete(path);
    pages.set(page.path, docs);
    indexed.add(finalCanonical);
  }

  return {
    version: PREBUILT_INDEX_VERSION,
    locale,
    paths: [...indexed],
    docs: [...pages.values()].flat(),
  };
}

export function isPrebuiltIndex(value: unknown, locale: Locale): value is PrebuiltIndex {
  if (typeof value !== 'object' || value === null) return false;
  const index = value as Partial<PrebuiltIndex>;
  return (
    index.version === PREBUILT_INDEX_VERSION &&
    index.locale === locale &&
    Array.isArray(index.paths) &&
    Array.isArray(index.docs)
  );
}
