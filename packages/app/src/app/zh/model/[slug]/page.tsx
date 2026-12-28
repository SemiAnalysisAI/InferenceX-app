import type { Metadata } from 'next';
import { notFound, permanentRedirect, redirect } from 'next/navigation';

import ModelDetailContent from '@/components/model/ModelDetailContent';
import { modelAliasDestination, modelInferenceHref } from '@/components/model/model-page-copy';
import { modelDetailMetadata } from '@/lib/catalog/model-page-metadata';
import { getModelPageSlugs } from '@/lib/catalog/model-pages';
import { getLocalizedModelPage } from '@/lib/catalog/model-pages-zh';
import { getInferenceModelBySlug } from '@/lib/routing/inference-model-slug';

interface Props {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return getModelPageSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return modelDetailMetadata(slug, 'zh');
}

export default async function ZhModelPage({ params }: Props) {
  const { slug } = await params;
  const page = getLocalizedModelPage(slug, 'zh');
  if (page) return <ModelDetailContent slug={slug} page={page} locale="zh" />;

  const canonical = getInferenceModelBySlug(slug)?.slug;
  if (canonical && canonical !== slug) permanentRedirect(modelAliasDestination(canonical, 'zh'));
  const benchmarks = modelInferenceHref(slug, 'zh');
  // Temporary, because the model can still get an article here.
  if (benchmarks) redirect(benchmarks);
  notFound();
}
