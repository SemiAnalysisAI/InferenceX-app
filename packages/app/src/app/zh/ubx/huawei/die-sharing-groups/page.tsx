import { DieSharingGroupsContent } from '@/components/ubenchx/huawei/die-sharing-groups/DieSharingGroupsContent';
import { ubenchxMetadata } from '@/lib/routing/ubenchx-meta';

// zh pending: the Chinese copy is written in one pass once the English is settled.
const TITLE = 'uBenchX: Ascend 950PR Die Sharing Groups';
const DESCRIPTION =
  'Huawei Ascend 950PR die sharing groups: the subsystems of the two AI dies by sharing group. Positions are schematic.';

export const metadata = ubenchxMetadata(TITLE, DESCRIPTION, '/ubx/huawei/die-sharing-groups', 'zh');

export default function UbenchxHuaweiDieSharingGroupsPageZh() {
  return (
    <main className="relative">
      <div className="container mx-auto px-4 lg:px-8">
        <DieSharingGroupsContent />
      </div>
    </main>
  );
}
