'use client';

import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';

import { classColor } from './colors';
import { chipLabel, chipShort, coreLabel, launchList, linkEnds } from './labels';
import {
  coreMaskRow,
  crossIndexRow,
  GPSIMD_ROW,
  measureChips,
  measureLink,
  measurePair,
  TOPOLOGY_EXTRAS,
  TOPOLOGY_STRUCTURE,
  topologyLinks,
  type Measurement,
} from './measure';
import type { TopologyStrings } from './strings';
import {
  chipId,
  coreInfo,
  isLinkClass,
  linkCoreMasks,
  linksOfChip,
  linkTouchesCore,
  pairMasks,
  type TopologyClass,
} from './structure';
import {
  formatCount,
  formatCycles,
  formatGbps,
  formatPercent,
  formatTime,
  linkOf,
  selectionKey,
  type Selection,
} from './view-model';

const PANEL = 'trainium3-topology-panel';

function Field({
  label,
  id,
  value,
  notes = [],
}: {
  label: string;
  id?: string;
  /** The measured value or the short answer, set in the stronger weight. */
  value?: ReactNode;
  /** Definitions and provenance, set smaller under the value. */
  notes?: readonly (string | false | null | undefined)[];
}) {
  return (
    <div data-testid={id ? `${PANEL}-${id}` : undefined}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm leading-5">
        {value !== undefined && <span className="font-medium tabular-nums">{value}</span>}
        {notes
          .filter((note): note is string => Boolean(note))
          .map((note) => (
            <span key={note} className="mt-0.5 block text-xs leading-4 text-muted-foreground">
              {note}
            </span>
          ))}
      </dd>
    </div>
  );
}

function ClassHeading({ t, name }: { t: TopologyStrings; name: TopologyClass }) {
  return (
    <div data-testid={`${PANEL}-class`} data-class={name}>
      <p className="flex items-center gap-2 text-sm font-semibold">
        <svg width={22} height={8} aria-hidden="true" className="shrink-0">
          <line
            x1={1}
            x2={21}
            y1={4}
            y2={4}
            stroke={classColor(name)}
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={isLinkClass(name) ? undefined : '4 4'}
          />
        </svg>
        {t.classes[name]}
      </p>
      <p className="mt-1 text-xs leading-4 text-muted-foreground">{t.classDescriptions[name]}</p>
    </div>
  );
}

/** Latency, bandwidth and provenance of a link, a pair of NeuronCores or a pair of chips. */
function MeasurementFields({
  t,
  measurement,
  cores,
}: {
  t: TopologyStrings;
  measurement: Measurement;
  /** The two NeuronCores of a pair selection, for the note on different core indices. */
  cores?: readonly [number, number];
}) {
  const { class: group, coreMask, chipMask } = measurement;
  // An R or D2D link spans two core masks and shows the class value.
  const spanMasks =
    measurement.basis === 'class' && isLinkClass(group.class) ? linkCoreMasks(group.class) : [];
  const spanned = spanMasks.length === 2;
  const largeCycles = spanned
    ? spanMasks.map((mask) => coreMaskRow(mask).latency_2mib_cycles!)
    : coreMask
      ? [coreMask.latency_2mib_cycles!]
      : [];
  const range = (values: readonly number[], format: (value: number) => string) =>
    t.range(format(Math.min(...values)), format(Math.max(...values)));

  let otherIndex: string | null = null;
  if (cores && chipMask && pairMasks(cores[0], cores[1]).coreMask !== 0) {
    const row = crossIndexRow(cores[0], cores[1]);
    if (!row) otherIndex = t.otherIndexMissing;
    else if (row.runs)
      otherIndex = t.otherIndexRuns(
        formatCycles(row.latency_min_cycles!),
        formatCycles(row.latency_max_cycles!),
        row.chip_mask,
      );
    else otherIndex = t.otherIndexRefused(row.chip_mask);
  }

  return (
    <dl className="space-y-3">
      <Field
        label={t.latency}
        id="latency"
        value={t.cyclesWithTime(
          formatCycles(measurement.latencyCycles),
          formatTime(measurement.latencyNs),
        )}
        notes={[chipMask ? t.clockChip(chipMask.latency_algorithm) : t.clockCore]}
      />
      {group.class === 'seng' && (
        <Field
          label={t.gpsimd}
          id="gpsimd"
          value={t.cyclesWithTime(
            formatCycles(GPSIMD_ROW.latency_cycles),
            formatTime(GPSIMD_ROW.latency_ns),
          )}
          notes={[t.gpsimdNote]}
        />
      )}
      <Field
        label={t.bandwidth}
        id="bandwidth"
        value={
          chipMask
            ? t.bandwidthChip(formatGbps(measurement.bandwidthGbps))
            : t.bandwidthCore(formatGbps(measurement.bandwidthGbps))
        }
        notes={
          chipMask
            ? [t.bandwidthChipNote, t.bandwidthSources[chipMask.bandwidth_source]]
            : [t.bandwidthCoreNote(range(largeCycles, formatCycles))]
        }
      />
      {chipMask?.efa && <Field label={t.efa} id="efa" value={t.efaYes} notes={[t.efaNote]} />}
      {chipMask && chipMask.budget_gbps !== null && (
        <Field
          label={t.budget}
          id="budget"
          value={t.budgetValue(
            formatGbps(chipMask.budget_gbps),
            formatPercent(chipMask.budget_share_pct!),
          )}
          notes={[t.budgetNote]}
        />
      )}
      {chipMask &&
        (chipMask.chain_latency_cycles === null ? (
          <Field label={t.otherClock} id="other-clock" notes={[t.otherClockMissing]} />
        ) : (
          <Field
            label={t.otherClock}
            id="other-clock"
            value={t.cycles(formatCycles(chipMask.chain_latency_cycles))}
            notes={[
              t.otherClockNote(
                t.chainClocks[chipMask.chain_clock as keyof typeof t.chainClocks],
                chipMask.chain_ranks!,
              ),
            ]}
          />
        ))}
      {otherIndex && (
        <Field label={t.otherIndex} id="other-index" notes={[t.otherIndexIntro, otherIndex]} />
      )}
      {group.masks > 1 && (
        <Field
          label={t.classRange}
          id="class-range"
          value={t.classRangeValue(
            t.range(formatCycles(group.latency_min_cycles), formatCycles(group.latency_max_cycles)),
            t.range(formatGbps(group.bandwidth_min_gbps), formatGbps(group.bandwidth_max_gbps)),
          )}
          notes={[t.classRangeNote(group.masks)]}
        />
      )}
      <Field
        label={t.measuredOn}
        id="measured"
        notes={
          chipMask
            ? [t.measuredChip(launchList(t, chipMask.latency_launches))]
            : spanned
              ? [t.measuredCoreClass(spanMasks[0], spanMasks[1])]
              : [
                  t.measuredCore(
                    coreMask!.core_mask,
                    coreMask!.latency_run,
                    coreMask!.latency_chain_lengths,
                  ),
                  t.measuredCoreLarge(
                    coreMask!.bandwidth_chip!,
                    coreMask!.bandwidth_chain_lengths!,
                  ),
                ]
        }
      />
      <Field
        label={t.classMeasurement}
        id="shared"
        notes={[
          chipMask
            ? t.sharedChip(
                chipMask.node_mask,
                chipMask.chip_mask,
                formatCount(measurement.sharedBy.mask!),
                formatCount(group.chip_pairs!),
              )
            : spanned
              ? t.sharedSpan(spanMasks[0], spanMasks[1], formatCount(group.links_drawn))
              : t.sharedCore(
                  coreMask!.core_mask,
                  formatCount(measurement.sharedBy.mask!),
                  formatCount(group.core_pairs),
                ),
        ]}
      />
    </dl>
  );
}

interface Connection {
  key: string;
  label: string;
  name: TopologyClass;
  selection: Selection;
}

const GROUP_OF: Partial<Record<TopologyClass, 'inside' | 'between' | 'plane'>> = {
  seng: 'inside',
  r: 'inside',
  d2d: 'inside',
  tray: 'between',
  cable: 'between',
  'plane-node': 'plane',
  'plane-rack': 'plane',
};

/** Every drawn link of a NeuronCore or a chip, as a list a keyboard can reach. */
function connectionsOf(t: TopologyStrings, selection: Selection): Connection[] {
  const links = topologyLinks();
  if (selection.kind === 'core') {
    const { core } = selection;
    return links
      .filter((entry) => linkTouchesCore(entry, core))
      .map((entry) => {
        const own =
          entry.endKind === 'core' ? core : entry.endKind === 'sengine' ? core >> 1 : core >> 3;
        const far =
          entry.class === 'tray'
            ? // The tray line is named by the chip at its far end, whichever die carries it.
              entry.chips[0] === core >> 3
              ? entry.b
              : entry.a
            : entry.a === own
              ? entry.b
              : entry.a;
        const label =
          entry.endKind === 'core'
            ? t.ncName(far & 7)
            : entry.endKind === 'sengine' && entry.class !== 'tray'
              ? t.sengineName(2 * (far & 3))
              : chipShort(t, entry.endKind === 'sengine' ? far >> 2 : far);
        return {
          key: entry.id,
          label,
          name: entry.class,
          selection: { kind: 'link', id: entry.id },
        };
      });
  }
  if (selection.kind !== 'chip') return [];
  const { chip } = selection;
  const seen = new Set<number>();
  const list: Connection[] = [];
  for (const entry of linksOfChip(links, chip)) {
    if (entry.chips[0] === entry.chips[1]) continue;
    const far = entry.chips[0] === chip ? entry.chips[1] : entry.chips[0];
    // A tray has two lines to the same partner; one entry opens the pair of chips.
    if (seen.has(far)) continue;
    seen.add(far);
    list.push({
      key: entry.id,
      label: chipShort(t, far),
      name: entry.class,
      selection:
        entry.class === 'tray'
          ? { kind: 'chips', a: chip, b: far }
          : { kind: 'link', id: entry.id },
    });
  }
  return list;
}

function Connections({
  t,
  selection,
  onSelect,
}: {
  t: TopologyStrings;
  selection: Selection;
  onSelect: (selection: Selection) => void;
}) {
  const all = connectionsOf(t, selection);
  const groups = (['inside', 'between', 'plane'] as const)
    .map((group) => ({ group, items: all.filter((item) => GROUP_OF[item.name] === group) }))
    .filter((entry) => entry.items.length > 0);
  return (
    <div data-testid={`${PANEL}-connections`}>
      <p className="text-xs font-medium text-muted-foreground">{t.connections}</p>
      <div className="mt-1 space-y-2">
        {groups.map(({ group, items }) => (
          <div key={group}>
            <p className="text-xs text-muted-foreground">{t.connectionGroups[group]}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {items.map((item) => (
                <Button
                  key={item.key}
                  type="button"
                  variant="outline"
                  size="2xs"
                  data-connection={item.key}
                  title={t.classes[item.name]}
                  onClick={() => onSelect(item.selection)}
                >
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: classColor(item.name) }}
                  />
                  {item.label}
                  <span className="sr-only">{t.classes[item.name]}</span>
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Ends({ kind, ends }: { kind: string; ends: readonly string[] }) {
  return (
    <div data-testid={`${PANEL}-ends`}>
      <p className="text-xs font-medium text-muted-foreground">{kind}</p>
      <p className="text-sm font-semibold leading-5">
        {ends.map((end, index) => (
          // eslint-disable-next-line react/no-array-index-key -- one or two fixed ends
          <span key={index} className="block">
            {index > 0 && <span className="text-muted-foreground">↔ </span>}
            {end}
          </span>
        ))}
      </p>
    </div>
  );
}

/**
 * The details of the selection: what was picked, its class, the latency and the bandwidth with
 * their definitions, where the value was measured, and how many pairs share it.
 */
export function TopologyPanel({
  t,
  selection,
  onSelect,
}: {
  t: TopologyStrings;
  selection: Selection | null;
  onSelect: (selection: Selection | null) => void;
}) {
  let body: ReactNode;
  if (!selection) {
    body = (
      <div className="space-y-1 py-6 text-center" data-testid={`${PANEL}-empty`}>
        <p className="text-sm font-medium">{t.panelEmpty}</p>
        <p className="text-xs text-muted-foreground">{t.panelHint}</p>
      </div>
    );
  } else if (selection.kind === 'link') {
    const entry = linkOf(selection.id);
    const note = t.linkNotes[entry.class as keyof typeof t.linkNotes] as string | undefined;
    body = (
      <>
        <Ends kind={t.kinds.link} ends={linkEnds(t, entry)} />
        <ClassHeading t={t} name={entry.class} />
        {note && <p className="text-xs leading-4 text-muted-foreground">{note}</p>}
        <MeasurementFields t={t} measurement={measureLink(entry)} />
      </>
    );
  } else if (selection.kind === 'pair') {
    const measurement = measurePair(selection.a, selection.b);
    body = (
      <>
        <Ends kind={t.kinds.pair} ends={[coreLabel(t, selection.a), coreLabel(t, selection.b)]} />
        <ClassHeading t={t} name={measurement.class.class} />
        <MeasurementFields t={t} measurement={measurement} cores={[selection.a, selection.b]} />
      </>
    );
  } else if (selection.kind === 'chips') {
    const measurement = measureChips(selection.a, selection.b);
    body = (
      <>
        <Ends kind={t.kinds.chips} ends={[chipLabel(t, selection.a), chipLabel(t, selection.b)]} />
        <ClassHeading t={t} name={measurement.class.class} />
        <MeasurementFields t={t} measurement={measurement} />
      </>
    );
  } else if (selection.kind === 'core') {
    const info = coreInfo(TOPOLOGY_STRUCTURE, selection.core);
    body = (
      <>
        <Ends kind={t.kinds.core} ends={[coreLabel(t, selection.core)]} />
        <p className="text-xs text-muted-foreground">{t.coreHint}</p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          <Field label={t.coreFields.rack} value={info.rack} />
          <Field label={t.coreFields.tray} value={info.tray} />
          <Field label={t.coreFields.die} value={info.die} />
          <Field label={t.coreFields.physical} value={info.physicalCore} />
          <Field
            label={t.coreFields.sengine}
            value={
              <>
                {info.sengine} · {t.sengineName(2 * info.pair)}
              </>
            }
          />
          <Field label={t.coreFields.port} value={t.ports[info.port]} />
          <div className="col-span-2">
            <Field label={t.coreFields.plane} value={t.planes[info.parity]} />
          </div>
        </dl>
        <Connections t={t} selection={selection} onSelect={onSelect} />
      </>
    );
  } else {
    const node = selection.chip >> 4;
    const index = selection.chip & 15;
    const info = coreInfo(TOPOLOGY_STRUCTURE, selection.chip << 3);
    body = (
      <>
        <Ends kind={t.kinds.chip} ends={[chipLabel(t, selection.chip)]} />
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          <Field label={t.coreFields.rack} value={info.rack} />
          <Field label={t.coreFields.tray} value={info.tray} />
          <Field label={t.coreFields.partner} value={chipShort(t, chipId(node, index ^ 1))} />
          <Field label={t.coreFields.cabled} value={chipShort(t, chipId(node ^ 3, index))} />
          <div className="col-span-2 space-y-2">
            <Field label={t.coreFields.plane} value={t.planes[info.parity]} />
            <Field
              label={t.coreFields.both}
              id="both"
              value={t.bothValue(
                formatGbps(TOPOLOGY_EXTRAS.tray_and_plane_at_once_gbps),
                formatCount(TOPOLOGY_EXTRAS.link_budget.tray_and_plane_gbps),
              )}
            />
          </div>
        </dl>
        <Connections t={t} selection={selection} onSelect={onSelect} />
      </>
    );
  }

  return (
    <aside
      className="flex min-h-0 flex-col rounded-lg border border-border/60 bg-muted/30"
      aria-labelledby={`${PANEL}-title`}
      data-testid={PANEL}
      data-selection={selectionKey(selection)}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
        <h3 id={`${PANEL}-title`} className="text-sm font-semibold">
          {t.panelTitle}
        </h3>
        {selection && (
          <Button
            type="button"
            variant="ghost"
            size="2xs"
            data-testid={`${PANEL}-clear`}
            onClick={() => onSelect(null)}
          >
            {t.clear}
          </Button>
        )}
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">{body}</div>
    </aside>
  );
}
