import { TopologyContent } from '@/components/ubenchx/trainium3/topology/TopologyContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Trainium3 UltraServer Topology';
const DESCRIPTION =
  'Amazon Trainium3 UltraServer topology: an interactive model of its 512 NeuronCores with the measured latency and bandwidth of every class of link.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/trainium3/topology', 'en');

export default function UbenchxTrainium3TopologyPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TopologyContent />
      </div>
    </main>
  );
}
