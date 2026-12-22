import { IntraLncCommunicationContent } from '@/components/ubenchx/trainium3/intra-lnc-communication/IntraLncCommunicationContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Trainium3 LNC 内通信';
const DESCRIPTION =
  'Amazon Trainium3 在 LNC=2 下，同一逻辑 NeuronCore 的两个 NeuronCore 之间通过 sendrecv、sendrecv_compute 和共享 HBM 交换数据的延迟与带宽。';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/trainium3/intra-lnc-communication',
  'zh',
);

export default function UbenchxTrainium3IntraLncCommunicationPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <IntraLncCommunicationContent />
      </div>
    </main>
  );
}
