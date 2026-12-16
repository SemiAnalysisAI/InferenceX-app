import { notFound } from 'next/navigation';

import { getAllHardwarePages, getHardwarePageBySlug } from '@/lib/hardware/hardware';

import { articleCard } from '@/lib/seo/article-card';
import { renderSocialCard, size } from '@/lib/seo/og-image-render';

export const alt = 'InferenceX 硬件结果';
export { size };
export const contentType = 'image/png';

export function generateStaticParams() {
  return getAllHardwarePages('zh').map((page) => ({ slug: page.slug }));
}

export default async function ZhOgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const entry = getHardwarePageBySlug(slug, 'zh');
  if (!entry) notFound();
  return renderSocialCard(articleCard(entry.meta, 'zh', 'hardware'));
}
