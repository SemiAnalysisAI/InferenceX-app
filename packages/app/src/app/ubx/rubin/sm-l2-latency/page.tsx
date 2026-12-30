import { SmL2LatencyContent } from '@/components/ubenchx/rubin/sm-l2-latency/SmL2LatencyContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Rubin SM-to-SM Latency';
const DESCRIPTION =
  'The SM-to-SM L2 latency difference heatmap of one Vera Rubin NVL72 GPU, by GPC and die.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/rubin/sm-l2-latency', 'en');

export default function UbenchxRubinSmL2LatencyPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <SmL2LatencyContent />
      </div>
    </main>
  );
}
