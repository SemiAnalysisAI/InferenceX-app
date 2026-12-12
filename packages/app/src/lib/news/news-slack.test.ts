import { describe, expect, it } from 'bun:test';

import type { NewsEntry } from './news';
import {
  newsSlackText,
  notifyNews,
  parseWebhookUrls,
  type SentStore,
  webhookKey,
} from './news-slack';

function entry(id: string, date: string, title = id): NewsEntry {
  return {
    id,
    date,
    logo: '/favicon-192.webp',
    en: { title, summary: `${id} summary` },
    zh: { title, summary: `${id} 摘要` },
  };
}

function memoryStore(initial: Record<string, string[]> = {}) {
  const sent = new Map(Object.entries(initial).map(([key, ids]) => [key, new Set(ids)]));
  const markSent: SentStore['markSent'] = (key, ids) => {
    const set = sent.get(key) ?? new Set<string>();
    for (const id of ids) set.add(id);
    sent.set(key, set);
    return Promise.resolve();
  };
  const store: SentStore = {
    sentIds: (key) => Promise.resolve(sent.has(key) ? new Set(sent.get(key)) : null),
    markSent,
    seed: markSent,
  };
  return { store, sent };
}

const A = 'https://hooks.slack.com/services/A';
const B = 'https://hooks.slack.com/services/B';

describe('parseWebhookUrls', () => {
  it('splits on commas and whitespace and drops duplicates', () => {
    expect(parseWebhookUrls(` ${A},${B}\n${A} `)).toEqual([A, B]);
    expect(parseWebhookUrls(undefined)).toEqual([]);
  });
});

describe('notifyNews', () => {
  it('seeds a new webhook with every entry without posting', async () => {
    const { store, sent } = memoryStore();
    const posts: string[] = [];
    const results = await notifyNews({
      entries: [entry('a', '2026-11-01'), entry('b', '2026-11-02')],
      webhooks: [A],
      store,
      post: (url) => Promise.resolve(void posts.push(url)),
    });
    expect(posts).toEqual([]);
    expect(results).toEqual([{ webhook: webhookKey(A), seeded: 2, posted: [] }]);
    expect(sent.get(webhookKey(A))).toEqual(new Set(['a', 'b']));
  });

  it('posts only unseen entries, oldest first, per webhook', async () => {
    const { store } = memoryStore({ [webhookKey(A)]: ['a'], [webhookKey(B)]: ['a', 'c'] });
    const posts: [string, string][] = [];
    const results = await notifyNews({
      entries: [entry('c', '2026-11-03'), entry('a', '2026-11-01'), entry('b', '2026-11-02')],
      webhooks: [A, B],
      store,
      post: (url, payload) => Promise.resolve(void posts.push([url, payload.text])),
    });
    expect(results.map((r) => r.posted)).toEqual([['b', 'c'], ['b']]);
    const toA = posts.filter(([url]) => url === A).map(([, text]) => text);
    expect(toA).toHaveLength(2);
    expect(toA[0]).toContain('b summary');
    expect(toA[1]).toContain('c summary');
    expect(posts.filter(([url]) => url === B)).toHaveLength(1);
  });

  it('stops at a failed post, keeps earlier marks, and leaves other webhooks unaffected', async () => {
    const { store, sent } = memoryStore({ [webhookKey(A)]: ['old'], [webhookKey(B)]: ['old'] });
    const results = await notifyNews({
      entries: [entry('old', '2026-10-01'), entry('x', '2026-11-01'), entry('y', '2026-11-02')],
      webhooks: [A, B],
      store,
      post: (url, payload) =>
        url === A && payload.text.includes('y summary')
          ? Promise.reject(new Error('HTTP 500'))
          : Promise.resolve(),
    });
    expect(results[0]).toEqual({
      webhook: webhookKey(A),
      seeded: 0,
      posted: ['x'],
      error: 'HTTP 500',
    });
    expect(results[1].posted).toEqual(['x', 'y']);
    expect(sent.get(webhookKey(A))).toEqual(new Set(['old', 'x']));
  });
});

describe('newsSlackText', () => {
  it('escapes Slack control characters in the title and summary', () => {
    const text = newsSlackText({
      ...entry('id', '2026-11-01', 'A <b> & C'),
      href: 'https://example.com/x',
    });
    expect(text).toBe(':newspaper: *<https://example.com/x|A &lt;b&gt; &amp; C>*\nid summary');
  });
});
