import { describe, expect, it, spyOn } from 'bun:test';
import {
  CPU_SIDE_POWER_METRIC_KEYS,
  MEASURED_POWER_METRIC_KEYS,
} from '@semianalysisai/inferencex-constants';
import {
  extractPowerAudit,
  extractPowerInvalidReasons,
  extractWorkers,
  mapBenchmarkRow,
  normalizePowerContractMetrics,
  scrubWithheldPowerMetrics,
} from './benchmark-mapper';
import { createSkipTracker } from './skip-tracker';

function makeV1Row(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    infmax_model_prefix: 'dsr1',
    hw: 'h200-nv',
    framework: 'vllm',
    precision: 'fp8',
    isl: 1024,
    osl: 1024,
    conc: 64,
    tp: 8,
    ep: 1,
    dp_attention: false,
    tput_per_gpu: 1234.5,
    median_ttft: 50.2,
    mean_tpot: 12.3,
    ...overrides,
  };
}

function makeAgenticRow(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    infmax_model_prefix: 'dsv4',
    hw: 'b200-nv',
    framework: 'vllm',
    precision: 'fp4',
    scenario_type: 'agentic-coding',
    users: 72,
    tput_per_gpu: 20000,
    ...overrides,
  };
}

function makeV2Row(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    infmax_model_prefix: 'dsr1',
    hw: 'h200-nv',
    framework: 'sglang',
    precision: 'fp8',
    isl: 1024,
    osl: 8192,
    conc: 128,
    prefill_tp: 4,
    prefill_ep: 2,
    prefill_dp_attention: false,
    prefill_num_workers: 1,
    decode_tp: 2,
    decode_ep: 4,
    decode_dp_attention: true,
    decode_num_workers: 2,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    tput_per_gpu: 567.8,
    ...overrides,
  };
}

function dirtyPowerPayload(): Record<string, any> {
  return {
    avg_power_w: 685.5,
    p75_power_w: 670,
    p75_total_gpu_power_w: 5360,
    p90_power_w: 710,
    p90_total_gpu_power_w: 5680,
    joules_per_successful_query: 1542.75,
    active_token_joules_per_query_p50: 980.5,
    active_token_joules_per_query_p90: 3120.25,
    active_token_request_count: 40,
    active_token_weight_source: 'per_request',
    joules_per_output_token: 8.4,
    joules_per_total_token: 0.8,
    prefill_avg_power_w: 612.3,
    decode_avg_power_w: 701.5,
    joules_per_input_token: 1.2,
    prefill_joules_per_input_token: 0.4,
    decode_joules_per_output_token: 5.1,
    avg_temp_c: 68.4,
    peak_temp_c: 79.2,
    avg_util_pct: 88.5,
    avg_mem_used_mb: 71234.5,
    avg_cpu_socket_power_w: 250.5,
    avg_total_cpu_power_w: 1002,
    total_cpu_energy_j: 601200,
    avg_total_module_power_w: 17203,
    total_module_energy_j: 10321800,
    avg_total_cpu_rail_power_w: 504.6,
    total_cpu_rail_energy_j: 302760,
    avg_total_cpu_sysio_power_w: 64.6,
    total_cpu_sysio_energy_j: 38760,
    workers: [
      { role: 'prefill', worker_idx: 0, hosts: ['pn0'], num_gpus: 4, avg_power_w: 612.3 },
      { role: 'decode', worker_idx: 0, hosts: ['dn0'], num_gpus: 8, avg_power_w: 701.5 },
    ],
  };
}

describe('per-job artifacts at the shared reader boundary', () => {
  it('maps a measured fixed point to the same published row as the legacy result', () => {
    const base = makeV1Row();
    const { tput_per_gpu, median_ttft, mean_tpot, ...identity } = base;
    const tracker = createSkipTracker();
    const measured = mapBenchmarkRow(
      {
        ...identity,
        fixed_throughput_version: 1,
        is_multinode: false,
        throughput_gpu_count: 8,
        total_token_throughput: tput_per_gpu * 8,
        output_throughput: 8000,
        fixed_latency_ms: { median_ttft_ms: median_ttft * 1000, mean_tpot_ms: mean_tpot * 1000 },
      },
      tracker,
    );
    expect(measured).not.toBeNull();
    expect(measured).toEqual(
      mapBenchmarkRow(
        {
          ...base,
          is_multinode: false,
          mean_intvty: 1 / mean_tpot,
          input_tput_per_gpu: tput_per_gpu - 1000,
          output_tput_per_gpu: 1000,
        },
        createSkipTracker(),
      ),
    );
    expect(tracker.unexpectedMetrics.size).toBe(0);
  });

  it('derives AgentX metrics before flattening, without persisting signal arrays', () => {
    const point = makeAgenticRow({
      num_gpus: 2,
      request_metrics: { tokens: { input: { total: 100 }, output_actual: { total: 50 } } },
      request_signals: {
        version: 1,
        duration_ns: 2e9,
        end_ns: [0, 1e9],
        ttft_ms: [100, 300],
        itl_ms: [10, 20],
        full_response_itl_ms: [],
        e2el_ms: [800, 900],
        osl: [20, 30],
        tokens: { input: [40, 60], output_actual: [20, 30], output_expected: [23] },
        theoretical_prefix_cache_hit: { sum: 2, count: 3 },
      },
    });
    const result = mapBenchmarkRow(point, createSkipTracker());
    expect(result?.metrics).toMatchObject({
      tput_per_gpu: 37.5,
      median_ttft: 0.2,
      p90_ttft: 0.28,
      median_input_tokens: 50,
      p90_output_tokens_actual: 29,
      mean_output_tokens_expected: 23,
      theoretical_cache_hit_rate: 0.66667,
    });
    expect(result?.metrics).not.toHaveProperty('request_signals');
    expect(point.request_signals.ttft_ms).toEqual([100, 300]);
    expect(() =>
      mapBenchmarkRow({ ...point, fixed_throughput_version: 1 }, createSkipTracker()),
    ).toThrow('both AgentX and fixed-sequence');
  });
});

const CPU_SIDE_KEYS = [...CPU_SIDE_POWER_METRIC_KEYS];
const GPU_SIDE_KEYS = [...MEASURED_POWER_METRIC_KEYS].filter(
  (key) => !CPU_SIDE_POWER_METRIC_KEYS.has(key),
);

describe('mapBenchmarkRow', () => {
  it('reassigns the framework for a registered run framework override', () => {
    const row = makeV2Row({
      infmax_model_prefix: 'qwen3.5',
      hw: 'tpuv7',
      framework: 'vllm',
      precision: 'fp8',
      scenario_type: 'agentic-coding',
      spec_decoding: 'mtp',
      disagg: true,
      is_multinode: true,
      prefill_tp: 1,
      prefill_ep: 1,
      prefill_num_workers: 2,
      decode_tp: 8,
      decode_ep: 8,
      decode_dp_attention: false,
      decode_num_workers: 4,
      num_prefill_gpu: 8,
      num_decode_gpu: 16,
    });
    const overridden = mapBenchmarkRow(row, createSkipTracker(), null, 40744397059);
    expect(overridden?.config.framework).toBe('llmd-vllm');
    expect(overridden?.config.disagg).toBe(true);

    const viaString = mapBenchmarkRow(row, createSkipTracker(), null, '40744397059');
    expect(viaString?.config).toEqual(overridden?.config);

    const otherRun = mapBenchmarkRow(row, createSkipTracker(), null, 40744397060);
    expect(otherRun?.config.framework).toBe('vllm');
    expect(mapBenchmarkRow(row, createSkipTracker())?.config.framework).toBe('vllm');

    const otherFramework = mapBenchmarkRow(
      { ...row, framework: 'sglang' },
      createSkipTracker(),
      null,
      40744397059,
    );
    expect(otherFramework?.config.framework).toBe('sglang');
  });

  describe('v1 schema', () => {
    it('maps a valid v1 row to BenchmarkParams', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row(), tracker);

      expect(result).not.toBeNull();
      expect(result!.config.hardware).toBe('h200');
      expect(result!.config.framework).toBe('vllm');
      expect(result!.config.model).toBe('dsr1');
      expect(result!.config.precision).toBe('fp8');
      expect(result!.config.specMethod).toBe('none');
      expect(result!.config.disagg).toBe(false);
      expect(result!.config.isMultinode).toBe(false);
      expect(result!.isl).toBe(1024);
      expect(result!.osl).toBe(1024);
      expect(result!.conc).toBe(64);
      expect(result!.image).toBeNull();
    });

    it('sets v1 parallelism: prefill = decode = tp*ep', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ tp: 4, ep: 2, dp_attention: 'True' }), tracker);

      expect(result!.config.prefillTp).toBe(4);
      expect(result!.config.prefillEp).toBe(2);
      expect(result!.config.prefillDpAttn).toBe(true);
      expect(result!.config.prefillNumWorkers).toBe(0);
      expect(result!.config.decodeTp).toBe(4);
      expect(result!.config.decodeEp).toBe(2);
      expect(result!.config.decodeDpAttn).toBe(true);
      expect(result!.config.decodeNumWorkers).toBe(0);
      expect(result!.config.numPrefillGpu).toBe(8);
      expect(result!.config.numDecodeGpu).toBe(8);
    });

    it('defaults tp=1, ep=1 when absent', () => {
      const row = makeV1Row();
      delete row.tp;
      delete row.ep;
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(row, tracker);

      expect(result!.config.prefillTp).toBe(1);
      expect(result!.config.prefillEp).toBe(1);
      expect(result!.config.numPrefillGpu).toBe(1);
    });

    it('captures numeric metrics and excludes non-metric keys', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row(), tracker);

      expect(result!.metrics.tput_per_gpu).toBe(1234.5);
      expect(result!.metrics.median_ttft).toBe(50.2);
      expect(result!.metrics.mean_tpot).toBe(12.3);
      expect(result!.metrics).not.toHaveProperty('hw');
      expect(result!.metrics).not.toHaveProperty('model');
      expect(result!.metrics).not.toHaveProperty('framework');
      expect(result!.metrics).not.toHaveProperty('isl');
      expect(result!.metrics).not.toHaveProperty('osl');
      expect(result!.metrics).not.toHaveProperty('conc');
      expect(result!.metrics).not.toHaveProperty('tp');
      expect(result!.metrics).not.toHaveProperty('ep');
    });

    it.each([
      {
        name: 'boolean verdict and junk-suffixed schema',
        input: { power_valid: true, power_metric_schema_version: '2garbage' },
        expectedVerdict: 0,
        expectedSchema: undefined,
      },
      {
        name: 'garbage verdict and valid numeric schema',
        input: { power_valid: 'garbage', power_metric_schema_version: 2 },
        expectedVerdict: 0,
        expectedSchema: 2,
      },
      {
        name: 'canonical numeric strings',
        input: { power_valid: '1', power_metric_schema_version: '2' },
        expectedVerdict: 1,
        expectedSchema: 2,
      },
      {
        name: 'explicit invalid verdict',
        input: { power_valid: 0, power_metric_schema_version: 2 },
        expectedVerdict: 0,
        expectedSchema: 2,
      },
      {
        name: 'legacy row without power contract fields',
        input: {},
        expectedVerdict: undefined,
        expectedSchema: undefined,
      },
    ])(
      'normalizes power contract discriminators: $name',
      ({ input, expectedVerdict, expectedSchema }) => {
        const tracker = createSkipTracker();
        const result = mapBenchmarkRow(makeV1Row(input), tracker);

        if (expectedVerdict === undefined) {
          expect(result!.metrics).not.toHaveProperty('power_valid');
        } else {
          expect(result!.metrics.power_valid).toBe(expectedVerdict);
        }
        if (expectedSchema === undefined) {
          expect(result!.metrics).not.toHaveProperty('power_metric_schema_version');
        } else {
          expect(result!.metrics.power_metric_schema_version).toBe(expectedSchema);
        }
      },
    );

    it.each([true, false, null, 0.5, 2, Number.NaN, Number.POSITIVE_INFINITY])(
      'fails closed for explicitly malformed power_valid=%j',
      (powerValid) => {
        const tracker = createSkipTracker();
        const result = mapBenchmarkRow(makeV1Row({ power_valid: powerValid }), tracker);

        expect(result!.metrics.power_valid).toBe(0);
      },
    );

    it.each([
      null,
      true,
      false,
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      '0',
      '-1',
      '02',
      '2.0',
      ' 2',
      '2 ',
      '2garbage',
      '1e2',
      String(Number.MAX_SAFE_INTEGER + 1),
    ])('omits malformed power_metric_schema_version=%j', (schemaVersion) => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV1Row({ power_metric_schema_version: schemaVersion }),
        tracker,
      );

      expect(result!.metrics).not.toHaveProperty('power_metric_schema_version');
    });

    it.each([1, 2, Number.MAX_SAFE_INTEGER, '1', '2', String(Number.MAX_SAFE_INTEGER)])(
      'accepts safe positive integer power_metric_schema_version=%j',
      (schemaVersion) => {
        const tracker = createSkipTracker();
        const result = mapBenchmarkRow(
          makeV1Row({ power_metric_schema_version: schemaVersion }),
          tracker,
        );

        expect(result!.metrics.power_metric_schema_version).toBe(Number(schemaVersion));
      },
    );

    it('preserves the KV transfer engine for fixed-sequence multinode rows', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV1Row({ is_multinode: true, kv_p2p_transfer: 'nixl' }),
        tracker,
      );

      expect((result!.metrics as Record<string, unknown>).kv_p2p_transfer).toBe('nixl');
    });

    it('flattens router metadata for fixed-sequence rows', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV1Row({ router: { name: 'sglang-router', version: '0.3.2' } }),
        tracker,
      );

      expect((result!.metrics as Record<string, unknown>).router_name).toBe('sglang-router');
      expect((result!.metrics as Record<string, unknown>).router_version).toBe('0.3.2');
    });
  });

  describe('v2 schema', () => {
    it('maps a valid v2 row with separate prefill/decode parallelism', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV2Row(), tracker);

      expect(result).not.toBeNull();
      expect(result!.config.prefillTp).toBe(4);
      expect(result!.config.prefillEp).toBe(2);
      expect(result!.config.prefillDpAttn).toBe(false);
      expect(result!.config.prefillNumWorkers).toBe(1);
      expect(result!.config.decodeTp).toBe(2);
      expect(result!.config.decodeEp).toBe(4);
      expect(result!.config.decodeDpAttn).toBe(true);
      expect(result!.config.decodeNumWorkers).toBe(2);
      expect(result!.config.numPrefillGpu).toBe(8);
      expect(result!.config.numDecodeGpu).toBe(8);
    });

    it('includes worker replicas in legacy role GPU count fallbacks', () => {
      const row = makeV2Row();
      delete row.num_prefill_gpu;
      delete row.num_decode_gpu;
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(row, tracker);

      expect(result!.config.numPrefillGpu).toBe(8);
      expect(result!.config.numDecodeGpu).toBe(16);
    });
  });

  describe('power_valid=0 measured-power scrub (defense-in-depth)', () => {
    it('strips every measured key and the workers payload on an explicit invalid verdict', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV2Row({
          power_valid: 0,
          power_metric_schema_version: 2,
          median_ttft: 50.2,
          ...dirtyPowerPayload(),
        }),
        tracker,
      );

      expect(result).not.toBeNull();
      expect(result!.metrics.power_valid).toBe(0);
      expect(result!.metrics.power_metric_schema_version).toBe(2);
      for (const key of MEASURED_POWER_METRIC_KEYS) {
        expect(result!.metrics).not.toHaveProperty(key);
      }
      expect(result!.workers).toBeUndefined();
      expect(result!.metrics.tput_per_gpu).toBe(567.8);
      expect(result!.metrics.median_ttft).toBe(50.2);
    });

    it.each([
      { power_valid: 1, cpu_power_valid: 1, gpuKept: true, cpuKept: true },
      { power_valid: 1, cpu_power_valid: 0, gpuKept: true, cpuKept: false },
      { power_valid: 0, cpu_power_valid: 1, gpuKept: false, cpuKept: true },
      { power_valid: 0, cpu_power_valid: 0, gpuKept: false, cpuKept: false },
    ])(
      'withholds each leg on its own verdict: power_valid=$power_valid cpu_power_valid=$cpu_power_valid',
      ({ power_valid, cpu_power_valid, gpuKept, cpuKept }) => {
        const tracker = createSkipTracker();
        const dirty = dirtyPowerPayload();
        const result = mapBenchmarkRow(
          makeV2Row({ power_valid, power_metric_schema_version: 2, cpu_power_valid, ...dirty }),
          tracker,
        );

        expect(result!.metrics.power_valid).toBe(power_valid);
        expect(result!.metrics.cpu_power_valid).toBe(cpu_power_valid);
        for (const key of GPU_SIDE_KEYS) {
          if (gpuKept) expect(result!.metrics[key]).toBe(dirty[key]);
          else expect(result!.metrics).not.toHaveProperty(key);
        }
        for (const key of CPU_SIDE_KEYS) {
          if (cpuKept) expect(result!.metrics[key]).toBe(dirty[key]);
          else expect(result!.metrics).not.toHaveProperty(key);
        }
        if (gpuKept) expect(result!.workers).toHaveLength(2);
        else expect(result!.workers).toBeUndefined();
      },
    );

    it('withholds CPU-side keys that arrive without a cpu_power_valid verdict or with a malformed one', () => {
      const tracker = createSkipTracker();
      const dirty = dirtyPowerPayload();
      const absent = mapBenchmarkRow(
        makeV2Row({ power_valid: 1, power_metric_schema_version: 2, ...dirty }),
        tracker,
      );
      expect(absent!.metrics).not.toHaveProperty('cpu_power_valid');
      for (const key of CPU_SIDE_KEYS) expect(absent!.metrics).not.toHaveProperty(key);
      for (const key of GPU_SIDE_KEYS) expect(absent!.metrics[key]).toBe(dirty[key]);

      const malformed = mapBenchmarkRow(
        makeV2Row({
          power_valid: 1,
          power_metric_schema_version: 2,
          cpu_power_valid: 'garbage',
          ...dirty,
        }),
        tracker,
      );
      expect(malformed!.metrics.cpu_power_valid).toBe(0);
      for (const key of CPU_SIDE_KEYS) expect(malformed!.metrics).not.toHaveProperty(key);
      for (const key of GPU_SIDE_KEYS) expect(malformed!.metrics[key]).toBe(dirty[key]);
    });

    it.each([
      { power_valid: 0, idle_power_valid: 1, stored: 1, idleKept: true },
      { power_valid: 1, idle_power_valid: 0, stored: 0, idleKept: false },
      { power_valid: 1, idle_power_valid: 'garbage', stored: 0, idleKept: false },
      { power_valid: 1, idle_power_valid: undefined, stored: undefined, idleKept: false },
    ])(
      'keeps idle keys only on idle_power_valid=1, whatever power_valid says: power_valid=$power_valid idle_power_valid=$idle_power_valid',
      ({ power_valid, idle_power_valid, stored, idleKept }) => {
        const idle = {
          idle_duration_s: 25,
          idle_avg_power_w: 118.2,
          idle_avg_total_gpu_power_w: 945.4,
          idle_avg_cpu_socket_power_w: 94.8,
          idle_avg_total_module_power_w: 2156,
        };
        const tracker = createSkipTracker();
        const result = mapBenchmarkRow(
          makeV2Row({
            power_valid,
            power_metric_schema_version: 2,
            ...(idle_power_valid === undefined ? {} : { idle_power_valid }),
            ...idle,
          }),
          tracker,
        );

        expect(result!.metrics.idle_power_valid).toBe(stored);
        for (const [key, value] of Object.entries(idle)) {
          if (idleKept) expect(result!.metrics[key]).toBe(value);
          else expect(result!.metrics).not.toHaveProperty(key);
        }
        expect(tracker.unexpectedMetrics.size).toBe(0);
      },
    );

    it('keeps every measured key and the workers payload on valid verdicts', () => {
      const tracker = createSkipTracker();
      const dirty = dirtyPowerPayload();
      const result = mapBenchmarkRow(
        makeV2Row({ power_valid: 1, power_metric_schema_version: 2, cpu_power_valid: 1, ...dirty }),
        tracker,
      );

      expect(result!.metrics.power_valid).toBe(1);
      for (const key of MEASURED_POWER_METRIC_KEYS) {
        expect(result!.metrics[key]).toBe(dirty[key]);
      }
      expect(result!.workers).toHaveLength(2);
    });

    it('leaves legacy rows without a GPU verdict untouched (historical measurements kept)', () => {
      const tracker = createSkipTracker();
      const dirty = dirtyPowerPayload();
      const result = mapBenchmarkRow(makeV2Row(dirty), tracker);

      expect(result!.metrics).not.toHaveProperty('power_valid');
      for (const key of GPU_SIDE_KEYS) {
        expect(result!.metrics[key]).toBe(dirty[key]);
      }
      expect(result!.workers).toHaveLength(2);
    });

    it.each([true, 'garbage', 2, Number.NaN])(
      'scrubs after failing closed on malformed verdict %j',
      (powerValid) => {
        const tracker = createSkipTracker();
        const result = mapBenchmarkRow(
          makeV2Row({ power_valid: powerValid, ...dirtyPowerPayload() }),
          tracker,
        );

        expect(result!.metrics.power_valid).toBe(0);
        for (const key of MEASURED_POWER_METRIC_KEYS) {
          expect(result!.metrics).not.toHaveProperty(key);
        }
        expect(result!.workers).toBeUndefined();
      },
    );

    it('converges a dirty pv=0 artifact to exactly what a clean producer would ship', () => {
      const tracker = createSkipTracker();
      const dirtyResult = mapBenchmarkRow(
        makeV2Row({ power_valid: 0, power_metric_schema_version: 2, ...dirtyPowerPayload() }),
        tracker,
      );
      const cleanResult = mapBenchmarkRow(
        makeV2Row({ power_valid: 0, power_metric_schema_version: 2 }),
        tracker,
      );

      expect(dirtyResult!.metrics).toEqual(cleanResult!.metrics);
      expect(dirtyResult!.workers).toBeUndefined();
      expect(cleanResult!.workers).toBeUndefined();
    });

    it('scrubs agentic rows after the preferFullResponseMetrics reassignment', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeAgenticRow({
          power_valid: 0,
          ...dirtyPowerPayload(),
          mean_full_response_itl: 0.02,
        }),
        tracker,
      );

      expect(result!.metrics.power_valid).toBe(0);
      expect(result!.metrics.mean_itl).toBe(0.02);
      for (const key of MEASURED_POWER_METRIC_KEYS) {
        expect(result!.metrics).not.toHaveProperty(key);
      }
      expect(result!.workers).toBeUndefined();
    });

    it('keeps structured invalid-verdict companions outside the numeric metrics record', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV2Row({
          power_valid: 0,
          power_metric_schema_version: 2,
          ...dirtyPowerPayload(),
          power_invalid_reasons: ['window_too_short'],
          power_audit: { window_start_unix: 1, window_end_unix: 2 },
        }),
        tracker,
      );

      expect(result).not.toBeNull();
      expect(result!.metrics.power_valid).toBe(0);
      expect(result!.metrics.power_metric_schema_version).toBe(2);
      for (const key of MEASURED_POWER_METRIC_KEYS) {
        expect(result!.metrics).not.toHaveProperty(key);
      }
      expect(result!.metrics).not.toHaveProperty('power_invalid_reasons');
      expect(result!.metrics).not.toHaveProperty('power_audit');
      expect(result!.powerInvalidReasons).toEqual(['window_too_short']);
      expect(result!.powerAudit).toEqual({
        window_start_unix: 1,
        window_end_unix: 2,
        producer_sha: null,
        exporter_image_sha256: null,
      });
    });

    it.each([
      ['a valid verdict', { power_valid: 1 }, 'per_request'],
      ['an invalid verdict, which strips the percentiles', { power_valid: 0 }, undefined],
      ['an unknown source', { power_valid: 1, active_token_weight_source: 'mean' }, undefined],
      ['a negative median', { power_valid: 1, active_token_joules_per_query_p50: -5 }, undefined],
      [
        'a P90 below the median',
        { power_valid: 1, active_token_joules_per_query_p90: 1 },
        undefined,
      ],
      ['no request count', { power_valid: 1, active_token_request_count: undefined }, undefined],
      ['a zero request count', { power_valid: 1, active_token_request_count: 0 }, undefined],
      [
        'a fractional request count',
        { power_valid: 1, active_token_request_count: 1.5 },
        undefined,
      ],
    ])(
      'keeps the per-query weight source outside metrics only beside both percentiles: %s',
      (_case, patch, expected) => {
        const result = mapBenchmarkRow(
          makeV2Row({
            power_metric_schema_version: 2,
            ...dirtyPowerPayload(),
            ...patch,
          }),
          createSkipTracker(),
        );

        expect(result!.activeTokenWeightSource).toBe(expected);
        expect(result!.metrics).not.toHaveProperty('active_token_weight_source');
      },
    );
  });

  describe('skip tracking', () => {
    it('skips and counts unmapped model', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV1Row({ infmax_model_prefix: 'nonexistent_model_xyz', model: undefined }),
        tracker,
      );

      expect(result).toBeNull();
      expect(tracker.skips.unmappedModel).toBe(1);
      expect(tracker.unmappedModels.has('nonexistent_model_xyz')).toBe(true);
    });

    it('keeps an unregistered model and hardware under their raw identities only when allowed', () => {
      const row = makeV1Row({
        infmax_model_prefix: 'nonexistent_model_xyz',
        model: undefined,
        hw: 'cluster:imaginary9-lab',
      });
      expect(mapBenchmarkRow(row, createSkipTracker())).toBeNull();

      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(row, tracker, undefined, undefined, {
        allowUnregistered: true,
      });
      expect(result?.config.model).toBe('nonexistent_model_xyz');
      expect(result?.config.hardware).toBe('imaginary9');
      expect(tracker.skips.unmappedModel).toBe(0);
      expect(tracker.skips.unmappedHw).toBe(0);
    });

    it('skips and counts unmapped hardware', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ hw: 'imaginary-gpu-999' }), tracker);

      expect(result).toBeNull();
      expect(tracker.skips.unmappedHw).toBe(1);
      expect(tracker.unmappedHws.has('imaginary-gpu-999')).toBe(true);
    });

    it('skips when ISL/OSL/conc missing', () => {
      const tracker = createSkipTracker();
      const row = makeV1Row();
      delete row.isl;
      delete row.osl;
      const result = mapBenchmarkRow(row, tracker);

      expect(result).toBeNull();
      expect(tracker.skips.noIslOsl).toBe(1);
    });

    it('skips when conc is missing', () => {
      const tracker = createSkipTracker();
      const row = makeV1Row();
      delete row.conc;
      const result = mapBenchmarkRow(row, tracker);

      expect(result).toBeNull();
      expect(tracker.skips.noIslOsl).toBe(1);
    });
  });

  describe('ISL/OSL fallback', () => {
    it('uses islOslFallback when row lacks isl/osl', () => {
      const tracker = createSkipTracker();
      const row = makeV1Row();
      delete row.isl;
      delete row.osl;
      const result = mapBenchmarkRow(row, tracker, { isl: 1024, osl: 8192 });

      expect(result).not.toBeNull();
      expect(result!.isl).toBe(1024);
      expect(result!.osl).toBe(8192);
    });

    it('prefers row isl/osl over fallback', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ isl: 8192, osl: 1024 }), tracker, {
        isl: 1024,
        osl: 1024,
      });

      expect(result!.isl).toBe(8192);
      expect(result!.osl).toBe(1024);
    });
  });

  describe('edge cases', () => {
    it('skips row with zero conc', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ conc: 0 }), tracker);

      expect(result).toBeNull();
      expect(tracker.skips.noIslOsl).toBe(1);
    });

    it('skips row with null isl', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ isl: null }), tracker);

      expect(result).toBeNull();
    });

    it('handles non-numeric metric values gracefully', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV1Row({ tput_per_gpu: 'not_a_number', median_ttft: 50.2 }),
        tracker,
      );

      expect(result).not.toBeNull();
      expect(result!.metrics).not.toHaveProperty('tput_per_gpu');
      expect(result!.metrics.median_ttft).toBe(50.2);
    });

    it('handles empty framework string', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ framework: '' }), tracker);

      expect(result).not.toBeNull();
      expect(result!.config.framework).toBe('');
    });

    it('captures image field with special characters', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV1Row({ image: 'registry.io#org#repo:v1.2.3-rc1+build.123' }),
        tracker,
      );

      expect(result!.image).toBe('registry.io/org/repo:v1.2.3-rc1+build.123');
    });

    it('handles v2 row with missing optional parallelism fields', () => {
      const tracker = createSkipTracker();
      const row = makeV2Row();
      delete row.prefill_num_workers;
      delete row.decode_num_workers;
      const result = mapBenchmarkRow(row, tracker);

      expect(result!.config.prefillNumWorkers).toBe(0);
      expect(result!.config.decodeNumWorkers).toBe(0);
    });

    it('parses string numeric values for isl/osl/conc', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ isl: '2048', osl: '4096', conc: '32' }), tracker);

      expect(result!.isl).toBe(2048);
      expect(result!.osl).toBe(4096);
      expect(result!.conc).toBe(32);
    });

    it('handles disagg field as string "True"', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ disagg: 'True' }), tracker);

      expect(result!.config.disagg).toBe(true);
    });

    it('handles spec_decoding=mtp', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ spec_decoding: 'mtp' }), tracker);

      expect(result!.config.specMethod).toBe('mtp');
    });
  });

  describe('framework normalization', () => {
    it('normalizes sglang-disagg to mori-sglang + disagg=true', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ framework: 'sglang-disagg' }), tracker);

      expect(result!.config.framework).toBe('mori-sglang');
      expect(result!.config.disagg).toBe(true);
    });

    it('normalizes legacy Dynamo rows without a disagg field to disagg=true', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ framework: 'dynamo-trtllm' }), tracker);

      expect(result!.config.framework).toBe('dynamo-trt');
      expect(result!.config.disagg).toBe(true);
    });

    it.each(['dynamo-vllm', 'mori-sglang'])(
      'preserves explicit aggregate topology for %s',
      (framework) => {
        const tracker = createSkipTracker();
        const result = mapBenchmarkRow(
          makeV2Row({
            framework,
            disagg: false,
            is_multinode: true,
            prefill_tp: 8,
            prefill_ep: 1,
            prefill_num_workers: 1,
            num_prefill_gpu: 16,
            prefill_pp: 2,
            decode_tp: 0,
            decode_ep: 0,
            decode_num_workers: 0,
            num_decode_gpu: 0,
            decode_pp: 1,
          }),
          tracker,
        );

        expect(result!.config.framework).toBe(framework);
        expect(result!.config.disagg).toBe(false);
        expect(result!.config.isMultinode).toBe(true);
        expect(result!.config.prefillTp).toBe(8);
        expect(result!.config.decodeTp).toBe(8);
        expect(result!.config.prefillEp).toBe(1);
        expect(result!.config.decodeEp).toBe(1);
        expect(result!.config.numPrefillGpu).toBe(16);
        expect(result!.config.numDecodeGpu).toBe(16);
        expect(result!.metrics.prefill_pp).toBe(2);
        expect(result!.metrics.decode_pp).toBe(2);
      },
    );

    it('keeps legacy disagg=false Dynamo artifacts disaggregated when decode workers exist', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV2Row({
          framework: 'dynamo-vllm',
          disagg: false,
          prefill_num_workers: 1,
          decode_num_workers: 1,
        }),
        tracker,
      );

      expect(result!.config.disagg).toBe(true);
    });
  });

  describe('image field', () => {
    it('replaces # with / in image path', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV1Row({ image: 'nvcr.io#nvidia#tritonserver:24.07' }),
        tracker,
      );

      expect(result!.image).toBe('nvcr.io/nvidia/tritonserver:24.07');
    });

    it('returns null when image not present', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row(), tracker);

      expect(result!.image).toBeNull();
    });
  });

  describe('recipe fingerprint', () => {
    it('preserves the producer fingerprint outside metrics', () => {
      const result = mapBenchmarkRow(
        makeV1Row({
          recipe_fingerprint: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        }),
        createSkipTracker(),
      );

      expect(result!.recipeFingerprint).toBe(
        'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      );
      expect(result!.metrics).not.toHaveProperty('recipe_fingerprint');
    });

    it('uses null for legacy artifacts without a fingerprint', () => {
      const result = mapBenchmarkRow(makeV1Row(), createSkipTracker());

      expect(result!.recipeFingerprint).toBeNull();
    });
  });

  describe('spec_decoding', () => {
    it('normalizes spec_decoding to lowercase', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ spec_decoding: 'Eagle' }), tracker);

      expect(result!.config.specMethod).toBe('eagle');
    });

    it('defaults to none when absent', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row(), tracker);

      expect(result!.config.specMethod).toBe('none');
    });
  });

  describe('precision', () => {
    it('lowercases precision', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ precision: 'FP8' }), tracker);

      expect(result!.config.precision).toBe('fp8');
    });

    it('defaults to empty string when absent and flags as unmapped', () => {
      const tracker = createSkipTracker();
      const row = makeV1Row();
      delete row.precision;
      const result = mapBenchmarkRow(row, tracker);

      expect(result!.config.precision).toBe('');
      expect(tracker.unmappedPrecisions.has('')).toBe(true);
    });
  });

  describe('is_multinode', () => {
    it('parses is_multinode boolean', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ is_multinode: true }), tracker);

      expect(result!.config.isMultinode).toBe(true);
    });

    it('parses is_multinode string "True"', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row({ is_multinode: 'True' }), tracker);

      expect(result!.config.isMultinode).toBe(true);
    });

    it('defaults to false when absent', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row(), tracker);

      expect(result!.config.isMultinode).toBe(false);
    });
  });

  describe('workers payload (multinode / disagg measured power)', () => {
    it('leaves workers undefined when the row omits the field', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row(), tracker);

      expect(result!.workers).toBeUndefined();
    });

    it('extracts a multinode disagg workers array intact', () => {
      const tracker = createSkipTracker();
      const workers = [
        {
          role: 'prefill',
          worker_idx: 0,
          hosts: ['pn0'],
          num_gpus: 4,
          avg_power_w: 612.3,
          avg_temp_c: 71.2,
          peak_temp_c: 78,
          avg_util_pct: 92.1,
          avg_mem_used_mb: 65432,
        },
        {
          role: 'decode',
          worker_idx: 0,
          hosts: ['dn0', 'dn1', 'dn2', 'dn3'],
          num_gpus: 16,
          avg_power_w: 712.1,
        },
      ];
      const result = mapBenchmarkRow(makeV2Row({ workers }), tracker);

      expect(result!.workers).toHaveLength(2);
      expect(result!.workers![0].role).toBe('prefill');
      expect(result!.workers![0].hosts).toEqual(['pn0']);
      expect(result!.workers![0].avg_power_w).toBe(612.3);
      expect(result!.workers![0].avg_temp_c).toBe(71.2);
      expect(result!.workers![0].peak_temp_c).toBe(78);
      expect(result!.workers![0].avg_util_pct).toBe(92.1);
      expect(result!.workers![0].avg_mem_used_mb).toBe(65432);
      expect(result!.workers![1].role).toBe('decode');
      expect(result!.workers![1].hosts).toEqual(['dn0', 'dn1', 'dn2', 'dn3']);
      expect(result!.workers![1].num_gpus).toBe(16);
      expect(result!.workers![1].avg_temp_c).toBeUndefined();
    });

    it('does not write workers into the metrics record', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV1Row({
          workers: [{ role: 'prefill', worker_idx: 0, num_gpus: 4, avg_power_w: 500 }],
        }),
        tracker,
      );

      expect(result!.metrics).not.toHaveProperty('workers');
    });

    it('captures the NVL72 CPU-side keys without reporting them as unexpected', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV2Row({
          power_valid: 1,
          power_metric_schema_version: 2,
          cpu_power_valid: 1,
          avg_cpu_socket_power_w: 250.5,
          avg_total_cpu_power_w: 1002,
          total_cpu_energy_j: 601200,
          avg_total_module_power_w: 17203,
          total_module_energy_j: 10321800,
        }),
        tracker,
      );
      expect(result!.metrics).toMatchObject({
        cpu_power_valid: 1,
        avg_cpu_socket_power_w: 250.5,
        avg_total_cpu_power_w: 1002,
        total_cpu_energy_j: 601200,
        avg_total_module_power_w: 17203,
        total_module_energy_j: 10321800,
      });
      expect([...tracker.unexpectedMetrics]).toEqual([]);
    });

    it('stores an unknown numeric field and reports it on the tracker instead of logging', () => {
      const warn = spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const tracker = createSkipTracker();
        const result = mapBenchmarkRow(makeV2Row({ brand_new_metric_ms: 12.5 }), tracker);
        expect(result!.metrics.brand_new_metric_ms).toBe(12.5);
        expect([...tracker.unexpectedMetrics]).toEqual(['brand_new_metric_ms']);
        expect(warn).not.toHaveBeenCalled();
      } finally {
        warn.mockRestore();
      }
    });

    it('captures new cluster-wide temp / util / mem scalars into metrics', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(
        makeV1Row({
          avg_temp_c: 68.4,
          peak_temp_c: 79.2,
          avg_util_pct: 88.5,
          avg_mem_used_mb: 71234.5,
        }),
        tracker,
      );

      expect(result!.metrics.avg_temp_c).toBe(68.4);
      expect(result!.metrics.peak_temp_c).toBe(79.2);
      expect(result!.metrics.avg_util_pct).toBe(88.5);
      expect(result!.metrics.avg_mem_used_mb).toBe(71234.5);
    });

    it('backward-compat: row without temp/util/mem still maps cleanly', () => {
      const tracker = createSkipTracker();
      const result = mapBenchmarkRow(makeV1Row(), tracker);

      expect(result).not.toBeNull();
      expect(result!.metrics).not.toHaveProperty('avg_temp_c');
      expect(result!.metrics).not.toHaveProperty('peak_temp_c');
      expect(result!.metrics).not.toHaveProperty('avg_util_pct');
      expect(result!.metrics).not.toHaveProperty('avg_mem_used_mb');
      expect(result!.workers).toBeUndefined();
    });
  });
});

function supplementalMetrics(overrides: Record<string, any> = {}): Record<string, number> {
  const { workers: _workers, ...measured } = dirtyPowerPayload();
  return { tput_per_gpu: 567.8, ...measured, ...overrides };
}

describe('scrubWithheldPowerMetrics (direct)', () => {
  it('strips every measured key on power_valid=0 and reports withheld', () => {
    const metrics = supplementalMetrics({ power_valid: 0, power_metric_schema_version: 2 });

    expect(scrubWithheldPowerMetrics(metrics)).toBe(true);
    for (const key of MEASURED_POWER_METRIC_KEYS) {
      expect(metrics).not.toHaveProperty(key);
    }
    expect(metrics.power_valid).toBe(0);
    expect(metrics.power_metric_schema_version).toBe(2);
    expect(metrics.tput_per_gpu).toBe(567.8);
  });

  it('leaves power_valid=1 and legacy no-GPU-verdict records untouched', () => {
    for (const metrics of [
      supplementalMetrics({ power_valid: 1, cpu_power_valid: 1 }),
      supplementalMetrics({ cpu_power_valid: 1 }),
    ]) {
      const before = { ...metrics };
      expect(scrubWithheldPowerMetrics(metrics)).toBe(false);
      expect(metrics).toEqual(before);
    }
  });

  it('withholds only the CPU-side keys on cpu_power_valid=0 and leaves GPU power published', () => {
    const metrics = supplementalMetrics({ power_valid: 1, cpu_power_valid: 0 });
    const before = { ...metrics };
    expect(scrubWithheldPowerMetrics(metrics)).toBe(false);
    expect(metrics.cpu_power_valid).toBe(0);
    for (const key of CPU_SIDE_KEYS) expect(metrics).not.toHaveProperty(key);
    for (const key of GPU_SIDE_KEYS) expect(metrics[key]).toBe(before[key]);
    expect(metrics.avg_power_w).toBe(685.5);
  });

  it('keeps the CPU-side keys on power_valid=0 when cpu_power_valid=1', () => {
    const metrics = supplementalMetrics({ power_valid: 0, cpu_power_valid: 1 });
    expect(scrubWithheldPowerMetrics(metrics)).toBe(true);
    for (const key of GPU_SIDE_KEYS) expect(metrics).not.toHaveProperty(key);
    for (const key of CPU_SIDE_KEYS) expect(metrics).toHaveProperty(key);
    expect(metrics.avg_total_module_power_w).toBe(17203);
  });

  it('normalizes cpu_power_valid as a verdict, independent of power_valid', () => {
    const metrics = supplementalMetrics({ power_valid: 1, cpu_power_valid: '1' });
    normalizePowerContractMetrics(metrics, metrics);
    expect(metrics.cpu_power_valid).toBe(1);
    expect(scrubWithheldPowerMetrics(metrics)).toBe(false);
    expect(metrics.avg_total_cpu_power_w).toBe(1002);

    const malformed = supplementalMetrics({ power_valid: 1, cpu_power_valid: 2 });
    normalizePowerContractMetrics(malformed, malformed);
    expect(malformed.cpu_power_valid).toBe(0);
    expect(malformed.avg_total_cpu_power_w).toBe(1002);
    expect(scrubWithheldPowerMetrics(malformed)).toBe(false);
    expect(malformed).not.toHaveProperty('avg_total_cpu_power_w');
    expect(malformed.avg_power_w).toBe(685.5);

    const absent = supplementalMetrics({ power_valid: 1 });
    normalizePowerContractMetrics(absent, absent);
    expect(absent).not.toHaveProperty('cpu_power_valid');
    expect(scrubWithheldPowerMetrics(absent)).toBe(false);
    for (const key of CPU_SIDE_KEYS) expect(absent).not.toHaveProperty(key);
  });

  it('fails closed on a malformed verdict when composed with normalization', () => {
    const metrics = supplementalMetrics({ power_valid: 2 });
    normalizePowerContractMetrics(metrics, metrics);
    expect(scrubWithheldPowerMetrics(metrics)).toBe(true);

    expect(metrics.power_valid).toBe(0);
    for (const key of MEASURED_POWER_METRIC_KEYS) {
      expect(metrics).not.toHaveProperty(key);
    }
  });
});

describe('extractWorkers', () => {
  it('returns undefined for non-array input', () => {
    expect(extractWorkers(undefined)).toBeUndefined();
    expect(extractWorkers(null)).toBeUndefined();
    expect(extractWorkers('not-an-array')).toBeUndefined();
    expect(extractWorkers(42)).toBeUndefined();
    expect(extractWorkers({ role: 'prefill' })).toBeUndefined();
  });

  it('returns undefined for an empty array', () => {
    expect(extractWorkers([])).toBeUndefined();
  });

  it('keeps well-formed entries and drops malformed ones', () => {
    const result = extractWorkers([
      { role: 'prefill', worker_idx: 0, num_gpus: 4, avg_power_w: 500 },
      { worker_idx: 1, num_gpus: 4, avg_power_w: 500 },
      { role: 'decode', worker_idx: 0, num_gpus: 4 },
      { role: 'frontend', worker_idx: 0, num_gpus: 0, avg_power_w: 0 },
    ]);

    expect(result).toHaveLength(2);
    expect(result![0].role).toBe('prefill');
    expect(result![1].role).toBe('frontend');
    expect(result![1].avg_power_w).toBe(0);
  });

  it('coerces string-numeric values via parseNum / parseInt2', () => {
    const result = extractWorkers([
      {
        role: 'decode',
        worker_idx: '2',
        num_gpus: '8',
        avg_power_w: '712.5',
        avg_temp_c: '71.5',
      },
    ]);

    expect(result).toHaveLength(1);
    expect(result![0].worker_idx).toBe(2);
    expect(result![0].num_gpus).toBe(8);
    expect(result![0].avg_power_w).toBe(712.5);
    expect(result![0].avg_temp_c).toBe(71.5);
  });

  it('drops hosts when it is not an all-string array', () => {
    const result = extractWorkers([
      {
        role: 'prefill',
        worker_idx: 0,
        num_gpus: 4,
        avg_power_w: 500,
        hosts: 'pn0',
      },
      {
        role: 'decode',
        worker_idx: 0,
        num_gpus: 4,
        avg_power_w: 500,
        hosts: ['dn0', 42],
      },
      {
        role: 'agg',
        worker_idx: 0,
        num_gpus: 4,
        avg_power_w: 500,
        hosts: ['ok'],
      },
    ]);

    expect(result).toHaveLength(3);
    expect(result![0].hosts).toBeUndefined();
    expect(result![1].hosts).toBeUndefined();
    expect(result![2].hosts).toEqual(['ok']);
  });

  it('returns undefined when every entry is malformed', () => {
    expect(extractWorkers([null, 'bad', 0, undefined])).toBeUndefined();
  });
});

describe('extractPowerInvalidReasons', () => {
  it('keeps valid snake_case codes in first-seen order', () => {
    expect(
      extractPowerInvalidReasons(['sampling_gap_exceeded', 'expected_gpu_count_mismatch']),
    ).toEqual(['sampling_gap_exceeded', 'expected_gpu_count_mismatch']);
  });

  it('deduplicates preserving first-seen order', () => {
    expect(
      extractPowerInvalidReasons([
        'telemetry_file_missing',
        'no_usable_power_samples',
        'telemetry_file_missing',
      ]),
    ).toEqual(['telemetry_file_missing', 'no_usable_power_samples']);
  });

  it.each([
    ['non-string entry', [42]],
    ['empty string', ['']],
    ['hyphenated code', ['Bad-Reason']],
    ['uppercase code', ['UPPER']],
    ['leading digit', ['9lives']],
    ['65-char code', ['a'.repeat(65)]],
  ])('silently drops %s', (_name, raw) => {
    expect(extractPowerInvalidReasons(raw)).toBeUndefined();
  });

  it('drops malformed entries while keeping valid siblings', () => {
    expect(extractPowerInvalidReasons([42, 'sampling_gap_exceeded', '<img src=x>', null])).toEqual([
      'sampling_gap_exceeded',
    ]);
  });

  it('keeps a 64-char code (boundary)', () => {
    const code = 'a'.repeat(64);
    expect(extractPowerInvalidReasons([code])).toEqual([code]);
  });

  it('caps the result at 32 codes', () => {
    const raw = Array.from({ length: 40 }, (_v, i) => `reason_${i}`);
    const result = extractPowerInvalidReasons(raw);
    expect(result).toHaveLength(32);
    expect(result![0]).toBe('reason_0');
    expect(result![31]).toBe('reason_31');
  });

  it.each([
    ['empty array', []],
    ['non-array object', { reason: 'x' }],
    ['string', 'sampling_gap_exceeded'],
    ['null', null],
    ['undefined', undefined],
  ])('returns undefined (never []) for %s', (_name, raw) => {
    expect(extractPowerInvalidReasons(raw)).toBeUndefined();
  });
});

describe('extractPowerAudit', () => {
  const fullAudit = {
    window_start_unix: 1756174800.25,
    window_end_unix: 1756175400.75,
    expected_gpu_count: 16,
    observed_gpu_count: 16,
    sample_count: 9600,
    max_sample_gap_s: 1.013,
    producer_sha: '887a6cb7c2ec174e5e2b977468a12ab34cd56ef7',
    exporter_image_sha256:
      'sha256:0b7f1a2c3d4e5f60718293a4b5c6d7e8f9012a3b4c5d6e7f8091a2b3c4d5e6f7',
  };

  it('round-trips a full valid object across all 8 fields', () => {
    expect(extractPowerAudit(fullAudit)).toEqual(fullAudit);
  });

  it('keeps topology warnings with their details', () => {
    const warned = {
      ...fullAudit,
      warnings: ['topology_env_mismatch_warning'],
      warning_details: ["declared role GPUs {'agg': 8}, manifest plans {'agg': 4}"],
    };
    expect(extractPowerAudit(warned)).toEqual(warned);
  });

  it('omits Infinity / NaN / junk-string numerics (partial audit beats none)', () => {
    expect(
      extractPowerAudit({
        ...fullAudit,
        window_start_unix: Number.POSITIVE_INFINITY,
        window_end_unix: Number.NaN,
        max_sample_gap_s: 'garbage',
      }),
    ).toEqual({
      expected_gpu_count: 16,
      observed_gpu_count: 16,
      sample_count: 9600,
      producer_sha: fullAudit.producer_sha,
      exporter_image_sha256: fullAudit.exporter_image_sha256,
    });
  });

  it('rejects negative and non-safe-integer counts', () => {
    expect(
      extractPowerAudit({
        ...fullAudit,
        expected_gpu_count: -1,
        observed_gpu_count: Number.MAX_SAFE_INTEGER + 1,
        sample_count: Number.POSITIVE_INFINITY,
      }),
    ).toEqual({
      window_start_unix: fullAudit.window_start_unix,
      window_end_unix: fullAudit.window_end_unix,
      max_sample_gap_s: fullAudit.max_sample_gap_s,
      producer_sha: fullAudit.producer_sha,
      exporter_image_sha256: fullAudit.exporter_image_sha256,
    });
  });

  it('keeps shas trimmed and collapses null / number / oversized shas to null', () => {
    expect(
      extractPowerAudit({
        sample_count: 1,
        producer_sha: '  abc123  ',
        exporter_image_sha256: null,
      }),
    ).toEqual({ sample_count: 1, producer_sha: 'abc123', exporter_image_sha256: null });
    expect(
      extractPowerAudit({
        sample_count: 1,
        producer_sha: 42,
        exporter_image_sha256: 'x'.repeat(129),
      }),
    ).toEqual({ sample_count: 1, producer_sha: null, exporter_image_sha256: null });
  });

  it('nulls the explicit-null numeric fields a producer emits without a benchmark window', () => {
    expect(
      extractPowerAudit({
        window_start_unix: null,
        window_end_unix: null,
        expected_gpu_count: 8,
        observed_gpu_count: 0,
        sample_count: 0,
        max_sample_gap_s: null,
        producer_sha: null,
        exporter_image_sha256: null,
      }),
    ).toEqual({
      expected_gpu_count: 8,
      observed_gpu_count: 0,
      sample_count: 0,
      producer_sha: null,
      exporter_image_sha256: null,
    });
  });

  it('keeps the bounded CPU-side audit block and drops malformed CPU fields', () => {
    const cpu = {
      sensor_kind: 'module',
      source: 'acpi',
      expected_sockets: 4,
      observed_sockets: 4,
      sample_row_count: 2400,
      reason_codes: [],
    };
    expect(extractPowerAudit({ ...fullAudit, cpu })).toEqual({ ...fullAudit, cpu });
    expect(
      extractPowerAudit({
        sample_count: 1,
        cpu: {
          sensor_kind: 'thermocouple',
          source: 'x'.repeat(33),
          expected_sockets: -1,
          observed_sockets: Number.NaN,
          sample_row_count: '12',
          reason_codes: ['cpu_socket_count_mismatch', 'cpu_socket_count_mismatch', '<img>', 7],
        },
      }),
    ).toEqual({
      sample_count: 1,
      producer_sha: null,
      exporter_image_sha256: null,
      cpu: { sample_row_count: 12, reason_codes: ['cpu_socket_count_mismatch'] },
    });
    expect(extractPowerAudit({ sample_count: 1, cpu: {} })).toEqual({
      sample_count: 1,
      producer_sha: null,
      exporter_image_sha256: null,
    });
    expect(extractPowerAudit({ sample_count: 1, cpu: 'acpi' })).not.toHaveProperty('cpu');
  });

  it('keeps the idle window bounds, sample count and reasons and drops malformed ones', () => {
    const idle = {
      idle_window_start_unix: 1756174740.5,
      idle_window_end_unix: 1756174780.5,
      idle_sample_count: 320,
      idle_reason_codes: [],
    };
    expect(extractPowerAudit({ ...fullAudit, ...idle })).toEqual({ ...fullAudit, ...idle });
    expect(
      extractPowerAudit({
        sample_count: 1,
        idle_window_start_unix: Number.POSITIVE_INFINITY,
        idle_window_end_unix: 'junk',
        idle_sample_count: -4,
        idle_reason_codes: ['idle_gpu_busy', 'idle_gpu_busy', '<img>', 7],
      }),
    ).toEqual({
      sample_count: 1,
      producer_sha: null,
      exporter_image_sha256: null,
      idle_reason_codes: ['idle_gpu_busy'],
    });
  });

  it('drops unknown keys (fixed 9-key shape bounds the stored object)', () => {
    expect(extractPowerAudit({ sample_count: 3, integration_method: 'trapezoid' })).toEqual({
      sample_count: 3,
      producer_sha: null,
      exporter_image_sha256: null,
    });
  });

  it.each([
    ['string', 'audit'],
    ['array', [1, 2]],
    ['null', null],
    ['undefined', undefined],
    ['number', 7],
  ])('returns undefined for non-object input: %s', (_name, raw) => {
    expect(extractPowerAudit(raw)).toBeUndefined();
  });

  it('returns undefined for an empty husk (no numerics, both shas null)', () => {
    expect(extractPowerAudit({})).toBeUndefined();
    expect(extractPowerAudit({ producer_sha: null, exporter_image_sha256: 42 })).toBeUndefined();
    expect(extractPowerAudit({ window_start_unix: 'junk' })).toBeUndefined();
  });
});

describe('mapBenchmarkRow — power audit provenance', () => {
  const reasons = ['sampling_gap_exceeded', 'expected_gpu_count_mismatch'];
  const audit = {
    window_start_unix: 1756174800,
    window_end_unix: 1756175400,
    expected_gpu_count: 8,
    observed_gpu_count: 8,
    sample_count: 4800,
    max_sample_gap_s: 1.013,
    producer_sha: null,
    exporter_image_sha256: null,
  };

  it.each([
    ['v1', makeV1Row],
    ['v2', makeV2Row],
    ['agentic', makeAgenticRow],
  ])('lands the contract fields on BenchmarkParams for %s rows', (_name, makeRow) => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(
      makeRow({ power_valid: 0, power_invalid_reasons: reasons, power_audit: audit }),
      tracker,
    );
    expect(result!.powerInvalidReasons).toEqual(reasons);
    expect(result!.powerAudit).toEqual(audit);
  });

  it('stores provenance from valid rows too (tolerance in both directions)', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(makeV2Row({ power_valid: 1, power_audit: audit }), tracker);
    expect(result!.metrics.power_valid).toBe(1);
    expect(result!.powerAudit).toEqual(audit);
    expect(result!.powerInvalidReasons).toBeUndefined();
  });

  it('leaves both fields undefined on legacy rows', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(makeV2Row(), tracker);
    expect(result!.powerInvalidReasons).toBeUndefined();
    expect(result!.powerAudit).toBeUndefined();
  });

  it("never captures a malformed ['5'] reasons array as a numeric metric", () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(makeV2Row({ power_invalid_reasons: ['5'] }), tracker);
    expect(result!.metrics).not.toHaveProperty('power_invalid_reasons');
    expect(result!.powerInvalidReasons).toBeUndefined();
    expect(tracker.unexpectedMetrics.has('power_invalid_reasons')).toBe(false);
  });
});

it('never accepts server response evidence from a producer artifact', () => {
  const row = makeAgenticRow({
    server_counter_pair_verified: 1,
    server_mixed_window: 1,
    server_trace_identity_mismatch: 1,
    server_response_prompt_tokens: 2000,
    server_response_generation_tokens: 100,
    server_response_requests: 10,
  });
  const { metrics } = mapBenchmarkRow(row, createSkipTracker())!;
  expect(metrics.server_response_prompt_tokens).toBeUndefined();
  expect(metrics.server_response_generation_tokens).toBeUndefined();
  expect(metrics.server_response_requests).toBeUndefined();
  expect(metrics.server_counter_pair_verified).toBeUndefined();
  expect(metrics.server_mixed_window).toBeUndefined();
  expect(metrics.server_trace_identity_mismatch).toBeUndefined();
});

describe('mapBenchmarkRow — agentic interactivity normalization', () => {
  it('derives *_intvty from 1/*_itl, discarding the artifact value', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(
      makeAgenticRow({
        p90_itl: 0.0893,
        p90_intvty: 23.91,
        p75_itl: 0.0692,
        p75_intvty: 19,
      }),
      tracker,
    );
    expect(result!.benchmarkType).toBe('agentic_traces');
    expect(result!.metrics.p90_intvty).toBeCloseTo(1 / 0.0893, 6);
    expect(result!.metrics.p75_intvty).toBeCloseTo(1 / 0.0692, 6);
  });

  it('derives *_intvty even when the artifact omits it', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(makeAgenticRow({ p90_itl: 0.1 }), tracker);
    expect(result!.metrics.p90_intvty).toBeCloseTo(10, 6);
  });

  it('does not touch *_intvty for single_turn rows', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(makeV1Row({ p90_itl: 0.05, p90_intvty: 999 }), tracker);
    expect(result!.metrics.p90_intvty).toBe(999);
  });

  it('DELETES a stale artifact *_intvty when the matching *_itl is absent', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(makeAgenticRow({ p90_intvty: 42, p95_itl: 0.2 }), tracker);
    expect(result!.metrics).not.toHaveProperty('p90_intvty');
    expect(result!.metrics.p95_intvty).toBeCloseTo(5, 6);
  });

  it('DELETES a stale artifact *_intvty when the matching *_itl is zero/invalid', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(makeAgenticRow({ p90_itl: 0, p90_intvty: 42 }), tracker);
    expect(result!.metrics).not.toHaveProperty('p90_intvty');
  });
});

function makeV3AgenticRow(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    infmax_model_prefix: 'dsv4',
    hw: 'cluster:b300-nv',
    framework: 'vllm',
    precision: 'fp4',
    spec_decoding: 'none',
    disagg: false,
    scenario_type: 'agentic-coding',
    is_multinode: false,
    tp: 4,
    ep: 1,
    dp_attention: 'false',
    conc: 16,
    image: 'vllm/vllm-openai:v0.23.0',
    kv_offloading: 'none',
    kv_offload_backend: '',
    num_requests_total: 1648,
    num_requests_successful: 1648,
    dataset: {
      source_type: 'public_dataset',
      hf_dataset_name: 'semianalysisai/cc-traces-weka-062126',
    },
    request_metrics: {
      qps: {
        window_seconds: 1,
        samples: 7209,
        mean: 0.22846,
        p50: 0,
        p75: 0,
        p90: 1,
        p95: 1,
        std: 0.60707,
      },
      latency: {
        ttft: {
          mean: 12.90033,
          p50: 1.49712,
          p75: 12.09501,
          p90: 56.22194,
          p95: 68.03156,
          std: 22.68353,
        },
        e2el: {
          mean: 81.05644,
          p50: 26.18817,
          p75: 84.93601,
          p90: 199.85996,
          p95: 360.31579,
          std: 149.59205,
        },
        itl: {
          mean: 0.07548,
          p50: 0.03677,
          p75: 0.10253,
          p90: 0.16652,
          p95: 0.22255,
          std: 0.08327,
        },
        tpot: {
          mean: 0.07548,
          p50: 0.03677,
          p75: 0.10253,
          p90: 0.16652,
          p95: 0.22255,
          std: 0.08327,
        },
        intvty: {
          mean: 13.2482,
          p50: 27.19411,
          p75: 9.75304,
          p90: 6.00526,
          p95: 4.49335,
          std: 24.77636,
        },
      },
      tokens: {
        input: {
          mean: 157676.054,
          p50: 96047,
          p75: 197684.25,
          p90: 404935.9,
          p95: 547502.85,
          std: 152480.17653,
        },
        output_actual: {
          mean: 849.06735,
          p50: 290.5,
          p75: 783.5,
          p90: 2231.8,
          p95: 3915.45,
          std: 1568.90823,
        },
        output_expected: {
          mean: 1432.32728,
          p50: 571.5,
          p75: 1820,
          p90: 3927,
          p95: 5312.9,
          std: 2067.19215,
        },
      },
      throughput: {
        input: { tokens_per_second: 35980.14001 },
        output: { tokens_per_second: 193.7489 },
        total: { tokens_per_second: 36173.88892 },
        duration_seconds: 7222.04352,
        per_gpu: {
          total_tput_tps: 9043.47223,
          output_tput_tps: 48.43723,
          input_tput_tps: 8995.035,
        },
      },
      cache: { theoretical_cache_hit_rate: 0.97509 },
    },
    server_metrics: {
      present: true,
      adapter: 'vllm',
      metric_count: 49,
      cache: {
        gpu_cache_hit_rate: 0.78539,
        cpu_cache_hit_rate: 0,
        external_cache_hit_rate: 0,
        overall_cache_hit_rate: 0.78539,
        prefix_cache_hits: 205576960,
        prefix_cache_queries: 261750519,
        frontend_cache_hit_rate: null,
      },
      kv_cache: { gpu_usage_pct: 0.82134, cpu_usage_pct: null, cpu_used_tokens: null },
      tokens: {
        prompt_total: 261750519,
        generation_total: 1422696,
        requests_completed: 1648,
        prompt_by_source: {
          gpu_cache_hit: 205576960,
          cpu_or_external_cache_hit: 0,
          computed: 56173559,
        },
      },
      sources: [{ id: 'combined|http://localhost:8888/metrics|engine=0', role: 'combined' }],
    },
    ...overrides,
  };
}

describe('mapBenchmarkRow — v3 agentic nested agg schema', () => {
  it.each<[Record<string, unknown>, number]>([
    [{}, 4],
    [{ tp: 8, ep: 8, pp: 2, dcp_size: 8 }, 16],
    [{ pcp_size: 2 }, 8],
    [{ tp: '4', ep: '4', pp: '1', pcp_size: '1' }, 4],
    [{ num_gpus: 8 }, 8],
    [{ num_gpus: true }, 16],
    [{ is_multinode: undefined }, 16],
    [{ disagg: true }, 4],
    [{ framework: 'mori-sglang' }, 4],
    [{ pp: true }, 16],
    [{ pp: null }, 16],
    [{ request_metrics: undefined }, 4],
  ])('counts physical GPUs for the AgentX producer shape %j', (overrides, expected) => {
    const result = mapBenchmarkRow(
      makeV3AgenticRow({
        infmax_model_prefix: 'qwen3.8next',
        hw: 'cluster:h200-dgxc',
        framework: 'sglang',
        precision: 'fp8',
        tp: 4,
        ep: 4,
        pp: 1,
        pcp_size: 1,
        ...overrides,
      }),
      createSkipTracker(),
    );

    expect(result!.config.numPrefillGpu).toBe(expected);
    expect(result!.config.numDecodeGpu).toBe(expected);
    expect(result!.config.prefillEp).toBe(Number(overrides.ep ?? 4));
  });

  it('maps identity/routing and flattens the nested containers', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(makeV3AgenticRow(), tracker);

    expect(result).not.toBeNull();
    expect(result!.benchmarkType).toBe('agentic_traces');
    expect(result!.config.hardware).toBe('b300');
    expect(result!.conc).toBe(16);
    expect(result!.isl).toBeNull();
    expect(result!.osl).toBeNull();

    const m = result!.metrics;
    expect(m.median_ttft).toBeCloseTo(1.49712, 6);
    expect(m.p90_ttft).toBeCloseTo(56.22194, 6);
    expect(m.std_e2el).toBeCloseTo(149.59205, 6);
    expect(m.p95_itl).toBeCloseTo(0.22255, 6);
    expect(m.mean_tpot).toBeCloseTo(0.07548, 6);
    expect(m.median_qps).toBe(0);
    expect(m.p90_input_tokens).toBeCloseTo(404935.9, 3);
    expect(m.median_output_tokens_actual).toBeCloseTo(290.5, 3);
    expect(m.p95_output_tokens_expected).toBeCloseTo(5312.9, 3);
    expect(m.tput_per_gpu).toBeCloseTo(9043.47223, 3);
    expect(m.output_tput_per_gpu).toBeCloseTo(48.43723, 3);
    expect(m.input_tput_per_gpu).toBeCloseTo(8995.035, 3);
    expect(m.total_tput_tps).toBeCloseTo(36173.88892, 3);
    expect(m.duration_seconds).toBeCloseTo(7222.04352, 3);
    expect(m.theoretical_cache_hit_rate).toBeCloseTo(0.97509, 6);
    expect(m.server_gpu_cache_hit_rate).toBeCloseTo(0.78539, 6);
    expect(m.server_external_cache_hit_rate).toBe(0);
    expect(m.gpu_kv_cache_usage_pct).toBeCloseTo(0.82134, 6);
    expect(m.total_prompt_tokens).toBe(261750519);
    expect(m.total_generation_tokens).toBe(1422696);
    expect(m.total_requests_completed).toBe(1648);
    expect(m).not.toHaveProperty('request_metrics');
    expect(m).not.toHaveProperty('server_metrics');
  });

  describe('disaggregated throughput basis', () => {
    const disaggOverrides = {
      framework: 'dynamo-sglang',
      disagg: true,
      is_multinode: true,
      prefill_tp: 4,
      prefill_ep: 1,
      prefill_dp_attention: false,
      prefill_num_workers: 1,
      decode_tp: 8,
      decode_ep: 1,
      decode_dp_attention: false,
      decode_num_workers: 4,
      num_prefill_gpu: 4,
      num_decode_gpu: 32,
    };

    it('rescales per-total agentic rates to input per prefill chip and output per decode chip', () => {
      const result = mapBenchmarkRow(makeV3AgenticRow(disaggOverrides), createSkipTracker())!;
      expect(result.config.disagg).toBe(true);
      expect(result.config.numPrefillGpu).toBe(4);
      expect(result.config.numDecodeGpu).toBe(32);
      const m = result.metrics;
      expect(m.tput_per_gpu).toBeCloseTo(9043.47223, 3);
      expect(m.input_tput_per_gpu).toBeCloseTo((8995.035 * 36) / 4, 2);
      expect(m.output_tput_per_gpu).toBeCloseTo((48.43723 * 36) / 32, 4);
      expect(m.input_tput_per_total_gpu).toBeCloseTo(8995.035, 3);
      expect(m.output_tput_per_total_gpu).toBeCloseTo(48.43723, 4);
    });

    it('leaves rates alone when the producer already reports them per pool', () => {
      const row = makeV3AgenticRow(disaggOverrides);
      row.request_metrics.throughput.per_gpu = {
        total_tput_tps: 9043.47223,
        input_tput_tps: (8995.035 * 36) / 4,
        output_tput_tps: (48.43723 * 36) / 32,
      };
      const m = mapBenchmarkRow(row, createSkipTracker())!.metrics;
      expect(m.input_tput_per_gpu).toBeCloseTo((8995.035 * 36) / 4, 2);
      expect(m.output_tput_per_gpu).toBeCloseTo((48.43723 * 36) / 32, 4);
      expect(m).not.toHaveProperty('input_tput_per_total_gpu');
    });

    it('rescales single-node agentic rows that record a real split', () => {
      const m = mapBenchmarkRow(
        makeV3AgenticRow({ ...disaggOverrides, is_multinode: false }),
        createSkipTracker(),
      )!.metrics;
      expect(m.input_tput_per_gpu).toBeCloseTo((8995.035 * 36) / 4, 2);
      expect(m.input_tput_per_total_gpu).toBeCloseTo(8995.035, 3);
    });

    it('leaves agentic rows that mirror the deployment into both pool fields alone', () => {
      const m = mapBenchmarkRow(
        makeV3AgenticRow({
          ...disaggOverrides,
          prefill_num_workers: 0,
          decode_num_workers: 0,
          num_prefill_gpu: 8,
          num_decode_gpu: 8,
        }),
        createSkipTracker(),
      )!.metrics;
      expect(m.input_tput_per_gpu).toBeCloseTo(8995.035, 3);
      expect(m).not.toHaveProperty('input_tput_per_total_gpu');
    });

    it('does not touch fixed-sequence disaggregated rows', () => {
      const m = mapBenchmarkRow(
        makeV1Row({
          ...disaggOverrides,
          framework: 'dynamo-trt',
          tput_per_gpu: 1000,
          input_tput_per_gpu: 900,
          output_tput_per_gpu: 100,
        }),
        createSkipTracker(),
      )!.metrics;
      expect(m.input_tput_per_gpu).toBe(900);
      expect(m.output_tput_per_gpu).toBe(100);
      expect(m).not.toHaveProperty('output_tput_per_total_gpu');
    });
  });

  it('re-derives *_intvty from *_itl (matching the pre-inverted artifact values)', () => {
    const tracker = createSkipTracker();
    const m = mapBenchmarkRow(makeV3AgenticRow(), tracker)!.metrics;
    expect(m.median_intvty).toBeCloseTo(1 / 0.03677, 6);
    expect(m.p90_intvty).toBeCloseTo(1 / 0.16652, 6);
    expect(m.median_intvty).toBeCloseTo(27.19411, 2);
    expect(m.p90_intvty).toBeCloseTo(6.00526, 2);
    expect(m.std_intvty).toBeCloseTo(24.77636, 6);
  });

  it('makes full-response ITL canonical when the aggregate provides it', () => {
    const tracker = createSkipTracker();
    const row = makeV3AgenticRow();
    row.request_metrics.latency.itl.p99 = 0.2;
    row.request_metrics.latency.intvty.p99 = 5;
    row.request_metrics.latency.full_response_itl = {
      mean: 0.005,
      p50: 0.004,
      p75: 0.006,
      std: 0.001,
    };
    row.request_metrics.latency.full_response_intvty = {
      mean: 200,
      p50: 250,
      p75: 166.666667,
      std: 20,
    };

    const metrics = mapBenchmarkRow(row, tracker)!.metrics;

    expect(metrics.median_full_response_itl).toBe(0.004);
    expect(metrics.p75_full_response_itl).toBe(0.006);
    expect(metrics.median_itl).toBe(0.004);
    expect(metrics.p75_intvty).toBeCloseTo(1 / 0.006, 6);
    expect(metrics.std_itl).toBe(0.001);
    expect(metrics.std_intvty).toBe(20);
    expect(metrics).not.toHaveProperty('p99_itl');
    expect(metrics).not.toHaveProperty('p99_intvty');
  });

  it('flattens the run-reported E2E normalized interactivity percentiles', () => {
    const tracker = createSkipTracker();
    const row = makeV3AgenticRow();
    row.request_metrics.latency.e2e_norm_intvty = { mean: 21.9, p50: 29.8, p75: 22.6, p90: 16.2 };

    const metrics = mapBenchmarkRow(row, tracker)!.metrics;

    expect(metrics.median_e2e_norm_intvty).toBe(29.8);
    expect(metrics.p75_e2e_norm_intvty).toBe(22.6);
    expect(metrics.p90_e2e_norm_intvty).toBe(16.2);
  });

  it("maps kv_offloading 'none' to offload off and skips the empty backend", () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(makeV3AgenticRow(), tracker);
    expect(result!.offloadMode).toBe('off');
    expect(result!.metrics).not.toHaveProperty('kv_offload_backend');
  });

  it("maps kv_offloading 'dram' + backend to offload on with the backend preserved", () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(
      makeV3AgenticRow({ kv_offloading: 'dram', kv_offload_backend: 'mooncake', conc: 32 }),
      tracker,
    );
    expect(result!.offloadMode).toBe('on');
    expect((result!.metrics as Record<string, unknown>).kv_offloading).toBe('dram');
    expect((result!.metrics as Record<string, unknown>).kv_offload_backend).toBe('mooncake');
  });

  it('flattens current backend metadata and preserves its independent version', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(
      makeV3AgenticRow({
        kv_offloading: 'dram',
        kv_offload_backend: { name: 'lmcache', version: '0.5.1' },
      }),
      tracker,
    );
    const metrics = result!.metrics as Record<string, unknown>;
    expect(metrics.kv_offload_backend).toBe('lmcache');
    expect(metrics.kv_offload_backend_version).toBe('0.5.1');
  });

  it('flattens agentic router metadata and preserves its version', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(
      makeV3AgenticRow({ router: { name: 'vllm-router', version: '0.1.14' } }),
      tracker,
    );
    const metrics = result!.metrics as Record<string, unknown>;
    expect(metrics.router_name).toBe('vllm-router');
    expect(metrics.router_version).toBe('0.1.14');
  });

  it('still applies the failed-run guard to v3 rows', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(
      makeV3AgenticRow({ num_requests_successful: 0, num_requests_total: 100 }),
      tracker,
    );
    expect(result).toBeNull();
    expect(tracker.skips.failedRun).toBe(1);
  });

  it('skips rows where the server never came up (zero total requests)', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(
      makeV3AgenticRow({ num_requests_successful: 0, num_requests_total: 0 }),
      tracker,
    );
    expect(result).toBeNull();
    expect(tracker.skips.failedRun).toBe(1);
  });

  it('leaves v2 flat agentic rows byte-identical (no flattening applied)', () => {
    const tracker = createSkipTracker();
    const result = mapBenchmarkRow(
      makeAgenticRow({ p90_itl: 0.1, mean_ttft: 1.5, offload_mode: 'on' }),
      tracker,
    );
    expect(result!.metrics.mean_ttft).toBe(1.5);
    expect(result!.metrics.p90_intvty).toBeCloseTo(10, 6);
    expect(result!.offloadMode).toBe('on');
  });
});

describe('CPU-side power ingestion', () => {
  it.each([
    { gpu: 1, cpu: 1, cpuValid: 1, watts: 501 },
    { gpu: 0, cpu: '1', cpuValid: 1, watts: 501 },
    { gpu: 1, cpu: 0, cpuValid: 0, watts: undefined },
    { gpu: 1, cpu: 'invalid', cpuValid: 0, watts: undefined },
    { gpu: 1, cpu: undefined, cpuValid: undefined, watts: undefined },
  ])(
    'keeps CPU and GPU verdicts independent: GPU=$gpu CPU=$cpu',
    ({ gpu, cpu, cpuValid, watts }) => {
      const result = mapBenchmarkRow(
        makeV2Row({
          power_valid: gpu,
          ...(cpu === undefined ? {} : { cpu_power_valid: cpu }),
          avg_power_w: 600,
          avg_cpu_socket_power_w: 250.5,
          avg_total_cpu_power_w: 501,
          total_cpu_energy_j: 10020,
          avg_total_module_power_w: 2901,
          total_module_energy_j: 58020,
        }),
        createSkipTracker(),
      );
      expect(result!.metrics.cpu_power_valid).toBe(cpuValid);
      expect(result!.metrics.avg_total_cpu_power_w).toBe(watts);
      expect(result!.metrics.avg_cpu_socket_power_w).toBe(watts === undefined ? undefined : 250.5);
      expect(result!.metrics.total_cpu_energy_j).toBe(watts === undefined ? undefined : 10020);
      expect(result!.metrics.avg_total_module_power_w).toBe(watts === undefined ? undefined : 2901);
      expect(result!.metrics.total_module_energy_j).toBe(watts === undefined ? undefined : 58020);
      expect(result!.metrics.avg_power_w).toBe(gpu === 1 ? 600 : undefined);
    },
  );

  it.each(['grace_socket', 'vera_socket'])(
    'preserves %s evidence while bounding malformed CPU audit fields',
    (sensor_kind) => {
      const cpu = {
        sensor_kind,
        source: 'acpi',
        expected_sockets: 4,
        observed_sockets: 4,
        sample_row_count: 6268,
        reason_codes: [],
      };
      const result = mapBenchmarkRow(makeV2Row({ power_audit: { cpu } }), createSkipTracker());
      expect(result!.powerAudit).toMatchObject({ cpu });
      expect(
        extractPowerAudit({
          sample_count: 1,
          cpu: {
            sensor_kind: 'unknown',
            source: 'x'.repeat(33),
            expected_sockets: -1,
            observed_sockets: Number.NaN,
            sample_row_count: '12',
            reason_codes: ['cpu_socket_count_mismatch', 'cpu_socket_count_mismatch', '<img>', 7],
          },
        }),
      ).toEqual({
        sample_count: 1,
        producer_sha: null,
        exporter_image_sha256: null,
        cpu: { sample_row_count: 12, reason_codes: ['cpu_socket_count_mismatch'] },
      });
      expect(extractPowerAudit({ sample_count: 1, cpu: 'acpi' })).not.toHaveProperty('cpu');
    },
  );

  it('keeps AMD RAPL package provenance and CPU keys on single-node rows', () => {
    const cpu = {
      sensor_kind: 'rapl_package',
      source: 'rapl',
      expected_sockets: 2,
      observed_sockets: 2,
      sample_row_count: 1200,
      reason_codes: [],
    };
    const result = mapBenchmarkRow(
      makeV1Row({
        hw: 'mi355x-amd',
        power_valid: 1,
        cpu_power_valid: 1,
        avg_cpu_socket_power_w: 310,
        avg_total_cpu_power_w: 620,
        total_cpu_energy_j: 37200,
        power_audit: { sample_count: 600, cpu },
      }),
      createSkipTracker(),
    );
    expect(result!.powerAudit!.cpu).toEqual(cpu);
    expect(result!.metrics).toMatchObject({
      cpu_power_valid: 1,
      avg_cpu_socket_power_w: 310,
      avg_total_cpu_power_w: 620,
      total_cpu_energy_j: 37200,
    });
  });
});
