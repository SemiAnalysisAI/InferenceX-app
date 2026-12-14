import type { Metadata } from 'next';

import { HeatmapContent } from '@/components/ubenchx/trainium3/heatmap/HeatmapContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX：Trainium3 延迟与带宽热力图';
const DESCRIPTION =
  'Amazon Trainium3 热力图：单颗芯片内任意两个 NeuronCore 之间，以及单个节点和整台 UltraServer 内任意两颗芯片之间实测的延迟与带宽。';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/heatmap'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/heatmap`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3HeatmapPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <HeatmapContent />
      </div>
    </main>
  );
}
