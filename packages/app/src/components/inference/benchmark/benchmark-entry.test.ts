import { describe, expect, it } from 'bun:test';

import { DEFAULT_INFERENCE_PATH } from '@/lib/routing/dashboard-routes';
import {
  benchmarkEntry,
  comparisonHref,
  comparisonParams,
  comparisonSearch,
} from './benchmark-entry';

const entry = (path: string, phone = false) =>
  benchmarkEntry(new URL(path, 'https://inferencex.com'), phone);
const pair = { subject: 'b200', baseline: 'mi355x' };
const route = '/infx/inference/deepseek-v41-flash';
const handoff = 'i_accelerators=b200%2Cmi355x&i_speed=350';
const pinned = `${handoff}&i_prec=fp4&i_seq=agentic-traces`;

describe('benchmark entry', () => {
  for (const phone of [false, true]) {
    const viewport = phone ? 'phone' : 'desktop';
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
