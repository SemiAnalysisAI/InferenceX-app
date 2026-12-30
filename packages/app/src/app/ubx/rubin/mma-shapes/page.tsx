import { MmaShapesContent } from '@/components/ubenchx/rubin/mma-shapes/MmaShapesContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Rubin MMA Shapes';
const DESCRIPTION =
  'FLOPs per cycle per SM for every tcgen05.mma shape on one Vera Rubin NVL72 GPU, against what the marketed rate would need.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/rubin/mma-shapes', 'en');

export default function UbenchxRubinMmaShapesPage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MmaShapesContent />
      </div>
    </main>
  );
}
