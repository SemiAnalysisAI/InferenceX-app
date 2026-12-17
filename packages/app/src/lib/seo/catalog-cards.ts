import { createHash } from 'node:crypto';

import { getChipSpec } from '@/lib/catalog/chip-pages';
import type { ChipProfile } from '@/lib/catalog/chip-profiles';
import { Model } from '@/lib/catalog/data-mappings';
import {
  formatContextWindow,
  formatParamCount,
  getModelArchitecture,
} from '@/lib/catalog/model-architectures';
import { MODEL_PAGE_HIGHLIGHTS } from '@/lib/catalog/model-meta-description';
import type { Locale } from '@/lib/i18n/i18n';
import type { InferenceModelSlug } from '@/lib/routing/inference-model-slug';

import type { SocialCard } from './og-image-render';
import { pageSocialImage } from './social-metadata';

// Launch facts from MODEL_REGISTRY for models without an architecture diagram.
const launchFacts: Partial<Record<Model, Record<Locale, string>>> = {
  [Model.Ergo]: { en: '1.1T MoE · 55B active per token', zh: '1.1T MoE · 每个 token 激活 55B' },
  [Model.Kimi_K3_1_Pro]: {
    en: '2.8T parameters\nDFlash and DSpark shown separately',
    zh: '2.8T 参数\nDFlash 与 DSpark 的结果分开展示',
  },
  [Model.GLM_5_3_Flash]: {
    en: 'AgentX multi-turn coding traces',
    zh: 'AgentX 多轮编程轨迹测试',
  },
};

function modelIntro(model: Model, locale: Locale) {
  const arch = getModelArchitecture(model);
  if (!arch) return launchFacts[model]?.[locale];
  const highlight = MODEL_PAGE_HIGHLIGHTS[model]?.[locale];
  if (highlight) return highlight;
  const total = formatParamCount(arch.totalParams);
  if (arch.architectureType === 'dense') {
    const window = arch.advertisedContextWindow ?? arch.contextWindow;
    const dense = locale === 'zh' ? `${total} 稠密模型` : `${total} dense model`;
    if (!window) return dense;
    const context = formatContextWindow(window);
    return locale === 'zh' ? `${dense} · ${context} 上下文` : `${dense} · ${context} context`;
  }
  const active = formatParamCount(arch.activeParams);
  if (arch.activeParamsPrefill !== undefined) {
    const prefill = formatParamCount(arch.activeParamsPrefill);
    const memory =
      arch.conditionalMemoryParams && arch.conditionalMemoryName
        ? ` + ${formatParamCount(arch.conditionalMemoryParams)} ${arch.conditionalMemoryName}`
        : '';
    return locale === 'zh'
      ? `${total} 主干${memory}\nprefill 激活 ${prefill} · decode 激活 ${active}`
      : `${total} backbone${memory}\n${prefill} active in prefill · ${active} in decode`;
  }
  return locale === 'zh'
    ? `${total} MoE · 每个 token 激活 ${active}`
    : `${total} MoE · ${active} active per token`;
}

export function inferenceCard(entry: InferenceModelSlug, locale: Locale) {
  const intro = modelIntro(entry.model, locale);
  return {
    art: 'inference',
    title: 'InferenceX',
    caption: intro ? entry.seoName : entry.label,
    intro:
      intro ??
      (locale === 'zh' ? '对比各芯片的推理延迟与吞吐量' : 'Latency and throughput by chip'),
    locale,
  } satisfies SocialCard;
}

export function modelCard(title: string, model: Model | undefined, locale: Locale): SocialCard {
  return {
    art: 'model',
    title,
    intro:
      (model && modelIntro(model, locale)) ??
      (locale === 'zh' ? '模型架构与评估结果' : 'Architecture and evaluations'),
    locale,
  };
}

export function chipCard({ title, guide, hw, microbenchmark }: ChipProfile, locale: Locale) {
  let intro: string;
  if (guide) {
    const spec = getChipSpec(guide);
    const memory = `${spec.memory} ${spec.memoryType}`;
    intro =
      locale === 'zh'
        ? `单芯片 ${memory}\n显存带宽 ${spec.memoryBandwidth}`
        : `${memory} per chip\n${spec.memoryBandwidth} memory bandwidth`;
  } else {
    const arch = locale === 'zh' ? `${hw.arch} 架构` : `${hw.arch} architecture`;
    if (hw.tdp === null) {
      intro = microbenchmark ? `uBenchX · ${microbenchmark[locale]}` : arch;
    } else {
      const watts = hw.tdp.toLocaleString('en-US');
      const tdp = locale === 'zh' ? `单芯片 TDP ${watts} W` : `${watts} W TDP per chip`;
      intro = title.includes(hw.arch) ? tdp : `${arch}\n${tdp}`;
    }
  }
  return { art: 'hardware', title, intro, locale } satisfies SocialCard;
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
