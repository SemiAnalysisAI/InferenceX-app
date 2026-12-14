import type { Metadata } from 'next';

import { SystolicArrayContent } from '@/components/ubenchx/trainium3/systolic-array/SystolicArrayContent';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX：Trainium3 脉动阵列模型';
const DESCRIPTION =
  '逐步演示 Amazon Trainium3 的 Tensor Engine 如何在 weight-stationary 脉动阵列上完成一次矩阵乘法。这是示意模型，并非实测数据。';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/systolic-array'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/systolic-array`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3SystolicArrayPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <SystolicArrayContent />
      </div>
    </main>
  );
}
