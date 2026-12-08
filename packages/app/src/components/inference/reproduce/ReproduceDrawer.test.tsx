// @test-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';
import { eventually, get, render } from '@/test/dom';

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
});
