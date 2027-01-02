import type { Metadata } from 'next';

import { AgentXMethodology } from '@/components/datasets/agentx-methodology';
import { JsonLd } from '@/components/seo/json-ld';
import { enAlternates } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { socialMetadata } from '@/lib/seo/social-metadata';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

const DESCRIPTION =
  'AgentX replays workload shapes derived from opt-in Claude Code sessions. Explore its methodology, distributions, and per-conversation flamegraphs.';

export const metadata: Metadata = {
  title: 'AgentX Methodology and Datasets',
  description: DESCRIPTION,
  alternates: enAlternates(AGENTX_ROUTE.path),
  ...socialMetadata({
    title: 'AgentX Methodology and Datasets | InferenceX',
    description: DESCRIPTION,
    url: `${SITE_URL}${AGENTX_ROUTE.path}`,
    locale: 'en',
  }),
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  name: 'InferenceX AgentX Datasets',
  description: DESCRIPTION,
  url: `${SITE_URL}${AGENTX_ROUTE.path}`,
};

export default function AgentXPage() {
  return (
    <main className="relative">
      <JsonLd data={jsonLd} />
      <AgentXMethodology locale="en" />
    </main>
  );
}
