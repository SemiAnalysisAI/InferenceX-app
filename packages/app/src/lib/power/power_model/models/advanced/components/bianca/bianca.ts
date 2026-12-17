// SPDX-License-Identifier: GPL-3.0-only

import {
  DEFAULT_OPERATING_STATE,
  PowerComponentBreakdown,
  Provenance,
  validate_watts,
} from '../../../../base';
import {
  BIANCA_OTHER_MODULE_POWER,
  GRACE_CPU_SOCKET_INPUT,
  GRACE_SOCKET_INPUT,
} from '../../profiles';
import {
  ComputeBoard,
  type ComputeBoardEstimateOptions,
  type ComputeBoardFields,
} from '../compute_board';
import { GraceCPU, GraceWorkloadProfile } from '../grace_cpu';
import { LPDDR5XMemory } from '../lpddr5x';

// Module power the GPU and Grace socket meters do not see: median of 12 measured hosts.
export const OTHER_MODULE_POWER_W = 39.3;

const BIANCA_BOARD = new Provenance({
  profile_id: 'bianca-board',
  version: '3',
  kind: 'estimated',
  source: 'User-specified two-GPU / one-Grace / 512 GB board inventory',
  input_boundary: 'Modeled GPU, CPU and memory loads downstream of the compute-tray converter',
  assumptions: [
    'GPU input includes local GPU module regulation but excludes tray DC/DC loss.',
    'One 48 V-class converter belongs to the compute tray; no per-Grace converter.',
    'Other module power covers the rest of the NVML module; no further board-level ' +
      'regulation loss is added.',
    '512 GB memory is one pool, not power per DIMM or SOCAMM module.',
  ],
});

export interface BiancaBoardFields extends ComputeBoardFields {
  workload_profile?: GraceWorkloadProfile;
  provenance?: Provenance;
}

export abstract class BiancaBoard extends ComputeBoard {
  static override readonly typeName: string = 'BiancaBoard';
  readonly workload_profile: GraceWorkloadProfile;
  readonly provenance: Provenance;

  constructor({
    gpu_count = 2,
    gpu_tdp_w,
    workload_profile = new GraceWorkloadProfile(),
    provenance = BIANCA_BOARD,
  }: BiancaBoardFields) {
    super({ gpu_count, gpu_tdp_w });
    this.workload_profile = workload_profile;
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
    const state = operating_state;
    let memory: PowerComponentBreakdown;
    let grace: PowerComponentBreakdown[];
    if (cpu_and_dram_measured_power_per_socket === null) {
      const point = this.workload_profile.resolve(state);
      memory = new LPDDR5XMemory({
        bandwidth_gbps: point.memory_bandwidth_gbps,
      }).estimate_breakdown();
      grace = [
        new GraceCPU({
          power_w: cpu_measured_power_per_socket ?? point.cpu_power_w,
          workload_state: state.workload_state,
          provenance:
            cpu_measured_power_per_socket === null
              ? this.workload_profile.provenance
              : GRACE_CPU_SOCKET_INPUT,
        }).estimate_breakdown(),
        memory,
      ];
    } else {
      // The measured socket already holds LPDDR5X; the model sizes only its air heat.
      memory = new LPDDR5XMemory({
        bandwidth_gbps: this.workload_profile.memory_bandwidth_gbps(state),
      }).estimate_breakdown();
      const socket_w = validate_watts(cpu_and_dram_measured_power_per_socket);
      grace = [
        new PowerComponentBreakdown({
          name: 'Grace socket (measured)',
          power_w: socket_w,
          provenance: GRACE_SOCKET_INPUT,
          details: [['cpu_and_dram_measured_power_per_socket', socket_w]],
        }),
      ];
    }
    return PowerComponentBreakdown.group(
      this.typeName,
      [
        this.gpu_breakdown(per_gpu),
        ...grace,
        new PowerComponentBreakdown({
          name: 'Other module power',
          power_w: OTHER_MODULE_POWER_W,
          provenance: BIANCA_OTHER_MODULE_POWER,
        }),
      ],
      {
        provenance: this.provenance,
        details: [['air_heat_w', memory.power_w]],
      },
    );
  }

  protected fields() {
    return {
      gpu_count: this.gpu_count,
      gpu_tdp_w: this.gpu_tdp_w,
      workload_profile: this.workload_profile,
      provenance: this.provenance,
    };
  }
}
