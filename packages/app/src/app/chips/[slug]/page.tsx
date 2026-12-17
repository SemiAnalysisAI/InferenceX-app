import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';

import {
  ChipDetailContent,
  ChipProfileContent,
  ChipVsContent,
} from '@/components/chips/chip-page-sections';
import { getChipVsPage, type ChipVsPage } from '@/lib/catalog/chip-pages';
import { chipProfile, chipRouteParams } from '@/lib/catalog/chip-profiles';
import { enAlternates } from '@/lib/i18n/i18n';
import { AUTHOR_NAME, SITE_NAME, SITE_URL } from '@semianalysisai/inferencex-constants';
import {
  chipMetaDescription,
  chipProfileMetadata,
  chipVsMetaDescription,
  chipMetaTitle,
  chipVsMetaTitle,
} from '@/lib/seo/chip-meta';
import { socialMetadata } from '@/lib/seo/social-metadata';
import { catalogImage, chipCard } from '@/lib/seo/catalog-cards';

interface Props {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return chipRouteParams();
}

function vsKeywords(page: ChipVsPage): string[] {
  const a = page.a.label;
  const b = page.b.label;
  return [
    `${a} vs ${b}`,
    `${b} vs ${a}`,
    `${a} vs ${b} benchmark`,
    `${a} vs ${b} specs`,
    `${a} vs ${b} inference performance`,
    `${a} vs ${b} price`,
    `${a} GPU comparison`,
    'AI inference benchmarks',
  ];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;

  const profile = chipProfile(slug);
  if (profile) {
    const chip = profile.guide;
    if (!chip) return chipProfileMetadata(profile, 'en');
    const title = chipMetaTitle(chip, 'en');
    const description = chipMetaDescription(chip, 'en');
    const url = `${SITE_URL}/chips/${chip.slug}`;
    return {
      title,
      description,
      keywords: [...chip.keywords],
      authors: [{ name: AUTHOR_NAME }],
      alternates: enAlternates(`/chips/${chip.slug}`),
      ...socialMetadata({
        title: `${title} | ${SITE_NAME}`,
        description,
        url,
        locale: 'en',
        type: 'article',
        images: [catalogImage(`/chips/${profile.slug}`, chipCard(profile, 'en'))],
      }),
    };
  }

  const vsPage = getChipVsPage(slug);
  if (!vsPage) return {};
  const title = chipVsMetaTitle(vsPage, 'en');
  const description = chipVsMetaDescription(vsPage, 'en');
  const url = `${SITE_URL}/chips/${vsPage.slug}`;
  return {
    title,
    description,
    keywords: vsKeywords(vsPage),
    authors: [{ name: AUTHOR_NAME }],
    alternates: enAlternates(`/chips/${vsPage.slug}`),
    ...socialMetadata({
      title: `${title} | ${SITE_NAME}`,
      description,
      url,
      locale: 'en',
      type: 'article',
    }),
  };
}

export default async function ChipRoutePage({ params }: Props) {
  const { slug } = await params;

  const profile = chipProfile(slug);
  if (profile) {
    if (profile.slug !== slug) permanentRedirect(`/chips/${profile.slug}`);
    if (profile.guide) return <ChipDetailContent entry={profile.guide} locale="en" />;
    return <ChipProfileContent profile={profile} locale="en" />;
  }

  const vsPage = getChipVsPage(slug);
  if (!vsPage) notFound();
  return <ChipVsContent page={vsPage} locale="en" />;
}
