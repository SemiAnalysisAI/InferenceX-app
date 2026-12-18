// SPDX-License-Identifier: GPL-3.0-only

import { Provenance, validate_instance } from '../../../../base';
import { vr200_rack_power_supply } from '../../components/rack_power_supply';
import type { NetworkGroup } from '../../networking/base';
import { VR200ComputeTray } from './compute_tray';
import { GB300NVL72RackScaleSystem } from './gb300';
import { VR200NVSwitchTray } from './nvswitch_tray';
import { RackScaleSystem, type RackScaleSystemFields } from './rack_scale';

const VR200_NVL72_RACK = new Provenance({
  profile_id: 'vr200-nvl72-rack',
  version: '2',
  kind: 'estimated',
  source: 'NVIDIA Vera Rubin NVL72 reference architecture and DGX VR NVL72 user guide',
  input_boundary: 'Rack AC input including tray conversion and power shelves; excludes PUE',
  assumptions: [
    '18 compute trays, 9 NVLink 6 switch trays, 72 Rubin GPUs and 36 Vera CPUs.',
    'This is an estimated selected-inventory profile, not a complete measured OEM rack.',
    'The two management top-of-rack switches are outside scope, as on GB200 and GB300.',
    'Scale-out switch allocation is assumed equal to GB300 until measured.',
  ],
});

export class VR200NVL72RackScaleSystem extends RackScaleSystem {
  static override readonly typeName: string = 'VR200NVL72RackScaleSystem';
  static override readonly has_grace_sockets: boolean = false;
  static override readonly default_networking: readonly NetworkGroup[] =
    GB300NVL72RackScaleSystem.default_networking;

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
