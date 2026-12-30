import { describe, it, expect } from 'bun:test';

import {
  getModelAndScenario,
  getModelAndScenarioFromArtifact,
  getModelDefaultPrecisions,
  getModelLabel,
  getOpenRouterModelId,
  MODEL_OPTIONS,
  SCENARIO_OPTIONS,
  getModelExclusion,
  getScenarioDefaultExclusionGroup,
  getScenarioExclusion,
  getScenarioExclusionFamilies,
  getScenarioExclusionPolicy,
  getScenarioLabel,
  getPrecisionLabel,
  getEvalBenchmarkLabel,
  isModelDeprecated,
  isModelMaintenance,
  isModelDefault,
  isScenarioDeprecated,
  isScenarioDeprecatedForModel,
  isScenarioHiddenForModel,
  getScenarioCategoryForModel,
  isBestPerSkuDefaultOff,
  showsTcoBasisSelector,
  Model,
  Scenario,
  Precision,
  EvalBenchmark,
} from '@/lib/catalog/data-mappings';

it('defaults Qwen3.8 Flash Next to FP4 and FP8 on AgentX', () => {
  expect(getModelDefaultPrecisions(Model.Qwen3_8_Flash_Next, Scenario.AgenticTraces)).toEqual([
    Precision.FP4,
    Precision.FP8,
  ]);
});

describe('model selector ordering', () => {
  it('puts Amazon Ergo, DeepSeek V4.1 Flash and Kimi K3.1 Pro first, with GLM-5.4 after the other GLM models', () => {
    expect(MODEL_OPTIONS.filter(isModelDefault)).toEqual([
      Model.Ergo,
      Model.DeepSeek_V4_1_Flash,
      Model.Kimi_K3_1_Pro,
      Model.GLM_5_2,
      Model.GLM_5_3_Flash,
      Model.GLM_5_4,
      Model.MiniMax_M3_1_Flash,
      Model.MiniMax_M4,
      Model.Muse_Spark_Open,
      Model.Qwen3_8_Flash_Next,
    ]);
  });

  it('keeps non-default models in their existing order and excludes hidden models', () => {
    expect(MODEL_OPTIONS.filter((model) => !isModelDefault(model))).toEqual([
      Model.DeepSeek_V4_Pro,
      Model.Kimi_K3,
      Model.Kimi_K2_5,
      Model.MiniMax_M3,
      Model.DeepSeek_R1,
      Model.GLM_5,
      Model.Qwen3_5,
      Model.Qwen3_8_27B,
      Model.Qwen3_8_27B_Eager,
      Model.GptOss,
      Model.MiniMax_M2_5,
      Model.Llama3_3_70B,
    ]);
    expect(new Set(MODEL_OPTIONS).size).toBe(MODEL_OPTIONS.length);
    expect(MODEL_OPTIONS).not.toContain(Model.Llama3_1_70B);
  });
});

describe('getModelAndScenario', () => {
  it('recognizes the GLM Flash fixed-sequence overlay without using the non-Flash bucket', () => {
    expect(getModelAndScenario('bmk_glm5.3flash_8k1k_fp8_sglang')).toEqual({
      model: Model.GLM_5_3_Flash,
      sequence: Scenario.EightK_OneK,
    });
  });

  it.each(['fp8', 'fp4', 'nvfp4'])(
    'keeps Flash %s artifacts out of the older GLM buckets',
    (precision) => {
      expect(getModelAndScenario(`bmk_glm5.3flash_agentic_${precision}_sglang`)).toEqual({
        model: Model.GLM_5_3_Flash,
        sequence: Scenario.AgenticTraces,
      });
    },
  );

  it('parses artifact name with 70b model and 1k1k sequence', () => {
    const result = getModelAndScenario('results_70b_1k1k_fp8');
    expect(result).toEqual({ model: Model.Llama3_3_70B, sequence: Scenario.OneK_OneK });
  });

  it('parses artifact name with 70b model and 1k8k sequence', () => {
    const result = getModelAndScenario('results_70b_1k8k');
    expect(result).toEqual({ model: Model.Llama3_3_70B, sequence: Scenario.OneK_EightK });
  });

  it('parses artifact name with 70b model and 8k1k sequence', () => {
    const result = getModelAndScenario('results_70b_8k1k');
    expect(result).toEqual({ model: Model.Llama3_3_70B, sequence: Scenario.EightK_OneK });
  });

  it('parses artifact name with dsr1 model prefix', () => {
    const result = getModelAndScenario('results_dsr1_1k1k');
    expect(result).toEqual({ model: Model.DeepSeek_R1, sequence: Scenario.OneK_OneK });
  });

  it('parses artifact name with gptoss model prefix', () => {
    const result = getModelAndScenario('results_gptoss_1k8k');
    expect(result).toEqual({ model: Model.GptOss, sequence: Scenario.OneK_EightK });
  });

  it('parses an ingest prefix alias as the model its bucket belongs to', () => {
    expect(getModelAndScenario('results_kimik2.7_8k1k')).toEqual({
      model: Model.Kimi_K2_5,
      sequence: Scenario.EightK_OneK,
    });
    expect(
      getModelAndScenarioFromArtifact({ infmax_model_prefix: 'dsv4pro', isl: 8192, osl: 1024 }),
    ).toEqual({ model: Model.DeepSeek_V4_Pro, sequence: Scenario.EightK_OneK });
  });

  it('parses artifact name with qwen3.5 model prefix', () => {
    const result = getModelAndScenario('results_qwen3.5_8k1k');
    expect(result).toEqual({ model: Model.Qwen3_5, sequence: Scenario.EightK_OneK });
  });

  it('parses artifact name with kimik2.5 model prefix', () => {
    const result = getModelAndScenario('results_kimik2.5_1k1k');
    expect(result).toEqual({ model: Model.Kimi_K2_5, sequence: Scenario.OneK_OneK });
  });

  it('maps ergo AgentX artifacts to Amazon Ergo', () => {
    expect(
      getModelAndScenario(
        'bmk_agentic_ergo_tp8_conc256_kvnone_spec-mtp_fp4_vllm_tp8-pp1-dcp1-pcp1-ep8-dpafalse_disagg-false_spec-mtp_conc-9d8e3e253bd339bfd9c0',
      ),
    ).toEqual({ model: Model.Ergo, sequence: Scenario.AgenticTraces });
  });

  it('keeps kimik3.1 artifacts out of the kimik3 bucket', () => {
    expect(
      getModelAndScenario(
        'bmk_agentic_kimik3.1_tp8_conc16_kvdram-hicache_spec-draft_model_fp4_sglang',
      ),
    ).toEqual({ model: Model.Kimi_K3_1_Pro, sequence: Scenario.AgenticTraces });
    expect(getModelAndScenario('bmk_agentic_kimik3_tp8_conc16_fp4_vllm')).toEqual({
      model: Model.Kimi_K3,
      sequence: Scenario.AgenticTraces,
    });
  });

  it('prefers the specific glm5.2 prefix over the glm5 family prefix', () => {
    const result = getModelAndScenario('results_glm5.2_1k1k');
    expect(result).toEqual({ model: Model.GLM_5_2, sequence: Scenario.OneK_OneK });
  });

  it.each(['glm5.2', 'glm5.3'])('recognizes the %s alias in unofficial artifacts', (prefix) => {
    expect(getModelAndScenario(`results_${prefix}_1k1k`)).toEqual({
      model: Model.GLM_5_2,
      sequence: Scenario.OneK_OneK,
    });
    expect(
      getModelAndScenarioFromArtifact({ infmax_model_prefix: prefix, isl: 1024, osl: 1024 }),
    ).toEqual({ model: Model.GLM_5_2, sequence: Scenario.OneK_OneK });
  });

  it('returns undefined for unrecognized model prefix', () => {
    expect(getModelAndScenario('results_unknown_1k1k')).toBeUndefined();
  });

  it('returns undefined for recognized model but no sequence', () => {
    expect(getModelAndScenario('results_70b_nosequence')).toBeUndefined();
  });

  it('returns undefined for recognized sequence but no model', () => {
    expect(getModelAndScenario('results_1k1k')).toBeUndefined();
  });

  it('returns undefined for empty string', () => {
    expect(getModelAndScenario('')).toBeUndefined();
  });

  it('returns undefined for completely unrelated string', () => {
    expect(getModelAndScenario('foo_bar_baz')).toBeUndefined();
  });
});

describe('getModelAndScenarioFromArtifact', () => {
  it('parses structured artifact with dsr1 prefix and 1k/1k ISL/OSL', () => {
    const result = getModelAndScenarioFromArtifact({
      infmax_model_prefix: 'dsr1',
      isl: 1024,
      osl: 1024,
    });
    expect(result).toEqual({ model: Model.DeepSeek_R1, sequence: Scenario.OneK_OneK });
  });

  it('parses structured artifact with 70b prefix and 1k/8k ISL/OSL', () => {
    const result = getModelAndScenarioFromArtifact({
      infmax_model_prefix: '70b',
      isl: 1024,
      osl: 8192,
    });
    expect(result).toEqual({ model: Model.Llama3_3_70B, sequence: Scenario.OneK_EightK });
  });

  it('parses structured artifact with gptoss prefix and 8k/1k ISL/OSL', () => {
    const result = getModelAndScenarioFromArtifact({
      infmax_model_prefix: 'gptoss',
      isl: 8192,
      osl: 1024,
    });
    expect(result).toEqual({ model: Model.GptOss, sequence: Scenario.EightK_OneK });
  });

  it('parses structured artifact with qwen3.5 prefix', () => {
    const result = getModelAndScenarioFromArtifact({
      infmax_model_prefix: 'qwen3.5',
      isl: 1024,
      osl: 1024,
    });
    expect(result).toEqual({ model: Model.Qwen3_5, sequence: Scenario.OneK_OneK });
  });

  it('parses structured artifact with kimik2.5 prefix', () => {
    const result = getModelAndScenarioFromArtifact({
      infmax_model_prefix: 'kimik2.5',
      isl: 8192,
      osl: 1024,
    });
    expect(result).toEqual({ model: Model.Kimi_K2_5, sequence: Scenario.EightK_OneK });
  });

  it('returns undefined for unknown model prefix', () => {
    const result = getModelAndScenarioFromArtifact({
      infmax_model_prefix: 'unknown',
      isl: 1024,
      osl: 1024,
    });
    expect(result).toBeUndefined();
  });

  it('returns undefined for unknown ISL/OSL combination (8k/8k)', () => {
    const result = getModelAndScenarioFromArtifact({
      infmax_model_prefix: 'dsr1',
      isl: 8192,
      osl: 8192,
    });
    expect(result).toBeUndefined();
  });
});

describe('isModelDeprecated', () => {
  it('returns true for deprecated model Llama3_3_70B', () => {
    expect(isModelDeprecated(Model.Llama3_3_70B)).toBe(true);
  });

  it('returns true for deprecated model MiniMax_M2_5 (superseded by M3)', () => {
    expect(isModelDeprecated(Model.MiniMax_M2_5)).toBe(true);
  });

  it('moves MiniMax M3 to deprecated while keeping M3.1 Flash active', () => {
    expect(isModelDeprecated(Model.MiniMax_M3)).toBe(true);
    expect(isModelDeprecated(Model.MiniMax_M3_1_Flash)).toBe(false);
  });

  it('retires DeepSeek V4 Pro while keeping V4.1 Flash active', () => {
    expect(isModelDeprecated(Model.DeepSeek_V4_Pro)).toBe(true);
    expect(isModelDeprecated(Model.DeepSeek_V4_1_Flash)).toBe(false);
  });

  it('returns true for deprecated model GptOss', () => {
    expect(isModelDeprecated(Model.GptOss)).toBe(true);
  });

  it('returns true for deprecated GLM-5/5.1', () => {
    expect(isModelDeprecated(Model.GLM_5)).toBe(true);
  });

  it('returns true for Kimi K2.5/2.6/2.7-Code, fully retired after 2026-08-06', () => {
    expect(isModelDeprecated(Model.Kimi_K2_5)).toBe(true);
  });

  it('marks Kimi K3 deprecated', () => {
    expect(isModelDeprecated(Model.Kimi_K3)).toBe(true);
  });

  it('keeps GLM-5.2 active', () => {
    expect(isModelDeprecated(Model.GLM_5_2)).toBe(false);
  });

  it('returns false for non-deprecated model DeepSeek_R1', () => {
    expect(isModelDeprecated(Model.DeepSeek_R1)).toBe(false);
  });
});

describe('isModelMaintenance', () => {
  it('returns true for maintenance-mode models', () => {
    expect(isModelMaintenance(Model.DeepSeek_R1)).toBe(true);
  });

  it('keeps deprecated and default models out of maintenance mode', () => {
    expect(isModelMaintenance(Model.Llama3_3_70B)).toBe(false);
    expect(isModelMaintenance(Model.MiniMax_M2_5)).toBe(false);
    expect(isModelMaintenance(Model.GptOss)).toBe(false);
  });
});

describe('isScenarioDeprecated', () => {
  it('returns true for deprecated sequence OneK_EightK', () => {
    expect(isScenarioDeprecated(Scenario.OneK_EightK)).toBe(true);
  });

  it('returns true for deprecated sequence OneK_OneK', () => {
    expect(isScenarioDeprecated(Scenario.OneK_OneK)).toBe(true);
  });

  it('returns false for non-deprecated sequence EightK_OneK', () => {
    expect(isScenarioDeprecated(Scenario.EightK_OneK)).toBe(false);
  });
});

describe('isScenarioDeprecatedForModel / getScenarioCategoryForModel', () => {
  it('marks 8K/1K deprecated for MiniMax M3 (retired 2026-08-04, InferenceX#2493)', () => {
    expect(isScenarioDeprecatedForModel(Model.MiniMax_M3, Scenario.EightK_OneK)).toBe(true);
    expect(getScenarioCategoryForModel(Scenario.EightK_OneK, Model.MiniMax_M3)).toBe('deprecated');
  });

  it('marks 8K/1K deprecated for DeepSeek V4 Pro (last sweep 2026-09-08, InferenceX#2728)', () => {
    expect(isScenarioDeprecatedForModel(Model.DeepSeek_V4_Pro, Scenario.EightK_OneK)).toBe(true);
    expect(getScenarioCategoryForModel(Scenario.EightK_OneK, Model.DeepSeek_V4_Pro)).toBe(
      'deprecated',
    );
  });

  it('deprecates Qwen3.5 and its 8K/1K without hiding history', () => {
    expect(isScenarioDeprecatedForModel(Model.Qwen3_5, Scenario.EightK_OneK)).toBe(true);
    expect(getScenarioCategoryForModel(Scenario.EightK_OneK, Model.Qwen3_5)).toBe('deprecated');
    expect(isScenarioHiddenForModel(Model.Qwen3_5, Scenario.EightK_OneK)).toBe(false);
    expect(isModelDeprecated(Model.Qwen3_5)).toBe(true);
  });

  it('keeps 8K/1K default for models still sweeping it', () => {
    expect(getScenarioCategoryForModel(Scenario.EightK_OneK, Model.DeepSeek_R1)).toBe('default');
  });

  it('does not un-deprecate globally deprecated sequences', () => {
    expect(getScenarioCategoryForModel(Scenario.OneK_OneK, Model.MiniMax_M3)).toBe('deprecated');
    expect(getScenarioCategoryForModel(Scenario.OneK_OneK, Model.DeepSeek_V4_Pro)).toBe(
      'deprecated',
    );
  });

  it('falls back to the global category when no model is given', () => {
    expect(getScenarioCategoryForModel(Scenario.EightK_OneK)).toBe('default');
    expect(getScenarioCategoryForModel(Scenario.EightK_OneK, null)).toBe('default');
  });

  it('leaves MiniMax M3 agentic traces active', () => {
    expect(isScenarioDeprecatedForModel(Model.MiniMax_M3, Scenario.AgenticTraces)).toBe(false);
    expect(getScenarioCategoryForModel(Scenario.AgenticTraces, Model.MiniMax_M3)).toBe('default');
  });

  it('leaves DeepSeek V4 Pro agentic traces active', () => {
    expect(isScenarioDeprecatedForModel(Model.DeepSeek_V4_Pro, Scenario.AgenticTraces)).toBe(false);
    expect(getScenarioCategoryForModel(Scenario.AgenticTraces, Model.DeepSeek_V4_Pro)).toBe(
      'default',
    );
  });
});

describe('isBestPerSkuDefaultOff', () => {
  it('opens Qwen3.5 8K/1K and agentic charts with Best per SKU enabled', () => {
    expect(isBestPerSkuDefaultOff(Model.Qwen3_5, Scenario.EightK_OneK)).toBe(false);
    expect(isBestPerSkuDefaultOff(Model.Qwen3_5, Scenario.AgenticTraces)).toBe(false);
  });

  it('keeps Best per SKU on for other Qwen3.5 scenarios and other models', () => {
    expect(isBestPerSkuDefaultOff(Model.Qwen3_5, Scenario.OneK_OneK)).toBe(false);
    expect(isBestPerSkuDefaultOff(Model.DeepSeek_V4_Pro, Scenario.EightK_OneK)).toBe(false);
    expect(isBestPerSkuDefaultOff(Model.Qwen3_8_Flash_Next, Scenario.AgenticTraces)).toBe(false);
  });

  it('treats a missing model or scenario as the global default', () => {
    expect(isBestPerSkuDefaultOff(null, Scenario.EightK_OneK)).toBe(false);
    expect(isBestPerSkuDefaultOff(Model.Qwen3_5, undefined)).toBe(false);
  });
});

describe('showsTcoBasisSelector', () => {
  it.each([Model.Qwen3_5, Model.Kimi_K3])(
    'shows the selector for %s only on 8K/1K and AgentX',
    (model) => {
      for (const scenario of Object.values(Scenario)) {
        expect(showsTcoBasisSelector(model, scenario)).toBe(
          scenario === Scenario.EightK_OneK || scenario === Scenario.AgenticTraces,
        );
      }
    },
  );

  it.each([
    Model.Muse_Spark_Open,
    Model.GLM_5_2,
    Model.GLM_5_3_Flash,
    Model.Qwen3_8_Flash_Next,
    Model.Kimi_K3_1_Pro,
  ])('shows the selector for %s only on AgentX', (model) => {
    for (const scenario of Object.values(Scenario)) {
      expect(showsTcoBasisSelector(model, scenario)).toBe(scenario === Scenario.AgenticTraces);
    }
  });

  it('keeps unrelated models hidden', () => {
    expect(showsTcoBasisSelector(Model.Kimi_K2_5, Scenario.AgenticTraces)).toBe(false);
    expect(showsTcoBasisSelector(Model.DeepSeek_V4_Pro, Scenario.EightK_OneK)).toBe(false);
  });

  it('hides the selector when the model or scenario is unknown', () => {
    expect(showsTcoBasisSelector(null, Scenario.EightK_OneK)).toBe(false);
    expect(showsTcoBasisSelector(Model.Qwen3_5, undefined)).toBe(false);
  });
});

describe('comparison exclusions', () => {
  it('keeps the existing DeepSeek V4 MTP rule model-scoped', () => {
    expect(getModelExclusion(Model.DeepSeek_V4_Pro).map((spec) => spec.suffix)).toEqual(['_mtp']);
    expect(getModelExclusion(Model.DeepSeek_R1)).toEqual([]);
  });

  it('applies the STP and speculative-suffix rules to Agentic Traces and 8K/1K only', () => {
    const suffixes = ['_mtp', '_draft_model', null];
    expect(getScenarioExclusion(Scenario.AgenticTraces).map((spec) => spec.suffix)).toEqual(
      suffixes,
    );
    expect(getScenarioExclusion(Scenario.EightK_OneK).map((spec) => spec.suffix)).toEqual(suffixes);
    expect(getScenarioExclusion(Scenario.OneK_OneK)).toEqual([]);
    expect(getScenarioExclusion(Scenario.OneK_EightK)).toEqual([]);
  });

  it('guards only vLLM and SGLang on both 8K/1K and Agentic', () => {
    expect(getScenarioExclusionFamilies(Scenario.EightK_OneK)).toEqual(['vllm', 'sglang']);
    expect(getScenarioExclusionFamilies(Scenario.AgenticTraces)).toEqual(['vllm', 'sglang']);
    expect(getScenarioExclusionFamilies(Scenario.OneK_OneK)).toBeNull();
  });

  it('shares one STP spec between the scenarios that carry it', () => {
    expect(getScenarioExclusion(Scenario.EightK_OneK)).toEqual(
      getScenarioExclusion(Scenario.AgenticTraces),
    );
    expect(
      getScenarioExclusion(Scenario.EightK_OneK).map((spec) => spec.participatingFamilies),
    ).toEqual([undefined]);
  });

  it('keeps one engine group on the scenarios that restrict STP engines', () => {
    expect(getScenarioExclusionPolicy(Scenario.EightK_OneK)).toBe('keep-sticky');
    expect(getScenarioExclusionPolicy(Scenario.AgenticTraces)).toBe('keep-sticky');
    expect(getScenarioExclusionPolicy(Scenario.OneK_OneK)).toBe('clear-all');
    expect(getScenarioDefaultExclusionGroup(Scenario.EightK_OneK)).toBe('vllm');
    expect(getScenarioDefaultExclusionGroup(Scenario.AgenticTraces)).toBe('vllm');
    expect(getScenarioDefaultExclusionGroup(Scenario.OneK_OneK)).toBeNull();
  });
});

describe('getModelLabel', () => {
  it('returns correct label for each known model', () => {
    expect(getModelLabel(Model.Llama3_3_70B)).toBe('Llama 3.3 70B Instruct');
    expect(getModelLabel(Model.Llama3_1_70B)).toBe('Llama 3.1 70B Instruct');
    expect(getModelLabel(Model.DeepSeek_R1)).toBe('DeepSeek R1 0528 671B');
    expect(getModelLabel(Model.DeepSeek_V4_Pro)).toBe('DeepSeek V4 Pro 0813 1.6T');
    expect(getModelLabel(Model.GptOss)).toBe('gpt-oss 120B');
    expect(getModelLabel(Model.Qwen3_5)).toBe('Qwen3.5 397B');
    expect(getModelLabel(Model.Kimi_K2_5)).toBe('Kimi K2.5/2.6/2.7-Code 1T');
    expect(getModelLabel(Model.GLM_5)).toBe('GLM5/5.1 744B');
    expect(getModelLabel(Model.GLM_5_2)).toBe('GLM5.2/GLM5.3 744B');
    expect(getModelLabel(Model.MiniMax_M2_5)).toBe('MiniMax M2.5/2.7 230B');
  });

  it('falls back to the model value for unknown model', () => {
    const result = getModelLabel('NewModel-XYZ' as Model);
    expect(result).toBe('NewModel-XYZ');
  });
});

describe('getOpenRouterModelId', () => {
  it('maps catalog models to exact OpenRouter ids without inventing one for Muse', () => {
    for (const model of MODEL_OPTIONS) {
      if (model === Model.Muse_Spark_Open || model === Model.GLM_5_3_Flash) {
        expect(getOpenRouterModelId(model)).toBeNull();
        continue;
      }
      expect(getOpenRouterModelId(model), model).toMatch(/^[^/]+\/[^/]+$/u);
    }
    expect(getOpenRouterModelId(Model.DeepSeek_V4_Pro)).toBe('deepseek/deepseek-v4-pro-0813');
  });
});

describe('getScenarioLabel', () => {
  it('returns correct label for each known sequence', () => {
    expect(getScenarioLabel(Scenario.OneK_OneK)).toBe('1K / 1K');
    expect(getScenarioLabel(Scenario.OneK_EightK)).toBe('1K / 8K');
    expect(getScenarioLabel(Scenario.EightK_OneK)).toBe('8K / 1K');
    expect(getScenarioLabel(Scenario.AgenticTraces)).toBe('Agentic');
  });

  it('returns the Chinese agentic scenario label for the zh locale', () => {
    expect(getScenarioLabel(Scenario.AgenticTraces, 'zh')).toBe('智能体');
  });

  it('falls back to the sequence value for unknown sequence', () => {
    const result = getScenarioLabel('16k/16k' as Scenario);
    expect(result).toBe('16k/16k');
  });
});

describe('getPrecisionLabel', () => {
  it('returns correct label for each known precision', () => {
    expect(getPrecisionLabel(Precision.FP4)).toBe('FP4');
    expect(getPrecisionLabel(Precision.FP4FP8)).toBe('FP4+FP8');
    expect(getPrecisionLabel(Precision.FP8)).toBe('FP8');
    expect(getPrecisionLabel(Precision.BF16)).toBe('BF16');
    expect(getPrecisionLabel(Precision.INT4)).toBe('INT4');
  });

  it('falls back to the precision value for unknown precision', () => {
    const result = getPrecisionLabel('fp32' as Precision);
    expect(result).toBe('fp32');
  });
});

describe('getEvalBenchmarkLabel', () => {
  it('returns correct label for GSM8K', () => {
    expect(getEvalBenchmarkLabel(EvalBenchmark.GSM8K)).toBe('GSM8K');
  });

  it('falls back to the benchmark value for unknown benchmark', () => {
    const result = getEvalBenchmarkLabel('humaneval' as EvalBenchmark);
    expect(result).toBe('humaneval');
  });
});

describe('isScenarioHiddenForModel', () => {
  it.each([Model.Muse_Spark_Open])('only offers AgentX for %s', (model) => {
    expect(
      SCENARIO_OPTIONS.filter((scenario) => !isScenarioHiddenForModel(model, scenario)),
    ).toEqual([Scenario.AgenticTraces]);
  });
  it('offers GLM Flash 8K/1K and AgentX without exposing other fixed sequences', () => {
    expect(
      SCENARIO_OPTIONS.filter(
        (scenario) => !isScenarioHiddenForModel(Model.GLM_5_3_Flash, scenario),
      ),
    ).toEqual([Scenario.EightK_OneK, Scenario.AgenticTraces]);
    expect(getScenarioCategoryForModel(Scenario.EightK_OneK, Model.GLM_5_3_Flash)).toBe('default');
  });
  it('shows 8K/1K and Agentic coding for GLM-5.2 / GLM-5.3', () => {
    expect(isScenarioHiddenForModel(Model.GLM_5_2, Scenario.EightK_OneK)).toBe(false);
    expect(isScenarioHiddenForModel(Model.GLM_5_2, Scenario.AgenticTraces)).toBe(false);
    expect(getScenarioCategoryForModel(Scenario.EightK_OneK, Model.GLM_5_2)).toBe('default');
    expect(getScenarioCategoryForModel(Scenario.AgenticTraces, Model.GLM_5_2)).toBe('default');
  });

  it('leaves other models untouched', () => {
    expect(isScenarioHiddenForModel(Model.Qwen3_5, Scenario.EightK_OneK)).toBe(false);
    expect(isScenarioHiddenForModel(Model.MiniMax_M3, Scenario.EightK_OneK)).toBe(false);
  });
});
