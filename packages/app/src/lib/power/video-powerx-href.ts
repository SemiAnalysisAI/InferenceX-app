// A leaf: /vgx links here, so it must not reach the PowerX video transforms in `video-powerx`.
import type { ResultCell } from '@/components/video-benchmark/results';
import { resultsPointKey } from '@/components/video-benchmark/results-chart';
import { Scenario } from '@/lib/catalog/data-mappings';
import { localePath, type Locale } from '@/lib/i18n/i18n';

/**
 * /pwx Over Time for one /vgx deployment: its model, workload and precision in the video
 * scenario, with the deployment preselected. Engines /vgx does not chart for the GPU fall back
 * to PowerX's first deployment, as an unknown `i_vpoint` does.
 */
export function powerXVideoHref(cell: ResultCell, workload: string | null, locale: Locale) {
  const params = new URLSearchParams({
    g_model: cell.point.model,
    i_seq: Scenario.VideoClip,
    ...(workload ? { i_vwork: workload } : {}),
    i_prec: cell.metadata.precision,
    i_metric: 'y_measuredPowerTimeline',
    i_vpoint: resultsPointKey(cell),
  });
  return `${localePath('/pwx', locale)}?${params}`;
}
