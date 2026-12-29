import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { SITE_NAME, SITE_URL } from '@semianalysisai/inferencex-constants';

import { InferenceEarlyFetch } from '@/components/inference/inference-early-fetch';
import { InferenceProvider } from '@/components/inference/InferenceContext';
import { DashChrome, DashFoot } from '@/components/redesign/r2/dash-bar';
import InferenceChartDisplay from '@/components/inference/ui/ChartDisplay';
import { InferencePageIntro } from '@/components/inference/inference-page-intro';
import { zhAlternates, zhPath } from '@/lib/i18n/i18n';
import { inferenceModelMetaZh } from '@/lib/routing/inference-model-meta';
import {
  getInferenceModelBySlug,
  PUBLIC_INFERENCE_MODEL_SLUGS,
  inferenceModelPath,
} from '@/lib/routing/inference-model-slug';
import { socialMetadata } from '@/lib/seo/social-metadata';
import { catalogImage, inferenceCard } from '@/lib/seo/catalog-cards';
import { isModelVisible } from '@/lib/catalog/data-mappings';

interface Props {
  params: Promise<{ model: string }>;
}

export function generateStaticParams(): { model: string }[] {
  return PUBLIC_INFERENCE_MODEL_SLUGS.map((entry) => ({ model: entry.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { model } = await params;
  const entry = getInferenceModelBySlug(model);
  if (!entry || !isModelVisible(entry.model)) return {};
  const { title, description } = inferenceModelMetaZh(entry);
  const enPath = inferenceModelPath(entry.slug);
  const card = inferenceCard(entry, 'zh');
  const url = `${SITE_URL}${zhPath(enPath)}`;
  return {
    title: { absolute: `${title} | ${SITE_NAME}` },
    description,
    alternates: zhAlternates(enPath),
    ...socialMetadata({
      title: `${title} | ${SITE_NAME}`,
      description: card.intro,
      url,
      locale: 'zh',
      images: [catalogImage(enPath, card)],
    }),
  };
}

export default async function ZhInferenceModelPage({ params }: Props) {
  const { model } = await params;
  const entry = getInferenceModelBySlug(model);
  if (!entry) notFound();
  return (
    <>
      <InferenceEarlyFetch routeModel={entry.model} />
      <InferencePageIntro locale="zh" />
      <InferenceProvider activeTab="inference">
        <DashChrome locale="zh" />
        <InferenceChartDisplay centerOnEnter />
        <DashFoot locale="zh" />
      </InferenceProvider>
    </>
  );
}
