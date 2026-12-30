import { describe, it, expect } from 'bun:test';
import {
  hwToGpuKey,
  resolveModelKey,
  normalizeFramework,
  normalizeSpecMethod,
  parseBool,
  parseOptionalBool,
  parseNum,
  parseInt2,
  parseIslOsl,
  GPU_KEYS,
} from './normalizers';

describe('GLM-5.3-Flash ingestion', () => {
  it.each([
    { infmax_model_prefix: 'glm5.3flash' },
    { model_prefix: 'glm5.3flash' },
    { infmax_model_prefix: 'glm5.3flash-fp8' },
    { infmax_model_prefix: 'glm5.3flash-nvfp4' },
    { model: 'zai-org/GLM-5.3-Flash' },
    { model: 'nvidia/GLM-5.3-Flash-NVFP4' },
  ])('resolves the benchmark or evaluation identity %j', (row) => {
    expect(resolveModelKey(row)).toBe('glm5.3flash');
  });

  it('preserves non-Flash GLM identities and does not register unqualified MXFP4 checkpoints', () => {
    expect(resolveModelKey({ model: 'zai-org/GLM-5.3' })).toBe('glm5.3');
    expect(resolveModelKey({ model: 'OneNexus/GLM-5.3-MXFP4' })).toBeNull();
    expect(resolveModelKey({ model: 'OneNexus/GLM-5.3-Flash-MXFP4' })).toBeNull();
  });
});

describe('Muse Spark Open ingestion', () => {
  it.each([
    { infmax_model_prefix: 'musespark' },
    { model_prefix: 'musespark' },
    { model: 'amd/Muse-Spark-Open-816B-A42B-Quark-MXFP4' },
    { model: 'meta-models/Muse-Spark-Open-816B-A42B-NVFP4' },
  ])('resolves the recipe identity %j', (row) => {
    expect(resolveModelKey(row)).toBe('musespark');
  });

  it('does not mistake the DFlash2 draft for the target model', () => {
    expect(resolveModelKey({ model: 'RadixArk/Muse-Spark-Open-DFlash2' })).toBeNull();
  });
});

describe('MiniMax M3.1 Flash ingestion', () => {
  it.each([
    { infmax_model_prefix: 'minimaxm31flash' },
    { model_prefix: 'minimaxm31flash' },
    { model: 'MiniMaxAI/MiniMax-M3.1-Flash' },
  ])('resolves the recipe identity %j', (row) => {
    expect(resolveModelKey(row)).toBe('minimaxm31flash');
  });

  it('keeps MiniMax M3 rows in their own bucket', () => {
    expect(resolveModelKey({ infmax_model_prefix: 'minimaxm3' })).toBe('minimaxm3');
  });
});

describe('MiniMax M4 ingestion', () => {
  // The engine-team M4 submissions emit the `minimaxm4` prefix; it may not fall
  // into the M3 or M3.1 Flash bucket.
  it.each([{ infmax_model_prefix: 'minimaxm4' }, { model_prefix: 'minimaxm4' }])(
    'resolves the recipe identity %j',
    (row) => {
      expect(resolveModelKey(row)).toBe('minimaxm4');
    },
  );
});

describe('GLM-5.4 ingestion', () => {
  // The InferenceX GLM-5.4 recipes (InferenceX#5977) emit the `glm5.4` prefix and
  // the zai-org/GLM-5.4 path; neither may fall into the glm5.2/glm5.3 bucket.
  it.each([
    { infmax_model_prefix: 'glm5.4' },
    { infmax_model_prefix: 'glm5.4-fp8' },
    { model: 'zai-org/GLM-5.4' },
  ])('resolves the recipe identity %j', (row) => {
    expect(resolveModelKey(row)).toBe('glm5.4');
  });
});

describe('Amazon Ergo ingestion', () => {
  // InferenceX#5545 (run 48714534532) emits the `ergo` prefix and the
  // Amazon-FMR/Ergo path.
  it.each([
    { infmax_model_prefix: 'ergo' },
    { infmax_model_prefix: 'ergo-fp4' },
    { model: 'Amazon-FMR/Ergo' },
  ])('resolves the recipe identity %j', (row) => {
    expect(resolveModelKey(row)).toBe('ergo');
  });
});

describe('Kimi K3.1 Pro ingestion', () => {
  // InferenceX#4803 (run 41932307764) emits the `kimik3.1` prefix and the
  // moonshotai/Kimi-K3.1-Pro path; neither may fall into the `kimik3` bucket.
  it.each([
    { infmax_model_prefix: 'kimik3.1' },
    { infmax_model_prefix: 'kimik3.1-fp4' },
    { model_prefix: 'kimik3.1' },
    { model: 'moonshotai/Kimi-K3.1-Pro' },
  ])('resolves the recipe identity %j', (row) => {
    expect(resolveModelKey(row)).toBe('kimik3.1');
  });

  it('keeps Kimi K3 rows in their own bucket', () => {
    expect(resolveModelKey({ infmax_model_prefix: 'kimik3' })).toBe('kimik3');
    expect(resolveModelKey({ infmax_model_prefix: 'kimik3-fp4' })).toBe('kimik3');
    expect(resolveModelKey({ model: 'moonshotai/Kimi-K3' })).toBe('kimik3');
  });

  it('does not mistake the DFlash draft for the target model', () => {
    expect(resolveModelKey({ model: 'RadixArk/Kimi-K3.1-Dflash2-Preview' })).toBeNull();
  });
});

describe('hwToGpuKey', () => {
  it('strips -nv suffix', () => {
    expect(hwToGpuKey('h200-nv')).toBe('h200');
    expect(hwToGpuKey('b200-nv')).toBe('b200');
    expect(hwToGpuKey('gb300-nv')).toBe('gb300');
  });

  it('strips -amd suffix', () => {
    expect(hwToGpuKey('mi355x-amd')).toBe('mi355x');
    expect(hwToGpuKey('mi300x-amd')).toBe('mi300x');
  });

  it('strips a v3 scope prefix (cluster:…)', () => {
    expect(hwToGpuKey('cluster:b300-nv')).toBe('b300');
    expect(hwToGpuKey('cluster:h200')).toBe('h200');
  });

  it('maps the vrnvl72 runner label to vr200', () => {
    expect(hwToGpuKey('vrnvl72-nv')).toBe('vr200');
    expect(hwToGpuKey('vrnvl72-nv_12_1')).toBe('vr200');
    expect(hwToGpuKey('cluster:vrnvl72-nv')).toBe('vr200');
  });

  it('strips -amds suffix', () => {
    expect(hwToGpuKey('mi355x-amds')).toBe('mi355x');
  });

  it('strips -trt suffix', () => {
    expect(hwToGpuKey('h100-trt')).toBe('h100');
  });

  it('strips -multinode-slurm suffix', () => {
    expect(hwToGpuKey('h200-multinode-slurm')).toBe('h200');
  });

  it('strips -multinode suffix', () => {
    expect(hwToGpuKey('b200-multinode')).toBe('b200');
    expect(hwToGpuKey('h200-multinode')).toBe('h200');
  });

  it('strips -nvs suffix', () => {
    expect(hwToGpuKey('h100-nvs')).toBe('h100');
  });

  it('strips -disagg suffix', () => {
    expect(hwToGpuKey('h200-disagg')).toBe('h200');
  });

  it('strips -nvd suffix', () => {
    expect(hwToGpuKey('b200-nvd')).toBe('b200');
  });

  it('strips -dgxc suffix', () => {
    expect(hwToGpuKey('gb200-dgxc')).toBe('gb200');
  });

  it('strips -dgxc-slurm suffix', () => {
    expect(hwToGpuKey('b200-dgxc-slurm')).toBe('b200');
    expect(hwToGpuKey('h200-dgxc-slurm')).toBe('h200');
    expect(hwToGpuKey('h100-dgxc-slurm')).toBe('h100');
  });

  it('strips -nb suffix', () => {
    expect(hwToGpuKey('b300-nb')).toBe('b300');
  });

  it('strips -dsv4 runner-pool suffix', () => {
    expect(hwToGpuKey('b200-dsv4')).toBe('b200');
    expect(hwToGpuKey('B200-DSV4')).toBe('b200');
  });

  it('strips -cw suffix', () => {
    expect(hwToGpuKey('gb300-cw')).toBe('gb300');
  });

  it('strips -lat suffix for RTX PRO 6000 (latency-optimized PCIe SKU)', () => {
    expect(hwToGpuKey('rtx6000pro-lat')).toBe('rtx6000pro');
    expect(hwToGpuKey('rtx6000pro')).toBe('rtx6000pro');
  });

  it('strips runner index suffix before other suffixes', () => {
    expect(hwToGpuKey('mi355x-amd_0')).toBe('mi355x');
    expect(hwToGpuKey('mi355x-amd_2')).toBe('mi355x');
  });

  it('handles bare GPU keys', () => {
    expect(hwToGpuKey('h100')).toBe('h100');
    expect(hwToGpuKey('mi300x')).toBe('mi300x');
  });

  it('is case-insensitive', () => {
    expect(hwToGpuKey('H200-NV')).toBe('h200');
    expect(hwToGpuKey('MI355X-AMD')).toBe('mi355x');
  });

  it.each(['a100', 'a100-nv', 'cluster:a100-cw', 'CLUSTER:A100-CW'])(
    'normalizes A100 hardware %s',
    (hardware) => {
      expect(hwToGpuKey(hardware)).toBe('a100');
    },
  );

  it('returns null for unknown hardware', () => {
    expect(hwToGpuKey('v100')).toBeNull();
    expect(hwToGpuKey('')).toBeNull();
    expect(hwToGpuKey('unknown-gpu')).toBeNull();
  });

  it('returns null when stripped base is not a valid GPU key', () => {
    expect(hwToGpuKey('imaginary-nv')).toBeNull();
  });
});

describe('resolveModelKey', () => {
  it('resolves from infmax_model_prefix', () => {
    expect(resolveModelKey({ infmax_model_prefix: 'dsr1' })).toBe('dsr1');
    expect(resolveModelKey({ infmax_model_prefix: 'llama70b' })).toBe('llama70b');
    expect(resolveModelKey({ infmax_model_prefix: 'glm5.3' })).toBe('glm5.3');
    expect(resolveModelKey({ model: 'zai-org/GLM-5.3' })).toBe('glm5.3');
  });

  it('resolves from model_prefix (eval format)', () => {
    expect(resolveModelKey({ model_prefix: 'dsr1' })).toBe('dsr1');
  });

  it('strips precision suffix from prefix', () => {
    expect(resolveModelKey({ infmax_model_prefix: 'dsr1-fp8' })).toBe('dsr1');
    expect(resolveModelKey({ infmax_model_prefix: 'llama70b-fp4' })).toBe('llama70b');
    expect(resolveModelKey({ infmax_model_prefix: 'dsr1-nvfp4-v2' })).toBe('dsr1');
    expect(resolveModelKey({ infmax_model_prefix: 'dsr1-mxfp4' })).toBe('dsr1');
  });

  it('resolves gptoss alias from prefix', () => {
    expect(resolveModelKey({ infmax_model_prefix: 'gptoss' })).toBe('gptoss120b');
  });

  it('resolves dsv4pro alias from prefix', () => {
    expect(resolveModelKey({ infmax_model_prefix: 'dsv4pro' })).toBe('dsv4');
    expect(resolveModelKey({ infmax_model_prefix: 'dsv4pro-fp8' })).toBe('dsv4');
  });

  it('resolves AMD Kimi-K2.7-Code identifiers to the canonical kimik2.7-code key', () => {
    expect(resolveModelKey({ infmax_model_prefix: 'kimik2.7' })).toBe('kimik2.7-code');
    expect(resolveModelKey({ infmax_model_prefix: 'kimik2.7-fp4' })).toBe('kimik2.7-code');
    expect(resolveModelKey({ model_prefix: 'kimik2.7' })).toBe('kimik2.7-code');
    expect(resolveModelKey({ model: 'amd/Kimi-K2.7-Code-MXFP4' })).toBe('kimik2.7-code');
    expect(resolveModelKey({ infmax_model_prefix: 'kimik2.7-code' })).toBe('kimik2.7-code');
    expect(resolveModelKey({ model: 'moonshotai/Kimi-K2.7-Code' })).toBe('kimik2.7-code');
  });

  it('falls back to MODEL_TO_KEY when prefix not present', () => {
    expect(resolveModelKey({ model: 'deepseek-ai/DeepSeek-R1' })).toBe('dsr1');
    expect(resolveModelKey({ model: 'nvidia/Llama-3.3-70B-Instruct-FP8' })).toBe('llama70b');
    expect(resolveModelKey({ model: 'openai/gpt-oss-120b' })).toBe('gptoss120b');
  });

  it('falls back to MODEL_TO_KEY for local mount paths', () => {
    expect(resolveModelKey({ model: '/mnt/lustre01/models/deepseek-r1-0528-fp4-v2' })).toBe('dsr1');
    expect(resolveModelKey({ model: '/models/DeepSeek-R1' })).toBe('dsr1');
  });

  it('prefers infmax_model_prefix over model', () => {
    expect(
      resolveModelKey({
        infmax_model_prefix: 'llama70b',
        model: 'deepseek-ai/DeepSeek-R1',
      }),
    ).toBe('llama70b');
  });

  it('returns null for unknown model', () => {
    expect(resolveModelKey({ model: 'unknown/model' })).toBeNull();
    expect(resolveModelKey({})).toBeNull();
    expect(resolveModelKey({ infmax_model_prefix: 'unknown_model_xyz' })).toBeNull();
  });

  it('resolves qwen3.5 prefix', () => {
    expect(resolveModelKey({ infmax_model_prefix: 'qwen3.5' })).toBe('qwen3.5');
    expect(resolveModelKey({ infmax_model_prefix: 'qwen3.5-fp8' })).toBe('qwen3.5');
  });

  it('resolves models from HuggingFace paths via MODEL_TO_KEY', () => {
    expect(resolveModelKey({ model: 'Qwen/Qwen3.5-397B-A17B' })).toBe('qwen3.5');
    expect(resolveModelKey({ model: 'moonshotai/Kimi-K2.5' })).toBe('kimik2.5');
    expect(resolveModelKey({ model: 'MiniMaxAI/MiniMax-M2.5' })).toBe('minimaxm2.5');
    expect(resolveModelKey({ model: 'zai-org/GLM-5-FP8' })).toBe('glm5');
    expect(resolveModelKey({ model: 'zai-org/GLM-5.2-FP8' })).toBe('glm5.2');
  });

  it('resolves Kimi-K3 identifiers to the kimik3 key, not the K2 buckets', () => {
    expect(resolveModelKey({ infmax_model_prefix: 'kimik3' })).toBe('kimik3');
    expect(resolveModelKey({ infmax_model_prefix: 'kimik3-fp4' })).toBe('kimik3');
    expect(resolveModelKey({ model_prefix: 'kimik3' })).toBe('kimik3');
    expect(resolveModelKey({ model: 'moonshotai/Kimi-K3' })).toBe('kimik3');
  });

  it('resolves point-release variants to their own DB key (faithful to submitted data)', () => {
    expect(resolveModelKey({ infmax_model_prefix: 'glm5.1' })).toBe('glm5.1');
    expect(resolveModelKey({ infmax_model_prefix: 'glm5.2' })).toBe('glm5.2');
    expect(resolveModelKey({ infmax_model_prefix: 'kimik2.6' })).toBe('kimik2.6');
    expect(resolveModelKey({ infmax_model_prefix: 'minimaxm2.7' })).toBe('minimaxm2.7');
    expect(resolveModelKey({ model: 'amd/GLM-5.1-MXFP4' })).toBe('glm5.1');
    expect(resolveModelKey({ model: 'zai-org/GLM-5.2-FP8' })).toBe('glm5.2');
  });
});

describe('normalizeFramework', () => {
  it('lowercases framework name', () => {
    expect(normalizeFramework('VLLM', false)).toEqual({ framework: 'vllm', disagg: false });
    expect(normalizeFramework('SGLang', false)).toEqual({ framework: 'sglang', disagg: false });
  });

  it('normalizes sglang-disagg to mori-sglang + disagg=true', () => {
    expect(normalizeFramework('sglang-disagg', false)).toEqual({
      framework: 'mori-sglang',
      disagg: true,
    });
    expect(normalizeFramework('SGLANG-DISAGG', false)).toEqual({
      framework: 'mori-sglang',
      disagg: true,
    });
  });

  it('normalizes atom-disagg to mooncake-atom + disagg=true', () => {
    expect(normalizeFramework('atom-disagg', false)).toEqual({
      framework: 'mooncake-atom',
      disagg: true,
    });
    expect(normalizeFramework('ATOM-DISAGG', false)).toEqual({
      framework: 'mooncake-atom',
      disagg: true,
    });
  });

  it('renames dynamo-trtllm while preserving an explicit non-disagg value', () => {
    expect(normalizeFramework('dynamo-trtllm', false)).toEqual({
      framework: 'dynamo-trt',
      disagg: false,
    });
    expect(normalizeFramework('dynamo-trtllm', undefined)).toEqual({
      framework: 'dynamo-trt',
      disagg: true,
    });
  });

  it('reads disagg flag from disaggField for non-dynamo/mori frameworks', () => {
    expect(normalizeFramework('vllm', true)).toEqual({ framework: 'vllm', disagg: true });
    expect(normalizeFramework('vllm', 'True')).toEqual({ framework: 'vllm', disagg: true });
    expect(normalizeFramework('vllm', 'true')).toEqual({ framework: 'vllm', disagg: true });
    expect(normalizeFramework('vllm', false)).toEqual({ framework: 'vllm', disagg: false });
    expect(normalizeFramework('vllm', 'false')).toEqual({ framework: 'vllm', disagg: false });
    expect(normalizeFramework('vllm', null)).toEqual({ framework: 'vllm', disagg: false });
  });

  it('sglang-disagg ignores disaggField (always true)', () => {
    expect(normalizeFramework('sglang-disagg', false)).toEqual({
      framework: 'mori-sglang',
      disagg: true,
    });
  });

  it('honors explicit Dynamo disagg values and only infers true when absent', () => {
    expect(normalizeFramework('dynamo-trt', false)).toEqual({
      framework: 'dynamo-trt',
      disagg: false,
    });
    expect(normalizeFramework('dynamo-sglang', 'false')).toEqual({
      framework: 'dynamo-sglang',
      disagg: false,
    });
    expect(normalizeFramework('dynamo-vllm', true)).toEqual({
      framework: 'dynamo-vllm',
      disagg: true,
    });
    expect(normalizeFramework('dynamo-vllm', null)).toEqual({
      framework: 'dynamo-vllm',
      disagg: true,
    });
  });

  it('preserves explicit MoRI topology and infers disaggregation only for legacy rows', () => {
    expect(normalizeFramework('mori-sglang', false)).toEqual({
      framework: 'mori-sglang',
      disagg: false,
    });
    expect(normalizeFramework('mori-sglang', 'False')).toEqual({
      framework: 'mori-sglang',
      disagg: false,
    });
    expect(normalizeFramework('mori-sglang', true)).toEqual({
      framework: 'mori-sglang',
      disagg: true,
    });
    expect(normalizeFramework('mori-sglang', null)).toEqual({
      framework: 'mori-sglang',
      disagg: true,
    });
  });

  it('does not force disagg for plain sglang or trt (framework does not imply disagg)', () => {
    expect(normalizeFramework('sglang', false)).toEqual({ framework: 'sglang', disagg: false });
    expect(normalizeFramework('trt', false)).toEqual({ framework: 'trt', disagg: false });
  });
});

describe('normalizeSpecMethod', () => {
  it('returns none for falsy values', () => {
    expect(normalizeSpecMethod(null)).toBe('none');
    expect(normalizeSpecMethod(undefined)).toBe('none');
    expect(normalizeSpecMethod('')).toBe('none');
    expect(normalizeSpecMethod(0)).toBe('none');
    expect(normalizeSpecMethod(false)).toBe('none');
  });

  it('lowercases the method name', () => {
    expect(normalizeSpecMethod('Eagle')).toBe('eagle');
    expect(normalizeSpecMethod('MEDUSA')).toBe('medusa');
  });

  it('preserves already-lowercase values', () => {
    expect(normalizeSpecMethod('eagle')).toBe('eagle');
  });
});

describe('parseBool', () => {
  it('returns true for true, "true", "True"', () => {
    expect(parseBool(true)).toBe(true);
    expect(parseBool('true')).toBe(true);
    expect(parseBool('True')).toBe(true);
  });

  it('returns false for everything else', () => {
    expect(parseBool(false)).toBe(false);
    expect(parseBool('false')).toBe(false);
    expect(parseBool('False')).toBe(false);
    expect(parseBool(null)).toBe(false);
    expect(parseBool(undefined)).toBe(false);
    expect(parseBool(0)).toBe(false);
    expect(parseBool(1)).toBe(false);
    expect(parseBool('1')).toBe(false);
    expect(parseBool('TRUE')).toBe(false);
  });
});

describe('parseOptionalBool', () => {
  it('preserves explicit true and false values', () => {
    expect(parseOptionalBool(true)).toBe(true);
    expect(parseOptionalBool('True')).toBe(true);
    expect(parseOptionalBool(false)).toBe(false);
    expect(parseOptionalBool('False')).toBe(false);
  });

  it('returns undefined for absent or unrecognized values', () => {
    expect(parseOptionalBool(null)).toBeUndefined();
    expect(parseOptionalBool(undefined)).toBeUndefined();
    expect(parseOptionalBool('TRUE')).toBeUndefined();
    expect(parseOptionalBool(1)).toBeUndefined();
  });
});

describe('parseNum', () => {
  it('parses numeric values', () => {
    expect(parseNum(42)).toBe(42);
    expect(parseNum(3.14)).toBe(3.14);
    expect(parseNum(0)).toBe(0);
  });

  it('parses numeric strings', () => {
    expect(parseNum('42')).toBe(42);
    expect(parseNum('3.14')).toBe(3.14);
    expect(parseNum('0')).toBe(0);
  });

  it('returns undefined for null/undefined', () => {
    expect(parseNum(null)).toBeUndefined();
    expect(parseNum(undefined)).toBeUndefined();
  });

  it('returns undefined for non-numeric strings', () => {
    expect(parseNum('abc')).toBeUndefined();
    expect(parseNum('')).toBeUndefined();
  });

  it('parses strings with leading numbers', () => {
    expect(parseNum('42abc')).toBe(42);
  });
});

describe('parseInt2', () => {
  it('parses integer values', () => {
    expect(parseInt2(42)).toBe(42);
    expect(parseInt2(0)).toBe(0);
  });

  it('rounds non-integer numbers', () => {
    expect(parseInt2(3.7)).toBe(4);
    expect(parseInt2(3.2)).toBe(3);
  });

  it('parses integer strings', () => {
    expect(parseInt2('42')).toBe(42);
    expect(parseInt2('0')).toBe(0);
  });

  it('truncates decimal strings to integer', () => {
    expect(parseInt2('3.7')).toBe(3);
  });

  it('returns undefined for null/undefined', () => {
    expect(parseInt2(null)).toBeUndefined();
    expect(parseInt2(undefined)).toBeUndefined();
  });

  it('returns undefined for non-numeric strings', () => {
    expect(parseInt2('abc')).toBeUndefined();
    expect(parseInt2('')).toBeUndefined();
  });
});

describe('parseIslOsl', () => {
  it('parses standard sequence lengths from filenames', () => {
    expect(parseIslOsl('Full_Sweep_-_1k1k_12345')).toEqual({ isl: 1024, osl: 1024 });
    expect(parseIslOsl('results_dsr1_1k8k_4305020262.zip')).toEqual({ isl: 1024, osl: 8192 });
    expect(parseIslOsl('eval_dsr1_8k1k_something.json')).toEqual({ isl: 8192, osl: 1024 });
  });

  it('handles hyphen separator before numbers', () => {
    expect(parseIslOsl('sweep-1k1k-12345')).toEqual({ isl: 1024, osl: 1024 });
  });

  it('returns null when no match found', () => {
    expect(parseIslOsl('no_sequence_here')).toBeNull();
    expect(parseIslOsl('')).toBeNull();
    expect(parseIslOsl('file.json')).toBeNull();
  });

  it('requires delimiters around the pattern', () => {
    expect(parseIslOsl('x1k1ky')).toBeNull();
  });

  it('parses larger sequences', () => {
    expect(parseIslOsl('test_32k16k_result.json')).toEqual({ isl: 32768, osl: 16384 });
  });
});

describe('GPU_KEYS re-export', () => {
  it('re-exports GPU_KEYS from constants', () => {
    expect(GPU_KEYS).toBeInstanceOf(Set);
    expect(GPU_KEYS.has('h100')).toBe(true);
  });
});
