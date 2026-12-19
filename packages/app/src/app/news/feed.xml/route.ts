import {
  getAllNews,
  NEWS_TAGS,
  NEWS_THUMBNAIL_SIZE,
  newsAnchorUrl,
  newsThumbnailUrl,
} from '@/lib/news/news';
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
      link: `${SITE_URL}/news/${entry.id}`,
      // Readers use the original archive anchor to recognize items they already received.
      guid: newsAnchorUrl(entry.id),
      description: entry.en.summary,
      pubDate: rssDate(entry.date),
      categories: [NEWS_TAGS[entry.tag].en],
      image: { url: newsThumbnailUrl(entry.id), ...NEWS_THUMBNAIL_SIZE },
    })),
  });
}
