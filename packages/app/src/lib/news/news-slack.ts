import { createHash, randomUUID } from 'node:crypto';

import { del, get, list, put } from '@vercel/blob';

import { type NewsEntry, newsEntryUrl, newsThumbnailUrl } from './news';

const BLOB_PREFIX = 'news-slack/v2';
const POST_TIMEOUT_MS = 10_000;
/** Unseen entries dated further back than this are backfill, so they are marked sent without a post. */
const ANNOUNCE_WINDOW_DAYS = 7;

export interface SentStore {
  /** Ids already announced to the webhook, or null until a seed has completed. */
  sentIds: (webhookKey: string) => Promise<Set<string> | null>;
  markSent: (webhookKey: string, ids: readonly string[]) => Promise<void>;
  /** Marks `id` sent before its post. False when another run marked it first. */
  claim: (webhookKey: string, id: string) => Promise<boolean>;
  /** Drops the mark of a post Slack refused, so a later run posts it. */
  release: (webhookKey: string, id: string) => Promise<void>;
  /** Mark `ids` sent, then record the seed as complete. */
  seed: (webhookKey: string, ids: readonly string[]) => Promise<void>;
}

export interface SlackPayload {
  /** Fallback for notifications and clients without blocks. */
  text: string;
  blocks: readonly Record<string, unknown>[];
}

export type PostToWebhook = (url: string, payload: SlackPayload) => Promise<void>;

/** Slack answered and did not post the message, so posting it again cannot duplicate it. */
export class WebhookRefusedError extends Error {
  override name = 'WebhookRefusedError';
}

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

/** The linked title and summary, then the RSS thumbnail as an image block. */
export function newsSlackPayload(entry: NewsEntry): SlackPayload {
  const text = newsSlackText(entry);
  return {
    text,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text } },
      { type: 'image', image_url: newsThumbnailUrl(entry.id), alt_text: entry.en.title },
    ],
  };
}

function announceCutoff(today: string): string {
  const cutoff = new Date(`${today}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - ANNOUNCE_WINDOW_DAYS);
  return cutoff.toISOString().slice(0, 10);
}

/**
 * Post every recent entry a webhook has not seen, oldest first. A webhook seen for the first time
 * is seeded with the current entries instead, so adding a channel does not replay the archive.
 */
export function notifyNews({
  entries,
  webhooks,
  store,
  post,
  today,
}: {
  entries: readonly NewsEntry[];
  webhooks: readonly string[];
  store: SentStore;
  post: PostToWebhook;
  /** `YYYY-MM-DD`. */
  today: string;
}): Promise<WebhookResult[]> {
  const oldestFirst = entries.toSorted(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
  const cutoff = announceCutoff(today);
  return Promise.all(
    webhooks.map(async (url) => {
      const key = webhookKey(url);
      const result: WebhookResult = { webhook: key, seeded: 0, posted: [] };
      try {
        const sent = await store.sentIds(key);
        if (sent === null) {
          await store.seed(
            key,
            oldestFirst.map((entry) => entry.id),
          );
          result.seeded = oldestFirst.length;
          return result;
        }
        const unseen = oldestFirst.filter((entry) => !sent.has(entry.id));
        const backfill = unseen.filter((entry) => entry.date < cutoff).map((entry) => entry.id);
        if (backfill.length > 0) await store.markSent(key, backfill);
        for (const entry of unseen) {
          if (entry.date < cutoff) continue;
          // Marked first, so an overlapping run or a retry after an unanswered post cannot repeat it.
          if (!(await store.claim(key, entry.id))) continue;
          try {
            await post(url, newsSlackPayload(entry));
          } catch (error) {
            if (error instanceof WebhookRefusedError) await store.release(key, entry.id);
            else
              console.error(
                `News entry ${entry.id} stays marked sent to webhook ${key}, but Slack may not have posted it:`,
                error,
              );
            throw error;
          }
          result.posted.push(entry.id);
        }
      } catch (error) {
        result.error = error instanceof Error ? error.message : String(error);
      }
      return result;
    }),
  );
}

const SEEDED = 'seeded';
const SENT_DIR = 'sent/';

function putMarker(pathname: string) {
  return put(pathname, '1', {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'text/plain',
  });
}

/**
 * Layout: `<key>/sent/<id>` per entry, written before its post, and `<key>/seeded`, written last
 * when seeding.
 */
export const blobSentStore: SentStore = {
  async sentIds(key) {
    const prefix = `${BLOB_PREFIX}/${key}/`;
    const ids = new Set<string>();
    let seeded = false;
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor });
      for (const blob of page.blobs) {
        const name = blob.pathname.slice(prefix.length);
        if (name === SEEDED) seeded = true;
        else if (name.startsWith(SENT_DIR)) ids.add(name.slice(SENT_DIR.length));
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return seeded ? ids : null;
  },
  async markSent(key, ids) {
    await Promise.all(ids.map((id) => putMarker(`${BLOB_PREFIX}/${key}/${SENT_DIR}${id}`)));
  },
  async claim(key, id) {
    const pathname = `${BLOB_PREFIX}/${key}/${SENT_DIR}${id}`;
    const run = randomUUID();
    try {
      await put(pathname, run, {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: false,
        contentType: 'text/plain',
      });
      return true;
    } catch (error) {
      // A put whose answer was lost may still have landed, so only another run's marker means taken.
      const stored = await get(pathname, { access: 'public', useCache: false });
      if (!stored) throw error;
      return (await new Response(stored.stream).text()) === run;
    }
  },
  async release(key, id) {
    await del(`${BLOB_PREFIX}/${key}/${SENT_DIR}${id}`);
  },
  async seed(key, ids) {
    await blobSentStore.markSent(key, ids);
    await putMarker(`${BLOB_PREFIX}/${key}/${SEEDED}`);
  },
};

export const postToSlackWebhook: PostToWebhook = async (url, payload) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(POST_TIMEOUT_MS),
  });
  if (response.ok) return;
  const message = `Slack webhook returned HTTP ${response.status}`;
  // A 408 or 5xx may come after Slack accepted the message.
  if (response.status >= 400 && response.status < 500 && response.status !== 408)
    throw new WebhookRefusedError(message);
  throw new Error(message);
};
