import type { HardwareConfig } from '@/components/inference/types';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getDisplayLabel } from '@/lib/shared/utils';

import { LIFECYCLE_DEFAULTS } from './lifecycle';
import type { InterpolatedResult } from './types';

export function hardwareLabel(hwKey: string, hardwareConfig: HardwareConfig): string {
  const config = hardwareConfig[hwKey] || getHardwareConfig(hwKey);
  return config ? getDisplayLabel(config) : hwKey;
}

export function configSuffix(
  hwKey: string,
  baseGpu: string,
  hardwareConfig: HardwareConfig,
): string {
  if (hwKey === baseGpu) return '—';
  const label = hardwareLabel(hwKey, hardwareConfig);
  const parenthetical = /\((?<inner>[^)]*)\)/u.exec(label);
  if (parenthetical?.groups?.inner) return parenthetical.groups.inner;
  const suffix = hwKey.slice(baseGpu.length).replace(/^_/u, '').replaceAll('_', ', ');
  return suffix || '—';
}

export function configLabel(result: InterpolatedResult): string {
  const point = result.nearestPoints[0];
  if (!point) return '';
  const parts = [point.precision?.toUpperCase()].filter(Boolean) as string[];
  if (point.disagg) parts.push('disagg');
  if (result.concurrency > 0) parts.push(`conc ${result.concurrency}`);
  return parts.join(' · ');
}

/** Output:input price ratio the break-even assumes: the given prices' own ratio when both are set. */
export function breakEvenPriceMultiple(input: number | null, output: number | null): number {
  if (input !== null && input > 0 && output !== null && output > 0) return output / input;
  return LIFECYCLE_DEFAULTS.outputPriceMultiple;
}
