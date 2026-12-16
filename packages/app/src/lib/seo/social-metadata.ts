import type { Metadata } from 'next';

import {
  AUTHOR_HANDLE,
  OG_IMAGE,
  SITE_NAME,
  SITE_TITLE,
  SITE_URL,
} from '@semianalysisai/inferencex-constants';

import { type Locale, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { socialPagePath, socialVideoPath } from './social-video';

export interface SocialImage {
  url: string;
  width?: number;
  height?: number;
  alt?: string;
}

export const DEFAULT_SOCIAL_IMAGE: SocialImage = {
  url: OG_IMAGE,
  width: 1200,
  height: 630,
  alt: SITE_TITLE,
};

export const VIDEO_SOCIAL_IMAGE = { url: '/og-vgx.jpg', width: 1200, height: 630 };

export function pageSocialImage(path: string, locale: Locale, alt: string): SocialImage {
  if (path === '/feedback') return DEFAULT_SOCIAL_IMAGE;
  return {
    url: `${SITE_URL}/social-card/${locale}${path === '/' ? '' : path}`,
    width: 1200,
    height: 630,
    alt,
  };
}

export function socialMetadata(opts: {
  title: string;
  description: string;
  url: string;
  locale: 'en' | 'zh';
  images?: SocialImage[];
  type?: 'website' | 'article';
}): Pick<Metadata, 'openGraph' | 'twitter'> {
  const pageUrl = new URL(opts.url, SITE_URL);
  const local = pageUrl.origin === new URL(SITE_URL).origin;
  const enPath = socialPagePath(pageUrl.pathname, opts.locale);
  const images =
    opts.images && opts.images.length > 0
      ? opts.images
      : local
        ? [pageSocialImage(enPath, opts.locale, opts.title)]
        : [DEFAULT_SOCIAL_IMAGE];
  const video = local ? socialVideoPath(pageUrl.pathname, opts.locale) : undefined;
  return {
    openGraph: {
      title: opts.title,
      description: opts.description,
      url: opts.url,
      siteName: SITE_NAME,
      locale: opts.locale === 'zh' ? ZH_OG_LOCALE : 'en_US',
      type: opts.type ?? 'website',
      images,
      videos: video
        ? [{ url: SITE_URL + video, type: 'video/mp4', width: 1200, height: 630 }]
        : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title: opts.title,
      description: opts.description,
      images,
      site: AUTHOR_HANDLE,
      creator: AUTHOR_HANDLE,
    },
  };
}
