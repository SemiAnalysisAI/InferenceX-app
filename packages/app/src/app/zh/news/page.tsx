import type { Metadata } from 'next';

import { NewsIndexContent } from '@/components/news/news-index-content';
import { UivSlot } from '@/components/redesign/uiv-slot';
import { zhAlternates } from '@/lib/i18n/i18n';
import { SITE_URL, SITE_NAME } from '@semianalysisai/inferencex-constants';
import { socialMetadata } from '@/lib/seo/social-metadata';

export const metadata: Metadata = {
  title: '动态',
  description: `${SITE_NAME} 的重要更新：仪表板上新增的硬件、模型和基准测试结果，也可通过 RSS 订阅。`,
  alternates: {
    ...zhAlternates('/news'),
    types: { 'application/rss+xml': `${SITE_URL}/news/feed.xml` },
  },
  ...socialMetadata({
    title: `动态 | ${SITE_NAME}`,
    description: 'InferenceX 仪表板上新增的硬件、模型和基准测试结果。',
    url: `${SITE_URL}/zh/news`,
    locale: 'zh',
  }),
};

export default function ZhNewsPage() {
  return (
    <main className="relative">
      <UivSlot slot="band" page="news" locale="zh" />
      <NewsIndexContent locale="zh" />
    </main>
  );
}
