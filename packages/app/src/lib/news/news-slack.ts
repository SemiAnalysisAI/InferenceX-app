import { createHash } from 'node:crypto';

import { list, put } from '@vercel/blob';

import { type NewsEntry, newsEntryUrl } from './news';

const BLOB_PREFIX = 'news-slack/v1';
const POST_TIMEOUT_MS = 10_000;

export interface SentStore {
  /** Ids already announced to the webhook, or null when it has never been seeded. */
  sentIds: (webhookKey: string) => Promise<Set<string> | null>;
  markSent: (webhookKey: string, ids: readonly string[]) => Promise<void>;
}

export type PostToWebhook = (url: string, payload: { text: string }) => Promise<void>;

export interface WebhookResult {
  webhook: string;
  seeded: number;
  posted: string[];
  error?: string;
}

export function parseWebhookUrls(raw: string | undefined): string[] {
  return [...new Set((raw ?? '').split(/[\s,]+/u).filter(Boolean))];
}

/** Webhook URLs are secrets, so blobs and responses name them by hash. */
export function webhookKey(url: string): string {
  return createHash('sha256').update(url).digest('hex').slice(0, 16);
}

function escapeSlack(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function newsSlackText(entry: NewsEntry): string {
  return `:newspaper: *<${newsEntryUrl(entry)}|${escapeSlack(entry.en.title)}>*\n${escapeSlack(entry.en.summary)}`;
}

/**
 * Post every entry a webhook has not seen, oldest first. A webhook seen for the first time is
 * seeded with the current entries instead, so adding a channel does not replay the archive.
 */
export function notifyNews({
  entries,
  webhooks,
  store,
  post,
}: {
  entries: readonly NewsEntry[];
  webhooks: readonly string[];
  store: SentStore;
  post: PostToWebhook;
}): Promise<WebhookResult[]> {
  const oldestFirst = entries.toSorted(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
  return Promise.all(
    webhooks.map(async (url) => {
      const key = webhookKey(url);
      const result: WebhookResult = { webhook: key, seeded: 0, posted: [] };
      try {
        const sent = await store.sentIds(key);
        if (sent === null) {
          await store.markSent(
            key,
            oldestFirst.map((entry) => entry.id),
          );
          result.seeded = oldestFirst.length;
          return result;
        }
        for (const entry of oldestFirst) {
          if (sent.has(entry.id)) continue;
          await post(url, { text: newsSlackText(entry) });
          await store.markSent(key, [entry.id]);
          result.posted.push(entry.id);
        }
      } catch (error) {
        result.error = error instanceof Error ? error.message : String(error);
      }
      return result;
    }),
  );
}

export const blobSentStore: SentStore = {
  async sentIds(key) {
    const prefix = `${BLOB_PREFIX}/${key}/`;
    const ids = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor });
      for (const blob of page.blobs) ids.add(blob.pathname.slice(prefix.length));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return ids.size > 0 ? ids : null;
  },
  async markSent(key, ids) {
    await Promise.all(
      ids.map((id) =>
        put(`${BLOB_PREFIX}/${key}/${id}`, '1', {
          access: 'public',
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'text/plain',
        }),
      ),
    );
  },
};

export const postToSlackWebhook: PostToWebhook = async (url, payload) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(POST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Slack webhook returned HTTP ${response.status}`);
};
