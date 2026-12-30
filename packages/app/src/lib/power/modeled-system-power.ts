import type { BenchmarkRow } from '@/lib/api/api';
import { isKvOffloadEnabled } from '@/lib/benchmarks/kv-offload';
import { benchmarkRowPoolHardware, mixedPoolHardware } from '@/lib/catalog/pool-specs';
import { idleGpuWatts, matchingWatts } from '@/lib/power/measured-gpu-watts';
import {
  emptySystemPowerBreakdown,
  scaleSystemPowerBreakdown,
  SYSTEM_POWER_CATEGORIES,
  SYSTEM_POWER_MODEL_REVISION,
  type SystemPowerBreakdown,
} from '@/lib/power/system-power-categories';
import {
  cpuSocketSensorKind,
  estimateChassisPower,
  estimateRackPower,
  isRackPowerHardware,
  isSystemPowerHardware,
  rackComputeTrayCount,
  systemUnitGpuCount,
  type RackPowerHardware,
  type SystemPowerHardware,
  type SystemPowerOperatingState,
  type SystemUnitPower,
} from '@/lib/power/system-power-model';

const CHASSIS_GPU_COUNT = 8;
const CHASSIS_CPU_SOCKETS = 2;
const TRAY_GPU_COUNT = 4;
const TRAY_CPU_SOCKETS = 2;

export const isNvl72Hardware = (hardware: string): boolean =>
  isRackPowerHardware(hardware.toLowerCase());

export type SystemPowerUnsupportedReason =
  | 'workload'
  | 'hardware'
  | 'telemetry'
  | 'gpu-count'
  | 'topology'
  | 'role-power'
  | 'model-domain';

export type SystemPowerUnit = 'chassis' | 'nvl72-tray';

interface SupportedSystemPower {
  status: 'supported';
  unit: SystemPowerUnit;
  hardware: string;
  modelRevision: string;
  operatingState: SystemPowerOperatingState;
  gpuCount: number;
  chassisCount: number;
  modeledGpuCount: number;
  measuredGpuWattsPerGpu: number;
  itWatts: number;
  itWattsPerGpu: number;
  facilityWatts: number;
  deploymentItWatts: number;
  deploymentFacilityWatts: number;
  /** `deploymentFacilityWatts` split by category; the parts sum to it. */
  deploymentBreakdownWatts: SystemPowerBreakdown;
  pue: number;
  telemetryBasis: 'validated-v2' | 'validated-unversioned-single-node' | 'video-history';
  topologyBasis: 'single-node' | 'worker-hosts' | 'uniform-hosts';
  chassisBasis: 'full' | 'extrapolated';
  /**
   * `measured` when validated same-window socket telemetry replaces the
   * modeled CPUs: whole Grace or Vera sockets on NVL72 trays, RAPL packages (no DRAM)
   * on x86 chassis.
   */
  cpuBasis: 'measured' | 'modeled';
  /** Mean power of one measured CPU socket, the model's input; null when modeled. */
  measuredCpuSocketWatts: number | null;
  idle: IdleSystemPower | null;
}

export interface IdleSystemPower {
  itWattsPerGpu: number;
  facilityWattsPerGpu: number;
  measuredCpuSocketWatts: number | null;
}

export type SystemPowerEstimate =
  | { status: 'unsupported'; reason: SystemPowerUnsupportedReason; modelRevision: string }
  | SupportedSystemPower;

interface MeasuredChassis {
  measuredGpus: number;
  modelInputWatts: number;
}

interface MeasuredWorker {
  role: string;
  gpus: number;
  watts: number;
}

/** The measured workers on one host, which is one chassis or one NVL72 tray. */
interface HostWorkers {
  gpus: number;
  watts: number;
  /** Set while the host has one worker, so its recorded mean is used as is. */
  soleWorkerWattsPerGpu: number | null;
}

const sumGpus = (items: MeasuredWorker[]) => items.reduce((sum, c) => sum + c.gpus, 0);
const sumWatts = (items: MeasuredWorker[]) => items.reduce((sum, c) => sum + c.watts, 0);

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const count = (n: unknown): n is number => positive(n) && Number.isSafeInteger(n);

export function unavailable(reason: SystemPowerUnsupportedReason): SystemPowerEstimate {
  return { status: 'unsupported', reason, modelRevision: SYSTEM_POWER_MODEL_REVISION };
}

function descriptor(row: BenchmarkRow, key: string): string | null {
  const value: unknown = row.metrics[key];
  return typeof value === 'string' ? value : null;
}

function operatingState(row: BenchmarkRow, systems: number): SystemPowerOperatingState | null {
  let workload: SystemPowerOperatingState['workload'];
  if (row.benchmark_type === 'single_turn') workload = 'fixed-seq-len';
  else if (row.benchmark_type === 'agentic_traces') {
    const offload = {
      kv_offloading: descriptor(row, 'kv_offloading'),
      offload_mode: row.offload_mode ?? descriptor(row, 'offload_mode'),
    };
    workload = isKvOffloadEnabled(offload) ? 'agentic-cpu-offloading' : 'agentic';
  } else return null;
  const mooncake = descriptor(row, 'kv_offload_backend')?.trim().toLowerCase() === 'mooncake';
  return { workload, scaleOut: row.disagg || systems > 1 || mooncake };
}

export type PowerSystem =
  | { unit: 'nvl72-tray'; hardware: RackPowerHardware }
  | { unit: 'chassis'; hardware: SystemPowerHardware };

/** The unit a lowercase hardware key is modeled as, or null when the model does not cover it. */
export function powerSystem(hardware: string): PowerSystem | null {
  if (isRackPowerHardware(hardware)) return { unit: 'nvl72-tray', hardware };
  return isSystemPowerHardware(hardware) ? { unit: 'chassis', hardware } : null;
}

export const powerUnitGpuCount = (system: PowerSystem): number =>
  system.unit === 'nvl72-tray' ? TRAY_GPU_COUNT : CHASSIS_GPU_COUNT;

function modelIdleSystemPower(
  system: PowerSystem,
  m: BenchmarkRow['metrics'],
  measuredCpu: boolean,
  scaleOut: boolean,
  pue: number | undefined,
): IdleSystemPower | null {
  const gpuWatts = idleGpuWatts(m);
  if (gpuWatts === null) return null;
  let socketWatts: number | null = null;
  if (measuredCpu) {
    if (!positive(m.idle_avg_cpu_socket_power_w)) return null;
    socketWatts = m.idle_avg_cpu_socket_power_w;
  }
  const state: SystemPowerOperatingState = { workload: 'idle', scaleOut };
  const unit =
    system.unit === 'nvl72-tray'
      ? estimateRackPower(system.hardware, gpuWatts, socketWatts, state, pue)
      : estimateChassisPower(
          system.hardware,
          gpuWatts * CHASSIS_GPU_COUNT,
          socketWatts,
          state,
          pue,
        );
  if (!unit) return null;
  const unitGpus = systemUnitGpuCount(system.hardware);
  return {
    itWattsPerGpu: unit.itWatts / unitGpus,
    facilityWattsPerGpu: unit.facilityWatts / unitGpus,
    measuredCpuSocketWatts: socketWatts,
  };
}

/** Options every modeled path shares; omitted fields keep the model's defaults. */
export interface SystemPowerModelOptions {
  /** Facility PUE in place of the cooling default (air 1.3, liquid 1.1); finite, >= 1. */
  readonly pue?: number;
}

export function modelSystemPower(
  row: BenchmarkRow,
  { pue }: SystemPowerModelOptions = {},
): SystemPowerEstimate {
  if (typeof row.hardware !== 'string') return unavailable('hardware');
  const hardware = row.hardware.toLowerCase();
  const system = powerSystem(hardware);
  if (!system) return unavailable('hardware');
  // Two chip types across the pools are two systems; one chassis model fits neither whole.
  if (row.metrics && mixedPoolHardware(benchmarkRowPoolHardware(row))) {
    return unavailable('hardware');
  }
  const rack = system.unit === 'nvl72-tray';
  const unitGpuCount = rack ? TRAY_GPU_COUNT : CHASSIS_GPU_COUNT;
  const unitShare = (n: unknown): n is number => count(n) && n <= unitGpuCount;
  if (typeof row.disagg !== 'boolean' || typeof row.is_multinode !== 'boolean') {
    return unavailable('topology');
  }
  const m = row.metrics;
  const unversionedSingleNode =
    !rack &&
    row.disagg === false &&
    row.is_multinode === false &&
    m?.power_metric_schema_version === undefined;
  if (
    m?.power_valid !== 1 ||
    (m.power_metric_schema_version !== 2 && !unversionedSingleNode) ||
    !positive(m.avg_power_w) ||
    !positive(m.avg_total_gpu_power_w)
  ) {
    return unavailable('telemetry');
  }

  const gpuCount = Math.round(m.avg_total_gpu_power_w / m.avg_power_w);
  if (
    !count(gpuCount) ||
    !matchingWatts(m.avg_total_gpu_power_w, m.avg_power_w * gpuCount, gpuCount)
  ) {
    return unavailable('gpu-count');
  }

  // Each unit's model takes one kind of socket reading: the whole Grace or Vera
  // socket on a tray, the RAPL package (which has no DRAM domain) on an x86 chassis.
  const cpuAudit = row.power_audit?.cpu;
  const socketWatts = m.avg_cpu_socket_power_w;
  let measuredSockets =
    m.cpu_power_valid === 1 &&
    cpuAudit?.sensor_kind === cpuSocketSensorKind(system.hardware) &&
    count(cpuAudit.expected_sockets) &&
    cpuAudit.observed_sockets === cpuAudit.expected_sockets &&
    positive(m.avg_total_cpu_power_w) &&
    positive(socketWatts) &&
    matchingWatts(
      m.avg_total_cpu_power_w,
      socketWatts * cpuAudit.observed_sockets,
      cpuAudit.observed_sockets,
    );

  const chassis: MeasuredChassis[] = [];
  let topologyBasis: 'single-node' | 'worker-hosts' | 'uniform-hosts';
  if (row.disagg === false && row.is_multinode === false) {
    if (gpuCount > unitGpuCount) return unavailable('topology');
    const tp = row.decode_tp > 0 ? row.decode_tp : row.prefill_tp;
    const widths = [
      m.pp,
      m.decode_pp,
      m.prefill_pp,
      m.pcp_size,
      m.decode_pcp_size,
      m.prefill_pcp_size,
    ];
    if (widths.some((width) => width !== undefined && !count(width)))
      return unavailable('gpu-count');
    const pp = Math.max(m.pp ?? 1, m.decode_pp ?? 1, m.prefill_pp ?? 1);
    const pcp = Math.max(m.pcp_size ?? 1, m.decode_pcp_size ?? 1, m.prefill_pcp_size ?? 1);
    if (!count(tp) || !count(pp) || !count(pcp) || tp * pp * pcp !== gpuCount) {
      return unavailable('gpu-count');
    }
    topologyBasis = 'single-node';
    chassis.push({
      measuredGpus: gpuCount,
      modelInputWatts:
        gpuCount === unitGpuCount ? m.avg_total_gpu_power_w : m.avg_power_w * unitGpuCount,
    });
  } else if (row.disagg === false && (!Array.isArray(row.workers) || row.workers.length === 0)) {
    const hostCount = gpuCount / unitGpuCount;
    if (!count(hostCount)) return unavailable(rack ? 'gpu-count' : 'topology');
    if (hostCount < 2) return unavailable('topology');
    const tp = row.decode_tp > 0 ? row.decode_tp : row.prefill_tp;
    const pp = Math.max(m.pp ?? 1, m.decode_pp ?? 1, m.prefill_pp ?? 1);
    const pcp = Math.max(m.pcp_size ?? 1, m.decode_pcp_size ?? 1, m.prefill_pcp_size ?? 1);
    const replicas = Math.max(1, row.decode_num_workers);
    if (
      !count(tp) ||
      !count(pp) ||
      !count(pcp) ||
      !count(replicas) ||
      tp * pp * pcp * replicas !== gpuCount
    ) {
      return unavailable('gpu-count');
    }
    topologyBasis = 'uniform-hosts';
    for (let host = 0; host < hostCount; host++) {
      chassis.push({
        measuredGpus: unitGpuCount,
        modelInputWatts: m.avg_total_gpu_power_w / hostCount,
      });
    }
  } else {
    if (!Array.isArray(row.workers) || row.workers.length === 0) {
      return unavailable('topology');
    }
    // Workers that share one host are one chassis or tray: 2-GPU prefill
    // workers are placed two to an NVL72 tray, for example.
    const hosts = new Map<string, HostWorkers>();
    const measured: MeasuredWorker[] = [];
    for (const worker of row.workers) {
      if (worker.role === 'frontend' && worker.num_gpus === 0) continue;
      if (
        !unitShare(worker.num_gpus) ||
        !Array.isArray(worker.hosts) ||
        worker.hosts.length !== 1 ||
        typeof worker.hosts[0] !== 'string' ||
        worker.hosts[0].trim() === ''
      ) {
        return unavailable('topology');
      }
      if (
        !positive(worker.avg_power_w) ||
        (row.disagg
          ? !['prefill', 'decode'].includes(worker.role)
          : !['agg', 'aggregate'].includes(worker.role))
      ) {
        return unavailable('role-power');
      }
      const watts = worker.avg_power_w * worker.num_gpus;
      const role = row.disagg ? worker.role : 'aggregate';
      measured.push({ role, gpus: worker.num_gpus, watts });
      const host = hosts.get(worker.hosts[0]);
      if (host) {
        host.gpus += worker.num_gpus;
        host.watts += watts;
        host.soleWorkerWattsPerGpu = null;
      } else {
        hosts.set(worker.hosts[0], {
          gpus: worker.num_gpus,
          watts,
          soleWorkerWattsPerGpu: worker.avg_power_w,
        });
      }
    }
    for (const host of hosts.values()) {
      if (host.gpus > unitGpuCount) return unavailable('topology');
      chassis.push({
        measuredGpus: host.gpus,
        modelInputWatts: (host.soleWorkerWattsPerGpu ?? host.watts / host.gpus) * unitGpuCount,
      });
    }
    if (sumGpus(measured) !== gpuCount) return unavailable('gpu-count');
    if (!matchingWatts(sumWatts(measured), m.avg_total_gpu_power_w, gpuCount)) {
      return unavailable('role-power');
    }
    if (row.disagg) {
      for (const role of ['prefill', 'decode'] as const) {
        const roleWorkers = measured.filter((c) => c.role === role);
        const roleCount = sumGpus(roleWorkers);
        const roleAverage = m[`${role}_avg_power_w`];
        if (
          roleCount === 0 ||
          row[`num_${role}_gpu`] !== roleCount ||
          !positive(roleAverage) ||
          !matchingWatts(sumWatts(roleWorkers), roleAverage * roleCount, roleCount * 2)
        ) {
          return unavailable('role-power');
        }
      }
    }
    topologyBasis = 'worker-hosts';
  }
  const extrapolated = chassis.some((c) => c.measuredGpus !== unitGpuCount);
  // A host's RAPL packages also serve GPUs, and possibly jobs, a partial
  // allocation did not measure, so only a whole x86 chassis takes them.
  measuredSockets &&=
    cpuAudit?.observed_sockets ===
      chassis.length * (rack ? TRAY_CPU_SOCKETS : CHASSIS_CPU_SOCKETS) &&
    (rack || !extrapolated);
  const socketInput = measuredSockets ? socketWatts! : null;
  const state = operatingState(
    row,
    rack ? Math.ceil(chassis.length / rackComputeTrayCount(system.hardware)) : chassis.length,
  );
  if (!state) return unavailable('workload');
  return estimateUnits(system, chassis, state, socketInput, {
    gpuCount,
    measuredGpuWattsPerGpu: m.avg_power_w,
    telemetryBasis: unversionedSingleNode ? 'validated-unversioned-single-node' : 'validated-v2',
    topologyBasis,
    idle: modelIdleSystemPower(system, m, socketInput !== null, state.scaleOut, pue),
    pue,
  });
}

/**
 * IT and facility power for `chassis` measured units of one system in `state`; the unit-level
 * path the token rows and VideoGenX deployments share.
 */
export function estimateUnits(
  system: PowerSystem,
  chassis: MeasuredChassis[],
  state: SystemPowerOperatingState,
  socketInput: number | null,
  facts: Pick<
    SupportedSystemPower,
    'gpuCount' | 'measuredGpuWattsPerGpu' | 'telemetryBasis' | 'topologyBasis'
  > & { idle?: IdleSystemPower | null } & SystemPowerModelOptions,
): SystemPowerEstimate {
  const unitGpuCount = powerUnitGpuCount(system);
  const extrapolated = chassis.some((c) => c.measuredGpus !== unitGpuCount);
  let models: (SystemUnitPower | null)[];
  if (system.unit === 'nvl72-tray') {
    const traysPerRack = rackComputeTrayCount(system.hardware);
    const trayInputs = chassis.reduce((sum, c) => sum + c.modelInputWatts, 0);
    const rackModel = estimateRackPower(
      system.hardware,
      trayInputs / (chassis.length * TRAY_GPU_COUNT),
      socketInput,
      state,
      facts.pue,
    );
    const tray = rackModel && {
      itWatts: rackModel.itWatts / traysPerRack,
      facilityWatts: rackModel.facilityWatts / traysPerRack,
      pue: rackModel.pue,
      breakdown: scaleSystemPowerBreakdown(rackModel.breakdown, 1 / traysPerRack),
    };
    models = chassis.map(() => tray);
  } else {
    models = chassis.map((c) =>
      estimateChassisPower(system.hardware, c.modelInputWatts, socketInput, state, facts.pue),
    );
  }
  if (models.some((model) => model === null)) return unavailable('model-domain');
  const results = chassis.map((c, i) => ({ ...c, model: models[i]! }));
  const modeledGpuCount = chassis.length * unitGpuCount;
  const itWatts = results.reduce((sum, r) => sum + r.model.itWatts, 0);
  const facilityWatts = results.reduce((sum, r) => sum + r.model.facilityWatts, 0);
  const share = (watts: (r: (typeof results)[number]) => number) =>
    results.reduce((sum, r) => sum + (watts(r) * r.measuredGpus) / unitGpuCount, 0);
  const deploymentBreakdownWatts = emptySystemPowerBreakdown();
  for (const key of SYSTEM_POWER_CATEGORIES) {
    deploymentBreakdownWatts[key] = extrapolated
      ? share((r) => r.model.breakdown[key])
      : results.reduce((sum, r) => sum + r.model.breakdown[key], 0);
  }
  return {
    status: 'supported',
    unit: system.unit,
    hardware: system.hardware,
    modelRevision: SYSTEM_POWER_MODEL_REVISION,
    operatingState: state,
    gpuCount: facts.gpuCount,
    chassisCount: chassis.length,
    modeledGpuCount,
    measuredGpuWattsPerGpu: facts.measuredGpuWattsPerGpu,
    itWatts,
    itWattsPerGpu: itWatts / modeledGpuCount,
    facilityWatts,
    deploymentItWatts: extrapolated ? share((r) => r.model.itWatts) : itWatts,
    deploymentFacilityWatts: extrapolated ? share((r) => r.model.facilityWatts) : facilityWatts,
    deploymentBreakdownWatts,
    pue: results[0].model.pue,
    telemetryBasis: facts.telemetryBasis,
    topologyBasis: facts.topologyBasis,
    chassisBasis: extrapolated ? 'extrapolated' : 'full',
    cpuBasis: socketInput === null ? 'modeled' : 'measured',
    measuredCpuSocketWatts: socketInput,
    idle: facts.idle ?? null,
  };
}
