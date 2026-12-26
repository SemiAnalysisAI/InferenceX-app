import { MmaShapesContent } from '@/components/ubenchx/rubin/mma-shapes/MmaShapesContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Rubin MMA 形状';
const DESCRIPTION =
  'Vera Rubin NVL72 单 GPU 上各 tcgen05.mma 形状的每周期每 SM FLOPs，并与标称算力所需的速率对比。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/rubin/mma-shapes', 'zh');

export default function UbenchxRubinMmaShapesPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MmaShapesContent />
      </div>
    </main>
  );
}
