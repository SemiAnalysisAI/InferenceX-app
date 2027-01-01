'use client';

import { HuaweiSkuConfigurations } from './HuaweiSkuConfigurations';
import { TpcGroupings } from './TpcGroupings';
import { UbenchxHub } from './UbenchxHub';
import { TPC_SKYLINE_RUNS } from './tpc-skyline-data';
import { transformTpcSkylineRun } from './tpc-skyline-transform';

const RESULTS = Object.entries(TPC_SKYLINE_RUNS).map(([key, run]) =>
  transformTpcSkylineRun(key, run),
);

/**
 * The cross-hardware TPC Skyline page: the measured TPC groupings of NVIDIA GPUs, then the Huawei
 * 950PR SKU configurations. The Blackwell set's TPC Skyline page shows the same groupings above
 * the SM-to-SM heatmap of the B200.
 */
export function TpcSkylineContent() {
  return (
    <div className="flex flex-col gap-4">
      <UbenchxHub current="tpc-skyline" comparison={{ count: RESULTS.length, device: 'NVIDIA' }} />
      <TpcGroupings results={RESULTS} />
      <HuaweiSkuConfigurations />
    </div>
  );
}
