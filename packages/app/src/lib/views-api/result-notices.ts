import {
  KNOWN_CONFIG_ISSUES,
  matchKnownConfigIssues,
  pointMatchesIssue,
  type KnownConfigIssue,
} from '@/lib/benchmarks/known-issues';
import { OFFICIAL_PREVIEW_SERIES } from '@/lib/benchmarks/official-preview';
import { matchesPreviewSeries } from '@/lib/benchmarks/preview-results';

import type { InferenceSeriesEntry, InferenceSeriesPoint } from './series';

interface NoticeScope {
  /** `official`, a comparison entry, or an unofficial run URL: the CSV `source` column. */
  readonly source: string;
  readonly series: readonly InferenceSeriesEntry[];
}

const issuePoint = (entry: InferenceSeriesEntry, point: InferenceSeriesPoint) => ({
  hwKey: entry.hwKey,
  precision: point.precision,
  run_url: point.runId === undefined ? undefined : `/runs/${point.runId}`,
});

/** The known issues the chart annotates for the returned points, with those points. */
export function knownIssueNotices(
  model: string,
  scopes: readonly NoticeScope[],
): (Omit<KnownConfigIssue, 'model'> & { points: unknown[] })[] {
  if (!KNOWN_CONFIG_ISSUES.some((issue) => issue.model === model)) return [];
  const refs = scopes.flatMap(({ source, series }) =>
    series.flatMap((entry) =>
      entry.points.map((point) => ({
        match: issuePoint(entry, point),
        ref: {
          source,
          id: point.id,
          hwKey: entry.hwKey,
          precision: point.precision,
          ...(entry.powerRole ? { powerRole: entry.powerRole } : {}),
          concurrency: point.concurrency,
          date: point.date,
          runId: point.runId ?? null,
          x: point.x,
          y: point.y,
        },
      })),
    ),
  );
  return matchKnownConfigIssues(
    model,
    refs.map(({ match }) => match),
  ).map(({ model: _model, ...issue }) => ({
    ...issue,
    points: refs
      .filter(({ match }) => pointMatchesIssue({ ...issue, model: _model }, match))
      .map(({ ref }) => ref),
  }));
}

/** The official preview notices that apply to the returned official and comparison series. */
export function previewNotices(model: string, scopes: readonly NoticeScope[]) {
  const hwKeys = [
    ...new Set(
      scopes.flatMap(({ series }) =>
        series.filter((entry) => entry.preview).map((entry) => entry.hwKey),
      ),
    ),
  ];
  return OFFICIAL_PREVIEW_SERIES.flatMap((config) => {
    const matched = hwKeys.filter((hwKey) => matchesPreviewSeries({ hwKey, model }, config));
    if (matched.length === 0) return [];
    const { en, zh } = config.strings;
    return [
      {
        id: config.id,
        hwKeys: matched,
        title: en.title,
        titleZh: zh.title,
        description: en.description,
        descriptionZh: zh.description,
      },
    ];
  });
}
