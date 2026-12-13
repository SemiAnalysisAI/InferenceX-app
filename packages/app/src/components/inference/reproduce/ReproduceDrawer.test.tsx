// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, mock } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';
import { click, eventually, get, render } from '@/test/dom';

import { ReproduceDrawer } from './ReproduceDrawer';

const point = {
  id: 5,
  hw: 'gb200',
  hwKey: 'gb200_vllm',
  framework: 'vllm',
  model: 'dsr1',
  image: 'vllm/vllm-openai:v0.1',
  run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/42',
  date: '2026-11-11',
  tp: 4,
  conc: 64,
  precision: 'fp4',
  isl: 1024,
  osl: 1024,
  benchmark_type: 'fixed_seq_len',
} as unknown as InferenceData;

const recorded = {
  id: 5,
  config: {},
  run: { github_run_id: 42, run_attempt: 1, head_sha: 'abc', run_url: null, created_at: null },
  logs: {
    files: ['server.log'],
    launch_file: 'sweep_1.log',
    engine_file: null,
    engine: null,
    config_files: [],
    fingerprints: [],
    benchmark_command: null,
    launch: {
      container: 'img',
      srtctl_version: '1',
      recipe: 'r',
      resources: { nodes: null, cpu: null, gpus: null },
      steps: [
        {
          kind: 'worker',
          role: 'prefill',
          index: 0,
          hosts: ['a'],
          env: 'A=1',
          command: 'python3 -m x --tp 8',
        },
      ],
    },
  },
};

describe('ReproduceDrawer', () => {
  it('shows the load error and offers no copy of the previous command when a refetch of stale data fails', async () => {
    globalThis.fetch = (() => Promise.reject(new TypeError('network'))) as unknown as typeof fetch;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['reproduce', 5], recorded, { updatedAt: Date.now() - 3_600_000 });
    render(
      <QueryClientProvider client={client}>
        <ReproduceDrawer point={point} source="scatter" onClose={() => {}} />
      </QueryClientProvider>,
    );
    await eventually(() =>
      expect(get('[data-testid="reproduce-drawer"]').textContent).toContain(
        'The launch record could not be loaded.',
      ),
    );
    expect(get('[data-testid="reproduce-drawer"]').textContent).not.toContain('python3 -m x');
    expect(document.querySelector('[data-testid="reproduce-copy"]')).toBeNull();
  });

  it('waits for the launch record, then copies agent instructions that include it', async () => {
    const writeText = mock((_text: string) => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const response = Promise.withResolvers<Response>();
    globalThis.fetch = (() => response.promise) as unknown as typeof fetch;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ReproduceDrawer point={point} source="scatter" onClose={() => {}} />
      </QueryClientProvider>,
    );
    const button = get<HTMLButtonElement>('[data-testid="reproduce-copy-agent-instructions"]');
    expect(button.disabled).toBe(true);
    response.resolve(Response.json(recorded));
    await eventually(() => expect(button.disabled).toBe(false));
    click(button);
    await eventually(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toContain('python3 -m x --tp 8');
    await eventually(() => expect(button.textContent).toBe('Prompt copied'));
  });

  it('copies at once for unofficial overlays, without fetching', async () => {
    const writeText = mock((_text: string) => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const fetchSpy = mock(() => Promise.resolve(Response.json({})));
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ReproduceDrawer point={{ ...point, id: -1 }} source="gpu_graph" onClose={() => {}} />
      </QueryClientProvider>,
    );
    click(get<HTMLButtonElement>('[data-testid="reproduce-copy-agent-instructions"]'));
    await eventually(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toContain('unofficial run overlay');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('announces a failed copy and records no copy event', async () => {
    const writeText = mock((_text: string) =>
      Promise.reject(new DOMException('denied', 'NotAllowedError')),
    );
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ReproduceDrawer point={{ ...point, id: -1 }} source="gpu_graph" onClose={() => {}} />
      </QueryClientProvider>,
    );
    const button = get<HTMLButtonElement>('[data-testid="reproduce-copy-agent-instructions"]');
    click(button);
    await eventually(() => expect(button.textContent).toBe('Copy failed'));
  });

  it('names the open result in the address bar and shares a link that reopens it', async () => {
    const writeText = mock((_text: string) => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    globalThis.fetch = (() => Promise.resolve(Response.json(recorded))) as unknown as typeof fetch;
    const view = render(
      <QueryClientProvider client={new QueryClient()}>
        <ReproduceDrawer point={point} source="scatter" onClose={() => {}} initialTab="config" />
      </QueryClientProvider>,
    );
    await eventually(() => expect(window.location.search).toContain('reproduce=5'));
    expect(window.location.search).toContain('reproduce_tab=config');
    click(get('[data-testid="reproduce-share"]'));
    await eventually(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toContain('reproduce=5&reproduce_tab=config');
    view.unmount();
    expect(window.location.search).not.toContain('reproduce=');
  });
});
