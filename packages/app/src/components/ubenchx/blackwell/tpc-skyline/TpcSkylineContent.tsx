'use client';

import { SmL2Content } from '../../SmL2Heatmap';
import { TpcGroupings } from '../../TpcGroupings';
import { UbenchxHub } from '../../UbenchxHub';
import { TPC_SKYLINE_RESULT } from './result';

/**
 * The Blackwell TPC Skyline page: the measured TPC groupings, then the SM-to-SM L2 latency
 * difference heatmap of the B200. Both parts draw the result the read-only API serves.
 */
export function TpcSkylineContent() {
  return (
    <div className="flex flex-col gap-4">
      <UbenchxHub hardware="blackwell" current="tpc-skyline" />
      <TpcGroupings results={TPC_SKYLINE_RESULT.tpcSkyline.gpus} />
      <SmL2Content views={TPC_SKYLINE_RESULT.smL2Distance.gpus} roundColorTicks />
    </div>
  );
}
