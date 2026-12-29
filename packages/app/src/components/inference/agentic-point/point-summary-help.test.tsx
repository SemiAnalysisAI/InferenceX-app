// @test-environment jsdom
import { expect, it } from 'bun:test';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { act } from 'react';

import type { PointMeta } from '@/hooks/api/use-trace-server-metrics';
import { $, click, dispatch, get, render } from '@/test/dom';
import { PointSummary } from './point-summary';

function header(overrides: Partial<PointMeta>, locale = 'en') {
  const meta = {
    framework: 'vllm',
    disagg: true,
    server_metrics_ingest_version: 1,
    server_counter_status: 'verified',
    server_cache_available: true,
    server_cache_hit_rate_source: 'trace_counters',
    server_gpu_cache_hit_rate: 0.5,
    ...overrides,
  } as PointMeta;
  render(
    <PathnameContext.Provider value={`/${locale}/infx/inference/agentic/1`}>
      <PointSummary meta={meta} />
    </PathnameContext.Provider>,
  );
}

it('explains external hits on hover without inventing a CPU rate', async () => {
  header({ framework: 'atom', server_external_cache_hit_rate: 0.25 });
  const button = get('button[aria-label="Help: Profiling · external KV hit"]');
  await act(() => {
    dispatch(button, new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
  });
  expect(get('[role="dialog"]').textContent).toContain('outside the chip');
  expect(get('[data-testid="point-summary"]').textContent).toContain('25.00%');
  expect($('button[aria-label="Help: Profiling · CPU hit"]')).toBeNull();
});

it('opens Chinese response usage on tap, keeping the warning and request counts intact', async () => {
  header(
    {
      server_counter_status: 'mismatch',
      server_cache_available: false,
      server_response_requests: 3,
      server_response_prompt_tokens: 120,
      server_response_generation_tokens: 27,
    },
    'zh',
  );
  const button = get('[data-testid="completed-response-usage"] button');
  dispatch(button, new PointerEvent('pointerover', { bubbles: true, pointerType: 'touch' }));
  expect($('[role="dialog"]')).toBeNull();
  await act(() => click(button));
  expect(get('[role="dialog"]').textContent).toContain('成功返回的响应');
  expect(get('[data-testid="point-summary"]').textContent).toContain('3 个请求');
  expect(get('[data-testid="point-summary"]').textContent).toContain('统计不符');
});

it.each([
  [true, 'same prompt'],
  [false, 'does not mean zero hits'],
] as const)('explains unavailable cache counts for disagg=%s', async (disagg, reason) => {
  header({ disagg, server_cache_available: false });
  await act(() => click(get('button[aria-label="Help: Why is the cache hit rate unavailable?"]')));
  expect(get('[role="dialog"]').textContent).toContain(reason);
  expect(get('[data-testid="point-summary"]').textContent).not.toContain('50.00%');
});

it.each([
  ['en', 'same requests'],
  ['zh', '同一批请求'],
])('explains what 5%% coverage means in %s', async (locale, copy) => {
  header({}, locale);
  expect(get('[data-testid="token-coverage"]').textContent).toContain('5%');
  await act(() => click(get('[data-testid="token-coverage"] button')));
  expect(get('[role="dialog"]').textContent).toContain(copy);
});

it('keeps a rejected trace distinct from missing cache counters', () => {
  header({ server_trace_identity_mismatch: 1 });
  expect($('[data-testid="point-summary"] button')).toBeNull();
  expect(document.body.textContent).toContain('does not match');
});

it.each([
  ['en', 'not published', 'Offload Type'],
  ['zh', '尚未发布', 'offload 类型'],
])('claims no offload setup or cache rate for a preview model (%s)', (locale, note, offload) => {
  header({ model: 'minimaxm4', benchmark_type: 'agentic_traces', conc: 128 }, locale);
  const text = get('[data-testid="point-summary"]').textContent;
  expect(text).toContain(note);
  expect(text).toContain('128');
  expect(text).not.toContain(offload);
  expect(text).not.toContain('50.00%');
  expect($('[data-testid="cache-reuse-link"]')).toBeNull();
});
