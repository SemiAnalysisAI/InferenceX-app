import { HbmBandwidthContent } from '@/components/ubenchx/trainium3/hbm-bandwidth/HbmBandwidthContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Trainium3 HBM 带宽';
const DESCRIPTION =
  'Amazon Trainium3 的 HBM 带宽：分别使用静态、硬件生成和软件生成的描述符进行 DMA load 与 store，覆盖单个 NeuronCore 和八个 NeuronCore 同时运行两种情况。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/trainium3/hbm-bandwidth', 'zh');

export default function UbenchxTrainium3HbmBandwidthPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <HbmBandwidthContent />
      </div>
    </main>
  );
}
