import { TopologyContent } from '@/components/ubenchx/trainium3/topology/TopologyContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Trainium3 UltraServer 拓扑';
const DESCRIPTION =
  'Amazon Trainium3 UltraServer 拓扑：可交互的整机模型，覆盖全部 512 个 NeuronCore，并给出每一类链路实测的延迟与带宽。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/trainium3/topology', 'zh');

export default function UbenchxTrainium3TopologyPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TopologyContent />
      </div>
    </main>
  );
}
