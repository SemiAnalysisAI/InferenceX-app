import { describe, expect, it } from 'bun:test';

import { AUTHOR_HANDLE, OG_IMAGE, SITE_NAME, SITE_URL } from '@semianalysisai/inferencex-constants';

import { DEFAULT_SOCIAL_IMAGE, socialMetadata } from './social-metadata';

const base = {
  title: 'Page | InferenceX',
  description: 'About the page.',
  url: 'https://inferencex.semianalysis.com/about',
};

describe('socialMetadata', () => {
  it('points both cards at the page-specific server image', () => {
    const meta = socialMetadata({ ...base, locale: 'en' });
    const image = {
      url: `${SITE_URL}/social-card/en/about`,
      width: 1200,
      height: 630,
      alt: base.title,
    };
    expect(meta.openGraph).toMatchObject({
      ...base,
      siteName: SITE_NAME,
      locale: 'en_US',
      type: 'website',
      images: [image],
    });
    expect(DEFAULT_SOCIAL_IMAGE.url).toBe(OG_IMAGE);
    expect(meta.twitter).toMatchObject({
      card: 'summary_large_image',
      title: base.title,
      description: base.description,
      images: [image],
      site: AUTHOR_HANDLE,
      creator: AUTHOR_HANDLE,
    });
  });

  it('uses the zh_CN og:locale and keeps an explicit entity image and article type', () => {
    const image = { url: 'https://inferencex.semianalysis.com/x.png', width: 1200, height: 630 };
    const meta = socialMetadata({ ...base, locale: 'zh', images: [image], type: 'article' });
    expect(meta.openGraph).toMatchObject({ locale: 'zh_CN', type: 'article', images: [image] });
    expect(meta.twitter).toMatchObject({ images: [image] });
  });

  it('treats an empty image list as missing', () => {
    const meta = socialMetadata({ ...base, locale: 'en', images: [] });
    expect(meta.openGraph).toMatchObject({ images: [{ url: `${SITE_URL}/social-card/en/about` }] });
  });

  it('drops /zh from the card route while keeping the localized page URL', () => {
    const meta = socialMetadata({ ...base, url: `${SITE_URL}/zh/about`, locale: 'zh' });
    expect(meta.openGraph).toMatchObject({
      url: `${SITE_URL}/zh/about`,
      images: [{ url: `${SITE_URL}/social-card/zh/about` }],
    });
  });

  it('keeps query and fragment values out of the image URL', () => {
    const meta = socialMetadata({
      ...base,
      url: `${SITE_URL}/about?secret=example#section`,
      locale: 'en',
    });
    expect(meta.openGraph).toMatchObject({
      images: [{ url: `${SITE_URL}/social-card/en/about` }],
    });
  });

  it('pairs a localized cover video with the still and keeps it off other tests', () => {
    const page = { ...base, locale: 'zh' as const };
    const dashboard = socialMetadata({ ...page, url: '/zh/ubx/mem-bw?gpu=B200' });
    expect(dashboard.openGraph).toMatchObject({
      videos: [{ url: `${SITE_URL}/brand/clips/hbm-bandwidth-zh.mp4`, type: 'video/mp4' }],
    });
    expect(dashboard.twitter).toMatchObject({
      images: [{ url: `${SITE_URL}/social-card/zh/ubx/mem-bw` }],
    });
    const other = socialMetadata({ ...page, url: '/zh/ubx/blackwell/mma' });
    expect(other.openGraph?.videos).toBeUndefined();
  });
});
