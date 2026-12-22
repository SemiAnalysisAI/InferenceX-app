import { TpcSkylineContent } from '@/components/ubenchx/TpcSkylineContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：TPC Skyline 与 SKU 配置';
const DESCRIPTION =
  '展示 NVIDIA GPU 实测 TPC per GPC 分组，以及 Huawei 950PR 各 SKU 的核心数、频率、内存和缓存配置。';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/tpc-skyline', 'zh');

export default function UbenchxTpcSkylinePageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <TpcSkylineContent />
      </div>
    </main>
  );
}
