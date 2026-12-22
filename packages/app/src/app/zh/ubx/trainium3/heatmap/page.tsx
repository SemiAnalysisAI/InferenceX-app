import { HeatmapContent } from '@/components/ubenchx/trainium3/heatmap/HeatmapContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Trainium3 延迟与带宽热力图';
const DESCRIPTION =
  'Amazon Trainium3 热力图：单颗芯片内任意两个 NeuronCore 之间，以及单个节点和整台 UltraServer 内任意两颗芯片之间实测的延迟与带宽。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/trainium3/heatmap', 'zh');

export default function UbenchxTrainium3HeatmapPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <HeatmapContent />
      </div>
    </main>
  );
}
