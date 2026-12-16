import { TpcSkylineContent } from '@/components/ubenchx/blackwell/tpc-skyline/TpcSkylineContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Blackwell SM 间延迟';
const DESCRIPTION =
  'Blackwell B200 各 SM 之间 L2 延迟差异的热力图，按 GPC 和 die 排列，并标出其实测 TPC Skyline。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/blackwell/tpc-skyline', 'zh');

export default function UbenchxBlackwellTpcSkylinePageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TpcSkylineContent />
      </div>
    </main>
  );
}
