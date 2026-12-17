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
  ['SPEED-Bench coding', 'SB'],
  ['SPEED-Bench 编程题路由', 'SB'],
  ['Kimi K3.1 Pro', 'K3.1'],
  ['DeepSeek V4 Pro', 'DSV4'],
]);

function normalize(value: string) {
  return value.trim().replaceAll(/\s+/gu, ' ');
}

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
  // Use a smaller type size for comparisons with many dimensions.
  const abbreviate = varying.length > 3 || varying.includes('model');
  const dense = abbreviate || (varying.length === 3 && rows.some((row) => row.pool));
  const pools = [
    ...new Set(rows.map((row) => row.pool).filter((pool): pool is string => Boolean(pool))),
  ].toSorted();
  const abbreviations = new Set<string>();
  const variantFields = varying.filter((key) =>
    ['routing', 'experts', 'topk', 'width'].includes(key),
  );
  const variants = new Map<string, string>();
  const compact = rows.map(({ dimensions, pool, mark = '' }, index) => {
    const system = varying.includes('system') ? dimensions.system : undefined;
    const poolKey =
      pool && system
        ? collectiveXSystemLabel(pool, locale, String(pools.indexOf(pool) + 1))
        : undefined;
    if (poolKey) abbreviations.add(`${poolKey} = ${system}`);
    const parts = varying.map((key) => {
      const value = dimensions[key];
      if (!value || !abbreviate || (key !== 'routing' && key !== 'model')) return value;
      const short = shortNames.get(value);
      if (short) abbreviations.add(`${short} = ${value}`);
      return short ?? value;
    });
    const label = normalize(parts.filter(Boolean).join(dense ? ' ' : ' · '));
    // The sidebar can fit a short key even when the recorded routing and
    // shape do not fit. Keep their expansion in the caption, before hiding rows.
    const shape = variantFields
      .map((key) => dimensions[key])
      .filter(Boolean)
      .join(' · ');
    let variant = '';
    if (shape) {
      variant = variants.get(shape) ?? `R${variants.size + 1}`;
      variants.set(shape, variant);
      abbreviations.add(`${variant} = ${shape}`);
    }
    if (rows.length === 1) return { label, fallback: label, short: label };
    const number = `#${index + 1}`;
    const fallback =
      variant || poolKey
        ? [
            ...varying.map((key, i) => {
              if (variantFields.includes(key)) return undefined;
              return key === 'system' && poolKey ? poolKey : parts[i];
            }),
            variant,
          ]
            .filter(Boolean)
            .join(' ')
        : `${dimensions[anchor]} ${number}`;
    const short = [poolKey, variant].filter(Boolean).join(' ') || number;
    return { label, fallback: normalize(fallback), short: short + mark };
  });

  // A row can resize independently of its neighbours. Reserve literal labels
  // first, then allocate every alternative in the same whitespace-normalized
  // namespace, including suffixes that may themselves occur in recorded data.
  const owners = new Map<string, number>();
  for (const [i, { label }] of compact.entries()) owners.set(label, owners.has(label) ? -1 : i);
  const fullOwners = new Map<string, number>();
  for (const [i, row] of rows.entries()) {
    const name = normalize(row.full);
    fullOwners.set(name, fullOwners.has(name) ? -1 : i);
  }
  const unique = (value: string, i: number, reserved = owners) => {
    let name = value;
    let suffix = i + 1;
    while (!name || (reserved.has(name) && reserved.get(name) !== i)) {
      name = normalize(`${value} #${suffix++}`);
    }
    reserved.set(name, i);
    return name;
  };
  const labels = compact.map(({ label }, i) => unique(label, i));
  const items = rows.map(({ id, full, topology }, i) => {
    const fallback = unique(compact[i].fallback, i);
    const short = unique(compact[i].short, i);
    full = unique(normalize(full), i, fullOwners);
    for (const key of [fallback, short]) {
      const number = key.match(/#\d+(?= †|$)/u)?.[0];
      if (number) abbreviations.add(`${number} = ${labels[i]}`);
    }
    return {
      name: id,
      label: labels[i],
      accessibleLabel: full,
      title: topology ? `${full} · ${topology}` : full,
      oneLine: { dense, fallback, id: short },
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
