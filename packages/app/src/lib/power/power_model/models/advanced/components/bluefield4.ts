// SPDX-License-Identifier: GPL-3.0-only
/** BlueField-4 DPU, one per Vera Rubin NVL72 compute tray. */

import { type Details, Provenance } from '../../../base';
import { FrontendDPU } from './generic';

const BLUEFIELD4_DPU = new Provenance({
  profile_id: 'bluefield4-dpu',
  version: '1',
  kind: 'assumed',
  source:
    'Vera Rubin NVL72 reference architecture: one dual-port BlueField-4 B4240V per compute ' +
    'tray; 150 W is the BlueField-3 DPU controller maximum ' +
    '(https://docs.nvidia.com/networking/display/bf3dpucontroller/specifications)',
  input_boundary: 'One BlueField-4 DPU downstream of tray conversion; excludes its optics',
  assumptions: [
    'No public BlueField-4 power figure; 150 W assumed from the BlueField-3 controller ' +
      'maximum.',
    'Same in every state: it carries storage and management traffic, not the scale-out ' +
      'fabric that the NIC idle and active split follows.',
  ],
});

export class BlueField4DPU extends FrontendDPU {
  static override readonly typeName: string = 'BlueField4DPU';

  constructor({
    power_w = 150,
    provenance = BLUEFIELD4_DPU,
  }: { power_w?: number; provenance?: Provenance } = {}) {
    super({ power_w, provenance });
  }

  protected override _details(): Details {
    return [['model', 'B4240V']];
  }
}
