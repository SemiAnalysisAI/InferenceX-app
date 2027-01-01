import type { ChipCounts } from '@/lib/benchmarks/chip-basis';
import { KNOWN_CONFIG_ISSUES, pointMatchesIssue } from '@/lib/benchmarks/known-issues';
import { SN50_PREVIEW_STRINGS } from '@/lib/benchmarks/official-preview';
import { hardwareKeyMatchesBase } from '@/lib/catalog/constants';
import { chipLabel, mixedPoolHardware } from '@/lib/catalog/pool-specs';
import type { Locale } from '@/lib/i18n/i18n';
import type { Curve } from './benchmark-data';
import { bracket } from './benchmark-scale';

// Both surfaces carry the run identity. The dashboard has the complete measurement.
interface Result extends Pick<Curve, 'source' | 'hwKey' | 'name' | 'precision' | 'preview'> {
  points: readonly (ChipCounts & { x: number; y: number; run_url?: string })[];
}

interface Warning {
  text: string;
  href?: string;
  ref?: string;
}

export function isNonstandardPreview(row: Result) {
  // Mixed deployments are listed under the decode chip, including SN50.
  return row.source === 'official' && row.preview && hardwareKeyMatchesBase(row.hwKey, 'sn50');
}

/** Retain accuracy and deployment notes for displayed results, including in CSV exports. */
export function benchmarkWarnings(
  rows: readonly Result[],
  model: string,
  locale: Locale,
  speed?: number,
): Warning[] {
  const warnings: Warning[] = [];
  if (rows.some(isNonstandardPreview)) {
    warnings.push({ text: SN50_PREVIEW_STRINGS[locale].description });
  }
  for (const issue of KNOWN_CONFIG_ISSUES) {
    if (model !== issue.model) continue;
    const affected = rows.find(
      ({ source, hwKey, precision, points }) =>
        source === 'official' &&
        hwKey === issue.hwKey &&
        points.some(({ run_url }) => pointMatchesIssue(issue, { hwKey, precision, run_url })),
    );
    if (!affected) continue;
    warnings.push({
      text:
        locale === 'zh'
          ? `已有报告指出，${affected.name} 的这组测试结果可能存在准确性问题。`
          : `An accuracy issue was reported for this ${affected.name} configuration.`,
      href: issue.url,
      ref: issue.issueRef,
    });
  }
  // During a gap the plot can retain the previous curves without a current reading.
  // A stitched curve can change its prefill chip, so check only the displayed bracket.
  if (speed === undefined) return warnings;
  const notes = new Set<string>();
  for (const { points } of rows) {
    if (points.length === 0 || speed < points[0].x || speed > points.at(-1)!.x) continue;
    for (const point of bracket(points, speed)) {
      const pools = mixedPoolHardware(point);
      if (!pools) continue;
      const prefill = chipLabel(pools.prefillHw);
      const decode = chipLabel(pools.decodeHw);
      notes.add(
        locale === 'zh'
          ? `其中一组测试由 ${prefill} 负责预填充，${decode} 负责解码。`
          : `Results include a run with ${prefill} for prefill and ${decode} for decoding.`,
      );
    }
  }
  for (const text of notes) warnings.push({ text });
  return warnings;
}
