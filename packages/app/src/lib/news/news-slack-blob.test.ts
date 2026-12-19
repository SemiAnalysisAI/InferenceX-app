import { beforeEach, describe, expect, it, mock } from 'bun:test';

import type { NewsEntry } from './news';

const blobs = new Set<string>();
let failingPut: string | null = null;

mock.module('@vercel/blob', () => ({
  list: ({ prefix }: { prefix: string }) =>
    Promise.resolve({
      blobs: [...blobs].filter((p) => p.startsWith(prefix)).map((pathname) => ({ pathname })),
      hasMore: false,
    }),
  put: (pathname: string) => {
    if (failingPut && pathname.endsWith(failingPut)) {
      return Promise.reject(new Error(`put ${pathname} failed`));
    }
    blobs.add(pathname);
    return Promise.resolve({ pathname });
  },
}));

// Imported after mock.module so the store binds to the in-memory blob API.
const { blobSentStore, notifyNews } = await import('./news-slack');

function entry(id: string, date: string): NewsEntry {
  return {
    id,
    date,
    publishedAt: `${date}T00:00:00Z`,
    tag: 'feature',
    logo: '/favicon-192.webp',
    en: { title: id, summary: id },
    zh: { title: id, summary: id },
  };
}

const ENTRIES = [entry('a', '2026-11-01'), entry('b', '2026-11-02'), entry('c', '2026-11-03')];
const WEBHOOK = 'https://hooks.slack.com/services/A';

beforeEach(() => {
  blobs.clear();
  failingPut = null;
});

describe('blobSentStore seeding', () => {
  it('finishes an interrupted seed on the next run instead of posting the archive', async () => {
    const posted: string[] = [];
    const post = (_url: string, payload: { text: string }) => {
      posted.push(payload.text);
      return Promise.resolve();
    };

    failingPut = '/sent/b';
    const first = await notifyNews({
      entries: ENTRIES,
      webhooks: [WEBHOOK],
      store: blobSentStore,
      post,
      today: '2026-11-04',
    });
    expect(first[0].error).toContain('failed');

    failingPut = null;
    const second = await notifyNews({
      entries: ENTRIES,
      webhooks: [WEBHOOK],
      store: blobSentStore,
      post,
      today: '2026-11-04',
    });
    expect(second[0]).toMatchObject({ seeded: 3, posted: [] });
    expect(posted).toEqual([]);

    const third = await notifyNews({
      entries: [...ENTRIES, entry('d', '2026-11-04')],
      webhooks: [WEBHOOK],
      store: blobSentStore,
      post,
      today: '2026-11-04',
    });
    expect(third[0]).toMatchObject({ seeded: 0, posted: ['d'] });
    expect(posted).toHaveLength(1);
  });
});
