import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { AgenticPointDetail } from '@/components/inference/agentic-point/agentic-point-detail';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { enAlternates } from '@/lib/i18n/i18n';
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
    title: 'Agentic Trace Detail | InferenceX',
    description: `Inspect request timelines, server metrics, aggregates, and logs for Agentic benchmark point #${id}.`,
    alternates: enAlternates(path),
    robots: { index: false },
    ...socialMetadata({
      title: 'AgentX Telemetry | InferenceX',
      description: 'AgentX benchmark runs with request timelines and cache behavior.',
      url: `${SITE_URL}${path}`,
      locale: 'en',
      images: [pageSocialImage(familyPath, 'en', 'AgentX Telemetry')],
    }),
  };
}

export default async function AgenticPointDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numericId = Number(id);
  if (!isPersistedBenchmarkId(numericId)) notFound();
  return <AgenticPointDetail id={numericId} />;
}
