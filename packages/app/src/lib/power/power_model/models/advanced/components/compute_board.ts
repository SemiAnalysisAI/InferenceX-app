// SPDX-License-Identifier: GPL-3.0-only

import {
  FrozenModel,
  type OperatingState,
  PowerComponentBreakdown,
  ValidationError,
} from '../../../base';
import { GPU_INPUT } from '../profiles';

export interface ComputeBoardFields {
  gpu_count?: number;
  gpu_tdp_w: number;
}

export interface ComputeBoardEstimateOptions {
  cpu_and_dram_measured_power_per_socket?: number | null;
  cpu_measured_power_per_socket?: number | null;
  operating_state?: OperatingState;
}

export abstract class ComputeBoard extends FrozenModel {
  static override readonly typeName: string = 'ComputeBoard';
  static readonly gpu_family: string;
  readonly gpu_count: number;
  readonly gpu_tdp_w: number;

  constructor({ gpu_count = 2, gpu_tdp_w }: ComputeBoardFields) {
    super();
    if (gpu_count !== 2) throw new ValidationError('A compute board contains exactly 2 GPUs');
    if (!Number.isFinite(gpu_tdp_w) || !(gpu_tdp_w > 0)) {
      throw new ValidationError('Input should be greater than 0');
    }
    this.gpu_count = gpu_count;
    this.gpu_tdp_w = gpu_tdp_w;
  }

  get gpu_family(): string {
    return (this.constructor as typeof ComputeBoard).gpu_family;
  }

  /** Board load downstream of the tray converter; details carry its air_heat_w. */
  abstract estimate_breakdown(
    gpu_level_power_per_gpu: number,
    options?: ComputeBoardEstimateOptions,
  ): PowerComponentBreakdown;

  gpu_breakdown(per_gpu: number): PowerComponentBreakdown {
    return new PowerComponentBreakdown({
      name: 'GPUs',
      quantity: this.gpu_count,
      power_w: this.gpu_count * per_gpu,
      provenance: GPU_INPUT,
      details: [
        ['gpu_family', this.gpu_family],
        ['gpu_tdp_w', this.gpu_tdp_w],
        ['gpu_level_power_per_gpu', per_gpu],
        ['input_boundary', 'GPU module, after tray DC/DC'],
      ],
    });
  }
}
