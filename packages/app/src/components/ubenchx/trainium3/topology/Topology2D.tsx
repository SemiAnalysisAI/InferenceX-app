'use client';

import { memo, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

import { CHART_TYPE, px } from '@/lib/d3-chart/typography';

import { classColor, SCENE_COLORS } from './colors';
import {
  buildLayout2D,
  dieRow,
  linkPath2D,
  pairChord2D,
  rackLevel,
  SCHEMATIC,
  trayColumn,
  type Layout2D,
} from './layout';
import { TOPOLOGY_STRUCTURE, topologyLinks } from './measure';
import { sameTarget, type SceneProps, type SceneTarget } from './scene-types';
import { coreInfo, type LinkClass, type TopologyLink } from './structure';
import {
  highlightOf,
  linkColor,
  linkOf,
  selectionClass,
  type ColorMode,
  type Highlight,
} from './view-model';

const LAYOUT: Layout2D = buildLayout2D(TOPOLOGY_STRUCTURE);
const CORE_COUNT = LAYOUT.cores.length;

/** Short links are drawn last so they sit on top of the long switched paths. */
const DRAW_ORDER: readonly LinkClass[] = [
  'plane-rack',
  'plane-node',
  'cable',
  'tray',
  'd2d',
  'r',
  'seng',
];
const STROKE: Record<LinkClass, { width: number; opacity: number }> = {
  seng: { width: 1.8, opacity: 1 },
  r: { width: 1.8, opacity: 1 },
  d2d: { width: 1.8, opacity: 1 },
  tray: { width: 1.8, opacity: 1 },
  cable: { width: 0.7, opacity: 0.55 },
  'plane-node': { width: 0.6, opacity: 0.4 },
  'plane-rack': { width: 0.6, opacity: 0.28 },
};

const PATHS = new Map(topologyLinks().map((entry) => [entry.id, linkPath2D(LAYOUT, entry)]));
const ORDERED: readonly TopologyLink[] = DRAW_ORDER.flatMap((name) =>
  topologyLinks().filter((entry) => entry.class === name),
);

/** Grid position of each NeuronCore for the arrow keys: column across both racks, row from the top. */
const GRID = new Map<string, number>();
const gridOf = (core: number): [number, number] => {
  const info = coreInfo(TOPOLOGY_STRUCTURE, core);
  return [
    8 * info.rack + trayColumn(info.parity, info.core),
    2 * (15 - rackLevel(info.slot, info.tray)) + dieRow(info.core),
  ];
};
for (let core = 0; core < CORE_COUNT; core++) GRID.set(gridOf(core).join(','), core);

function LinksLayer({
  colorMode,
  hidden,
}: {
  colorMode: ColorMode;
  hidden: ReadonlySet<LinkClass>;
}) {
  const visible = ORDERED.filter((entry) => !hidden.has(entry.class));
  // Links of one class and one colour share a single stroked path: seven to a dozen elements
  // carry all 1,088 lines, and the hit paths below keep every link separately clickable.
  const strokes = new Map<string, { name: LinkClass; color: string; d: string[] }>();
  for (const entry of visible) {
    const color = linkColor(entry, colorMode);
    const key = `${entry.class}|${color}`;
    const stroke = strokes.get(key) ?? { name: entry.class, color, d: [] };
    stroke.d.push(PATHS.get(entry.id)!);
    strokes.set(key, stroke);
  }
  return (
    <>
      <g fill="none" strokeLinecap="round" pointerEvents="none">
        {[...strokes].map(([key, stroke]) => (
          <path
            key={key}
            className="trn3-links"
            data-class={stroke.name}
            data-count={stroke.d.length}
            d={stroke.d.join('')}
            stroke={stroke.color}
            strokeWidth={STROKE[stroke.name].width}
            strokeOpacity={STROKE[stroke.name].opacity}
          />
        ))}
      </g>
      {/* Wide transparent strokes, so a thin line is easy to point at. */}
      <g fill="none" stroke="transparent" strokeWidth={5} pointerEvents="stroke">
        {visible.map((entry) => (
          <path
            key={entry.id}
            className="trn3-link"
            data-link={entry.id}
            data-class={entry.class}
            d={PATHS.get(entry.id)}
            cursor="pointer"
          />
        ))}
      </g>
    </>
  );
}
const Links = memo(LinksLayer);

function FrameLayer({
  rackLabel,
  nodeLabel,
  switchGap,
}: {
  rackLabel: (rack: number) => string;
  nodeLabel: (node: number) => string;
  switchGap: string;
}) {
  const gaps = [0, 1].map((rack) => ({
    rack,
    x: LAYOUT.trays[rack === 0 ? 0 : 16].x + LAYOUT.trays[0].width / 2,
  }));
  // The gap between the two nodes of a rack is where the switch trays are; they are not drawn.
  const upper = LAYOUT.trays[8];
  const lower = LAYOUT.trays[7];
  const gapY = (upper.y + upper.height + lower.y) / 2;
  return (
    <>
      {LAYOUT.trays.map((tray, index) => (
        <rect
          // eslint-disable-next-line react/no-array-index-key -- a fixed list of 32 trays
          key={index}
          {...tray}
          rx={3}
          fill={SCENE_COLORS.tray}
          pointerEvents="none"
        />
      ))}
      {LAYOUT.chips.map((chip, index) => (
        <rect
          // eslint-disable-next-line react/no-array-index-key -- a fixed list of 64 chips
          key={index}
          className="trn3-chip"
          data-chip={index}
          {...chip}
          rx={2}
          fill={SCENE_COLORS.chip}
          cursor="pointer"
        />
      ))}
      <g pointerEvents="none" textAnchor="middle" fontSize={px(CHART_TYPE.annotation)}>
        {LAYOUT.labels.map((label) => (
          <text
            key={label.key}
            x={label.x}
            y={label.y}
            fill={label.kind === 'rack' ? SCENE_COLORS.label : SCENE_COLORS.labelMuted}
            fontWeight={label.kind === 'rack' ? 600 : 400}
          >
            {label.kind === 'rack' ? rackLabel(label.index) : nodeLabel(label.index)}
          </text>
        ))}
        {gaps.map((gap) => (
          <text
            key={gap.rack}
            x={gap.x}
            y={gapY - 12}
            fill={SCENE_COLORS.labelMuted}
            fontSize={px(CHART_TYPE.micro)}
            opacity={0.75}
          >
            {switchGap}
          </text>
        ))}
      </g>
    </>
  );
}
const Frame = memo(FrameLayer);

function CoresLayer() {
  return (
    <g>
      {LAYOUT.cores.map(([x, y], core) => (
        <rect
          // eslint-disable-next-line react/no-array-index-key -- NeuronCore ids are the index
          key={core}
          className="trn3-core"
          data-core={core}
          x={x}
          y={y}
          width={SCHEMATIC.core}
          height={SCHEMATIC.core}
          rx={1.5}
          fill={SCENE_COLORS.core}
          cursor="pointer"
        />
      ))}
    </g>
  );
}
const Cores = memo(CoresLayer);

/** The pointer's position in pixels from the schematic's top-left corner. */
const pointOf = (event: PointerEvent<HTMLDivElement>) => {
  const box = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
};

const targetOf = (element: EventTarget | null): SceneTarget | null => {
  if (!(element instanceof Element)) return null;
  const mark = element.closest('[data-core], [data-link], [data-chip]');
  if (!mark) return null;
  const { core, link, chip } = (mark as SVGElement).dataset;
  if (core !== undefined) return { kind: 'core', core: Number(core) };
  if (link !== undefined) return { kind: 'link', id: link };
  return { kind: 'chip', chip: Number(chip) };
};

/** The pointer raises only the mark it is on; a selection raises everything it touches. */
const hoverHighlight = (target: SceneTarget | null): Highlight => ({
  cores: new Set(target?.kind === 'core' ? [target.core] : []),
  chips: new Set(target?.kind === 'chip' ? [target.chip] : []),
  links: new Set(target?.kind === 'link' ? [target.id] : []),
  chord: null,
});

/**
 * The flat schematic of the UltraServer: the same arrangement as the 3D model, seen from the
 * front, with a chip's two dies drawn as two rows. It is what renders first and wherever the 3D
 * model cannot or should not run.
 */
export function Topology2D({
  t,
  colorMode,
  hidden,
  selection,
  externalHover,
  onPick,
  onHover,
}: SceneProps) {
  const [hovered, setHovered] = useState<SceneTarget | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);

  const selected = useMemo(() => highlightOf(selection), [selection]);
  const hinted = useMemo(
    () => (externalHover ? highlightOf(externalHover) : hoverHighlight(hovered)),
    [externalHover, hovered],
  );
  const svgRef = useRef<SVGSVGElement>(null);
  const chordClass = selectionClass(selection);
  const hintClass = selectionClass(externalHover);

  const moveCursor = (dx: number, dy: number) => {
    const [gx, gy] = gridOf(cursor ?? (selection?.kind === 'core' ? selection.core : 0));
    const next = GRID.get(
      [Math.max(0, Math.min(15, gx + dx)), Math.max(0, Math.min(31, gy + dy))].join(','),
    );
    if (next === undefined) return;
    setCursor(next);
    // Where the cursor's NeuronCore is on screen, so its tooltip can follow the keyboard.
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const [x, y] = LAYOUT.cores[next];
    const onScreen = new DOMPoint(x + SCHEMATIC.core / 2, y + SCHEMATIC.core / 2).matrixTransform(
      matrix,
    );
    const box = svg.getBoundingClientRect();
    onHover({ kind: 'core', core: next }, { x: onScreen.x - box.left, y: onScreen.y - box.top });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    if (step[event.key]) {
      event.preventDefault();
      moveCursor(...step[event.key]);
    } else if ((event.key === 'Enter' || event.key === ' ') && cursor !== null) {
      event.preventDefault();
      onPick({ kind: 'core', core: cursor });
    } else if ((event.key === 'c' || event.key === 'C') && cursor !== null) {
      onPick({ kind: 'chip', chip: cursor >> 3 });
    } else if (event.key === 'Escape') {
      onPick(null);
    }
  };

  const outline = (cores: ReadonlySet<number>, color: string, width: number) =>
    [...cores].map((core) => (
      <rect
        key={core}
        x={LAYOUT.cores[core][0] - 1.5}
        y={LAYOUT.cores[core][1] - 1.5}
        width={SCHEMATIC.core + 3}
        height={SCHEMATIC.core + 3}
        rx={2.5}
        fill="none"
        stroke={color}
        strokeWidth={width}
      />
    ));
  const chipOutline = (chips: ReadonlySet<number>, color: string, width: number) =>
    [...chips].map((chip) => (
      <rect
        key={chip}
        {...LAYOUT.chips[chip]}
        rx={2}
        fill="none"
        stroke={color}
        strokeWidth={width}
      />
    ));
  const raised = (ids: ReadonlySet<string>, width: number, halo: boolean) =>
    [...ids].map((id) => {
      const entry = linkOf(id);
      return (
        <g key={id}>
          {halo && (
            <path d={PATHS.get(id)} stroke={SCENE_COLORS.highlight} strokeWidth={width + 2.2} />
          )}
          <path
            className="trn3-link-raised"
            data-raised={id}
            d={PATHS.get(id)}
            stroke={linkColor(entry, colorMode)}
            strokeWidth={width}
          />
        </g>
      );
    });

  const viewBox = `0 0 ${LAYOUT.width} ${LAYOUT.height}`;
  return (
    <div
      className="relative h-full w-full select-none outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      role="img"
      aria-label={t.scene2d}
      tabIndex={0}
      data-testid="trainium3-topology-schematic"
      style={{ background: SCENE_COLORS.background }}
      onPointerMove={(event) => {
        const target = targetOf(event.target);
        if (!sameTarget(target, hovered)) setHovered(target);
        onHover(target, target ? pointOf(event) : null);
      }}
      onPointerLeave={() => {
        setHovered(null);
        onHover(null, null);
      }}
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        const target = targetOf(event.target);
        if (target?.kind === 'core') setCursor(target.core);
        onPick(target);
      }}
      onKeyDown={onKeyDown}
      onBlur={() => {
        setCursor(null);
        // The tooltip followed the keyboard cursor, so it leaves with it.
        onHover(null, null);
      }}
    >
      {/*
        The drawing has its own compositor layer too. While its 1,088 links were part of the page's
        layer, every repaint of that layer within a few screens of the schematic (a footer link
        changing colour under the pointer, say) drew them again.
      */}
      <svg
        ref={svgRef}
        viewBox={viewBox}
        className="block h-full w-full will-change-transform"
        aria-hidden="true"
        data-testid="trainium3-topology-schematic-drawing"
      >
        <Frame rackLabel={t.rack} nodeLabel={t.node} switchGap={t.switchGap} />
        <Links colorMode={colorMode} hidden={hidden} />
        <Cores />
      </svg>
      {/*
        What the pointer and the selection raise is a second drawing on its own compositor layer.
        Inside the first one, every change of the hovered mark made the browser paint all 1,088
        links again.
      */}
      <svg
        viewBox={viewBox}
        className="pointer-events-none absolute inset-0 h-full w-full will-change-transform"
        fill="none"
        strokeLinecap="round"
        aria-hidden="true"
      >
        {chipOutline(hinted.chips, SCENE_COLORS.coreHover, 1)}
        {raised(hinted.links, 1.6, false)}
        {hinted.chord && (
          <path
            d={pairChord2D(LAYOUT, hinted.chord[0], hinted.chord[1])}
            stroke={classColor(hintClass ?? 'diagonal')}
            strokeWidth={1.4}
            strokeDasharray="4 3"
          />
        )}
        {outline(hinted.cores, SCENE_COLORS.coreHover, 1.2)}
        {chipOutline(selected.chips, SCENE_COLORS.coreSelected, 1.6)}
        {raised(selected.links, 2.4, true)}
        {selected.chord && chordClass && (
          <path
            className="trn3-chord"
            data-testid="trainium3-topology-chord"
            d={pairChord2D(LAYOUT, selected.chord[0], selected.chord[1])}
            stroke={classColor(chordClass)}
            strokeWidth={2}
            strokeDasharray="5 4"
          />
        )}
        {outline(selected.cores, SCENE_COLORS.coreSelected, 1.8)}
        {cursor !== null && outline(new Set([cursor]), SCENE_COLORS.highlight, 1.4)}
      </svg>
    </div>
  );
}
