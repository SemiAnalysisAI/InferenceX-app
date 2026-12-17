import { createHash } from 'node:crypto';

import type { ChipVsPage } from '@/lib/catalog/chip-pages';
import { type ChipProfile, relatedChipBenchmarks } from '@/lib/catalog/chip-profiles';
import { Model } from '@/lib/catalog/data-mappings';
import { getModelArchitecture } from '@/lib/catalog/model-architectures';
import type { Locale } from '@/lib/i18n/i18n';
import type { InferenceModelSlug } from '@/lib/routing/inference-model-slug';

import type { SocialCard } from './og-image-render';
import { pageSocialImage } from './social-metadata';

type ModelTopics = Partial<Record<Model, Record<Locale, string>>>;

// Only override the default when the linked page covers a distinctive workload or topic.
const workloads: ModelTopics = {
  [Model.GLM_5_3_Flash]: {
    en: 'Multi-turn coding benchmarks',
    zh: '查看多轮编程任务的推理表现',
  },
  [Model.Kimi_K3_1_Pro]: {
    en: 'DFlash and DSpark benchmarks',
    zh: '查看 DFlash 与 DSpark 的推理表现',
  },
  [Model.Muse_Spark_Open]: { en: 'AgentX results for Open', zh: 'Open 版在 AgentX 上的表现' },
  [Model.Qwen3_8_27B_Eager]: {
    en: 'Inference without CUDA graphs',
    zh: '关闭 CUDA Graph 后的推理表现',
  },
};

const guideTopics: ModelTopics = {
  [Model.DeepSeek_R1]: { en: 'How it learned to reason', zh: '模型如何学会推理' },
  [Model.DeepSeek_V4_Pro]: {
    en: 'How it shrinks the KV cache',
    zh: '如何压缩长上下文的 KV 缓存',
  },
  [Model.DeepSeek_V4_1_Flash]: {
    en: 'How prefill and decoding differ',
    zh: '预填充与解码有何不同',
  },
  [Model.GLM_5]: { en: 'Coding results by release', zh: '两个版本的编程表现有何不同' },
  [Model.GLM_5_2]: { en: 'How IndexShare works', zh: 'IndexShare 如何复用注意力索引' },
  [Model.Kimi_K2_5]: { en: 'How Kimi shifted toward coding', zh: 'Kimi 如何逐步转向编程任务' },
  [Model.Kimi_K3]: { en: 'How Kimi Delta Attention works', zh: 'Kimi Delta Attention 如何工作' },
  [Model.GptOss]: {
    en: 'Local and full attention explained',
    zh: '局部注意力与全局注意力如何交替',
  },
  [Model.Llama3_3_70B]: { en: 'Multilingual and coding tests', zh: '多语言与编程任务的评测表现' },
  [Model.MiniMax_M2_5]: {
    en: 'How the context window changed',
    zh: '两个版本的上下文窗口有何不同',
  },
  [Model.MiniMax_M3]: {
    en: 'Sparse attention for long inputs',
    zh: '稀疏注意力如何处理长文本',
  },
  [Model.MiniMax_M3_1_Flash]: {
    en: 'What changed in the Flash model',
    zh: 'Flash 版改了哪些设计',
  },
  [Model.Muse_Spark_Open]: {
    en: 'Which version we benchmark',
    zh: '基准测试用的是哪个版本',
  },
  [Model.Qwen3_5]: { en: 'How it combines images and text', zh: '模型如何融合图像与文字' },
  [Model.Qwen3_8_27B]: {
    en: 'How two attention types alternate',
    zh: '线性注意力与全注意力如何交替',
  },
  [Model.Qwen3_8_Flash_Next]: {
    en: 'How it uses n-gram embeddings',
    zh: '模型如何使用 n-gram 嵌入',
  },
  [Model.Qwen3_8_27B_Eager]: { en: 'What changes in eager mode', zh: '即时执行模式有何不同' },
};

export function inferenceCard(entry: InferenceModelSlug, locale: Locale) {
  return {
    art: 'inference',
    title: 'InferenceX',
    caption: entry.seoName,
    intro:
      workloads[entry.model]?.[locale] ??
      (locale === 'zh' ? '按芯片查看推理速度与成本' : 'Inference speed and cost by chip'),
    locale,
  } satisfies SocialCard;
}

function guideIntro(model: Model | undefined, locale: Locale) {
  const topic = model && guideTopics[model];
  if (topic) return topic[locale];
  const arch = model && getModelArchitecture(model);
  if (arch?.attentionType === 'Hybrid')
    return locale === 'zh' ? '混合注意力如何工作' : 'How hybrid attention works';
  if (arch?.architectureType === 'moe')
    return locale === 'zh' ? '混合专家模型的架构' : 'Mixture-of-experts architecture';
  return locale === 'zh' ? '模型架构解析' : 'Inside the model architecture';
}

export function modelCard(title: string, model: Model | undefined, locale: Locale) {
  return { art: 'model', title, intro: guideIntro(model, locale), locale } satisfies SocialCard;
}

function chipIntro(profile: ChipProfile, locale: Locale) {
  if (profile.guide) return locale === 'zh' ? '推理场景与使用成本' : 'Inference workloads and cost';
  if (profile.microbenchmark) return `uBenchX · ${profile.microbenchmark[locale]}`;
  if (relatedChipBenchmarks(profile, locale).length > 0)
    return locale === 'zh' ? '查看这款芯片的测试动态' : 'Recent benchmark updates';
  return locale === 'zh' ? '硬件概览' : 'Hardware overview';
}

export function chipCard(profile: ChipProfile, locale: Locale) {
  return {
    art: 'hardware',
    title: profile.title,
    intro: chipIntro(profile, locale),
    locale,
  } satisfies SocialCard;
}

export function chipComparisonCard(pair: ChipVsPage, locale: Locale) {
  return {
    art: 'compare',
    title: `${pair.a.label} vs ${pair.b.label}`,
    intro: locale === 'zh' ? '对比显存、功耗与成本' : 'Compare memory, power and cost',
    locale,
  } satisfies SocialCard;
}

// Bump for artwork or layout changes that leave the catalog text unchanged.
const RENDER_REVISION = 1;

export function cardVersion(card: SocialCard) {
  return createHash('sha256')
    .update(JSON.stringify([RENDER_REVISION, card]))
    .digest('hex')
    .slice(0, 12);
}

export function catalogImage(path: string, card: SocialCard) {
  const alt = [card.title, card.caption, card.intro]
    .filter(Boolean)
    .join(' · ')
    .replaceAll('\n', ' · ');
  const image = pageSocialImage(path, card.locale, alt);
  return { ...image, url: `${image.url}?v=${cardVersion(card)}` };
}
