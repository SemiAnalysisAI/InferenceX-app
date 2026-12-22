import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { AgenticPointDetail } from '@/components/inference/agentic-point/agentic-point-detail';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { zhAlternates } from '@/lib/i18n/i18n';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';
import { pageSocialImage, socialMetadata } from '@/lib/seo/social-metadata';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const familyPath = `${getDashboardRoute('inference').path}/agentic`;
  const path = `${familyPath}/${id}`;
  return {
    title: 'Agentic trace 详情 | InferenceX',
    description: `查看 Agentic 基准测试数据点 #${id} 的请求时间线、服务器指标、聚合数据与日志。`,
    alternates: zhAlternates(path),
    robots: { index: false },
    ...socialMetadata({
      title: 'AgentX 遥测数据 | InferenceX',
      description: '浏览 AgentX 基准运行的请求时间线与缓存行为。',
      url: `${SITE_URL}/zh${path}`,
      locale: 'zh',
      images: [pageSocialImage(familyPath, 'zh', 'AgentX 遥测数据')],
    }),
  };
}

export default async function ZhAgenticPointDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numericId = Number(id);
  if (!isPersistedBenchmarkId(numericId)) notFound();
  return <AgenticPointDetail id={numericId} />;
}
