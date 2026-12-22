import { describe, expect, it } from 'bun:test';

import {
  CPU_SIDE_POWER_METRIC_KEY_LIST,
  CPU_SIDE_POWER_METRIC_KEYS,
  IDLE_POWER_METRIC_KEY_LIST,
  MEASURED_POWER_METRIC_KEY_LIST,
  MEASURED_POWER_METRIC_KEYS,
  METRIC_KEYS,
  POWER_METRIC_KEYS,
} from './metric-keys';

describe('CPU_SIDE_POWER_METRIC_KEYS', () => {
  it('names exactly the NVL72 Grace-side, compute-module and rail keys, all of them measured keys', () => {
    expect(new Set(CPU_SIDE_POWER_METRIC_KEY_LIST)).toEqual(
      new Set([
        'avg_cpu_socket_power_w',
        'avg_total_cpu_power_w',
        'total_cpu_energy_j',
        'avg_total_module_power_w',
        'total_module_energy_j',
        'avg_total_cpu_rail_power_w',
        'total_cpu_rail_energy_j',
        'avg_total_cpu_sysio_power_w',
        'total_cpu_sysio_energy_j',
      ]),
    );
    expect(CPU_SIDE_POWER_METRIC_KEYS.size).toBe(9);
    for (const key of CPU_SIDE_POWER_METRIC_KEYS) {
      expect(MEASURED_POWER_METRIC_KEYS.has(key)).toBe(true);
    }
    expect(CPU_SIDE_POWER_METRIC_KEYS.has('cpu_power_valid')).toBe(false);
  });
});

describe('MEASURED_POWER_METRIC_KEYS', () => {
  it('is a subset of METRIC_KEYS', () => {
    for (const key of MEASURED_POWER_METRIC_KEYS) {
      expect(METRIC_KEYS.has(key)).toBe(true);
    }
  });

  it('contains the published measured power / energy / telemetry keys', () => {
    expect(new Set(MEASURED_POWER_METRIC_KEY_LIST)).toEqual(
      new Set([
        'avg_power_w',
        'avg_total_gpu_power_w',
        'total_gpu_energy_j',
        'p75_power_w',
        'p75_total_gpu_power_w',
        'p90_power_w',
        'p90_total_gpu_power_w',
        'joules_per_successful_query',
        'active_token_joules_per_query_p50',
        'active_token_joules_per_query_p90',
        'active_token_request_count',
        'joules_per_output_token',
        'joules_per_total_token',
        'prefill_avg_power_w',
        'decode_avg_power_w',
        'joules_per_input_token',
        'prefill_joules_per_input_token',
        'decode_joules_per_output_token',
        'avg_temp_c',
        'peak_temp_c',
        'avg_util_pct',
        'avg_mem_used_mb',
        'avg_cpu_socket_power_w',
        'avg_total_cpu_power_w',
        'total_cpu_energy_j',
        'avg_total_module_power_w',
        'total_module_energy_j',
        'avg_total_cpu_rail_power_w',
        'total_cpu_rail_energy_j',
        'avg_total_cpu_sysio_power_w',
        'total_cpu_sysio_energy_j',
        'avg_total_vera_plus_gpu_power_w',
        'total_vera_plus_gpu_energy_j',
      ]),
    );
    expect(MEASURED_POWER_METRIC_KEYS.size).toBe(33);
  });

  it('never contains the contract discriminators or invalid-verdict companion fields', () => {
    for (const key of [
      'power_valid',
      'power_metric_schema_version',
      'cpu_power_valid',
      'power_invalid_reasons',
      'power_audit',
    ]) {
      expect(MEASURED_POWER_METRIC_KEYS.has(key)).toBe(false);
    }
  });
});

describe('POWER_METRIC_KEYS', () => {
  it('is a subset of METRIC_KEYS', () => {
    for (const key of POWER_METRIC_KEYS) {
      expect(METRIC_KEYS.has(key)).toBe(true);
    }
  });

  it('has no duplicate keys', () => {
    expect(new Set(POWER_METRIC_KEYS).size).toBe(POWER_METRIC_KEYS.length);
  });

  it('contains exactly the contract discriminators plus the measured and idle keys', () => {
    expect(new Set(POWER_METRIC_KEYS)).toEqual(
      new Set([
        'power_valid',
        'power_metric_schema_version',
        'cpu_power_valid',
        'idle_power_valid',
        ...MEASURED_POWER_METRIC_KEY_LIST,
        ...IDLE_POWER_METRIC_KEY_LIST,
      ]),
    );
    expect(POWER_METRIC_KEYS).toHaveLength(42);
  });
});
