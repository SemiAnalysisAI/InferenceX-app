'use client';

import { useMemo } from 'react';

import {
  useInferenceActions,
  useInferenceDisplay,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import { metricCostTier, isMetricKey } from '@/components/inference/metric-registry';
import { InfoHelp } from '@/components/ui/option-info';
import { CaptionField } from '@/components/ui/result-context';
import { SegmentedToggle, type SegmentedToggleOption } from '@/components/ui/segmented-toggle';
import { track } from '@/lib/analytics/analytics';
import type { MemoryBasis } from '@/lib/benchmarks/memory-basis';
import { Scenario } from '@/lib/catalog/data-mappings';
import type { Locale } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

const STRINGS = {
  en: {
    label: 'Host Memory',
    provisioned: 'Provisioned',
    'by-use': 'By Use',
    tooltip:
      'Provisioned prices every point at the SKU’s published owning TCO, which includes all of the server’s host DRAM. By Use credits back the host DRAM a point did not use and adds the NVMe it did, at hyperscaler capital cost per GB-hour from the SemiAnalysis AI Cloud TCO Model. Use is 16 GB of DRAM per GPU for server processes plus the KV offload pools the recipe declares. Points without declared pools, and hardware without a modeled host DRAM figure, are left out.',
  },
  zh: {
    label: '主机内存',
    provisioned: '按配置',
    'by-use': '按使用',
    tooltip:
      '“按配置”以该 SKU 公布的自有 TCO 计价，其中包含服务器全部主机 DRAM。“按使用”退回该点未使用的主机 DRAM 成本，并计入其使用的 NVMe，单价取 SemiAnalysis AI Cloud TCO 模型中超大规模云厂商每 GB·小时的资本成本。使用量为每 GPU 16 GB 服务进程 DRAM，加上配方声明的 KV offload 池。未声明 offload 池的点，以及没有主机 DRAM 建模数据的硬件，不会显示。',
  },
} as const;

export const memoryBasisCsvNote = (basis: MemoryBasis, locale: Locale): string =>
  `${STRINGS[locale].label}${locale === 'zh' ? '：' : ': '}${STRINGS[locale][basis]}`;

export function MemoryBasisCaption({ interactive = true }: { interactive?: boolean }) {
  const t = STRINGS[useLocale()];
  const { selectedScenario } = useInferenceFilters();
  const { selectedYAxisMetric, memoryBasis } = useInferenceDisplay();
  const { setMemoryBasis } = useInferenceActions();
  const options = useMemo<SegmentedToggleOption<MemoryBasis>[]>(
    () => [
      { value: 'provisioned', label: t.provisioned, testId: 'memory-basis-provisioned' },
      { value: 'by-use', label: t['by-use'], testId: 'memory-basis-by-use' },
    ],
    [t],
  );
  const metricKey = selectedYAxisMetric.replace(/^y_/u, '');
  if (
    selectedScenario !== Scenario.AgenticTraces ||
    !isMetricKey(metricKey) ||
    metricCostTier(metricKey) !== 'hyperscaler'
  ) {
    return null;
  }

  return (
    <CaptionField
      label={t.label}
      value={t[memoryBasis]}
      testId="result-context-memory-basis"
      control={
        interactive ? (
          <span className="inline-flex items-center gap-0.5">
            <SegmentedToggle
              role="group"
              value={memoryBasis}
              options={options}
              onValueChange={(basis) => {
                setMemoryBasis(basis);
                track('inference_memory_basis_changed', { basis });
              }}
              ariaLabel={t.label}
              testId="memory-basis-toggle"
              className="w-fit self-start"
            />
            <InfoHelp
              label={t.label}
              value="memory-basis"
              analyticsEvent="selector_help_opened"
              align="start"
            >
              {t.tooltip}
            </InfoHelp>
          </span>
        ) : undefined
      }
    />
  );
}
