import { CoreMemoryProfileContent } from '@/components/ubenchx/huawei/core-memory-profile/CoreMemoryProfileContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

const TITLE = 'uBenchX: Ascend 950PR Core Memory-Access Profile';
const DESCRIPTION =
  'Huawei Ascend 950PR Cube and Vector core memory-access profiles in raw SYS_CNT ticks, with one active core and with concurrent launches.';

export const metadata = ubenchxMetadata(
  TITLE,
  DESCRIPTION,
  '/ubx/huawei/core-memory-profile',
  'en',
);

export default function UbenchxHuaweiCoreMemoryProfilePage() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <CoreMemoryProfileContent />
      </div>
    </main>
  );
}
