// SPDX-License-Identifier: GPL-3.0-only

import { Provenance } from '../../../../base';
import { ScaleOutNICCard, type ScaleOutNICCardFields } from './nic';

const BASELINE = new Provenance({
  profile_id: 'connectx9-state-power',
  version: '2',
  source:
    'NVIDIA Vera Rubin NVL72 reference architecture: four ConnectX-9 modules of two ' +
    'SuperNICs each, 1.6 Tbit/s per module',
  kind: 'assumed',
  input_boundary: 'One scale-out NIC; excludes separately modeled transceivers and switches',
  assumptions: [
    '30 W idle and 50 W active assumed equal to ConnectX-8 until measured.',
    'Upper bound: the ConnectX-9 hardware manual lists 75 W slot power ' +
      '(https://networking-docs.nvidia.com/connectx9hw/hardware-installation).',
  ],
});

export class ConnectX9NICCard extends ScaleOutNICCard {
  static override readonly typeName: string = 'ConnectX9NICCard';
  static override readonly bandwidth_gbps: number = 800;
  static override readonly idle_power_w: number = 30;
  static override readonly active_power_w: number = 50;

  constructor({ provenance = BASELINE, ...fields }: ScaleOutNICCardFields) {
    super({ provenance, ...fields });
  }
}
