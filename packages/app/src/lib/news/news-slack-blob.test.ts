import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';

import { stubGlobal } from '@/test/helpers';

import type { NewsEntry } from './news';
import type { PostToWebhook } from './news-slack';

const blobs = new Map<string, string>();
let failingPut: string | null = null;
/** Stores the failing put's body before rejecting, as when Blob wrote it but the answer was lost. */
let failAfterWrite = false;
// Holds list() until two runs have listed, so overlapping runs both list before either posts.
let overlap: { listed: number; both: PromiseWithResolvers<void> } | null = null;

mock.module('@vercel/blob', () => ({
  list: async ({ prefix }: { prefix: string }) => {
    if (overlap) {
      overlap.listed += 1;
      if (overlap.listed === 2) overlap.both.resolve();
      await overlap.both.promise;
    }
    return {
      blobs: [...blobs.keys()]
        .filter((p) => p.startsWith(prefix))
        .map((pathname) => ({ pathname })),
      hasMore: false,
    };
  },
  put: (pathname: string, body: string, options: { allowOverwrite?: boolean }) => {
    if (failingPut && pathname.endsWith(failingPut)) {
      failingPut = null;
      if (failAfterWrite) blobs.set(pathname, body);
      return Promise.reject(new Error(`put ${pathname} failed`));
    }
    if (blobs.has(pathname) && !options.allowOverwrite)
      return Promise.reject(new Error('This blob already exists'));
    blobs.set(pathname, body);
    return Promise.resolve({ pathname });
  },
  get: (pathname: string) => {
    const body = blobs.get(pathname);
    return Promise.resolve(
      body === undefined ? null : { statusCode: 200, stream: new Response(body).body },
    );
  },
  del: (pathname: string) => {
    blobs.delete(pathname);
    return Promise.resolve();
  },
}));

// Imported after mock.module so the store binds to the in-memory blob API.
const { blobSentStore, notifyNews, postToSlackWebhook, webhookKey } = await import('./news-slack');

const fetchMock = vi.fn<typeof fetch>();
stubGlobal('fetch', fetchMock);
afterEach(() => {
  fetchMock.mockReset();
  vi.restoreAllMocks();
});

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
  failAfterWrite = false;
  overlap = null;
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

describe('blobSentStore delivery', () => {
  const RECENT = [entry('e1', '2026-12-18'), entry('e2', '2026-12-19')];
  let posted: string[] = [];
  const accept = (_url: string, payload: { text: string }) => {
    posted.push(/\|(?<id>e\d)>/u.exec(payload.text)!.groups!.id);
    return Promise.resolve();
  };
  const run = (post: PostToWebhook = accept) =>
    notifyNews({
      entries: RECENT,
      webhooks: [WEBHOOK],
      store: blobSentStore,
      post,
      today: '2026-12-20',
    });

  beforeEach(() => {
    posted = [];
    // The webhook was seeded before these entries existed.
    blobs.set(`news-slack/v2/${webhookKey(WEBHOOK)}/seeded`, '1');
  });

  it('posts each entry once when two runs list the markers before either posts', async () => {
    overlap = { listed: 0, both: Promise.withResolvers() };
    const [a, b] = await Promise.all([run(), run()]);
    const results = [...a, ...b];
    expect(results.map((result) => result.error)).toEqual([undefined, undefined]);
    expect(results.flatMap((result) => result.posted).toSorted()).toEqual(['e1', 'e2']);
    expect(posted.toSorted()).toEqual(['e1', 'e2']);
  });

  it('does not post again on the retry after Slack accepted a post whose answer was lost', async () => {
    let calls = 0;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const lostAnswer = async (url: string, payload: { text: string }) => {
      await accept(url, payload);
      if (calls++ === 0) throw new Error('The operation was aborted due to timeout');
    };
    const [first] = await run(lostAnswer);
    expect(first.error).toContain('aborted');
    const [retry] = await run(lostAnswer);
    expect(retry.posted).toEqual(['e2']);
    expect(posted).toEqual(['e1', 'e2']);
  });

  it('posts an entry once when recording it failed and the request is retried', async () => {
    failingPut = '/sent/e1';
    const [first] = await run();
    expect(first.error).toContain('failed');
    const [retry] = await run();
    expect(retry.posted).toEqual(['e1', 'e2']);
    expect(posted).toEqual(['e1', 'e2']);
  });

  it('posts an entry once when Slack refused it with a 429 and the request is retried', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('rate_limited', { status: 429 }))
      .mockImplementation(() => Promise.resolve(new Response('ok')));
    const [refused] = await run(postToSlackWebhook);
    expect(refused).toMatchObject({ posted: [], error: 'Slack webhook returned HTTP 429' });
    const [retry] = await run(postToSlackWebhook);
    expect(retry.posted).toEqual(['e1', 'e2']);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([408, 503])(
    'keeps an entry Slack may have accepted before answering %p, and logs it',
    async (status) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      fetchMock
        .mockResolvedValueOnce(new Response('error', { status }))
        .mockImplementation(() => Promise.resolve(new Response('ok')));
      const [failed] = await run(postToSlackWebhook);
      expect(failed.error).toBe(`Slack webhook returned HTTP ${status}`);
      expect(String(log.mock.calls[0])).toContain('e1');
      const [retry] = await run(postToSlackWebhook);
      expect(retry.posted).toEqual(['e2']);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it('posts an entry whose marker was written although the write reported a failure', async () => {
    failingPut = '/sent/e1';
    failAfterWrite = true;
    expect(await run()).toEqual([
      { webhook: webhookKey(WEBHOOK), seeded: 0, posted: ['e1', 'e2'] },
    ]);
    expect(posted).toEqual(['e1', 'e2']);
  });
});
