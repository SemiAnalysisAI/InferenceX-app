import { describe, it, expect, vi, beforeEach, afterEach } from 'bun:test';
import { setInferenceNavigationModel } from '@/lib/routing/inference-navigation-state';
import type * as UrlState from '@/lib/routing/url-state';
import {
  advanceTimersByTimeAsync,
  runAllTimersAsync,
  stubGlobal,
  unstubAllGlobals,
  useFakeTimers,
  useRealTimers,
} from '@/test/helpers';

// url-state keeps module-level state and reads the URL at import time. bun:test has no
// resetModules, so each reset loads a fresh copy under a new specifier and clears the shared
// navigation model it reads.
let moduleGeneration = 0;
function resetModules() {
  moduleGeneration += 1;
  setInferenceNavigationModel(undefined);
}
function importUrlState(): Promise<typeof UrlState> {
  return import(`@/lib/routing/url-state?generation=${moduleGeneration}`);
}

function setupWindow(search = '', pathname = '/infx/inference', hash = '') {
  const location = {
    search,
    pathname,
    hash,
    origin: 'https://example.com',
  };
  const history = { replaceState: vi.fn(), state: { __NA: 1 } };

  stubGlobal('window', { location, history, dispatchEvent: vi.fn() });
  return { location, history };
}

describe('PARAM_DEFAULTS', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
    setupWindow();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('defaults TCO to External so only Internal is share-link state', async () => {
    const { PARAM_DEFAULTS } = await importUrlState();
    expect(PARAM_DEFAULTS.g_tco).toBe('external');
  });

  it('defaults the chip basis to per pool so only the total basis is share-link state', async () => {
    const { PARAM_DEFAULTS } = await importUrlState();
    expect(PARAM_DEFAULTS.g_chips).toBe('pool');
  });

  it('has an EMPTY default for i_seq so the selected scenario is always written', async () => {
    const { PARAM_DEFAULTS } = await importUrlState();
    expect(PARAM_DEFAULTS.i_seq).toBe('');
  });

  it('opens on tokens per dollar', async () => {
    const { DEFAULT_Y_AXIS_METRIC } = await importUrlState();
    const { DEFAULT_METRIC_CONFIG_KEY } = await import('@/components/inference/metric-registry');
    expect(DEFAULT_Y_AXIS_METRIC).toBe('y_tokensPerDollarH');
    expect(DEFAULT_Y_AXIS_METRIC).toBe(DEFAULT_METRIC_CONFIG_KEY);
  });

  it('has expected default for r_range', async () => {
    const { PARAM_DEFAULTS } = await importUrlState();
    expect(PARAM_DEFAULTS.r_range).toBe('last-3-months');
  });

  it('has empty string defaults for optional params', async () => {
    const { PARAM_DEFAULTS } = await importUrlState();
    expect(PARAM_DEFAULTS.g_rundate).toBe('');
    expect(PARAM_DEFAULTS.i_gpus).toBe('');
    expect(PARAM_DEFAULTS.e_bench).toBe('');
  });

  it('has an empty default for the measured-power quick filter (filter off)', async () => {
    const { PARAM_DEFAULTS } = await importUrlState();
    expect(PARAM_DEFAULTS.i_power).toBe('');
  });

  it('has empty string default for i_gradlabel', async () => {
    const { PARAM_DEFAULTS } = await importUrlState();
    expect(PARAM_DEFAULTS.i_gradlabel).toBe('');
  });

  it('defaults offloading labels off and preserves the on override in share links', async () => {
    setupWindow('?i_offloadlabel=1');
    const { PARAM_DEFAULTS, readUrlParams, buildShareUrl, writeUrlParams } = await importUrlState();
    expect(PARAM_DEFAULTS.i_offloadlabel).toBe('0');
    expect(readUrlParams().i_offloadlabel).toBe('1');
    expect(new URL(buildShareUrl()).searchParams.get('i_offloadlabel')).toBe('1');
    writeUrlParams({ i_offloadlabel: '0' });
    expect(new URL(buildShareUrl()).searchParams.has('i_offloadlabel')).toBe(false);
  });

  it('defaults framework labels on and preserves only the off override in share links', async () => {
    setupWindow('?i_frameworklabel=0');
    const { PARAM_DEFAULTS, readUrlParams, buildShareUrl, writeUrlParams } = await importUrlState();
    expect(PARAM_DEFAULTS.i_frameworklabel).toBe('1');
    expect(readUrlParams().i_frameworklabel).toBe('0');
    expect(new URL(buildShareUrl()).searchParams.get('i_frameworklabel')).toBe('0');
    writeUrlParams({ i_frameworklabel: '1' });
    expect(new URL(buildShareUrl()).searchParams.has('i_frameworklabel')).toBe(false);
  });

  it.each(['1', '2'])(
    'preserves frontier mode %s and ignores retired hinterland state in share links',
    async (mode) => {
      setupWindow(`?i_frontier=${mode}&i_hinterland=${mode}`);
      const { PARAM_DEFAULTS, readUrlParams, buildShareUrl } = await importUrlState();
      expect(PARAM_DEFAULTS.i_frontier).toBe('');
      expect(PARAM_DEFAULTS).not.toHaveProperty('i_hinterland');
      expect(readUrlParams()).toMatchObject({ i_frontier: mode });
      expect(readUrlParams()).not.toHaveProperty('i_hinterland');
      const url = new URL(buildShareUrl());
      expect(url.searchParams.get('i_frontier')).toBe(mode);
      expect(url.searchParams.has('i_hinterland')).toBe(false);
    },
  );

  it('has empty string default for i_advlabel', async () => {
    const { PARAM_DEFAULTS } = await importUrlState();
    expect(PARAM_DEFAULTS.i_advlabel).toBe('');
  });

  it('strips the normalized revenue source but preserves OpenRouter as explicit state', async () => {
    const { PARAM_DEFAULTS } = await importUrlState();
    expect(PARAM_DEFAULTS.i_revenue).toBe('normalized');
  });

  it('has empty string defaults for legend-active params', async () => {
    const { PARAM_DEFAULTS } = await importUrlState();
    expect(PARAM_DEFAULTS.i_active).toBe('');
    expect(PARAM_DEFAULTS.i_best).toBe('');
    expect(PARAM_DEFAULTS.e_active).toBe('');
    expect(PARAM_DEFAULTS.r_active).toBe('');
  });

  it('keeps the fleet defaults aligned with URL-state stripping', async () => {
    const { DEFAULT_FLEET_MW, DEFAULT_LIFECYCLE_RAMP_MONTHS, PARAM_DEFAULTS } =
      await importUrlState();
    expect(DEFAULT_FLEET_MW).toBe('10');
    expect(DEFAULT_LIFECYCLE_RAMP_MONTHS).toBe('0.5');
    expect(PARAM_DEFAULTS.c_mw).toBe(DEFAULT_FLEET_MW);
    expect(PARAM_DEFAULTS.c_ramp).toBe(DEFAULT_LIFECYCLE_RAMP_MONTHS);
    expect(PARAM_DEFAULTS.c_costcap).toBe('');
  });
});

describe('readUrlParams', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('returns params that were in the URL at load time', async () => {
    setupWindow('?g_model=llama-3&i_seq=2k/4k');
    const { readUrlParams } = await importUrlState();
    const params = readUrlParams();
    expect(params.g_model).toBe('llama-3');
    expect(params.i_seq).toBe('2k/4k');
  });

  it('reads the Internal TCO basis from the URL', async () => {
    setupWindow('?g_tco=internal');
    const { readUrlParams } = await importUrlState();
    expect(readUrlParams().g_tco).toBe('internal');
  });

  it('reads i_gradlabel and i_advlabel from URL', async () => {
    setupWindow('?i_gradlabel=0&i_advlabel=1');
    const { readUrlParams } = await importUrlState();
    const params = readUrlParams();
    expect(params.i_gradlabel).toBe('0');
    expect(params.i_advlabel).toBe('1');
  });

  it('reads the token-revenue price source from the URL', async () => {
    setupWindow('?i_revenue=openrouter');
    const { readUrlParams } = await importUrlState();
    expect(readUrlParams().i_revenue).toBe('openrouter');
  });

  it('returns empty object when no URL params exist', async () => {
    setupWindow('');
    const { readUrlParams } = await importUrlState();
    expect(readUrlParams()).toEqual({});
  });

  it('ignores unknown URL params', async () => {
    setupWindow('?g_model=test&unknown_key=value');
    const { readUrlParams } = await importUrlState();
    const params = readUrlParams();
    expect(params.g_model).toBe('test');
    expect(params).not.toHaveProperty('unknown_key');
  });

  it('reads share-link params without rewriting the address bar', async () => {
    const { history } = setupWindow(
      '?g_model=test&eval=42',
      '/zh/infx/evaluation',
      '#sample-detail',
    );
    const pristine = vi.fn();
    stubGlobal('History', { prototype: { replaceState: pristine } });
    const { readUrlParams } = await importUrlState();
    await runAllTimersAsync();

    expect(readUrlParams().g_model).toBe('test');
    expect(history.replaceState).not.toHaveBeenCalled();
    expect(pristine).not.toHaveBeenCalled();
  });
});

describe('refreshUrlParams', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('picks up params that arrived via a client-side navigation', async () => {
    const { location } = setupWindow('', '/');
    const { readUrlParams, refreshUrlParams } = await importUrlState();
    expect(readUrlParams().g_model).toBeUndefined();

    location.search = '?g_model=Qwen-3.5-397B-A17B&i_seq=agentic-traces';
    location.pathname = '/infx/inference';
    const refreshed = refreshUrlParams();

    expect(refreshed.g_model).toBe('Qwen-3.5-397B-A17B');
    expect(refreshed.i_seq).toBe('agentic-traces');
    expect(readUrlParams().g_model).toBe('Qwen-3.5-397B-A17B');
  });

  it('keeps existing params when the new URL omits them', async () => {
    const { location } = setupWindow('?g_model=Kimi-K3&i_seq=agentic-traces', '/infx/inference');
    const { refreshUrlParams } = await importUrlState();

    location.search = '?i_seq=8k/1k';
    const refreshed = refreshUrlParams();

    expect(refreshed.i_seq).toBe('8k/1k');
    expect(refreshed.g_model).toBe('Kimi-K3');
  });

  it('flushes a pending filter before a retained provider refreshes on navigation', async () => {
    const { location } = setupWindow('?g_model=Kimi-K3', '/infx/inference');
    const { readUrlParams, refreshUrlParams, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Qwen-3.5-397B-A17B' });
    location.search = '';
    location.pathname = '/infx/evaluation';
    refreshUrlParams();

    expect(readUrlParams().g_model).toBe('Qwen-3.5-397B-A17B');
  });

  it('tracks explicit navigation intent separately from serialized state', async () => {
    const { location } = setupWindow('', '/infx/inference');
    const { hasExplicitUrlParam, refreshUrlParams, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3' });
    expect(hasExplicitUrlParam('g_model')).toBe(false);

    location.search = '?g_model=GLM-5.2';
    refreshUrlParams();
    expect(hasExplicitUrlParam('g_model')).toBe(true);

    location.search = '';
    refreshUrlParams();
    expect(hasExplicitUrlParam('g_model')).toBe(false);
  });

  it('ignores unknown params', async () => {
    const { location } = setupWindow('', '/');
    const { refreshUrlParams } = await importUrlState();
    location.search = '?g_model=GLM-5.2&not_a_real_key=x';
    const refreshed = refreshUrlParams();
    expect(refreshed.g_model).toBe('GLM-5.2');
    expect(refreshed).not.toHaveProperty('not_a_real_key');
  });

  it('is a no-op without a window (SSR)', async () => {
    stubGlobal('window', undefined);
    const { refreshUrlParams } = await importUrlState();
    expect(() => refreshUrlParams()).not.toThrow();
  });
});

describe('hasAnyUrlParams', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('returns true when search has known params', async () => {
    setupWindow('?g_model=test');
    const { hasAnyUrlParams } = await importUrlState();
    expect(hasAnyUrlParams()).toBe(true);
  });

  it('returns false when search has only unknown params', async () => {
    setupWindow('?foo=bar');
    const { hasAnyUrlParams } = await importUrlState();
    expect(hasAnyUrlParams()).toBe(false);
  });

  it('returns false when search is empty', async () => {
    setupWindow('');
    const { hasAnyUrlParams } = await importUrlState();
    expect(hasAnyUrlParams()).toBe(false);
  });
});

describe('writeUrlParams + buildShareUrl', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it.each(['/infx/inference', '/zh/infx/inference'])(
    'keeps the selected legacy model in share links from %s',
    async (pathname) => {
      setupWindow('', pathname);
      const { writeUrlParams, buildShareUrl } = await importUrlState();
      setInferenceNavigationModel('DeepSeek-V4-Pro');
      writeUrlParams({ g_model: 'DeepSeek-V4-Pro' });
      await advanceTimersByTimeAsync(200);
      const url = new URL(buildShareUrl());
      expect(url.pathname).toBe(pathname);
      expect(url.searchParams.get('g_model')).toBe('DeepSeek-V4-Pro');
    },
  );

  it.each([
    '/infx/evaluation',
    '/zh/infx/historical',
    '/infx/calculator',
    '/infx/fleet',
    '/infx/first-token',
    '/zh/infx/cache-reuse',
  ])('names the default model in share links from %s', async (pathname) => {
    setupWindow('', pathname);
    const { writeUrlParams, buildShareUrl } = await importUrlState();
    setInferenceNavigationModel('DeepSeek-V4.1-Flash');
    writeUrlParams({ g_model: 'DeepSeek-V4.1-Flash' });
    await advanceTimersByTimeAsync(200);
    const url = new URL(buildShareUrl());
    expect(url.pathname).toBe(pathname);
    expect(url.search).toBe('?g_model=DeepSeek-V4.1-Flash');
  });

  it.each(['/pwx', '/zh/pwx'])(
    'keeps a pick of the global default model in PowerX share links from %s',
    async (pathname) => {
      setupWindow('', pathname);
      const { writeUrlParams, buildShareUrl } = await importUrlState();
      setInferenceNavigationModel('DeepSeek-V4-Pro');
      writeUrlParams({ g_model: 'DeepSeek-V4-Pro' });
      await advanceTimersByTimeAsync(200);
      expect(new URL(buildShareUrl()).searchParams.get('g_model')).toBe('DeepSeek-V4-Pro');
    },
  );

  it('does not remember the PowerX default model for other tabs', async () => {
    setupWindow('', '/pwx');
    const { writeUrlParams, buildShareUrl, readUrlParams } = await importUrlState();
    writeUrlParams({ g_model: 'Kimi-K3.1-Pro' });
    await advanceTimersByTimeAsync(200);
    expect(new URL(buildShareUrl()).searchParams.has('g_model')).toBe(false);
    expect(readUrlParams().g_model).toBeUndefined();
  });

  it('omits stale CollectiveX unknown pins even before the dataset loads', async () => {
    setupWindow('?cx_workload=unknown&cx_backend=deepep-v26', '/colx');
    const { buildShareUrl } = await importUrlState();
    expect(new URL(buildShareUrl()).search).toBe('?cx_backend=deepep-v26');
  });

  it.each([
    ['/ubx/mem-bw', 'u_metric=latency&u_hidden=series'],
    ['/ubx/blackwell/mma', 'u_metric=latency_cycles&u_modes=1sm.2sm&u_hidden=series'],
    [
      '/zh/ubx/trainium3/hbm-bandwidth/',
      'u_direction=store&u_scopes=both&u_metric=mbu_pct&u_hidden=series',
    ],
    ['/ubx/trainium3/topology', 'view=2d&select=core1'],
    ['/zh/news', 'engine=vllm&vendor=amd'],
    ['/infx/historical/kimi-k3', 'h_view=waterfall'],
    ['/zh/infx/submissions', 's_hidden=series'],
    ['/infx/gpu-specs', 'gs_view=chart&gs_metric=fp8&gs_hidden=a'],
    ['/colx', 'cx_hidden=a&cx_range_hidden=b&cx_swap_hidden=c'],
    ['/colx', 'cx_workload=deepseek-v4-pro&cx_phase=decode&cx_phase=prefill&cx_sku='],
    [
      '/zh/colx',
      'cx_version=1&cx_suite=swap&cx_workload=deepseek-v4-pro&cx_ep=16&cx_phase=prefill&cx_mode=normal&cx_precision=bf16&cx_operation=dispatch&cx_percentile=p90&cx_axis=payload-rate&cx_sku=b300&cx_backend=deepep&cx_view=series&cx_hidden=a&cx_swap_view=series&cx_swap_metric=latency&cx_swap_direction=d2h&cx_swap_layout=random&cx_swap_percentile=p95&cx_swap_hidden=b',
    ],
    ['/infx/inference/agentic/440106', 'view=timeline'],
    ['/infx/agentic-workload-explorer/sessions', 'version=2&harness=all&minReqs=10'],
    [
      '/zh/infx/agentic-workload-explorer/sessions/123/tokens-over-time',
      'version=2&view=trajectories&mode=hash&agent=main',
    ],
    ['/infx/agentic-workload-explorer/sessions/123/conversation', 'version=2'],
  ])('only shares live controls belonging to %s', async (pathname, query) => {
    setupWindow(
      `?${query}&inner=private&prompt=secret&workload=unrelated&p_visible=other`,
      pathname,
      '#details',
    );
    const { buildShareUrl } = await importUrlState();
    expect(buildShareUrl()).toBe(`https://example.com${pathname}?${query}#details`);
  });

  it.each(['/infx/profit-estimator', '/zh/infx/profit-estimator-per-gigawatt'])(
    'preserves profit visibility beside canonical filters on %s',
    async (pathname) => {
      setupWindow('?p_visible=gpu&h_view=line&query=ignored', pathname, '#summary');
      const { buildShareUrl, writeUrlParams } = await importUrlState();
      writeUrlParams({ g_model: 'Kimi-K3', i_prec: 'fp8' });
      const url = new URL(buildShareUrl());
      expect(url.pathname).toContain(`${pathname}/kimi-k3/`);
      expect(url.pathname).toContain('fp8');
      expect(url.search).toBe('?p_visible=gpu');
      expect(url.hash).toBe('#summary');
    },
  );

  it('does not pass a previous inference selection to a standalone benchmark', async () => {
    const { location } = setupWindow('', '/infx/inference');
    const { buildShareUrl, writeUrlParams } = await importUrlState();
    writeUrlParams({ i_active: 'b300' });
    location.pathname = '/ubx/huawei/gemm';
    location.search = '?u_hidden=series&u_metric=latency&select=core1';
    expect(new URL(buildShareUrl()).search).toBe('?u_hidden=series&u_metric=latency');
  });

  it('keeps news comparison dates on inference links, without unrelated live controls', async () => {
    const run = '2026-12-14~r48390981473';
    const dates = `2026-11-29~r46227481371,${run}`;
    setupWindow(`?i_dates=${dates}&i_focus_date=${run}&view=timeline&u_hidden=x&h_view=line`);
    const { buildShareUrl } = await importUrlState();
    expect(Object.fromEntries(new URL(buildShareUrl()).searchParams)).toEqual({
      i_dates: dates,
      i_focus_date: run,
    });
  });

  it.each(['/overview', '/zh/overview'])(
    'carries the overview selections into share links from %s',
    async (pathname) => {
      setupWindow('?tier=150&engine=all&compare=90d&models=all&unrelated=1', pathname);
      const { buildShareUrl } = await importUrlState();
      const url = new URL(buildShareUrl());
      expect(url.pathname).toBe(pathname);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        tier: '150',
        engine: 'all',
        compare: '90d',
        models: 'all',
      });
    },
  );

  it.each(['/opx', '/zh/opx/moe', '/opx/model'])(
    'carries the OperatorX selections in the address bar into share links from %s',
    async (pathname) => {
      setupWindow(
        '?workload=dsv4&parallel=tp8&metric=time&model=DeepSeek-V4-Pro&hardware=b300,mi355x&baseline=b300&modelPrecision=fp8&modelBin=12&modelSweep=true&scatterPrecision=bf16&scatterNormalized=false&scatterLog=true&summaryPrecision=fp4&summaryNormalized=true&summarySharedOnly=false&unrelated=1',
        pathname,
      );
      const { buildShareUrl } = await importUrlState();
      const url = new URL(buildShareUrl());
      expect(url.pathname).toBe(pathname);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        workload: 'dsv4',
        parallel: 'tp8',
        metric: 'time',
        model: 'DeepSeek-V4-Pro',
        hardware: 'b300,mi355x',
        baseline: 'b300',
        modelPrecision: 'fp8',
        modelBin: '12',
        modelSweep: 'true',
        scatterPrecision: 'bf16',
        scatterNormalized: 'false',
        scatterLog: 'true',
        summaryPrecision: 'fp4',
        summaryNormalized: 'true',
        summarySharedOnly: 'false',
      });
    },
  );

  it('does not copy OperatorX params into share links on other tabs', async () => {
    setupWindow('?workload=dsv4&hardware=b300', '/infx/inference');
    const { buildShareUrl } = await importUrlState();
    const params = new URL(buildShareUrl()).searchParams;
    expect(params.has('workload')).toBe(false);
    expect(params.has('hardware')).toBe(false);
  });

  it('does not add the selected model to links from pages without one', async () => {
    setupWindow('', '/infx/submissions');
    const { buildShareUrl } = await importUrlState();
    setInferenceNavigationModel('DeepSeek-V4-Pro');
    expect(new URL(buildShareUrl()).searchParams.has('g_model')).toBe(false);
  });

  it('stores params and includes them in share URL after flush', async () => {
    setupWindow('', '/infx/inference');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ g_model: 'test-model' });
    await advanceTimersByTimeAsync(200);

    const url = buildShareUrl();
    expect(url).toContain('g_model=test-model');
  });

  it('keeps an explicit tokens-per-dollar metric, whose default status depends on i_power', async () => {
    setupWindow('', '/infx/inference');
    const { writeUrlParams, buildShareUrl, DEFAULT_Y_AXIS_METRIC } = await importUrlState();

    writeUrlParams({ i_metric: DEFAULT_Y_AXIS_METRIC, i_power: 'certified' });
    await advanceTimersByTimeAsync(200);

    const params = new URL(buildShareUrl()).searchParams;
    expect(params.get('i_metric')).toBe('y_tokensPerDollarH');
    expect(params.get('i_power')).toBe('certified');
  });

  it('removes params that match their default value', async () => {
    setupWindow('', '/infx/inference');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ i_pctl: 'p90' });
    await advanceTimersByTimeAsync(200);

    const url = buildShareUrl();
    expect(url).not.toContain('i_pctl');
  });

  it('removes the revenue source instead of emitting an empty query param off-metric', async () => {
    setupWindow('?i_revenue=openrouter', '/infx/inference');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ i_revenue: 'normalized' });
    await advanceTimersByTimeAsync(200);

    expect(buildShareUrl()).not.toContain('i_revenue');
  });

  it('removes params with undefined value', async () => {
    setupWindow('?g_model=custom', '/infx/inference');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ g_model: undefined as any });
    await advanceTimersByTimeAsync(200);

    const url = buildShareUrl();
    expect(url).not.toContain('g_model');
  });

  it('keeps an explicit i_seq=8k/1k in the share URL (no longer stripped as a default)', async () => {
    setupWindow('', '/infx/inference');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ i_seq: '8k/1k' });
    await advanceTimersByTimeAsync(200);

    expect(buildShareUrl()).toContain('i_seq=8k%2F1k');
  });

  it('still strips i_seq when it is empty (the no-selection case)', async () => {
    setupWindow('', '/infx/inference');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ i_seq: '' });
    await advanceTimersByTimeAsync(200);

    expect(buildShareUrl()).not.toContain('i_seq');
  });

  it('batches multiple params in a single debounce window', async () => {
    setupWindow('', '/infx/inference');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ g_model: 'a' });
    writeUrlParams({ i_seq: 'b' });
    await advanceTimersByTimeAsync(200);

    const url = buildShareUrl();
    expect(url).toContain('g_model=a');
    expect(url).toContain('i_seq=b');
  });

  it('flushes pending writes synchronously when buildShareUrl is called', async () => {
    setupWindow('', '/infx/inference');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ g_model: 'immediate' });
    const url = buildShareUrl();
    expect(url).toContain('g_model=immediate');
  });

  it('flushes pending writes synchronously for a remounted provider', async () => {
    setupWindow('', '/infx/inference');
    const { readUrlParams, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3', i_seq: 'agentic-traces' });

    expect(readUrlParams()).toMatchObject({
      g_model: 'Kimi-K3',
      i_seq: 'agentic-traces',
    });
  });

  it('does not restore an initial param after the user resets it to default', async () => {
    setupWindow('?g_model=Kimi-K3', '/infx/inference');
    const { readUrlParams, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'DeepSeek-V4.1-Flash' });

    expect(readUrlParams().g_model).toBeUndefined();
  });
});

describe('SSR safety', () => {
  beforeEach(() => {
    resetModules();
  });

  afterEach(() => {
    unstubAllGlobals();
  });

  it('readUrlParams returns empty object when window is undefined', async () => {
    stubGlobal('window', undefined);
    const { readUrlParams } = await importUrlState();
    expect(readUrlParams()).toEqual({});
  });

  it('hasAnyUrlParams returns false when window is undefined', async () => {
    stubGlobal('window', undefined);
    const { hasAnyUrlParams } = await importUrlState();
    expect(hasAnyUrlParams()).toBe(false);
  });
});

describe('buildShareUrl tab filtering', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('shares the selected public model when a query overrides an inference page', async () => {
    setupWindow('?g_model=GLM-5.3-Flash&i_prec=fp8', '/zh/infx/inference/deepseek-v41-flash');
    const { buildShareUrl } = await importUrlState();
    const url = new URL(buildShareUrl());
    expect(url.pathname).toBe('/zh/infx/inference/glm-5-3-flash');
    expect(url.searchParams.get('i_prec')).toBe('fp8');
  });

  it('round-trips Neon on a localized model page with news focus and unofficial runs', async () => {
    const path = '/zh/infx/inference/kimi-k3';
    const { location } = setupWindow('?i_focus=b200_vllm&unofficialrun=12345', path);
    const { writeUrlParams, buildShareUrl, withChartState } = await importUrlState();
    const keys = 'gb300_dynamo-trt_mtp,overlay-run-12345';
    writeUrlParams({ i_neon: '1', i_neon_keys: keys });
    const shared = new URL(buildShareUrl());
    expect(shared.searchParams.get('i_focus')).toBe('b200_vllm');
    expect(shared.searchParams.get('unofficialruns')).toBe('12345');
    expect(withChartState('/infx/inference/agentic/440106')).not.toContain('i_neon');
    location.search = shared.search;
    resetModules();
    const restored = await importUrlState();
    expect(restored.readUrlParams()).toMatchObject({ i_neon: '1', i_neon_keys: keys });
    location.pathname = '/pwx';
    expect(restored.buildShareUrl()).not.toContain('i_neon');
    expect(restored.refreshUrlParams().i_neon).toBeUndefined();
    expect(restored.readUrlParams().i_neon_keys).toBeUndefined();
  });

  it('rejects invalid and duplicate picks and drops stale selections without an explicit opt-in', async () => {
    const { location } = setupWindow(
      `?i_neon=1&i_neon_keys=b200_vllm,,bad%22key,b200_vllm,${'x'.repeat(129)}`,
    );
    const { readUrlParams, refreshUrlParams, buildShareUrl } = await importUrlState();
    expect(readUrlParams().i_neon_keys).toBe('b200_vllm');
    location.search = '?i_neon=1';
    expect(refreshUrlParams().i_neon_keys).toBeUndefined();
    expect(buildShareUrl()).toContain('i_neon=1');
    location.search = '?i_neon=true&i_neon_keys=b200_vllm';
    expect(refreshUrlParams().i_neon).toBeUndefined();
    expect(buildShareUrl()).not.toContain('i_neon');
  });

  it('includes only inference-tab params when on /infx/inference', async () => {
    setupWindow('', '/infx/inference');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ g_model: 'x', i_seq: 'y', r_range: 'last-7-days' });
    await advanceTimersByTimeAsync(200);

    const url = buildShareUrl();
    expect(url).toContain('g_model=x');
    expect(url).toContain('i_seq=y');
    expect(url).not.toContain('r_range');
  });

  it('includes only evaluation-tab params when on /infx/evaluation', async () => {
    setupWindow('', '/infx/evaluation');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ g_model: 'x', e_bench: 'mmlu', i_seq: 'y' });
    await advanceTimersByTimeAsync(200);

    const url = buildShareUrl();
    expect(url).toContain('g_model=x');
    expect(url).toContain('e_bench=mmlu');
    expect(url).not.toContain('i_seq');
  });

  it('includes global, inference and c_ params when on /infx/calculator', async () => {
    setupWindow('', '/infx/calculator');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({
      g_model: 'x',
      i_seq: 'y',
      i_pctl: 'p75',
      c_mw: '20',
      c_costcap: '0.5',
      r_range: 'last-7-days',
    });
    await advanceTimersByTimeAsync(200);

    const url = buildShareUrl();
    expect(url).toContain('g_model=x');
    expect(url).toContain('i_seq=y');
    expect(url).toContain('i_pctl=p75');
    expect(url).toContain('c_mw=20');
    expect(url).toContain('c_costcap=0.5');
    expect(url).not.toContain('r_range');
  });

  for (const pathname of [
    '/infx/profit-estimator',
    '/zh/infx/profit-estimator-per-gigawatt/kimi-k3',
  ]) {
    it(`shares the profit target but never retired filters on ${pathname}`, async () => {
      const { history } = setupWindow('?c_chmode=actual&utm_source=x', pathname);
      const { writeUrlParams, buildShareUrl } = await importUrlState();

      writeUrlParams({ i_pctl: 'p75', c_ivtarget: '24' });
      await advanceTimersByTimeAsync(200);

      const shared = new URL(buildShareUrl());
      const base = pathname.endsWith('/kimi-k3') ? pathname : `${pathname}/kimi-k3`;
      expect(history.replaceState).toHaveBeenLastCalledWith(
        history.state,
        '',
        `${base}/target/24?utm_source=x`,
      );
      expect(shared.pathname).toBe(`${base}/target/24`);
      expect(shared.search).toBe('');
    });
  }

  it('drops c_ivtarget from the share link once the target returns to the model default', async () => {
    setupWindow('?c_ivtarget=24', '/infx/profit-estimator');
    const { readUrlParams, writeUrlParams, buildShareUrl } = await importUrlState();
    expect(readUrlParams().c_ivtarget).toBe('24');

    writeUrlParams({ c_ivtarget: '' });
    await advanceTimersByTimeAsync(200);

    expect(buildShareUrl()).toBe('https://example.com/infx/profit-estimator');
  });

  it('refreshes route state and clears stale values on a fresh estimator navigation', async () => {
    const { location } = setupWindow(
      '',
      '/infx/profit-estimator/deepseek-v4/target/24/percentile/p75',
    );
    const { readUrlParams, refreshUrlParamsOnNavigation, buildShareUrl } = await importUrlState();
    expect(readUrlParams()).toMatchObject({ c_ivtarget: '24' });
    expect(readUrlParams().i_pctl).toBeUndefined();
    location.pathname = '/infx/profit-estimator/kimi-k3';
    refreshUrlParamsOnNavigation(location.pathname);
    expect(readUrlParams().c_ivtarget).toBeUndefined();
    expect(readUrlParams().i_pctl).toBeUndefined();
    expect(buildShareUrl()).toBe('https://example.com/infx/profit-estimator/kimi-k3');
  });

  it('updates the visible path with pending filters and preserves hash and unrelated queries', async () => {
    const { history } = setupWindow(
      '?utm_campaign=test&c_chmode=actual',
      '/infx/profit-estimator/deepseek-v4/cache-hit-mode/theoretical',
      '#chart',
    );
    const { writeUrlParams, buildShareUrl } = await importUrlState();
    writeUrlParams({ c_ivtarget: '24', i_pctl: 'p75' });
    await advanceTimersByTimeAsync(200);
    expect(history.replaceState).toHaveBeenLastCalledWith(
      history.state,
      '',
      '/infx/profit-estimator/deepseek-v4/target/24?utm_campaign=test#chart',
    );
    expect(buildShareUrl()).toBe(
      'https://example.com/infx/profit-estimator/deepseek-v4/target/24#chart',
    );
  });

  it('defaults to inference tab prefixes when on root path', async () => {
    setupWindow('', '/');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ g_model: 'x', r_range: 'last-7-days' });
    await advanceTimersByTimeAsync(200);

    const url = buildShareUrl();
    expect(url).toContain('g_model=x');
    expect(url).not.toContain('r_range');
  });

  it('does not rehydrate over an edit queued during a client-owned profit route write', async () => {
    const { location, history } = setupWindow('', '/infx/profit-estimator/deepseek-v4');
    const state = await importUrlState();
    let firstWrite = true;
    const nativeReplace = vi.fn((_state, _title, href: string) => {
      const url = new URL(href, location.origin);
      location.pathname = url.pathname;
      location.search = url.search;
      if (firstWrite) {
        firstWrite = false;
        state.writeUrlParams({ g_tco: 'internal', g_runid: '123', i_prec: 'fp8' });
      }
    });
    stubGlobal('History', { prototype: { replaceState: nativeReplace } });
    history.replaceState.mockImplementation((value, title, href) => {
      nativeReplace(value, title, String(href));
      state.refreshUrlParams();
    });

    state.writeUrlParams({ c_ivtarget: '24' });
    await advanceTimersByTimeAsync(150);
    expect(state.readUrlParams()).toMatchObject({
      c_ivtarget: '24',
      g_tco: 'internal',
      g_runid: '123',
      i_prec: 'fp8',
    });
    await advanceTimersByTimeAsync(150);
    expect(location.pathname).toBe(
      '/infx/profit-estimator/deepseek-v4/target/24/tco-basis/internal/run/123/precision/fp8',
    );
    expect(history.replaceState).not.toHaveBeenCalled();
    expect(nativeReplace).toHaveBeenCalledTimes(2);
  });

  it('preserves the exact locale, slug, scenario, and hash for non-dashboard chart routes', async () => {
    setupWindow('', '/zh/compare/h100-vs-h200/8k-1k', '#interactive-results');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ g_model: 'x', i_seq: '8k/1k', r_range: 'last-7-days' });
    await advanceTimersByTimeAsync(200);

    expect(buildShareUrl()).toBe(
      'https://example.com/zh/compare/h100-vs-h200/8k-1k?g_model=x&i_seq=8k%2F1k#interactive-results',
    );
  });

  it('uses the localized dashboard route to select its share scope', async () => {
    setupWindow('', '/zh/infx/evaluation', '#samples');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ g_model: 'x', e_bench: 'mmlu', i_seq: '8k/1k' });
    await advanceTimersByTimeAsync(200);

    expect(buildShareUrl()).toBe(
      'https://example.com/zh/infx/evaluation?g_model=x&e_bench=mmlu#samples',
    );
  });

  it('omits query string when no non-default params exist', async () => {
    setupWindow('', '/infx/inference');
    const { buildShareUrl } = await importUrlState();

    const url = buildShareUrl();
    expect(url).not.toContain('?');
  });

  it('includes i_active on /infx/inference but not e_active or r_active', async () => {
    setupWindow('', '/infx/inference');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ i_active: 'h100,b200', e_active: 'h100', r_active: 'dsr1' });
    await advanceTimersByTimeAsync(200);

    const url = buildShareUrl();
    expect(url).toMatch(/i_active=h100(?:,|%2C)b200/u);
    expect(url).not.toContain('e_active');
    expect(url).not.toContain('r_active');
  });

  it('includes e_active on /infx/evaluation but not i_active or r_active', async () => {
    setupWindow('', '/infx/evaluation');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ i_active: 'x', e_active: 'h100,b200', r_active: 'y' });
    await advanceTimersByTimeAsync(200);

    const url = buildShareUrl();
    expect(url).toMatch(/e_active=h100(?:,|%2C)b200/u);
    expect(url).not.toContain('i_active');
    expect(url).not.toContain('r_active');
  });
});

describe('buildShareUrl unofficialrun handling', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('includes a single unofficial-run id from the live URL under the plural key', async () => {
    setupWindow('?unofficialruns=111', '/infx/inference');
    const { buildShareUrl } = await importUrlState();

    const url = buildShareUrl();
    expect(url).toContain('unofficialruns=111');
  });

  it('includes a comma-separated list of run ids verbatim', async () => {
    setupWindow('?unofficialruns=111,222,333', '/infx/inference');
    const { buildShareUrl } = await importUrlState();

    const url = buildShareUrl();
    expect(url).toMatch(/unofficialruns=111(?:,|%2C)222(?:,|%2C)333/u);
  });

  it('canonicalizes the singular alias "unofficialrun" to plural "unofficialruns"', async () => {
    setupWindow('?unofficialrun=111,222', '/infx/inference');
    const { buildShareUrl } = await importUrlState();

    const url = buildShareUrl();
    expect(url).toMatch(/[?&]unofficialruns=/u);
    expect(url).not.toMatch(/[?&]unofficialrun=/u);
  });

  it('preserves unofficialruns alongside other in-memory share params', async () => {
    setupWindow('?unofficialruns=111&g_model=DeepSeek-V4-Pro', '/infx/inference');
    const { writeUrlParams, buildShareUrl } = await importUrlState();

    writeUrlParams({ g_model: 'DeepSeek-R1-0528' });
    await advanceTimersByTimeAsync(200);

    const url = buildShareUrl();
    expect(url).toContain('g_model=DeepSeek-R1-0528');
    expect(url).toContain('unofficialruns=111');
  });

  it('is absent from the share URL when no unofficial run is in the address bar', async () => {
    setupWindow('', '/infx/inference');
    const { buildShareUrl } = await importUrlState();

    const url = buildShareUrl();
    expect(url).not.toContain('unofficialrun');
  });

  it('skips empty unofficialruns values', async () => {
    setupWindow('?unofficialruns=', '/infx/inference');
    const { buildShareUrl } = await importUrlState();

    const url = buildShareUrl();
    expect(url).not.toContain('unofficialrun');
  });
});

describe('currentChartSearch', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('returns the inference params a share link would carry', async () => {
    setupWindow('', '/infx/inference');
    const { currentChartSearch, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3', i_active: 'gb200_dynamo-vllm', i_seq: 'agentic-traces' });
    const search = currentChartSearch();

    expect(new URLSearchParams(search).get('g_model')).toBe('Kimi-K3');
    expect(new URLSearchParams(search).get('i_active')).toBe('gb200_dynamo-vllm');
    expect(new URLSearchParams(search).get('i_seq')).toBe('agentic-traces');
  });

  it('resolves the tab through the /zh prefix and any trailing segments', async () => {
    setupWindow('', '/zh/infx/inference/agentic/440106');
    const { currentChartSearch, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3', r_range: 'all-time' });
    const params = new URLSearchParams(currentChartSearch());

    expect(params.get('g_model')).toBe('Kimi-K3');
    expect(params.has('r_range')).toBe(false);
  });

  it('is empty when every value is at its default', async () => {
    setupWindow('', '/infx/inference');
    const { currentChartSearch, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'DeepSeek-V4.1-Flash', r_range: 'last-3-months' });
    await advanceTimersByTimeAsync(200);

    expect(currentChartSearch()).toBe('');
  });

  it('is a no-op without a window (SSR)', async () => {
    stubGlobal('window', undefined);
    const { currentChartSearch } = await importUrlState();
    expect(currentChartSearch()).toBe('');
  });
});

describe('rememberChartStateInUrl', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('writes the chart state into the current history entry', async () => {
    const { history } = setupWindow('', '/infx/inference');
    const { rememberChartStateInUrl, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3', i_active: 'gb200_dynamo-vllm' });
    rememberChartStateInUrl();

    expect(history.replaceState).toHaveBeenCalledTimes(1);
    const [state] = history.replaceState.mock.calls[0] as [unknown, string, string];
    const url = (history.replaceState.mock.calls[0] as [unknown, string, string])[2];
    expect(state).toEqual({ __NA: 1 });
    expect(url.startsWith('/infx/inference?')).toBe(true);
    const params = new URLSearchParams(url.slice(url.indexOf('?')));
    expect(params.get('g_model')).toBe('Kimi-K3');
    expect(params.get('i_active')).toBe('gb200_dynamo-vllm');
  });

  it('keeps the pathname and hash intact', async () => {
    const { history } = setupWindow('', '/zh/infx/inference', '#chart');
    const { rememberChartStateInUrl, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3' });
    rememberChartStateInUrl();

    const url = (history.replaceState.mock.calls[0] as [unknown, string, string])[2];
    expect(url).toBe('/zh/infx/inference?g_model=Kimi-K3#chart');
  });

  it('leaves a default-only chart on a bare path rather than an empty query', async () => {
    const { history } = setupWindow('', '/infx/inference');
    const { rememberChartStateInUrl } = await importUrlState();

    expect(rememberChartStateInUrl()).toBe('');
    const url = (history.replaceState.mock.calls[0] as [unknown, string, string])[2];
    expect(url).toBe('/infx/inference');
  });

  it('carries an unofficial run overlay across the navigation', async () => {
    const { history } = setupWindow('?unofficialruns=987654321', '/infx/inference');
    const { rememberChartStateInUrl, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3' });
    rememberChartStateInUrl();

    const url = (history.replaceState.mock.calls[0] as [unknown, string, string])[2];
    expect(new URLSearchParams(url.slice(url.indexOf('?'))).get('unofficialruns')).toBe(
      '987654321',
    );
  });

  it('is a no-op without a window (SSR)', async () => {
    stubGlobal('window', undefined);
    const { rememberChartStateInUrl } = await importUrlState();
    expect(() => rememberChartStateInUrl()).not.toThrow();
    expect(rememberChartStateInUrl()).toBe('');
  });
});

describe('withChartState', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('appends the chart state to an in-app href', async () => {
    setupWindow('', '/infx/inference');
    const { withChartState, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3', i_active: 'gb200_dynamo-vllm' });
    const href = withChartState('/infx/inference/agentic/440106');

    expect(href.startsWith('/infx/inference/agentic/440106?')).toBe(true);
    expect(new URLSearchParams(href.slice(href.indexOf('?'))).get('g_model')).toBe('Kimi-K3');
  });

  it('merges into an href that already has a query', async () => {
    setupWindow('', '/infx/inference');
    const { withChartState, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3' });
    const href = withChartState('/infx/inference?view=timeline');

    expect(href).toBe('/infx/inference?view=timeline&g_model=Kimi-K3');
  });

  it('returns the href untouched when there is no state to carry', async () => {
    setupWindow('', '/infx/inference');
    const { withChartState } = await importUrlState();

    expect(withChartState('/infx/inference/agentic/440106')).toBe('/infx/inference/agentic/440106');
  });

  it('returns the href untouched without a window (SSR)', async () => {
    stubGlobal('window', undefined);
    const { withChartState } = await importUrlState();
    expect(withChartState('/infx/inference')).toBe('/infx/inference');
  });
});

describe('refreshUrlParamsOnNavigation', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('pulls the new URL in once per navigation', async () => {
    const { location } = setupWindow('', '/');
    const { readUrlParams, refreshUrlParamsOnNavigation } = await importUrlState();

    expect(refreshUrlParamsOnNavigation('/')).toBe(true);

    location.search = '?g_model=Kimi-K3&i_active=gb200_dynamo-vllm';
    location.pathname = '/infx/inference';
    expect(refreshUrlParamsOnNavigation('/infx/inference')).toBe(true);
    expect(readUrlParams().g_model).toBe('Kimi-K3');
    expect(readUrlParams().i_active).toBe('gb200_dynamo-vllm');
  });

  it('does not re-import the URL for a component mounting later on the same path', async () => {
    const { location } = setupWindow('?g_model=Kimi-K3', '/infx/inference');
    const { readUrlParams, refreshUrlParamsOnNavigation } = await importUrlState();

    expect(refreshUrlParamsOnNavigation('/infx/inference')).toBe(true);
    expect(readUrlParams().g_model).toBe('Kimi-K3');

    location.search = '?g_model=Kimi-K3';
    expect(refreshUrlParamsOnNavigation('/infx/inference')).toBe(false);
  });
});

/** Moves between pages as the router does: a link renders its page before the address changes. */
async function openReader(pathname: string, search = '') {
  const { location } = setupWindow(search, pathname);
  const state = await importUrlState();
  const render = (to: string, query = '') =>
    state.refreshUrlParamsOnNavigation(to, new URLSearchParams(query));
  let leave: (() => void) | undefined;
  const visit = (to: string, query = '') => {
    render(to, query);
    Object.assign(location, { pathname: to, search: query });
    leave?.();
    leave = state.showUrlStatePage(to);
  };
  const back = (to: string, query = '') => {
    Object.assign(location, { pathname: to, search: query });
    visit(to, query);
  };
  visit(pathname, search);
  return { ...state, render, visit, back };
}

describe('pages about their own model and chips', () => {
  const KIMI_CHART = '/infx/inference/kimi-k31-pro';
  const COMPARISON = '/compare/glm-5-4-b300-vs-mi355x';
  const picked = {
    g_model: 'Kimi-K3.1-Pro',
    i_metric: 'y_jTotal',
    i_gpus: 'b200_vllm',
    i_vendor: 'NVIDIA',
  };

  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('opens a comparison on its address alone after picks on a dashboard', async () => {
    const { visit, writeUrlParams, readUrlParams, hasExplicitUrlParam } =
      await openReader(KIMI_CHART);
    writeUrlParams(picked);
    visit(COMPARISON, '?i_log=1');

    expect(readUrlParams()).toEqual({ i_log: '1' });
    expect(hasExplicitUrlParam('i_log')).toBe(true);
  });

  it('gives the dashboard its picks back, without those of the comparison', async () => {
    const { visit, writeUrlParams, readUrlParams, peekNavigationUrlParams } =
      await openReader(KIMI_CHART);
    writeUrlParams(picked);
    visit(COMPARISON);
    writeUrlParams({ g_model: 'GLM-5.4', i_active: 'b300_vllm,mi355x_vllm', i_best: '0' });

    expect(peekNavigationUrlParams(KIMI_CHART, '').params).toEqual(picked);
    visit(KIMI_CHART);
    expect(readUrlParams()).toEqual(picked);
  });

  it('keeps a comparison opened first out of the dashboards and the next comparison', async () => {
    const { visit, writeUrlParams, readUrlParams } = await openReader(COMPARISON, '?i_log=1');
    writeUrlParams({ i_active: 'b300_vllm' });
    visit('/compare/deepseek-v41-flash-gb200-vs-gb300');
    expect(readUrlParams()).toEqual({});

    visit(COMPARISON);
    writeUrlParams({ i_active: 'b300_vllm' });
    visit(KIMI_CHART);
    expect(readUrlParams()).toEqual({});
  });

  it('keeps what the reader set on a comparison when the language changes', async () => {
    const { visit, writeUrlParams, readUrlParams } = await openReader(KIMI_CHART);
    writeUrlParams(picked);
    visit(COMPARISON);
    writeUrlParams({ i_metric: 'y_tpPerMw' });
    visit(`/zh${COMPARISON}`);
    expect(readUrlParams()).toEqual({ i_metric: 'y_tpPerMw' });

    visit(`/zh${KIMI_CHART}`);
    expect(readUrlParams()).toEqual(picked);
  });

  it('keeps both apart when Back returns from a profit route to the comparison', async () => {
    const { visit, back, writeUrlParams, readUrlParams } = await openReader(KIMI_CHART);
    writeUrlParams(picked);
    visit(COMPARISON, '?i_log=1');
    visit('/infx/profit-estimator/kimi-k3');
    back(COMPARISON, '?i_log=1');
    expect(readUrlParams()).toEqual({ i_log: '1' });

    visit(KIMI_CHART);
    expect(readUrlParams()).toMatchObject({ i_gpus: 'b200_vllm', i_vendor: 'NVIDIA' });
  });

  it('keeps the picks of the page on screen until the next one commits', async () => {
    const { render, visit, writeUrlParams, readUrlParams } = await openReader(KIMI_CHART);
    render(COMPARISON);
    render(KIMI_CHART);
    writeUrlParams(picked);
    visit(COMPARISON);
    writeUrlParams({ i_active: 'b300_vllm' });

    render(KIMI_CHART);
    render(COMPARISON);
    expect(readUrlParams()).toEqual({ i_active: 'b300_vllm' });

    visit(KIMI_CHART);
    expect(readUrlParams()).toEqual(picked);
  });
});

describe('lines of each model', () => {
  const CHARTS = {
    'Kimi-K3.1-Pro': '/infx/inference/kimi-k31-pro',
    'DeepSeek-V4.1-Flash': '/infx/inference/deepseek-v41-flash',
  };
  const kimiLines = { i_active: 'gb300_dynamo-sglang', i_best: '0' };

  /** A reader on the Kimi chart who picked one line there. */
  async function openChartReader() {
    const reader = await openReader(CHARTS['Kimi-K3.1-Pro']);
    const show = (model: string) => {
      reader.openLines(model);
      setInferenceNavigationModel(model);
    };
    const chart = (model: keyof typeof CHARTS, query = '') => {
      reader.visit(CHARTS[model], query);
      show(model);
    };
    show('Kimi-K3.1-Pro');
    reader.writeUrlParams(kimiLines);
    return { ...reader, chart };
  }

  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('opens another model without them and brings each back as it was left', async () => {
    const { chart, writeUrlParams, readUrlParams, currentChartSearch } = await openChartReader();
    writeUrlParams({ i_log: '1' });
    chart('DeepSeek-V4.1-Flash');
    expect(readUrlParams()).toEqual({ i_log: '1' });
    expect(currentChartSearch()).not.toContain('i_active');

    writeUrlParams({ i_active: 'h200_vllm' });
    chart('Kimi-K3.1-Pro');
    expect(readUrlParams()).toEqual({ ...kimiLines, i_log: '1' });
    chart('DeepSeek-V4.1-Flash');
    expect(readUrlParams()).toEqual({ i_active: 'h200_vllm', i_log: '1' });
  });

  it('shows the lines a link names instead of the remembered ones', async () => {
    const { chart, readUrlParams } = await openChartReader();
    chart('DeepSeek-V4.1-Flash');
    chart('Kimi-K3.1-Pro', '?i_active=b200_dynamo-sglang');
    expect(readUrlParams()).toEqual({ i_active: 'b200_dynamo-sglang' });
  });

  it('drops the overview comparison of one model on the chart of another', async () => {
    const { chart, readUrlParams } = await openChartReader();
    chart('DeepSeek-V4.1-Flash', '?i_overview_current=a&i_overview_baseline=b');
    chart('Kimi-K3.1-Pro');
    expect(readUrlParams()).toEqual(kimiLines);
  });

  it('keeps them through pages without lines and pages with their own', async () => {
    const { chart, visit, openLines, writeUrlParams, readUrlParams } = await openChartReader();
    visit('/infx/evaluation');
    setInferenceNavigationModel('DeepSeek-V4-Pro');
    visit('/compare/kimi-k31-pro-b300-vs-mi355x');
    openLines('Kimi-K3.1-Pro');
    setInferenceNavigationModel('Kimi-K3.1-Pro');
    expect(readUrlParams()).toEqual({});
    writeUrlParams({ i_active: 'b300_vllm' });
    chart('Kimi-K3.1-Pro');
    expect(readUrlParams()).toEqual(kimiLines);
  });

  it('brings them back on Back from the profit estimator', async () => {
    const { chart, visit, back, openLines, readUrlParams } = await openChartReader();
    visit('/infx/profit-estimator/kimi-k3');
    setInferenceNavigationModel('Kimi-K3');
    chart('DeepSeek-V4.1-Flash');
    expect(readUrlParams()).toEqual({});

    back(CHARTS['Kimi-K3.1-Pro']);
    openLines('Kimi-K3.1-Pro');
    expect(readUrlParams()).toEqual(kimiLines);
  });

  it('keeps those of both models when a chart renders without getting on screen', async () => {
    const { render, chart, openLines, writeUrlParams, readUrlParams } = await openChartReader();
    chart('DeepSeek-V4.1-Flash');
    writeUrlParams({ i_active: 'h200_vllm' });
    chart('Kimi-K3.1-Pro', '?i_active=b200_dynamo-sglang');
    writeUrlParams(kimiLines);

    render(CHARTS['DeepSeek-V4.1-Flash']);
    render(CHARTS['Kimi-K3.1-Pro']);
    openLines('Kimi-K3.1-Pro');
    expect(readUrlParams()).toEqual(kimiLines);

    render(CHARTS['DeepSeek-V4.1-Flash']);
    openLines('DeepSeek-V4.1-Flash');
    render(CHARTS['Kimi-K3.1-Pro']);
    chart('DeepSeek-V4.1-Flash');
    expect(readUrlParams()).toEqual({ i_active: 'h200_vllm' });
  });
});

describe('rememberChartStateInUrl — params this module does not own', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('keeps unrelated query params on the entry it rewrites', async () => {
    const { history } = setupWindow('?utm_source=twitter', '/infx/inference');
    const { rememberChartStateInUrl, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3' });
    rememberChartStateInUrl();

    const url = (history.replaceState.mock.calls[0] as [unknown, string, string])[2];
    const params = new URLSearchParams(url.slice(url.indexOf('?')));
    expect(params.get('utm_source')).toBe('twitter');
    expect(params.get('g_model')).toBe('Kimi-K3');
  });

  it('collapses the singular unofficialrun spelling onto the canonical plural', async () => {
    const { history } = setupWindow('?unofficialrun=987654321', '/infx/inference');
    const { rememberChartStateInUrl } = await importUrlState();

    rememberChartStateInUrl();

    const url = (history.replaceState.mock.calls[0] as [unknown, string, string])[2];
    const params = new URLSearchParams(url.slice(url.indexOf('?')));
    expect(params.get('unofficialruns')).toBe('987654321');
    expect(params.has('unofficialrun')).toBe(false);
  });
});

describe('buildShareUrl on the video dashboard', () => {
  beforeEach(() => {
    // Fake timers keep the module's deferred URL clean-up from firing after the window stub is gone.
    useFakeTimers();
    resetModules();
  });
  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('shares the live g_, i_ and v_ params and nothing else', async () => {
    setupWindow(
      '?g_model=Wan-AI%2FWan2.2&i_metric=y_kjPerClip&v_tier=r&history-hardware=H200&r_range=last-month',
      '/vgx',
    );
    const { buildShareUrl } = await importUrlState();
    const url = new URL(buildShareUrl());
    expect(url.pathname).toBe('/vgx');
    expect(url.searchParams.get('g_model')).toBe('Wan-AI/Wan2.2');
    expect(url.searchParams.get('i_metric')).toBe('y_kjPerClip');
    expect(url.searchParams.get('v_tier')).toBe('r');
    expect(url.searchParams.has('history-hardware')).toBe(false);
    expect(url.searchParams.has('r_range')).toBe(false);
  });

  it('never reads the /vgx query into the state the other tabs share', async () => {
    const { location } = setupWindow(
      '?g_model=Wan-AI%2FWan2.2&i_metric=y_kjPerClip&i_active=b200',
      '/vgx',
    );
    const { hasExplicitUrlParam, peekNavigationUrlParams, readUrlParams, refreshUrlParams } =
      await importUrlState();
    expect(readUrlParams().i_metric).toBeUndefined();
    expect(hasExplicitUrlParam('g_model')).toBe(false);
    expect(peekNavigationUrlParams('/zh/vgx', '?i_active=b200').explicit).toEqual({});
    location.pathname = '/infx/inference';
    location.search = '';
    expect(refreshUrlParams().i_active).toBeUndefined();
  });

  it('keeps live v_ params out of inference share links', async () => {
    setupWindow('?v_y=kjPerVideo', '/infx/inference');
    const { buildShareUrl } = await importUrlState();
    expect(buildShareUrl()).not.toContain('v_y');
  });
});

describe('VideoGenX results share state', () => {
  it('does not carry reliability state into a VideoGenX share link', async () => {
    resetModules();
    const { location } = setupWindow('?r_range=last-month&r_hc=1', '/infx/reliability');
    const { buildShareUrl } = await importUrlState();
    location.pathname = '/zh/vgx';
    location.search = '?i_vwork=source%3Ac1&v_deadline=60&unofficialrun=123';
    const url = new URL(buildShareUrl());
    expect(url.pathname).toBe('/zh/vgx');
    expect(url.searchParams.get('i_vwork')).toBe('source:c1');
    expect(url.searchParams.get('v_deadline')).toBe('60');
    expect(url.searchParams.get('unofficialruns')).toBe('123');
    expect(url.searchParams.has('r_range')).toBe(false);
    expect(url.searchParams.has('r_hc')).toBe(false);
  });

  beforeEach(() => useFakeTimers());
  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });
});

describe('URL state ordering, debounce and route sync', () => {
  beforeEach(() => {
    useFakeTimers();
    resetModules();
  });

  afterEach(() => {
    useRealTimers();
    unstubAllGlobals();
  });

  it('lets a navigated URL win over an edit still waiting for its debounce', async () => {
    const { location } = setupWindow('', '/infx/inference');
    const { buildShareUrl, readUrlParams, refreshUrlParams, writeUrlParams } =
      await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3' });
    location.search = '?g_model=GLM-5.2';

    expect(refreshUrlParams().g_model).toBe('GLM-5.2');
    expect(readUrlParams().g_model).toBe('GLM-5.2');
    expect(new URL(buildShareUrl()).searchParams.get('g_model')).toBe('GLM-5.2');
  });

  it('settles a debounced write on the page being left before a prepared navigation', async () => {
    const { history, location } = setupWindow('', '/infx/profit-estimator/kimi-k3');
    const { currentChartSearch, prepareNavigationUrlParams, writeUrlParams } =
      await importUrlState();

    writeUrlParams({ g_tco: 'internal' });
    // The tab click reads the live chart state to build its href, then prepares the navigation.
    currentChartSearch();
    prepareNavigationUrlParams('/infx/inference?g_model=Kimi-K3&g_tco=internal');
    // The router commits the destination before the debounce would have fired.
    location.pathname = '/infx/inference';
    location.search = '?g_model=Kimi-K3&g_tco=internal';
    await advanceTimersByTimeAsync(150);

    expect(history.replaceState.mock.calls.map((call) => call[2])).toEqual([
      '/infx/profit-estimator/kimi-k3/tco-basis/internal',
    ]);
  });

  it('previews a navigation without applying it, dropping values a profit route omits', async () => {
    setupWindow('?c_mw=20', '/infx/calculator');
    const { peekNavigationUrlParams, readUrlParams } = await importUrlState();

    expect(peekNavigationUrlParams('/infx/inference', '?i_seq=8k/1k')).toEqual({
      params: { c_mw: '20', i_seq: '8k/1k' },
      explicit: { i_seq: '8k/1k' },
    });
    expect(peekNavigationUrlParams('/infx/profit-estimator', '').params.c_mw).toBeUndefined();
    expect(readUrlParams()).toEqual({ c_mw: '20' });
  });

  it('keeps changes to live controls made while a generic write is pending', async () => {
    const { history, location } = setupWindow('', '/infx/profit-estimator/deepseek-v4');
    const { writeUrlParams, buildShareUrl } = await importUrlState();
    writeUrlParams({ c_ivtarget: '30' });
    location.search = '?p_visible=b300';
    await advanceTimersByTimeAsync(200);
    expect(history.replaceState).toHaveBeenLastCalledWith(
      history.state,
      '',
      '/infx/profit-estimator/deepseek-v4/target/30?p_visible=b300',
    );
    expect(new URL(buildShareUrl()).search).toBe('?p_visible=b300');
  });

  it('syncs a profit route path 150 ms after the last edit, once', async () => {
    const { history } = setupWindow('', '/infx/profit-estimator/deepseek-v4');
    const { writeUrlParams } = await importUrlState();

    writeUrlParams({ c_ivtarget: '24' });
    await advanceTimersByTimeAsync(100);
    writeUrlParams({ c_ivtarget: '30' });
    await advanceTimersByTimeAsync(100);
    expect(history.replaceState).not.toHaveBeenCalled();

    await advanceTimersByTimeAsync(100);
    expect(history.replaceState).toHaveBeenCalledTimes(1);
    expect(history.replaceState).toHaveBeenLastCalledWith(
      history.state,
      '',
      '/infx/profit-estimator/deepseek-v4/target/30',
    );
  });

  it('drops unofficial-run query keys once the profit route path carries the runs', async () => {
    const { history } = setupWindow(
      '?unofficialrun=55&utm_source=x',
      '/infx/profit-estimator/deepseek-v4',
    );
    const { writeUrlParams } = await importUrlState();

    writeUrlParams({ c_ivtarget: '24' });
    await advanceTimersByTimeAsync(200);

    const href = (history.replaceState.mock.calls.at(-1) as [unknown, string, string])[2];
    expect(new URL(href, 'https://example.com').searchParams.toString()).toBe('utm_source=x');
  });

  it('syncs a profit route path at once when remembering chart state', async () => {
    const { history } = setupWindow('', '/infx/profit-estimator/deepseek-v4');
    const { rememberChartStateInUrl, writeUrlParams } = await importUrlState();

    writeUrlParams({ c_ivtarget: '24' });
    rememberChartStateInUrl();

    expect(history.replaceState).toHaveBeenLastCalledWith(
      history.state,
      '',
      '/infx/profit-estimator/deepseek-v4/target/24',
    );
  });

  it('drops a URL value the chart has since reset to its default when remembering state', async () => {
    const { history } = setupWindow('?g_model=Kimi-K3&utm_source=x', '/infx/inference');
    const { rememberChartStateInUrl, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'DeepSeek-V4.1-Flash' });
    rememberChartStateInUrl();

    expect(history.replaceState).toHaveBeenLastCalledWith(
      history.state,
      '',
      '/infx/inference?utm_source=x',
    );
  });

  it('carries only the model and profit-route state from a profit route', async () => {
    setupWindow('', '/infx/profit-estimator');
    const { currentChartSearch, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3', i_seq: '8k/1k', c_ivtarget: '24' });

    expect(currentChartSearch()).toBe('g_model=Kimi-K3&c_ivtarget=24');
  });

  it('leaves the model out of chart state on a route that already names it', async () => {
    setupWindow('', '/infx/historical/kimi-k3');
    const { currentChartSearch, writeUrlParams } = await importUrlState();

    writeUrlParams({ g_model: 'Kimi-K3' });

    expect(currentChartSearch()).toBe('');
  });

  it('builds a chart href from the live URL, the chart state and overrides', async () => {
    setupWindow(
      '?utm_source=x&i_prec=fp4&unofficialrun=55&g_model=Kimi-K3',
      '/infx/inference',
      '#chart',
    );
    const { chartStateHref, writeUrlParams } = await importUrlState();

    writeUrlParams({ i_prec: '', i_seq: '1k/1k' });

    expect(chartStateHref({ i_metric: 'y_tpPerGpu' })).toBe(
      'https://example.com/infx/inference?utm_source=x&g_model=Kimi-K3&i_seq=1k%2F1k&unofficialruns=55&i_metric=y_tpPerGpu#chart',
    );
  });

  it('builds a bare chart href when there is no state to carry', async () => {
    setupWindow('', '/infx/inference');
    const { chartStateHref } = await importUrlState();

    expect(chartStateHref({})).toBe('https://example.com/infx/inference');
  });
});
