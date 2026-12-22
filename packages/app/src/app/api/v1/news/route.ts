import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { siteLocale, SITE_HEADERS } from '@/lib/api/site-params';
import { isZhPathname, localePath } from '@/lib/i18n/i18n';
import { getAllNews, NEWS_TAGS, newsAnchorUrl, newsEntryHref } from '@/lib/news/news';
import { newsFacets, newsFilterOptions, newsLogos } from '@/lib/news/news-facets';
import { newsSelection } from '@/lib/news/news-selection';
import { runViewsRoute, ViewsApiParamError } from '@/lib/views-api/errors';

export function GET(request: Request): Promise<Response> {
  return runViewsRoute('news', () => {
    const search = new URL(request.url).searchParams;
    const locale = siteLocale(search, ['tag', 'id', 'engine', 'vendor']);
    const tag = search.get('tag');
    const id = search.get('id');
    if (tag !== null && !Object.hasOwn(NEWS_TAGS, tag)) {
      throw new ViewsApiParamError('tag', 'Unknown news tag', Object.keys(NEWS_TAGS));
    }
    const all = getAllNews().map((entry) => ({ entry, facets: newsFacets(entry) }));
    const options = newsFilterOptions(all);
    const engine = newsSelection(search, 'engine', options.engines);
    const vendor = newsSelection(search, 'vendor', options.vendors);
    const entries = all
      .filter(
        ({ entry, facets }) =>
          (!tag || entry.tag === tag) &&
          (!id || entry.id === id) &&
          (engine.length === 0 || facets.engines.some((value) => engine.includes(value))) &&
          (vendor.length === 0 ||
            facets.vendors.some((value) => vendor.includes(value.toLowerCase()))),
      )
      .map(({ entry, facets }) => {
        const { src, badge } = newsLogos(entry);
        const href = newsEntryHref(entry);
        const anchor = newsAnchorUrl(entry.id, locale);
        const target =
          href?.startsWith('/') && !isZhPathname(href) ? localePath(href, locale) : href;
        return {
          id: entry.id,
          date: entry.date,
          tag: entry.tag,
          tagLabel: NEWS_TAGS[entry.tag][locale],
          ...entry[locale],
          anchor,
          url: target ? new URL(target, SITE_URL).href : anchor,
          logo: new URL(src, SITE_URL).href,
          badge: badge ? new URL(badge, SITE_URL).href : null,
          accelerator: entry.accelerator ?? null,
          engines: facets.engines,
          vendors: facets.vendors.map((value) => value.toLowerCase()),
          compare: entry.compare ?? null,
          snapshot: entry.snapshot ?? null,
        };
      });
    return Promise.resolve(
      Response.json(
        { params: { locale, tag, id, engine, vendor }, options, entries },
        { headers: SITE_HEADERS },
      ),
    );
  });
}
