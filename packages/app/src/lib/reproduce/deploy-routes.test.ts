import { describe, expect, it } from 'bun:test';

import {
  buildSingleHostDeployment,
  gpuVendor,
  servedModelNameOf,
  buildSrtSlurmDeployment,
  detectSyntheticAcceptance,
  dockerImageReference,
  huggingFaceModel,
  splitShellWords,
  toRealVerification,
} from './deploy-routes';
import { canReproduce } from './gpu-vendor';
import type { ReproducePayload } from './reproduce-payload';

const DIGEST = 'sha256:86f582dae25ea92802353727164ae4eb03b37b18baf9119b805ffaec2a7ef07c';

// Launch recorded for benchmark 446735 (MiniMax-M3.1-Flash, B300, vLLM, TP=2), trimmed.
const vllmCommand = [
  'vllm serve /model --host 0.0.0.0 --port 8000 --device-ids 0,1',
  `--kv-transfer-config '{"kv_connector":"SimpleCPUOffloadConnector","kv_role":"kv_both","kv_connector_extra_config":{"cpu_bytes_to_use":749000000000,"lazy_offload":true}}'`,
  '--served-model-name MiniMaxAI/MiniMax-M3.1-Flash',
  `--speculative-config '{"method": "dspark", "num_speculative_tokens": 7, "rejection_sample_method": "synthetic", "synthetic_acceptance_length": 4.04}'`,
  '--tensor-parallel-size 2 --trust-remote-code',
].join(' ');

function payload(overrides: {
  steps?: unknown[];
  configText?: string;
  recipe?: string | null;
  headSha?: string | null;
}): ReproducePayload {
  return {
    id: 446_735,
    config: {},
    run: { head_sha: overrides.headSha === undefined ? '615ee422fa65' : overrides.headSha },
    logs: {
      config_files: [
        {
          file: 'srt-single-node-logs/config.yaml',
          text:
            overrides.configText ??
            `model:\n  path: hf:MiniMaxAI/MiniMax-M3.1-Flash\n  container: vllm/vllm-openai:minimax-m31-flash@${DIGEST}\n`,
        },
      ],
      launch: {
        container: `registry-1.docker.io#vllm/vllm-openai:${DIGEST}`,
        srtctl_version: '0.0.0.post1+unknown.gae3d6877c',
        recipe:
          overrides.recipe === undefined
            ? 'minimaxm31flash-fp4-b300-vllm-agentic_tp2_1'
            : overrides.recipe,
        resources: { nodes: '1', cpu: null, gpus: '2' },
        steps: overrides.steps ?? [
          {
            kind: 'worker',
            role: 'agg',
            index: 0,
            hosts: ['gpu-17'],
            env: 'DYN_VLLM_KV_EVENT_PORT=5200 HEAD_NODE_IP=10.0.4.79 PYTHONUNBUFFERED=1 VLLM_NIXL_SIDE_CHANNEL_PORT=5400 VLLM_PORT=20000 VLLM_USE_SIMPLE_KV_OFFLOAD=1',
            command: vllmCommand,
          },
          {
            kind: 'benchmark',
            role: 'benchmark',
            index: null,
            hosts: [],
            env: null,
            command: 'bash x.sh',
          },
        ],
      },
    },
  } as unknown as ReproducePayload;
}

function workerStep(command: string) {
  return [{ kind: 'worker', role: 'agg', index: 0, hosts: [], env: null, command }];
}

describe('detectSyntheticAcceptance', () => {
  it('finds vLLM synthetic rejection sampling and its acceptance length', () => {
    expect(detectSyntheticAcceptance(payload({}))).toEqual({ length: '4.04' });
  });

  it('finds SGLang simulated acceptance env vars', () => {
    const steps = [
      {
        kind: 'worker',
        role: 'agg',
        index: 0,
        hosts: [],
        env: 'SGLANG_SIMULATE_ACC_LEN=3.2 SGLANG_SIMULATE_ACC_METHOD=match',
        command: 'python3 -m sglang.launch_server --model-path /model',
      },
    ];
    expect(detectSyntheticAcceptance(payload({ steps, configText: '' }))).toEqual({
      length: '3.2',
    });
  });

  it('finds TokenSpeed and ATOM acceptance-length flags', () => {
    expect(
      detectSyntheticAcceptance(
        payload({
          steps: workerStep('tokenspeed serve --synthetic-acceptance-length=3.1'),
          configText: '',
        }),
      ),
    ).toEqual({ length: '3.1' });
    expect(
      detectSyntheticAcceptance(
        payload({
          steps: workerStep('atom serve --spec-decode-acceptance-length 2.5'),
          configText: '',
        }),
      ),
    ).toEqual({ length: '2.5' });
  });

  it('returns null for real verification and for missing payloads', () => {
    const steps = [
      { kind: 'worker', role: 'agg', index: 0, hosts: [], env: null, command: 'vllm serve /model' },
    ];
    expect(detectSyntheticAcceptance(payload({ steps, configText: '' }))).toBeNull();
    expect(detectSyntheticAcceptance(null)).toBeNull();
  });
});

describe('buildSingleHostDeployment', () => {
  const deployment = buildSingleHostDeployment(payload({}), null, 2);

  it('builds a docker run with the pinned image, GPU slice, and weights mount', () => {
    expect(deployment).not.toBeNull();
    expect(deployment?.image).toBe(`vllm/vllm-openai:minimax-m31-flash@${DIGEST}`);
    expect(deployment?.dockerCommand).toContain(`--gpus '"device=0,1"'`);
    expect(deployment?.dockerCommand).toContain('-v /path/to/local/weights:/model');
    expect(deployment?.modelMount).toBe('/model');
    expect(deployment?.huggingFaceModel).toBe('MiniMaxAI/MiniMax-M3.1-Flash');
    expect(deployment?.servedModelName).toBe('MiniMaxAI/MiniMax-M3.1-Flash');
    expect(deployment?.port).toBe('8000');
    expect(deployment?.hostOffloadGb).toBe(749);
  });

  it('drops orchestration-only env vars and flags but keeps engine env', () => {
    const command = deployment?.dockerCommand ?? '';
    for (const dropped of [
      'DYN_VLLM_KV_EVENT_PORT',
      'HEAD_NODE_IP',
      'VLLM_NIXL',
      'VLLM_PORT=',
      '--device-ids',
    ]) {
      expect(command).not.toContain(dropped);
    }
    expect(command).toContain('-e PYTHONUNBUFFERED=1');
    expect(command).toContain('-e VLLM_USE_SIMPLE_KV_OFFLOAD=1');
  });

  it('switches vLLM synthetic acceptance to block verification, as InferenceX evals do', () => {
    const command = deployment?.dockerCommand ?? '';
    expect(command).not.toContain('synthetic');
    expect(deployment?.notes).toEqual([]);
    expect(command).toContain(
      `--speculative-config '{"method":"dspark","num_speculative_tokens":7,"rejection_sample_method":"block"}'`,
    );
  });

  it('keeps the remaining engine arguments as shell-safe words', () => {
    const engineLine = (deployment?.dockerCommand ?? '').split('\n').at(-1)?.trim() ?? '';
    expect(splitShellWords(engineLine)).toContain('--tensor-parallel-size');
    expect(engineLine.startsWith('vllm serve /model --host 0.0.0.0 --port 8000')).toBe(true);
  });

  it('never uses a runner-local squashfs file as the Docker image', () => {
    const local = payload({
      configText: 'model:\n  container: /data/home/sa-shared/squash/x.sqsh',
    });
    (local.logs!.launch as { container: string }).container = '/mnt/lustre01/sa-shared/x.sqsh';
    expect(buildSingleHostDeployment(local, 'vllm/vllm-openai:tag@sha256:abc', 2)?.image).toBe(
      'vllm/vllm-openai:tag@sha256:abc',
    );
    expect(buildSingleHostDeployment(local, null, 2)).toBeNull();
  });

  it('returns null for multi-worker or routed launches', () => {
    const worker = {
      kind: 'worker',
      role: 'prefill',
      index: 0,
      hosts: ['a'],
      env: null,
      command: 'x',
    };
    const twoWorkers = payload({ steps: [worker, { ...worker, role: 'decode' }] });
    const routed = payload({
      steps: [
        worker,
        { kind: 'frontend', role: 'router', index: 0, hosts: ['a'], env: null, command: 'r' },
      ],
    });
    expect(buildSingleHostDeployment(twoWorkers, null, 8)).toBeNull();
    expect(buildSingleHostDeployment(routed, null, 8)).toBeNull();
    expect(buildSingleHostDeployment(null, null, 8)).toBeNull();
  });
});

describe('toRealVerification', () => {
  it('drops SGLang, TRT-LLM, and TileRT simulated-acceptance env vars', () => {
    const { env } = toRealVerification(
      'python3 -m sglang.launch_server --model-path /model',
      'SGLANG_SIMULATE_ACC_LEN=3.2 SGLANG_SIMULATE_ACC_METHOD=match TLLM_SPEC_DECODE_FORCE_NUM_ACCEPTED_TOKENS=2 TILERT_SIMULATE_ACC_LEN=3 NCCL_DEBUG=INFO',
    );
    expect(env).toEqual(['NCCL_DEBUG=INFO']);
  });

  it('drops ATOM and TokenSpeed acceptance-length flags', () => {
    expect(
      toRealVerification('atom serve --method mtp --spec-decode-acceptance-length 2.5 --tp 8', null)
        .words,
    ).toEqual(['atom', 'serve', '--method', 'mtp', '--tp', '8']);
  });

  it('restores a verifying TokenSpeed sampler per draft method', () => {
    const mtp = toRealVerification(
      'tokenspeed serve --speculative-algorithm mtp --synthetic-acceptance-length=3.1 --sampling-backend greedy',
      null,
    );
    expect(mtp.words).toEqual([
      'tokenspeed',
      'serve',
      '--speculative-algorithm',
      'mtp',
      '--sampling-backend',
      'flashinfer',
    ]);
    const dflash = toRealVerification(
      'tokenspeed serve --speculative-algorithm DFLASH --synthetic-acceptance-length 3 --sampling-backend=greedy',
      null,
    );
    expect(dflash.words.slice(-3)).toEqual([
      '--sampling-backend',
      'triton',
      '--enable-speculative-sampling',
    ]);
    const dspark = toRealVerification(
      'tokenspeed serve --speculative-algorithm dspark --synthetic-acceptance-length 3 --sampling-backend greedy',
      null,
    );
    expect(dspark.words).not.toContain('--sampling-backend');
    expect(dspark.notes[0]).toContain('take them from the recipe');
  });

  it('notes the Kimi parsers synthetic vLLM runs launch without', () => {
    const { notes } = toRealVerification(
      `vllm serve /model --served-model-name moonshotai/Kimi-K3.1 --speculative-config '{"method":"mtp","rejection_sample_method":"synthetic","synthetic_acceptance_length":3}'`,
      null,
    );
    expect(notes[0]).toContain('--reasoning-parser');
  });

  it('leaves real verification untouched', () => {
    const command = `vllm serve /model --speculative-config '{"method":"mtp","rejection_sample_method":"block"}'`;
    expect(toRealVerification(command, null)).toEqual({
      words: splitShellWords(command),
      engineWords: splitShellWords(command),
      env: [],
      notes: [],
    });
  });
});

describe('buildSrtSlurmDeployment', () => {
  it('returns the commit, variant, and base recipe name', () => {
    expect(buildSrtSlurmDeployment(payload({}))).toEqual({
      commit: '615ee422fa65',
      recipe: 'minimaxm31flash-fp4-b300-vllm-agentic_tp2_1',
      srtctlVersion: '0.0.0.post1+unknown.gae3d6877c',
    });
  });

  it('returns null without a recipe or commit', () => {
    expect(buildSrtSlurmDeployment(payload({ recipe: null }))).toBeNull();
    expect(buildSrtSlurmDeployment(payload({ headSha: null }))).toBeNull();
  });
});

function step(command: string) {
  return [{ kind: 'worker', role: 'agg', index: 0, hosts: [], env: null, command }];
}

describe('model weights mount', () => {
  it('uses --model-path, not an earlier absolute path', () => {
    const deployment = buildSingleHostDeployment(
      payload({
        steps: step(
          'python3 -m sglang.launch_server --tokenizer-path /tok --log-dir /logs --model-path /weights --tp 2',
        ),
      }),
      null,
      2,
    );
    expect(deployment?.modelMount).toBe('/weights');
    expect(deployment?.dockerCommand).toContain('-v /path/to/local/weights:/weights');
  });
  it('uses the vllm serve positional argument and skips hub ids', () => {
    expect(
      buildSingleHostDeployment(
        payload({ steps: step('vllm serve /model --log-dir /logs') }),
        null,
        1,
      )?.modelMount,
    ).toBe('/model');
    expect(
      buildSingleHostDeployment(
        payload({ steps: step('vllm serve Org/Model --log-dir /logs') }),
        null,
        1,
      )?.modelMount,
    ).toBeNull();
  });
});

describe('helpers', () => {
  it('normalizes the pyxis digest spelling to a Docker pull reference', () => {
    expect(dockerImageReference(`registry-1.docker.io#vllm/vllm-openai:${DIGEST}`)).toBe(
      `vllm/vllm-openai@${DIGEST}`,
    );
    expect(dockerImageReference(`vllm/vllm-openai:tag@${DIGEST}`)).toBe(
      `vllm/vllm-openai:tag@${DIGEST}`,
    );
    expect(dockerImageReference('lmsysorg/sglang:v0.5.0')).toBe('lmsysorg/sglang:v0.5.0');
    expect(dockerImageReference(`nvcr.io#nvidia/tritonserver:${DIGEST}`)).toBe(
      `nvcr.io/nvidia/tritonserver@${DIGEST}`,
    );
  });

  it('reads the Hugging Face model from a saved srtctl config', () => {
    expect(huggingFaceModel(payload({}))).toBe('MiniMaxAI/MiniMax-M3.1-Flash');
    expect(huggingFaceModel(payload({ configText: 'model:\n  path: /local' }))).toBeNull();
  });

  it('splits shell words and keeps quoted JSON intact', () => {
    expect(splitShellWords(`a --x '{"k": 1}' "b c"`)).toEqual(['a', '--x', '{"k": 1}', 'b c']);
  });
});

describe('vendor-specific single-host deployment', () => {
  it('uses ROCm device passthrough for AMD GPUs and drops etcd/NATS endpoints', () => {
    const steps = [
      {
        kind: 'worker',
        role: 'agg',
        index: 0,
        hosts: [],
        env: 'ETCD_ENDPOINTS=http://10.0.0.1:2379 NATS_SERVER=nats://10.0.0.1:4222 HIP_FORCE_DEV_KERNARG=1',
        command: 'vllm serve /model --port 8000 --tensor-parallel-size 4',
      },
    ];
    const deployment = buildSingleHostDeployment(payload({ steps }), null, 4, 'mi355x');
    const command = deployment?.dockerCommand ?? '';
    expect(deployment?.vendor).toBe('amd');
    expect(command).toContain('--device=/dev/kfd --device=/dev/dri --group-add video');
    expect(command).toContain('-e HIP_VISIBLE_DEVICES=0,1,2,3');
    expect(command).not.toContain('--gpus');
    expect(command).not.toContain('ETCD_ENDPOINTS');
    expect(command).not.toContain('NATS_SERVER');
    expect(command).toContain('-e HIP_FORCE_DEV_KERNARG=1');
  });

  it('detects the vendor from hardware or a ROCm image', () => {
    expect(gpuVendor('mi300x', null)).toBe('amd');
    expect(gpuVendor(null, 'vllm/vllm-openai-rocm:v1')).toBe('amd');
    expect(gpuVendor('b300', 'vllm/vllm-openai:v1')).toBe('nvidia');
  });

  it('reads the served model name from a launch step or the saved config', () => {
    expect(servedModelNameOf(payload({}))).toBe('MiniMaxAI/MiniMax-M3.1-Flash');
    const steps = [
      { kind: 'worker', role: 'agg', index: 0, hosts: [], env: null, command: 'atom serve /model' },
    ];
    expect(
      servedModelNameOf(
        payload({ steps, configText: 'args:\n  served-model-name: Qwen/Qwen3.5-397B' }),
      ),
    ).toBe('Qwen/Qwen3.5-397B');
    expect(servedModelNameOf(payload({ steps, configText: '' }))).toBeNull();
  });
});

describe('wrapped commands and other accelerators', () => {
  it('converts the engine command inside bash -lc', () => {
    const command = `bash -lc 'cd /w && vllm serve /model --port 9001 --device-ids 0,1 --speculative-config "{\\"method\\":\\"mtp\\",\\"rejection_sample_method\\":\\"synthetic\\"}"'`;
    const result = toRealVerification(command, null);
    expect(result.words.slice(0, 2)).toEqual(['bash', '-lc']);
    expect(result.words[2]).toContain('&& vllm serve /model --port 9001');
    expect(result.words[2]).not.toContain('--device-ids');
    expect(result.words[2]).toContain('block');
    expect(result.engineWords).toContain('9001');
  });

  it('keeps variable, command, and tilde expansion inside a rebuilt bash -c script', () => {
    const command = `bash -lc 'vllm serve ~/m --download-dir "$HOME/cache" --port 9001'`;
    const script = toRealVerification(command, null).words[2];
    expect(script).toBe('vllm serve ~/m --download-dir "$HOME/cache" --port 9001');
  });

  it('offers reproduce only for NVIDIA and AMD GPUs', () => {
    expect(canReproduce({ hw: 'tpuv7' })).toBe(false);
    expect(canReproduce({ hw: 'mi355x' })).toBe(true);
    expect(canReproduce({ hw: 'h100' })).toBe(true);
  });

  it('treats TPUs as neither NVIDIA nor AMD', () => {
    expect(gpuVendor('tpuv7', null)).toBe('other');
    expect(gpuVendor('mi355x', null)).toBe('amd');
    expect(gpuVendor('b200', null)).toBe('nvidia');
  });

  it('detects synthetic acceptance in structured vLLM startup arguments', () => {
    const p = {
      logs: {
        launch: null,
        config_files: [],
        engine: {
          engine_args: {
            source: 'vllm-non-default-args',
            args: { speculative_config: { method: 'mtp', rejection_sample_method: 'synthetic' } },
          },
        },
      },
    } as unknown as ReproducePayload;
    expect(detectSyntheticAcceptance(p)).not.toBeNull();
  });
});
