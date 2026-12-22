import { permanentRedirect } from 'next/navigation';

import { huaweiTestPath } from '@/components/ubenchx/huawei/tests';

/** The combined page is gone: each profile is under its hardware's set. The old URL opens Huawei's. */
export default function LegacyCoreMemoryProfilesPage() {
  permanentRedirect(huaweiTestPath('core-memory-profile'));
}
