// Video only: kept out of `modeled-system-power` so the routes that model token rows do not
// ship it; `video-powerx` loads it on /pwx.
import {
  estimateUnits,
  powerSystem,
  powerUnitGpuCount,
  type SystemPowerEstimate,
  unavailable,
} from '@/lib/power/modeled-system-power';
import type { SystemPowerOperatingState } from '@/lib/power/system-power-model';

/**
 * The model has no video state. Video serving is GPU-bound on one host, so video is modeled
 * in the fixed-sequence state with no scale-out network (an assumption, not a calibration).
 */
export const VIDEO_OPERATING_STATE: SystemPowerOperatingState = {
  workload: 'fixed-seq-len',
  scaleOut: false,
};

/**
 * IT and facility power for one VideoGenX deployment on one host, from its measured W per
 * GPU. History records no CPU telemetry, so the CPUs are modeled; a deployment smaller than
 * the host is its share of the host, as for tokens. `pue` overrides the facility PUE.
 */
export function modelVideoSystemPower(
  hardware: string,
  gpuCount: number,
  wattsPerGpu: number,
  pue?: number,
): SystemPowerEstimate {
  const system = powerSystem(hardware.toLowerCase());
  if (!system) return unavailable('hardware');
  if (!(Number.isFinite(wattsPerGpu) && wattsPerGpu > 0)) return unavailable('telemetry');
  const unitGpuCount = powerUnitGpuCount(system);
  if (!(Number.isSafeInteger(gpuCount) && gpuCount > 0)) return unavailable('gpu-count');
  if (gpuCount > unitGpuCount) return unavailable('topology');
  return estimateUnits(
    system,
    [{ measuredGpus: gpuCount, modelInputWatts: wattsPerGpu * unitGpuCount }],
    VIDEO_OPERATING_STATE,
    null,
    {
      gpuCount,
      measuredGpuWattsPerGpu: wattsPerGpu,
      telemetryBasis: 'video-history',
      topologyBasis: 'single-node',
      ...(pue === undefined ? {} : { pue }),
    },
  );
}
