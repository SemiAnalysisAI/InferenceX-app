import { describe, expect, it } from 'bun:test';

import { MODELS_WITHOUT_RESULTS } from '@semianalysisai/inferencex-constants';

import { COMPARE_MODEL_SLUGS } from '../compare/compare-slug';
import { getModelCategory, Model, MODEL_OPTIONS } from '../catalog/data-mappings';
import { DEFAULT_INFERENCE_PATH } from './dashboard-routes';
import {
  ACTIVE_INFERENCE_MODEL_SLUGS,
  getInferenceModelBySlug,
  INFERENCE_MODEL_ALIASES,
  INFERENCE_MODEL_SLUGS,
  inferenceChartPath,
  inferenceModelForPathname,
  inferenceModelPath,
  inferenceModelRouteForSelection,
  inferenceModelSlugForModel,
  isInferenceDashboardPath,
} from './inference-model-slug';

describe('isInferenceDashboardPath', () => {
  it('includes the inference root and model pages but not adjacent tools', () => {
    for (const prefix of ['', '/zh']) {
      const base = `${prefix}/infx/inference`;
      for (const suffix of ['', '/', '?g_model=Kimi-K3', '/deepseek-v41-flash', '/kimi-k3/']) {
        expect(isInferenceDashboardPath(base + suffix)).toBe(true);
      }
      for (const suffix of ['/agentic', '/agentic/123', '/logs/123', '/unknown-model']) {
        expect(isInferenceDashboardPath(base + suffix)).toBe(false);
      }
      expect(isInferenceDashboardPath(`${prefix}/infx/submissions`)).toBe(false);
    }
  });
});

describe('INFERENCE_MODEL_SLUGS registry', () => {
  it('covers every non-hidden dashboard model with results exactly once', () => {
    const models = INFERENCE_MODEL_SLUGS.map((entry) => entry.model);
    expect(new Set(models).size).toBe(models.length);
    expect(new Set(models)).toEqual(
      new Set(MODEL_OPTIONS.filter((model) => !MODELS_WITHOUT_RESULTS.has(model))),
    );
  });

  it('excludes hidden models', () => {
    for (const entry of INFERENCE_MODEL_SLUGS) {
      expect(getModelCategory(entry.model)).not.toBe('hidden');
    }
  });

  it('has unique lowercase slugs shared with the compare vocabulary', () => {
    const compareSlugs = new Set(COMPARE_MODEL_SLUGS.map((entry) => entry.slug));
    const slugs = INFERENCE_MODEL_SLUGS.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) {
      expect(slug).toBe(slug.toLowerCase());
      expect(compareSlugs.has(slug)).toBe(true);
    }
  });

  it('keeps active (landing-promoted) entries a subset of the registry', () => {
    for (const entry of ACTIVE_INFERENCE_MODEL_SLUGS) {
      expect(getModelCategory(entry.model)).not.toBe('deprecated');
      expect(INFERENCE_MODEL_SLUGS).toContain(entry);
    }
  });

  it('keeps the MiniMax M3 page addressable without promoting it as active', () => {
    expect(getInferenceModelBySlug('minimax-m3')?.model).toBe(Model.MiniMax_M3);
    expect(ACTIVE_INFERENCE_MODEL_SLUGS.some((entry) => entry.model === Model.MiniMax_M3)).toBe(
      false,
    );
    expect(
      ACTIVE_INFERENCE_MODEL_SLUGS.some((entry) => entry.model === Model.MiniMax_M3_1_Flash),
    ).toBe(true);
  });

  it('keeps retired DeepSeek V4 Pro links addressable without promoting them as active', () => {
    expect(getInferenceModelBySlug('deepseek-v4-pro')?.model).toBe(Model.DeepSeek_V4_Pro);
    expect(
      ACTIVE_INFERENCE_MODEL_SLUGS.some((entry) => entry.model === Model.DeepSeek_V4_Pro),
    ).toBe(false);
    expect(
      ACTIVE_INFERENCE_MODEL_SLUGS.some((entry) => entry.model === Model.DeepSeek_V4_1_Flash),
    ).toBe(true);
  });
});

describe('getInferenceModelBySlug', () => {
  it('keeps bilingual Flash routes distinct from GLM-5.3', () => {
    expect(getInferenceModelBySlug('glm-5-3')?.model).toBe(Model.GLM_5_2);
    expect(getInferenceModelBySlug('glm-5-3-flash')?.model).toBe(Model.GLM_5_3_Flash);
    for (const locale of ['', '/zh']) {
      expect(inferenceModelForPathname(`${locale}/infx/inference/glm-5-3-flash`)).toBe(
        Model.GLM_5_3_Flash,
      );
    }
  });

  it('resolves canonical slugs', () => {
    expect(getInferenceModelBySlug('kimi-k3')?.model).toBe(Model.Kimi_K3);
    expect(getInferenceModelBySlug('deepseek-v4')?.model).toBe(Model.DeepSeek_V4_Pro);
  });

  it('is case-insensitive', () => {
    expect(getInferenceModelBySlug('Kimi-K3')?.model).toBe(Model.Kimi_K3);
  });

  it('resolves g_model display names as aliases', () => {
    for (const entry of INFERENCE_MODEL_SLUGS) {
      expect(getInferenceModelBySlug(entry.model)?.slug).toBe(entry.slug);
    }
  });

  it('resolves compare family aliases', () => {
    expect(getInferenceModelBySlug('kimi')?.slug).toBe('kimi-k26');
    expect(getInferenceModelBySlug('glm-5')?.slug).toBe('glm-5-1');
  });

  it.each([
    ['glm-53', 'glm-5-3'],
    ['glm-5.3', 'glm-5-3'],
    ['glm-53-flash', 'glm-5-3-flash'],
    ['kimi-k3-1-pro', 'kimi-k31-pro'],
    ['deepseek-v4-1-flash', 'deepseek-v41-flash'],
    ['qwen3-8-flash-next', 'qwen-3-8-flash-next'],
  ])('resolves the spelling %s to %s', (spelling, slug) => {
    expect(getInferenceModelBySlug(spelling)?.slug).toBe(slug);
  });

  it.each(['agentic', 'logs', 'not-a-model', 'deepseek-v4-flash', 'qwen-3-8', 'glm-5-3101', '-'])(
    'returns null for the unknown or reserved segment %s',
    (segment) => {
      expect(getInferenceModelBySlug(segment)).toBeNull();
    },
  );

  it('alias targets all resolve to canonical entries', () => {
    for (const [alias, target] of Object.entries(INFERENCE_MODEL_ALIASES)) {
      expect(getInferenceModelBySlug(alias)?.slug).toBe(target);
    }
  });
});

describe('inferenceModelSlugForModel / inferenceModelPath', () => {
  it('round-trips every registry entry', () => {
    for (const entry of INFERENCE_MODEL_SLUGS) {
      expect(inferenceModelSlugForModel(entry.model)).toBe(entry.slug);
      expect(inferenceModelPath(entry.slug)).toBe(`/infx/inference/${entry.slug}`);
    }
  });

  it('returns null for hidden models', () => {
    expect(inferenceModelSlugForModel(Model.Llama3_1_70B)).toBeNull();
  });
});

describe('inferenceChartPath', () => {
  it('names the chart of the model, and the featured chart for a model without results', () => {
    expect(inferenceChartPath(Model.GLM_5_2)).toBe('/infx/inference/glm-5-3');
    for (const model of MODELS_WITHOUT_RESULTS)
      expect(inferenceChartPath(model)).toBe(DEFAULT_INFERENCE_PATH);
  });
});

describe('inferenceModelForPathname', () => {
  it('pins the model on English model pages', () => {
    expect(inferenceModelForPathname('/infx/inference/kimi-k3')).toBe(Model.Kimi_K3);
    expect(inferenceModelForPathname('/infx/inference/minimax-m3/')).toBe(Model.MiniMax_M3);
  });

  it('pins the model on /zh model pages', () => {
    expect(inferenceModelForPathname('/zh/infx/inference/kimi-k3')).toBe(Model.Kimi_K3);
  });

  it('resolves alias segments (pre-redirect client render)', () => {
    expect(inferenceModelForPathname('/infx/inference/Kimi-K3')).toBe(Model.Kimi_K3);
    expect(inferenceModelForPathname('/infx/inference/deepseek-v4-pro')).toBe(
      Model.DeepSeek_V4_Pro,
    );
    expect(inferenceModelForPathname('/infx/inference/Kimi-K2.5')).toBe(Model.Kimi_K2_5);
  });

  it('ignores query strings and hashes', () => {
    expect(inferenceModelForPathname('/infx/inference/kimi-k3?i_seq=8k%2F1k#chart')).toBe(
      Model.Kimi_K3,
    );
  });

  it('returns null off the model pages', () => {
    expect(inferenceModelForPathname('/infx/inference')).toBeNull();
    expect(inferenceModelForPathname('/zh/infx/inference')).toBeNull();
    expect(inferenceModelForPathname('/infx/inference/agentic')).toBeNull();
    expect(inferenceModelForPathname('/infx/inference/agentic/some-point')).toBeNull();
    expect(inferenceModelForPathname('/infx/inference/logs')).toBeNull();
    expect(inferenceModelForPathname('/infx/inference/kimi-k3/extra')).toBeNull();
    expect(inferenceModelForPathname('/compare/kimi-k3-gb200-vs-mi355x')).toBeNull();
    expect(inferenceModelForPathname('/')).toBeNull();
    expect(inferenceModelForPathname('/zh')).toBeNull();
    expect(inferenceModelForPathname('/infx/inference/%E4%B8%8D%E5%AD%98%E5%9C%A8')).toBeNull();
  });

  it('returns null when usePathname yields no pathname (bare test renders)', () => {
    expect(inferenceModelForPathname(null)).toBeNull();
    expect(inferenceModelForPathname(undefined)).toBeNull();
    expect(inferenceModelForPathname('')).toBeNull();
  });
});

describe('inferenceModelRouteForSelection', () => {
  it('rewrites model subroutes to the newly selected model', () => {
    expect(inferenceModelRouteForSelection('/infx/inference/kimi-k3', Model.DeepSeek_V4_Pro)).toBe(
      '/infx/inference/deepseek-v4',
    );
    expect(
      inferenceModelRouteForSelection('/zh/infx/inference/kimi-k3', Model.DeepSeek_V4_Pro),
    ).toBe('/zh/infx/inference/deepseek-v4');
  });

  it('moves the base /infx/inference page onto the model subroute', () => {
    expect(inferenceModelRouteForSelection('/infx/inference', Model.Kimi_K3)).toBe(
      '/infx/inference/kimi-k3',
    );
    expect(inferenceModelRouteForSelection('/zh/infx/inference', Model.Kimi_K3)).toBe(
      '/zh/infx/inference/kimi-k3',
    );
  });

  it('leaves every other surface alone', () => {
    expect(inferenceModelRouteForSelection('/', Model.Kimi_K3)).toBeNull();
    expect(inferenceModelRouteForSelection('/overview', Model.Kimi_K3)).toBeNull();
    expect(inferenceModelRouteForSelection('/infx/inference/agentic', Model.Kimi_K3)).toBeNull();
    expect(
      inferenceModelRouteForSelection('/infx/inference/agentic/point-1', Model.Kimi_K3),
    ).toBeNull();
    expect(
      inferenceModelRouteForSelection('/compare/kimi-k3-h100-vs-h200', Model.Kimi_K3),
    ).toBeNull();
    expect(inferenceModelRouteForSelection('/zh', Model.Kimi_K3)).toBeNull();
    expect(inferenceModelRouteForSelection(null, Model.Kimi_K3)).toBeNull();
  });

  it('keeps the same path when the selection already matches', () => {
    expect(inferenceModelRouteForSelection('/infx/inference/kimi-k3', Model.Kimi_K3)).toBe(
      '/infx/inference/kimi-k3',
    );
  });
});
