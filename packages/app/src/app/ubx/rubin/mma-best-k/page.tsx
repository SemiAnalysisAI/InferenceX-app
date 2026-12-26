import { MmaBestKContent } from '@/components/ubenchx/rubin/mma-best-k/MmaBestKContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Rubin MMA Best per K';
const DESCRIPTION =
  'The best tcgen05.mma FLOPs per cycle per SM at each element format and K on one Vera Rubin NVL72 GPU, against the ISA peak.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/rubin/mma-best-k', 'en');

export default function UbenchxRubinMmaBestKPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MmaBestKContent />
      </div>
    </main>
  );
}
