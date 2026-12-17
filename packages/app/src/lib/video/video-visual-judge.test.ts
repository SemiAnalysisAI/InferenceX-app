import { afterEach, expect, it, vi } from 'bun:test';
import sharp from 'sharp';

import { plan } from '@/components/video-benchmark/fixtures/example-h100-20261213/1/run.json';
import { stubGlobal } from '@/test/helpers';
import { judgeFrames, VISUAL_MODEL, visualQuestions } from './video-visual-judge';

const post = vi.fn<typeof fetch>();
stubGlobal('fetch', post);
afterEach(() => post.mockReset());

const { case_id, prompt } = plan.cases.find((c) => c.case_id === 'kitchen-dialogue')!;
const questions = visualQuestions(case_id, prompt)!;
const [first, last] = await Promise.all(
  ['black', 'white'].map(async (background) => {
    const image = sharp({ create: { width: 1, height: 1, channels: 3, background } });
    const jpeg = await image.jpeg().toBuffer();
    return jpeg.toString('base64');
  }),
);
const frames = Array.from({ length: 11 }, (_, i) => ({
  seconds: Math.round((123 * i) / 10) / 24,
  jpeg: i === 10 ? last : first,
}));
const answers = questions.map(({ id }) => ({ id, verdict: 'yes', frames: [10, 0] }));
const judge = () => judgeFrames(case_id, prompt, frames, 'mock-key');
const completion = (items: unknown[]) => ({
  id: 'test-response',
  model: VISUAL_MODEL,
  choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ items }) } }],
  usage: { prompt_tokens: 4271, completion_tokens: 331 },
});

it('covers the public v2 prompts and refuses altered or misbound inputs before sending', async () => {
  for (const c of plan.cases) {
    const list = visualQuestions(c.case_id, c.prompt)!;
    expect(list.length).toBe(6);
    expect(new Set(list.map((q) => q.id)).size).toBe(list.length);
    expect(list.every(({ en, zh }) => en && zh)).toBe(true);
  }
  expect(visualQuestions('pottery-wheel', prompt)).toBeNull();
  expect(visualQuestions(case_id, `${prompt} `)).toBeNull();
  await expect(judgeFrames(case_id, 'private prompt', frames, 'mock-key')).rejects.toThrow();
  expect(post).not.toHaveBeenCalled();
});

it('binds reordered verdicts to local labels and exact sample times without provider prose', async () => {
  const items = answers.map((a, i) =>
    i === 1
      ? { id: a.id, verdict: 'uncertain', frames: [] }
      : { ...a, en: 'injected label', seconds: [99], reason: 'provider prose' },
  );
  post.mockResolvedValueOnce(
    Response.json(completion(items.toReversed()), {
      headers: { 'x-request-id': 'test-123' },
    }),
  );
  expect(await judge()).toEqual({
    requestId: 'test-123',
    inputTokens: 4271,
    outputTokens: 331,
    items: questions.map(({ id, en, zh }, i) => ({
      id,
      en,
      zh,
      verdict: i === 1 ? 'uncertain' : 'yes',
      seconds: i === 1 ? [] : [0, 5.125],
    })),
  });
  const [url, init] = post.mock.calls[0];
  expect(url).toBe('https://api.neuro-spark.ai/v1/chat/completions');
  expect(init?.redirect).toBe('error');
  const body = JSON.parse(String(init?.body));
  expect(body).toMatchObject({ model: VISUAL_MODEL, max_tokens: 1536 });
  const [scene, ...samples] = body.messages[1].content;
  expect(JSON.parse(scene.text)).toEqual({
    scene: prompt,
    questions: questions.map(({ id, en }) => ({ id, question: en })),
  });
  expect(samples.length).toBe(22);
  expect(samples.at(-1).image_url.url).toBe(`data:image/jpeg;base64,${last}`);
});

it('requires two cited frames for a change even when the judge says yes', async () => {
  const items = answers.map((a) => ({ ...a, frames: [0] }));
  post.mockResolvedValueOnce(Response.json(completion(items)));
  const { items: checked } = await judge();
  expect(checked[0].verdict).toBe('yes'); // A laptop at the kitchen table.
  expect(checked[2].verdict).toBe('uncertain'); // Leaning back.
  expect(checked[5].verdict).toBe('uncertain'); // Appearance across frames.
});

it('withholds motion claims when both cited images match, even if another frame differs', async () => {
  const items = answers.map((a, i) => ({
    ...a,
    verdict: i === 2 ? 'partly' : i === 3 ? 'no' : 'yes',
    frames: [0, 5],
  }));
  post.mockResolvedValueOnce(Response.json(completion(items)));
  const { items: checked } = await judge();
  expect(checked.map((item) => item.verdict)).toEqual([
    'yes',
    'uncertain',
    'uncertain',
    'no',
    'yes',
    'yes',
  ]);
});

const replace = (changes: object) =>
  completion([{ ...answers[0], ...changes }, ...answers.slice(1)]);

it('stops metered work when a successful response cannot be reconciled', async () => {
  post.mockResolvedValueOnce(Response.json({ ...completion(answers), usage: null }));
  await expect(judge()).rejects.toMatchObject({
    halt: true,
    retryable: false,
    usage: { requestId: 'test-response', inputTokens: null },
  });
});

it('rejects incomplete, misbound or ungrounded verdicts while retaining private billing metadata', async () => {
  for (const response of [
    { ...completion(answers), model: 'different' },
    completion(answers.slice(1)),
    replace({ id: answers[1].id }),
    replace({ id: 'unknown' }),
    replace({ verdict: 'pass' }),
    replace({ frames: [] }),
    replace({ frames: [11] }),
    replace({ frames: [1, 1] }),
    replace({ frames: [1.5] }),
  ]) {
    post.mockResolvedValueOnce(Response.json({ ...response, id: 'receipt-1' }));
    await expect(judge()).rejects.toMatchObject({
      retryable: false,
      halt: response.model !== VISUAL_MODEL,
      usage: { requestId: 'receipt-1', inputTokens: 4271, outputTokens: 331 },
    });
  }
});

it('rejects oversized bodies and malformed JSON without leaking provider text', async () => {
  const large = JSON.stringify(completion(answers)).padEnd(65537);
  for (const body of [large, 'secret error text']) {
    post.mockResolvedValueOnce(new Response(body, { headers: { 'x-request-id': 'mock-key' } }));
    await expect(judge()).rejects.toMatchObject({
      message: 'Visual assessment failed',
      retryable: false,
      halt: true,
      usage: { requestId: null },
    });
  }
});

it('allows another attempt only for HTTP 429 and 503', async () => {
  for (const status of [429, 503, 401, 500]) {
    post.mockResolvedValueOnce(new Response('secret error text', { status }));
    await expect(judge()).rejects.toMatchObject({
      retryable: status === 429 || status === 503,
      halt: status !== 429 && status !== 503,
    });
  }
  post.mockRejectedValueOnce(new Error('secret transport text'));
  await expect(judge()).rejects.toThrow('Visual request failed');
  expect(post).toHaveBeenCalledTimes(5);
});
