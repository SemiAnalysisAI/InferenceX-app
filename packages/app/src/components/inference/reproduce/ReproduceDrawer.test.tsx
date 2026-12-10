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

  it('copies agent deploy instructions built from the loaded reproduce record', async () => {
    const writeText = mock(async (_text: string) => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const response = Promise.withResolvers<Response>();
    globalThis.fetch = (() => response.promise) as unknown as typeof fetch;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ReproduceDrawer point={point} source="scatter" onClose={() => {}} />
      </QueryClientProvider>,
    );
    const button = get<HTMLButtonElement>('[data-testid="reproduce-copy-agent-instructions"]');
    expect(button.textContent).toContain('Copy agent instructions to deploy');
    // Waits for the record so the copy carries the recorded launch.
    expect(button.disabled).toBe(true);

    response.resolve(Response.json(recorded));
    await eventually(() => expect(button.disabled).toBe(false));
    click(button);
    await eventually(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = writeText.mock.calls[0]?.[0] ?? '';
    expect(copied).toContain('# Deploy InferenceX Benchmark Configuration');
    expect(copied).toContain('python3 -m x --tp 8');
    expect(copied).toContain('- **InferenceX commit** the run used: `abc`');
    await eventually(() => expect(button.textContent).toContain('Copied agent instructions'));
  });

  it('copies instructions for unofficial overlays without fetching a reproduce record', async () => {
    const writeText = mock(async (_text: string) => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const fetchSpy = mock(() => Promise.resolve(Response.json({})));
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ReproduceDrawer point={{ ...point, id: -1 }} source="gpu_graph" onClose={() => {}} />
      </QueryClientProvider>,
    );
    const button = get<HTMLButtonElement>('[data-testid="reproduce-copy-agent-instructions"]');
    expect(button.disabled).toBe(false);
    click(button);
    await eventually(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toContain('unofficial run overlay');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('starts the clipboard write before the template loads, as Safari requires', async () => {
    let written: Promise<Blob> | null = null;
    const write = mock((items: { blob: Promise<Blob> }[]) => {
      written = items[0]!.blob;
      return Promise.resolve();
    });
    class FakeClipboardItem {
      blob: Promise<Blob>;
      constructor(data: Record<string, Promise<Blob>>) {
        this.blob = data['text/plain']!;
      }
    }
    const previous = (globalThis as { ClipboardItem?: unknown }).ClipboardItem;
    (globalThis as { ClipboardItem?: unknown }).ClipboardItem = FakeClipboardItem;
    Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true });
    try {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <ReproduceDrawer point={{ ...point, id: -1 }} source="gpu_graph" onClose={() => {}} />
        </QueryClientProvider>,
      );
      click(get<HTMLButtonElement>('[data-testid="reproduce-copy-agent-instructions"]'));
      // The write happens synchronously in the click, with the text still pending.
      expect(write).toHaveBeenCalledTimes(1);
      const blob = await written!;
      expect(await blob.text()).toContain('unofficial run overlay');
    } finally {
      (globalThis as { ClipboardItem?: unknown }).ClipboardItem = previous;
    }
  });

  it('copies from the point alone when the reproduce record fails to load, and announces a failed copy', async () => {
    const writeText = mock((_text: string) =>
      Promise.reject(new DOMException('denied', 'NotAllowedError')),
    );
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    globalThis.fetch = (() => Promise.reject(new TypeError('network'))) as unknown as typeof fetch;
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ReproduceDrawer point={point} source="scatter" onClose={() => {}} />
      </QueryClientProvider>,
    );
    const button = get<HTMLButtonElement>('[data-testid="reproduce-copy-agent-instructions"]');
    await eventually(() => expect(button.disabled).toBe(false));
    click(button);
    await eventually(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toContain('# Deploy InferenceX Benchmark Configuration');
    await eventually(() =>
      expect(button.querySelector('[aria-live]')?.textContent).toBe('Could not copy to clipboard.'),
    );
  });
});
