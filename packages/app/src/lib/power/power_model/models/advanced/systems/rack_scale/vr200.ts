// SPDX-License-Identifier: GPL-3.0-only

import { Provenance, validate_instance } from '../../../../base';
import { vr200_rack_power_supply } from '../../components/rack_power_supply';
import { NetworkGroup } from '../../networking/base';
import { Generic512TEthernetSwitch } from '../../networking/ethernet_512t';
import { VR200ComputeTray } from './compute_tray';
import { VR200NVSwitchTray } from './nvswitch_tray';
import { RackScaleSystem, type RackScaleSystemFields } from './rack_scale';

const VR200_NVL72_RACK = new Provenance({
  profile_id: 'vr200-nvl72-rack',
  version: '3',
  kind: 'estimated',
  source: 'NVIDIA Vera Rubin NVL72 reference architecture and DGX VR NVL72 user guide',
  input_boundary: 'Rack AC input including tray conversion and power shelves; excludes PUE',
  assumptions: [
    '18 compute trays, 9 NVLink 6 switch trays, 72 Rubin GPUs and 36 Vera CPUs.',
    'This is an estimated selected-inventory profile, not a complete measured OEM rack.',
    'The two management top-of-rack switches are outside scope, as on GB200 and GB300.',
    'Scale-out: 144 800G SuperNIC endpoints in a non-blocking two-tier fabric of 64-port ' +
      "51.2T switches take 144 x 3 / 64 = 6.75 switches, twice GB300's 3.375 for 72.",
    'GB200 and GB300 trays omit their BlueField-3 DPU, so cross-generation comparisons ' +
      'carry 18 x 150 W = 2.7 kW per rack on VR200 for the DPU alone.',
  ],
});

export class VR200NVL72RackScaleSystem extends RackScaleSystem {
  static override readonly typeName: string = 'VR200NVL72RackScaleSystem';
  static override readonly has_grace_sockets: boolean = false;
  static override readonly default_networking: readonly NetworkGroup[] = [
    new NetworkGroup({
      gear: new Generic512TEthernetSwitch(),
      quantity: 6.75,
      details: [
        ['topology', 'two-tier'],
        ['switches_per_rack', 6.75],
        [
          'allocation_basis',
          '144 800G SuperNIC endpoints x 3 switch ports each / 64 ports per switch',
        ],
      ],
    }),
  ];

  constructor({
    compute_tray = new VR200ComputeTray(),
    switch_tray = new VR200NVSwitchTray(),
    power_supply = vr200_rack_power_supply(),
    provenance = VR200_NVL72_RACK,
    ...rest
  }: Partial<RackScaleSystemFields> = {}) {
    super({
      compute_tray: validate_instance(compute_tray, VR200ComputeTray),
      switch_tray,
      power_supply,
      provenance,
      ...rest,
    });
  }
}
