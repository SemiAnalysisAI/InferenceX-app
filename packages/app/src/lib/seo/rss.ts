export interface RssItem {
  title: string;
  link: string;
  guid: string;
  description: string;
  creator?: string;
  pubDate: string;
  categories?: readonly string[];
  /** PNG thumbnail, sent as media:thumbnail, media:content and an enclosure. */
  image?: { url: string; width: number; height: number };
}

export interface RssChannel {
  title: string;
  description: string;
  link: string;
  selfUrl: string;
  items: readonly RssItem[];
}

function escapeXml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/** RFC 822 date for a `YYYY-MM-DD` day at 00:00 UTC. */
export function rssDate(day: string): string {
  return new Date(`${day}T00:00:00Z`).toUTCString();
}

function renderItem(item: RssItem): string {
  const creator = item.creator ? `\n      <dc:creator>${escapeXml(item.creator)}</dc:creator>` : '';
  const categories = (item.categories ?? [])
    .map((category) => `\n      <category>${escapeXml(category)}</category>`)
    .join('');
  const image = item.image
    ? `\n      <media:thumbnail url="${escapeXml(item.image.url)}" width="${item.image.width}" height="${item.image.height}"/>` +
      `\n      <media:content url="${escapeXml(item.image.url)}" medium="image" type="image/png" width="${item.image.width}" height="${item.image.height}"/>` +
      `\n      <enclosure url="${escapeXml(item.image.url)}" length="0" type="image/png"/>`
    : '';
  return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="false">${escapeXml(item.guid)}</guid>
      <description>${escapeXml(item.description)}</description>${creator}
      <pubDate>${item.pubDate}</pubDate>${categories}${image}
    </item>`;
}

export function rssResponse(channel: RssChannel): Response {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:dc="http://purl.org/dc/elements/1.1/"
     xmlns:content="http://purl.org/rss/1.0/modules/content/"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:media="http://search.yahoo.com/mrss/"
     version="2.0">
  <channel>
    <title>${escapeXml(channel.title)}</title>
    <description>${escapeXml(channel.description)}</description>
    <link>${channel.link}</link>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <atom:link href="${channel.selfUrl}" rel="self" type="application/rss+xml"/>
${channel.items.map(renderItem).join('\n')}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
