import type { Metadata } from 'next';

import { MODEL_PAGE_COPY } from '@/components/model/model-page-copy';
import {
  AUTHOR_HANDLE,
  MODELS_WITHOUT_RESULTS,
  SITE_NAME,
  SITE_URL,
} from '@semianalysisai/inferencex-constants';

import { cachedDerivedData } from '../cache/api-cache';
import { enAlternates, type Locale, ZH_OG_LOCALE, zhAlternates } from '../i18n/i18n';
import { getHardwareByModelSlug } from '../compare/compare-availability';
import { toModel } from '../compare/compare-enum-coerce';
import { pageSocialImage } from '../seo/social-metadata';
import { catalogImage, modelCard } from '../seo/catalog-cards';
import { getModelArchitecture } from './model-architectures';
import { isModelVisible } from './data-mappings';
import { modelMetaDescription } from './model-meta-description';
import { getLocalizedModelPage } from './model-pages-zh';

const getMeasuredHardwareBySlug = cachedDerivedData(async (): Promise<Record<string, string[]>> => {
  const bySlug: Record<string, string[]> = {};
  for (const [slug, hardware] of await getHardwareByModelSlug()) bySlug[slug] = [...hardware];
  return bySlug;
}, 'model-measured-hardware-v1');

/** Measured hardware keys for a model, or none when availability cannot be read. */
async function measuredHardware(slug: string): Promise<readonly string[]> {
  try {
    const bySlug = await getMeasuredHardwareBySlug();
    return Object.hasOwn(bySlug, slug) ? bySlug[slug] : [];
  } catch {
    return [];
  }
}

/**
 * Whether a model page has results to show. The data decides for a listed model too, so its first
 * results appear even while the model is still in `MODELS_WITHOUT_RESULTS`.
 */
export async function modelHasResults(slug: string, displayName: string): Promise<boolean> {
  if (!MODELS_WITHOUT_RESULTS.has(displayName)) return true;
  const hardware = await measuredHardware(slug);
  return hardware.length > 0;
}

export function modelIndexMetadata(locale: Locale): Metadata {
  const t = MODEL_PAGE_COPY[locale];
  const isZh = locale === 'zh';
  const enPath = '/model';
  const title = isZh
    ? `${t.indexTitle}：各模型的 MoE 架构、注意力机制与评估结果 | ${SITE_NAME}`
    : `${t.indexTitle} — MoE, Attention & Evals per Model | ${SITE_NAME}`;
  const socialTitle = isZh
    ? `${t.indexTitle}：各模型的 MoE 架构、注意力机制与评估结果`
    : `${t.indexTitle} — MoE, Attention & Evals per Model`;
  const url = `${SITE_URL}${isZh ? '/zh' : ''}${enPath}`;
  const image = pageSocialImage(enPath, locale, socialTitle);

  return {
    title: { absolute: title },
    description: t.indexDescription,
    alternates: isZh ? zhAlternates(enPath) : enAlternates(enPath),
    openGraph: {
      title: socialTitle,
      description: t.indexDescription,
      url,
      siteName: SITE_NAME,
      type: 'website',
      locale: isZh ? ZH_OG_LOCALE : 'en_US',
      ...(isZh ? { images: [image] } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description: t.indexDescription,
      site: AUTHOR_HANDLE,
      creator: AUTHOR_HANDLE,
      ...(isZh ? { images: [image] } : {}),
    },
  };
}

export async function modelDetailMetadata(slug: string, locale: Locale): Promise<Metadata> {
  const page = getLocalizedModelPage(slug, locale);
  if (!page || !isModelVisible(page.entry.displayName)) return {};

  const t = MODEL_PAGE_COPY[locale];
  const isZh = locale === 'zh';
  const hasResults = await modelHasResults(slug, page.entry.displayName);
  const title = hasResults
    ? t.detailTitle(page.meta.title)
    : t.detailTitleNoResults(page.meta.title);
  const enPath = `/model/${slug}`;
  const url = `${SITE_URL}${isZh ? '/zh' : ''}${enPath}`;
  const model = toModel(page.entry.displayName);
  const card = modelCard(page.meta.title, model, locale);
  const image = catalogImage(enPath, card);
  const description = hasResults
    ? modelMetaDescription(
        page.meta.title,
        model ? getModelArchitecture(model) : undefined,
        await measuredHardware(slug),
        locale,
      )
    : page.meta.description;

  return {
    title: { absolute: `${title} | ${SITE_NAME}` },
    description,
    alternates: isZh ? zhAlternates(enPath) : enAlternates(enPath),
    openGraph: {
      title,
      description: card.intro,
      url,
      siteName: SITE_NAME,
      type: 'article',
      locale: isZh ? ZH_OG_LOCALE : 'en_US',
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: card.intro,
      site: AUTHOR_HANDLE,
      creator: AUTHOR_HANDLE,
      images: [image],
    },
  };
}
