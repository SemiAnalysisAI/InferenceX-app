import { chipConfigKey } from './deployment';
import { figures } from './format';
import type { VideoPoint } from './metrics';
import { qualifies } from './points';

/** How far one configuration's median time per clip moved across its published runs. */
export interface Repeatability {
  /** Runs of the same workload, hardware, deployment and engine revision, this one included. */
  runs: number;
  /** Execution day of the earliest of them. */
  since: string | null;
  min: number;
  max: number;
  /** Runs of the configuration on another engine revision, which never join the range. */
  otherRevisions: number;
}

/**
 * Null for a point outside `published` or the dashboard's admission rule, such as an unofficial
 * run: nothing published repeats it. A run whose engine revision was not recorded pools with no
 * other run.
 */
export function repeatability(
  point: VideoPoint,
  published: readonly VideoPoint[],
): Repeatability | null {
  const config = chipConfigKey(point);
  const same = published.filter(
    (p) => qualifies(p) && p.workloadKey === point.workloadKey && chipConfigKey(p) === config,
  );
  const medians = same.flatMap((p) =>
    p.p50 !== null && (p.id === point.id || (p.runtime !== '' && p.runtime === point.runtime))
      ? [{ p50: p.p50, day: p.observedAt?.slice(0, 10) }]
      : [],
  );
  if (!same.some((p) => p.id === point.id) || medians.length === 0) return null;
  const days = medians.flatMap(({ day }) => day ?? []).toSorted();
  return {
    runs: medians.length,
    since: days[0] ?? null,
    min: Math.min(...medians.map(({ p50 }) => p50)),
    max: Math.max(...medians.map(({ p50 }) => p50)),
    otherRevisions: same.length - medians.length,
  };
}

const STRINGS = {
  en: {
    runs: (count: number, since: string | null) =>
      since ? `${count} runs since ${since}` : `${count} runs`,
    range: (min: string, max: string, percent: string) => `${min}–${max} s (${percent}%)`,
    single: '1 run',
    unmeasured: 'repeatability not measured',
    otherRuntime: 'On another Runtime',
    apart: (count: number) => `${count} ${count === 1 ? 'run' : 'runs'}, kept apart`,
  },
  zh: {
    runs: (count: number, since: string | null) =>
      since ? `${since} 起共 ${count} 次运行` : `共 ${count} 次运行`,
    range: (min: string, max: string, percent: string) => `${min}–${max} s（${percent}%）`,
    single: '1 次运行',
    unmeasured: '未测量可重复性',
    otherRuntime: '其他 Runtime',
    apart: (count: number) => `${count} 次运行，单独统计`,
  },
};

/**
 * The run count against the range of the median, the range's width as a share of its low end; a
 * single run says it was not measured. Runs on another Runtime follow on their own row.
 */
export function repeatabilityRows(
  { runs, since, min, max, otherRevisions }: Repeatability,
  locale: 'en' | 'zh',
): { label: string; value: string }[] {
  const s = STRINGS[locale];
  return [
    runs > 1
      ? {
          label: s.runs(runs, since),
          value: s.range(figures(min), figures(max), (((max - min) / min) * 100).toFixed(1)),
        }
      : { label: s.single, value: s.unmeasured },
    ...(otherRevisions > 0 ? [{ label: s.otherRuntime, value: s.apart(otherRevisions) }] : []),
  ];
}
