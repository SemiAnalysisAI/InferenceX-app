// SPDX-License-Identifier: GPL-3.0-only

import { type Details, Provenance } from '../../../base';
import { FixedPowerComponent } from './base';

const RACK_NVLINK6_SWITCH = new Provenance({
  profile_id: 'rack-nvlink6-switch',
  version: '2',
  kind: 'assumed',
  source: 'NVIDIA DGX VR NVL72 user guide: 4 NVSwitch ASICs with 72 NVLink 6 ports per tray',
  input_boundary: 'One rack NVSwitch electrical load downstream of tray conversion',
  assumptions: [
    '200 W assumed equal to the GB300 NVSwitch budget; unverified and likely low, since ' +
      'NVLink 6 doubles per-GPU bandwidth. No public figure.',
    'Always powered; external scale-out state does not disable NVLink.',
  ],
});

export class RubinNVSwitch extends FixedPowerComponent {
  static override readonly typeName: string = 'RubinNVSwitch';

  constructor({
    power_w = 200,
    provenance = RACK_NVLINK6_SWITCH,
  }: { power_w?: number; provenance?: Provenance } = {}) {
    super({ power_w, provenance });
  }

  protected override _details(): Details {
    return [
      ['nvlink6_ports', 72],
      ['power_policy', 'always_on'],
    ];
  }
}
