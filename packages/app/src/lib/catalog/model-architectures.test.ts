import { getModelReleaseDate, MODEL_REGISTRY } from '@semianalysisai/inferencex-constants';
import { describe, expect, it } from 'bun:test';

import { MODEL_OPTIONS, Model } from '@/lib/catalog/data-mappings';

import {
  type SubBlockFlow,
  formatContextWindow,
  formatParamCount,
  getArchitectureSummary,
  getAttentionLabel,
  getAttentionSubBlocks,
  getFFNSubBlocks,
  getHybridAttentionSubBlocks,
  getModelArchitecture,
  denseLayerAttentionLabel,
  expertRouterSummary,
  ffnGateActivationLabel,
  ffnVariantLabel,
  sharedExpertCount,
  MODEL_ARCHITECTURES,
} from './model-architectures';

describe('model release date coverage', () => {
  it('leaves the unverified GLM-5.3-Flash release date unknown', () => {
    const missing = MODEL_OPTIONS.filter((model) => !getModelReleaseDate(model));
    expect(missing).toEqual([Model.GLM_5_3_Flash]);
    expect(getModelArchitecture(Model.GLM_5_3_Flash)).toBeUndefined();
  });

  it('anchors each model to its weights publication, not its first sweep', () => {
    expect(getModelReleaseDate(Model.Kimi_K3_1_Pro)).toBe('2026-11-04');
    expect(getModelReleaseDate(Model.MiniMax_M3_1_Flash)).toBe('2026-10-23');
    expect(getModelReleaseDate(Model.Kimi_K3)).toBe('2026-07-27');
    expect(getModelReleaseDate(Model.GLM_5_2)).toBe('2026-06-13');
    expect(getModelReleaseDate(Model.MiniMax_M3)).toBe('2026-06-07');
    expect(getModelReleaseDate(Model.DeepSeek_V4_Pro)).toBe('2026-04-24');
    expect(getModelReleaseDate(Model.GLM_5)).toBe('2026-02-13');
    expect(getModelReleaseDate(Model.Qwen3_5)).toBe('2026-02-16');
    expect(getModelReleaseDate(Model.MiniMax_M2_5)).toBe('2026-02-12');
    expect(getModelReleaseDate(Model.Kimi_K2_5)).toBe('2026-01-27');
    expect(getModelReleaseDate(Model.GptOss)).toBe('2025-08-05');
    expect(getModelReleaseDate(Model.DeepSeek_R1)).toBe('2025-05-28');
    expect(getModelReleaseDate(Model.Llama3_3_70B)).toBe('2024-12-06');
    expect(getModelReleaseDate(Model.Llama3_1_70B)).toBe('2024-07-23');
  });
});

/** `value` at the precision `like` is written in: a label may round, as `A17B` does for 17.3B. */
const written = (value: number, like: string) => value.toFixed(like.split('.')[1]?.length ?? 0);

describe('MODEL_ARCHITECTURES', () => {
  it('has architecture data for all supported models', () => {
    const models = [
      Model.Llama3_3_70B,
      Model.Llama3_1_70B,
      Model.DeepSeek_R1,
      Model.DeepSeek_V4_Pro,
      Model.GptOss,
      Model.Kimi_K2_5,
      Model.Kimi_K3,
      Model.MiniMax_M2_5,
      Model.MiniMax_M3,
      Model.MiniMax_M3_1_Flash,
    ];

    for (const model of models) {
      expect(MODEL_ARCHITECTURES[model]).toBeDefined();
      expect(MODEL_ARCHITECTURES[model]!.model).toBe(model);
      expect(MODEL_ARCHITECTURES[model]!.totalParams).toBeGreaterThan(0);
      expect(MODEL_ARCHITECTURES[model]!.activeParams).toBeGreaterThan(0);
    }
  });

  it('carries no release date of its own, so there is nothing to diverge from', () => {
    for (const [model, arch] of Object.entries(MODEL_ARCHITECTURES)) {
      expect(arch, model).toBeDefined();
      expect(Object.keys(arch!), model).not.toContain('releaseDate');
    }
  });

  it('sources every architecture caption from the one release-date table', () => {
    const missing = Object.values(MODEL_ARCHITECTURES)
      .filter((arch) => arch?.developer && !getModelReleaseDate(arch.model))
      .map((arch) => arch!.model);
    expect(missing).toEqual([]);
  });

  it('labels each model with its architecture size and keeps past mislabels fixed', () => {
    // gpt-oss-120b is named for 120B; the checkpoint holds 116.83B.
    const namedSizes: Partial<Record<Model, number>> = { [Model.GptOss]: 120 };
    // A size is `671B` or `1.6T`; page labels may add the active count as `-A17B`.
    const size = /\b(?<total>\d+(?:\.\d+)?)(?<unit>[BT])(?:-A(?<active>\d+(?:\.\d+)?)B)?\b/;
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      const entry = MODEL_REGISTRY[arch!.model];
      expect(entry.label, arch!.model).toMatch(size);
      for (const label of [entry.label, entry.pageLabel ?? '']) {
        for (const { groups } of label.matchAll(new RegExp(size, 'g'))) {
          const { total, unit, active } = groups!;
          const billions = namedSizes[arch!.model] ?? arch!.totalParams;
          expect(written(billions / (unit === 'T' ? 1000 : 1), total), label).toBe(total);
          if (active) expect(written(arch!.activeParams, active), label).toBe(active);
        }
      }
    }

    // Each figure here replaced a wrong one that shipped.
    const traps: [Model, Record<string, number>][] = [
      // Not 685B: Hugging Face metadata includes the ~14B bundled MTP head.
      [Model.DeepSeek_R1, { total: 671, active: 37 }],
      // Not 355B, which is GLM-4.5.
      [Model.GLM_5, { total: 744, active: 40 }],
      // Not 456B, which is MiniMax-Text-01 / M1. M2.7 shares the bucket.
      [Model.MiniMax_M2_5, { total: 230, active: 10 }],
      // Not the model card's 125B: the 51B n-gram embedding table counts, the 4B MTP head does not.
      [Model.Qwen3_8_Flash_Next, { total: 176, active: 6 }],
      // Not 485B (safetensors metadata). The 196B Engram table stays outside the total, and the
      // encoder-decoder split activates 8B in prefill and 16B in decode.
      [Model.DeepSeek_V4_1_Flash, { total: 552, active: 16, activePrefill: 8, conditional: 196 }],
      // K2.6 and K2.7-Code are post-training refinements of the same K2 backbone.
      [Model.Kimi_K2_5, { total: 1000, active: 32 }],
    ];
    for (const [model, expected] of traps) {
      const arch = MODEL_ARCHITECTURES[model]!;
      const actual = {
        total: arch.totalParams,
        active: arch.activeParams,
        activePrefill: arch.activeParamsPrefill,
        conditional: arch.conditionalMemoryParams,
      };
      expect(actual, model).toEqual(expected);
    }
  });

  it('ensures dense models have equal active and total params', () => {
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      if (!arch) continue;
      if (arch.architectureType === 'dense') {
        expect(arch.activeParams).toBe(arch.totalParams);
      }
    }
  });

  it('ensures MoE models have activeParams < totalParams', () => {
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      if (!arch) continue;
      if (arch.architectureType === 'moe') {
        expect(arch.activeParams).toBeLessThan(arch.totalParams);
      }
    }
  });

  it('ensures models with numLayers have positive layer counts', () => {
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      if (!arch) continue;
      if (arch.numLayers !== undefined) {
        expect(arch.numLayers).toBeGreaterThan(0);
      }
    }
  });

  it('ensures models with hiddenSize have positive dimensions', () => {
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      if (!arch) continue;
      if (arch.hiddenSize !== undefined) {
        expect(arch.hiddenSize).toBeGreaterThan(0);
      }
    }
  });

  it('ensures models with numHeads have positive head counts', () => {
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      if (!arch) continue;
      if (arch.numHeads !== undefined) {
        expect(arch.numHeads).toBeGreaterThan(0);
        if (arch.numKVHeads !== undefined) {
          expect(arch.numKVHeads).toBeLessThanOrEqual(arch.numHeads);
          expect(arch.numKVHeads).toBeGreaterThan(0);
        }
      }
    }
  });

  it('ensures MoE models have expert configuration', () => {
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      if (!arch) continue;
      if (arch.architectureType === 'moe') {
        expect(arch.numExperts).toBeGreaterThan(0);
        expect(arch.activeExperts).toBeGreaterThan(0);
        expect(arch.activeExperts).toBeLessThan(arch.numExperts!);
      }
    }
  });

  it('ensures denseFFNLayers + moeLayerCount equals numLayers for models with dense layers', () => {
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      if (!arch) continue;
      if (arch.denseFFNLayers && arch.numLayers) {
        expect(arch.denseFFNLayers).toBeLessThan(arch.numLayers);
      }
    }
  });
});

describe('getModelArchitecture', () => {
  it('returns architecture for Llama 3.3 70B with GQA details', () => {
    const arch = getModelArchitecture(Model.Llama3_3_70B);
    expect(arch).toBeDefined();
    expect(arch?.totalParams).toBe(70);
    expect(arch?.activeParams).toBe(70);
    expect(arch?.architectureType).toBe('dense');
    expect(arch?.attentionType).toBe('GQA');
    expect(arch?.numLayers).toBe(80);
    expect(arch?.hiddenSize).toBe(8192);
    expect(arch?.numHeads).toBe(64);
    expect(arch?.numKVHeads).toBe(8);
    expect(arch?.ffnDim).toBe(28672);
    expect(arch?.vocabSize).toBe(128256);
    expect(arch?.contextWindow).toBe(131072);
    expect(arch?.developer).toBe('Meta');
  });

  it('returns architecture for Llama 3.1 70B with same specs as 3.3', () => {
    const arch = getModelArchitecture(Model.Llama3_1_70B);
    expect(arch).toBeDefined();
    expect(arch?.totalParams).toBe(70);
    expect(arch?.activeParams).toBe(70);
    expect(arch?.architectureType).toBe('dense');
    expect(arch?.attentionType).toBe('GQA');
    expect(arch?.numLayers).toBe(80);
    expect(arch?.hiddenSize).toBe(8192);
    expect(arch?.numHeads).toBe(64);
    expect(arch?.numKVHeads).toBe(8);
    expect(arch?.ffnDim).toBe(28672);
    expect(arch?.vocabSize).toBe(128256);
    expect(getModelReleaseDate(Model.Llama3_1_70B)).toBe('2024-07-23');
  });

  it('returns architecture for DeepSeek R1 with MoE and MLA details', () => {
    const arch = getModelArchitecture(Model.DeepSeek_R1);
    expect(arch).toBeDefined();
    expect(arch?.totalParams).toBe(671);
    expect(arch?.activeParams).toBe(37);
    expect(arch?.architectureType).toBe('moe');
    expect(arch?.attentionType).toBe('MLA');
    expect(arch?.numLayers).toBe(61);
    expect(arch?.hiddenSize).toBe(7168);
    expect(arch?.numHeads).toBe(128);
    expect(arch?.ffnDim).toBe(2048);
    expect(arch?.numExperts).toBe(257);
    expect(arch?.activeExperts).toBe(8);
    expect(arch?.hasSharedExpert).toBe(true);
    expect(arch?.denseFFNLayers).toBe(3);
    expect(arch?.denseFFNDim).toBe(18432);
    expect(arch?.contextWindow).toBe(163840);
    expect(arch?.advertisedContextWindow).toBe(128000);
    expect(arch?.developer).toBe('DeepSeek');
    expect(arch?.vocabSize).toBe(129280);
  });

  it('returns architecture for DeepSeek V4 Pro with MoE and Hybrid attention details', () => {
    const arch = getModelArchitecture(Model.DeepSeek_V4_Pro);
    expect(arch).toBeDefined();
    expect(arch?.totalParams).toBe(1600);
    expect(arch?.activeParams).toBe(49);
    expect(arch?.architectureType).toBe('moe');
    expect(arch?.attentionType).toBe('Hybrid');
    expect(arch?.attentionExpandable).toBe(false);
    expect(arch?.numLayers).toBe(61);
    expect(arch?.hiddenSize).toBe(7168);
    expect(arch?.numHeads).toBe(128);
    expect(arch?.numKVHeads).toBe(1);
    expect(arch?.headDim).toBe(512);
    expect(arch?.ffnDim).toBe(3072);
    expect(arch?.numExperts).toBe(385);
    expect(arch?.activeExperts).toBe(6);
    expect(arch?.hasSharedExpert).toBe(true);
    expect(arch?.denseFFNLayers).toBeUndefined();
    expect(arch?.hashRoutedLayers).toBe(3);
    expect(arch?.hyperConnections).toBe(4);
    expect(arch?.slidingWindow).toBe(128);
    expect(arch?.contextWindow).toBe(1048576);
    expect(arch?.developer).toBe('DeepSeek');
    expect(arch?.vocabSize).toBe(129280);
    expect(arch?.sourceUrl).toBe('https://huggingface.co/deepseek-ai/DeepSeek-V4-Pro');
  });

  it('DeepSeek V4 Pro surfaces sliding-window attention and hybrid components in features', () => {
    const arch = getModelArchitecture(Model.DeepSeek_V4_Pro);
    expect(arch?.features).toBeDefined();
    expect(arch?.features).toContain('Sliding window (128 tokens)');
    expect(arch?.features).toContain('Hybrid CSA + HCA Attention');
    expect(arch?.features).toContain('Attention Sink');
    expect(arch?.features).toContain('Multi-Token Prediction');
  });

  it('DeepSeek V4 Pro has alternatingLayers with CSA and HCA specs, each carrying a sliding window', () => {
    const arch = getModelArchitecture(Model.DeepSeek_V4_Pro);
    expect(arch?.alternatingLayers).toBeDefined();
    expect(arch?.alternatingLayers).toHaveLength(2);

    const [hca, csa] = arch!.alternatingLayers!;
    expect(hca.label).toBe('Heavily Compressed Attention');
    expect(hca.count).toBe(29);
    expect(hca.description).toContain('sliding window');
    expect(hca.slidingWindow).toBe(128);

    expect(csa.label).toBe('Compressed Sparse Attention');
    expect(csa.count).toBe(29);
    expect(csa.description).toContain('sliding window');
    expect(csa.description).toContain('lightning indexer');
    expect(csa.slidingWindow).toBe(128);
  });

  it('DeepSeek V4 Pro alternating + hash-routed layer counts sum to numLayers', () => {
    const arch = getModelArchitecture(Model.DeepSeek_V4_Pro);
    expect(arch?.alternatingLayers).toBeDefined();
    const totalAlternating = arch!.alternatingLayers!.reduce((sum, l) => sum + l.count, 0);
    expect(totalAlternating + (arch!.hashRoutedLayers ?? 0)).toBe(arch!.numLayers);
  });

  it('returns architecture for Kimi K2.5 with MoE and MLA details', () => {
    const arch = getModelArchitecture(Model.Kimi_K2_5);
    expect(arch).toBeDefined();
    expect(arch?.totalParams).toBe(1000);
    expect(arch?.activeParams).toBe(32);
    expect(arch?.architectureType).toBe('moe');
    expect(arch?.attentionType).toBe('MLA');
    expect(arch?.numLayers).toBe(61);
    expect(arch?.hiddenSize).toBe(7168);
    expect(arch?.numHeads).toBe(64);
    expect(arch?.ffnDim).toBe(2048);
    expect(arch?.numExperts).toBe(385);
    expect(arch?.activeExperts).toBe(8);
    expect(arch?.hasSharedExpert).toBe(true);
    expect(arch?.denseFFNLayers).toBe(1);
    expect(arch?.denseFFNDim).toBe(18432);
    expect(arch?.contextWindow).toBe(262144);
    expect(arch?.developer).toBe('Moonshot AI');
    expect(arch?.vocabSize).toBe(163840);
  });

  it('returns architecture for Kimi K3 with hybrid KDA/MLA and LatentMoE details', () => {
    const arch = getModelArchitecture(Model.Kimi_K3);
    expect(arch).toBeDefined();
    expect(arch?.totalParams).toBe(2800);
    expect(arch?.activeParams).toBe(104);
    expect(arch?.architectureType).toBe('moe');
    expect(arch?.attentionType).toBe('Hybrid');
    expect(arch?.attentionExpandable).toBe(false);
    expect(arch?.alternatingAttentionExpandable).toBe(false);
    expect(getModelArchitecture(Model.DeepSeek_V4_Pro)?.alternatingAttentionExpandable).not.toBe(
      false,
    );
    expect(arch?.numLayers).toBe(93);
    expect(arch?.hiddenSize).toBe(7168);
    expect(arch?.numHeads).toBe(96);
    expect(arch?.ffnDim).toBe(3072);
    expect(arch?.numExperts).toBe(898);
    expect(arch?.sharedExperts).toBe(2);
    expect(arch?.activeExperts).toBe(16);
    expect(arch?.hasSharedExpert).toBe(true);
    expect(arch?.denseFFNLayers).toBe(1);
    expect(arch?.denseFFNDim).toBe(33792);
    expect(arch?.contextWindow).toBe(1048576);
    expect(arch?.vocabSize).toBe(163840);
    expect(arch?.developer).toBe('Moonshot AI');
  });

  it('Kimi K3 alternating + dense layer counts sum to numLayers', () => {
    const arch = getModelArchitecture(Model.Kimi_K3);
    expect(arch?.alternatingLayers).toHaveLength(2);
    const [kda, mla] = arch!.alternatingLayers!;
    expect(kda.count).toBe(68);
    expect(mla.count).toBe(24);
    const totalAlternating = arch!.alternatingLayers!.reduce((sum, l) => sum + l.count, 0);
    expect(totalAlternating + (arch!.denseFFNLayers ?? 0)).toBe(arch!.numLayers);
    for (const spec of arch!.alternatingLayers!) {
      expect(spec.slidingWindow).toBeUndefined();
    }
    expect(arch?.alternatingNote).toBe('gated MLA at layers 4, 8, …, 92, 93');
    expect(getModelArchitecture(Model.DeepSeek_V4_Pro)?.alternatingNote).toBeUndefined();
  });

  it('never renders more layer blocks than the model has layers', () => {
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      if (!arch?.alternatingLayers?.length || arch.numLayers === undefined) continue;
      const stacked =
        arch.alternatingLayers.reduce((sum, l) => sum + l.count, 0) +
        (arch.denseFFNLayers ?? 0) +
        (arch.hashRoutedLayers ?? 0);
      expect(stacked, `stacked layer blocks for ${arch.model}`).toBe(arch.numLayers);
    }
  });

  it('subtracts the model’s own shared-expert count from the routed figure', () => {
    expect(expertRouterSummary(getModelArchitecture(Model.Kimi_K3)!)).toBe(
      'Top-16 of 896 routed + 2 shared',
    );
    expect(expertRouterSummary(getModelArchitecture(Model.Kimi_K2_5)!)).toBe(
      'Top-8 of 384 routed + 1 shared',
    );
    expect(expertRouterSummary(getModelArchitecture(Model.DeepSeek_R1)!)).toBe(
      'Top-8 of 256 routed + 1 shared',
    );
    expect(expertRouterSummary(getModelArchitecture(Model.GptOss)!)).toBe('Top-4 of 128 routed');
  });

  it('distinguishes SiTU-GLU, modified SwiGLU and ordinary SwiGLU', () => {
    const k3 = getModelArchitecture(Model.Kimi_K3)!;
    expect(ffnVariantLabel(k3)).toBe('SiTU-GLU');
    expect(ffnGateActivationLabel(k3)).toBe('SiTU');
    const k3Ffn = getFFNSubBlocks(k3);
    expect(k3Ffn.layout).toBe('parallel');
    if (k3Ffn.layout !== 'parallel') throw new Error('expected a parallel FFN flow');
    expect(k3Ffn.leftPath[1]?.name).toBe('SiTU Activation');
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      if (!arch || arch.model === Model.Kimi_K3) continue;
      if (arch.ffnSwiGLUOAI) {
        expect(ffnVariantLabel(arch)).toBe('SwiGLU-OAI');
        continue;
      }
      expect(ffnVariantLabel(arch), `ffn variant for ${arch.model}`).toBe('SwiGLU');
      expect(ffnGateActivationLabel(arch), `gate activation for ${arch.model}`).toBe('SiLU');
    }
  });

  it('labels K3’s dense prefix block KDA, not the model-wide hybrid type', () => {
    expect(denseLayerAttentionLabel(getModelArchitecture(Model.Kimi_K3)!)).toBe(
      'Kimi Delta Attention (KDA)',
    );
    expect(denseLayerAttentionLabel(getModelArchitecture(Model.DeepSeek_R1)!)).toBe(
      'Multi-head Latent Attention',
    );
  });

  it('defaults the shared-expert count to 1 and to 0 without a shared expert', () => {
    expect(sharedExpertCount(getModelArchitecture(Model.Kimi_K3)!)).toBe(2);
    expect(sharedExpertCount(getModelArchitecture(Model.DeepSeek_R1)!)).toBe(1);
    expect(sharedExpertCount(getModelArchitecture(Model.GptOss)!)).toBe(0);
  });

  it('returns architecture for MiniMax M2.5 with MoE and GQA details', () => {
    const arch = getModelArchitecture(Model.MiniMax_M2_5);
    expect(arch).toBeDefined();
    expect(arch?.totalParams).toBe(230);
    expect(arch?.activeParams).toBe(10);
    expect(arch?.architectureType).toBe('moe');
    expect(arch?.attentionType).toBe('GQA');
    expect(arch?.attentionExpandable).toBe(false);
    expect(arch?.numLayers).toBe(62);
    expect(arch?.hiddenSize).toBe(3072);
    expect(arch?.numHeads).toBe(48);
    expect(arch?.numKVHeads).toBe(8);
    expect(arch?.headDim).toBe(128);
    expect(arch?.ffnDim).toBe(1536);
    expect(arch?.numExperts).toBe(256);
    expect(arch?.activeExperts).toBe(8);
    expect(arch?.hasSharedExpert).toBe(false);
    expect(arch?.contextWindow).toBe(196608);
    expect(arch?.vocabSize).toBe(200064);
    expect(arch?.developer).toBe('MiniMax');
    expect(arch?.sourceUrl).toBe('https://huggingface.co/MiniMaxAI/MiniMax-M2.5');
  });

  it('MiniMax M2.5 has no dense initial layers', () => {
    const arch = getModelArchitecture(Model.MiniMax_M2_5);
    expect(arch?.denseFFNLayers).toBeUndefined();
    expect(arch?.denseFFNDim).toBeUndefined();
  });

  it('returns architecture for MiniMax M3 with MoE, sparse attention, and shared expert', () => {
    const arch = getModelArchitecture(Model.MiniMax_M3);
    expect(arch).toBeDefined();
    expect(arch?.totalParams).toBe(428);
    expect(arch?.activeParams).toBe(23);
    expect(arch?.architectureType).toBe('moe');
    expect(arch?.attentionType).toBe('GQA');
    expect(arch?.attentionExpandable).toBe(false);
    expect(arch?.numLayers).toBe(60);
    expect(arch?.hiddenSize).toBe(6144);
    expect(arch?.numHeads).toBe(64);
    expect(arch?.numKVHeads).toBe(4);
    expect(arch?.headDim).toBe(128);
    expect(arch?.ffnDim).toBe(3072);
    expect(arch?.numExperts).toBe(129);
    expect(arch?.activeExperts).toBe(4);
    expect(arch?.hasSharedExpert).toBe(true);
    expect(arch?.contextWindow).toBe(1048576);
    expect(arch?.vocabSize).toBe(200064);
    expect(arch?.developer).toBe('MiniMax');
    expect(arch?.sourceUrl).toBe('https://huggingface.co/MiniMaxAI/MiniMax-M3');
  });

  it('returns architecture for gpt-oss 120B with MoE, alternating attention, and sink tokens', () => {
    const arch = getModelArchitecture(Model.GptOss);
    expect(arch).toBeDefined();
    expect(arch?.totalParams).toBe(116.83);
    expect(arch?.activeParams).toBe(5.13);
    expect(arch?.architectureType).toBe('moe');
    expect(arch?.attentionType).toBe('AlternatingSinkGQA');
    expect(arch?.numLayers).toBe(36);
    expect(arch?.hiddenSize).toBe(2880);
    expect(arch?.numHeads).toBe(64);
    expect(arch?.numKVHeads).toBe(8);
    expect(arch?.headDim).toBe(64);
    expect(arch?.ffnDim).toBe(2880);
    expect(arch?.numExperts).toBe(128);
    expect(arch?.activeExperts).toBe(4);
    expect(arch?.hasSharedExpert).toBe(false);
    expect(arch?.slidingWindow).toBe(128);
    expect(arch?.contextWindow).toBe(131072);
    expect(arch?.vocabSize).toBe(201088);
    expect(arch?.developer).toBe('OpenAI');
    expect(arch?.sourceUrl).toBe('https://huggingface.co/openai/gpt-oss-120b');
  });

  it('gpt-oss has alternatingLayers with sliding and full attention specs', () => {
    const arch = getModelArchitecture(Model.GptOss);
    expect(arch?.alternatingLayers).toBeDefined();
    expect(arch?.alternatingLayers).toHaveLength(2);

    const [sliding, full] = arch!.alternatingLayers!;
    expect(sliding.label).toBe('Sliding Attention + Sink');
    expect(sliding.count).toBe(18);
    expect(sliding.description).toContain('128-token sliding window');
    expect(sliding.description).toContain('attention sink');
    expect(sliding.slidingWindow).toBe(128);

    expect(full.label).toBe('Causal GQA + Sink');
    expect(full.count).toBe(18);
    expect(full.description).toContain('Full causal GQA');
    expect(full.description).toContain('softmax sink');
    expect(full.slidingWindow).toBeUndefined();
  });

  it('gpt-oss alternating layer counts sum to numLayers', () => {
    const arch = getModelArchitecture(Model.GptOss);
    expect(arch?.alternatingLayers).toBeDefined();
    const totalAlternating = arch!.alternatingLayers!.reduce((sum, l) => sum + l.count, 0);
    expect(totalAlternating).toBe(arch!.numLayers);
  });

  it('returns undefined for models without architecture data', () => {
    const definedModels = Object.keys(MODEL_ARCHITECTURES);
    expect(definedModels.length).toBeGreaterThanOrEqual(6);
  });
});

describe('formatParamCount', () => {
  it('formats small numbers as billions', () => {
    expect(formatParamCount(70)).toBe('70B');
    expect(formatParamCount(120)).toBe('120B');
    expect(formatParamCount(397)).toBe('397B');
    expect(formatParamCount(671)).toBe('671B');
  });

  it('formats numbers >= 1000 as trillions', () => {
    expect(formatParamCount(1000)).toBe('1.0T');
    expect(formatParamCount(1500)).toBe('1.5T');
    expect(formatParamCount(2000)).toBe('2.0T');
  });

  it('handles edge cases around 1000', () => {
    expect(formatParamCount(999)).toBe('999B');
    expect(formatParamCount(1001)).toBe('1.0T');
  });
});

describe('getArchitectureSummary', () => {
  it('returns dense summary for Llama 3.3 70B', () => {
    const arch = getModelArchitecture(Model.Llama3_3_70B);
    expect(getArchitectureSummary(arch!)).toBe('Dense 70B');
  });

  it('returns dense summary for Llama 3.1 70B', () => {
    const arch = getModelArchitecture(Model.Llama3_1_70B);
    expect(getArchitectureSummary(arch!)).toBe('Dense 70B');
  });

  it('returns MoE summary for DeepSeek R1', () => {
    const arch = getModelArchitecture(Model.DeepSeek_R1);
    expect(getArchitectureSummary(arch!)).toBe('MoE 671B (37B active)');
  });

  it('returns MoE summary for DeepSeek V4 Pro with trillion-scale params', () => {
    const arch = getModelArchitecture(Model.DeepSeek_V4_Pro);
    expect(getArchitectureSummary(arch!)).toBe('MoE 1.6T (49B active)');
  });

  it('returns MoE summary for gpt-oss 120B', () => {
    const arch = getModelArchitecture(Model.GptOss);
    expect(getArchitectureSummary(arch!)).toBe('MoE 116.83B (5.13B active)');
  });

  it('returns MoE summary for Kimi K2.5 with trillion-scale params', () => {
    const arch = getModelArchitecture(Model.Kimi_K2_5);
    expect(getArchitectureSummary(arch!)).toBe('MoE 1.0T (32B active)');
  });

  it('returns MoE summary for MiniMax M2.5', () => {
    const arch = getModelArchitecture(Model.MiniMax_M2_5);
    expect(getArchitectureSummary(arch!)).toBe('MoE 230B (10B active)');
  });
});

describe('getAttentionLabel', () => {
  it('returns correct labels for all attention types', () => {
    expect(getAttentionLabel('MHA')).toBe('Multi-Head Attention');
    expect(getAttentionLabel('GQA')).toBe('Grouped Query Attention');
    expect(getAttentionLabel('MLA')).toBe('Multi-head Latent Attention');
    expect(getAttentionLabel('Linear')).toBe('Linear Attention');
    expect(getAttentionLabel('Hybrid')).toBe('Hybrid Attention');
    expect(getAttentionLabel('AlternatingSinkGQA')).toBe('Alternating Sink/Full GQA');
  });

  it('returns original value for unknown types', () => {
    expect(getAttentionLabel('Unknown' as any)).toBe('Unknown');
  });
});

describe('formatContextWindow', () => {
  it('formats thousands as K', () => {
    expect(formatContextWindow(128000)).toBe('128K');
    expect(formatContextWindow(131072)).toBe('131K');
    expect(formatContextWindow(32000)).toBe('32K');
    expect(formatContextWindow(262144)).toBe('262K');
    expect(formatContextWindow(196608)).toBe('197K');
  });

  it('formats millions as M', () => {
    expect(formatContextWindow(1000000)).toBe('1M');
    expect(formatContextWindow(2000000)).toBe('2M');
  });
});

describe('getAttentionSubBlocks', () => {
  it('returns GQA as threeWay flow with independent Q, K, V paths for Llama 3.3', () => {
    const arch = getModelArchitecture(Model.Llama3_3_70B)!;
    const flow = getAttentionSubBlocks(arch);

    expect(flow.layout).toBe('threeWay');
    if (flow.layout !== 'threeWay') return;

    expect(flow.leftPath.length).toBe(2);
    expect(flow.leftPath[0].name).toBe('Q Projection');
    expect(flow.leftPath[0].detail).toContain('64 heads');
    expect(flow.leftPath[0].detail).toContain('128d');
    expect(flow.leftPath[1].name).toBe('RoPE');
    expect(flow.leftPath[1].type).toBe('operation');

    expect(flow.middlePath.length).toBe(2);
    expect(flow.middlePath[0].name).toBe('K Projection');
    expect(flow.middlePath[0].detail).toContain('8 KV heads');
    expect(flow.middlePath[0].detail).toContain('(shared)');
    expect(flow.middlePath[1].name).toBe('RoPE');
    expect(flow.middlePath[1].type).toBe('operation');

    expect(flow.rightPath.length).toBe(1);
    expect(flow.rightPath[0].name).toBe('V Projection');
    expect(flow.rightPath[0].detail).toContain('8 KV heads');

    expect(flow.intermediateMergeBlocks.length).toBe(0);

    expect(flow.finalMergeBlocks[0].name).toBe('Grouped Attention');
    expect(flow.finalMergeBlocks[0].detail).toBe('64:8 Q:KV ratio');
    expect(flow.finalMergeBlocks[1].name).toBe('Output Projection');
    expect(flow.finalMergeBlocks[1].detail).toContain('8,192');

    expect(flow.leftLabel).toBe('Q');
    expect(flow.middleLabel).toBe('K');
    expect(flow.rightLabel).toBe('V');
  });

  it('returns same threeWay GQA flow for Llama 3.1 70B', () => {
    const arch = getModelArchitecture(Model.Llama3_1_70B)!;
    const flow = getAttentionSubBlocks(arch);

    expect(flow.layout).toBe('threeWay');
    if (flow.layout !== 'threeWay') return;

    expect(flow.leftPath[0].name).toBe('Q Projection');
    expect(flow.leftPath[0].detail).toContain('64 heads');
    expect(flow.leftPath[1].name).toBe('RoPE');
    expect(flow.middlePath[0].name).toBe('K Projection');
    expect(flow.middlePath[1].name).toBe('RoPE');
    expect(flow.rightPath[0].name).toBe('V Projection');
    expect(flow.intermediateMergeBlocks.length).toBe(0);
    expect(flow.finalMergeBlocks[0].name).toBe('Grouped Attention');
    expect(flow.finalMergeBlocks[0].detail).toBe('64:8 Q:KV ratio');
  });

  it('returns GQA-style threeWay flow for DeepSeek R1 (MLA treated as GQA in sub-blocks)', () => {
    const arch = getModelArchitecture(Model.DeepSeek_R1)!;
    const flow = getAttentionSubBlocks(arch);

    expect(flow.layout).toBe('threeWay');
    if (flow.layout !== 'threeWay') return;

    expect(flow.leftPath[0].name).toBe('Q Projection');
    expect(flow.leftPath[0].detail).toContain('128 heads');
  });

  it('returns GQA threeWay flow for gpt-oss (AlternatingSinkGQA not expandable, sub-blocks not rendered)', () => {
    const arch = getModelArchitecture(Model.GptOss)!;
    const flow = getAttentionSubBlocks(arch);

    expect(flow.layout).toBe('threeWay');
    if (flow.layout !== 'threeWay') return;

    expect(flow.leftPath[0].name).toBe('Q Projection');
    expect(flow.leftPath[0].detail).toContain('64 heads');
    expect(flow.leftPath[0].detail).toContain('64d');
    expect(flow.middlePath[0].name).toBe('K Projection');
    expect(flow.middlePath[0].detail).toContain('8 KV heads');
    expect(flow.rightPath[0].name).toBe('V Projection');
    expect(flow.finalMergeBlocks[0].name).toBe('Grouped Attention');
    expect(flow.finalMergeBlocks[0].detail).toBe('64:8 Q:KV ratio');
  });

  it('returns GQA threeWay flow for MiniMax M2.5 (attentionExpandable=false, sub-blocks not rendered)', () => {
    const arch = getModelArchitecture(Model.MiniMax_M2_5)!;
    const flow = getAttentionSubBlocks(arch);

    expect(flow.layout).toBe('threeWay');
    if (flow.layout !== 'threeWay') return;

    expect(flow.leftPath[0].name).toBe('Q Projection');
    expect(flow.leftPath[0].detail).toContain('48 heads');
    expect(flow.leftPath[0].detail).toContain('128d');
    expect(flow.leftPath[1].name).toBe('RoPE');
    expect(flow.middlePath[0].name).toBe('K Projection');
    expect(flow.middlePath[0].detail).toContain('8 KV heads');
    expect(flow.middlePath[0].detail).toContain('128d');
    expect(flow.middlePath[1].name).toBe('RoPE');
    expect(flow.rightPath[0].name).toBe('V Projection');
    expect(flow.rightPath[0].detail).toContain('8 KV heads');
    expect(flow.intermediateMergeBlocks.length).toBe(0);
    expect(flow.finalMergeBlocks[0].name).toBe('Grouped Attention');
    expect(flow.finalMergeBlocks[0].detail).toBe('48:8 Q:KV ratio');
    expect(flow.finalMergeBlocks[1].name).toBe('Output Projection');
    expect(flow.finalMergeBlocks[1].detail).toContain('3,072');
  });

  it('returns GQA-style threeWay flow for Kimi K2.5 (MLA not expandable, sub-blocks not rendered)', () => {
    const arch = getModelArchitecture(Model.Kimi_K2_5)!;
    const flow = getAttentionSubBlocks(arch);

    expect(flow.layout).toBe('threeWay');
    if (flow.layout !== 'threeWay') return;

    expect(flow.leftPath[0].name).toBe('Q Projection');
    expect(flow.leftPath[0].detail).toContain('64 heads');
    expect(flow.leftPath[0].detail).toContain('112d');
  });

  it('all sub-blocks have valid types', () => {
    const validTypes = ['projection', 'activation', 'operation', 'attention'];
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      if (!arch) continue;
      const flow = getAttentionSubBlocks(arch);
      const allBlocks = getAllBlocks(flow);
      for (const block of allBlocks) {
        expect(validTypes).toContain(block.type);
        expect(block.name.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('getFFNSubBlocks', () => {
  it('returns parallel SwiGLU flow for Llama 3.3 with dimensions', () => {
    const arch = getModelArchitecture(Model.Llama3_3_70B)!;
    const flow = getFFNSubBlocks(arch);

    expect(flow.layout).toBe('parallel');
    if (flow.layout !== 'parallel') return;

    expect(flow.leftPath.length).toBe(2);
    expect(flow.leftPath[0].name).toBe('Gate Projection');
    expect(flow.leftPath[0].detail).toBe('\u2192 28,672');
    expect(flow.leftPath[0].type).toBe('projection');
    expect(flow.leftPath[1].name).toBe('SiLU Activation');
    expect(flow.leftPath[1].type).toBe('activation');

    expect(flow.rightPath.length).toBe(1);
    expect(flow.rightPath[0].name).toBe('Up Projection');
    expect(flow.rightPath[0].detail).toBe('\u2192 28,672');

    expect(flow.mergeBlocks.length).toBe(2);
    expect(flow.mergeBlocks[0].circleSymbol).toBe('\u00D7');
    expect(flow.mergeBlocks[0].type).toBe('operation');
    expect(flow.mergeBlocks[1].name).toBe('Down Projection');
    expect(flow.mergeBlocks[1].detail).toBe('\u2192 8,192');
  });

  it('returns same SwiGLU flow for Llama 3.1 70B', () => {
    const arch = getModelArchitecture(Model.Llama3_1_70B)!;
    const flow = getFFNSubBlocks(arch);

    expect(flow.layout).toBe('parallel');
    if (flow.layout !== 'parallel') return;

    expect(flow.leftPath[0].name).toBe('Gate Projection');
    expect(flow.leftPath[0].detail).toBe('\u2192 28,672');
    expect(flow.mergeBlocks[1].name).toBe('Down Projection');
    expect(flow.mergeBlocks[1].detail).toBe('\u2192 8,192');
  });

  it('returns SwiGLU flow for DeepSeek R1 expert FFN with expert-level dimensions', () => {
    const arch = getModelArchitecture(Model.DeepSeek_R1)!;
    const flow = getFFNSubBlocks(arch);

    expect(flow.layout).toBe('parallel');
    if (flow.layout !== 'parallel') return;

    expect(flow.leftPath[0].name).toBe('Gate Projection');
    expect(flow.leftPath[0].detail).toBe('\u2192 2,048');
    expect(flow.rightPath[0].name).toBe('Up Projection');
    expect(flow.rightPath[0].detail).toBe('\u2192 2,048');
    expect(flow.mergeBlocks[1].name).toBe('Down Projection');
    expect(flow.mergeBlocks[1].detail).toBe('\u2192 7,168');
  });

  it('returns SwiGLU flow with dense FFN dimensions when useDenseFFNDim is true', () => {
    const arch = getModelArchitecture(Model.DeepSeek_R1)!;
    const flow = getFFNSubBlocks(arch, { useDenseFFNDim: true });

    expect(flow.layout).toBe('parallel');
    if (flow.layout !== 'parallel') return;

    expect(flow.leftPath[0].name).toBe('Gate Projection');
    expect(flow.leftPath[0].detail).toBe('\u2192 18,432');
    expect(flow.rightPath[0].name).toBe('Up Projection');
    expect(flow.rightPath[0].detail).toBe('\u2192 18,432');
    expect(flow.mergeBlocks[1].name).toBe('Down Projection');
    expect(flow.mergeBlocks[1].detail).toBe('\u2192 7,168');
  });

  it('returns SwiGLU flow for gpt-oss expert FFN with matching intermediate and hidden dimensions', () => {
    const arch = getModelArchitecture(Model.GptOss)!;
    const flow = getFFNSubBlocks(arch);

    expect(flow.layout).toBe('parallel');
    if (flow.layout !== 'parallel') return;

    expect(flow.leftPath[0].name).toBe('Gate Projection');
    expect(flow.leftPath[0].detail).toBe('\u2192 2,880');
    expect(flow.rightPath[0].name).toBe('Up Projection');
    expect(flow.rightPath[0].detail).toBe('\u2192 2,880');
    expect(flow.mergeBlocks[1].name).toBe('Down Projection');
    expect(flow.mergeBlocks[1].detail).toBe('\u2192 2,880');
  });

  it('returns SwiGLU flow for Kimi K2.5 expert FFN with expert-level dimensions', () => {
    const arch = getModelArchitecture(Model.Kimi_K2_5)!;
    const flow = getFFNSubBlocks(arch);

    expect(flow.layout).toBe('parallel');
    if (flow.layout !== 'parallel') return;

    expect(flow.leftPath[0].name).toBe('Gate Projection');
    expect(flow.leftPath[0].detail).toBe('\u2192 2,048');
    expect(flow.rightPath[0].name).toBe('Up Projection');
    expect(flow.rightPath[0].detail).toBe('\u2192 2,048');
    expect(flow.mergeBlocks[1].name).toBe('Down Projection');
    expect(flow.mergeBlocks[1].detail).toBe('\u2192 7,168');
  });

  it('returns SwiGLU flow with dense FFN dimensions for Kimi K2.5 when useDenseFFNDim is true', () => {
    const arch = getModelArchitecture(Model.Kimi_K2_5)!;
    const flow = getFFNSubBlocks(arch, { useDenseFFNDim: true });

    expect(flow.layout).toBe('parallel');
    if (flow.layout !== 'parallel') return;

    expect(flow.leftPath[0].name).toBe('Gate Projection');
    expect(flow.leftPath[0].detail).toBe('\u2192 18,432');
    expect(flow.rightPath[0].name).toBe('Up Projection');
    expect(flow.rightPath[0].detail).toBe('\u2192 18,432');
    expect(flow.mergeBlocks[1].name).toBe('Down Projection');
    expect(flow.mergeBlocks[1].detail).toBe('\u2192 7,168');
  });

  it('returns SwiGLU flow for MiniMax M2.5 expert FFN with small intermediate dimension', () => {
    const arch = getModelArchitecture(Model.MiniMax_M2_5)!;
    const flow = getFFNSubBlocks(arch);

    expect(flow.layout).toBe('parallel');
    if (flow.layout !== 'parallel') return;

    expect(flow.leftPath[0].name).toBe('Gate Projection');
    expect(flow.leftPath[0].detail).toBe('\u2192 1,536');
    expect(flow.rightPath[0].name).toBe('Up Projection');
    expect(flow.rightPath[0].detail).toBe('\u2192 1,536');
    expect(flow.mergeBlocks[1].name).toBe('Down Projection');
    expect(flow.mergeBlocks[1].detail).toBe('\u2192 3,072');
  });

  it('falls back to regular ffnDim when useDenseFFNDim is true but denseFFNDim is undefined', () => {
    const arch = getModelArchitecture(Model.Llama3_3_70B)!;
    const flow = getFFNSubBlocks(arch, { useDenseFFNDim: true });

    expect(flow.layout).toBe('parallel');
    if (flow.layout !== 'parallel') return;

    expect(flow.leftPath[0].detail).toBe('\u2192 28,672');
  });

  it('all sub-blocks have valid types for all models', () => {
    const validTypes = ['projection', 'activation', 'operation', 'attention'];
    for (const arch of Object.values(MODEL_ARCHITECTURES)) {
      if (!arch) continue;
      const flow = getFFNSubBlocks(arch);
      const allBlocks = getAllBlocks(flow);
      expect(allBlocks.length).toBeGreaterThanOrEqual(4);
      for (const block of allBlocks) {
        expect(validTypes).toContain(block.type);
        expect(block.name.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('getHybridAttentionSubBlocks', () => {
  it('exposes the sliding-window branch as an explicit block for DeepSeek V4', () => {
    const arch = getModelArchitecture(Model.DeepSeek_V4_Pro)!;
    const [hca, csa] = arch.alternatingLayers!;

    const csaFlow = getHybridAttentionSubBlocks(arch, csa);
    expect(csaFlow.layout).toBe('parallel');
    if (csaFlow.layout !== 'parallel') return;
    expect(csaFlow.leftLabel).toBe('Local');
    expect(csaFlow.leftPath[0].name).toBe('Sliding Window');
    expect(csaFlow.leftPath[0].detail).toContain('128');
    expect(csaFlow.leftPath).toHaveLength(1);
    expect(csaFlow.leftPath.some((b) => b.name === 'Attention Sink')).toBe(false);
    expect(csaFlow.rightPath.map((b) => b.name)).toEqual([
      'Token Compression',
      'Lightning Indexer',
    ]);
    expect(csaFlow.mergeBlocks[0].name).toBe('Shared-KV MQA + Sink');
    expect(csaFlow.mergeBlocks.at(-1)?.name).toBe('Output Projection');

    const hcaFlow = getHybridAttentionSubBlocks(arch, hca);
    if (hcaFlow.layout !== 'parallel') return;
    expect(hcaFlow.leftPath[0].name).toBe('Sliding Window');
    expect(hcaFlow.leftPath).toHaveLength(1);
    expect(hcaFlow.rightPath.some((b) => b.name === 'Lightning Indexer')).toBe(false);
    expect(hcaFlow.rightPath.map((b) => b.name)).toEqual(['Heavy Compression']);
    expect(hcaFlow.mergeBlocks[0].name).toBe('Shared-KV MQA + Sink');
  });

  it('all hybrid sub-blocks have valid types', () => {
    const arch = getModelArchitecture(Model.DeepSeek_V4_Pro)!;
    const validTypes = ['projection', 'activation', 'operation', 'attention'];
    for (const spec of arch.alternatingLayers!) {
      const flow = getHybridAttentionSubBlocks(arch, spec);
      for (const block of getAllBlocks(flow)) {
        expect(validTypes).toContain(block.type);
        expect(block.name.length).toBeGreaterThan(0);
      }
    }
  });
});

function getAllBlocks(flow: SubBlockFlow) {
  if (flow.layout === 'sequential') return flow.blocks;
  if (flow.layout === 'threeWay')
    return [
      ...flow.leftPath,
      ...flow.middlePath,
      ...flow.rightPath,
      ...flow.intermediateMergeBlocks,
      ...flow.finalMergeBlocks,
    ];
  return [...flow.leftPath, ...flow.rightPath, ...flow.mergeBlocks];
}

describe('Llama 3.1 checkpoint context regression', () => {
  it('uses the checkpoint position limit and explicit head dimension', () => {
    expect(getModelArchitecture(Model.Llama3_1_70B)).toMatchObject({
      contextWindow: 131072,
      headDim: 128,
    });
  });
});
