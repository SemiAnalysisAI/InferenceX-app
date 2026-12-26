import { MmaBestKContent } from '@/components/ubenchx/rubin/mma-best-k/MmaBestKContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Rubin 各 K 最佳 MMA';
const DESCRIPTION =
  'Vera Rubin NVL72 单 GPU 上各元素格式、各 K 下 tcgen05.mma 的最佳每周期每 SM FLOPs，并与 ISA 峰值对比。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/rubin/mma-best-k', 'zh');

export default function UbenchxRubinMmaBestKPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <MmaBestKContent />
      </div>
    </main>
  );
}
