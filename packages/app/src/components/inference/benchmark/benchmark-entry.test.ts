import { describe, expect, it } from 'bun:test';

import { DEFAULT_INFERENCE_PATH } from '@/lib/routing/dashboard-routes';
import {
  benchmarkEntry,
  comparisonHref,
  comparisonParams,
  comparisonSearch,
  comparisonTabSearch,
  fullControlsSearch,
  fullControlsShareUrl,
  rankingHref,
  summarySearch,
} from './benchmark-entry';

const entry = (path: string, phone = false) =>
  benchmarkEntry(new URL(path, 'https://inferencex.com'), phone);
const pair = { subject: 'b200', baseline: 'mi355x' };
const route = '/infx/inference/deepseek-v41-flash';
const handoff = 'i_accelerators=b200%2Cmi355x&i_speed=350';
const pinned = `${handoff}&i_prec=fp4&i_seq=agentic-traces`;
const ranking = 'i_speed=400&i_prec=fp4&i_seq=agentic-traces';

describe('benchmark entry', () => {
  it('pins only explicit links for refresh, leaving an ordinary or older entry alone', () => {
    expect(fullControlsSearch('')).toBeNull();
    expect(fullControlsSearch(handoff)).toBeNull();
    expect(fullControlsSearch('i_prec=fp4&i_seq=agentic-traces')).toBeNull();
    for (const q of [pinned, ranking]) {
      expect(fullControlsSearch(q)?.toString()).toBe(`${q}&i_full=1`);
    }
  });

  it('carries display switches only on a pinned chart, without turning them into filters', () => {
    const base = `https://inferencex.com${route}?i_seq=agentic-traces&i_prec=fp4`;
    const flags = 'i_frameworklabel=0&i_conclabel=1&i_legend=0&i_hc=1&i_frontier=2';
    const selection = { source: 'official', pair, target: 400 };
    const pricing = {
      model: 'DeepSeek-V4.1-Flash',
      metric: 'y_tokensPerDollarH',
      memoryBasis: 'provisioned' as const,
    };
    const full = new URL(fullControlsShareUrl(`${base}&${flags}`, selection, pricing));
    expect(entry(full.href)?.comparison?.selection).toEqual(selection);
    expect(full.searchParams.get('i_frameworklabel')).toBe('0');
    const summary = summarySearch(full.search);
    for (const key of new URLSearchParams(flags).keys()) expect(summary.has(key)).toBe(false);
    expect(entry(`${route}?${summary}`)?.comparison?.selection).toEqual(selection);
    expect(entry(`${route}?${summary}&i_frameworklabel=0`)).toBeNull();
    for (const extra of [
      'i_legend=1',
      'i_label=2',
      'i_linelabel=',
      'i_unknown=0',
      'i_active=h100',
      'i_log=1',
    ]) {
      expect(entry(`${full.href}&${extra}`)).toBeNull();
    }
  });

  it('restores the guide with current display settings only on the original model and workload', () => {
    const location = new URL(`https://inferencex.com${route}?${pinned}&i_full=1&i_legend=0`);
    const model = 'DeepSeek-V4.1-Flash';
    const live = new URLSearchParams('i_frameworklabel=0');
    const saved = comparisonTabSearch(location, model, live);
    expect(saved.has('i_legend')).toBe(false);
    expect(saved.get('i_frameworklabel')).toBe('0');
    expect(saved.get('i_speed')).toBe('350');
    expect(saved.get('i_full')).toBe('1');
    expect(saved.get('i_accelerators')).toBe('b200,mi355x');
    expect(comparisonTabSearch(location, 'Kimi-K3', live)).toBe(live);
    for (const key of ['i_log=1', 'i_active=b200', 'i_prec=fp8', 'g_runid=42']) {
      const changed = new URLSearchParams(key);
      expect(comparisonTabSearch(location, model, changed)).toBe(changed);
    }
  });

  for (const phone of [false, true]) {
    const viewport = phone ? 'phone' : 'desktop';
    it(`preserves the workload, price basis and target in a shared ${viewport} chart`, () => {
      for (const choice of [pair, null]) {
        const selection = { source: 'official', pair: choice, target: 400 };
        const pricing = {
          model: 'DeepSeek-V4.1-Flash',
          metric: 'y_tokensPerDollarH',
          memoryBasis: 'by-use' as const,
        };
        const base = `https://inferencex.com/zh${route}?i_seq=agentic-traces&i_prec=fp4`;
        const url = new URL(fullControlsShareUrl(base, selection, pricing));
        expect(entry(url.href, phone)?.comparison).toEqual({
          model: pricing.model,
          pinnedPrecision: true,
          selection,
          full: true,
        });
        expect(url.searchParams.get('i_mem')).toBe('by-use');
        expect(url.pathname).toBe(`/zh${route}`);
        const back = summarySearch(url.search);
        expect(back.has('i_full')).toBe(false);
        expect(entry(`${route}?${back}`, phone)?.comparison?.selection).toEqual(selection);
        expect(comparisonSearch(url.search, null).size).toBe(0);
        for (const extra of [
          '&i_prec=fp8',
          '&i_log=1',
          '&i_costs=custom',
          '&unofficialruns=81',
          '#chart-0',
        ]) {
          const view = base + extra;
          expect(fullControlsShareUrl(view, selection, pricing)).toBe(view);
        }
      }
      for (const query of [
        'i_full=1',
        `${handoff}&i_full=1`,
        `${ranking}&i_full=2`,
        `${ranking}&i_full=1&i_full=1`,
      ])
        expect(entry(`${route}?${query}`, phone)).toBeNull();
    });
    it(`opens clean and campaign links in the ${viewport} summary`, () => {
      for (const path of [
        '/infx/inference',
        DEFAULT_INFERENCE_PATH,
        `/zh${route}/`,
        '/zh/infx/inference/deepseek-v4',
      ]) {
        expect(entry(path, phone)).toEqual({ comparison: null });
        expect(entry(`${path}?utm_source=research&utm_campaign=mobile`, phone)).toEqual({
          comparison: null,
        });
      }
    });

    it(`retains the landing's model, pair order and speed on ${viewport}`, () => {
      for (const prefix of ['', '/zh']) {
        const path = `${prefix}${route}`;
        const href = comparisonHref(path, pair, 350);
        expect(href).toBe(`${path}?${pinned}`);
        expect(entry(href, phone)?.comparison).toEqual({
          model: 'DeepSeek-V4.1-Flash',
          pinnedPrecision: true,
          selection: { pair, target: 350, source: 'official' },
        });
        const reversed = { subject: 'mi355x', baseline: 'b200' };
        const updated = comparisonHref(`${href}&utm_source=chart`, reversed, 215);
        expect(entry(updated, phone)?.comparison?.selection).toEqual({
          pair: reversed,
          target: 215,
          source: 'official',
        });
        expect(updated).toContain('utm_source=chart');
      }
    });

    it(`opens all accelerators at the landing target on ${viewport} without carrying a pair`, () => {
      for (const prefix of ['', '/zh']) {
        const path = `${prefix}${route}`;
        const href = rankingHref(path, 400);
        expect(href).toBe(`${path}?${ranking}`);
        expect(entry(href, phone)?.comparison).toEqual({
          model: 'DeepSeek-V4.1-Flash',
          pinnedPrecision: true,
          selection: { pair: null, target: 400, source: 'official' },
        });
        expect(rankingHref(comparisonHref(path, pair, 300), 400)).toBe(href);
      }
    });

    it(`keeps filtered charts, links to points and mixed handoffs in the full ${viewport} workspace`, () => {
      for (const suffix of [
        '?i_metric=y_tpPerGpu',
        '?utm_source=research&g_rundate=2026-12-23',
        '?unofficialrun=101&i_best=false',
        '?i_rulers=350',
        '?snapshot=previous',
        '?i_prec=',
        '?i_mem=by-use',
        '?i_prec=fp4&i_seq=agentic-traces',
        '?i_speed=400&i_prec=fp4',
        '?i_speed=400&i_seq=agentic-traces',
        '?i_speed=400&i_prec=fp8&i_seq=agentic-traces',
        '?i_speed=400&i_prec=fp4&i_seq=8k%2F1k',
        `?${ranking}&i_accelerators=`,
        `?${ranking}&i_speed=300`,
        `?${ranking}&i_seq=agentic-traces`,
        `?${ranking}&i_vendor=NVIDIA`,
        `?${ranking}&unofficialRun=123`,
        `?${ranking}#point-123`,
        `?${handoff}&i_seq=8k%2F1k`,
        `?${handoff}&i_prec=fp4%2Cfp8`,
        `?${pinned}&i_prec=fp4`,
        `?${pinned}&i_metric=y_tokensPerDollarC`,
        `?${pinned}&i_metric=y_tokensPerDollarR&i_mem=by-use`,
        `?${pinned}&i_metric=y_tpPerGpu&i_mem=by-use`,
        `?${pinned}&i_mem=reserved`,
        `?${pinned}&i_mem=by-use&i_mem=by-use`,
        `?${pinned}&i_metric=y_tpPerGpu&i_metric=y_tokensPerDollarH`,
        `?${pinned}&i_costs=b200:10`,
        `?${pinned}&i_log=1`,
        '#point-123',
        '?unofficialrun=101#table',
        `?${handoff}&i_prec=fp8`,
        `?${handoff}&unofficialRun=123`,
        `?${handoff}#point-123`,
      ])
        expect(entry(route + suffix, phone)).toBeNull();
    });
  }

  it('carries a chosen pair, pricing and campaign on a locale switch or reload', () => {
    const selection = { source: 'official', pair, target: 325 };
    const dashboard = {
      model: 'DeepSeek-V4.1-Flash',
      metric: 'y_tokensPerDollarR',
      memoryBasis: 'provisioned' as const,
    };
    const location = new URL(`${route}?utm_medium=mobile`, 'https://inferencex.com');
    const params = comparisonParams(location, selection, dashboard);
    expect(params?.get('utm_medium')).toBe('mobile');
    expect(params?.get('i_metric')).toBe('y_tokensPerDollarR');
    expect(params?.get('i_seq')).toBe('agentic-traces');
    for (const prefix of ['', '/zh']) {
      expect(entry(`${prefix}${route}?${params}`)?.comparison).toEqual({
        model: dashboard.model,
        pinnedPrecision: true,
        selection,
      });
    }
    expect(
      comparisonParams(location, selection, { ...dashboard, model: 'DeepSeek-V4-Pro' }),
    ).toBeNull();
    expect(comparisonParams(location, { ...selection, source: 'run-42' }, dashboard)).toBeNull();
    expect(
      comparisonParams(location, selection, { ...dashboard, memoryBasis: 'by-use' }),
    ).toBeNull();
    location.hash = '#chart-0';
    expect(comparisonParams(location, selection, dashboard)).toBeNull();
  });

  it('keeps explicit overlays in the desktop chart and separate on phones', () => {
    for (const search of [
      'unofficialrun=101',
      'unofficialRun=101',
      'unofficialruns=101%2C202&utm_source=share',
    ]) {
      expect(entry(`${route}?${search}`)).toBeNull();
      expect(entry(`${route}?${search}`, true)).toEqual({ comparison: null });
    }
  });

  it('rejects partial and ambiguous links, aliases, frameworks and unknown hardware', () => {
    for (const query of [
      'i_speed=350',
      'i_accelerators=b200,mi355x',
      `${handoff}&i_accelerators=h100,gb300`,
      `${handoff}&i_speed=1`,
      ...[
        'b200',
        'b200,',
        'b200,b200',
        'B200,mi355x',
        'b200,mi355x,b300',
        'b200,unknown',
        'b200,constructor',
        'b200,__proto__',
        'b200_vllm,mi355x',
        'b200,%20mi355x',
      ].map((keys) => `i_accelerators=${keys}&i_speed=350`),
      ...['', '0', '-1', '350.5', '1e3', 'Infinity', '9007199254740992'].map(
        (speed) => `i_accelerators=b200,mi355x&i_speed=${speed}`,
      ),
    ])
      expect(entry(`${route}?${query}`)).toBeNull();
    expect(comparisonHref(route, { ...pair, subject: 'b200_vllm' }, 350)).toBe(route);
    expect(comparisonHref(route, pair, -10)).toBe(route);
    const filtered = `${route}?i_prec=fp8`;
    expect(comparisonHref(filtered, pair, 300)).toBe(filtered);
    expect(rankingHref(filtered, 400)).toBe(filtered);
    expect(rankingHref(route, 0)).toBe(route);
    expect(rankingHref(`${route}#chart-0`, 400)).toBe(`${route}#chart-0`);
  });

  it('keeps the chosen speed, pricing and campaign when switching between a ranking and a pair', () => {
    const selected = { source: 'official', pair: null, target: 357 };
    const pricing = { metric: 'y_tokensPerDollarR', memoryBasis: 'provisioned' as const };
    const first = rankingHref(`${route}?utm_source=mobile`, 400);
    const search = comparisonSearch(
      new URL(first, 'https://inferencex.com').search,
      selected,
      pricing,
    );
    expect(entry(`${route}?${search}`)?.comparison?.selection).toEqual(selected);
    const compared = comparisonSearch(search.toString(), { ...selected, pair });
    expect(entry(`${route}?${compared}`)?.comparison?.selection?.pair).toEqual(pair);
    const restored = comparisonSearch(compared.toString(), selected);
    expect(restored.toString()).toBe(search.toString());
    expect(restored.get('i_metric')).toBe('y_tokensPerDollarR');
    expect(comparisonSearch(restored.toString(), null).toString()).toBe('utm_source=mobile');
    expect(comparisonSearch('i_speed=357', selected).toString()).toBe('i_speed=357');
  });

  it('round-trips the four pricing options while preserving the linked workload and campaign', () => {
    const selection = { pair, target: 350, source: 'official' };
    const seed = `${pinned}&utm_source=chart`;
    let search = seed;
    for (const [metric, memoryBasis, suffix] of [
      ['y_tokensPerDollarH', 'by-use', '&i_mem=by-use'],
      ['y_tokensPerDollarR', 'provisioned', '&i_metric=y_tokensPerDollarR'],
      ['y_tpPerGpu', 'provisioned', '&i_metric=y_tpPerGpu'],
      ['y_tokensPerDollarH', 'provisioned', ''],
    ] as const) {
      search = comparisonSearch(search, selection, { metric, memoryBasis }).toString();
      expect(search).toBe(`${seed}${suffix}`);
      expect(entry(`${route}?${search}`)?.comparison?.selection).toEqual(selection);
      expect(comparisonSearch(search, null).toString()).toBe('utm_source=chart');
    }
    expect(comparisonSearch('i_metric=y_tpPerGpu', null).toString()).toBe('i_metric=y_tpPerGpu');
  });

  it('updates the target and clears abandoned comparisons without dropping campaign parameters', () => {
    const search = `?${handoff}&utm_source=chart`;
    const updated = comparisonSearch(search, { pair, target: 123, source: 'official' });
    expect(entry(`${route}?${updated}`)?.comparison?.selection.target).toBe(123);
    expect(comparisonSearch(search, null).toString()).toBe('utm_source=chart');
    expect(
      comparisonSearch(search, { pair: null, target: 350, source: 'official' }).toString(),
    ).toBe('utm_source=chart');
  });

  it('leaves server rendering and unrelated or malformed paths alone', () => {
    expect(benchmarkEntry(undefined, false)).toBeNull();
    for (const path of [
      '/',
      '/zh',
      '/infx/inference/agentic',
      '/infx/inference/%ZZ',
      '/pwx',
      '/embed/inference',
    ])
      expect(entry(path)).toBeNull();
  });
});
