import { LatencySweepContent } from '@/components/ubenchx/rubin/latency-sweep/LatencySweepContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Rubin Latency Sweep';
const DESCRIPTION =
  'Pointer chase latency per hop against list size on one Vera Rubin NVL72 GPU, by locality domain.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/rubin/latency-sweep', 'en');

export default function UbenchxRubinLatencySweepPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <LatencySweepContent />
      </div>
    </main>
  );
}
