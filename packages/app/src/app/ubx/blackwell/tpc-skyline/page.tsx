import { TpcSkylineContent } from '@/components/ubenchx/blackwell/tpc-skyline/TpcSkylineContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Blackwell SM-to-SM Latency';
const DESCRIPTION =
  'The SM-to-SM L2 latency difference heatmap of the Blackwell B200, by GPC and die, with its measured TPC skyline.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/tpc-skyline', 'en');

export default function UbenchxBlackwellTpcSkylinePage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TpcSkylineContent />
      </div>
    </main>
  );
}
