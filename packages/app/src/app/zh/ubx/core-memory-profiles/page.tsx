import { permanentRedirect } from 'next/navigation';

import { huaweiTestPath } from '@/components/ubenchx/huawei/tests';

export default function LegacyCoreMemoryProfilesPageZh() {
  permanentRedirect(`/zh${huaweiTestPath('core-memory-profile')}`);
}
