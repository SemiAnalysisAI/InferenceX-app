import { SmL2LatencyContent } from '@/components/ubenchx/rubin/sm-l2-latency/SmL2LatencyContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Rubin SM 间延迟';
const DESCRIPTION = 'Vera Rubin NVL72 单 GPU 各 SM 之间 L2 延迟差异的热力图，按 GPC 和 die 排列。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/rubin/sm-l2-latency', 'zh');

export default function UbenchxRubinSmL2LatencyPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <SmL2LatencyContent />
      </div>
    </main>
  );
}
