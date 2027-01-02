// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, mock } from 'bun:test';

import { benchmarkEntry } from '@/components/inference/benchmark/benchmark-entry';
import { $, $$, click, contains, dispatch, eventually, focus, get, render } from '@/test/dom';
import { stubGlobal, unstubAllGlobals } from '@/test/helpers';
import { LANDING_MODEL } from './accelerator-data';
import { LandingAccelerators } from './landing-accelerators';

const pathname = mock(() => '/');
const track = mock(() => undefined);
mock.module('next/navigation', () => ({ usePathname: pathname }));
mock.module('@/lib/analytics/analytics', () => ({ track }));

const open = '[data-testid="open-accelerator-comparison"]';
const all = '[data-testid="compare-agentx-dashboard-link"]';
const path = '/infx/inference/deepseek-v41-flash';
const range = 'input[type="range"]';

function changeSpeed(speed: number) {
  const input = get<HTMLInputElement>(range);
  input.valueAsNumber = speed;
  dispatch(input, new Event('input', { bubbles: true }));
}

function series(hwKey: string, start: number, end: number, from = 300, preview = false) {
  const fields = { date: '2026-12-23', precision: 'fp4', frontier: true, preview };
  return {
    hwKey,
    bestPerSku: true,
    preview,
    points: [
      { ...fields, x: from, y: start },
      { ...fields, x: 400, y: end },
    ],
  };
}

function show(
  rows: ReturnType<typeof series>[],
  locale: 'en' | 'zh' = 'en',
  client = new QueryClient(),
) {
  pathname.mockReturnValue(locale === 'zh' ? '/zh' : '/');
  stubGlobal('fetch', () =>
    Promise.resolve(Response.json({ params: { model: LANDING_MODEL, date: null }, series: rows })),
  );
  return render(
    <QueryClientProvider client={client}>
      <LandingAccelerators locale={locale} />
    </QueryClientProvider>,
  );
}

function expectHandoff(subject: string, baseline: string, target: number) {
  const link = new URL(get<HTMLAnchorElement>(open).href);
  const rankings = new URL(get<HTMLAnchorElement>(all).href);
  expect(rankings.pathname).toBe(link.pathname);
  for (const phone of [true, false]) {
    expect(benchmarkEntry(rankings, phone)?.comparison?.selection).toEqual({
      pair: null,
      target,
      source: 'official',
    });
    expect(benchmarkEntry(link, phone)?.comparison?.selection).toEqual({
      pair: { subject, baseline },
      target,
      source: 'official',
    });
  }
  expect(get<HTMLInputElement>(range).valueAsNumber).toBe(target);
}

function expectNativeNavigation(selector: string) {
  let nativeNavigation = false;
  document.addEventListener(
    'click',
    (event) => {
      nativeNavigation = !event.defaultPrevented;
      event.preventDefault();
    },
    { once: true },
  );
  dispatch(get(selector), new MouseEvent('click', { bubbles: true, cancelable: true }));
  expect(nativeNavigation).toBe(true);
}

afterEach(() => {
  unstubAllGlobals();
  track.mockClear();
});

describe('landing comparison handoff', () => {
  it('keeps the subject, percentage denominator and chart speed aligned when the leader changes', async () => {
    const { container } = show([
      series('mi355x_vllm', 100, 80),
      series('b300_vllm', 200, 130),
      series('b200_dynamo-sglang', 120, 70),
    ]);
    await eventually(() => get(open));
    expect($$('dt').map((row) => row.textContent)).toEqual(['NVIDIA B200', 'AMD MI355X']);
    expect(get('h2').textContent).toBe('B200 vs MI355X');
    const mark = get('img[src="/brand/inferencex.webp"]');
    expect(mark.getAttribute('alt')).toBe('');
    expect(mark.getAttribute('width')).toBe('1200');
    expect(mark.getAttribute('height')).toBe('822');
    expect(get('figure figcaption').textContent).toContain('300 tok/s/user');
    expect(get('p strong + span').textContent).toContain(
      'More tokens per dollar on B200 than on MI355X.',
    );
    expect(container.textContent).not.toMatch(/SGLang|vLLM|B300/iu);
    expect(get('[aria-live="polite"]').textContent).toContain(
      'B200 leads by 20.0% at 300 tok/s/user',
    );
    expect(get('p strong').textContent).toBe('+20.0%');
    expect($$('dd > span').map((node) => node.textContent)).toEqual(['120 tok/$', '100 tok/$']);
    expectHandoff('b200', 'mi355x', 300);
    expect(get('button').textContent).toBe('Try 400 tok/s/user');
    click(contains('button', 'Try 400'));
    expect(get('figure figcaption').textContent).toContain('400 tok/s/user');
    expect(get('[aria-live="polite"]').textContent).toContain(
      'B200 trails by 12.5% at 400 tok/s/user',
    );
    expect(get('p strong').textContent).toBe('−12.5%');
    expect($$('dd > span').map((node) => node.textContent)).toEqual(['70 tok/$', '80 tok/$']);
    expect(get('p strong + span').textContent).toContain(
      'Fewer tokens per dollar on B200 than on MI355X.',
    );
    expectHandoff('b200', 'mi355x', 400);
    expect(get('button').textContent).toBe('Try 300 tok/s/user');
    click(contains('button', 'Try 300'));
    expectHandoff('b200', 'mi355x', 300);
    changeSpeed(350);
    expectHandoff('b200', 'mi355x', 350);
    expect(get('button').textContent).toBe('Try 400 tok/s/user');
    click(contains('button', 'Try 400'));
    expectHandoff('b200', 'mi355x', 400);
    click(contains('button', 'Try 300'));
    expectHandoff('b200', 'mi355x', 300);
  });

  it('links the actual fallback pair and speed, retaining a tie, preview and locale', async () => {
    show([series('tpuv7_sglang', 120, 90, 311, true), series('b300_vllm', 120, 95, 311)], 'zh');
    await eventually(() => get(open));
    expect(get('[aria-live="polite"]').textContent).toContain('在 311 tok/s/user 时表现相同');
    expect(get('p strong').textContent).toBe('0.0%');
    expect(get('p strong').parentElement?.dataset.lead).toBeUndefined();
    expect($('button')).toBeNull();
    expect(get('dt small').textContent).toBe('预览');
    expectHandoff('b300', 'tpuv7', 311);
    expect(get<HTMLAnchorElement>(open).pathname).toBe(`/zh${path}`);
  });

  it('steps over a gap in either direction for keyboard and assistive input', async () => {
    const early = series('b200_vllm', 120, 110);
    early.points[1].x = 320;
    show([early, series('b200_sglang', 105, 80, 350), series('mi355x_vllm', 100, 70)]);
    await eventually(() => get(open));
    changeSpeed(320);
    expectHandoff('b200', 'mi355x', 320);
    changeSpeed(321);
    expectHandoff('b200', 'mi355x', 350);
    changeSpeed(349);
    expectHandoff('b200', 'mi355x', 320);
  });

  it('commits assistive range input immediately and lets the browser open the exact URL', async () => {
    show([series('b200_vllm', 120, 70), series('mi355x_vllm', 100, 80)]);
    await eventually(() => get(open));
    focus(get(range));
    changeSpeed(400);
    expectHandoff('b200', 'mi355x', 400);
    expect(get('[aria-live="polite"]').textContent).toContain('B200 trails by 12.5%');
    expect(document.activeElement).toBe(get(range));

    expectNativeNavigation(open);
    expect(track).toHaveBeenCalledWith(
      'landing_comparison_opened',
      expect.objectContaining({ gpus: ['b200', 'mi355x'], interactivity: 400 }),
    );
  });

  for (const locale of ['en', 'zh'] as const) {
    it(`opens unfiltered rankings without reusing dashboard state in ${locale}`, async () => {
      const { container } = show([], locale);
      container.dataset.analyticsPlacement = 'landing_hero';
      await eventually(() => get('[role="status"]'));
      expect(get(all).getAttribute('href')).toBe(locale === 'zh' ? `/zh${path}` : path);
      expectNativeNavigation(all);
      expect(track).toHaveBeenCalledTimes(1);
      expect(track).toHaveBeenCalledWith('compare_agentx_dashboard_clicked', {
        target: LANDING_MODEL,
        surface: 'landing',
        placement: 'landing_hero',
      });
    });
  }

  it('previews one coherent comparison and restores the last selection on a cancelled drag', async () => {
    show([series('b200_vllm', 120, 70), series('mi355x_vllm', 100, 80)]);
    await eventually(() => get(open));
    const slider = get(range);
    const pointer = { bubbles: true, pointerId: 1, button: 0 };
    dispatch(slider, new PointerEvent('pointerdown', pointer));
    changeSpeed(275);
    expect(get('p + p').textContent).toBe('Outside the shared range');
    expect(get(open).hasAttribute('href')).toBe(false);
    expect(get(open).getAttribute('aria-disabled')).toBe('true');
    changeSpeed(400);
    expectHandoff('b200', 'mi355x', 400);
    expect(get('p strong').textContent).toBe('−12.5%');
    expect($$('button:disabled')).toHaveLength(1);
    expect(get('button').textContent).toBe('Try 300 tok/s/user');
    expect(get('[aria-live="polite"]').textContent).toBe('');
    dispatch(slider, new PointerEvent('pointercancel', pointer));
    expectHandoff('b200', 'mi355x', 300);
    expect(get('button:enabled').textContent).toBe('Try 400 tok/s/user');
    expect(track).not.toHaveBeenCalled();
    dispatch(slider, new PointerEvent('pointerdown', pointer));
    changeSpeed(400);
    dispatch(slider, new PointerEvent('pointerup', pointer));
    dispatch(slider, new PointerEvent('lostpointercapture', pointer));
    expectHandoff('b200', 'mi355x', 400);
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('shows the actual dates of the measurements bracketing a stitched estimate', async () => {
    const b200 = series('b200_vllm', 120, 70);
    b200.points[0].date = '2026-12-21';
    const points = b200.points.map((point) => ({ ...point, curveDate: '2026-12-23' }));
    show([{ ...b200, points }, series('mi355x_vllm', 100, 80)]);
    await eventually(() => get(open));
    expect(get('dd time').getAttribute('datetime')).toBe('2026-12-21');
    changeSpeed(350);
    expect(get('dd').textContent).toContain('Multiple dates');
    expect($('time', get('dd'))).toBeNull();
    expectHandoff('b200', 'mi355x', 350);
    changeSpeed(400);
    expect(get('dd time').getAttribute('datetime')).toBe('2026-12-23');
  });

  it('retains the non-standard preview warning for a fallback pair on both locales', async () => {
    const rows = [series('b200_vllm', 120, 70), series('sn50_vllm', 100, 80, 300, true)];
    for (const locale of ['en', 'zh'] as const) {
      show(rows, locale);
      await eventually(() => get(open));
      expectHandoff('b200', 'sn50', 300);
      const warning = get('[role="note"]').textContent;
      expect(warning).toContain('SN50');
      expect(warning).toContain(
        locale === 'zh' ? '数值准确性可能存在问题' : 'may have numerical accuracy issues',
      );
    }
  });

  it('keeps a working dashboard link during a load and retires a cached result if refresh fails', async () => {
    const client = new QueryClient();
    const rows = [series('b200_vllm', 120, 70), series('mi355x_vllm', 100, 80)];
    show(rows, 'en', client);
    expect(get('[role="status"]').textContent).toContain('Loading benchmarks');
    const estimate = contains('p', 'Owned hardware with provisioned host memory');
    expect($('[role="note"]')).toBeNull();
    expect($(range)).toBeNull();
    const dashboard = get(all);
    expect(dashboard.getAttribute('href')).toBe(path);
    focus(dashboard);
    expect($(open)).toBeNull();
    await eventually(() => get(open));
    expect(contains('p', 'Owned hardware with provisioned host memory')).toBe(estimate);
    expect(document.activeElement).toBe(dashboard);
    stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 503 })));
    await client.refetchQueries();
    await eventually(() => expect(get('[role="status"]').textContent).toContain('couldn’t load'));
    expect(estimate.isConnected).toBe(false);
    expect($(open)).toBeNull();
    expect(get(all).getAttribute('href')).toBe(path);
    expect(document.activeElement).toBe(dashboard);
    stubGlobal('fetch', () =>
      Promise.resolve(
        Response.json({ params: { model: LANDING_MODEL, date: null }, series: rows }),
      ),
    );
    click(contains('button', 'Try again'));
    await eventually(() => get(open));
    expectHandoff('b200', 'mi355x', 300);
  });

  it('returns to a covered speed when the refreshed measurements lose the selected overlap', async () => {
    const client = new QueryClient();
    const rows = [series('b200_vllm', 120, 70), series('mi355x_vllm', 100, 80)];
    show(rows, 'en', client);
    await eventually(() => get(open));
    click(contains('button', 'Try 400'));
    expectHandoff('b200', 'mi355x', 400);
    rows[1].points[1].x = 375;
    await client.refetchQueries();
    await eventually(() => expectHandoff('b200', 'mi355x', 300));
    expect(get('[aria-live="polite"]').textContent).toContain(
      'B200 leads by 20.0% at 300 tok/s/user',
    );
    expect(get('p strong').textContent).toBe('+20.0%');
  });

  it('offers only the dashboard when all eligible curves are for a single accelerator', async () => {
    show([series('b200_vllm', 120, 90), series('b200_sglang', 130, 70)]);
    await eventually(() =>
      expect(get('[role="status"]').textContent).toContain('No two accelerators'),
    );
    expect($(open)).toBeNull();
    expect($('figure')).toBeNull();
    expect(get(all).getAttribute('href')).toBe(path);
  });
});
