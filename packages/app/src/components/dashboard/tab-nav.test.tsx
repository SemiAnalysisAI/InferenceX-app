// @test-environment jsdom
import { afterEach, beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import {
  act,
  type ComponentProps,
  type ReactNode,
  startTransition,
  Suspense,
  use,
  useContext,
  useEffect,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { UrlStateKey, UrlStateParams } from '@/lib/routing/url-state';
import {
  CLIENT_PATHNAME_CHANGE_EVENT,
  CLIENT_SEARCH_CHANGE_EVENT,
} from '@/lib/routing/client-navigation';
import { click } from '@/test/dom';
import { advanceTimersByTime, runAllTimers, useFakeTimers, useRealTimers } from '@/test/helpers';

// Next's Link navigates through router internals. This one pushes through the router context,
// after the caller's onClick, as Next's does.
function Link({
  href,
  onClick,
  prefetch: _prefetch,
  ...props
}: ComponentProps<'a'> & { href: string; prefetch?: unknown }) {
  const router = useContext(AppRouterContext);
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        router?.push(href);
      }}
    />
  );
}
mock.module('next/link', () => ({ default: Link, useLinkStatus: () => ({ pending: false }) }));
mock.module('next/dynamic', () => ({ default: () => () => null }));
const analytics = { ...(await import('@/lib/analytics/analytics')) };
const track = vi.fn();
mock.module('@/lib/analytics/analytics', () => ({ ...analytics, track }));

// Imported after the mocks, so these modules bind to them.
const { TabNav } = await import('./tab-nav');
const { useClientPathname } = await import('@/hooks/useClientPathname');
const { useUrlState } = await import('@/hooks/useUrlState');
const { useUrlStateSync } = await import('@/hooks/useChartContext');
const {
  buildShareUrl,
  hasExplicitUrlParam,
  readUrlParams,
  refreshUrlParams,
  refreshUrlParamsOnNavigation,
  showUrlStatePage,
  writeUrlParams,
} = await import('@/lib/routing/url-state');
const { getProfitHardwareSeed, recordProfitPick, resetCrossTabSelection } =
  await import('@/lib/routing/cross-tab-selection');
const { setInferenceNavigationModel } = await import('@/lib/routing/inference-navigation-state');
// The tab loads its handoff on the first switch. Every test but one runs after that load.
await import('@/lib/routing/cross-tab-href');

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Stands in for Next's app router. A push renders the destination in a transition once its
 * payload arrives, keeps the committed page on screen and interactive until then, and writes the
 * URL at commit in an insertion effect.
 */
const payloads: PromiseWithResolvers<void>[] = [];
/** Follows a link that is not a tab, such as one inside a page. */
let routerPush: (href: string) => void = () => {};

interface Route {
  href: string;
  payload: Promise<void> | null;
}

function HistoryUpdater({ href }: { href: string }) {
  useInsertionEffect(() => {
    if (location.pathname + location.search !== href) history.pushState(null, '', href);
  }, [href]);
  return null;
}

function Routed({ route, children }: { route: Route; children: (path: string) => ReactNode }) {
  if (route.payload) use(route.payload);
  const url = new URL(route.href, location.origin);
  return (
    <PathnameContext.Provider value={url.pathname}>
      <SearchParamsContext.Provider value={url.searchParams}>
        <HistoryUpdater href={route.href} />
        {children(url.pathname)}
      </SearchParamsContext.Provider>
    </PathnameContext.Provider>
  );
}

function Router({ children }: { children: (path: string) => ReactNode }) {
  const [route, setRoute] = useState<Route>(() => ({
    href: location.pathname + location.search,
    payload: null,
  }));
  const router = useMemo(
    () => ({
      push(href: string) {
        const payload = Promise.withResolvers<void>();
        payloads.push(payload);
        startTransition(() => setRoute({ href, payload: payload.promise }));
      },
      replace() {},
      refresh() {},
      back() {},
      forward() {},
      prefetch() {},
    }),
    [],
  );
  routerPush = router.push;
  useEffect(() => {
    const traverse = () =>
      startTransition(() => setRoute({ href: location.pathname + location.search, payload: null }));
    addEventListener('popstate', traverse);
    return () => removeEventListener('popstate', traverse);
  }, []);
  return (
    <AppRouterContext.Provider value={router as never}>
      <Suspense>
        <Routed route={route}>{children}</Routed>
      </Suspense>
    </AppRouterContext.Provider>
  );
}

const OPENED_KEYS: UrlStateKey[] = ['i_log', 'i_metric', 'i_active', 'i_prec', 'i_gpus', 'g_tco'];

/** A chart page. It reads its options once, on its first render, as InferenceContext does. */
interface Page {
  opened: UrlStateParams;
  /** Values its URL-sync effect writes, as useUrlStateSync callers do when data or a pick lands. */
  sync: (params: UrlStateParams) => void;
  /** An update unrelated to URL state, such as a query result or hover state. */
  rerender: () => void;
}
const pages: { inference?: Page; profit?: Page & { seed: unknown; clientPath: string } } = {};
/** When set, a destination page renders but does not commit until this settles. */
let commitAfter: Promise<void> | null = null;

function Uncommitted({ until }: { until: Promise<void> }) {
  use(until);
  return null;
}

function usePage(): Page {
  const { getUrlParam } = useUrlState();
  const [opened] = useState(
    () => Object.fromEntries(OPENED_KEYS.map((key) => [key, getUrlParam(key)])) as UrlStateParams,
  );
  const [synced, sync] = useState<UrlStateParams>({});
  const [, setTick] = useState(0);
  useUrlStateSync(synced, [synced]);
  // GlobalFilterProvider re-reads the committed URL in a layout effect.
  useLayoutEffect(() => {
    refreshUrlParams();
  }, []);
  return { opened, sync, rerender: () => setTick((tick) => tick + 1) };
}

function InferencePage() {
  pages.inference = usePage();
  return commitAfter && <Uncommitted until={commitAfter} />;
}

function ProfitPage() {
  const page = usePage();
  const [seed] = useState(getProfitHardwareSeed);
  const clientPath = useClientPathname(useContext(PathnameContext)!);
  pages.profit = { ...page, seed, clientPath };
  return commitAfter && <Uncommitted until={commitAfter} />;
}

/** Events the address-bar stores received while a page was rendering. */
const eventsInRender: string[] = [];
let rendering = false;
function recordInRender(event: Event) {
  if (rendering) eventsInRender.push(event.type);
}
addEventListener(CLIENT_PATHNAME_CHANGE_EVENT, recordInRender);
addEventListener(CLIENT_SEARCH_CHANGE_EVENT, recordInRender);

function OtherPage() {
  rendering = true;
  useUrlState();
  rendering = false;
  return commitAfter && <Uncommitted until={commitAfter} />;
}

let root: Root | null = null;

async function open(url: string) {
  history.replaceState(null, '', url);
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(() =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <Router>
          {(path) =>
            path === '/' ? null : (
              <>
                <TabNav />
                {path === '/infx/inference' || path.startsWith('/infx/inference/') ? (
                  <InferencePage />
                ) : path.startsWith('/infx/profit-estimator') ? (
                  <ProfitPage key={path} />
                ) : (
                  <OtherPage />
                )}
              </>
            )
          }
        </Router>
      </QueryClientProvider>,
    ),
  );
}

function tab(key: string): HTMLAnchorElement {
  return document.querySelector(`[data-testid="tab-trigger-${key}"]`)!;
}

const markedTabs = () =>
  Array.from(document.querySelectorAll('a[data-pending="true"]'), (link) => link.textContent);

/** Clicks a tab and lets its click handler finish. */
async function clickTab(key: string) {
  await act(async () => {
    click(tab(key));
    await import('@/lib/routing/cross-tab-href');
    await Promise.resolve();
  });
}

/** The destination's payload arrives, so the router renders and commits it. */
async function arrive(index = payloads.length - 1) {
  const payload = payloads[index]!;
  await act(async () => {
    payload.resolve();
    await payload.promise;
  });
}

async function settleWrites() {
  await act(() => advanceTimersByTime(150));
}

async function back() {
  await act(async () => {
    const traversed = Promise.withResolvers<void>();
    addEventListener('popstate', () => traversed.resolve(), { once: true });
    history.back();
    advanceTimersByTime(1);
    await traversed.promise;
  });
}

beforeEach(() => {
  useFakeTimers();
  resetCrossTabSelection();
  setInferenceNavigationModel('Kimi-K3');
  payloads.length = 0;
  delete pages.inference;
  delete pages.profit;
  commitAfter = null;
  eventsInRender.length = 0;
  track.mockClear();
  // Start each test from empty URL state.
  history.replaceState(null, '', '/infx/evaluation');
  refreshUrlParamsOnNavigation('/infx/evaluation');
  showUrlStatePage('/infx/evaluation')();
  writeUrlParams(Object.fromEntries(Object.keys(readUrlParams()).map((key) => [key, undefined])));
  runAllTimers();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  runAllTimers();
  useRealTimers();
});

describe('TabNav link to the profit estimator', () => {
  it.each([
    ['GLM-5.2', '', '/infx/profit-estimator/glm-5-3'],
    ['GLM-5.2', '&unofficialruns=12345', '/infx/profit-estimator/glm-5-3/unofficial-runs/12345'],
    ['Kimi-K3', '', '/infx/profit-estimator'],
    ['gpt-oss-120b', '', '/infx/profit-estimator'],
  ])('names the page a click opens from %s%s', async (model, search, page) => {
    setInferenceNavigationModel(model);
    await open(`/infx/inference?g_model=${model}${search}`);
    expect(tab('profit-estimator').getAttribute('href')).toBe(page);

    await clickTab('profit-estimator');
    await arrive();

    expect(location.pathname).toBe(page);
  });

  it('does not name the inference model on other pages', async () => {
    setInferenceNavigationModel('GLM-5.2');
    await open('/infx/evaluation');

    expect(tab('profit-estimator').getAttribute('href')).toBe('/infx/profit-estimator');
  });
});

describe('TabNav switching between inference and the profit estimator', () => {
  for (const full of [false, true]) {
    it(`preserves a pinned ${full ? 'chart' : 'comparison'} through a visit to Token profit`, async () => {
      const path = '/infx/inference/deepseek-v41-flash';
      setInferenceNavigationModel('DeepSeek-V4.1-Flash');
      const link =
        'i_accelerators=b200%2Cmi355x&i_speed=400&i_prec=fp4&i_seq=agentic-traces&i_mem=by-use';
      await open(`${path}?${link}${full ? '&i_full=1' : ''}`);
      if (full) await act(() => pages.inference!.sync({ i_frameworklabel: '0' }));
      await settleWrites();
      await clickTab('profit-estimator');
      await arrive();
      expect(location.search).not.toContain('i_speed');
      expect(location.search).not.toContain('i_accelerators');
      await clickTab('inference');
      await arrive();
      expect(location.pathname).toBe(path);
      const returned = new URLSearchParams(location.search);
      for (const [key, value] of new URLSearchParams(link)) expect(returned.get(key)).toBe(value);
      expect(returned.get('i_full')).toBe(full ? '1' : null);
      expect(returned.get('i_frameworklabel')).toBe(full ? '0' : null);
      expect(returned.has('g_model')).toBe(false);
    });
  }

  it('opens inference with its restored options when the profit estimator re-renders while it loads', async () => {
    await open('/infx/inference?g_model=Kimi-K3');
    await act(() => pages.inference!.sync({ i_log: '1', i_metric: 'y_costh' }));
    await settleWrites();
    await clickTab('profit-estimator');
    await arrive();

    await clickTab('inference');
    await act(() => pages.profit!.rerender());
    await arrive();

    expect(location.pathname).toBe('/infx/inference');
    expect(pages.inference!.opened).toMatchObject({ i_log: '1', i_metric: 'y_costh' });
  });

  it('opens inference with its restored options when the profit estimator re-renders before inference commits', async () => {
    await open('/infx/inference?g_model=Kimi-K3');
    await act(() => pages.inference!.sync({ i_log: '1', i_metric: 'y_costh' }));
    await settleWrites();
    await clickTab('profit-estimator');
    await arrive();

    const commit = Promise.withResolvers<void>();
    commitAfter = commit.promise;
    await clickTab('inference');
    await arrive();
    await act(() => pages.profit!.rerender());
    await act(async () => {
      commit.resolve();
      await commit.promise;
    });

    expect(location.pathname).toBe('/infx/inference');
    expect(pages.inference!.opened).toMatchObject({ i_log: '1', i_metric: 'y_costh' });
  });

  it('keeps the inference options when the reader clicks Inference before the profit estimator loads', async () => {
    await open('/infx/inference?g_model=Kimi-K3');
    await act(() =>
      pages.inference!.sync({ i_log: '1', i_metric: 'y_costh', i_active: 'b200_sglang' }),
    );
    await settleWrites();

    await clickTab('profit-estimator');
    await clickTab('inference');
    await arrive();

    expect(location.pathname).toBe('/infx/inference');
    const shared = new URL(buildShareUrl()).searchParams;
    expect(Object.fromEntries(shared)).toMatchObject({
      i_log: '1',
      i_metric: 'y_costh',
      i_active: 'b200_sglang',
    });
    expect(shared.get('i_prec')).toBeNull();
  });

  it('keeps the inference options when the reader clicks Inference after the profit estimator rendered', async () => {
    await open('/infx/inference?g_model=Kimi-K3');
    await act(() => pages.inference!.sync({ i_log: '1', i_metric: 'y_costh' }));
    await settleWrites();

    commitAfter = Promise.withResolvers<void>().promise;
    await clickTab('profit-estimator');
    await arrive();
    expect(pages.profit).toBeDefined();
    await clickTab('inference');
    await arrive();

    expect(location.pathname).toBe('/infx/inference');
    expect(Object.fromEntries(new URL(buildShareUrl()).searchParams)).toMatchObject({
      i_log: '1',
      i_metric: 'y_costh',
    });
  });

  it('follows the last tab clicked when the handoff is still loading', async () => {
    await open('/infx/inference?g_model=Kimi-K3');

    await act(async () => {
      click(tab('profit-estimator'));
      click(tab('inference'));
      await import('@/lib/routing/cross-tab-href');
      await Promise.resolve();
    });
    for (const index of payloads.keys()) await arrive(index);

    expect(location.pathname).toBe('/infx/inference');
  });

  it('hands the inference hardware and options over once when the Profit tab is double-clicked', async () => {
    await open('/infx/inference?g_model=Kimi-K3');
    await act(() => pages.inference!.sync({ i_metric: 'y_costh', i_active: 'b200_sglang' }));
    await settleWrites();

    await clickTab('profit-estimator');
    await clickTab('profit-estimator');
    await arrive();
    expect(pages.profit!.seed).toEqual({ model: 'Kimi-K3', keys: ['b200_sglang'] });
    expect(track.mock.calls.filter(([event]) => event === 'tab_changed')).toHaveLength(1);

    await clickTab('inference');
    await arrive();
    expect(pages.inference!.opened).toMatchObject({ i_metric: 'y_costh', i_active: 'b200_sglang' });
  });

  it('follows a click back to the loading tab after the reader clicked another tab', async () => {
    await open('/infx/inference?g_model=Kimi-K3');

    await clickTab('profit-estimator');
    await clickTab('operatorx');
    await clickTab('profit-estimator');
    for (const index of payloads.keys()) await arrive(index);

    expect(location.pathname).toStartWith('/infx/profit-estimator');
  });

  it('marks the tab whose page is loading until that page is on screen', async () => {
    await open('/infx/inference?g_model=Kimi-K3');
    expect(markedTabs()).toEqual([]);

    await clickTab('profit-estimator');
    expect(location.pathname).toBe('/infx/inference');
    expect(markedTabs()).toEqual(['Token profit', 'Token profit']);

    await arrive();
    expect(location.pathname).toBe('/infx/profit-estimator');
    expect(markedTabs()).toEqual([]);
  });

  it('stops marking a loading tab once the reader clicks another one', async () => {
    await open('/infx/inference?g_model=Kimi-K3');

    await clickTab('profit-estimator');
    await clickTab('operatorx');

    expect(tab('profit-estimator').dataset.pending).toBeUndefined();
  });

  it('does not open a later link to inference with a handoff the reader abandoned', async () => {
    await open('/infx/inference?g_model=Kimi-K3');
    await act(() => pages.inference!.sync({ i_metric: 'y_costh' }));
    await settleWrites();
    await clickTab('profit-estimator');
    await arrive();
    expect(location.pathname).toBe('/infx/profit-estimator');

    recordProfitPick('i_prec', 'fp8');
    await clickTab('inference');
    await clickTab('profit-estimator');
    await arrive();
    expect(location.pathname).toBe('/infx/profit-estimator');

    await act(() => routerPush('/infx/inference?g_model=Kimi-K3'));
    await arrive();

    expect(location.search).toBe('?g_model=Kimi-K3');
    expect(pages.inference!.opened.i_prec).toBeUndefined();
  });

  it('shows the chart the reader left when they go back', async () => {
    await open('/infx/inference?g_model=Kimi-K3&i_active=h200_vllm&i_prec=fp4');
    await act(() =>
      pages.inference!.sync({ i_log: '1', i_active: 'b200_sglang', g_rundate: '2026-11-05' }),
    );
    await settleWrites();
    await clickTab('profit-estimator');
    await arrive();
    await act(() => pages.profit!.sync({ g_tco: 'internal', i_gpus: 'b200_sglang' }));
    await settleWrites();
    await back();

    expect(location.pathname).toBe('/infx/inference');
    expect(pages.inference!.opened).toEqual({
      i_log: '1',
      i_metric: undefined,
      i_active: 'b200_sglang',
      i_prec: 'fp4',
      i_gpus: undefined,
      g_tco: undefined,
    });
    // GlobalFilterProvider mounts again and applies a run date only when the URL names it.
    expect(hasExplicitUrlParam('g_rundate')).toBe(true);
  });

  it('shows that chart after the reader went on to another tab and back twice', async () => {
    await open('/infx/inference?g_model=Kimi-K3');
    await act(() => pages.inference!.sync({ i_active: 'b200_sglang', g_rundate: '2026-11-05' }));
    await settleWrites();
    await clickTab('profit-estimator');
    await arrive();
    await act(() => routerPush('/infx/evaluation'));
    await arrive();
    await back();
    await back();

    expect(pages.inference!.opened.i_active).toBe('b200_sglang');
    expect(hasExplicitUrlParam('g_rundate')).toBe(true);
  });

  it('gives the other tabs their options back, but not chips the reader reset', async () => {
    await open('/infx/inference?g_model=Kimi-K3');
    await act(() => pages.inference!.sync({ i_active: 'b200_sglang', e_active: 'h200_vllm' }));
    await settleWrites();
    await clickTab('profit-estimator');
    await arrive();
    recordProfitPick('i_active', '');
    await clickTab('inference');
    await arrive();

    expect(pages.inference!.opened.i_active).toBe('');
    expect(readUrlParams().e_active).toBe('h200_vllm');
  });

  it('keeps a precision picked on the profit estimator when the Inference tab is double-clicked', async () => {
    await open('/infx/inference?g_model=Kimi-K3&i_prec=fp4');
    await clickTab('profit-estimator');
    await arrive();
    recordProfitPick('i_prec', 'fp8');
    await act(() => pages.profit!.sync({ i_prec: 'fp8' }));
    await settleWrites();

    await clickTab('inference');
    await clickTab('inference');
    await arrive();

    expect(new URL(location.href).searchParams.get('i_prec')).toBe('fp8');
    expect(pages.inference!.opened.i_prec).toBe('fp8');
  });
});

describe('Opening a chart by a link that names its options', () => {
  const LINK = '/infx/inference?g_model=Kimi-K3&i_log=1&i_active=b200_sglang';

  it('shows them when the reader comes from another tab', async () => {
    await open('/infx/evaluation');
    await act(() => routerPush(LINK));
    await arrive();

    expect(pages.inference!.opened).toMatchObject({ i_log: '1', i_active: 'b200_sglang' });
  });

  it('shows them on a chart the reader changed before', async () => {
    await open('/infx/inference?g_model=Kimi-K3');
    await act(() => pages.inference!.sync({ i_active: 'h200_vllm' }));
    await settleWrites();
    await clickTab('profit-estimator');
    await arrive();
    await back();
    await act(() => routerPush('/'));
    await arrive();
    await act(() => routerPush(LINK));
    await arrive();

    expect(pages.inference!.opened).toMatchObject({ i_log: '1', i_active: 'b200_sglang' });
  });

  it('shows them after a tab switch the reader abandoned', async () => {
    await open('/infx/inference?g_model=Kimi-K3&i_active=h200_vllm');
    await clickTab('profit-estimator');
    await act(() => routerPush('/'));
    await arrive();
    await act(() => routerPush(LINK));
    await arrive();

    expect(pages.inference!.opened).toMatchObject({ i_log: '1', i_active: 'b200_sglang' });
  });

  it('forgets them when the reader goes back before the chart is on screen', async () => {
    await open('/infx/inference?g_model=Kimi-K3&i_active=h200_vllm');
    await clickTab('profit-estimator');
    await arrive();
    const commit = Promise.withResolvers<void>();
    commitAfter = commit.promise;
    await act(() => routerPush(LINK));
    await arrive();
    commitAfter = null;
    await back();

    expect(pages.inference!.opened).toMatchObject({ i_log: undefined, i_active: 'h200_vllm' });
  });
});

describe('Leaving a page by Back', () => {
  it('keeps a pick made just before when the page renders again on the way out', async () => {
    await open('/infx/evaluation');
    await act(() => routerPush('/infx/inference?g_model=Kimi-K3'));
    await arrive();
    await act(() => pages.inference!.sync({ i_active: 'h200_vllm' }));
    const commit = Promise.withResolvers<void>();
    commitAfter = commit.promise;
    await back();
    await act(() => pages.inference!.rerender());
    await act(async () => {
      commit.resolve();
      await commit.promise;
    });

    expect(location.pathname).toBe('/infx/evaluation');
    expect(readUrlParams().i_active).toBe('h200_vllm');
  });
});

describe('Leaving a page by any link', () => {
  it('keeps a pick the page wrote just before the link in the entry Back returns to', async () => {
    await open('/infx/profit-estimator/kimi-k3');
    await act(() => pages.profit!.sync({ g_tco: 'internal' }));

    await clickTab('operatorx');
    await arrive();
    await settleWrites();
    expect(eventsInRender).toEqual([]);
    await back();

    expect(location.pathname).toBe('/infx/profit-estimator/kimi-k3/tco-basis/internal');
    expect(pages.profit!.opened.g_tco).toBe('internal');
  });

  it('tells the address-bar stores of the page being left about the pick after the render', async () => {
    await open('/infx/profit-estimator/kimi-k3');
    await act(() => pages.profit!.sync({ g_tco: 'internal' }));

    commitAfter = Promise.withResolvers<void>().promise;
    await clickTab('operatorx');
    await arrive();

    expect(eventsInRender).toEqual([]);
    expect(location.pathname).toBe('/infx/profit-estimator/kimi-k3/tco-basis/internal');
    expect(pages.profit!.clientPath).toBe('/infx/profit-estimator/kimi-k3/tco-basis/internal');
  });
});
