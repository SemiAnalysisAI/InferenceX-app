// SPDX-License-Identifier: GPL-3.0-only
/* oxlint-disable max-classes-per-file -- mirrors the upstream Python module, class for class */

import {
  DEFAULT_OPERATING_STATE,
  FrozenModel,
  PowerComponentBreakdown,
  Provenance,
  sum_watts,
  validate_instance,
  ValidationError,
} from '../../../../base';
import type { FixedPowerComponent } from '../../components/base';
import { GB200BiancaBoard } from '../../components/bianca/gb200';
import { GB300BiancaBoard } from '../../components/bianca/gb300';
import { BlueField4DPU } from '../../components/bluefield4';
import type { ComputeBoard } from '../../components/compute_board';
import {
  compute_tray_converter,
  type DCConverterAssembly,
  vr200_compute_tray_converter,
} from '../../components/dc_converter';
import {
  NVMeDrive,
  SystemSide400GTransceiver,
  SystemSide800GTransceiver,
  type SystemSideTransceiverType,
} from '../../components/generic';
import { RackFanAssembly, solve_cooling } from '../../components/rack_fans';
import { VR200_E1S_NVME_IDLE } from '../../profiles';
import { ConnectX7NICCard } from '../../components/scaleoutnic/connectx7';
import { ConnectX8NICCard } from '../../components/scaleoutnic/connectx8';
import { ConnectX9NICCard } from '../../components/scaleoutnic/connectx9';
import type { ScaleOutNICCardType } from '../../components/scaleoutnic/nic';
import { VeraRubinBoard } from '../../components/vera_rubin_board';
import type { SystemEstimateOptions } from '../base';

const NVL72_COMPUTE_TRAY = new Provenance({
  profile_id: 'nvl72-compute-tray',
  version: '2',
  kind: 'estimated',
  source: 'User-specified tray inventory and shared engineering thermal profile',
  input_boundary: 'One compute-tray 48 V-class bus input; excludes rack AC/DC and PUE',
  assumptions: [
    'Two Bianca boards, four NICs and optics, eight NVMe drives and eight fan modules.',
    'One 48 V-class converter serves the complete tray; 8 kW sizing is provisional.',
    'CPU/GPU chip heat goes to liquid; memory, NICs, optics, drives and losses go to air.',
    '500 W air-load fan anchor is shared by GB200 and GB300; OEM coverage may differ.',
    'Additional OEM DPUs, BMCs and boot devices outside this selected BoM are not modeled.',
  ],
});

export interface ComputeTrayFields {
  board: ComputeBoard;
  fans?: RackFanAssembly | null;
  converter?: DCConverterAssembly;
  provenance?: Provenance;
}

export abstract class ComputeTray extends FrozenModel {
  static override readonly typeName: string = 'ComputeTray';
  static readonly nic_type: ScaleOutNICCardType;
  static readonly optic_type: SystemSideTransceiverType;
  static readonly board_count: number = 2;
  static readonly nic_count: number = 4;
  static readonly nvme_count: number = 8;
  static readonly drive: NVMeDrive = new NVMeDrive();
  static readonly dpu_type: (new () => FixedPowerComponent) | null = null;
  readonly board: ComputeBoard;
  readonly fans: RackFanAssembly | null;
  readonly converter: DCConverterAssembly;
  readonly provenance: Provenance;

  constructor({
    board,
    fans = new RackFanAssembly({ fan_count: 8, design_air_heat_w: 500 }),
    converter = compute_tray_converter(),
    provenance = NVL72_COMPUTE_TRAY,
  }: ComputeTrayFields) {
    super();
    this.board = board;
    this.fans = fans;
    this.converter = converter;
    this.provenance = provenance;
    if (this.fans !== null && this.fans.fan_count !== 8) {
      throw new ValidationError('A compute tray must contain exactly eight fan modules');
    }
  }

  estimate_breakdown(
    gpu_level_power_per_gpu: number,
    {
      cpu_and_dram_measured_power_per_socket = null,
      cpu_measured_power_per_socket = null,
      operating_state = DEFAULT_OPERATING_STATE,
    }: SystemEstimateOptions = {},
  ): PowerComponentBreakdown {
    const tray = this.constructor as typeof ComputeTray;
    const state = operating_state;
    const board = this.board.estimate_breakdown(gpu_level_power_per_gpu, {
      cpu_and_dram_measured_power_per_socket,
      cpu_measured_power_per_socket,
      operating_state: state,
    });
    const nics = new tray.nic_type({ state: state.nic_state })
      .estimate_breakdown()
      .scaled(tray.nic_count);
    const optics = new tray.optic_type().estimate_breakdown().scaled(tray.nic_count);
    const drives = tray.drive.estimate_breakdown().scaled(tray.nvme_count);
    const dpus = tray.dpu_type === null ? [] : [new tray.dpu_type().estimate_breakdown()];
    const components = [board.scaled(tray.board_count), nics, optics, drives, ...dpus];
    const load = sum_watts(components.map((component) => component.power_w));
    const fans: PowerComponentBreakdown[] = [];
    if (this.fans !== null) {
      const air = sum_watts([
        tray.board_count * (board.detail('air_heat_w') as number),
        nics.power_w,
        optics.power_w,
        drives.power_w,
        ...dpus.map((dpu) => dpu.power_w),
      ]);
      fans.push(solve_cooling(load, air, this.fans, (output) => this.converter.loss_w(output)));
    }
    const loss = this.converter.estimate_loss_breakdown(
      load + sum_watts(fans.map((fan) => fan.power_w)),
    );
    return PowerComponentBreakdown.group(this.typeName, [...components, ...fans, loss], {
      provenance: this.provenance,
      details: [
        ['gpu_count_per_tray', 4],
        ['dc_component_power_w', load],
      ],
    });
  }

  protected fields() {
    return {
      board: this.board,
      fans: this.fans,
      converter: this.converter,
      provenance: this.provenance,
    };
  }
}

export class GB200ComputeTray extends ComputeTray {
  static override readonly typeName: string = 'GB200ComputeTray';
  static override readonly nic_type: ScaleOutNICCardType = ConnectX7NICCard;
  static override readonly optic_type: SystemSideTransceiverType = SystemSide400GTransceiver;

  constructor({ board = new GB200BiancaBoard(), ...rest }: Partial<ComputeTrayFields> = {}) {
    super({ board: validate_instance(board, GB200BiancaBoard), ...rest });
  }
}

export class GB300ComputeTray extends ComputeTray {
  static override readonly typeName: string = 'GB300ComputeTray';
  static override readonly nic_type: ScaleOutNICCardType = ConnectX8NICCard;
  static override readonly optic_type: SystemSideTransceiverType = SystemSide800GTransceiver;

  constructor({ board = new GB300BiancaBoard(), ...rest }: Partial<ComputeTrayFields> = {}) {
    super({ board: validate_instance(board, GB300BiancaBoard), ...rest });
  }
}

const VR200_COMPUTE_TRAY = new Provenance({
  profile_id: 'vr200-compute-tray',
  version: '2',
  kind: 'estimated',
  source:
    'NVIDIA Vera Rubin NVL72 reference architecture and DGX VR user guide; NVIDIA Vera ' +
    'Rubin POD blog (fanless trays); 5 NVMe devices measured on vr200-nv 2026-12-17',
  input_boundary: 'One compute-tray 54 V bus input; excludes rack AC/DC and PUE',
  assumptions: [
    'Two Vera Rubin boards, eight ConnectX-9 SuperNICs with one 800G optic each, four ' +
      'E1.S storage drives, one boot drive and one BlueField-4 DPU.',
    'No fans: compute trays are fanless and cold-plated.',
  ],
});

export class VR200ComputeTray extends ComputeTray {
  static override readonly typeName: string = 'VR200ComputeTray';
  static override readonly nic_type: ScaleOutNICCardType = ConnectX9NICCard;
  // Each 1.6 Tb/s ConnectX-9 module holds two SuperNICs, so one 800G optic per SuperNIC.
  static override readonly optic_type: SystemSideTransceiverType = SystemSide800GTransceiver;
  static override readonly nic_count: number = 8;
  static override readonly nvme_count: number = 5;
  static override readonly drive: NVMeDrive = new NVMeDrive({ provenance: VR200_E1S_NVME_IDLE });
  static override readonly dpu_type: (new () => FixedPowerComponent) | null = BlueField4DPU;

  constructor({
    board = new VeraRubinBoard(),
    fans = null,
    converter = vr200_compute_tray_converter(),
    provenance = VR200_COMPUTE_TRAY,
  }: Partial<ComputeTrayFields> = {}) {
    super({ board: validate_instance(board, VeraRubinBoard), fans, converter, provenance });
  }
}
