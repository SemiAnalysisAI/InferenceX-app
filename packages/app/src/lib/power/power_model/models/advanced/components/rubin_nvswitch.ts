// SPDX-License-Identifier: GPL-3.0-only

import { type Details, Provenance } from '../../../base';
import { FixedPowerComponent } from './base';

const RACK_NVLINK6_SWITCH = new Provenance({
  profile_id: 'rack-nvlink6-switch',
  version: '3',
  kind: 'estimated',
  source:
    'SemiAnalysis first-principles estimate, 280-300 W; 28.8 Tb/s per direction per ' +
    'ASIC. NVIDIA DGX VR NVL72 user guide: 4 NVSwitch ASICs with 72 NVLink 6 ports per tray',
  input_boundary: 'One rack NVSwitch electrical load downstream of tray conversion',
  assumptions: [
    '290 W is the midpoint of the 280-300 W estimate; NVIDIA publishes no figure.',
    'Always powered; external scale-out state does not disable NVLink.',
  ],
});

export class RubinNVSwitch extends FixedPowerComponent {
  static override readonly typeName: string = 'RubinNVSwitch';

  constructor({
    power_w = 290,
    provenance = RACK_NVLINK6_SWITCH,
  }: { power_w?: number; provenance?: Provenance } = {}) {
    super({ power_w, provenance });
  }

  protected override _details(): Details {
    return [
      ['nvlink6_ports', 72],
      ['bandwidth_tbps', 28.8],
      ['power_policy', 'always_on'],
    ];
  }
}
