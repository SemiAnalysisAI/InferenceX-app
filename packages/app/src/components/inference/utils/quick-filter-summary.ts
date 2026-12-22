import type { QuickFilters } from '../types';
import { FRAMEWORK_FAMILIES, vendorFilterLabel } from './quickFilters';
import { topologyLabel } from './topology-filter';

const LABELS = {
  en: {
    vendors: 'Vendor',
    frameworks: 'Framework',
    deployment: 'Deployment',
    spec: 'Spec Decoding',
    power: 'Measured Power',
    topologies: 'Topology',
    'single-node': 'Single-node',
    'multi-node': 'Multi-node',
    disagg: 'Disaggregated',
    certified: 'Validated',
    legacy: 'Historical',
    mtp: 'MTP',
    stp: 'STP',
  },
  zh: {
    vendors: '厂商',
    frameworks: '框架',
    deployment: '部署模式',
    spec: '投机解码',
    power: '实测功耗',
    topologies: '拓扑',
    'single-node': '单节点',
    'multi-node': '多节点聚合',
    disagg: '分离式',
    certified: '已验证',
    legacy: '历史测量',
    mtp: 'MTP',
    stp: 'STP',
  },
} as const;

export function quickFilterSummary(filters: QuickFilters, locale: 'en' | 'zh', agentic = false) {
  const labels = LABELS[locale];
  return (Object.keys(filters) as (keyof QuickFilters)[]).flatMap((category) => {
    if (agentic && category === 'spec') return [];
    return (filters[category] ?? []).map((value) => ({
      category,
      value,
      categoryLabel: labels[category],
      label:
        category === 'topologies'
          ? topologyLabel(value, locale)
          : category === 'vendors'
            ? vendorFilterLabel(value)
            : category === 'frameworks'
              ? (FRAMEWORK_FAMILIES.find((family) => family.key === value)?.label ?? value)
              : (labels[value as keyof typeof labels] ?? value),
    }));
  });
}
