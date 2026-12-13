import { permanentRedirect } from 'next/navigation';

import { blackwellTestPath } from '@/components/ubenchx/blackwell/tests';

export default function LegacySmL2Page() {
  permanentRedirect(`/zh${blackwellTestPath('core-memory-profile')}`);
}
