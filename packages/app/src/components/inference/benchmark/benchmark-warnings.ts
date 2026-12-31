import { KNOWN_CONFIG_ISSUES, pointMatchesIssue } from '@/lib/benchmarks/known-issues';
import { SN50_PREVIEW_STRINGS } from '@/lib/benchmarks/official-preview';
import { hardwareKeyMatchesBase } from '@/lib/catalog/constants';
import type { Locale } from '@/lib/i18n/i18n';
import type { Curve } from './benchmark-data';

// Both surfaces carry the run identity. The dashboard has the complete measurement.
interface Result extends Pick<Curve, 'source' | 'hwKey' | 'name' | 'precision' | 'preview'> {
  points: readonly { x: number; y: number; run_url?: string }[];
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

/** Retain accuracy caveats for the displayed configurations, including in CSV exports. */
export function benchmarkWarnings(
  rows: readonly Result[],
  model: string,
  locale: Locale,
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
  return warnings;
}
