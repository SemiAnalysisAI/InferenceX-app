'use client';

import {
  classColor,
  lowIsLight,
  rampColor,
  ROUTED_SLOT,
  SCENE_COLORS,
  type ScaleKey,
} from './colors';
import { classRow } from './measure';
import type { TopologyStrings } from './strings';
import { isCoreClass, LINK_CLASSES, type LinkClass } from './structure';
import { trainium3SeriesColor } from '../palette';
import {
  formatCount,
  formatCycles,
  formatGbps,
  sceneDomain,
  scaleOf,
  valueColor,
  type ColorMode,
} from './view-model';

const LEGEND = 'trainium3-topology-legend';
/** The legend lists the link classes inside a chip, then those between chips, each under a title. */
const LEGEND_GROUPS = ['core', 'chip'] as const;
const STOPS = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];

/** The CSS gradient of a ramp over a domain, low value on the left. */
export function rampGradient(scale: ScaleKey, domain: readonly [number, number]): string {
  const stops = STOPS.map((share) => {
    const value = domain[0] + share * (domain[1] - domain[0]);
    return `${rampColor(scale, value, domain)} ${share * 100}%`;
  });
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

/**
 * One colour scale: its definition in words, the gradient, the two ends of its range, and which
 * end is light. Each value definition has its own scale and its own hue.
 */
export function RampLegend({
  t,
  scale,
  domain,
  title,
  note,
}: {
  t: TopologyStrings;
  scale: ScaleKey;
  domain: readonly [number, number];
  title: string;
  /** A sentence under the scale, such as which values lie beyond it. */
  note?: string;
}) {
  return (
    <div
      className="min-w-0 flex-1 basis-56"
      data-testid={`trainium3-topology-ramp-${scale}`}
      data-scale={scale}
    >
      <p className="text-xs font-medium leading-4">{title}</p>
      <div
        className="mt-1 h-2.5 rounded-sm"
        style={{
          background: rampGradient(scale, domain),
          boxShadow: 'inset 0 0 0 1px var(--border)',
        }}
        aria-hidden="true"
      />
      {/* `!` holds the size in the PNG export, which sets every span to 14 px. */}
      <div className="mt-0.5 flex justify-between gap-2 text-xs tabular-nums text-muted-foreground [&_span]:text-xs!">
        <span>{formatCount(domain[0])}</span>
        <span>{lowIsLight(scale) ? t.lighterLatency : t.lighterBandwidth}</span>
        <span>{formatCount(domain[1])}</span>
      </div>
      {note && <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{note}</p>}
    </div>
  );
}

/** A narrow strip of the plot surface keeps the calibrated lightest ramp stops visible. */
function LegendLine({
  color,
  shown = true,
  routed = false,
}: {
  color: string;
  shown?: boolean;
  routed?: boolean;
}) {
  return (
    <svg width="26" height="12" aria-hidden="true" className="shrink-0">
      <rect width="26" height="12" rx="3" fill={SCENE_COLORS.background} />
      <line
        x1="4"
        x2="22"
        y1="6"
        y2="6"
        stroke={color}
        strokeWidth={routed ? 2 : shown ? 3 : 1.5}
        strokeLinecap={routed ? 'butt' : 'round'}
        strokeDasharray={routed ? '4 3' : undefined}
      />
    </svg>
  );
}

/**
 * The legend bar: one tick box per drawn link class and, in the two numeric
 * colour modes, the two colour scales (links inside a chip and links between chips are different
 * measurements, so they never share a scale).
 */
export function TopologyLegend({
  t,
  colorMode,
  hidden,
  onToggle,
  onReset,
}: {
  t: TopologyStrings;
  colorMode: ColorMode;
  hidden: ReadonlySet<LinkClass>;
  onToggle: (name: LinkClass) => void;
  onReset: () => void;
}) {
  const scales: ScaleKey[] =
    colorMode === 'class' ? [] : [scaleOf('seng', colorMode), scaleOf('tray', colorMode)];
  return (
    <div
      className="space-y-2 border-t border-border bg-card px-3 py-2.5 text-foreground [&_span]:text-xs!"
      data-testid={LEGEND}
      data-color-mode={colorMode}
    >
      <fieldset className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <legend className="sr-only">
          {t.legendTitle}: {t.legendHint}
        </legend>
        {LEGEND_GROUPS.map((section) => (
          <span
            key={section}
            role="group"
            aria-label={t.legendGroups[section]}
            className="inline-flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5"
            data-testid={`${LEGEND}-group-${section}`}
          >
            <span className="text-xs font-semibold" aria-hidden="true">
              {t.legendGroups[section]}
            </span>
            {LINK_CLASSES.filter((name) => isCoreClass(name) === (section === 'core')).map(
              (name) => {
                const group = classRow(name);
                const shown = !hidden.has(name);
                const color =
                  colorMode === 'class'
                    ? classColor(name)
                    : valueColor(name, colorMode, {
                        latencyCycles: group.latency_cycles,
                        bandwidthGbps: group.bandwidth_gbps,
                      });
                const count = formatCount(group.links_drawn);
                const detail =
                  colorMode === 'class'
                    ? count
                    : colorMode === 'latency'
                      ? formatCycles(group.latency_cycles)
                      : formatGbps(group.bandwidth_gbps);
                return (
                  <label
                    key={name}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-xs md:min-h-8"
                    title={`${t.classes[name]} · ${group.route === 'switch' ? t.legendSwitched(count) : t.legendCount(count)}`}
                  >
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={shown}
                      onChange={() => onToggle(name)}
                      data-testid={`${LEGEND}-${name}`}
                    />
                    <span className="inline-flex items-center gap-1.5 rounded-sm text-muted-foreground outline-offset-2 outline-ring peer-checked:text-foreground peer-focus-visible:outline-2">
                      <LegendLine color={color} shown={shown} />
                      <span className={shown ? undefined : 'line-through'}>
                        {t.legendShort[name]}
                      </span>
                      <span className="tabular-nums text-muted-foreground">{detail}</span>
                    </span>
                  </label>
                );
              },
            )}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <LegendLine color={trainium3SeriesColor(ROUTED_SLOT, 'dark')} routed />
          {t.legendRouted}
        </span>
        {hidden.size > 0 && (
          <button
            type="button"
            className="no-export min-h-11 rounded-sm text-xs text-brand underline md:min-h-8 underline-offset-2 outline-offset-2 outline-ring focus-visible:outline-2"
            onClick={onReset}
            data-testid={`${LEGEND}-reset`}
          >
            {t.legendReset}
          </button>
        )}
      </fieldset>
      {scales.length > 0 && (
        <div className="space-y-1.5" data-testid={`${LEGEND}-scales`}>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {scales.map((scale) => (
              <RampLegend
                key={scale}
                t={t}
                scale={scale}
                domain={sceneDomain(scale)}
                title={t.scales[scale]}
              />
            ))}
          </div>
          <p className="text-xs leading-4 text-muted-foreground">{t.scaleSeparate}</p>
        </div>
      )}
    </div>
  );
}
