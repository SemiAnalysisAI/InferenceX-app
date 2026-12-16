import { notFound } from 'next/navigation';

import { getAllPosts, getPostBySlug } from '@/lib/blog/blog';
import { articleCard } from '@/lib/seo/article-card';
import { renderSocialCard, size } from '@/lib/seo/og-image-render';

export const alt = 'InferenceX Articles';
export { size };
export const contentType = 'image/png';

export function generateStaticParams() {
  return getAllPosts().map((post) => ({ slug: post.slug }));
}

export default async function OgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const entry = getPostBySlug(slug, 'en');
  if (!entry) notFound();
  return renderSocialCard(articleCard(entry.meta, 'en', 'research'));
}
