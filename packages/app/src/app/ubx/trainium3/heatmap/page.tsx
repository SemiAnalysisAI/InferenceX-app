import { HeatmapContent } from '@/components/ubenchx/trainium3/heatmap/HeatmapContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Trainium3 Latency and Bandwidth Heatmaps';
const DESCRIPTION =
  'Amazon Trainium3 heatmaps: measured latency and bandwidth between every two NeuronCores of a chip and every two chips of a node and an UltraServer.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/trainium3/heatmap', 'en');

export default function UbenchxTrainium3HeatmapPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <HeatmapContent />
      </div>
    </main>
  );
}
