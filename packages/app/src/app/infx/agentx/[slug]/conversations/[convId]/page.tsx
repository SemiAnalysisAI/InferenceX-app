import { Suspense } from 'react';
import type { Metadata } from 'next';

import { ConversationView } from '@/components/datasets/conversation-view';
import { enAlternates } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';
import { pageSocialImage, socialMetadata } from '@/lib/seo/social-metadata';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

interface Props {
  params: Promise<{ slug: string; convId: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, convId } = await params;
  const short = convId.slice(0, 12);
  const title = `Conversation ${short} | ${slug}`;
  const description = `Per-turn token flamegraph (cached prefix vs uncached input vs output) for conversation ${short} in the ${slug} agentic trace dataset.`;
  const path = `${AGENTX_ROUTE.path}/${slug}/conversations/${encodeURIComponent(convId)}`;
  return {
    title,
    description,
    alternates: enAlternates(path),
    robots: { index: false },
    ...socialMetadata({
      title: 'AgentX Methodology and Datasets | InferenceX',
      description: 'Explore AgentX datasets and per-conversation flamegraphs.',
      url: `${SITE_URL}${path}`,
      locale: 'en',
      images: [pageSocialImage(AGENTX_ROUTE.path, 'en', 'AgentX methodology and datasets')],
    }),
  };
}

export default async function ConversationPage({ params }: Props) {
  const { slug, convId } = await params;
  return (
    <main className="relative">
      <div className="container mx-auto min-h-svh px-4 lg:px-8">
        <Suspense>
          <ConversationView slug={slug} convId={convId} />
        </Suspense>
      </div>
    </main>
  );
}
