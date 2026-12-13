import { afterEach, describe, expect, it } from 'bun:test';

import { POST } from './route';

const KEYS = ['NEWS_SLACK_WEBHOOK_URLS', 'INVALIDATE_SECRET', 'BLOB_READ_WRITE_TOKEN'] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of KEYS) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

function request(token?: string) {
  return new Request('http://localhost/api/v1/news/notify', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

describe('POST /api/v1/news/notify', () => {
  it('skips with 200 when no webhooks are configured, even without a secret', async () => {
    for (const key of KEYS) delete process.env[key];
    process.env.NEWS_SLACK_WEBHOOK_URLS = ' , ';
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ skipped: 'no webhooks configured' });
  });

  it('requires the bearer secret once webhooks are configured', async () => {
    process.env.NEWS_SLACK_WEBHOOK_URLS = 'https://hooks.slack.com/services/A';
    process.env.INVALIDATE_SECRET = 's';
    const response = await POST(request('wrong'));
    expect(response.status).toBe(401);
  });

  it('reports missing Blob storage instead of posting without delivery state', async () => {
    process.env.NEWS_SLACK_WEBHOOK_URLS = 'https://hooks.slack.com/services/A';
    process.env.INVALIDATE_SECRET = 's';
    delete process.env.BLOB_READ_WRITE_TOKEN;
    const response = await POST(request('s'));
    expect(response.status).toBe(503);
  });
});
