import { notFound } from 'next/navigation';

import { contentType, renderSocialCard, size } from '@/lib/seo/og-image-render';
import { getModelPage, getModelPageSlugs } from '@/lib/catalog/model-pages';
import { toModel } from '@/lib/compare/compare-enum-coerce';
import { isModelVisible } from '@/lib/catalog/data-mappings';
import { modelCard } from '@/lib/seo/catalog-cards';

export const alt = 'InferenceX Model Architecture Deep-Dive';
export { contentType, size };

export function generateStaticParams() {
  return getModelPageSlugs().map((slug) => ({ slug }));
}

export default async function OgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = getModelPage(slug);

  if (!page || !isModelVisible(page.entry.displayName)) notFound();
  return renderSocialCard(modelCard(page.meta.title, toModel(page.entry.displayName), 'en'));
}
