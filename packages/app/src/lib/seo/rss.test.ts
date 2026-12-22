import { describe, expect, it } from 'bun:test';

import { rssResponse } from './rss';

describe('rssResponse', () => {
  it('escapes ampersands in item links and guids so the feed stays well-formed XML', async () => {
    const body = await rssResponse({
      title: 'T',
      description: 'D',
      link: 'https://example.com',
      selfUrl: 'https://example.com/feed.xml',
      items: [
        {
          title: 'x',
          link: 'https://example.com/a?b=1&c=2',
          guid: 'https://example.com/a?b=1&c=2',
          description: 'y',
          pubDate: 'Wed, 25 Nov 2026 00:00:00 GMT',
        },
      ],
    }).text();
    expect(body).toContain('<link>https://example.com/a?b=1&amp;c=2</link>');
    expect(body).toContain('<guid isPermaLink="false">https://example.com/a?b=1&amp;c=2</guid>');
    expect(body).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/u);
  });
});
