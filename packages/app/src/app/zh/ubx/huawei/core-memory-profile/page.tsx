import { CoreMemoryProfileContent } from '@/components/ubenchx/huawei/core-memory-profile/CoreMemoryProfileContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX：Ascend 950PR 核心访存特征';
// zh pending: the Chinese description is written in the final translation pass.
const DESCRIPTION =
  'Huawei Ascend 950PR Cube and Vector core memory-access profiles, in raw SYS_CNT ticks.';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/huawei/core-memory-profile',
  'zh',
);

export default function UbenchxHuaweiCoreMemoryProfilePageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <CoreMemoryProfileContent />
      </div>
    </main>
  );
}
