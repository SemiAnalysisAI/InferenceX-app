// @test-environment jsdom
import { expect, it, vi } from 'bun:test';

import { registerAnalyticsClient } from '@/lib/analytics/analytics';
import { click, get, render } from '@/test/dom';

import { NewsClickTracking } from './news-click-tracking';

it('tracks only marked links, with the entry and placement they sit in', () => {
  const capture = vi.fn();
  registerAnalyticsClient({ capture });
  render(
    <NewsClickTracking data-analytics-placement="news_index">
      <a id="feed" href="#feed" data-news-event="news_feed_link_clicked">
        feed
      </a>
      <a id="row" href="#row" data-news-event="news_entry_clicked" data-news-entry="2026-12-14-a">
        <span id="title">title</span>
      </a>
      <a id="plain" href="#plain">
        plain
      </a>
    </NewsClickTracking>,
  );

  click(get('#plain'));
  click(get('#title'));
  click(get('#feed'));

  expect(capture.mock.calls.filter(([name]) => name !== '$pageview')).toEqual([
    ['news_entry_clicked', { entry_id: '2026-12-14-a', placement: 'news_index' }],
    ['news_feed_link_clicked', { entry_id: undefined, placement: 'news_index' }],
  ]);
});
