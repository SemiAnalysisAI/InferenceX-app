import { getAllNews, NEWS_TAGS, newsAnchorUrl, newsEntryUrl } from '@/lib/news/news';
import { rssDate, rssResponse } from '@/lib/seo/rss';
import { SITE_NAME, SITE_URL } from '@semianalysisai/inferencex-constants';

// oxlint-disable-next-line require-await
export async function GET() {
  return rssResponse({
    title: `${SITE_NAME} News`,
    description: `Important ${SITE_NAME} updates: new hardware, models, and results on the dashboard`,
    link: `${SITE_URL}/news`,
    selfUrl: `${SITE_URL}/news/feed.xml`,
    items: getAllNews().map((entry) => ({
      title: entry.en.title,
      link: newsEntryUrl(entry),
      guid: newsAnchorUrl(entry.id),
      description: entry.en.summary,
      pubDate: rssDate(entry.date),
      categories: [NEWS_TAGS[entry.tag].en],
    })),
  });
}
