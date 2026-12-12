import type { Metadata } from 'next';

import { IntraLncCommunicationContent } from '@/components/ubenchx/trainium3/intra-lnc-communication/IntraLncCommunicationContent';
import { Trn3Shell } from '@/components/ubenchx/trainium3/Trn3Page';
import { zhAlternates, ZH_OG_LOCALE } from '@/lib/i18n/i18n';
import { SITE_URL } from '@semianalysisai/inferencex-constants';

const TITLE = 'uBenchX：Trainium3 LNC 内通信';
const DESCRIPTION =
  'AWS Trainium3 在 LNC=2 下，同一逻辑 NeuronCore 的两个 NeuronCore 之间通过 sendrecv、sendrecv_compute 和共享 HBM 交换数据的延迟与带宽。';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: zhAlternates('/ubx/trainium3/intra-lnc-communication'),
  robots: { index: false, follow: false },
  openGraph: {
    title: `${TITLE} | InferenceX`,
    description: DESCRIPTION,
    url: `${SITE_URL}/zh/ubx/trainium3/intra-lnc-communication`,
    locale: ZH_OG_LOCALE,
  },
  twitter: { title: `${TITLE} | InferenceX`, description: DESCRIPTION },
};

export default function UbenchxTrainium3IntraLncCommunicationPageZh() {
  return (
    <Trn3Shell current="intra-lnc-communication">
      <IntraLncCommunicationContent />
    </Trn3Shell>
  );
}
