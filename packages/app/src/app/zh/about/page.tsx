import type { Metadata } from 'next';

import { AboutArticle } from '@/components/about/about-article';
import { ABOUT_CONTENT } from '@/components/about/about-content';
import { zhAlternates } from '@/lib/i18n/i18n';
import { socialMetadata } from '@/lib/seo/social-metadata';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const about = ABOUT_CONTENT.zh;

export const metadata: Metadata = {
  title: '关于',
  description: about.summary,
  alternates: zhAlternates('/about'),
  ...socialMetadata({
    title: '关于 | InferenceX',
    description: about.summary,
    url: `${SITE_URL}/zh/about`,
    locale: 'zh',
  }),
};

export default function AboutPageZh() {
  return <AboutArticle locale="zh" />;
}
