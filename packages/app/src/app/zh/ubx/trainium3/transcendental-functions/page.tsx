import type { Metadata } from 'next';

import { TranscendentalFunctionsContent } from '@/components/ubenchx/trainium3/transcendental-functions/TranscendentalFunctionsContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX：Trainium3 超越函数';
const DESCRIPTION =
  'Amazon Trainium3 单个 NeuronCore 上，Vector Engine 与 Scalar Engine 的 softmax exp 和激活函数吞吐量随指令宽度（fdim）的变化。';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/transcendental-functions'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/transcendental-functions`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3TranscendentalFunctionsPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TranscendentalFunctionsContent />
      </div>
    </main>
  );
}
