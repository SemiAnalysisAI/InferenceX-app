import { LatencySweepContent } from '@/components/ubenchx/rubin/latency-sweep/LatencySweepContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Rubin 延迟扫描';
const DESCRIPTION = 'Vera Rubin NVL72 单 GPU 上每跳指针追踪延迟随链表大小的变化，按局部性域区分。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/rubin/latency-sweep', 'zh');

export default function UbenchxRubinLatencySweepPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <LatencySweepContent />
      </div>
    </main>
  );
}
