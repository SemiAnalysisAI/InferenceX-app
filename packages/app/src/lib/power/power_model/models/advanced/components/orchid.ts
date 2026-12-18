// SPDX-License-Identifier: GPL-3.0-only
/** Orchid module: the Vera Rubin NVL72 scale-out and local-storage card, four per tray. */

import { FrozenModel, PowerComponentBreakdown, Provenance } from '../../../base';
import { VR200_E1S_NVME_IDLE } from '../profiles';
import { NVMeDrive, SystemSide800GTransceiver } from './generic';
import { ConnectX9NICCard } from './scaleoutnic/connectx9';

const VR200_ORCHID_MODULE = new Provenance({
  profile_id: 'vr200-orchid-module',
  version: '1',
  kind: 'estimated',
  source:
    'SemiAnalysis, Vera Rubin Extreme Co-Design: four Orchid modules per compute tray, ' +
    'each with two ConnectX-9 NICs, two 800G transceiver cages and one E1.S slot ' +
    '(https://newsletter.semianalysis.com/p/vera-rubin-extreme-co-design-an-evolution); ' +
    'NVIDIA Vera Rubin NVL72 reference architecture: four ConnectX-9 modules of two ' +
    'SuperNICs, one E1.S data drive per module',
  input_boundary: 'One Orchid module downstream of the compute-tray converter',
  assumptions: [
    'One 800G optic per ConnectX-9; module VRM and PCB loss are not modeled separately.',
  ],
});

export class OrchidModule extends FrozenModel {
  static override readonly typeName: string = 'OrchidModule';
  static readonly nic_count: number = 2;
  static readonly drive: NVMeDrive = new NVMeDrive({ provenance: VR200_E1S_NVME_IDLE });
  readonly provenance: Provenance;

  constructor({ provenance = VR200_ORCHID_MODULE }: { provenance?: Provenance } = {}) {
    super();
    this.provenance = provenance;
  }

  estimate_breakdown(nic_state: 'active' | 'idle'): PowerComponentBreakdown {
    const orchid = this.constructor as typeof OrchidModule;
    return PowerComponentBreakdown.group(
      this.typeName,
      [
        new ConnectX9NICCard({ state: nic_state }).estimate_breakdown().scaled(orchid.nic_count),
        new SystemSide800GTransceiver().estimate_breakdown().scaled(orchid.nic_count),
        orchid.drive.estimate_breakdown(),
      ],
      { provenance: this.provenance },
    );
  }

  protected fields() {
    return { provenance: this.provenance };
  }
}
