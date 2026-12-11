import { GPU_SPECS, parseNumericFromString } from '@/lib/catalog/gpu-specs';
import type { UbenchxRow, UbenchxRun } from './ubenchx-data';

export interface UbenchxDerivedRow extends UbenchxRow {
  readonly mbuPercent: number;
  readonly sizeLabel: string;
}

export interface UbenchxViewResult {
  readonly gpu: string;
  readonly peakBandwidthGbps: number;
  readonly peakBandwidthSource: string;
  readonly metadata: UbenchxRun['metadata'];
  readonly rows: readonly UbenchxDerivedRow[];
}

export function getPeakBandwidthGbps(gpuSpecName: string): number {
  const spec = GPU_SPECS.find((s) => s.name === gpuSpecName);
  if (!spec) throw new Error(`${gpuSpecName} not found in GPU_SPECS`);
  const tbps = parseNumericFromString(spec.memoryBandwidth);
  if (tbps === null) throw new Error(`Could not parse ${gpuSpecName} memoryBandwidth`);
  return tbps * 1000;
}

/** Binary size label. Sizes between powers of two keep three significant digits. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const [divisor, unit] =
    bytes < 1024 ** 2 ? [1024, 'KiB'] : bytes < 1024 ** 3 ? [1024 ** 2, 'MiB'] : [1024 ** 3, 'GiB'];
  const value = bytes / divisor;
  return `${Number.isInteger(value) ? value : Number(value.toPrecision(3))} ${unit}`;
}

export function transformUbenchxRun(gpuKey: string, run: UbenchxRun): UbenchxViewResult {
  const peakBandwidthGbps = run.bandwidthReference?.gbps ?? getPeakBandwidthGbps(gpuKey);
  if (!Number.isFinite(peakBandwidthGbps) || peakBandwidthGbps <= 0)
    throw new Error('Bandwidth reference must be finite and positive');
  const rows: UbenchxDerivedRow[] = run.rows.map((row) => ({
    ...row,
    mbuPercent: peakBandwidthGbps > 0 ? (row.bandwidthGbps / peakBandwidthGbps) * 100 : 0,
    sizeLabel: formatBytes(row.bytes),
  }));

  return {
    gpu: gpuKey,
    peakBandwidthGbps,
    peakBandwidthSource:
      run.bandwidthReference?.source ??
      `GPU_SPECS ${gpuKey} memoryBandwidth (${peakBandwidthGbps / 1000} TB/s)`,
    metadata: run.metadata,
    rows,
  };
}

export function sizeAxisTicks(min: number, max: number, maxTicks = 7): number[] {
  if (!(min > 0 && max >= min) || !Number.isFinite(max)) throw new Error('Invalid size domain');
  if (min === max) return [min];
  const first = Math.ceil(Math.log2(min)),
    last = Math.floor(Math.log2(max));
  const step = Math.max(1, Math.ceil((last - first) / maxTicks));
  const ticks = [min];
  for (let exponent = first + step; exponent <= last; exponent += step) ticks.push(2 ** exponent);
  if (ticks.at(-1) !== max) {
    if (ticks.length > 1 && Math.log2(max / ticks.at(-1)!) < step / 2) ticks.pop();
    ticks.push(max);
  }
  return ticks;
}
