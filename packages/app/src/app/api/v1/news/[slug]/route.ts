import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { PUBLIC_API_ERRORS, publicApiError } from '@/lib/api/public-api-errors';
import { siteLocale, SITE_HEADERS } from '@/lib/api/site-params';
import { isZhPathname, localePath } from '@/lib/i18n/i18n';
import { getAllNews, NEWS_TAGS, newsEntryHref } from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';
import { runViewsRoute } from '@/lib/views-api/errors';

// Read the same saved selection as the dashboard, including exact comparison run IDs.
// i_focus and i_focus_date highlight curves without changing the underlying series.
function chartApiUrl(href: string) {
  const saved = new URL(href, SITE_URL).searchParams;
  const chart = new URL('/api/v1/views/inference', SITE_URL);
  for (const [key, param] of Object.entries({
    g_model: 'model',
    g_rundate: 'date',
    g_engine: 'engine',
    i_seq: 'scenario',
    i_prec: 'precisions',
    i_xmode: 'xmode',
    i_gpus: 'gpus',
    i_dates: 'dates',
    i_metric: 'metric',
    i_spec: 'spec',
  })) {
    const value = saved.get(key);
    if (value !== null) chart.searchParams.set(param, value);
  }
  return chart.href;
}

export function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return runViewsRoute('news-detail', async () => {
    const locale = siteLocale(new URL(request.url).searchParams, []);
    const { slug } = await params;
    const entry = getAllNews().find(({ id }) => id === slug);
    if (!entry) return publicApiError(PUBLIC_API_ERRORS.notFound, 404);

    const { src, badge } = newsLogos(entry);
    const href = newsEntryHref(entry);
    const target = href?.startsWith('/') && !isZhPathname(href) ? localePath(href, locale) : href;
    const path = `/news/${entry.id}`;
    return Response.json(
      {
        params: { slug, locale },
        entry: {
          id: entry.id,
          date: entry.date,
          tag: entry.tag,
          tagLabel: NEWS_TAGS[entry.tag][locale],
          en: entry.en,
          zh: entry.zh,
          social: entry.social ?? null,
          logo: new URL(src, SITE_URL).href,
          badge: badge ? new URL(badge, SITE_URL).href : null,
          accelerator: entry.accelerator ?? null,
          detailUrls: {
            en: new URL(localePath(path, 'en'), SITE_URL).href,
            zh: new URL(localePath(path, 'zh'), SITE_URL).href,
          },
          href: href ?? null,
          url: target ? new URL(target, SITE_URL).href : null,
          compare: entry.compare ?? null,
          snapshot: entry.snapshot ?? null,
          savedChartApiUrl: href && (entry.compare || entry.snapshot) ? chartApiUrl(href) : null,
        },
      },
      { headers: SITE_HEADERS },
    );
  });
}
