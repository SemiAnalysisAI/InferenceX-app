import { benchmarkRowPhysicalChips } from '@/lib/benchmarks/benchmark-transform';
import {
  hiddenLayoutLabel,
  hidesParallelism,
  hidesServingImage,
} from '@/lib/catalog/serving-image';

import type { GPUDataPoint } from './types';

/** Reads the layout rule from the benchmark row; without one, every GPT-Ada result hides it. */
export function hidesPointParallelism(point: GPUDataPoint | undefined, hwKey: string): boolean {
  const row = point?.sourceRow;
  return row ? hidesParallelism(row, benchmarkRowPhysicalChips(row)) : hidesServingImage(hwKey);
}

export function pointParallelismLabel(
  point: GPUDataPoint | undefined,
  hwKey: string,
  dpaValue: string,
): string {
  if (hidesPointParallelism(point, hwKey)) {
    const row = point?.sourceRow;
    return row ? hiddenLayoutLabel(row, benchmarkRowPhysicalChips(row)) : '—';
  }
  const tp = point?.tp ?? 0;
  const ep = point?.ep;
  const dpa = point?.dp_attention ? ` · DPA ${dpaValue}` : '';
  if (ep !== null && ep !== undefined && ep > 1 && tp === ep) {
    return `${point?.dp_attention ? 'DEP' : 'TEP'}${tp}`;
  }
  if (ep !== null && ep !== undefined && ep > 1) return `TP ${tp} · EP ${ep}${dpa}`;
  return `TP ${tp}${dpa}`;
}
