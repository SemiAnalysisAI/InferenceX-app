import type { Metadata } from 'next';
import { SITE_NAME, SITE_URL } from '@semianalysisai/inferencex-constants';

import {
  getChipHw,
  getChipSpec,
  type ChipPageEntry,
  type ChipVsPage,
} from '@/lib/catalog/chip-pages';
import { basicChipSummary, type ChipProfile } from '@/lib/catalog/chip-profiles';
import { enAlternates, type Locale, localePath, zhAlternates } from '@/lib/i18n/i18n';
import { catalogImage, chipCard, chipComparisonCard } from '@/lib/seo/catalog-cards';
import { clampMetaDescription, fitMetaTitle } from '@/lib/seo/meta-text';
import { socialMetadata } from '@/lib/seo/social-metadata';

export function chipSocialMetadata(entry: ChipProfile | ChipVsPage, locale: Locale) {
  const path = `/chips/${entry.slug}`;
  const card = 'hw' in entry ? chipCard(entry, locale) : chipComparisonCard(entry, locale);
  return socialMetadata({
    title: `${card.title} | ${SITE_NAME}`,
    description: card.intro,
    url: SITE_URL + localePath(path, locale),
    locale,
    type: 'article',
    images: [catalogImage(path, card)],
  });
}

export function chipProfileMetadata(profile: ChipProfile, locale: Locale): Metadata {
  const path = `/chips/${profile.slug}`;
  return {
    title: profile.title,
    description: basicChipSummary(profile, locale),
    robots: { index: false, follow: true },
    alternates: locale === 'zh' ? zhAlternates(path) : enAlternates(path),
    ...chipSocialMetadata(profile, locale),
  };
}

function chipFacts(entry: ChipPageEntry) {
  const spec = getChipSpec(entry);
  const hw = getChipHw(entry);
  return {
    memory: `${spec.memory} ${spec.memoryType}`,
    bandwidth: spec.memoryBandwidth,
    tdp: `${hw.tdp.toLocaleString('en-US')} W`,
    power: `${hw.power} kW`,
    price: `$${hw.costh.toFixed(2)}/hr`,
  };
}

/** Spec-first chip description: memory, bandwidth, TDP, all-in power and cloud price. */
export function chipMetaDescription(entry: ChipPageEntry, locale: 'en' | 'zh'): string {
  const f = chipFacts(entry);
  return clampMetaDescription(
    locale === 'zh'
      ? `${entry.label} 规格：${f.memory}，带宽 ${f.bandwidth}，TDP ${f.tdp}，单芯片全口径功耗约 ${f.power}，云端价格约 ${f.price}。附实测 LLM 推理基准测试。`
      : `${entry.label} specs: ${f.memory}, ${f.bandwidth} bandwidth, ${f.tdp} TDP, ~${f.power} all-in power per chip, ~${f.price} cloud price, plus LLM inference benchmarks.`,
    locale,
  );
}

export function chipVsMetaDescription(page: ChipVsPage, locale: 'en' | 'zh'): string {
  const a = chipFacts(page.a);
  const b = chipFacts(page.b);
  const la = page.a.label;
  const lb = page.b.label;
  return clampMetaDescription(
    locale === 'zh'
      ? `${la} 对比 ${lb}：显存 ${a.memory} vs ${b.memory}，带宽 ${a.bandwidth} vs ${b.bandwidth}，TDP ${a.tdp} vs ${b.tdp}，云端价格 ${a.price} vs ${b.price}，附 LLM 推理基准测试。`
      : `${la} vs ${lb}: ${a.memory} vs ${b.memory}, ${a.bandwidth} vs ${b.bandwidth} bandwidth, ${a.tdp} vs ${b.tdp} TDP, ${a.price} vs ${b.price}, plus LLM inference benchmarks.`,
    locale,
  );
}

/**
 * Chip page title (before the site suffix), shortened to fit META_TITLE_MAX. English titles lead
 * with the registry hourly rate and memory, the facts price and memory queries look for; the
 * Chinese title already names 价格 and is left as is.
 */
export function chipMetaTitle(entry: ChipPageEntry, locale: 'en' | 'zh'): string {
  if (locale === 'zh') {
    return fitMetaTitle([
      `${entry.title} 规格、价格与功耗`,
      `${entry.title} 规格与价格`,
      `${entry.title} 规格`,
    ]);
  }
  const f = chipFacts(entry);
  return fitMetaTitle([
    `${entry.title} Specs: ~${f.price}, ${f.memory}`,
    `${entry.title}: ~${f.price}, ${f.memory}`,
    `${entry.title} Specs & Price`,
    `${entry.title} Specs`,
  ]);
}

/** Versus page title (before the site suffix), dropping descriptors until it fits META_TITLE_MAX. */
export function chipVsMetaTitle(page: ChipVsPage, locale: 'en' | 'zh'): string {
  const vs = `${page.a.label} vs ${page.b.label}`;
  return fitMetaTitle(
    locale === 'zh'
      ? [`${vs}：规格、价格与功耗`, `${vs}：规格与价格`, `${vs} 规格`, vs]
      : [`${vs}: Specs, Price & Power`, `${vs}: Specs & Price`, `${vs} Specs`, vs],
  );
}
