'use client';

import { SmL2Content } from '../../SmL2Heatmap';
import { UbenchxHub } from '../../UbenchxHub';
import { B200_CORE_PROFILE_GPU } from './result';

export function CoreMemoryProfileContent() {
  return (
    <div className="flex flex-col gap-4">
      <UbenchxHub hardware="blackwell" current="core-memory-profile" />
      <SmL2Content gpu={B200_CORE_PROFILE_GPU} />
    </div>
  );
}
