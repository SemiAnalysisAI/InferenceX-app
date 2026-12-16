import { notFound } from 'next/navigation';

import { renderSocialCard, size } from '@/lib/seo/og-image-render';
import { compareDisplayLabel, parseCompareSlug } from '@/lib/compare/compare-slug';

export const alt = 'Chip performance-per-dollar inference benchmark comparison';
export { size };
export const contentType = 'image/png';

export function generateStaticParams(): { slug: string }[] {
  return [];
}

export default async function OgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const parsed = parseCompareSlug(slug);
  if (!parsed) notFound();

  const title = compareDisplayLabel(parsed.a, parsed.b);

  return renderSocialCard({
    art: 'compare',
    caption: `${parsed.model.label} · Performance per dollar`,
    title,
    locale: 'en',
  });
}
