import { describe, expect, it } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';
import { rowToAggDataEntry, transformBenchmarkRows } from '@/lib/benchmarks/benchmark-transform';
import { DEFAULT_CHIP_BASIS } from '@/lib/benchmarks/chip-basis';
import { DEFAULT_TCO_BASIS, type TcoBasis } from '@/lib/catalog/constants';
import { isNvl72Hardware, modelSystemPower } from '@/lib/power/modeled-system-power';
import {
  gb300AggregateRow,
  gb300DisaggRow,
  upstreamRackWattsPerGpu,
} from '@/lib/power/nvl72-power.fixture';
import { SYSTEM_POWER_CATEGORIES } from '@/lib/power/system-power-categories';
import {
  estimateChassisPower,
  estimateRackPower,
  type SystemPowerHardware,
} from '@/lib/power/system-power-model';

const transformWithPower = (rows: BenchmarkRow[], tcoBasis: TcoBasis = DEFAULT_TCO_BASIS) =>
  transformBenchmarkRows(rows, 'median', tcoBasis, 'total', DEFAULT_CHIP_BASIS, modelSystemPower);

const chassis = (hardware: SystemPowerHardware, gpuWatts: number, scaleOut = false) =>
  estimateChassisPower(hardware, gpuWatts, null, { workload: 'fixed-seq-len', scaleOut })!;

function row(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: 441192,
    model: 'qwen3.5',
    hardware: 'b200',
    framework: 'sglang',
    precision: 'fp8',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    isl: 8192,
    osl: 1024,
    conc: 1,
    offload_mode: 'off',
    image: 'lmsysorg/sglang:v0.5.19-cu130',
    date: '2026-09-08',
    run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/34175132645/attempts/1',
    metrics: {
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: 349.859,
      avg_total_gpu_power_w: 2798.868,
      total_gpu_energy_j: 120361.299,
      joules_per_output_token: 12.937902,
      pp: 1,
      pcp_size: 1,
      median_intvty: 100,
    },
    ...overrides,
  };
}

const GRACE = { avg_cpu_socket_power_w: 250.5, avg_total_cpu_power_w: 501 };
function nvl72Row(
  metrics: Record<string, number | undefined> = {},
  overrides: Partial<BenchmarkRow> = {},
): BenchmarkRow {
  const sockets = Math.round(
    (metrics.avg_total_cpu_power_w ?? 501) / (metrics.avg_cpu_socket_power_w ?? 250.5),
  );
  return row({
    hardware: 'gb200',
    framework: 'dynamo-trt',
    prefill_tp: 4,
    decode_tp: 4,
    num_prefill_gpu: 4,
    num_decode_gpu: 4,
    power_audit: {
      cpu: { sensor_kind: 'grace_socket', expected_sockets: sockets, observed_sockets: sockets },
    },
    metrics: {
      power_valid: 1,
      power_metric_schema_version: 2,
      cpu_power_valid: 1,
      avg_power_w: 900.25,
      avg_total_gpu_power_w: 3601,
      ...GRACE,
      pp: 1,
      pcp_size: 1,
      ...(metrics as Record<string, number>),
    },
    ...overrides,
  });
}

/** One worker's row as the API serves it, placed on one host. */
const hostWorker = (
  role: string,
  worker_idx: number,
  num_gpus: number,
  host: string,
  avg_power_w: number,
) => ({ role, worker_idx, num_gpus, hosts: [host], avg_power_w });

describe('modeled system power admission and accounting', () => {
  it('uses the validated physical count without summing aggregate aliases or multiplying by EP', () => {
    const source = row({ num_prefill_gpu: 64, num_decode_gpu: 64, prefill_ep: 8, decode_ep: 8 });
    const result = modelSystemPower(source);
    expect(result.status).toBe('supported');
    if (result.status !== 'supported') throw new Error(result.reason);
    const reference = chassis('b200', 2798.868);
    expect(result).toMatchObject({
      gpuCount: 8,
      chassisCount: 1,
      measuredGpuWattsPerGpu: 349.859,
      itWatts: reference.itWatts,
      itWattsPerGpu: reference.itWatts / 8,
      facilityWatts: reference.facilityWatts,
      modeledGpuCount: 8,
      deploymentItWatts: reference.itWatts,
      deploymentFacilityWatts: reference.facilityWatts,
      topologyBasis: 'single-node',
      chassisBasis: 'full',
    });
    expect(source.metrics.joules_per_output_token).toBe(12.937902);
  });

  it.each(['rtx6000pro', 'tpuv7', 'b200-nvl'])('does not substitute for %s', (hardware) => {
    expect(modelSystemPower(row({ hardware }))).toMatchObject({
      status: 'unsupported',
      reason: 'hardware',
    });
  });

  it('models every single_turn sequence and leaves other benchmark types unavailable', () => {
    expect(modelSystemPower(row({ isl: 1024, osl: 1024 }))).toMatchObject({
      status: 'supported',
      operatingState: { workload: 'fixed-seq-len', scaleOut: false },
    });
    expect(modelSystemPower(row({ benchmark_type: 'multi_turn' }))).toMatchObject({
      status: 'unsupported',
      reason: 'workload',
    });
  });

  it('models AgentX rows in the agentic state, with KV offload and Mooncake raising host power', () => {
    const agentic = row({ benchmark_type: 'agentic_traces', isl: null, osl: null });
    const plain = modelSystemPower(agentic);
    expect(plain).toMatchObject({
      status: 'supported',
      operatingState: { workload: 'agentic', scaleOut: false },
    });
    Object.assign(agentic.metrics, { kv_offloading: 'dram' });
    const offload = modelSystemPower(agentic);
    expect(offload).toMatchObject({
      status: 'supported',
      operatingState: { workload: 'agentic-cpu-offloading', scaleOut: false },
    });
    Object.assign(agentic.metrics, { kv_offload_backend: 'mooncake' });
    const mooncake = modelSystemPower(agentic);
    expect(mooncake).toMatchObject({
      operatingState: { workload: 'agentic-cpu-offloading', scaleOut: true },
    });
    if (
      plain.status !== 'supported' ||
      offload.status !== 'supported' ||
      mooncake.status !== 'supported'
    ) {
      throw new Error('Expected every AgentX state to be supported');
    }
    expect(offload.deploymentFacilityWatts).toBeGreaterThan(plain.deploymentFacilityWatts);
    expect(mooncake.deploymentFacilityWatts).toBeGreaterThan(offload.deploymentFacilityWatts);
  });

  it.each([
    { power_valid: 0 },
    { power_valid: undefined },
    { power_valid: '1' },
    { power_valid: true },
    { power_metric_schema_version: 1 },
    { power_metric_schema_version: 3 },
    { avg_power_w: undefined },
    { avg_power_w: 0 },
    { avg_power_w: -1 },
    { avg_power_w: Infinity },
    { avg_power_w: NaN },
    { avg_power_w: '349.859' },
    { avg_total_gpu_power_w: undefined },
    { avg_total_gpu_power_w: -1 },
  ])('rejects invalid measured inputs: %j', (overrides) => {
    const source = row();
    Object.assign(source.metrics, overrides);
    expect(modelSystemPower(source)).toMatchObject({ status: 'unsupported', reason: 'telemetry' });
  });

  it('rejects inconsistent telemetry, missing topology, and more than one chassis per host', () => {
    const inconsistent = row();
    inconsistent.metrics.avg_total_gpu_power_w = 2700;
    expect(modelSystemPower(inconsistent)).toMatchObject({ reason: 'gpu-count' });
    expect(modelSystemPower(row({ is_multinode: true }))).toMatchObject({ reason: 'topology' });
    expect(modelSystemPower(row({ decode_tp: 4 }))).toMatchObject({ reason: 'gpu-count' });
    const twoHosts = row({ prefill_tp: 16, decode_tp: 16 });
    twoHosts.metrics.avg_total_gpu_power_w = twoHosts.metrics.avg_power_w * 16;
    expect(modelSystemPower(twoHosts)).toMatchObject({ reason: 'topology' });
    const overload = row();
    Object.assign(overload.metrics, { avg_power_w: 1800, avg_total_gpu_power_w: 14_400 });
    expect(modelSystemPower(overload)).toMatchObject({ reason: 'model-domain' });
  });

  it('extrapolates a partially allocated single-node chassis at the measured per-GPU power', () => {
    const partial = row({ prefill_tp: 4, decode_tp: 4, num_prefill_gpu: 4, num_decode_gpu: 4 });
    partial.metrics.avg_total_gpu_power_w = 1399.436;
    const result = modelSystemPower(partial);
    expect(result.status).toBe('supported');
    if (result.status !== 'supported') throw new Error(result.reason);
    const reference = chassis('b200', 349.859 * 8);
    expect(result).toMatchObject({
      gpuCount: 4,
      chassisCount: 1,
      modeledGpuCount: 8,
      measuredGpuWattsPerGpu: 349.859,
      itWatts: reference.itWatts,
      itWattsPerGpu: reference.itWatts / 8,
      facilityWatts: reference.facilityWatts,
      deploymentItWatts: reference.itWatts / 2,
      deploymentFacilityWatts: reference.facilityWatts / 2,
      topologyBasis: 'single-node',
      chassisBasis: 'extrapolated',
    });
    const full = row();
    full.metrics.avg_total_gpu_power_w = 349.859 * 8;
    const fullResult = modelSystemPower(full);
    expect(fullResult).toMatchObject({
      chassisBasis: 'full',
      deploymentItWatts: reference.itWatts,
    });
    expect(fullResult.status === 'supported' && fullResult.itWattsPerGpu).toBe(
      result.itWattsPerGpu,
    );
    partial.prefill_tp = 8;
    partial.decode_tp = 8;
    expect(modelSystemPower(partial)).toMatchObject({ reason: 'gpu-count' });
  });

  it('extrapolates partially allocated worker chassis and attributes only their measured share', () => {
    const source = row({
      disagg: true,
      is_multinode: true,
      num_prefill_gpu: 4,
      num_decode_gpu: 8,
      workers: [
        { role: 'prefill', worker_idx: 0, num_gpus: 4, hosts: ['prefill-node'], avg_power_w: 300 },
        { role: 'decode', worker_idx: 0, num_gpus: 8, hosts: ['decode-node'], avg_power_w: 700 },
      ],
      metrics: {
        power_valid: 1,
        power_metric_schema_version: 2,
        avg_power_w: (300 * 4 + 700 * 8) / 12,
        avg_total_gpu_power_w: 300 * 4 + 700 * 8,
        prefill_avg_power_w: 300,
        decode_avg_power_w: 700,
      },
    });
    const prefill = chassis('b200', 2400, true);
    const decode = chassis('b200', 5600, true);
    expect(modelSystemPower(source)).toMatchObject({
      status: 'supported',
      gpuCount: 12,
      chassisCount: 2,
      modeledGpuCount: 16,
      itWatts: prefill.itWatts + decode.itWatts,
      itWattsPerGpu: (prefill.itWatts + decode.itWatts) / 16,
      deploymentItWatts: prefill.itWatts / 2 + decode.itWatts,
      deploymentFacilityWatts: prefill.facilityWatts / 2 + decode.facilityWatts,
      topologyBasis: 'worker-hosts',
      chassisBasis: 'extrapolated',
    });
    for (const num_gpus of [0, 9, 16, 0.5, undefined]) {
      Object.assign(source.workers![0], { num_gpus });
      expect(modelSystemPower(source)).toMatchObject({ reason: 'topology' });
    }
    source.workers![0].num_gpus = 4;
    source.num_prefill_gpu = 8;
    expect(modelSystemPower(source)).toMatchObject({ reason: 'role-power' });
  });

  it('models an aggregate multinode deployment without worker telemetry at the deployment mean', () => {
    const b200 = row({
      is_multinode: true,
      num_prefill_gpu: 16,
      num_decode_gpu: 16,
      decode_num_workers: 1,
      metrics: {
        power_valid: 1,
        power_metric_schema_version: 2,
        avg_power_w: 715.095,
        avg_total_gpu_power_w: 11441.513,
        decode_pp: 2,
      },
    });
    const perChassis = chassis('b200', 11441.513 / 2, true);
    const estimate = modelSystemPower(b200);
    expect(estimate).toMatchObject({
      status: 'supported',
      topologyBasis: 'uniform-hosts',
      chassisBasis: 'full',
      gpuCount: 16,
      chassisCount: 2,
      modeledGpuCount: 16,
    });
    if (estimate.status !== 'supported') throw new Error('unreachable');
    expect(estimate.itWatts).toBeCloseTo(perChassis.itWatts * 2, 6);
    expect(estimate.deploymentFacilityWatts).toBe(estimate.facilityWatts);
    expect(estimate.itWattsPerGpu).toBeCloseTo(perChassis.itWatts / 8, 6);

    const h200 = row({
      hardware: 'h200',
      is_multinode: true,
      prefill_tp: 16,
      decode_tp: 16,
      decode_ep: 32,
      decode_dp_attention: true,
      decode_num_workers: 2,
      num_prefill_gpu: 32,
      num_decode_gpu: 32,
      metrics: {
        power_valid: 1,
        power_metric_schema_version: 2,
        avg_power_w: 167.357,
        avg_total_gpu_power_w: 5355.413,
        decode_pp: 1,
      },
    });
    expect(modelSystemPower(h200)).toMatchObject({
      status: 'supported',
      topologyBasis: 'uniform-hosts',
      chassisCount: 4,
      gpuCount: 32,
    });

    expect(modelSystemPower({ ...h200, decode_num_workers: 1 })).toMatchObject({
      reason: 'gpu-count',
    });
    const twelve = row({ is_multinode: true, decode_tp: 12, prefill_tp: 12 });
    twelve.metrics.avg_total_gpu_power_w = twelve.metrics.avg_power_w * 12;
    expect(modelSystemPower(twelve)).toMatchObject({ reason: 'topology' });
    const withWorkers = {
      ...b200,
      workers: ['host-a', 'host-b'].map((host, worker_idx) => ({
        role: 'agg',
        worker_idx,
        hosts: [host],
        num_gpus: 8,
        avg_power_w: 715.095,
      })),
    };
    expect(modelSystemPower(withWorkers)).toMatchObject({
      status: 'supported',
      topologyBasis: 'worker-hosts',
      chassisCount: 2,
    });
  });

  it('preserves meaningful aggregate PP and PCP aliases before checking physical width', () => {
    for (const widths of [
      { decode_pp: 1, prefill_pp: 2 },
      { decode_pp: 2, prefill_pp: 1 },
      { decode_pcp_size: 1, prefill_pcp_size: 2 },
    ]) {
      const source = row({ prefill_tp: 4, decode_tp: 4 });
      Object.assign(source.metrics, widths);
      expect(modelSystemPower(source)).toMatchObject({
        status: 'supported',
        gpuCount: 8,
        chassisCount: 1,
      });
      source.prefill_tp = 8;
      source.decode_tp = 8;
      expect(modelSystemPower(source)).toMatchObject({
        status: 'unsupported',
        reason: 'gpu-count',
      });
    }
    for (const invalidWidth of [0, -1, 1.5, NaN, Infinity, null, '2']) {
      const source = row();
      Object.assign(source.metrics, { prefill_pp: invalidWidth });
      expect(modelSystemPower(source)).toMatchObject({
        status: 'unsupported',
        reason: 'gpu-count',
      });
    }
  });

  it('rejects missing or invalid hardware and topology flags even with complete worker telemetry', () => {
    for (const hardware of [undefined, null, 42, false]) {
      const source = row();
      Object.assign(source, { hardware });
      expect(modelSystemPower(source)).toMatchObject({
        status: 'unsupported',
        reason: 'hardware',
      });
    }
    for (const field of ['disagg', 'is_multinode']) {
      for (const value of [undefined, null, 0, 1, 'false', 'true']) {
        const source = row({
          is_multinode: true,
          workers: [
            { role: 'agg', worker_idx: 0, num_gpus: 8, hosts: ['node0'], avg_power_w: 349.859 },
          ],
        });
        expect(modelSystemPower(source)).toMatchObject({ status: 'supported' });
        Object.assign(source, { [field]: value });
        expect(modelSystemPower(source)).toMatchObject({
          status: 'unsupported',
          reason: 'topology',
        });
      }
    }
  });

  it('distinguishes audited unversioned single-node telemetry from schema-v2 telemetry', () => {
    const source = row();
    const versioned = modelSystemPower(source);
    expect(versioned).toMatchObject({ status: 'supported', telemetryBasis: 'validated-v2' });
    delete source.metrics.power_metric_schema_version;
    const legacy = modelSystemPower(source);
    expect(legacy).toMatchObject({
      status: 'supported',
      telemetryBasis: 'validated-unversioned-single-node',
    });
    if (legacy.status !== 'supported' || versioned.status !== 'supported') {
      throw new Error('Expected both validated single-node producers to be supported');
    }
    expect(legacy.itWatts).toBe(versioned.itWatts);
    expect(legacy.measuredGpuWattsPerGpu).toBe(versioned.measuredGpuWattsPerGpu);
    delete source.metrics.power_valid;
    expect(modelSystemPower(source)).toMatchObject({
      status: 'unsupported',
      reason: 'telemetry',
    });
  });

  it.each([false, true])('requires schema-v2 for workers across hosts (disagg=%s)', (disagg) => {
    const source = row({
      disagg,
      is_multinode: true,
      workers: [
        {
          role: disagg ? 'prefill' : 'agg',
          worker_idx: 0,
          num_gpus: 8,
          hosts: ['node0'],
          avg_power_w: 300,
        },
        {
          role: disagg ? 'decode' : 'agg',
          worker_idx: 1,
          num_gpus: 8,
          hosts: ['node1'],
          avg_power_w: 700,
        },
      ],
      metrics: {
        power_valid: 1,
        power_metric_schema_version: 2,
        avg_power_w: 500,
        avg_total_gpu_power_w: 8000,
        prefill_avg_power_w: 300,
        decode_avg_power_w: 700,
      },
    });
    expect(modelSystemPower(source)).toMatchObject({ status: 'supported' });
    delete source.metrics.power_metric_schema_version;
    expect(modelSystemPower(source)).toMatchObject({
      status: 'unsupported',
      reason: 'telemetry',
    });
  });

  it('models distinct prefill/decode chassis separately before summing the deployment', () => {
    const source = row({
      disagg: true,
      is_multinode: true,
      workers: [
        { role: 'prefill', worker_idx: 0, num_gpus: 8, hosts: ['prefill-node'], avg_power_w: 300 },
        { role: 'decode', worker_idx: 0, num_gpus: 8, hosts: ['decode-node'], avg_power_w: 700 },
      ],
      metrics: {
        power_valid: 1,
        power_metric_schema_version: 2,
        avg_power_w: 500,
        avg_total_gpu_power_w: 8000,
        prefill_avg_power_w: 300,
        decode_avg_power_w: 700,
      },
    });
    const result = modelSystemPower(source);
    const prefill = chassis('b200', 2400, true);
    const decode = chassis('b200', 5600, true);
    expect(result).toMatchObject({
      status: 'supported',
      operatingState: { workload: 'fixed-seq-len', scaleOut: true },
      gpuCount: 16,
      chassisCount: 2,
      itWatts: prefill.itWatts + decode.itWatts,
      facilityWatts: prefill.facilityWatts + decode.facilityWatts,
    });
    source.workers![1].hosts = ['prefill-node'];
    expect(modelSystemPower(source)).toMatchObject({ reason: 'topology' });
    source.workers![1].hosts = ['decode-node'];
    source.workers![1].avg_power_w = 500;
    expect(modelSystemPower(source)).toMatchObject({ reason: 'role-power' });
    source.workers = undefined;
    expect(modelSystemPower(source)).toMatchObject({ reason: 'topology' });
  });

  it('models workers that share a host as one chassis at their combined power', () => {
    const decode = {
      role: 'decode',
      worker_idx: 0,
      num_gpus: 8,
      hosts: ['decode-node'],
      avg_power_w: 700,
    };
    // Two 4-GPU prefill workers fill one chassis: 300 W × 4 + 320 W × 4 = 2480 W.
    const source = row({
      disagg: true,
      is_multinode: true,
      workers: [
        hostWorker('prefill', 0, 4, 'prefill-node', 300),
        hostWorker('prefill', 1, 4, 'prefill-node', 320),
        decode,
      ],
      metrics: {
        power_valid: 1,
        power_metric_schema_version: 2,
        avg_power_w: 505,
        avg_total_gpu_power_w: 8080,
        prefill_avg_power_w: 310,
        decode_avg_power_w: 700,
      },
    });
    const prefillChassis = chassis('b200', 2480, true);
    const decodeChassis = chassis('b200', 5600, true);
    const shared = modelSystemPower(source);
    expect(shared).toMatchObject({
      status: 'supported',
      gpuCount: 16,
      chassisCount: 2,
      modeledGpuCount: 16,
      itWatts: prefillChassis.itWatts + decodeChassis.itWatts,
      facilityWatts: prefillChassis.facilityWatts + decodeChassis.facilityWatts,
      topologyBasis: 'worker-hosts',
      chassisBasis: 'full',
    });
    // The same chassis reported as one 8-GPU worker at the 310 W mean is the same estimate.
    expect(
      modelSystemPower({
        ...source,
        workers: [hostWorker('prefill', 0, 8, 'prefill-node', 310), decode],
      }),
    ).toEqual(shared);

    // Two 2-GPU workers measure half the chassis, which is extrapolated like one 4-GPU worker.
    const partial = row({
      disagg: true,
      is_multinode: true,
      num_prefill_gpu: 4,
      workers: [
        hostWorker('prefill', 0, 2, 'prefill-node', 300),
        hostWorker('prefill', 1, 2, 'prefill-node', 320),
        decode,
      ],
      metrics: {
        power_valid: 1,
        power_metric_schema_version: 2,
        avg_power_w: 570,
        avg_total_gpu_power_w: 6840,
        prefill_avg_power_w: 310,
        decode_avg_power_w: 700,
      },
    });
    expect(modelSystemPower(partial)).toMatchObject({
      status: 'supported',
      gpuCount: 12,
      chassisCount: 2,
      modeledGpuCount: 16,
      itWatts: prefillChassis.itWatts + decodeChassis.itWatts,
      deploymentItWatts: prefillChassis.itWatts / 2 + decodeChassis.itWatts,
      chassisBasis: 'extrapolated',
    });

    // A third worker puts 12 GPUs on one 8-GPU host: more than one chassis per host.
    const overfull = row({
      disagg: true,
      is_multinode: true,
      num_prefill_gpu: 12,
      workers: [
        hostWorker('prefill', 0, 4, 'prefill-node', 300),
        hostWorker('prefill', 1, 4, 'prefill-node', 320),
        hostWorker('prefill', 2, 4, 'prefill-node', 310),
        decode,
      ],
      metrics: {
        power_valid: 1,
        power_metric_schema_version: 2,
        avg_power_w: 466,
        avg_total_gpu_power_w: 9320,
        prefill_avg_power_w: 310,
        decode_avg_power_w: 700,
      },
    });
    expect(modelSystemPower(overfull)).toMatchObject({ reason: 'topology' });
  });

  it('excludes only CPU-only frontend workers from the GPU-chassis accounting', () => {
    const source = row({
      disagg: true,
      is_multinode: true,
      workers: [
        { role: 'prefill', worker_idx: 0, num_gpus: 8, hosts: ['prefill-node'], avg_power_w: 300 },
        { role: 'decode', worker_idx: 0, num_gpus: 8, hosts: ['decode-node'], avg_power_w: 700 },
      ],
      metrics: {
        power_valid: 1,
        power_metric_schema_version: 2,
        avg_power_w: 500,
        avg_total_gpu_power_w: 8000,
        prefill_avg_power_w: 300,
        decode_avg_power_w: 700,
      },
    });
    const gpuOnly = modelSystemPower(source);
    expect(gpuOnly).toMatchObject({
      status: 'supported',
      gpuCount: 16,
      chassisCount: 2,
      measuredGpuWattsPerGpu: 500,
    });
    const frontend = {
      role: 'frontend',
      worker_idx: 0,
      num_gpus: 0,
      hosts: ['frontend-node'],
      avg_power_w: 120,
    };
    source.workers!.unshift(frontend);
    expect(modelSystemPower(source)).toEqual(gpuOnly);
    expect(source.workers).toHaveLength(3);

    for (const num_gpus of [8, 1, -1, 0.5, undefined, null, '0', NaN]) {
      Object.assign(frontend, { num_gpus });
      expect(modelSystemPower(source)).toMatchObject({ status: 'unsupported' });
    }
    Object.assign(frontend, { role: 'other', num_gpus: 0 });
    expect(modelSystemPower(source)).toMatchObject({ status: 'unsupported' });
  });

  it('shares official/overlay transforms without changing measured metrics or inventing modeled zeros', () => {
    const source = row();
    const entry = rowToAggDataEntry(source, { modelSystemPower });
    expect(entry.avg_power_w).toBe(source.metrics.avg_power_w);
    expect(entry.joules_per_output_token).toBe(source.metrics.joules_per_output_token);
    const { chartData } = transformWithPower([source]);
    for (const points of chartData) {
      expect(points[0].utilityModeledWatts?.y).toBeGreaterThan(source.metrics.avg_power_w);
    }
    const overlay = transformWithPower(
      [row({ benchmark_type: 'agentic_traces', isl: null, osl: null })],
      'external',
    );
    for (const points of overlay.chartData) {
      expect(points[0].utilityModeledWatts?.y).toBeGreaterThan(source.metrics.avg_power_w);
    }
    const unsupported = transformWithPower([row({ hardware: 'gb200' })]);
    for (const points of unsupported.chartData) {
      expect(points[0].utilityModeledWatts).toBeUndefined();
      expect(points[0].measuredAvgPower?.y).toBe(source.metrics.avg_power_w);
    }
  });
});

/** `supported`, or the reason the row is not modeled. */
function admission(source: BenchmarkRow) {
  const result = modelSystemPower(source);
  return result.status === 'supported' ? 'supported' : result.reason;
}

/** An aggregate deployment on two 8-GPU hosts without worker telemetry. */
function uniformHostsRow(overrides: Partial<BenchmarkRow>, widths: Record<string, number> = {}) {
  return row({
    is_multinode: true,
    num_prefill_gpu: 16,
    num_decode_gpu: 16,
    decode_num_workers: 1,
    ...overrides,
    metrics: {
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: 715.095,
      avg_total_gpu_power_w: 715.095 * 16,
      ...widths,
    },
  });
}

/** An aggregate deployment whose 8-GPU workers report their own power. */
function aggregateWorkersRow(workers: NonNullable<BenchmarkRow['workers']>, avg_power_w: number) {
  return row({
    is_multinode: true,
    workers,
    metrics: {
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w,
      avg_total_gpu_power_w: avg_power_w * workers.length * 8,
    },
  });
}

function aggregateWorker(hosts: string[], avg_power_w: number, role = 'agg') {
  return { role, worker_idx: 0, num_gpus: 8, hosts, avg_power_w };
}

/** A prefill pool at 300 W per GPU and an 8-GPU decode pool whose workers draw 700 W per GPU. */
function disaggRow(prefillGpus: number, decodeAverage: number) {
  return row({
    disagg: true,
    is_multinode: true,
    num_prefill_gpu: prefillGpus,
    num_decode_gpu: 8,
    workers: [
      { role: 'prefill', worker_idx: 0, num_gpus: prefillGpus, hosts: ['p'], avg_power_w: 300 },
      { role: 'decode', worker_idx: 0, num_gpus: 8, hosts: ['d'], avg_power_w: 700 },
    ],
    metrics: {
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: (300 * prefillGpus + 5600) / (prefillGpus + 8),
      avg_total_gpu_power_w: 300 * prefillGpus + 5600,
      prefill_avg_power_w: 300,
      decode_avg_power_w: decodeAverage,
    },
  });
}

describe('modeled system power validation edges', () => {
  it('recognises NVL72 hardware in any case', () => {
    expect(['GB200', 'gb300', 'b200', 'h100'].map(isNvl72Hardware)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('accepts a total within (GPUs + 1) × 0.5 mW of the per-GPU mean × count, and no further', () => {
    // 349.859 W × 8 = 2798.872 W; the slack for 8 GPUs is 4.501 mW.
    const [within, beyond] = [0.0044, 0.0047].map((shortfall) =>
      admission(
        row({ metrics: { ...row().metrics, avg_total_gpu_power_w: 349.859 * 8 - shortfall } }),
      ),
    );
    expect([within, beyond]).toEqual(['supported', 'gpu-count']);
  });

  it('reads the single-node tensor width from decode, else prefill, and only as a whole GPU count', () => {
    expect(admission(row({ decode_tp: 0 }))).toBe('supported');
    const oneGpu = row({ decode_tp: 1, num_prefill_gpu: 1, num_decode_gpu: 1 });
    oneGpu.metrics.avg_total_gpu_power_w = oneGpu.metrics.avg_power_w;
    expect(modelSystemPower(oneGpu)).toMatchObject({ status: 'supported', gpuCount: 1 });
    // 0.5 × PP 16 is the 8 measured GPUs, but half a tensor-parallel GPU is not a width.
    const halfWidth = row({ decode_tp: 0.5, metrics: { ...row().metrics, pp: 16 } });
    expect(admission(halfWidth)).toBe('gpu-count');
  });

  it('checks every width of an aggregate multinode deployment against its GPU count', () => {
    // 8 × 2 replicas, 1 × 16 replicas and 8 × PCP 2 are all 16 GPUs; prefill TP is not read.
    expect(
      admission(uniformHostsRow({ decode_tp: 8, prefill_tp: 16, decode_num_workers: 2 })),
    ).toBe('supported');
    expect(
      admission(uniformHostsRow({ decode_tp: 1, prefill_tp: 8, decode_num_workers: 16 })),
    ).toBe('supported');
    expect(admission(uniformHostsRow({ decode_tp: 8 }, { decode_pcp_size: 2 }))).toBe('supported');
    // Products that reach 16 only through a fractional width.
    expect(admission(uniformHostsRow({ decode_tp: 0.5 }, { pp: 32 }))).toBe('gpu-count');
    expect(admission(uniformHostsRow({ decode_tp: 10 }, { pp: 1.6 }))).toBe('gpu-count');
    expect(admission(uniformHostsRow({ decode_tp: 10 }, { pcp_size: 1.6 }))).toBe('gpu-count');
  });

  it('rejects aggregate workers on two hosts, without power, or in another role', () => {
    const verdicts = [
      aggregateWorker(['node0'], 349.859),
      aggregateWorker(['node0', 'node1'], 349.859),
      aggregateWorker(['node0'], 349.859, 'decode'),
    ].map((worker) => admission(aggregateWorkersRow([worker], 349.859)));
    expect(verdicts).toEqual(['supported', 'topology', 'role-power']);
    // The deployment total balances, but one worker reports no power.
    const unpowered = [aggregateWorker(['node0'], 0), aggregateWorker(['node1'], 700)];
    expect(admission(aggregateWorkersRow(unpowered, 350))).toBe('role-power');
  });

  it('checks each disaggregated role against its recorded average, within twice the slack', () => {
    expect(modelSystemPower(disaggRow(1, 700))).toMatchObject({
      status: 'supported',
      gpuCount: 9,
    });
    // Decode workers draw 5600 W; 8 × the recorded average may differ by up to 8.501 mW.
    expect(admission(disaggRow(4, 700 + 0.007 / 8))).toBe('supported');
    expect(admission(disaggRow(4, 650))).toBe('role-power');
  });
});

const supported = (source: BenchmarkRow) => {
  const result = modelSystemPower(source);
  if (result.status !== 'supported') throw new Error(result.reason);
  return result;
};
const total = (b: Record<string, number>) =>
  SYSTEM_POWER_CATEGORIES.reduce((sum, key) => sum + b[key], 0);

describe('deployment power breakdown', () => {
  it('splits the full deployment watts so the parts sum to All in Measured', () => {
    const full = row();
    full.metrics.avg_total_gpu_power_w = 349.859 * 8;
    const result = supported(full);
    const b = result.deploymentBreakdownWatts;
    expect(total(b)).toBeCloseTo(result.deploymentFacilityWatts, 6);
    expect(b.gpu).toBeCloseTo(349.859 * 8, 6);
    expect(b.facility).toBeCloseTo(result.deploymentFacilityWatts - result.deploymentItWatts, 6);
  });

  it('attributes only the measured share of an extrapolated chassis, part by part', () => {
    const partial = row({ prefill_tp: 4, decode_tp: 4, num_prefill_gpu: 4, num_decode_gpu: 4 });
    partial.metrics.avg_total_gpu_power_w = 1399.436;
    const result = supported(partial);
    const reference = chassis('b200', 349.859 * 8).breakdown;
    for (const key of SYSTEM_POWER_CATEGORIES) {
      expect(result.deploymentBreakdownWatts[key]).toBeCloseTo(reference[key] / 2, 6);
    }
    expect(result.deploymentBreakdownWatts.gpu / result.gpuCount).toBeCloseTo(349.859, 6);
  });

  it('carries measured Grace sockets as their own part of an NVL72 tray', () => {
    const measured = supported(nvl72Row());
    expect(measured.deploymentBreakdownWatts.measuredCpu).toBeCloseTo(501, 6);
    expect(total(measured.deploymentBreakdownWatts)).toBeCloseTo(
      measured.deploymentFacilityWatts,
      6,
    );
    const modeled = supported(nvl72Row({ cpu_power_valid: 0 }));
    expect(modeled.deploymentBreakdownWatts.measuredCpu).toBe(0);
    // Distinct prefill and decode trays sum into one deployment breakdown.
    const source = gb300DisaggRow();
    const disagg = supported(source);
    expect(total(disagg.deploymentBreakdownWatts)).toBeCloseTo(disagg.deploymentFacilityWatts, 6);
    expect(disagg.deploymentBreakdownWatts.gpu).toBeCloseTo(
      source.metrics.avg_total_gpu_power_w!,
      2,
    );
  });
});

const RAPL = { avg_cpu_socket_power_w: 210.25, avg_total_cpu_power_w: 420.5 };
function mi355xRow(
  metrics: Record<string, number | undefined> = {},
  overrides: Partial<BenchmarkRow> = {},
): BenchmarkRow {
  return row({
    hardware: 'mi355x',
    power_audit: {
      cpu: { sensor_kind: 'rapl_package', expected_sockets: 2, observed_sockets: 2 },
    },
    metrics: {
      ...row().metrics,
      cpu_power_valid: 1,
      ...RAPL,
      ...(metrics as Record<string, number>),
    },
    ...overrides,
  });
}

/** Two prefill workers share one MI355X host; InferenceX expects two packages per distinct host. */
const sharedHostRaplRow = (prefillGpus: number) =>
  mi355xRow(
    {
      avg_power_w: (prefillGpus * 310 + 5600) / (prefillGpus + 8),
      avg_total_gpu_power_w: prefillGpus * 310 + 5600,
      prefill_avg_power_w: 310,
      decode_avg_power_w: 700,
      avg_total_cpu_power_w: 841,
    },
    {
      disagg: true,
      is_multinode: true,
      num_prefill_gpu: prefillGpus,
      power_audit: {
        cpu: { sensor_kind: 'rapl_package', expected_sockets: 4, observed_sockets: 4 },
      },
      workers: [
        hostWorker('prefill', 0, prefillGpus / 2, 'prefill-node', 300),
        hostWorker('prefill', 1, prefillGpus / 2, 'prefill-node', 320),
        hostWorker('decode', 0, 8, 'decode-node', 700),
      ],
    },
  );

describe('x86 RAPL CPU telemetry gate', () => {
  it('feeds validated RAPL package power to the chassis model as the measured CPU', () => {
    const result = supported(mi355xRow());
    expect(result).toMatchObject({ cpuBasis: 'measured', measuredCpuSocketWatts: 210.25 });
    const state = { workload: 'fixed-seq-len', scaleOut: false } as const;
    const measured = estimateChassisPower('mi355x', 2798.868, 210.25, state)!;
    expect(result.itWatts).toBeCloseTo(measured.itWatts, 9);
    expect(result.itWatts).not.toBeCloseTo(chassis('mi355x', 2798.868).itWatts, 3);
    // RAPL has no DRAM domain: the packages replace the modeled CPUs, the DIMMs stay modeled.
    expect(result.deploymentBreakdownWatts.measuredCpu).toBeCloseTo(420.5, 6);
    expect(result.deploymentBreakdownWatts.cpu).toBe(0);
    expect(result.deploymentBreakdownWatts.memory).toBe(
      chassis('mi355x', 2798.868).breakdown.memory,
    );
    expect(total(result.deploymentBreakdownWatts)).toBeCloseTo(result.deploymentFacilityWatts, 6);
  });

  it('keeps the modeled CPU when the point owns only part of the chassis', () => {
    // A whole-host RAPL reading may include GPUs, or a job, the point did not measure.
    const partial = mi355xRow(
      { avg_total_gpu_power_w: 1399.436 },
      { prefill_tp: 4, decode_tp: 4, num_prefill_gpu: 4, num_decode_gpu: 4 },
    );
    expect(modelSystemPower(partial)).toMatchObject({
      chassisBasis: 'extrapolated',
      cpuBasis: 'modeled',
      measuredCpuSocketWatts: null,
    });
  });

  it('counts the RAPL packages of a host that two workers share once, as one chassis', () => {
    const state = { workload: 'fixed-seq-len', scaleOut: true } as const;
    const full = estimateChassisPower('mi355x', 2480, 210.25, state)!;
    const decode = estimateChassisPower('mi355x', 5600, 210.25, state)!;
    expect(modelSystemPower(sharedHostRaplRow(8))).toMatchObject({
      chassisCount: 2,
      chassisBasis: 'full',
      cpuBasis: 'measured',
      measuredCpuSocketWatts: 210.25,
      itWatts: full.itWatts + decode.itWatts,
    });
    // Two 2-GPU workers leave half the shared host unmeasured, so its CPUs stay modeled.
    expect(modelSystemPower(sharedHostRaplRow(4))).toMatchObject({
      chassisBasis: 'extrapolated',
      cpuBasis: 'modeled',
    });
  });

  it.each([
    [
      'a Grace sensor kind',
      mi355xRow(
        {},
        {
          power_audit: {
            cpu: { sensor_kind: 'grace_socket', expected_sockets: 2, observed_sockets: 2 },
          },
        },
      ),
    ],
    [
      'other than two sockets per chassis',
      mi355xRow(
        { avg_total_cpu_power_w: 210.25 },
        {
          power_audit: {
            cpu: { sensor_kind: 'rapl_package', expected_sockets: 1, observed_sockets: 1 },
          },
        },
      ),
    ],
  ])('models the host CPUs of x86 rows with %s', (_name, source) => {
    expect(modelSystemPower(source)).toEqual(modelSystemPower(row({ hardware: 'mi355x' })));
  });
});

const modeledGraceTray = () =>
  estimateRackPower('gb200', 900.25, null, { workload: 'fixed-seq-len', scaleOut: false })!;

const socketRow = (hardware: string, sensor_kind: 'grace_socket' | 'vera_socket') =>
  nvl72Row(
    {},
    {
      hardware,
      power_audit: { cpu: { sensor_kind, expected_sockets: 2, observed_sockets: 2 } },
    },
  );

describe('NVL72 Grace-socket telemetry gate', () => {
  it.each([
    [
      'GPU-only telemetry',
      nvl72Row({ cpu_power_valid: undefined, avg_total_cpu_power_w: undefined }),
    ],
    ['an invalid CPU verdict', nvl72Row({ cpu_power_valid: 0 })],
    ['a missing CPU audit', nvl72Row({}, { power_audit: undefined })],
    [
      'a CPU rail mislabeled as Grace power',
      nvl72Row(
        {},
        {
          power_audit: {
            cpu: { sensor_kind: 'dcgm_cpu_rail', expected_sockets: 2, observed_sockets: 2 },
          },
        },
      ),
    ],
    [
      'the module sensor',
      nvl72Row(
        {},
        {
          power_audit: { cpu: { sensor_kind: 'module', expected_sockets: 2, observed_sockets: 2 } },
        },
      ),
    ],
    [
      'incomplete socket coverage',
      nvl72Row(
        {},
        {
          power_audit: {
            cpu: { sensor_kind: 'grace_socket', expected_sockets: 2, observed_sockets: 1 },
          },
        },
      ),
    ],
    [
      'a socket total that disagrees with the per-socket mean',
      nvl72Row({ avg_total_cpu_power_w: 600 }),
    ],
  ])('models the Grace sockets of NVL72 rows with %s', (_name, source) => {
    const result = modelSystemPower(source);
    expect(result).toMatchObject({
      status: 'supported',
      unit: 'nvl72-tray',
      cpuBasis: 'modeled',
      measuredCpuSocketWatts: null,
      chassisCount: 1,
    });
    if (result.status !== 'supported') throw new Error(result.reason);
    expect(result.itWatts).toBeCloseTo(modeledGraceTray().itWatts / 18, 9);
    expect(result.facilityWatts).toBeCloseTo(modeledGraceTray().facilityWatts / 18, 9);
  });

  it('uses validated Grace-socket telemetry instead of the modeled sockets', () => {
    const result = modelSystemPower(nvl72Row());
    expect(result).toMatchObject({
      status: 'supported',
      cpuBasis: 'measured',
      measuredCpuSocketWatts: 250.5,
    });
    if (result.status !== 'supported') throw new Error(result.reason);
    const measured = estimateRackPower('gb200', 900.25, 250.5, {
      workload: 'fixed-seq-len',
      scaleOut: false,
    })!;
    expect(result.itWatts).toBeCloseTo(measured.itWatts / 18, 9);
    expect(result.itWatts).toBeGreaterThan(modeledGraceTray().itWatts / 18);
  });

  it('reads the socket kind of each rack: vera_socket on Vera Rubin, grace_socket on Grace', () => {
    expect(modelSystemPower(socketRow('vr200', 'vera_socket'))).toMatchObject({
      status: 'supported',
      cpuBasis: 'measured',
      measuredCpuSocketWatts: 250.5,
    });
    expect(modelSystemPower(socketRow('vr200', 'grace_socket'))).toMatchObject({
      cpuBasis: 'modeled',
    });
    expect(modelSystemPower(socketRow('gb200', 'vera_socket'))).toMatchObject({
      cpuBasis: 'modeled',
    });
  });

  it('requires schema-v2 GPU telemetry before reading the Grace side', () => {
    const legacy = nvl72Row({ power_metric_schema_version: undefined });
    expect(modelSystemPower(legacy)).toMatchObject({ reason: 'telemetry' });
  });

  it('requires two Grace sockets per four-GPU compute tray', () => {
    const disagg = nvl72Row(
      {
        avg_power_w: 500,
        avg_total_gpu_power_w: 4000,
        prefill_avg_power_w: 250,
        decode_avg_power_w: 750,
        avg_cpu_socket_power_w: 260,
        avg_total_cpu_power_w: 1040,
      },
      {
        hardware: 'gb300',
        disagg: true,
        is_multinode: true,
        workers: [
          { role: 'prefill', worker_idx: 0, num_gpus: 4, hosts: ['tray-a'], avg_power_w: 250 },
          { role: 'decode', worker_idx: 0, num_gpus: 4, hosts: ['tray-b'], avg_power_w: 750 },
        ],
      },
    );
    expect(modelSystemPower(disagg)).toMatchObject({ status: 'supported', chassisCount: 2 });
    const threeSockets = {
      ...disagg,
      metrics: { ...disagg.metrics, avg_total_cpu_power_w: 260 * 3 },
      power_audit: {
        cpu: { sensor_kind: 'grace_socket' as const, expected_sockets: 3, observed_sockets: 3 },
      },
    };
    expect(modelSystemPower(threeSockets)).toMatchObject({
      status: 'supported',
      cpuBasis: 'modeled',
      measuredCpuSocketWatts: null,
    });
    disagg.workers![1].num_gpus = 5;
    expect(modelSystemPower(disagg)).toMatchObject({ reason: 'topology' });

    const aggregate = nvl72Row(
      { avg_power_w: 441.741, avg_total_gpu_power_w: 7067.859, avg_total_cpu_power_w: 2004 },
      { is_multinode: true, prefill_tp: 16, decode_tp: 0, num_prefill_gpu: 16, num_decode_gpu: 16 },
    );
    expect(modelSystemPower(aggregate)).toMatchObject({
      status: 'supported',
      chassisCount: 4,
      cpuBasis: 'measured',
    });
    expect(
      modelSystemPower({
        ...aggregate,
        metrics: { ...aggregate.metrics, avg_total_cpu_power_w: 250.5 * 6 },
        power_audit: {
          cpu: { sensor_kind: 'grace_socket', expected_sockets: 6, observed_sockets: 6 },
        },
      }),
    ).toMatchObject({ status: 'supported', cpuBasis: 'modeled' });
    expect(
      modelSystemPower({
        ...aggregate,
        prefill_tp: 18,
        metrics: { ...aggregate.metrics, avg_total_gpu_power_w: 441.741 * 18 },
      }),
    ).toMatchObject({ reason: 'gpu-count' });

    const twoTraysOneHost = nvl72Row(
      { avg_total_gpu_power_w: 7202, avg_total_cpu_power_w: 1002 },
      { prefill_tp: 8, decode_tp: 8, num_prefill_gpu: 8, num_decode_gpu: 8 },
    );
    expect(modelSystemPower(twoTraysOneHost)).toMatchObject({ reason: 'topology' });
  });
});

describe('NVL72 rack estimate from measured GPU boards and Grace sockets', () => {
  it('models a disaggregated GB300 replay as two trays sharing one rack, exactly as upstream', () => {
    const result = modelSystemPower(gb300DisaggRow());
    expect(result).toMatchObject({
      status: 'supported',
      unit: 'nvl72-tray',
      hardware: 'gb300',
      gpuCount: 8,
      chassisCount: 2,
      modeledGpuCount: 8,
      measuredGpuWattsPerGpu: 594.191,
      cpuBasis: 'measured',
      measuredCpuSocketWatts: 98.066,
      operatingState: { workload: 'fixed-seq-len', scaleOut: true },
      topologyBasis: 'worker-hosts',
      chassisBasis: 'full',
      pue: 1.1,
    });
    if (result.status !== 'supported') throw new Error(result.reason);
    const perGpu = upstreamRackWattsPerGpu('gb300', 594.191, 98.066, true);
    expect(result.deploymentFacilityWatts / result.gpuCount / perGpu - 1).toBeCloseTo(0, 12);
    expect(result.facilityWatts).toBeCloseTo(result.deploymentFacilityWatts, 9);
    expect(result.itWatts * 1.1).toBeCloseTo(result.facilityWatts, 9);
  });

  it('models an aggregate deployment without workers at the mean, inside one rack without scale-out', () => {
    const result = modelSystemPower(gb300AggregateRow());
    expect(result).toMatchObject({
      status: 'supported',
      unit: 'nvl72-tray',
      gpuCount: 16,
      chassisCount: 4,
      topologyBasis: 'uniform-hosts',
      operatingState: { workload: 'fixed-seq-len', scaleOut: false },
    });
    if (result.status !== 'supported') throw new Error(result.reason);
    const perGpu = upstreamRackWattsPerGpu('gb300', 594.191, 98.066, false);
    expect(result.deploymentFacilityWatts / result.gpuCount / perGpu - 1).toBeCloseTo(0, 12);
    expect(perGpu).toBeCloseTo(1037.194, 3);
    expect(modelSystemPower(gb300AggregateRow(20))).toMatchObject({
      chassisCount: 20,
      operatingState: { scaleOut: true },
    });
  });

  it('shares a partially measured tray’s rack estimate by its measured GPUs', () => {
    const source = gb300DisaggRow();
    source.workers![1] = { ...source.workers![1], num_gpus: 2 };
    Object.assign(source, { num_prefill_gpu: 2, prefill_tp: 2 });
    Object.assign(source.metrics, {
      avg_total_gpu_power_w: 691.906 * 4 + 496.476 * 2,
      avg_power_w: (691.906 * 4 + 496.476 * 2) / 6,
    });
    const result = modelSystemPower(source);
    expect(result).toMatchObject({
      status: 'supported',
      gpuCount: 6,
      modeledGpuCount: 8,
      chassisBasis: 'extrapolated',
    });
    if (result.status !== 'supported') throw new Error(result.reason);
    const rack = estimateRackPower('gb300', (691.906 + 496.476) / 2, 98.066, {
      workload: 'fixed-seq-len',
      scaleOut: true,
    })!;
    expect(result.deploymentFacilityWatts).toBeCloseTo((rack.facilityWatts / 72) * 6, 9);
    expect(result.itWattsPerGpu).toBeCloseTo(rack.itWatts / 72, 9);
  });

  it('models 2-GPU workers placed two to a tray as that one tray', () => {
    const decode = {
      role: 'decode',
      worker_idx: 0,
      num_gpus: 4,
      hosts: ['tray-b'],
      avg_power_w: 680,
    };
    // Prefill tray: 832 W × 2 + 828 W × 2 = 3320 W; decode tray: 680 W × 4 = 2720 W.
    const source = nvl72Row(
      {
        avg_power_w: 755,
        avg_total_gpu_power_w: 6040,
        prefill_avg_power_w: 830,
        decode_avg_power_w: 680,
        avg_cpu_socket_power_w: 100,
        avg_total_cpu_power_w: 400,
      },
      {
        hardware: 'gb300',
        disagg: true,
        is_multinode: true,
        prefill_tp: 2,
        workers: [
          hostWorker('prefill', 0, 2, 'tray-a', 832),
          hostWorker('prefill', 1, 2, 'tray-a', 828),
          decode,
        ],
      },
    );
    const shared = modelSystemPower(source);
    // Two trays carry four Grace sockets, so the measured sockets are used.
    expect(shared).toMatchObject({
      status: 'supported',
      unit: 'nvl72-tray',
      gpuCount: 8,
      chassisCount: 2,
      modeledGpuCount: 8,
      cpuBasis: 'measured',
      measuredCpuSocketWatts: 100,
      topologyBasis: 'worker-hosts',
      chassisBasis: 'full',
    });
    expect(
      modelSystemPower({
        ...source,
        workers: [hostWorker('prefill', 0, 4, 'tray-a', 830), decode],
      }),
    ).toEqual(shared);
    if (shared.status !== 'supported') throw new Error(shared.reason);
    const rack = estimateRackPower('gb300', 755, 100, {
      workload: 'fixed-seq-len',
      scaleOut: true,
    })!;
    expect(shared.deploymentFacilityWatts).toBeCloseTo((rack.facilityWatts / 72) * 8, 9);

    // A prefill and a decode worker can share a tray: one tray, two Grace sockets.
    const mixed = nvl72Row(
      {
        avg_power_w: 700,
        avg_total_gpu_power_w: 2800,
        prefill_avg_power_w: 800,
        decode_avg_power_w: 600,
        avg_cpu_socket_power_w: 100,
        avg_total_cpu_power_w: 200,
      },
      {
        hardware: 'gb300',
        disagg: true,
        is_multinode: true,
        prefill_tp: 2,
        decode_tp: 2,
        num_prefill_gpu: 2,
        num_decode_gpu: 2,
        workers: [
          hostWorker('prefill', 0, 2, 'tray-a', 800),
          { role: 'decode', worker_idx: 0, num_gpus: 2, hosts: ['tray-a'], avg_power_w: 600 },
        ],
      },
    );
    expect(modelSystemPower(mixed)).toMatchObject({
      status: 'supported',
      gpuCount: 4,
      chassisCount: 1,
      cpuBasis: 'measured',
      chassisBasis: 'full',
    });

    // Six GPUs on one four-GPU tray is still more than one tray per host.
    const overfull = {
      ...source,
      workers: [
        hostWorker('prefill', 0, 2, 'tray-a', 832),
        hostWorker('prefill', 1, 4, 'tray-a', 829),
      ],
    };
    expect(modelSystemPower(overfull)).toMatchObject({ reason: 'topology' });
  });

  it('keeps GB200 trays on their own rack profile and outside the model domain unavailable', () => {
    const gb200 = modelSystemPower(gb300DisaggRow({ hardware: 'gb200' }));
    expect(gb200).toMatchObject({ status: 'supported', unit: 'nvl72-tray', hardware: 'gb200' });
    if (gb200.status !== 'supported') throw new Error(gb200.reason);
    const gb300 = modelSystemPower(gb300DisaggRow());
    if (gb300.status !== 'supported') throw new Error(gb300.reason);
    expect(gb200.itWattsPerGpu).toBeLessThan(gb300.itWattsPerGpu);

    const overloaded = gb300AggregateRow();
    Object.assign(overloaded.metrics, { avg_power_w: 1700, avg_total_gpu_power_w: 1700 * 16 });
    expect(modelSystemPower(overloaded)).toMatchObject({ reason: 'model-domain' });
  });

  it('models the Grace sockets of a GPU-only GB300 replay, exactly as upstream', () => {
    const source = gb300DisaggRow();
    delete source.metrics.cpu_power_valid;
    const result = modelSystemPower(source);
    expect(result).toMatchObject({ status: 'supported', cpuBasis: 'modeled' });
    if (result.status !== 'supported') throw new Error(result.reason);
    const perGpu = upstreamRackWattsPerGpu('gb300', 594.191, null, true);
    expect(result.deploymentFacilityWatts / result.gpuCount / perGpu - 1).toBeCloseTo(0, 12);
  });
});

const withIdle = (source: BenchmarkRow, idle: Record<string, number>): BenchmarkRow => ({
  ...source,
  metrics: { ...source.metrics, ...idle },
});

describe('idle estimate from the window before the first request', () => {
  const IDLE_STATE = { workload: 'idle', scaleOut: false } as const;
  const rackIdle = {
    idle_power_valid: 1,
    idle_avg_power_w: 224,
    idle_avg_total_gpu_power_w: 224 * 16,
    idle_avg_cpu_socket_power_w: 94.8,
  };

  it('models a measured-socket rack at the idle state per GPU, leaving the serving estimate as it was', () => {
    const serving = modelSystemPower(gb300AggregateRow());
    const result = modelSystemPower(withIdle(gb300AggregateRow(), rackIdle));
    if (result.status !== 'supported' || serving.status !== 'supported') throw new Error('model');
    const rack = estimateRackPower('gb300', 224, 94.8, IDLE_STATE)!;
    expect(result.idle).toEqual({
      itWattsPerGpu: rack.itWatts / 72,
      facilityWattsPerGpu: rack.facilityWatts / 72,
      measuredCpuSocketWatts: 94.8,
    });
    expect(result.idle!.itWattsPerGpu).toBeCloseTo(544.73, 2);
    expect({ ...result, idle: null }).toEqual(serving);
  });

  it.each([
    ['an invalid idle window', { ...rackIdle, idle_power_valid: 0 }],
    [
      'idle GPU watts that disagree with the GPU count',
      { ...rackIdle, idle_avg_total_gpu_power_w: 224 * 8 },
    ],
    [
      'a negative idle reading',
      { ...rackIdle, idle_avg_power_w: -50, idle_avg_total_gpu_power_w: -800 },
    ],
    ['a zero idle reading', { ...rackIdle, idle_avg_power_w: 0, idle_avg_total_gpu_power_w: 0 }],
  ])('has no idle estimate and no idle chart reading for %s', (_name, idle) => {
    const source = withIdle(gb300AggregateRow(), idle);
    expect(modelSystemPower(source)).toMatchObject({ status: 'supported', idle: null });
    expect(rowToAggDataEntry(source).idle_avg_power_w).toBeUndefined();
  });

  it('keeps a measured chassis CPU measured at idle, and has no idle estimate without an idle socket', () => {
    const idle = { idle_power_valid: 1, idle_avg_power_w: 140, idle_avg_total_gpu_power_w: 1120 };
    const measured = modelSystemPower(mi355xRow({ ...idle, idle_avg_cpu_socket_power_w: 150 }));
    const chassisIdle = estimateChassisPower('mi355x', 1120, 150, IDLE_STATE)!;
    expect(measured).toMatchObject({
      status: 'supported',
      cpuBasis: 'measured',
      idle: { itWattsPerGpu: chassisIdle.itWatts / 8, measuredCpuSocketWatts: 150 },
    });
    expect(modelSystemPower(mi355xRow(idle))).toMatchObject({ cpuBasis: 'measured', idle: null });
  });

  it('models a chassis with modeled CPUs at the idle state and carries idle GPU watts to the chart entry', () => {
    const source = withIdle(row(), {
      idle_power_valid: 1,
      idle_avg_power_w: 140,
      idle_avg_total_gpu_power_w: 1120,
    });
    const result = modelSystemPower(source);
    const chassisIdle = estimateChassisPower('b200', 1120, null, IDLE_STATE)!;
    expect(result).toMatchObject({
      status: 'supported',
      idle: {
        itWattsPerGpu: chassisIdle.itWatts / 8,
        facilityWattsPerGpu: chassisIdle.facilityWatts / 8,
        measuredCpuSocketWatts: null,
      },
    });
    expect(rowToAggDataEntry(source).idle_avg_power_w).toBe(140);
    const invalidServing = { ...source, metrics: { ...source.metrics, power_valid: 0 } };
    expect(rowToAggDataEntry(invalidServing).idle_avg_power_w).toBeUndefined();
  });
});

describe('modelSystemPower with mixed-hardware pools', () => {
  it('does not model two chip types as one chassis', () => {
    const metrics = {
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: (300 * 4 + 700 * 8) / 12,
      avg_total_gpu_power_w: 300 * 4 + 700 * 8,
      prefill_avg_power_w: 300,
      decode_avg_power_w: 700,
    };
    const source = (extra: Record<string, string>) =>
      row({
        disagg: true,
        is_multinode: true,
        num_prefill_gpu: 4,
        num_decode_gpu: 8,
        workers: [
          {
            role: 'prefill',
            worker_idx: 0,
            num_gpus: 4,
            hosts: ['prefill-node'],
            avg_power_w: 300,
          },
          { role: 'decode', worker_idx: 0, num_gpus: 8, hosts: ['decode-node'], avg_power_w: 700 },
        ],
        metrics: { ...metrics, ...extra } as BenchmarkRow['metrics'],
      });
    expect(modelSystemPower(source({}))).toMatchObject({ status: 'supported' });
    expect(modelSystemPower(source({ prefill_hw: 'h200', decode_hw: 'b200' }))).toMatchObject({
      status: 'unsupported',
      reason: 'hardware',
    });
  });
});

const idleRow = () =>
  withIdle(row(), { idle_power_valid: 1, idle_avg_power_w: 140, idle_avg_total_gpu_power_w: 1120 });

describe('modeled system power with a facility PUE override', () => {
  it('leaves the default estimate unchanged when no PUE is given', () => {
    expect(JSON.stringify(modelSystemPower(idleRow(), {}))).toBe(
      JSON.stringify(modelSystemPower(idleRow())),
    );
  });

  it('scales facility watts linearly and leaves IT watts unchanged', () => {
    const plain = modelSystemPower(idleRow());
    const override = modelSystemPower(idleRow(), { pue: 1.5 });
    if (plain.status !== 'supported' || override.status !== 'supported') throw new Error('status');
    expect(plain.pue).toBe(1.3);
    expect(override.pue).toBe(1.5);
    expect(override.itWatts).toBe(plain.itWatts);
    expect(override.deploymentItWatts).toBe(plain.deploymentItWatts);
    expect(override.facilityWatts).toBeCloseTo(plain.itWatts * 1.5, 6);
    expect(override.deploymentFacilityWatts / plain.deploymentFacilityWatts).toBeCloseTo(
      1.5 / 1.3,
      12,
    );
    expect(override.deploymentBreakdownWatts.facility).toBeCloseTo(
      plain.deploymentItWatts * 0.5,
      6,
    );
    expect(override.idle!.itWattsPerGpu).toBe(plain.idle!.itWattsPerGpu);
    expect(override.idle!.facilityWattsPerGpu).toBeCloseTo(plain.idle!.itWattsPerGpu * 1.5, 6);
  });

  it('applies the override to an NVL72 rack', () => {
    const plain = modelSystemPower(gb300AggregateRow());
    const override = modelSystemPower(gb300AggregateRow(), { pue: 1.5 });
    if (plain.status !== 'supported' || override.status !== 'supported') throw new Error('status');
    expect(plain.pue).toBe(1.1);
    expect(override.itWatts).toBe(plain.itWatts);
    expect(override.facilityWatts).toBeCloseTo(plain.itWatts * 1.5, 6);
  });
});
