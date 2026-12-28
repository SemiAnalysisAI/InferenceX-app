import { describe, it, expect } from 'bun:test';

import { META_TITLE_MAX } from '@/lib/seo/meta-text';

import {
  allCanonicalComparePairs,
  allCanonicalCompareSlugs,
  canonicalCompareSlug,
  compareDisplayLabel,
  compareModelDisplayLabel,
  compareModelSeoName,
  compareSeoTitle,
  COMPARE_MODEL_ALIASES,
  COMPARE_MODEL_SLUGS,
  getCompareModelBySlug,
  LEGACY_BARE_DEFAULT_MODEL_SLUG,
  parseCompareSlug,
} from './compare-slug';

const DEEPSEEK_R1 = COMPARE_MODEL_SLUGS.find((m) => m.slug === 'deepseek-r1')!;
const KIMI_K26 = COMPARE_MODEL_SLUGS.find((m) => m.slug === 'kimi-k26')!;
const GLM_51 = COMPARE_MODEL_SLUGS.find((m) => m.slug === 'glm-5-1')!;
const GLM_53 = COMPARE_MODEL_SLUGS.find((m) => m.slug === 'glm-5-3')!;

describe('parseCompareSlug — new model-prefixed form', () => {
  it('parses a canonical model-prefixed slug', () => {
    const parsed = parseCompareSlug('deepseek-r1-h100-vs-h200');
    expect(parsed).toEqual({
      model: DEEPSEEK_R1,
      a: 'h100',
      b: 'h200',
      isLegacyBareSlug: false,
      isAliasModel: false,
    });
  });

  it('parses a model slug with internal hyphens (kimi-k26)', () => {
    const parsed = parseCompareSlug('kimi-k26-mi300x-vs-mi355x');
    expect(parsed?.model.slug).toBe('kimi-k26');
    expect(parsed?.a).toBe('mi300x');
    expect(parsed?.b).toBe('mi355x');
  });

  it('parses a model slug with multiple hyphens (glm-5-1)', () => {
    const parsed = parseCompareSlug('glm-5-1-h100-vs-gb200');
    expect(parsed?.model).toBe(GLM_51);
    expect(parsed?.a).toBe('h100');
    expect(parsed?.b).toBe('gb200');
  });

  it('parses the minimax-m3 slug as its own model, distinct from minimax-m27', () => {
    const parsed = parseCompareSlug('minimax-m3-h100-vs-h200');
    expect(parsed?.model.slug).toBe('minimax-m3');
    expect(parsed?.model.dbKeys).toEqual(['minimaxm3']);
    expect(parsed?.a).toBe('h100');
    expect(parsed?.b).toBe('h200');
    expect(parsed?.isAliasModel).toBe(false);
  });

  it('preserves non-canonical GPU order so caller can redirect', () => {
    const parsed = parseCompareSlug('kimi-k26-h200-vs-h100');
    expect(parsed?.a).toBe('h200');
    expect(parsed?.b).toBe('h100');
  });

  it('lower-cases uppercase input', () => {
    const parsed = parseCompareSlug('KIMI-K26-H100-VS-H200');
    expect(parsed?.model).toBe(KIMI_K26);
    expect(parsed?.a).toBe('h100');
    expect(parsed?.b).toBe('h200');
  });

  it('returns null for unknown model slugs', () => {
    expect(parseCompareSlug('nonexistent-model-h100-vs-h200')).toBeNull();
    expect(parseCompareSlug('foo-h100-vs-h200')).toBeNull();
  });
});

describe('parseCompareSlug — alias model slugs', () => {
  it('resolves the deepseek alias to deepseek-r1 with isAliasModel=true', () => {
    const parsed = parseCompareSlug('deepseek-h100-vs-h200');
    expect(parsed?.model.slug).toBe('deepseek-r1');
    expect(parsed?.isAliasModel).toBe(true);
    expect(parsed?.isLegacyBareSlug).toBe(false);
  });

  it('resolves the kimi alias to kimi-k26', () => {
    const parsed = parseCompareSlug('kimi-h100-vs-h200');
    expect(parsed?.model.slug).toBe('kimi-k26');
    expect(parsed?.isAliasModel).toBe(true);
  });

  it('resolves the kimi-k25 older-version alias to kimi-k26', () => {
    const parsed = parseCompareSlug('kimi-k25-h100-vs-h200');
    expect(parsed?.model.slug).toBe('kimi-k26');
    expect(parsed?.isAliasModel).toBe(true);
  });

  it('resolves the glm-5 same-architecture alias to glm-5-1', () => {
    const parsed = parseCompareSlug('glm-5-h100-vs-h200');
    expect(parsed?.model.slug).toBe('glm-5-1');
    expect(parsed?.isAliasModel).toBe(true);
  });

  it('resolves every alias key in the alias map', () => {
    for (const [alias, canonical] of Object.entries(COMPARE_MODEL_ALIASES)) {
      const parsed = parseCompareSlug(`${alias}-h100-vs-h200`);
      expect(parsed, `alias ${alias} should resolve`).not.toBeNull();
      expect(parsed!.model.slug).toBe(canonical);
      expect(parsed!.isAliasModel).toBe(true);
    }
  });
});

describe('parseCompareSlug — legacy bare slug (PR #351 backward compat)', () => {
  it('parses a bare GPU pair as the legacy default model', () => {
    const parsed = parseCompareSlug('h100-vs-h200');
    expect(parsed?.model.slug).toBe(LEGACY_BARE_DEFAULT_MODEL_SLUG);
    expect(parsed?.a).toBe('h100');
    expect(parsed?.b).toBe('h200');
    expect(parsed?.isLegacyBareSlug).toBe(true);
    expect(parsed?.isAliasModel).toBe(false);
  });

  it('handles the bare uppercase form (PR #351 case-insensitive)', () => {
    const parsed = parseCompareSlug('H100-VS-H200');
    expect(parsed?.model.slug).toBe(LEGACY_BARE_DEFAULT_MODEL_SLUG);
    expect(parsed?.isLegacyBareSlug).toBe(true);
  });

  it('handles reversed bare slugs (PR #351 redirected reversed → canonical)', () => {
    const parsed = parseCompareSlug('h200-vs-h100');
    expect(parsed?.a).toBe('h200');
    expect(parsed?.b).toBe('h100');
    expect(parsed?.isLegacyBareSlug).toBe(true);
  });

  it('handles AMD GPU pairs', () => {
    const parsed = parseCompareSlug('mi300x-vs-mi325x');
    expect(parsed?.a).toBe('mi300x');
    expect(parsed?.b).toBe('mi325x');
    expect(parsed?.isLegacyBareSlug).toBe(true);
  });
});

describe('parseCompareSlug — rejection cases', () => {
  it('returns null for unknown GPU keys', () => {
    expect(parseCompareSlug('unknown-gpu-vs-h100')).toBeNull();
    expect(parseCompareSlug('deepseek-r1-unknown-gpu-vs-h100')).toBeNull();
  });

  it('returns null when both sides are the same GPU', () => {
    expect(parseCompareSlug('h100-vs-h100')).toBeNull();
    expect(parseCompareSlug('deepseek-r1-h100-vs-h100')).toBeNull();
  });

  it('returns null for malformed slugs', () => {
    expect(parseCompareSlug('h100')).toBeNull();
    expect(parseCompareSlug('')).toBeNull();
    expect(parseCompareSlug('-vs-h100')).toBeNull();
    expect(parseCompareSlug('h100-vs-')).toBeNull();
    expect(parseCompareSlug('h100-and-h200')).toBeNull();
  });

  it('returns null when the prefix is non-empty but contains no GPU key', () => {
    expect(parseCompareSlug('deepseek-r1-notagpu-vs-h100')).toBeNull();
  });
});

describe('canonicalCompareSlug', () => {
  it('returns alphabetical GPU order regardless of input order', () => {
    expect(canonicalCompareSlug('deepseek-r1', 'h200', 'h100')).toBe('deepseek-r1-h100-vs-h200');
    expect(canonicalCompareSlug('deepseek-r1', 'h100', 'h200')).toBe('deepseek-r1-h100-vs-h200');
  });

  it('handles cross-vendor pairs', () => {
    expect(canonicalCompareSlug('kimi-k26', 'mi300x', 'h100')).toBe('kimi-k26-h100-vs-mi300x');
  });

  it('handles multi-hyphen model slugs', () => {
    expect(canonicalCompareSlug('glm-5-1', 'h100', 'h200')).toBe('glm-5-1-h100-vs-h200');
  });

  it('round-trips through parseCompareSlug for every canonical model', () => {
    for (const model of COMPARE_MODEL_SLUGS) {
      const slug = canonicalCompareSlug(model.slug, 'h100', 'h200');
      const parsed = parseCompareSlug(slug);
      expect(parsed?.model.slug, `round-trip for ${model.slug}`).toBe(model.slug);
      expect(parsed?.a).toBe('h100');
      expect(parsed?.b).toBe('h200');
      expect(parsed?.isLegacyBareSlug).toBe(false);
      expect(parsed?.isAliasModel).toBe(false);
    }
  });
});

describe('allCanonicalComparePairs', () => {
  it('produces no duplicates and no self-pairs', () => {
    const pairs = allCanonicalComparePairs();
    const seen = new Set<string>();
    for (const { a, b } of pairs) {
      expect(a).not.toBe(b);
      expect(a < b).toBe(true);
      const key = `${a}|${b}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it('count = n*(n-1)/2', () => {
    const pairs = allCanonicalComparePairs();
    const seenKeys = new Set<string>();
    for (const { a, b } of pairs) {
      seenKeys.add(a);
      seenKeys.add(b);
    }
    const n = seenKeys.size;
    expect(pairs.length).toBe((n * (n - 1)) / 2);
  });
});

describe('allCanonicalCompareSlugs', () => {
  it('produces (models × pairs) distinct entries', () => {
    const slugs = allCanonicalCompareSlugs();
    const pairCount = allCanonicalComparePairs().length;
    expect(slugs.length).toBe(COMPARE_MODEL_SLUGS.length * pairCount);
    const unique = new Set(slugs.map((s) => `${s.modelSlug}|${s.a}|${s.b}`));
    expect(unique.size).toBe(slugs.length);
  });

  it('every emitted slug round-trips through parseCompareSlug', () => {
    for (const { modelSlug, a, b } of allCanonicalCompareSlugs()) {
      const slug = canonicalCompareSlug(modelSlug, a, b);
      const parsed = parseCompareSlug(slug);
      expect(parsed, `slug ${slug} should parse`).not.toBeNull();
      expect(parsed!.model.slug).toBe(modelSlug);
      expect(parsed!.a).toBe(a);
      expect(parsed!.b).toBe(b);
      expect(parsed!.isLegacyBareSlug).toBe(false);
      expect(parsed!.isAliasModel).toBe(false);
    }
  });
});

describe('compareDisplayLabel', () => {
  it('uses HW_REGISTRY labels', () => {
    expect(compareDisplayLabel('h100', 'h200')).toBe('H100 vs H200');
    expect(compareDisplayLabel('gb200', 'mi355x')).toBe('GB200 NVL72 vs MI355X');
  });
});

describe('compareModelDisplayLabel', () => {
  it('prepends the model label to the GPU pair label', () => {
    expect(compareModelDisplayLabel(DEEPSEEK_R1, 'h100', 'h200')).toBe(
      'DeepSeek R1 — H100 vs H200',
    );
    expect(compareModelDisplayLabel(KIMI_K26, 'gb200', 'mi355x')).toBe(
      'Kimi K2.5/K2.6/K2.7-Code 1T — GB200 NVL72 vs MI355X',
    );
    expect(compareModelDisplayLabel(GLM_51, 'h100', 'h200')).toBe('GLM 5/5.1 — H100 vs H200');
    expect(compareModelDisplayLabel(GLM_53, 'h100', 'h200')).toBe('GLM 5.3 744B — H100 vs H200');
  });
});

describe('compareModelSeoName', () => {
  const EXPECTED: Record<string, string> = {
    'glm-5-3-flash': 'GLM-5.3-Flash',
    'muse-spark-open': 'Muse Spark 1.3/Open',
    'deepseek-v4': 'DeepSeek V4 Pro',
    'deepseek-v41-flash': 'DeepSeek V4.1 Flash',
    'deepseek-r1': 'DeepSeek R1',
    'glm-5-4': 'GLM-5.4',
    'amazon-ergo': 'Amazon Ergo',
    'kimi-k31-pro': 'Kimi K3.1 Pro',
    'kimi-k3': 'Kimi K3',
    'kimi-k26': 'Kimi K2.6',
    'glm-5-1': 'GLM-5',
    'glm-5-3': 'GLM-5.3',
    'minimax-m3': 'MiniMax M3',
    'minimax-m31-flash': 'MiniMax M3.1 Flash',
    'minimax-m4': 'MiniMax M4',
    'minimax-m27': 'MiniMax M2.7',
    'qwen-3-8-flash-next': 'Qwen3.8-Flash-Next',
    'qwen-3-8-27b': 'Qwen3.8-27B',
    'qwen-3-8-27b-eager': 'Qwen3.8-27B Eager',
    'qwen-3-5': 'Qwen3.5',
    'gptoss-120b': 'gpt-oss-120b',
    'llama-3-3-70b': 'Llama 3.3 70B',
  };

  it('returns the expected SEO name for every model', () => {
    for (const model of COMPARE_MODEL_SLUGS) {
      expect(compareModelSeoName(model), `seoName for ${model.slug}`).toBe(EXPECTED[model.slug]);
    }
  });

  it('covers every model in the registry (no missing entries)', () => {
    expect(Object.keys(EXPECTED).toSorted()).toEqual(
      COMPARE_MODEL_SLUGS.map((m) => m.slug).toSorted(),
    );
  });

  it('keeps the shared Muse family name in comparison titles without changing its URL', () => {
    const model = getCompareModelBySlug('muse-spark-open')!;
    expect(compareSeoTitle('B200 vs H200', compareModelSeoName(model))).toContain(
      'Muse Spark 1.3/Open',
    );
    expect(canonicalCompareSlug(model.slug, 'b200', 'h200')).toBe('muse-spark-open-b200-vs-h200');
  });
});

describe('compareSeoTitle', () => {
  it('leads with the GPU pair and keeps "Inference Benchmark" when it fits', () => {
    const title = compareSeoTitle('B200 vs B300', 'GLM-5');
    expect(title).toBe('B200 vs B300: GLM-5 Inference Benchmark');
    expect(title.length).toBeLessThanOrEqual(META_TITLE_MAX);
  });

  it('drops the metric words before cutting the GPU pair or model name', () => {
    expect(compareSeoTitle('H100 vs MI355X', 'DeepSeek V4 Pro')).toBe(
      'H100 vs MI355X: DeepSeek V4 Pro Benchmark',
    );
    expect(compareSeoTitle('GB200 NVL72 vs GB300 NVL72', 'DeepSeek V4 Pro')).toBe(
      'GB200 NVL72 vs GB300 NVL72: DeepSeek V4 Pro',
    );
  });

  it('starts with the GPU pair and fits the title budget for every real (model × pair)', () => {
    for (const model of COMPARE_MODEL_SLUGS) {
      const gpuLabel = compareDisplayLabel('gb200', 'gb300');
      const title = compareSeoTitle(gpuLabel, compareModelSeoName(model));
      expect(title.startsWith(`${gpuLabel}:`), `pair-led for ${model.slug}`).toBe(true);
      expect(title.length, title).toBeLessThanOrEqual(META_TITLE_MAX);
    }
  });
});

describe('getCompareModelBySlug', () => {
  it('returns canonical models for canonical slugs', () => {
    expect(getCompareModelBySlug('deepseek-r1')).toBe(DEEPSEEK_R1);
    expect(getCompareModelBySlug('kimi-k26')).toBe(KIMI_K26);
    expect(getCompareModelBySlug('glm-5-3')).toBe(GLM_53);
    expect(GLM_53.dbKeys).toEqual(['glm5.2', 'glm5.3']);
  });

  it('resolves alias slugs to their canonical model', () => {
    expect(getCompareModelBySlug('deepseek')).toBe(DEEPSEEK_R1);
    expect(getCompareModelBySlug('kimi')).toBe(KIMI_K26);
    expect(getCompareModelBySlug('kimi-k25')).toBe(KIMI_K26);
    expect(getCompareModelBySlug('glm-5')).toBe(GLM_51);
    expect(getCompareModelBySlug('glm-5-2')).toBe(GLM_53);
  });

  it('keeps the bare minimax alias on the M2 series, with minimax-m3 canonical', () => {
    expect(getCompareModelBySlug('minimax')?.slug).toBe('minimax-m27');
    expect(getCompareModelBySlug('minimax-m3')?.slug).toBe('minimax-m3');
  });

  it('keeps the bare kimi alias on the K2 series, with kimi-k3 canonical and separate', () => {
    expect(getCompareModelBySlug('kimi')?.slug).toBe('kimi-k26');
    const k3 = getCompareModelBySlug('kimi-k3');
    expect(k3?.slug).toBe('kimi-k3');
    expect(k3?.dbKeys).toEqual(['kimik3']);
    expect(k3?.displayName).toBe('Kimi-K3');
    expect(KIMI_K26.dbKeys).not.toContain('kimik3');
  });

  it('gives Kimi K3.1 Pro its own slug and dbKey, separate from K3', () => {
    const k31 = getCompareModelBySlug('kimi-k31-pro');
    expect(k31?.slug).toBe('kimi-k31-pro');
    expect(k31?.dbKeys).toEqual(['kimik3.1']);
    expect(k31?.displayName).toBe('Kimi-K3.1-Pro');
    expect(getCompareModelBySlug('kimi-k3')?.dbKeys).toEqual(['kimik3']);
  });

  it('returns null for unknown slugs', () => {
    expect(getCompareModelBySlug('nonexistent')).toBeNull();
  });
});
