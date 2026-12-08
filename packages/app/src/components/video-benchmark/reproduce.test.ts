import { describe, expect, it } from 'bun:test';
import type { Json } from './bundle';
import { videoReproduce } from './reproduce';

// Published H100 MiniMax-H3 cell c1 of run 47778177067 (artifact 16045346718), cut down to the
// fields the Reproduce sheet reads.
const SERVER: Json = {
  argv: [
    'vllm',
    'serve',
    '/logs/video/server/model-view',
    '--served-model-name',
    'MiniMaxAI/MiniMax-H3',
    '--omni',
    '--tensor-parallel-size',
    '2',
    '--vae-use-tiling',
    '--cache-config',
    '{"minimax_h3_adaln_cache": false}',
  ],
  environment: { HF_HUB_OFFLINE: '1', PYTHONPATH: '/video-package:/infmax-workspace' },
  gpu_uuids: ['GPU-f452', 'GPU-4dfd', 'GPU-764c', 'GPU-3757'],
  model_id: 'MiniMaxAI/MiniMax-H3',
  model_revision: '42ed227ee7df40d41602854ae760620d6eb651fe',
};
const SPEC: Json = { baseline: { argv: ['vllm', 'serve', '--usp', '2'] } };
const CONFIGURATION: Json = {
  client_environment: {
    av: '16.1.0',
    machine: 'x86_64',
    numpy: '2.2.6',
    python: '3.12.3',
    system: 'Linux',
  },
  hardware_label: 'native srt-slurm 4 GPUs',
};
const BUNDLE = {
  manifest: {
    engine: { name: 'vllm-omni', revision: '6793dedca04686cc093ba21f1c5f362df0ba08c9' },
    evidence_kind: 'srt_slurm_h3_service',
  },
  ci: {
    ci: { run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/47778177067' },
    launcher: 'srt-slurm',
    slurm_job: { AllocTRES: 'billing=192,cpu=192,gres/gpu=8,mem=1871G,node=1', job_id: '2114' },
    source_sha: '088fc2a3075d3994f5bb7e6e4949a1c250e7849a',
  },
  documents: new Map<string, Json>([
    ['gpu/c1/spec.json', SPEC],
    ['gpu/c1/aggregate.json', { cluster: 'h100-dsxe' }],
    ['gpu/c1/baseline/plan.json', { plan_id: 'h3' }],
    ['gpu/c1/baseline/configuration.json', CONFIGURATION],
  ]),
};
const NATIVE_RUN: Json = { configuration: CONFIGURATION };
const cell = (job: Json, run: Json = NATIVE_RUN) => ({
  id: 'c1',
  job,
  spec: SPEC,
  run,
  runPath: 'gpu/c1/baseline/run.json',
});

describe('videoReproduce', () => {
  it('rebuilds the recorded server launch, configs and environment of a published cell', () => {
    const reproduce = videoReproduce(BUNDLE, cell({ server: SERVER }));
    expect(reproduce.command).toBe(
      [
        'export HF_HUB_OFFLINE=1',
        'export PYTHONPATH=/video-package:/infmax-workspace',
        'vllm serve /logs/video/server/model-view \\',
        '  --served-model-name MiniMaxAI/MiniMax-H3 \\',
        '  --omni \\',
        '  --tensor-parallel-size 2 \\',
        '  --vae-use-tiling \\',
        `  --cache-config '{"minimax_h3_adaln_cache": false}'`,
      ].join('\n'),
    );
    expect(reproduce.commandFile).toBe('gpu/c1/gpu-job.json');
    expect(reproduce.configs.map((config) => config.file)).toEqual([
      'gpu/c1/spec.json',
      'gpu/c1/baseline/plan.json',
      'gpu/c1/baseline/configuration.json',
    ]);
    const row = (key: string) => reproduce.environment.find((item) => item.key === key);
    expect(row('engine_revision')?.value).toBe('6793dedca04686cc093ba21f1c5f362df0ba08c9');
    expect(row('gpus')?.value).toBe('4 × H100');
    expect(row('slurm_allocation')?.value).toBe(
      'job 2114 · billing=192,cpu=192,gres/gpu=8,mem=1871G,node=1',
    );
    expect(row('client_environment')?.value).toBe(
      'Python 3.12.3 · NumPy 2.2.6 · PyAV 16.1.0 · Linux x86_64',
    );
    expect(row('inferencex_commit')).toEqual({
      key: 'inferencex_commit',
      value: '088fc2a3075d3994f5bb7e6e4949a1c250e7849a',
      href: 'https://github.com/SemiAnalysisAI/InferenceX/commit/088fc2a3075d3994f5bb7e6e4949a1c250e7849a',
    });
    // Nothing in this cut-down artifact records the image, so it stays unrecorded.
    expect(row('container_image')?.value).toBeNull();
  });

  it('quotes what bash or zsh would expand, so the pasted command runs exactly what was recorded', () => {
    const job = {
      server: {
        argv: ['vllm', 'serve', '=ls', "it's"],
        environment: { 'X$(touch pwned)': '1', PATH_LIST: 'a b' },
      },
    };
    expect(videoReproduce(BUNDLE, cell(job)).command).toBe(
      ["export 'X$(touch pwned)=1'", "export PATH_LIST='a b'", `vllm serve '=ls' 'it'\\''s'`].join(
        '\n',
      ),
    );
  });

  it('reads an older cell without a server record from its spec and run configuration', () => {
    // The controlled-supervisor layout: no gpu-job.json server record and no engine in the
    // manifest; the spec keeps the argv, GPUs and plan, and the run keeps the revisions.
    const legacy = {
      ...cell(null, {
        configuration: { runtime_revision: 'b'.repeat(40), model_revision: 'a'.repeat(40) },
      }),
      spec: {
        ...(SPEC as object),
        gpu_uuids: ['GPU-first', 'GPU-second'],
        plan: { model_id: 'MiniMaxAI/MiniMax-H3' },
      },
    };
    const fromSpec = videoReproduce({ ...BUNDLE, manifest: {} }, legacy);
    expect(fromSpec.command).toBe('vllm serve \\\n  --usp 2');
    expect(fromSpec.commandFile).toBe('gpu/c1/spec.json');
    const row = (key: string) => fromSpec.environment.find((item) => item.key === key)?.value;
    expect([row('engine_revision'), row('model'), row('model_revision'), row('gpus')]).toEqual([
      'b'.repeat(40),
      'MiniMaxAI/MiniMax-H3',
      'a'.repeat(40),
      '2',
    ]);
    const none = videoReproduce(BUNDLE, { ...cell(null), spec: {} });
    expect(none.command).toBeNull();
    expect(none.commandFile).toBeNull();
  });
});
