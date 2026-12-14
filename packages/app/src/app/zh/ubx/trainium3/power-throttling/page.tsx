import type { Metadata } from 'next';

import { PowerThrottlingContent } from '@/components/ubenchx/trainium3/power-throttling/PowerThrottlingContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX：Trainium3 功耗降频';
const DESCRIPTION =
  'Amazon Trainium3 各精度下的 TensorE 利用率与降频水平：单个 NeuronCore 独立运行与八个同时运行，覆盖 2.4 GHz 和 2.0 GHz 两种时钟，并可查看每次运行随时间的变化。';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/power-throttling'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/power-throttling`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3PowerThrottlingPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <PowerThrottlingContent />
      </div>
    </main>
  );
}
