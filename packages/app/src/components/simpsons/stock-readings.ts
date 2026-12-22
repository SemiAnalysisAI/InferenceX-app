import { METRIC_REGISTRY } from '@/components/inference/metric-registry';
import { formatHoverValue } from '@/components/inference/utils/tooltipUtils';

/** The plotted axis is not necessarily the field a gag reads. */
export const unitInTitle = (title: string) =>
  /[(（](?<unit>[^()（）]+)[)）]\s*$/u.exec(title)?.groups?.unit ?? '';
export const outputUnit = unitInTitle(METRIC_REGISTRY.outputTputPerGpu.label);
export const costTitle = (zh: boolean) =>
  zh ? METRIC_REGISTRY.costh.titleZh : METRIC_REGISTRY.costh.title;
// Keep the tooltip's value and unit in the same order, in both languages.
export const costReading = (n: number) => `${formatHoverValue(n)} $`;
export const countReading = (n: number, zh: boolean) =>
  n.toLocaleString(zh ? 'zh-CN' : 'en-US', { maximumFractionDigits: 12 });
export const ttftReading = (seconds: number) => `${formatHoverValue(seconds)} s`;
