import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

import type { AggDataEntry, InferenceData, RunInfo } from '@/components/inference/types';
import { FRAMEWORK_LABELS } from '@semianalysisai/inferencex-constants';

import { DEFAULT_TCO_BASIS, getGpuSpecs, type TcoBasis } from '../catalog/constants';
import { mixedPoolHardware, poolGpuSpecs } from '../catalog/pool-specs';

/** Cost per million tokens: `$0.520`, or two significant figures where that says more (`$0.0014`). */
export const costPerMillionFormat = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
  minimumSignificantDigits: 2,
  maximumSignificantDigits: 2,
  roundingPriority: 'morePrecision',
});

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      container: ['measure'],
      leading: ['reading'],
      text: ['title'],
      tracking: ['eyebrow', 'heading'],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function updateRepoUrl(url: string): string {
  return url.replaceAll(
    /https?:\/\/github\.com\/InferenceMAX\/InferenceMAX\//gu,
    'https://github.com/SemiAnalysisAI/InferenceX/',
  );
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatNumber(tickItem: number) {
  if (tickItem < 10000) {
    return tickItem.toString();
  }
  return new Intl.NumberFormat('en-US').format(tickItem);
}

/**
 * A user-entered per-chip value for a row. A mixed-hardware row takes the
 * chip-count-weighted average of its two chips; a chip with no entry keeps its published
 * figure on `tcoBasis`, and when it publishes none the row is unpriced (undefined).
 */
function mixedPoolValue(
  item: InferenceData,
  ownValue: number | undefined,
  userValues: Record<string, number | undefined>,
  field: 'costh' | 'power',
  tcoBasis: TcoBasis,
): number | undefined {
  const mixed = mixedPoolHardware(item);
  if (!mixed) return ownValue;
  const entered = (hw: string) => (hw === item.hw ? (ownValue ?? userValues[hw]) : userValues[hw]);
  const [prefillEntry, decodeEntry] = [entered(mixed.prefillHw), entered(mixed.decodeHw)];
  // No entry for either pool's chip: the row keeps its published metric.
  if (prefillEntry === undefined && decodeEntry === undefined) return undefined;
  const published = (hw: string) => {
    const value = getGpuSpecs(hw, tcoBasis)[field];
    return value > 0 ? value : undefined;
  };
  const prefill = prefillEntry ?? published(mixed.prefillHw);
  const decode = decodeEntry ?? published(mixed.decodeHw);
  if (prefill === undefined || decode === undefined) return undefined;
  return (
    (prefill * mixed.prefillChips + decode * mixed.decodeChips) /
    (mixed.prefillChips + mixed.decodeChips)
  );
}

export function calculateCostsForGpus(
  data: InferenceData[],
  userCosts: Record<string, number | undefined>,
  tcoBasis: TcoBasis = DEFAULT_TCO_BASIS,
): InferenceData[] {
  const result = data.map((item) => {
    const baseGpuKey = item.hwKey.toString().split('_')[0];
    let userCostPerHour = userCosts[baseGpuKey];

    if (userCostPerHour === undefined && item.hwKey !== baseGpuKey) {
      userCostPerHour = userCosts[baseGpuKey];
    }
    userCostPerHour = mixedPoolValue(item, userCostPerHour, userCosts, 'costh', tcoBasis);
    const tputPerGpu = item.tpPerGpu.y;
    // No throughput has no cost per token: the metric is left off, never $0.
    if (userCostPerHour !== undefined && tputPerGpu > 0) {
      const millionTokensPerHour = (tputPerGpu * 3600) / 1_000_000;
      const costPerMillion = userCostPerHour / millionTokensPerHour;
      const tokensPerDollar = userCostPerHour > 0 ? (tputPerGpu * 3600) / userCostPerHour : 0;
      const costRounded = parseFloat(costPerMillion.toFixed(3));
      const tokensRounded = parseFloat(tokensPerDollar.toFixed(3));

      return {
        ...item,
        y: costRounded,
        costUser: {
          y: costRounded,
          roof: false,
        },
        tokensPerDollarUser: {
          y: tokensRounded,
          roof: false,
        },
      };
    }
    return item;
  });

  return result;
}

/**
 * Total token throughput per MW at the user-entered all-in power per chip (kW).
 *
 * `tpPerMw` is tok/s per chip divided by the published kW per chip, so the entered
 * power replaces that divisor: `tpPerMw × published kW ÷ entered kW`. Doubling the
 * entered power halves the throughput per MW. An entered power of 0 has no
 * throughput per MW, so the row is left without the custom metric.
 */
export function calculatePowerForGpus(
  data: InferenceData[],
  userPowers: Record<string, number | undefined>,
  tcoBasis: TcoBasis = DEFAULT_TCO_BASIS,
): InferenceData[] {
  const result = data.map((item) => {
    const baseGpuKey = item.hwKey.toString().split('_')[0];
    let userPowerPerHour = userPowers[baseGpuKey];

    if (userPowerPerHour === undefined && item.hwKey !== baseGpuKey) {
      userPowerPerHour = userPowers[baseGpuKey];
    }
    // The power `tpPerMw` was derived with: the chip-weighted average on a mixed-hardware row.
    const basePower = poolGpuSpecs(item, getGpuSpecs(baseGpuKey, tcoBasis), tcoBasis).total.power;
    if (!(basePower > 0) || !item.tpPerMw) return item;
    userPowerPerHour = mixedPoolValue(item, userPowerPerHour, userPowers, 'power', tcoBasis);
    if (userPowerPerHour !== undefined && userPowerPerHour > 0) {
      const powerRounded = parseFloat(((item.tpPerMw.y * basePower) / userPowerPerHour).toFixed(3));

      return {
        ...item,
        y: powerRounded,
        powerUser: {
          y: powerRounded,
          roof: false,
        },
      };
    }
    return item;
  });

  return result;
}
export function getFrameworkLabel(framework: string) {
  return (
    FRAMEWORK_LABELS[framework] ??
    framework
      .split('-')
      .map((word) => word.toUpperCase())
      .join(' ')
  );
}

export function getHardwareLabel(entry: AggDataEntry) {
  const baseHw = entry.hw.split('-')[0];
  let suffixes = [];
  if (entry.framework) {
    suffixes.push(entry.framework);
  }
  if (entry.mtp === 'on') {
    suffixes.push('mtp');
  }
  if (entry['spec_decoding'] && entry['spec_decoding'] !== 'none') {
    suffixes.push(entry['spec_decoding']);
  }
  suffixes = [...new Set(suffixes)];
  return (
    baseHw.toUpperCase() +
    (suffixes.length > 0
      ? ` (${suffixes.map((suffix) => getFrameworkLabel(suffix as string)).join(', ')})`
      : '')
  );
}

export function getDisplayLabel(config: { label: string; suffix?: string }): string {
  return config.suffix ? `${config.label} ${config.suffix}` : config.label;
}

export function filterRunsByModel(
  availableRuns: Record<string, RunInfo> | null,
  modelPrefixes: string[],
  selectedPrecisions?: string[],
  selectedGPUs?: string[],
): Record<string, RunInfo> | null {
  if (!availableRuns || modelPrefixes.length === 0) return availableRuns;

  const filterByPrecision = selectedPrecisions && selectedPrecisions.length > 0;
  const filterByGpu = selectedGPUs && selectedGPUs.length > 0;
  const gpuConfigSuffixes = filterByGpu
    ? new Set(selectedGPUs!.map((gpu) => gpu.replaceAll('_', '-')))
    : null;

  const filtered: Record<string, RunInfo> = {};
  for (const [runId, runInfo] of Object.entries(availableRuns)) {
    if (!runInfo.changelog) continue;

    const relevantEntries = runInfo.changelog.entries.filter((entry) =>
      entry.config_keys.some((key: string) => {
        const parts = key.split('-');
        const gpuSuffix = parts.slice(2).join('-');
        return (
          modelPrefixes.includes(parts[0]) &&
          (!filterByPrecision || selectedPrecisions!.includes(parts[1])) &&
          (!gpuConfigSuffixes || gpuConfigSuffixes.has(gpuSuffix))
        );
      }),
    );

    if (relevantEntries.length > 0) {
      filtered[runId] = {
        ...runInfo,
        changelog: {
          ...runInfo.changelog,
          entries: relevantEntries,
        },
      };
    }
  }

  if (Object.keys(filtered).length > 0) return filtered;

  const fallback: Record<string, RunInfo> = {};
  for (const [runId, runInfo] of Object.entries(availableRuns)) {
    fallback[runId] = { ...runInfo, changelog: undefined };
  }
  return Object.keys(fallback).length > 0 ? fallback : null;
}
