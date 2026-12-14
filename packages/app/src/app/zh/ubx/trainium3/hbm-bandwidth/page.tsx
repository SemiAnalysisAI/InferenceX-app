import type { Metadata } from 'next';

import { HbmBandwidthContent } from '@/components/ubenchx/trainium3/hbm-bandwidth/HbmBandwidthContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX：Trainium3 HBM 带宽';
const DESCRIPTION =
  'Amazon Trainium3 的 HBM 带宽：分别使用静态、硬件生成和软件生成的描述符进行 DMA load 与 store，覆盖单个 NeuronCore 和八个 NeuronCore 同时运行两种情况。';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/hbm-bandwidth'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/hbm-bandwidth`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3HbmBandwidthPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <HbmBandwidthContent />
      </div>
    </main>
  );
}
