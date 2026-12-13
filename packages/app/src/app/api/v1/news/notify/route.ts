import { NextResponse } from 'next/server';

import { bearerMatches } from '@/lib/api/bearer-auth';
import { getAllNews } from '@/lib/news/news';
import {
  blobSentStore,
  notifyNews,
  parseWebhookUrls,
  postToSlackWebhook,
} from '@/lib/news/news-slack';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const webhooks = parseWebhookUrls(process.env.NEWS_SLACK_WEBHOOK_URLS);
  if (webhooks.length === 0) return NextResponse.json({ skipped: 'no webhooks configured' });

  const secret = process.env.INVALIDATE_SECRET;
  if (!secret) return new NextResponse('INVALIDATE_SECRET is not set', { status: 500 });
  if (!bearerMatches(request.headers.get('Authorization') ?? '', secret)) {
    return new NextResponse('Unauthorized', { status: 401 });
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: 'Blob storage is not configured' }, { status: 503 });
  }

  const results = await notifyNews({
    entries: getAllNews(),
    webhooks,
    store: blobSentStore,
    post: postToSlackWebhook,
    today: new Date().toISOString().slice(0, 10),
  });
  const failed = results.some((result) => result.error);
  return NextResponse.json({ webhooks: results }, { status: failed ? 502 : 200 });
}
