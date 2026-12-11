import type { Metadata } from 'next';

import { IntraChipCollectivesContent } from '@/components/ubenchx/trainium3/intra-chip-collectives/IntraChipCollectivesContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX：Trainium3 芯片内集合通信';
const DESCRIPTION =
  'AWS Trainium3 单颗芯片上的集合通信总线带宽：all-gather、all-reduce、reduce-scatter 和 all-to-all 跨四个逻辑 NeuronCore 运行，缓冲区分别位于 HBM 和 SBUF。';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/intra-chip-collectives'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/intra-chip-collectives`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3IntraChipCollectivesPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <IntraChipCollectivesContent />
      </div>
    </main>
  );
}
