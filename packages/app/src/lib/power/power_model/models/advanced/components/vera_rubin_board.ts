// SPDX-License-Identifier: GPL-3.0-only

import {
  DEFAULT_OPERATING_STATE,
  PowerComponentBreakdown,
  Provenance,
  validate_watts,
  ValidationError,
  ValueError,
  WorkloadState,
} from '../../../base';
import { VERA_SOCKET_IDLE, VERA_SOCKET_INPUT, VERA_SOCKET_SERVING } from '../profiles';
import {
  ComputeBoard,
  type ComputeBoardEstimateOptions,
  type ComputeBoardFields,
} from './compute_board';

const VERA_RUBIN_BOARD = new Provenance({
  profile_id: 'vera-rubin-board',
  version: '1',
  kind: 'estimated',
  source:
    'NVIDIA Vera Rubin NVL72 reference architecture: one Vera CPU and two Rubin GPUs per ' +
    'host processor motherboard',
  input_boundary: 'Modeled GPU and Vera socket loads downstream of the compute-tray converter',
  assumptions: [
    'GPU input includes local GPU module regulation but excludes tray DC/DC loss.',
    'No other-module line: NVML module power is unavailable on vr200-nv, so the GB300 ' +
      "remainder cannot be measured; the Vera total's unattributed share may overlap it.",
    'All board heat goes to cold plates; the tray is fanless.',
  ],
});

export interface VeraRubinBoardFields extends Partial<ComputeBoardFields> {
  vera_idle_socket_power_w?: number;
  vera_serving_socket_power_w?: number;
  provenance?: Provenance;
}

export class VeraRubinBoard extends ComputeBoard {
  static override readonly typeName: string = 'VeraRubinBoard';
  static override readonly gpu_family: string = 'Rubin';
  readonly vera_idle_socket_power_w: number;
  readonly vera_serving_socket_power_w: number;
  readonly provenance: Provenance;

  constructor({
    // nvidia-smi power limit default = max = 2300 W, measured on vr200-nv 2026-12-17.
    gpu_tdp_w = 2300,
    vera_idle_socket_power_w = 184,
    vera_serving_socket_power_w = 194,
    provenance = VERA_RUBIN_BOARD,
    ...fields
  }: VeraRubinBoardFields = {}) {
    if (gpu_tdp_w !== 2300) throw new ValidationError('Input should be 2300');
    super({ gpu_tdp_w, ...fields });
    this.vera_idle_socket_power_w = validate_watts(vera_idle_socket_power_w);
    this.vera_serving_socket_power_w = validate_watts(vera_serving_socket_power_w);
    this.provenance = provenance;
  }

  estimate_breakdown(
    gpu_level_power_per_gpu: number,
    {
      cpu_and_dram_measured_power_per_socket = null,
      cpu_measured_power_per_socket = null,
      operating_state = DEFAULT_OPERATING_STATE,
    }: ComputeBoardEstimateOptions = {},
  ): PowerComponentBreakdown {
    const per_gpu = validate_watts(gpu_level_power_per_gpu);
    if (cpu_and_dram_measured_power_per_socket === null && cpu_measured_power_per_socket !== null) {
      throw new ValueError(
        'Vera Rubin takes a measured socket total, not CPU-only power: no Vera DRAM ' +
          'model exists to add back',
      );
    }
    const socket_w =
      cpu_and_dram_measured_power_per_socket === null
        ? null
        : validate_watts(cpu_and_dram_measured_power_per_socket);
    const idle = operating_state.workload_state === WorkloadState.IDLE;
    const vera =
      socket_w === null
        ? new PowerComponentBreakdown({
            name: 'Vera socket',
            power_w: idle ? this.vera_idle_socket_power_w : this.vera_serving_socket_power_w,
            provenance: idle ? VERA_SOCKET_IDLE : VERA_SOCKET_SERVING,
          })
        : new PowerComponentBreakdown({
            name: 'Vera socket (measured)',
            power_w: socket_w,
            provenance: VERA_SOCKET_INPUT,
            details: [['cpu_and_dram_measured_power_per_socket', socket_w]],
          });
    return PowerComponentBreakdown.group(this.typeName, [this.gpu_breakdown(per_gpu), vera], {
      provenance: this.provenance,
      details: [['air_heat_w', 0]],
    });
  }

  protected fields() {
    return {
      gpu_count: this.gpu_count,
      gpu_tdp_w: this.gpu_tdp_w,
      vera_idle_socket_power_w: this.vera_idle_socket_power_w,
      vera_serving_socket_power_w: this.vera_serving_socket_power_w,
      provenance: this.provenance,
    };
  }
}
