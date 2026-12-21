import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

import type { AggDataEntry, InferenceData, RunInfo } from '@/components/inference/types';
import { FRAMEWORK_LABELS } from '@semianalysisai/inferencex-constants';

import { DEFAULT_TCO_BASIS, getGpuSpecs, type TcoBasis } from '../catalog/constants';
import { mixedPoolHardware, poolGpuSpecs } from '../catalog/pool-specs';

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
 * A user-entered per-chip value for a row. Values are entered per chip type, so a row
 * whose prefill and decode pools run on different chips takes the chip-count-weighted
 * average of the two entries; a chip with no entry keeps its published figure. When
 * that chip publishes no figure either, half the deployment is unpriced and so is the
 * row: undefined, never an average that counts the missing pool as 0.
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
  // No entry for either pool's chip: the row keeps its published metric.
  if (entered(mixed.prefillHw) === undefined && entered(mixed.decodeHw) === undefined) {
    return undefined;
  }
  // A chip with no entry keeps the figure of the selected TCO basis.
  const registry = (hw: string) => getGpuSpecs(hw, tcoBasis)[field];
  const valueFor = (hw: string) => entered(hw) ?? registry(hw);
  const published = (hw: string) => entered(hw) !== undefined || registry(hw) > 0;
  if (!published(mixed.prefillHw) || !published(mixed.decodeHw)) return undefined;
  return (
    (valueFor(mixed.prefillHw) * mixed.prefillChips +
      valueFor(mixed.decodeHw) * mixed.decodeChips) /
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
    if (userCostPerHour !== undefined) {
      const tputPerGpu = item.tpPerGpu.y;
      const millionTokensPerHour = (tputPerGpu * 3600) / 1_000_000;
      const costPerMillion = millionTokensPerHour > 0 ? userCostPerHour / millionTokensPerHour : 0;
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

export function computeOutputCostFields(
  data: InferenceData[],
  tcoBasis: TcoBasis = DEFAULT_TCO_BASIS,
): InferenceData[] {
  return data.map((item) => {
    if (
      item.costhOutput &&
      item.costrOutput &&
      item.outputTokensPerDollarH &&
      item.outputTokensPerDollarR
    ) {
      return item;
    }

    const specs = poolGpuSpecs(item, getGpuSpecs(item.hwKey, tcoBasis), tcoBasis).output;

    const outputTputPerGpu = item.outputTputPerGpu?.y ?? item.tpPerGpu.y * 0.875;
    const outputTokensPerHour = outputTputPerGpu * 3600;
    const millionOutputTokensPerHour = outputTokensPerHour / 1_000_000;
    const costhOutput =
      millionOutputTokensPerHour > 0 ? specs.costh / millionOutputTokensPerHour : 0;
    const costrOutput =
      millionOutputTokensPerHour > 0 ? specs.costr / millionOutputTokensPerHour : 0;

    // Unpublished rates read as 0; leave those cost metrics off instead of plotting $0.
    return {
      ...item,
      ...(specs.costh > 0 && {
        costhOutput: item.costhOutput ?? { y: parseFloat(costhOutput.toFixed(3)), roof: false },
        outputTokensPerDollarH: item.outputTokensPerDollarH ?? {
          y: outputTokensPerHour / specs.costh,
          roof: false,
        },
      }),
      ...(specs.costr > 0 && {
        costrOutput: item.costrOutput ?? { y: parseFloat(costrOutput.toFixed(3)), roof: false },
        outputTokensPerDollarR: item.outputTokensPerDollarR ?? {
          y: outputTokensPerHour / specs.costr,
          roof: false,
        },
      }),
    };
  });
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

export function computeEnergyFields(data: InferenceData[]): InferenceData[] {
  return data.map((item) => {
    if (item.jTotal) {
      return item;
    }

    const pools = poolGpuSpecs(item, getGpuSpecs(item.hwKey));
    const hardwarePower = pools.total.power;
    const outputPower = pools.output.power;
    const inputPower = pools.input.power;
    if (!(hardwarePower > 0)) return item;

    const tputPerGpu = item.tpPerGpu.y;
    const outputTputPerGpu = item.outputTputPerGpu?.y;
    const inputTputPerGpu = item.inputTputPerGpu?.y;

    const jTotal = hardwarePower && tputPerGpu ? (hardwarePower * 1000) / tputPerGpu : 0;

    const result: InferenceData = {
      ...item,
      jTotal: { y: jTotal, roof: false },
    };

    if (outputTputPerGpu) {
      result.jOutput = {
        y: outputPower && outputTputPerGpu ? (outputPower * 1000) / outputTputPerGpu : 0,
        roof: false,
      };
    }

    if (inputTputPerGpu) {
      result.jInput = {
        y: inputPower && inputTputPerGpu ? (inputPower * 1000) / inputTputPerGpu : 0,
        roof: false,
      };
    }

    return result;
  });
}

export function computeInputCostFields(
  data: InferenceData[],
  tcoBasis: TcoBasis = DEFAULT_TCO_BASIS,
): InferenceData[] {
  return data.map((item) => {
    if (item.costhi && item.costri && item.inputTokensPerDollarH && item.inputTokensPerDollarR) {
      return item;
    }

    const specs = poolGpuSpecs(item, getGpuSpecs(item.hwKey, tcoBasis), tcoBasis).input;

    const inputTputPerGpu = item.inputTputPerGpu?.y ?? item.tpPerGpu.y * 0.125;
    const inputTokensPerHour = inputTputPerGpu * 3600;
    const millionInputTokensPerHour = inputTokensPerHour / 1_000_000;
    // No input throughput (a fully cached prompt on the uncached basis) has no cost per
    // input token; leave the metrics off instead of plotting $0.
    if (!(millionInputTokensPerHour > 0)) return item;
    const costhi = specs.costh / millionInputTokensPerHour;
    const costri = specs.costr / millionInputTokensPerHour;

    return {
      ...item,
      ...(specs.costh > 0 && {
        costhi: item.costhi ?? { y: parseFloat(costhi.toFixed(3)), roof: false },
        inputTokensPerDollarH: item.inputTokensPerDollarH ?? {
          y: inputTokensPerHour / specs.costh,
          roof: false,
        },
      }),
      ...(specs.costr > 0 && {
        costri: item.costri ?? { y: parseFloat(costri.toFixed(3)), roof: false },
        inputTokensPerDollarR: item.inputTokensPerDollarR ?? {
          y: inputTokensPerHour / specs.costr,
          roof: false,
        },
      }),
    };
  });
}
