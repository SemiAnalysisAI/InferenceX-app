import type { Metadata } from 'next';

import { TopologyContent } from '@/components/ubenchx/trainium3/topology/TopologyContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX：Trainium3 UltraServer 拓扑';
const DESCRIPTION =
  'Amazon Trainium3 UltraServer 拓扑：可交互的整机模型，覆盖全部 512 个 NeuronCore，并给出每一类链路实测的延迟与带宽。';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/topology'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/topology`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3TopologyPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TopologyContent />
      </div>
    </main>
  );
}
