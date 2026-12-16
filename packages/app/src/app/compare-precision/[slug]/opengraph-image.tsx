import { notFound } from 'next/navigation';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import { renderSocialCard, size } from '@/lib/seo/og-image-render';
import {
  canonicalPrecisionCompareSlug,
  parsePrecisionCompareSlug,
  precisionDisplayLabel,
} from '@/lib/compare/compare-variant-slug';

export const alt = 'Chip precision inference benchmark comparison';
export { size };
export const contentType = 'image/png';

export function generateStaticParams(): { slug: string }[] {
  return [];
}

export default async function OgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const parsed = parsePrecisionCompareSlug(slug);
  if (
    !parsed ||
    canonicalPrecisionCompareSlug(parsed.model.slug, parsed.gpu, parsed.precA, parsed.precB) !==
      slug.toLowerCase()
  ) {
    notFound();
  }

  const gpuLabel = HW_REGISTRY[parsed.gpu]?.label ?? parsed.gpu.toUpperCase();
  const aLabel = precisionDisplayLabel(parsed.precA);
  const bLabel = precisionDisplayLabel(parsed.precB);
  const title = `${gpuLabel}: ${aLabel} vs ${bLabel}`;

  return renderSocialCard({
    art: 'compare',
    caption: `${parsed.model.label} · Precision comparison`,
    title,
    locale: 'en',
  });
}
