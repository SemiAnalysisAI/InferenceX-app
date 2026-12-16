import { notFound } from 'next/navigation';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import { renderSocialCard, size } from '@/lib/seo/og-image-render';
import { parseCompareSlug } from '@/lib/compare/compare-slug';

export const alt = '芯片推理基准测试对比';
export { size };
export const contentType = 'image/png';

export function generateStaticParams(): { slug: string }[] {
  return [];
}

export default async function OgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const parsed = parseCompareSlug(slug);
  if (!parsed) notFound();

  const aLabel = HW_REGISTRY[parsed.a]?.label ?? parsed.a.toUpperCase();
  const bLabel = HW_REGISTRY[parsed.b]?.label ?? parsed.b.toUpperCase();
  const title = `${aLabel} 对比 ${bLabel}`;

  return renderSocialCard({
    art: 'compare',
    caption: `${parsed.model.label} · 芯片基准测试对比`,
    title,
    locale: 'zh',
  });
}
