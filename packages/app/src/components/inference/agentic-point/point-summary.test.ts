import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, mock } from 'bun:test';

const localeState = { pathname: '/infx/inference/agentic/206885' };
mock.module('next/navigation', () => ({
  usePathname: () => localeState.pathname,
}));

import type { PointMeta } from '@/hooks/api/use-trace-server-metrics';

import { combinedChartCache, PointSummary } from './point-summary';

const withQueryClient = (ui: ReactNode) =>
  createElement(QueryClientProvider, { client: new QueryClient() }, ui);

function meta(overrides: Partial<PointMeta> = {}): PointMeta {
  return {
    id: 206885,
    hardware: 'gb200',
    framework: 'dynamo-vllm',
    model: 'deepseek-r1-0528',
    precision: 'fp8',
    spec_method: 'none',
    disagg: true,
    is_multinode: true,
    prefill_tp: 4,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 2,
    decode_tp: 16,
    decode_ep: 16,
    decode_dp_attention: true,
    decode_num_workers: 4,
    num_prefill_gpu: 8,
    num_decode_gpu: 64,
    recipe_fingerprint: null,
    conc: 128,
    offload_mode: 'off',
    kv_offloading: null,
    kv_offload_backend: null,
    kv_offload_backend_version: null,
    kv_p2p_transfer: null,
    router_name: null,
    router_version: null,
    isl: null,
    osl: null,
    benchmark_type: 'agentic_traces',
    date: '2026-06-23',
    run_url: null,
    server_gpu_cache_hit_rate: 0.5,
    server_cpu_cache_hit_rate: 0.42,
    ...overrides,
  };
}

function render(overrides: Partial<PointMeta> = {}) {
  return renderToStaticMarkup(
    withQueryClient(
      createElement(PointSummary, {
        meta: meta({
          id: 448878,
          kv_offloading: 'dram',
          server_metrics_ingest_version: 1,
          server_counter_status: 'verified',
          server_cache_available: true,
          server_cache_hit_rate_source: 'trace_counters',
          server_gpu_cache_hit_rate: 0.27567466561984677,
          server_external_cache_hit_rate: 0.6803635824575348,
          ...overrides,
        }),
        prefillSources: {
          local_cache_hit: [{ t: 1, value: 25 }],
          external_kv_transfer: [{ t: 1, value: 70 }],
          local_compute: [{ t: 1, value: 5 }],
        },
      }),
    ),
  );
}

describe('completed response usage', () => {
  const usage = {
    server_response_prompt_tokens: 12345,
    server_response_generation_tokens: 6789,
    server_response_requests: 12,
    server_counter_status: 'mismatch',
    server_cache_available: false,
  } as const;

  it('shows successful profiling responses without reviving rejected service counters', () => {
    const html = render(usage);
    expect(html).toContain('Completed response usage (profiling)');
    expect(html).toContain('12,345 input tokens · 6,789 output tokens · 12 requests');
    expect(html).toContain('Service throughput and cache hits unavailable');
    expect(html).not.toMatch(/\d+\.\d+%/);
    localeState.pathname = '/zh/infx/inference/agentic/448878';
    try {
      const zh = render(usage);
      expect(zh).toContain('已完成响应的用量（profiling 阶段）');
      expect(zh).toContain('输入 12,345 个 token · 输出 6,789 个 token · 12 个请求');
      expect(zh).toContain('服务吞吐量和 cache 命中数据不可用');
    } finally {
      localeState.pathname = '/infx/inference/agentic/448878';
    }
  });

  it('preserves measured zero tokens on completed responses', () => {
    expect(render({ ...usage, server_response_generation_tokens: 0 })).toContain('0 output tokens');
    expect(render({ ...usage, server_response_prompt_tokens: 0 })).toContain('0 input tokens');
  });

  it('rejects even complete response usage and valid-looking rates from the wrong trace', () => {
    const rejected = { ...usage, server_trace_identity_mismatch: 1 } as const;
    const html = render(rejected);
    expect(html).toContain('The attached trace does not match this benchmark point');
    expect(html).not.toMatch(/completed-response-usage|disagree with the client|\d+\.\d+%/);
    localeState.pathname = '/zh/infx/inference/agentic/448878';
    try {
      expect(render(rejected)).toContain('关联的 trace 与当前基准测试数据点不匹配');
    } finally {
      localeState.pathname = '/infx/inference/agentic/448878';
    }
  });

  it('does not treat absent token means as measured zeros on #445010', () => {
    const invalid = {
      ...usage,
      id: 445010,
      server_response_requests: 1,
      server_profile_invalid: 1,
      server_counter_status: 'missing',
    } as const;
    const html = render(invalid);
    expect(html).toContain('Missing or invalid profiling counts');
    expect(html).not.toMatch(/completed-response-usage|does not match|zero|negative|\d+\.\d+%/);
    localeState.pathname = '/zh/infx/inference/agentic/445010';
    try {
      const zh = render(invalid);
      expect(zh).toContain('至少有一项缺失或无效');
      expect(zh).not.toMatch(/零|负数/);
    } finally {
      localeState.pathname = '/infx/inference/agentic/448878';
    }
  });

  it('omits an incomplete or invalid triplet instead of inferring missing values', () => {
    for (const overrides of [
      { server_response_prompt_tokens: undefined },
      { server_response_generation_tokens: undefined },
      { server_response_requests: undefined },
      { server_response_requests: 0 },
      { server_response_prompt_tokens: -1 },
      { server_response_generation_tokens: NaN },
    ]) {
      expect(render({ ...usage, ...overrides })).not.toContain('completed-response-usage');
    }
  });
});

describe('profiling cache counters', () => {
  it.each([
    ['mismatch', 'disagree with the client', '统计不符'],
    ['missing', 'counts are missing or invalid', '缺失或无效'],
    ['unverified', 'has not been verified', '尚未核实'],
  ] as const)('explains %s without using stale rates or sample shares', (status, en, zh) => {
    const overrides = { server_counter_status: status, server_cache_available: false };
    const html = render(overrides);
    expect(html).toContain(en);
    expect(html).not.toMatch(/\d+\.\d+%|CSV/);
    localeState.pathname = '/zh/infx/inference/agentic/448878';
    try {
      expect(render(overrides)).toContain(zh);
    } finally {
      localeState.pathname = '/infx/inference/agentic/448878';
    }
  });

  it('distinguishes unavailable cache evidence from rejected service totals', () => {
    const html = render({ server_cache_available: false });
    expect(html).toContain('Cache hits unavailable');
    expect(html).not.toMatch(/Service throughput|\d+\.\d+%/);
  });

  it('uses profiling counters instead of full-trace shares or stale vLLM CPU data', () => {
    const html = render();
    expect(html).toContain('Profiling · local cache hit');
    expect(html).toContain('27.57%');
    expect(html).toContain('Profiling · external KV hit');
    expect(html).toContain('68.04%');
    expect(html).not.toContain('CPU');
    expect(html).not.toContain('full trace');
    expect(html).not.toContain('25.00%');
    expect(html).not.toContain('70.00%');
  });

  it('labels profiling counters in Chinese', () => {
    localeState.pathname = '/zh/infx/inference/agentic/448910';
    try {
      const html = render({
        id: 448910,
        framework: 'vllm',
        server_gpu_cache_hit_rate: 0.33504042601896367,
        server_external_cache_hit_rate: 0.6216432105486328,
      });
      expect(html).toContain('profiling · 本地 cache 命中率');
      expect(html).toContain('33.50%');
      expect(html).toContain('profiling · 外部 KV 命中率');
      expect(html).toContain('62.16%');
      expect(html).not.toContain('CPU');
    } finally {
      localeState.pathname = '/infx/inference/agentic/206885';
    }
  });

  it('suppresses incomplete or invalid headers without silently switching denominators', () => {
    for (const overrides of [
      { server_cache_incomplete: 1 },
      { server_cache_incomplete: 1, disagg: false },
      { server_cache_incomplete: 1, server_metrics_ingest_version: null },
      { server_cache_hit_rate_source: null },
      { server_gpu_cache_hit_rate: null },
      { server_external_cache_hit_rate: 0.9 },
    ]) {
      const html = render(overrides);
      expect(html).toContain('incomplete');
      expect(html).not.toMatch(/\d+\.\d+%/);
      expect(html).not.toContain('full trace');
    }
  });

  it('uses only measured host tiers and does not add them to external hits', () => {
    for (const framework of ['sglang', 'tokenspeed', 'dynamo-trt', 'vllm', 'dynamo-vllm']) {
      const html = render({
        framework,
        server_cache_tiers_verified: /trt|vllm/u.test(framework) ? 1 : null,
      });
      expect(html).toContain('Profiling · CPU hit');
      expect(html).toContain('42.00%');
      expect(html).toContain('68.04%');
      expect(html).toContain('External KV hits include CPU hits.');
    }
    expect(render({ framework: 'atom' })).not.toContain('CPU');
    const unsplit = render({ framework: 'dynamo-trt', server_external_cache_hit_rate: null });
    expect(unsplit).toContain('Profiling · combined cache hit');
    expect(unsplit).not.toContain('CPU');
  });

  it('keeps zero distinct from absent and only samples untouched points', () => {
    expect(render({ server_external_cache_hit_rate: 0 })).toContain('0.00%');
    expect(render({ server_external_cache_hit_rate: null })).not.toContain('external KV');
    const legacy = render({
      server_metrics_ingest_version: null,
      server_counter_status: undefined,
      server_cache_available: undefined,
    });
    expect(legacy).toContain('25.00%');
    expect(legacy).toContain('70.00%');
    expect(legacy).toContain('full trace');
  });
});

describe('PointSummary', () => {
  it('identifies multinode aggregate without calling it disaggregated', () => {
    const html = renderToStaticMarkup(
      withQueryClient(
        createElement(PointSummary, {
          meta: meta({ disagg: false, is_multinode: true }),
        }),
      ),
    );

    expect(html).toContain('multi-node aggregate');
    expect(html).not.toContain(' · disagg');
  });

  it('hides a stale CPU cache hit rate when offload is disabled', () => {
    const html = renderToStaticMarkup(
      withQueryClient(createElement(PointSummary, { meta: meta({ disagg: false }) })),
    );

    expect(html).toContain('Chip cache hit');
    expect(html).not.toContain('CPU cache hit');
  });

  it('shows the CPU cache hit rate when offload is enabled', () => {
    const html = renderToStaticMarkup(
      withQueryClient(
        createElement(PointSummary, { meta: meta({ disagg: false, offload_mode: 'on' }) }),
      ),
    );

    expect(html).toContain('CPU cache hit');
    expect(html).toContain('42.00%');
  });

  it('labels TRTLLM offload cache hits as combined instead of showing an empty CPU rate', () => {
    const html = renderToStaticMarkup(
      withQueryClient(
        createElement(PointSummary, {
          meta: meta({
            framework: 'dynamo-trt',
            disagg: false,
            kv_offloading: 'dram',
            server_gpu_cache_hit_rate: 0.978,
            server_cpu_cache_hit_rate: null,
          }),
        }),
      ),
    );

    expect(html).toContain('Combined chip + CPU cache hit');
    expect(html).toContain('97.80%');
    expect(html).not.toContain('>CPU cache hit<');
  });

  it('does not transfer verified TRT header provenance to unsplit worker charts', () => {
    const point = meta({
      disagg: false,
      framework: 'dynamo-trt',
      kv_offloading: 'dram',
      server_cache_tiers_verified: 1,
    });
    const html = renderToStaticMarkup(
      withQueryClient(createElement(PointSummary, { meta: point })),
    );
    expect(html).toContain('CPU cache hit');
    expect(html).toContain('42.00%');
    expect(html).not.toContain('Combined');
    expect(combinedChartCache(point, { 'cache hit (HBM)': [{ t: 0, value: 1 }] })).toBe(true);
    for (const tier of ['gpu', 'remote', 'connector', 'CPU offload']) {
      expect(combinedChartCache(point, { [`cache hit (${tier})`]: [{ t: 0, value: 0 }] })).toBe(
        false,
      );
    }
  });

  it('never substitutes pooled hits for missing prefill evidence', () => {
    const html = renderToStaticMarkup(
      withQueryClient(createElement(PointSummary, { meta: meta({ offload_mode: 'on' }) })),
    );
    expect(html).toContain('Prefill · HBM share');
    expect(html).not.toContain('50.00%');
    expect(html).not.toContain('42.00%');
  });

  it('shows transfers as a share of prefill sources without assigning them to the CPU', () => {
    const html = renderToStaticMarkup(
      withQueryClient(
        createElement(PointSummary, {
          meta: meta({ offload_mode: 'on' }),
          prefillSources: {
            local_cache_hit: [
              { t: 0, value: 15 },
              { t: 1, value: 5 },
            ],
            external_kv_transfer: [{ t: 1, value: 75 }],
            local_compute: [{ t: 1, value: 5 }],
          },
        }),
      ),
    );
    expect(html).toContain('20.00%');
    expect(html).toContain('75.00%');
    expect(html).toContain('Prefill · external KV share');
    expect(html).not.toContain('CPU');
    expect(html).toContain('full trace');
  });

  it('retains the configured ATOM offload without inferring a CPU share from pooled counters', () => {
    const html = renderToStaticMarkup(
      withQueryClient(
        createElement(PointSummary, {
          meta: meta({
            framework: 'mooncake-atom',
            kv_offloading: 'dram',
            server_cpu_cache_hit_rate: 0.36845,
          }),
        }),
      ),
    );
    expect(html).toContain('DRAM');
    expect(html).not.toContain('36.85%');
    expect(html).not.toContain('CPU cache hit');
  });

  it('treats both legacy and split ATOM offload sources as external, not necessarily CPU', () => {
    const point = meta({ framework: 'atom', kv_offloading: 'dram' });
    for (const source of ['cache hit (CPU offload)', 'cache hit (LMCache)']) {
      const html = renderToStaticMarkup(
        withQueryClient(
          createElement(PointSummary, {
            meta: point,
            prefillSources: {
              'cache hit (HBM)': [{ t: 0, value: 55 }],
              [source]: [{ t: 0, value: 35 }],
              'compute (miss)': [{ t: 0, value: 10 }],
            },
          }),
        ),
      );
      expect(html).toContain('Prefill · external KV share');
      expect(html).toContain('35.00%');
      expect(html).not.toContain('CPU');
    }
    const aggregate = renderToStaticMarkup(
      withQueryClient(createElement(PointSummary, { meta: { ...point, disagg: false } })),
    );
    expect(aggregate).not.toContain('CPU cache hit');
  });

  it('shows runtime component names and independently reported versions', () => {
    const html = renderToStaticMarkup(
      withQueryClient(
        createElement(PointSummary, {
          meta: meta({
            offload_mode: 'on',
            kv_offloading: 'dram',
            kv_offload_backend: 'lmcache',
            kv_offload_backend_version: '0.5.1',
            kv_p2p_transfer: 'mooncake',
            router_name: 'vllm-router',
            router_version: '0.1.14',
          }),
        }),
      ),
    );

    expect(html).toContain('Offload Type');
    expect(html).toContain('DRAM');
    expect(html).toContain('KV Offload Engine');
    expect(html).toContain('LMCache 0.5.1');
    expect(html).toContain('KV Transfer Engine');
    expect(html).toContain('Mooncake');
    expect(html).toContain('Router');
    expect(html).toContain('vLLM Router 0.1.14');
  });

  it('links an agentic point to its configuration on the Prefix Cache Reuse tab', () => {
    const html = renderToStaticMarkup(
      withQueryClient(
        createElement(PointSummary, { meta: meta({ model: 'dsr1', disagg: false }) }),
      ),
    );

    expect(html).toContain('Prefix cache reuse for this config');
    expect(html).toContain(
      'href="/infx/cache-reuse?g_model=DeepSeek-R1-0528&amp;i_seq=agentic-traces&amp;i_prec=fp8&amp;c_cfg=gb200_dynamo-vllm&amp;c_recipe=agg%7Cmn%7Cp2x4%2F1%2F-%7Cd4x16%2F16%2Fdpa%7Cg8%2B64%7Cspec-none%7Coffload-off%7C&amp;g_rundate=2026-06-23"',
    );
  });

  it('offers no cache-reuse link for a fixed-sequence point', () => {
    const html = renderToStaticMarkup(
      withQueryClient(
        createElement(PointSummary, { meta: meta({ benchmark_type: 'single_turn' }) }),
      ),
    );

    expect(html).not.toContain('cache-reuse-link');
  });

  it('renders runtime metadata labels in Simplified Chinese on /zh', () => {
    localeState.pathname = '/zh/infx/inference/agentic/206885';
    const html = renderToStaticMarkup(
      withQueryClient(
        createElement(PointSummary, {
          meta: meta({
            kv_offloading: 'dram',
            kv_offload_backend: 'hicache',
            router_name: 'sglang-router',
            router_version: '0.3.2',
          }),
        }),
      ),
    );
    localeState.pathname = '/infx/inference/agentic/206885';

    expect(html).toContain('offload 类型');
    expect(html).toContain('KV offload 引擎');
    expect(html).toContain('HiCache');
    expect(html).toContain('路由器');
    expect(html).toContain('SGLang Router 0.3.2');
  });
});
