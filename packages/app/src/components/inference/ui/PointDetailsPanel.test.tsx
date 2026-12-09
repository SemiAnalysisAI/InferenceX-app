// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, mock } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';
import type { PointDetails } from '@/components/inference/utils/tooltipUtils';
import { click, eventually, get, render } from '@/test/dom';

let mockPathname = '/';
mock.module('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

const { PointDetailsPanel } = await import('./PointDetailsPanel');

const originalFetch = globalThis.fetch;

const basePoint = {
  id: 77,
  hw: 'gb200',
  hwKey: 'gb200_vllm',
  framework: 'vllm',
  model: 'dsr1',
  image: 'vllm/vllm-openai:v0.9.0',
  run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/555',
  date: '2026-11-15',
  tp: 8,
  physicalChips: 8,
  conc: 128,
  precision: 'fp4',
  isl: 1024,
  osl: 1024,
  benchmark_type: 'fixed_seq_len',
} as unknown as InferenceData;

const baseDetails: PointDetails = {
  title: 'GB200 vLLM',
  subtitle: 'FP4',
  date: '2026-11-15',
  html: '<p>Details</p>',
  links: [{ action: 'reproduce', label: 'Reproduce' }],
};

afterEach(() => {
  globalThis.fetch = originalFetch;
  mockPathname = '/';
});

describe('PointDetailsPanel', () => {
  it('copies agent deploy instructions enriched with prefetched reproduce payload for official points', async () => {
    const writeText = mock(async (_text: string) => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    globalThis.fetch = mock(() =>
      Promise.resolve(
        Response.json({
          id: 77,
          config: {},
          run: {
            github_run_id: 555,
            run_attempt: 1,
            head_sha: 'abc1234',
            run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/555',
            created_at: null,
          },
          logs: {
            files: ['sweep.log'],
            launch_file: 'sweep.log',
            engine_file: null,
            engine: null,
            config_files: [],
            fingerprints: [],
            benchmark_command: null,
            launch: {
              container: 'vllm/vllm-openai:v0.9.0',
              srtctl_version: '0.8.0',
              recipe: null,
              resources: { nodes: '2', cpu: null, gpus: '8' },
              steps: [
                {
                  kind: 'worker',
                  role: 'serve',
                  index: 0,
                  hosts: ['h0'],
                  env: 'VLLM_USE_V1=1',
                  command: 'vllm serve deepseek-r1 --tensor-parallel-size 8',
                },
              ],
            },
          },
        }),
      ),
    ) as unknown as typeof fetch;

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PointDetailsPanel
          details={baseDetails}
          color="#2563eb"
          point={basePoint}
          source="scatter"
          onClose={() => {}}
        />
      </QueryClientProvider>,
    );

    const button = get('[data-testid="point-details-copy-agent-instructions"]');
    expect(button.textContent).toContain('Copy agent instructions to deploy this config');

    await eventually(() => {
      expect(client.getQueryData(['reproduce', 77])).toBeTruthy();
    });

    click(button);

    await eventually(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    const copiedText = writeText.mock.calls[0]?.[0] ?? '';
    expect(copiedText).toContain('# Deploy InferenceX Benchmark Configuration');
    expect(copiedText).toContain('vllm serve deepseek-r1 --tensor-parallel-size 8');
    expect(copiedText).toContain('VLLM_USE_V1=1');
    expect(button.textContent).toContain('Copied agent instructions');
  });

  it('copies agent deploy instructions for unofficial run overlays without fetching /api/v1/reproduce', async () => {
    const writeText = mock(async (_text: string) => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const fetchSpy = mock(() => Promise.resolve(Response.json({})));
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const overlayPoint = { ...basePoint, id: -1 } as unknown as InferenceData;
    render(
      <PointDetailsPanel
        details={{ ...baseDetails, unofficial: 'Unofficial run' }}
        color="#ea580c"
        point={overlayPoint}
        source="gpu_graph"
        onClose={() => {}}
      />,
    );

    const button = get('[data-testid="point-details-copy-agent-instructions"]');
    click(button);

    await eventually(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    const copiedText = writeText.mock.calls[0]?.[0] ?? '';
    expect(copiedText).toContain('unofficial run overlay');
    expect(copiedText).toContain('"framework": "vllm"');
  });

  it('renders localized Chinese label under zh locale', () => {
    mockPathname = '/zh';
    render(
      <PointDetailsPanel
        details={baseDetails}
        color="#2563eb"
        point={{ ...basePoint, id: -1 } as unknown as InferenceData}
        source="scatter"
        onClose={() => {}}
      />,
    );

    const button = get('[data-testid="point-details-copy-agent-instructions"]');
    expect(button.textContent).toContain('复制 Agent 部署指令');
  });
});
