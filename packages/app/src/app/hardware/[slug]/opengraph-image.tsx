import { notFound } from 'next/navigation';

import { getAllHardwarePages, getHardwarePageBySlug } from '@/lib/hardware/hardware';

import { articleCard } from '@/lib/seo/article-card';
import { renderSocialCard, size } from '@/lib/seo/og-image-render';

export const alt = 'InferenceX Hardware Results';
export { size };
export const contentType = 'image/png';

export function generateStaticParams() {
  return getAllHardwarePages().map((page) => ({ slug: page.slug }));
}

export default async function OgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const entry = getHardwarePageBySlug(slug, 'en');
  if (!entry) notFound();
  return renderSocialCard(articleCard(entry.meta, 'en', 'hardware'));
}
