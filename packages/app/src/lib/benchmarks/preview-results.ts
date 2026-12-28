import { hardwareKeyMatchesAnyBase } from '@/lib/catalog/constants';
import { Model } from '@/lib/catalog/data-mappings';

export const PREVIEW_SERIES = [
  { id: 'jalapeno-official-preview', baseGpuKeys: ['jalapeno'] },
  { id: 'vera-rubin-official-preview', baseGpuKeys: ['vr200'] },
  { id: 'tpuv7-official-preview', baseGpuKeys: ['tpuv7'] },
  { id: 'trainium3-official-preview', baseGpuKeys: ['trn3'] },
  { id: 'ascend950pr-official-preview', baseGpuKeys: ['ascend950pr'] },
  { id: 'sn50-official-non-standard-preview', baseGpuKeys: ['sn50'] },
  { id: 'gpt-ada-mi355x-official-preview', baseGpuKeys: ['mi355x_gpt-ada'] },
  { id: 'gpt-ada-gb300-official-preview', baseGpuKeys: ['gb300_dynamo-gpt-ada'] },
  // Every MiniMax M4 result is a preview, whatever the hardware or engine.
  {
    id: 'minimax-m4-official-preview',
    baseGpuKeys: [],
    models: [Model.MiniMax_M4, 'minimaxm4'],
  },
] as const;

export interface PreviewSeriesConfig {
  baseGpuKeys: readonly string[];
  models?: readonly string[];
}

export interface PreviewPoint {
  hwKey: unknown;
  model?: string;
  benchmark_type?: string;
  precision?: string;
  run_url?: string | null;
}

// InferenceX #5732 published just this AgentX series.
export function isPublishedSeries(point: PreviewPoint): boolean {
  return (
    point.hwKey === 'vr200_dynamo-sglang' &&
    point.model === Model.Qwen3_8_Flash_Next &&
    point.benchmark_type === 'agentic_traces' &&
    point.precision === 'fp4'
  );
}

// Older vendor submissions can have no URL. Only a public run retires a point's notice.
export function isPublishedPoint(point: PreviewPoint): boolean {
  return (
    isPublishedSeries(point) &&
    point.run_url?.startsWith('https://github.com/SemiAnalysisAI/InferenceX/actions/runs/') === true
  );
}

export function matchesPreviewSeries(point: PreviewPoint, config: PreviewSeriesConfig): boolean {
  if (config.models?.includes(String(point.model))) return true;
  return hardwareKeyMatchesAnyBase(String(point.hwKey), config.baseGpuKeys);
}

export function isPreviewResult(point: PreviewPoint): boolean {
  if (isPublishedPoint(point)) return false;
  return PREVIEW_SERIES.some((config) => matchesPreviewSeries(point, config));
}
