import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';

import {
  buildAgentDeployInstructions,
  configKeyMatchesPoint,
  fenced,
  modelKeysOf,
  extractAgentDeployTemplateVars,
} from './agent-deploy-instructions';
import type { ReproducePayload } from './reproduce-payload';

const officialPoint = {
  id: 4242,
  hw: 'gb300',
  hwKey: 'gb300_sglang',
  framework: 'sglang',
  model: 'dsr1',
  image: 'lmsysorg/sglang:v0.5.0-cu128',
  run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/987654',
  date: '2026-11-12',
  tp: 64,
  physicalChips: 64,
  conc: 1024,
  precision: 'fp4',
  benchmark_type: 'agentic_traces',
  disagg: true,
  is_multinode: true,
  prefill_tp: 2,
  prefill_ep: 2,
  prefill_dp_attention: true,
  prefill_num_workers: 16,
  num_prefill_gpu: 32,
  decode_tp: 32,
  decode_ep: 32,
  decode_dp_attention: true,
  decode_num_workers: 1,
  num_decode_gpu: 32,
  kv_offloading: 'dram',
  kv_offload_backend: 'hicache',
  router_name: 'smg',
  router_version: '0.3.1',
} as unknown as InferenceData;

const recordedPayload = {
  id: 4242,
  config: {},
  run: {
    github_run_id: 987654,
    run_attempt: 1,
    head_sha: 'deadbeef1234',
    run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/987654',
    created_at: null,
  },
  logs: {
    files: ['sweep.log', 'configs/serve.yaml'],
    launch_file: 'sweep.log',
    engine_file: null,
    engine: null,
    config_files: [{ file: 'configs/serve.yaml', text: 'model: deepseek-r1\ntp: 32' }],
    fingerprints: [
      {
        gpu: 'NVIDIA GB300',
        cuda: '12.8',
        driver: '570.124',
        nccl: '2.26.2',
        python: '3.12.8',
        os: 'Ubuntu 24.04',
        frameworks: { sglang: '0.5.0' },
      },
    ],
    benchmark_command: null,
    launch: {
      container: 'lmsysorg/sglang:v0.5.0-cu128',
      srtctl_version: '0.9.1',
      recipe: 'recipes/dsr1_gb300.yaml',
      resources: { nodes: '16', cpu: null, gpus: '64' },
      steps: [
        {
          kind: 'worker',
          role: 'decode',
          index: 0,
          hosts: ['node-0'],
          env: 'NCCL_DEBUG=INFO',
          command: 'python3 -m sglang.launch_server --tp 32',
        },
      ],
    },
  },
} as unknown as ReproducePayload;

describe('buildAgentDeployInstructions', () => {
  it('renders the standard template with recorded launch command, config files, and runtime variables', () => {
    const output = buildAgentDeployInstructions({
      point: officialPoint,
      payload: recordedPayload,
      origin: 'https://inferencex.semianalysis.com',
    });

    expect(output).not.toMatch(/\{\{\w+\}\}/u);
    expect(output).not.toContain('Not recorded');
    expect(output).not.toContain('unofficial run overlay');
    expect(output).toContain('# Deploy InferenceX Benchmark Configuration');
    expect(output).toContain('- Benchmark ID: #4242');
    expect(output).toContain('- Precision: FP4');
    expect(output).toContain(
      '- Target Parallelism Config: Prefill: 32 GPUs, 16 workers, TP=2, EP=2, DP Attention=true | Decode: 32 GPUs, 1 worker, TP=32, EP=32, DP Attention=true',
    );
    expect(output).toContain('- Container Image: lmsysorg/sglang:v0.5.0-cu128');
    expect(output).toContain('- Driver Version: 570.124');
    expect(output).toContain('- CUDA Version: 12.8');
    expect(output).toContain('driver version 570.124, CUDA version 12.8');
    expect(output).toContain('## Recorded Launch Command');
    expect(output).toContain('python3 -m sglang.launch_server --tp 32');
    expect(output).toContain('NCCL_DEBUG=INFO');
    expect(output).toContain('## Saved Config Files');
    expect(output).toContain('### configs/serve.yaml');
    expect(output).toContain('## Stored Configuration (JSON)');
    expect(output).toContain('## Agent Instructions');
  });

  it('uses the engine-args heading and omits Saved Config Files when none exist', () => {
    const engineArgsPayload = {
      ...recordedPayload,
      logs: {
        ...recordedPayload.logs!,
        launch: null,
        launch_file: null,
        engine_file: 'server.log',
        engine: {
          engine_args: {
            source: 'vllm-non-default-args',
            args: { tensor_parallel_size: 8, quantization: 'fp4' },
          },
          versions: {},
        },
        config_files: [],
      },
    } as unknown as ReproducePayload;

    const output = buildAgentDeployInstructions({
      point: officialPoint,
      payload: engineArgsPayload,
      origin: 'https://inferencex.semianalysis.com',
    });

    expect(output).not.toContain('Not recorded');
    expect(output).toContain('## Recorded Engine Startup Arguments');
    expect(output).toContain('Startup arguments printed by vLLM in `server.log`');
    expect(output).toContain('"tensor_parallel_size": 8');
    expect(output).not.toContain('## Saved Config Files');
  });

  it('points steps at what is recorded: engine args, the served checkpoint, and its port', () => {
    const engineArgsPayload = {
      ...recordedPayload,
      logs: {
        ...recordedPayload.logs!,
        launch: null,
        launch_file: null,
        engine_file: 'server.log',
        engine: {
          engine_args: {
            source: 'sglang-server-args',
            args: {
              model_path: 'Qwen/Qwen3.5-397B-A17B-FP8',
              port: 8888,
              tp_size: 8,
            },
          },
          versions: {},
        },
        config_files: [],
      },
    } as unknown as ReproducePayload;
    const output = buildAgentDeployInstructions({
      point: {
        ...officialPoint,
        hwKey: 'mi355x_atom¹',
        disagg: false,
        is_multinode: false,
      } as InferenceData,
      payload: engineArgsPayload,
    });

    expect(output).toContain(
      "model weights for `Qwen/Qwen3.5-397B-A17B-FP8` (the checkpoint the run served; `dsr1` is InferenceX's model key)",
    );
    expect(output).toContain('## Launch Command (rebuilt from engine startup arguments)');
    expect(output).toContain(
      'python3 -m sglang.launch_server \\\n  --model-path Qwen/Qwen3.5-397B-A17B-FP8 \\\n  --port 8888 \\\n  --tp-size 8',
    );
    expect(output).toContain(
      'using the launch command rebuilt from the recorded engine startup arguments above',
    );
    expect(output).toContain('curl -s localhost:8888/v1/chat/completions');
    expect(output).toContain("as the benchmark client command in the run's logs shows.");
    expect(output).not.toContain('Saved Config Files');
    expect(output).not.toContain('PR description');
    expect(output).not.toContain('the PR explains');
    expect(output).not.toMatch(/[¹²³]/u);
  });

  it('treats a bare image tag as cluster-local and names the model key when no checkpoint is recorded', () => {
    const output = buildAgentDeployInstructions({
      point: {
        ...officialPoint,
        image: 'kimi-k31-dev-aarch64',
      } as InferenceData,
      payload: {
        ...recordedPayload,
        logs: null,
      } as unknown as ReproducePayload,
    });

    expect(output).toContain(
      'Get container image `kimi-k31-dev-aarch64` (sglang): it is a tag local to the benchmark cluster, not a registry reference',
    );
    expect(output).not.toContain('Pull container image `kimi-k31-dev-aarch64`');
    expect(output).toContain(
      "Then verify model weights for `dsr1` (InferenceX's model key: find the exact checkpoint in the run's logs)",
    );
    expect(output).toContain(
      "find this point's config entry with `git grep -nE \"^(dsr1)-fp4-gb300\" -- '*master.yaml'`",
    );
    expect(output).toContain(
      'from the config entry and launch script that Launch Command points to (no launch command was recorded)',
    );
    expect(output).not.toContain('stored configuration JSON');
  });

  it('sends the bare-metal route to the saved config for a frontend the log records without a command', () => {
    const output = buildAgentDeployInstructions({
      point: officialPoint,
      payload: {
        ...recordedPayload,
        logs: {
          ...recordedPayload.logs!,
          launch: {
            ...recordedPayload.logs!.launch!,
            steps: [
              ...recordedPayload.logs!.launch!.steps,
              {
                kind: 'worker',
                role: 'decode',
                index: 1,
                hosts: ['node-1'],
                env: null,
                command: 'x',
              },
              {
                kind: 'frontend',
                role: 'dynamo frontend',
                index: 0,
                hosts: ['node-0'],
                env: null,
                command: '',
              },
            ],
          },
        },
      } as unknown as ReproducePayload,
    });

    expect(output).toContain('The recorded launch runs 3 processes across 2 hosts');
    expect(output).toContain(
      "The log records a frontend but not its command: start it as the saved config's `frontend` section describes",
    );
    expect(output).toContain("# (the log does not record this process's command)");
  });

  it('omits unrecorded fields without printing Not recorded when payload is null', () => {
    const output = buildAgentDeployInstructions({
      point: officialPoint,
      payload: null,
      origin: 'https://inferencex.semianalysis.com',
    });

    expect(output).not.toContain('Not recorded');
    expect(output).not.toContain('- Driver Version:');
    expect(output).not.toContain('- CUDA Version:');
    expect(output).toContain('## Launch Command');
    expect(output).toContain('https://inferencex.semianalysis.com/api/v1/reproduce?id=4242');
    expect(output).not.toContain('## Saved Config Files');
  });

  it('renders unofficial run note and omits persisted-only sections for overlays', () => {
    const overlayPoint = {
      ...officialPoint,
      id: -1,
      disagg: false,
      decode_tp: 8,
      decode_dcp_size: 8,
      decode_ep: undefined,
      decode_dp_attention: undefined,
      spec_decoding: undefined,
      kv_offloading: 'none',
      kv_offload_backend: undefined,
      router_name: undefined,
    } as unknown as InferenceData;

    const output = buildAgentDeployInstructions({
      point: overlayPoint,
      payload: null,
      origin: 'https://inferencex.semianalysis.com',
    });

    expect(output).not.toContain('Not recorded');
    expect(output).toContain('unofficial run overlay');
    expect(output).toContain('- Benchmark ID: Unofficial run');
    expect(output).toContain('- Target Parallelism Config: TP=8, DCP=8');
    expect(output).not.toContain('- Speculative Decoding:');
    expect(output).not.toContain('- KV Offloading:');
    expect(output).not.toContain('- Router:');
    expect(output).not.toContain('/api/v1/reproduce?id=');
    expect(output).not.toContain('## Launch Command');
    expect(output).not.toContain('## Saved Config Files');
  });

  it('offers srt-slurm, Docker, and bare-metal routes with a synthetic-acceptance warning for single-node runs', () => {
    const singleNodePoint = {
      ...officialPoint,
      hw: 'b300',
      hwKey: 'b300_vllm',
      framework: 'vllm',
      image: 'vllm/vllm-openai:nightly@sha256:abc',
      disagg: false,
      is_multinode: false,
      physicalChips: 2,
      tp: 2,
      spec_decoding: 'mtp',
    } as unknown as InferenceData;
    const singleNodePayload = {
      ...recordedPayload,
      logs: {
        ...recordedPayload.logs!,
        config_files: [
          {
            file: 'logs/config.yaml',
            text: 'model:\n  path: hf:Org/Model\n  container: vllm/vllm-openai:nightly@sha256:abc',
          },
          { file: 'logs/recipe.lock.yaml', text: 'pip:\n  - torch==9.9' },
        ],
        launch: {
          container: 'registry-1.docker.io#vllm/vllm-openai:sha256:abc',
          srtctl_version: '1.0',
          recipe: 'model-fp4-b300-vllm-agentic_tp2_1',
          resources: { nodes: '1', cpu: null, gpus: '2' },
          steps: [
            {
              kind: 'worker',
              role: 'agg',
              index: 0,
              hosts: ['node-0'],
              env: 'HEAD_NODE_IP=10.0.0.1 PYTHONUNBUFFERED=1',
              command: `vllm serve /model --port 8000 --device-ids 0,1 --served-model-name Org/Model --speculative-config '{"method":"mtp","rejection_sample_method":"synthetic","synthetic_acceptance_length":3.5}'`,
            },
          ],
        },
      },
    } as unknown as ReproducePayload;

    const output = buildAgentDeployInstructions({
      point: singleNodePoint,
      payload: singleNodePayload,
      origin: 'https://inferencex.semianalysis.com',
    });

    expect(output).toContain('synthetic speculative-decoding acceptance fixed at 3.5 tokens');
    expect(output).toContain('## Deployment Routes');
    expect(output).toContain('### Route A: Slurm cluster with pyxis/enroot');
    expect(output).toContain('git checkout deadbeef1234');
    expect(output).toContain(
      'NAME=model-fp4-b300-vllm-agentic_tp2_1; RECIPE=$(find_recipe "$NAME")',
    );
    expect(output).toContain('export SRTSLURM_CONFIG="$PWD/$SRT/srtslurm.yaml"');
    // A failed override step must not submit the unmodified job.
    expect(output).toContain(
      'else\n  echo "build_overrides failed; nothing was submitted. Read the error above." >&2\nfi',
    );
    expect(output).toContain('variant named `model-fp4-b300-vllm-agentic_tp2_1`');
    expect(output).toContain('### Route B: Single host with Docker');
    expect(output).toContain(`--entrypoint '' vllm/vllm-openai:nightly@sha256:abc`);
    expect(output).toContain(
      `--speculative-config '{"method":"mtp","rejection_sample_method":"block"}'`,
    );
    expect(output).toContain(
      'if EVAL_ONLY=true IS_AGENTIC=1 SPEC_DECODING=mtp MODEL_PREFIX=dsr1 .srtctl-venv/bin/python -c \\',
    );
    expect(output).toContain('from infx.srt_slurm.synthetic_acceptance import build_overrides');
    expect(output).toContain('  vllm > overrides.txt; then');
    // Blank lines are dropped, so no overrides means no empty argument.
    expect(output).toContain('[ -n "$line" ] && OVERRIDES+=("$line")');
    // srtctl reads EVAL_ONLY too, so it must not reach the submission.
    expect(output).toContain(`\n  .srtctl-venv/bin/srtctl apply -f job.yaml "\${OVERRIDES[@]}"\n`);
    expect(output).toContain('hf download Org/Model');

    // A disaggregated point needs its frontend, so it gets no one-container route.
    const disagg = buildAgentDeployInstructions({
      point: { ...singleNodePoint, disagg: true } as InferenceData,
      payload: singleNodePayload,
      origin: 'https://inferencex.semianalysis.com',
    });
    expect(disagg).not.toContain('Single host with Docker');
    expect(disagg).toContain("not to a worker's own port");
    expect(output).toContain('### Route C: No container runtime');
    expect(output).toContain('"model":"Org/Model"');
    expect(output).toContain('- Container Image: vllm/vllm-openai:nightly@sha256:abc');
    expect(output).toContain('### logs/config.yaml');
    expect(output).not.toContain('### logs/recipe.lock.yaml');
    expect(output).not.toContain('torch==9.9');
    expect(output).toContain(
      'Also recorded (package inventories, per-node engine config dumps, and other large files): `logs/recipe.lock.yaml`, available from `https://inferencex.semianalysis.com/api/v1/reproduce?id=4242`.',
    );
    const routeB = output.split('### Route B')[1].split('```bash')[1].split('```')[0];
    expect(routeB).not.toContain('HEAD_NODE_IP');
    expect(routeB).not.toContain('--device-ids');
    expect(routeB).not.toContain('synthetic');
  });

  it('omits synthetic-acceptance wording for real-verification runs and explains a missing Docker route', () => {
    const point = {
      ...officialPoint,
      disagg: false,
      is_multinode: false,
      framework: 'atom',
      hw: 'mi355x',
      hwKey: 'mi355x_atom',
    } as unknown as InferenceData;
    const realPayload = {
      ...recordedPayload,
      logs: {
        ...recordedPayload.logs!,
        config_files: [],
        launch: {
          ...recordedPayload.logs!.launch!,
          steps: [
            {
              kind: 'worker',
              role: 'agg',
              index: 0,
              hosts: ['n0'],
              env: null,
              command: 'atom serve /model --method mtp',
            },
            {
              kind: 'frontend',
              role: 'router',
              index: 0,
              hosts: ['n0'],
              env: null,
              command: 'atomesh --port 8000',
            },
          ],
        },
      },
    } as unknown as ReproducePayload;
    const output = buildAgentDeployInstructions({
      point,
      payload: realPayload,
    });
    expect(output).not.toContain('synthetic speculative-decoding acceptance');
    expect(output).not.toContain('warning above');
    expect(output).toContain(
      'There is no single-host Docker route: the recorded launch runs 2 processes',
    );
    expect(output).toContain('ROCm version');
    expect(output).not.toContain('<served model name>');
    expect(output).toContain('/v1/models');
  });

  it('names the framework once when its version already includes it', () => {
    const vars = extractAgentDeployTemplateVars({
      point: officialPoint,
      payload: recordedPayload,
    });
    expect(vars.framework_version?.startsWith('sglang')).toBe(true);
    const output = buildAgentDeployInstructions({
      point: officialPoint,
      payload: recordedPayload,
    });
    expect(output).toContain(`(matching ${vars.framework_version})`);
    expect(output).not.toContain('sglang sglang');
  });

  it('offers only the srt-slurm route for multi-node runs and no routes for overlays', () => {
    const multiNode = buildAgentDeployInstructions({
      point: officialPoint,
      payload: recordedPayload,
      origin: 'https://inferencex.semianalysis.com',
    });
    expect(multiNode).toContain('### Route A: Slurm cluster');
    expect(multiNode).not.toContain('Single host with Docker');
    expect(multiNode).not.toContain('synthetic speculative-decoding');

    const overlay = buildAgentDeployInstructions({
      point: { ...officialPoint, id: -1 } as unknown as InferenceData,
      payload: null,
    });
    expect(overlay).not.toContain('## Deployment Routes');
  });

  it('points the agent at the producing run, its artifacts, and the PR that changed this config', () => {
    const withChangelog = {
      ...recordedPayload,
      run: {
        ...recordedPayload.run,
        run_attempt: 3,
        changelog: [
          {
            pr_link: 'https://github.com/SemiAnalysisAI/InferenceX/pull/111',
            config_keys: ['other-fp8-h100-vllm'],
            description: 'Unrelated config',
            base_ref: 'a',
            head_ref: 'b',
          },
          {
            pr_link: 'https://github.com/SemiAnalysisAI/InferenceX/pull/4467',
            config_keys: ['dsr1-fp4-gb300-mori-sglang', 'dsr1-fp4-gb300-trtllm'],
            description: 'Retune GB300 SGLang\nLonger body',
            base_ref: 'c',
            head_ref: 'd',
          },
        ],
      },
      logs: {
        ...recordedPayload.logs!,
        config_files: [
          {
            file: 'config.yaml',
            text: 'benchmark:\n  env:\n    RESULT_FILENAME:\n      dsr1_tp32_conc1024-abc\n',
          },
        ],
      },
    } as unknown as ReproducePayload;
    const output = buildAgentDeployInstructions({
      point: officialPoint,
      payload: withChangelog,
    });

    expect(output).toContain('## Where to Look');
    expect(output).toContain(
      '`gh run view 987654 --repo SemiAnalysisAI/InferenceX --attempt 3 --log`',
    );
    expect(output).toContain(
      "`gh run download 987654 --repo SemiAnalysisAI/InferenceX --pattern '*dsr1_tp32_conc1024-abc'`",
    );
    expect(output).toContain(
      '- **InferenceX PR** that changed this config: https://github.com/SemiAnalysisAI/InferenceX/pull/4467 (Retune GB300 SGLang)',
    );
    expect(output).toContain('`gh pr diff 4467 --repo SemiAnalysisAI/InferenceX`');
    expect(output).toContain(
      "Config keys: `dsr1-fp4-gb300-mori-sglang`, `dsr1-fp4-gb300-trtllm`; find them at the run's commit with `git grep -n \"^dsr1-fp4-gb300-mori-sglang:\" -- '*master.yaml'`.",
    );
    expect(output).not.toContain('<key>');
    expect(output).toContain('`gh run download` has no `--attempt` option');
    expect(output).toContain('this point came from attempt 3');
    expect(output).not.toContain('pull/111');
    expect(output).toContain('- **InferenceX commit** the run used: `deadbeef1234`');
    expect(output).toContain('1. Read the sources under Where to Look');
  });

  it('lists every changelog entry when none matches the point, and only the run for overlays', () => {
    const unmatched = {
      ...recordedPayload,
      run: {
        ...recordedPayload.run,
        changelog: [
          {
            pr_link: null,
            config_keys: ['x'],
            description: 'Bulk retune',
            base_ref: 'a',
            head_ref: 'b',
          },
        ],
      },
    } as unknown as ReproducePayload;
    expect(
      buildAgentDeployInstructions({
        point: officialPoint,
        payload: unmatched,
      }),
    ).toContain('- **Perf-changelog entry** for this run: Bulk retune (config keys: `x`).');
    const unmatchedPr = {
      ...unmatched,
      run: {
        ...unmatched.run,
        changelog: [
          {
            ...unmatched.run.changelog![0],
            pr_link: 'https://github.com/SemiAnalysisAI/InferenceX/pull/9',
          },
        ],
      },
    } as unknown as ReproducePayload;
    const unmatchedOutput = buildAgentDeployInstructions({
      point: officialPoint,
      payload: unmatchedPr,
    });
    // A PR that did not change this point's config is not presented as explaining its recipe.
    expect(unmatchedOutput).not.toContain('the PR explains the recipe');
    expect(unmatchedOutput).not.toContain('the PR description and diff first');
    expect(unmatchedOutput).toContain("- **InferenceX PR** in this run's changelog:");
    expect(unmatchedOutput).not.toContain('that changed this config');

    const overlay = buildAgentDeployInstructions({
      point: { ...officialPoint, id: -1 } as unknown as InferenceData,
      payload: null,
    });
    expect(overlay).toContain(
      '- **GitHub Actions run** that produced this point: https://github.com/SemiAnalysisAI/InferenceX/actions/runs/987654',
    );
    expect(overlay).not.toContain('InferenceX PR');
  });

  it('matches config keys by whole segments, allowing extra segments', () => {
    const point = {
      model: 'dsr1',
      precision: 'fp8',
      hw: 'mi355x',
      framework: 'sglang',
    } as InferenceData;
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-mori-sglang', point)).toBe(true);
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-sglang-agentic', point)).toBe(true);
    const trt = { ...point, framework: 'trt' } as InferenceData;
    // `trtllm` is the name older config keys use for `trt`.
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-trtllm', trt)).toBe(true);
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-vllm', trt)).toBe(false);
    const mori = { ...point, framework: 'mori-sglang' } as InferenceData;
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-sglang-disagg', mori)).toBe(true);
    const gptoss = { ...point, model: 'gpt-oss-120b', framework: 'vllm' } as InferenceData;
    expect(configKeyMatchesPoint('gptoss-fp8-mi355x-vllm', gptoss)).toBe(true);
    expect(modelKeysOf('DeepSeek-V4-Pro')).toEqual(['dsv4', 'dsv4pro']);
    expect(configKeyMatchesPoint('dsr1-fp4-mi355x-sglang', point)).toBe(false);
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-dynamo-sglang', point)).toBe(false);
    const dynamo = { ...point, framework: 'dynamo-sglang' } as InferenceData;
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-dynamo-sglang', dynamo)).toBe(true);
    expect(configKeyMatchesPoint('dsr1-fp8-mi355x-sglang', dynamo)).toBe(false);
    const display = { ...point, model: 'Llama-3.3-70B-Instruct-FP8', hw: 'h200', framework: 'trt' };
    expect(configKeyMatchesPoint('llama70b-fp8-h200-trt', display as InferenceData)).toBe(true);
  });

  it('extracts typed template variables cleanly', () => {
    const vars = extractAgentDeployTemplateVars({
      point: officialPoint,
      payload: recordedPayload,
    });
    expect(vars.driver_version).toBe('570.124');
    expect(vars.cuda_version).toBe('12.8');
    expect(vars.precision).toBe('FP4');
    expect(vars.container_image).toBe('lmsysorg/sglang:v0.5.0-cu128');
  });

  it('lists hardware requirements, trusting the logged GPU count and noting a one-node multi-node label', () => {
    const output = buildAgentDeployInstructions({
      point: { ...officialPoint, disagg: false, physicalChips: 64 } as InferenceData,
      payload: {
        ...recordedPayload,
        logs: {
          ...recordedPayload.logs!,
          launch: {
            ...recordedPayload.logs!.launch!,
            resources: {
              nodes: '1 (node-0)',
              cpu: null,
              gpus: '8 backend / 8 configured (8/node, gb300)',
            },
            steps: [
              {
                kind: 'worker',
                role: 'agg',
                index: 0,
                hosts: ['node-0'],
                env: null,
                command:
                  'python3 -m sglang.launch_server --enable-hierarchical-cache --hicache-size 100',
              },
            ],
          },
        },
      } as unknown as ReproducePayload,
    });

    expect(output).toContain('- Hardware: GB300 NVL72 (NVIDIA GB300)\n');
    expect(output).toContain(
      "## Hardware Requirements\n- **GPUs:** 8 × GB300 NVL72 (NVIDIA GB300) (the stored result says 64, but the run's logs show 8 in use)\n- **Nodes:** 1 (8 GPUs per node). The result is labelled multi-node, but the run used one node\n- **Host memory (KV offload):** 100 GB of host RAM per GPU rank for SGLang HiCache (`hicache-size 100`) × 8 GPU ranks per node ≈ 800 GB per node.",
    );
    expect(output).toContain(
      'compare it with GB300 NVL72 with 8 chips and the host memory and disk listed under Hardware Requirements.',
    );
  });

  it("sends the smoke test to the frontend's port, not a worker's", () => {
    const output = buildAgentDeployInstructions({
      point: officialPoint,
      payload: {
        ...recordedPayload,
        logs: {
          ...recordedPayload.logs!,
          engine_file: 'w.out',
          engine: {
            engine_args: { source: 'sglang-server-args', args: { tp_size: 2, port: 30001 } },
            versions: {},
          },
          launch: {
            ...recordedPayload.logs!.launch!,
            steps: [
              ...recordedPayload.logs!.launch!.steps,
              {
                kind: 'frontend',
                role: 'dynamo frontend',
                index: 0,
                hosts: ['node-0'],
                env: null,
                command: 'python3 -m dynamo.frontend --http-port 8123',
              },
            ],
          },
        },
      } as unknown as ReproducePayload,
    });

    expect(output).toContain('curl -s localhost:8123/v1/chat/completions');
    expect(output).toContain("Send it to the frontend or router, not to a worker's own port.");
    expect(output).not.toContain('localhost:30001');
  });

  it('names a run without a public URL, lists large config dumps, and drops repeated provenance', () => {
    const output = buildAgentDeployInstructions({
      point: { ...officialPoint, run_url: undefined } as unknown as InferenceData,
      payload: {
        ...recordedPayload,
        run: { ...recordedPayload.run, run_url: null },
        logs: {
          ...recordedPayload.logs!,
          config_files: [
            { file: 'config.yaml', text: 'model:\n  path: x' },
            { file: 'node-1_config.json', text: `{"a":"${'x'.repeat(20_000)}"}` },
          ],
        },
      } as unknown as ReproducePayload,
      origin: 'https://inferencex.semianalysis.com',
    });

    expect(output).toContain(
      '- **GitHub Actions run** 987654 (attempt 1): InferenceX stores no public URL for it, so its logs are not linked here.',
    );
    expect(output).toContain('### config.yaml');
    expect(output).not.toContain('### node-1_config.json');
    expect(output).toContain('other large files): `node-1_config.json`');
    expect(output).not.toContain('- InferenceX Commit:');
  });

  it('points Route A at the run artifacts for model fields when no config files were saved', () => {
    const output = buildAgentDeployInstructions({
      point: officialPoint,
      payload: {
        ...recordedPayload,
        logs: { ...recordedPayload.logs!, config_files: [] },
      } as unknown as ReproducePayload,
    });
    expect(output).not.toContain('Saved Config Files');
    expect(output).toContain("(from the resolved `config.yaml` in the run's artifacts)");
  });

  it('fences text with a fence longer than any backtick run inside it', () => {
    expect(fenced('a ``` b', 'yaml')).toBe('````yaml\na ``` b\n````');
    expect(fenced('plain')).toBe('```\nplain\n```');
  });

  it('keeps CUDA out of AMD checks and the Dynamo name in the framework', () => {
    const amd = buildAgentDeployInstructions({
      point: { ...officialPoint, hw: 'mi355x' } as InferenceData,
      payload: recordedPayload,
    });
    expect(amd).not.toContain('CUDA version');
    expect(amd).toContain('ROCm version');
    const dynamo = buildAgentDeployInstructions({
      point: { ...officialPoint, framework: 'dynamo-vllm' } as InferenceData,
      payload: recordedPayload,
    });
    expect(dynamo).toMatch(/dynamo-vllm \(/u);
  });

  it('does not match a plain framework to Dynamo keys through its legacy name', () => {
    const trt = { model: 'dsr1', precision: 'fp8', hw: 'b200', framework: 'trt' } as InferenceData;
    expect(configKeyMatchesPoint('dsr1-fp8-b200-dynamo-trtllm', trt)).toBe(false);
    expect(configKeyMatchesPoint('dsr1-fp8-b200-trtllm', trt)).toBe(true);
    const dynamo = { ...trt, framework: 'dynamo-trt' } as InferenceData;
    expect(configKeyMatchesPoint('dsr1-fp8-b200-dynamo-trtllm', dynamo)).toBe(true);
  });

  it('points step 3 at the startup-argument dump when no command could be rebuilt', () => {
    const vllmDump = {
      ...recordedPayload,
      logs: {
        ...recordedPayload.logs!,
        launch: null,
        launch_file: null,
        engine_file: 'server.log',
        engine: {
          engine_args: { source: 'vllm-non-default-args', args: { tensor_parallel_size: 8 } },
          versions: {},
        },
      },
    } as unknown as ReproducePayload;
    const output = buildAgentDeployInstructions({ point: officialPoint, payload: vllmDump });
    expect(output).toContain('## Recorded Engine Startup Arguments');
    expect(output).not.toContain(
      'launch command rebuilt from the recorded engine startup arguments',
    );
    expect(output).toContain('launch command from the Recorded Engine Startup Arguments above');
  });
});
