'use client';

import { useEffect, useMemo, useState } from 'react';

import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { track } from '@/lib/analytics/analytics';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';

import { UbenchxHub } from '../../UbenchxHub';
import styles from '../../ubenchx.module.css';
import { trainium3SeriesColor } from '../../trainium3/palette';
import { Trn3Footer } from '../../trainium3/Trn3Footer';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import {
  DIE_SHARING_GROUPS_PROVENANCE,
  DIE_SHARING_GROUPS_RESULT,
  DIE_SHARING_LAYOUT,
} from './result';
import {
  DIE_SHARING_GROUPS,
  dieGrids,
  dieGroupSummaries,
  dieSharingCsvTable,
  type DieGrid,
  type DieSharingGroup,
  type DieSubsystem,
} from './view-model';

const TEST = 'die-sharing-groups';
const ID = 'huawei-die-sharing-groups';

const EN = {
  aria: 'Ascend 950PR die sharing groups: the subsystems of the two AI dies by sharing group, with their Cube and Vector cores',
  title: 'Ascend 950PR die sharing groups',
  subtitle: 'Two AI dies · 18 subsystems per die · one Cube and two Vector cores per subsystem',
  legend: 'Sharing group',
  groupAria: (group: string, subsystems: string) =>
    `Highlight sharing group ${group}: subsystems ${subsystems}`,
  die: (die: number) => `AI die ${die}`,
  observed: (cube: number, vector: number) => `${cube} Cube / ${vector} Vector observed`,
  cell: (subsystem: number, group: string) => `S${subsystem} / ${group}`,
  cube: (id: number) => `C${id}`,
  vector: (id: number) => `V${id}`,
  unobserved: 'Unobserved',
  cpu: 'AI CPU cluster',
  key: 'S subsystem · C Cube · V Vector · dashed: one observed subsystem · positions schematic',
  cardTitle: (subsystem: number, die: number) => `Subsystem S${subsystem} · AI die ${die}`,
  cardGroup: 'Sharing group',
  cardCube: 'Cube core',
  cardVectors: 'Vector cores',
  cardUnobserved: 'Not observed on this SKU',
  cardDashed: 'The only observed subsystem of its group on this die.',
  cellAria: (
    subsystem: number,
    die: number,
    group: string,
    cores: { cube: number; vectors: [number, number] } | null,
  ) =>
    cores
      ? `Subsystem S${subsystem} of AI die ${die}, sharing group ${group}: Cube core C${cores.cube}, Vector cores V${cores.vectors[0]} and V${cores.vectors[1]}`
      : `Subsystem S${subsystem} of AI die ${die}, sharing group ${group}: not observed`,
  /** How the values were obtained, by the provenance the data file states. */
  provenance: {
    measured: undefined,
    transcribed: 'As printed in the published figure.',
    digitized: 'Read from the marks of the published figure.',
  },
  csvNote: 'Ascend 950PR die sharing groups: positions are schematic, not a floorplan',
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;
type Strings = (typeof STRINGS)[keyof typeof STRINGS];

/** A palette slot per sharing group, so a group keeps its colour on both dies. */
const SLOT = Object.fromEntries(DIE_SHARING_GROUPS.map((group, index) => [group, index])) as Record<
  DieSharingGroup,
  number
>;

/** Dark or white text for a label on a palette colour, by the colour's luminance. */
function labelColor(hex: string): string {
  const [red, green, blue] = [1, 3, 5]
    .map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.3 ? '#131416' : '#ffffff';
}

interface CellRef {
  die: number;
  subsystem: number;
}

const sameCell = (a: CellRef | null, b: CellRef | null) =>
  a !== null && b !== null && a.die === b.die && a.subsystem === b.subsystem;

/** The block of cells a sharing group covers on a die, as CSS grid lines. */
function groupBlocks(grid: DieGrid) {
  const blocks = new Map<
    DieSharingGroup,
    { rows: [number, number]; columns: [number, number]; dashed: boolean }
  >();
  for (const cell of grid.cells.flat()) {
    if (cell.kind !== 'subsystem') continue;
    const block = blocks.get(cell.group);
    if (block) {
      block.rows = [Math.min(block.rows[0], cell.row), Math.max(block.rows[1], cell.row)];
      block.columns = [
        Math.min(block.columns[0], cell.column),
        Math.max(block.columns[1], cell.column),
      ];
    } else {
      blocks.set(cell.group, {
        rows: [cell.row, cell.row],
        columns: [cell.column, cell.column],
        dashed: cell.dashed,
      });
    }
  }
  return [...blocks].map(([group, block]) => ({ group, ...block }));
}

/** The values of a subsystem, shown under its cell while it is hovered, focused or pinned. */
function CellCard({ t, cell, color }: { t: Strings; cell: DieSubsystem; color: string }) {
  return (
    <div
      className="pointer-events-none absolute z-20 w-max max-w-52 -translate-x-1/2 rounded-lg border border-foreground/30 bg-popover p-3 text-sm leading-5 text-popover-foreground"
      style={{
        left: `clamp(6.5rem, ${((cell.column + 0.5) / DIE_SHARING_LAYOUT.columns) * 100}%, calc(100% - 6.5rem))`,
        top: `calc(${((cell.row + 1) / DIE_SHARING_LAYOUT.rows) * 100}% + 2px)`,
      }}
      data-testid={`${ID}-card`}
    >
      <p className="flex items-center gap-1.5 font-semibold">
        <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />
        {t.cardTitle(cell.subsystem, cell.die)}
      </p>
      <dl className="mt-1 grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 tabular-nums">
        <dt className="text-muted-foreground">{t.cardGroup}</dt>
        <dd className="text-right font-medium">{cell.group}</dd>
        {cell.cube !== null && cell.vectors !== null ? (
          <>
            <dt className="text-muted-foreground">{t.cardCube}</dt>
            <dd className="text-right font-medium">{t.cube(cell.cube)}</dd>
            <dt className="text-muted-foreground">{t.cardVectors}</dt>
            <dd className="text-right font-medium">
              {cell.vectors.map((id) => t.vector(id)).join(', ')}
            </dd>
          </>
        ) : (
          <dd className="col-span-2 text-muted-foreground">{t.cardUnobserved}</dd>
        )}
      </dl>
      {cell.dashed && cell.observed && <p className="mt-1 text-muted-foreground">{t.cardDashed}</p>}
    </div>
  );
}

function Die({
  t,
  grid,
  colors,
  highlight,
  active,
  pinned,
  onActive,
  onPin,
}: {
  t: Strings;
  grid: DieGrid;
  colors: Record<DieSharingGroup, string>;
  highlight: DieSharingGroup | null;
  active: CellRef | null;
  pinned: CellRef | null;
  onActive: (cell: CellRef | null) => void;
  onPin: (cell: CellRef) => void;
}) {
  const blocks = useMemo(() => groupBlocks(grid), [grid]);
  const shownRef = active ?? pinned;
  const shown = grid.cells
    .flat()
    .find(
      (cell): cell is DieSubsystem =>
        cell.kind === 'subsystem' &&
        sameCell(shownRef, { die: grid.die, subsystem: cell.subsystem }),
    );
  const dimmed = (group: DieSharingGroup) => highlight !== null && highlight !== group;

  return (
    <section
      className="min-w-0 rounded-lg bg-muted p-2.5 sm:p-4"
      aria-label={`${t.die(grid.die)}: ${t.observed(grid.observed.cube, grid.observed.vector)}`}
      data-testid={`${ID}-die-${grid.die}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 className="text-base font-semibold">{t.die(grid.die)}</h3>
        <p className="text-xs text-muted-foreground">
          {t.observed(grid.observed.cube, grid.observed.vector)}
        </p>
      </div>
      <div
        className="relative mt-3 grid gap-2 sm:gap-2.5"
        style={{
          gridTemplateColumns: `repeat(${DIE_SHARING_LAYOUT.columns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${DIE_SHARING_LAYOUT.rows}, minmax(0, 1fr))`,
        }}
      >
        {grid.cells.flat().map((cell) => {
          const place = { gridRow: cell.row + 1, gridColumn: cell.column + 1 };
          if (cell.kind === 'cpu')
            return (
              <div
                key={`cpu-${cell.row}-${cell.column}`}
                className={cn(
                  'flex min-h-16 items-center justify-center rounded-sm border border-border bg-muted/50 px-1 text-center text-2xs leading-tight text-muted-foreground transition-opacity sm:min-h-20 sm:text-xs',
                  highlight !== null && 'opacity-35',
                )}
                style={place}
                data-testid={`${ID}-cpu`}
              >
                {t.cpu}
              </div>
            );
          const color = colors[cell.group];
          const ref = { die: cell.die, subsystem: cell.subsystem };
          return (
            <button
              key={`s-${cell.subsystem}`}
              type="button"
              className={cn(
                'flex min-h-16 min-w-0 cursor-pointer flex-col overflow-hidden rounded-sm border bg-card text-center outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring sm:min-h-20',
                dimmed(cell.group) && 'opacity-35',
                sameCell(pinned, ref) && 'ring-2 ring-primary',
              )}
              style={{ ...place, borderColor: color }}
              aria-label={t.cellAria(
                cell.subsystem,
                cell.die,
                cell.group,
                cell.cube !== null && cell.vectors !== null
                  ? { cube: cell.cube, vectors: cell.vectors }
                  : null,
              )}
              aria-pressed={sameCell(pinned, ref)}
              data-testid={`${ID}-cell`}
              data-die={cell.die}
              data-subsystem={cell.subsystem}
              data-group={cell.group}
              data-observed={cell.observed}
              onPointerEnter={() => onActive(ref)}
              onPointerLeave={() => onActive(null)}
              onFocus={() => onActive(ref)}
              onBlur={() => onActive(null)}
              onClick={() => onPin(ref)}
            >
              {/* Sizes marked `!` hold in the PNG export, which sets every span to 14 px. */}
              <span
                className="block px-0.5 py-0.5 text-2xs! leading-4 font-semibold sm:text-xs!"
                style={{ background: color, color: labelColor(color) }}
              >
                {t.cell(cell.subsystem, cell.group)}
              </span>
              {cell.cube !== null && cell.vectors !== null ? (
                <span className="flex flex-1 flex-col items-stretch justify-center gap-0.5 px-0.5 py-1 tabular-nums">
                  <span className="text-xs! leading-4 font-semibold sm:text-sm!">
                    {t.cube(cell.cube)}
                  </span>
                  <span className="flex justify-around leading-4 text-muted-foreground">
                    {cell.vectors.map((id) => (
                      <span key={id} className="text-2xs! sm:text-xs!">
                        {t.vector(id)}
                      </span>
                    ))}
                  </span>
                </span>
              ) : (
                <span className="flex flex-1 items-center justify-center bg-muted/50 px-1.5 text-3xs! leading-tight text-muted-foreground sm:text-xs!">
                  {t.unobserved}
                </span>
              )}
            </button>
          );
        })}
        {/* The outline of each group lies in the gaps round its cells. */}
        {blocks.map((block) => (
          <div
            key={block.group}
            className={cn(
              'pointer-events-none -m-1 rounded-md border-2 transition-opacity sm:-m-[5px]',
              block.dashed && 'border-dashed',
              dimmed(block.group) && 'opacity-35',
            )}
            style={{
              gridRow: `${block.rows[0] + 1} / ${block.rows[1] + 2}`,
              gridColumn: `${block.columns[0] + 1} / ${block.columns[1] + 2}`,
              borderColor: block.dashed ? 'var(--muted-foreground)' : colors[block.group],
            }}
            aria-hidden="true"
            data-testid={`${ID}-outline`}
            data-group={block.group}
            data-dashed={block.dashed}
          />
        ))}
        {shown && <CellCard t={t} cell={shown} color={colors[shown.group]} />}
      </div>
    </section>
  );
}

export function DieSharingGroupsContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const grids = useMemo(() => dieGrids(DIE_SHARING_GROUPS_RESULT, DIE_SHARING_LAYOUT), []);
  const groups = useMemo(() => dieGroupSummaries(DIE_SHARING_GROUPS_RESULT), []);
  const colors = useMemo(
    () =>
      Object.fromEntries(
        DIE_SHARING_GROUPS.map((group) => [group, trainium3SeriesColor(SLOT[group], theme)]),
      ) as Record<DieSharingGroup, string>,
    [theme],
  );

  // A group is highlighted while its legend button is hovered or focused, and stays so once
  // the button is pressed; a cell's values show while it is hovered or focused, and stay once
  // the cell is pressed.
  const [hoveredGroup, setHoveredGroup] = useState<DieSharingGroup | null>(null);
  const [pinnedGroup, setPinnedGroup] = useState<DieSharingGroup | null>(null);
  const [activeCell, setActiveCell] = useState<CellRef | null>(null);
  const [pinnedCell, setPinnedCell] = useState<CellRef | null>(null);
  const highlight = hoveredGroup ?? pinnedGroup;

  const pinned = pinnedGroup !== null || pinnedCell !== null;
  useEffect(() => {
    if (!pinned) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setPinnedGroup(null);
      setHoveredGroup(null);
      setPinnedCell(null);
      setActiveCell(null);
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [pinned]);

  const csv = () => {
    const table = dieSharingCsvTable(DIE_SHARING_GROUPS_RESULT);
    const provenance: string | undefined = t.provenance[DIE_SHARING_GROUPS_PROVENANCE.kind];
    exportToCsv(`InferenceX_${ID}`, table.headers, table.rows, [
      t.csvNote,
      ...(provenance ? [provenance] : []),
      ...DIE_SHARING_GROUPS_RESULT.metadata.sources.map((source) => source.url),
    ]);
    track('ubenchx_csv_exported', { test: TEST });
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub hardware="huawei" current={TEST} />

      <section className={styles.result}>
        <figure className="relative min-w-0" data-testid={`${ID}-figure`}>
          <Card className="relative">
            <ChartButtons
              chartId={ID}
              analyticsPrefix="ubenchx"
              hideZoomReset
              hidePngAspectRatio
              onExportCsv={csv}
              exportFileName={`InferenceX_${ID}`}
              className="md:absolute md:z-10 md:mb-0"
            />
            <div id={ID} data-export-width="live" className="min-w-0">
              <figcaption className="md:pr-24">
                <Heading as="h2" level="card">
                  {t.title}
                  <HeadingQualifier>{t.subtitle}</HeadingQualifier>
                </Heading>
              </figcaption>

              <div className="mt-4 min-w-0 space-y-4">
                <div
                  className="flex flex-wrap items-center gap-2 [&_button]:min-h-11 md:[&_button]:min-h-8"
                  role="group"
                  aria-label={t.legend}
                  data-testid={`${ID}-legend`}
                >
                  <span className="mr-1 text-xs! font-semibold" aria-hidden="true">
                    {t.legend}
                  </span>
                  {groups.map(({ group, subsystems }) => (
                    <button
                      key={group}
                      type="button"
                      className={cn(
                        'flex cursor-pointer items-center gap-1.5 rounded-sm border border-border px-2 py-1 text-xs font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                        pinnedGroup === group && 'border-foreground bg-muted',
                      )}
                      aria-label={t.groupAria(group, subsystems.join(', '))}
                      aria-pressed={pinnedGroup === group}
                      data-testid={`${ID}-group-${group}`}
                      onPointerEnter={() => setHoveredGroup(group)}
                      onPointerLeave={() => setHoveredGroup(null)}
                      onFocus={() => setHoveredGroup(group)}
                      onBlur={() => setHoveredGroup(null)}
                      onClick={() => {
                        const next = pinnedGroup === group ? null : group;
                        setPinnedGroup(next);
                        track('ubenchx_die_group_highlighted', {
                          test: TEST,
                          group: next ?? 'none',
                        });
                      }}
                    >
                      <span
                        className="size-3 shrink-0 rounded-[2px]"
                        style={{ background: colors[group] }}
                        aria-hidden="true"
                      />
                      {group}
                    </button>
                  ))}
                </div>

                <div
                  className="grid min-w-0 gap-4 lg:grid-cols-2"
                  data-testid={`${ID}-dies`}
                  data-highlight={highlight ?? 'none'}
                >
                  {grids.map((grid) => (
                    <Die
                      key={grid.die}
                      t={t}
                      grid={grid}
                      colors={colors}
                      highlight={highlight}
                      active={activeCell}
                      pinned={pinnedCell}
                      onActive={setActiveCell}
                      onPin={(cell) => {
                        const next = sameCell(pinnedCell, cell) ? null : cell;
                        setPinnedCell(next);
                        if (next)
                          track('ubenchx_die_cell_pinned', {
                            test: TEST,
                            die: cell.die,
                            subsystem: cell.subsystem,
                          });
                      }}
                    />
                  ))}
                </div>

                <p className="text-xs leading-4 text-muted-foreground" data-testid={`${ID}-key`}>
                  {t.key}
                </p>
              </div>

              <Trn3Footer result={DIE_SHARING_GROUPS_RESULT} set="huawei" />
              <div className="max-h-0 overflow-hidden" aria-hidden="true">
                <div id={`${ID}-export`} className="p-4" />
              </div>
            </div>
          </Card>
        </figure>
      </section>
    </div>
  );
}
