import { getModelSortIndex } from '@/lib/catalog/constants';
import type { Locale } from '@/lib/i18n/i18n';

import {
  collectiveXBackendLabel,
  collectiveXCandidateMark,
  collectiveXSeriesDimensions,
  collectiveXSkuLabel,
  collectiveXSystemLabel,
  collectiveXTopologyLabel,
  normalizeCollectiveXSku,
  type CollectiveXRangeBand,
} from './data';
import type { CollectiveXRunSeries } from './types';

export function compareHardware(a: string, b: string) {
  const left = normalizeCollectiveXSku(a);
  const right = normalizeCollectiveXSku(b);
  return getModelSortIndex(left) - getModelSortIndex(right) || left.localeCompare(right);
}

interface LegendRow {
  id: string;
  dimensions: Record<string, string | undefined>;
  full: string;
  topology?: string;
  mark?: string;
  pool?: string;
}

const shortNames = new Map([
  ['Low-latency', 'LL'],
  ['SPEED-Bench coding', 'SB'],
  ['SPEED-Bench 编程题路由', 'SB'],
  ['Kimi K3.1 Pro', 'K3.1'],
  ['DeepSeek V4 Pro', 'DSV4'],
]);

/** Compare dimensions independently, including each shape field. Keep an anchor for a singleton. */
export function compactLegend(rows: LegendRow[], anchor: string, locale: Locale) {
  const fields = [...new Set(rows.flatMap((row) => Object.keys(row.dimensions)))];
  const varying = fields.filter((key) =>
    rows.some((row) => row.dimensions[key] !== rows[0].dimensions[key]),
  );
  if (varying.length === 0) varying.push(anchor);
  const shared = fields
    .filter((key) => !varying.includes(key))
    .map((key) => rows[0].dimensions[key]);
  // Use a smaller type size for pool comparisons, but spell out the modes whenever possible.
  const abbreviate = varying.length > 3 || varying.includes('model');
  const dense = abbreviate || (varying.length === 3 && rows.some((row) => row.pool));
  const pools = [
    ...new Set(rows.map((row) => row.pool).filter((pool): pool is string => Boolean(pool))),
  ].toSorted();
  const abbreviations = new Set<string>();
  const counts = new Map<string, number>();
  const labels = rows.map(({ dimensions, pool }) => {
    const label = varying
      .map((key) => {
        const value = dimensions[key];
        if (!value || !abbreviate) return value;
        const short =
          key === 'system' && pool
            ? collectiveXSystemLabel(pool, locale, String(pools.indexOf(pool) + 1))
            : ['mode', 'routing', 'model'].includes(key)
              ? shortNames.get(value)
              : undefined;
        if (short) abbreviations.add(`${short} = ${value}`);
        return short ?? value;
      })
      .filter(Boolean)
      .join(dense ? ' ' : ' · ');
    counts.set(label, (counts.get(label) ?? 0) + 1);
    return label;
  });
  const items = rows.map(({ id, dimensions, full, topology, mark = '' }, i) => {
    const number = `#${i + 1}`;
    const suffix = counts.get(labels[i])! > 1 ? ` ${number}` : '';
    return {
      name: id,
      label: labels[i] + suffix,
      accessibleLabel: full,
      title: topology ? `${full} · ${topology}` : full,
      oneLine: { dense, fallback: `${dimensions[anchor]} ${number}`, id: number + mark },
    };
  });
  return { caption: [...shared, ...abbreviations].filter(Boolean).join(' · '), items };
}

export function collectiveXLegend(
  series: readonly CollectiveXRunSeries[],
  locale: Locale,
  variants: ReadonlySet<string>,
  bands?: readonly CollectiveXRangeBand[],
) {
  const byId = new Map(series.map((s) => [s.series_id, s]));
  // A band represents its contributors as a group. Never infer a library or mode from its winner.
  const contributors =
    bands &&
    new Set(bands.flatMap((band) => band.points.flatMap((p) => p.members.map((m) => m.seriesId))));
  const members = contributors ? series.filter((s) => contributors.has(s.series_id)) : series;
  const sharedMode = members.every((s) => s.mode === members[0].mode);
  const sharedBackend = members.every(
    (s) =>
      s.backend === members[0].backend &&
      collectiveXCandidateMark(s) === collectiveXCandidateMark(members[0]),
  );
  const sharedPhase = members.every((s) => s.phase === members[0].phase);
  const rows = bands
    ? bands
        .map((band) => ({ series: byId.get(band.points[0].members[0].seriesId)!, band }))
        .toSorted(
          (a, b) =>
            compareHardware(a.series.system.sku, b.series.system.sku) ||
            a.band.id.localeCompare(b.band.id),
        )
    : series
        .map((s) => ({ series: s, band: undefined }))
        .toSorted(
          ({ series: a }, { series: b }) =>
            compareHardware(a.system.sku, b.system.sku) ||
            collectiveXBackendLabel(a.backend).localeCompare(collectiveXBackendLabel(b.backend)) ||
            Number(a.mode !== 'normal') - Number(b.mode !== 'normal') ||
            a.series_id.localeCompare(b.series_id),
        );
  return compactLegend(
    rows.map(({ series: s, band }) => {
      const fields = collectiveXSeriesDimensions(s, locale, variants);
      return {
        id: band?.id ?? s.series_id,
        full: band?.label ?? Object.values(fields).join(' · '),
        topology: band ? undefined : collectiveXTopologyLabel(s.system, locale),
        mark: band ? '' : collectiveXCandidateMark(s),
        pool: band ? undefined : s.display_pool,
        dimensions: {
          ...fields,
          system: band ? collectiveXSkuLabel(s.system.sku) : fields.system,
          backend: !band || sharedBackend ? fields.backend : undefined,
          mode: !band || sharedMode ? fields.mode : undefined,
          // The chart heading already names the selected phase.
          phase: sharedPhase ? undefined : fields.phase,
        },
      };
    }),
    bands ? 'system' : 'backend',
    locale,
  );
}
