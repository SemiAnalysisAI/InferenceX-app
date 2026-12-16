import { notFound } from 'next/navigation';

import { renderSocialCard, size } from '@/lib/seo/og-image-render';
import { getModelPage, getModelPageSlugs } from '@/lib/catalog/model-pages';

export const alt = 'InferenceX Model Architecture Deep-Dive';
export { size };
export const contentType = 'image/png';

export function generateStaticParams() {
  return getModelPageSlugs().map((slug) => ({ slug }));
}

export default async function OgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = getModelPage(slug);

  if (!page) notFound();
  return renderSocialCard({
    art: 'model',
    title: page.meta.title,
    caption: 'Architecture and evaluations',
    locale: 'en',
  });
}
