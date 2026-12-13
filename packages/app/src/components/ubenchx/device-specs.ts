import { TRAINIUM3_CHIP_KEY, TRAINIUM3_CORE_KEY } from './trainium3-keys';
import type { UbenchxRunMetadata } from './ubenchx-data';
import type { UbenchxViewResult } from './ubenchx-transform';

/** The software stack shown in the device table's Runtime column. */
export function runtimeLabel(metadata: UbenchxRunMetadata): string {
  if (metadata.cann) return `CANN ${metadata.cann} · torch_npu ${metadata.torchNpu}`;
  if (metadata.nki) return `NKI ${metadata.nki} · ${metadata.runtimeLib}`;
  return `Triton ${metadata.triton}`;
}

/** One row of the device table under the HBM Bandwidth chart. */
export interface UbenchxDeviceSpec {
  readonly device: string;
  readonly hardware: string;
  readonly driver: string;
  readonly runtime: string;
}

/** The device both Trainium3 series measure: the name of their shared row. */
export const TRAINIUM3_DEVICE = 'Trainium3';

/** The device a series measures, for the series that are not a device of their own. */
const SERIES_DEVICE: Readonly<Record<string, string>> = {
  [TRAINIUM3_CHIP_KEY]: TRAINIUM3_DEVICE,
  [TRAINIUM3_CORE_KEY]: TRAINIUM3_DEVICE,
};

/**
 * The rows of the device table, in series order. Series that measure one device share a row named
 * for the device when they ran on the same hardware, driver and runtime (the two Trainium3 series:
 * one chip, and one NeuronCore of it). If they ever differ, each keeps a row under its own name.
 */
export function deviceSpecs(
  results: readonly Pick<UbenchxViewResult, 'gpu' | 'metadata'>[],
): UbenchxDeviceSpec[] {
  const specs = results.map(({ gpu, metadata }) => ({
    device: gpu,
    hardware: metadata.gpu,
    driver: metadata.driver,
    runtime: runtimeLabel(metadata),
  }));
  const sameStack = (a: UbenchxDeviceSpec, b: UbenchxDeviceSpec) =>
    a.hardware === b.hardware && a.driver === b.driver && a.runtime === b.runtime;
  const shared = new Set<string>();
  const rows: UbenchxDeviceSpec[] = [];
  for (const spec of specs) {
    const device = SERIES_DEVICE[spec.device];
    const siblings = specs.filter((other) => device && SERIES_DEVICE[other.device] === device);
    if (!device || !siblings.every((other) => sameStack(other, spec))) {
      rows.push(spec);
    } else if (!shared.has(device)) {
      shared.add(device);
      rows.push({ ...spec, device });
    }
  }
  return rows;
}
