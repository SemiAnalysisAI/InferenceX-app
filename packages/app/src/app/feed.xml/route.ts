import { getAllPosts } from '@/lib/blog/blog';
import { rssDate, rssResponse } from '@/lib/seo/rss';
import { AUTHOR_NAME, SITE_NAME, SITE_URL } from '@semianalysisai/inferencex-constants';

// oxlint-disable-next-line require-await
export async function GET() {
  return rssResponse({
    title: `${SITE_NAME} Articles`,
    description: `Technical articles from ${SITE_NAME} by ${AUTHOR_NAME}`,
    link: `${SITE_URL}/blog`,
    selfUrl: `${SITE_URL}/feed.xml`,
    items: getAllPosts().map((post) => ({
      title: post.title,
      link: `${SITE_URL}/blog/${post.slug}`,
      guid: `${SITE_URL}/blog/${post.slug}`,
      description: post.subtitle,
      creator: AUTHOR_NAME,
      pubDate: rssDate(post.date),
      categories: post.tags,
    })),
  });
}
