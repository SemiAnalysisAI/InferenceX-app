'use client';

import * as d3 from 'd3';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { track } from '@/lib/analytics/analytics';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';
import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import { TABLE_HEAD_CELL_STYLE, TABLE_HEAD_ROW_STYLE } from '@/components/ui/control-styles';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { ResultContext, sourceLinkClassName } from '@/components/ui/result-context';
import { heatmapDataUrl } from '../../heatmap-image';
import { MethodologyFold } from '../../MethodologyFold';
import { UbenchxHub } from '../../UbenchxHub';
import styles from '../../ubenchx.module.css';
import { coreProfileCsvTable } from './csv';
import { ASCEND_CORE_MEMORY_PROFILE, type CoreProfilePanel } from './result';

const TEST = 'core-memory-profile';
const ID = 'huawei-core-memory-profile';

const STRINGS = {
  en: {
    noPairs: 'No pairs',
    hardware: 'Hardware',
    subtitle: 'Ascend 950PR_9579 · 128 MiB · Cube and Vector scalar controllers',
    isolated: 'One active core',
    concurrent: 'Concurrent launch',
    core: 'Physical core ID',
    units: 'Mean absolute difference (SYS_CNT ticks)',
    within: 'Within decoded die group',
    between: 'Between decoded die groups',
    method:
      'Both core types execute the same scalar pointer chase on one allocation. Six passes are averaged at each matched address, then the mean absolute difference between each pair of core profiles is computed.',
    limits:
      'These values are differences between memory-access profiles, not core-to-core latency, wire distance or physical coordinates. SYS_CNT ticks are not clock64 cycles or nanoseconds. Runtime IDs contain gaps; their numeric spacing is not geometric spacing.',
    concurrentLimit:
      'Concurrent launches have no grid-wide starting barrier. Their fine structure is less repeatable than the broad grouping; these panels do not establish which cores physically share a cache.',
    source: 'Source data',
    methodology: 'Methodology',
    device: 'Device',
    driver: 'Driver',
    runtime: 'Runtime',
    selected: 'Core pair',
    pinned: 'Pinned core pair',
    sharedScale: 'All four panels use the same color scale',
    csvNote:
      'Ascend 950PR core memory-access profiles, one row per ordered pair of cores in each of the four panels',
  },
  zh: {
    noPairs: '无核心对',
    hardware: '硬件',
    subtitle: 'Ascend 950PR_9579 · 128 MiB · Cube 与 Vector 标量控制器',
    isolated: '单个核心执行',
    concurrent: '并发启动',
    core: '物理核心 ID',
    units: '平均绝对差（SYS_CNT ticks）',
    within: '解码出的同一 die 分组内',
    between: '解码出的不同 die 分组间',
    method:
      '两类核心在同一块分配的内存上执行相同的标量指针追踪。先在每个对应地址上对六次遍历取平均，再计算每对核心访存特征之间的平均绝对差。',
    limits:
      '数值表示访存特征之间的差异，不是核心间通信延迟、连线距离或物理坐标。SYS_CNT ticks 不等同于 clock64 周期或纳秒。运行时 ID 存在空缺，数值间距不代表空间距离。',
    concurrentLimit:
      '并发启动没有网格级起始同步屏障。相比整体分组，细节模式的可重复性较弱；这些图不能确定哪些核心在物理上共享缓存。',
    source: '数据来源',
    methodology: '测试方法',
    device: '设备',
    driver: '驱动',
    runtime: '运行时',
    selected: '核心对',
    pinned: '已固定的核心对',
    sharedScale: '四幅图使用相同的色标范围',
    csvNote: 'Ascend 950PR 核心访存特征，四幅图中每个有序核心对一行',
  },
} as const;

type Copy = (typeof STRINGS)[keyof typeof STRINGS];
/** Tailwind's `text-xs tabular-nums`, inline because a PNG export copies no stylesheet into an SVG. */
const AXIS_TEXT = { fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums' } as const;
function Panel({ panel, max, text }: { panel: CoreProfilePanel; max: number; text: Copy }) {
  const panelRef = useRef<HTMLElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [cell, setCell] = useState<[number, number] | null>(null);
  const [pinned, setPinned] = useState(false);
  const n = panel.coreIds.length,
    extent = 320,
    start = 54,
    top = 22,
    step = extent / n;
  const colors = useMemo(() => d3.scaleSequential(d3.interpolateReds).domain([0, max]), [max]);
  // Needs a canvas, so it is drawn after mount rather than during the server render.
  const [cellsHref, setCellsHref] = useState<string | null>(null);
  useEffect(() => setCellsHref(heatmapDataUrl(panel.matrix, colors)), [panel.matrix, colors]);
  const ticks = [
    ...new Set([0, Math.floor(n / 4), Math.floor(n / 2), Math.floor((3 * n) / 4), n - 1]),
  ];
  const id = `profile-${panel.condition}`;
  const clear = useCallback(
    (reason: string) => {
      setCell(null);
      setPinned(false);
      track('ubenchx_core_profile_cell_cleared', {
        condition: panel.condition,
        reason,
      });
    },
    [panel.condition],
  );
  const hasCell = cell !== null;
  useEffect(() => {
    if (!hasCell) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !panelRef.current?.contains(event.target))
        clear('outside');
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clear('escape');
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [hasCell, clear]);
  const hitTest = (event: {
    currentTarget: SVGSVGElement;
    clientX: number;
    clientY: number;
  }): [number, number] | null => {
    const box = event.currentTarget.getBoundingClientRect();
    const j = Math.floor((((event.clientX - box.left) * 420) / box.width - start) / step);
    const i = Math.floor((((event.clientY - box.top) * 420) / box.height - top) / step);
    return i >= 0 && j >= 0 && i < n && j < n ? [i, j] : null;
  };
  const choose = (pair: [number, number]) => {
    setCell(pair);
    setPinned(true);
    track('ubenchx_core_profile_cell_selected', {
      condition: panel.condition,
      row: panel.coreIds[pair[0]],
      column: panel.coreIds[pair[1]],
    });
  };
  return (
    <section
      ref={panelRef}
      className="min-w-0 space-y-2 border-t border-border pt-3"
      data-testid={id}
    >
      <h3 className="text-base font-semibold">
        {panel.coreType === 'cube' ? 'Cube' : 'Vector'} · {text[panel.launchMode]}
      </h3>
      <svg
        ref={svgRef}
        viewBox="0 0 420 420"
        className="w-full max-w-lg"
        role="img"
        tabIndex={0}
        aria-label={`${panel.coreType}, ${text[panel.launchMode]}, ${text.units}`}
        onFocus={() => {
          if (!cell) setCell([0, 1]);
        }}
        onPointerMove={(event) => {
          if (!pinned) setCell(hitTest(event));
        }}
        onPointerLeave={() => {
          if (!pinned) setCell(null);
        }}
        onBlur={() => {
          if (!pinned) setCell(null);
        }}
        onClick={(event) => {
          const pair = hitTest(event);
          svgRef.current?.focus({ preventScroll: true });
          if (!pair) {
            clear('blank');
            return;
          }
          if (pinned && cell && cell[0] === pair[0] && cell[1] === pair[1]) clear('toggle');
          else choose(pair);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && cell) {
            event.preventDefault();
            if (pinned) clear('toggle');
            else choose(cell);
            return;
          }
          const delta: Record<string, [number, number]> = {
            ArrowUp: [-1, 0],
            ArrowDown: [1, 0],
            ArrowLeft: [0, -1],
            ArrowRight: [0, 1],
          };
          if (delta[event.key]) {
            event.preventDefault();
            const [i, j] = cell ?? [0, 0];
            const [di, dj] = delta[event.key];
            setPinned(false);
            setCell([Math.max(0, Math.min(n - 1, i + di)), Math.max(0, Math.min(n - 1, j + dj))]);
          }
        }}
      >
        <title>{`${panel.coreType} ${text[panel.launchMode]}`}</title>
        {cellsHref && (
          <image
            href={cellsHref}
            x={start}
            y={top}
            width={extent}
            height={extent}
            preserveAspectRatio="none"
            style={{ imageRendering: 'pixelated' }}
          />
        )}
        {panel.coreIds.map((_, i) => (
          <rect
            key={i}
            x={start + i * step}
            y={top + i * step}
            width={step + 0.1}
            height={step + 0.1}
            fill="var(--background)"
          />
        ))}
        <line
          x1={start + extent / 2}
          x2={start + extent / 2}
          y1={top}
          y2={top + extent}
          stroke="var(--muted-foreground)"
        />
        <line
          y1={top + extent / 2}
          y2={top + extent / 2}
          x1={start}
          x2={start + extent}
          stroke="var(--muted-foreground)"
        />
        {ticks.map((i) => (
          <g key={i} style={AXIS_TEXT} fill="var(--muted-foreground)">
            <text x={start + (i + 0.5) * step} y={top + extent + 20} textAnchor="middle">
              {panel.coreIds[i]}
            </text>
            <text
              x={start - 10}
              y={top + (i + 0.5) * step}
              textAnchor="end"
              dominantBaseline="middle"
            >
              {panel.coreIds[i]}
            </text>
          </g>
        ))}
        <text
          x={start + extent / 2}
          y={top + extent + 48}
          textAnchor="middle"
          style={AXIS_TEXT}
          fill="var(--muted-foreground)"
        >
          {text.core}
        </text>
        <text
          transform={`translate(14 ${top + extent / 2}) rotate(-90)`}
          textAnchor="middle"
          style={AXIS_TEXT}
          fill="var(--muted-foreground)"
        >
          {text.core}
        </text>
        {cell && (
          <rect
            x={start + cell[1] * step}
            y={top + cell[0] * step}
            width={step}
            height={step}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
          />
        )}
      </svg>
      <output className="block text-sm empty:hidden" aria-live="polite" data-testid={`${id}-value`}>
        {cell
          ? `${pinned ? text.pinned : text.selected}: ${panel.coreIds[cell[0]]} ↔ ${panel.coreIds[cell[1]]}: ${panel.matrix[cell[0]][cell[1]].toFixed(2)} SYS_CNT ticks`
          : null}
      </output>
      <p className="text-xs text-muted-foreground">
        {text.within}: {panel.stats.withinDieGroupMean?.toFixed(2) ?? text.noPairs} · {text.between}
        : {panel.stats.betweenDieGroupMean?.toFixed(2) ?? text.noPairs} SYS_CNT ticks
      </p>
    </section>
  );
}

function AscendCoreProfiles() {
  const locale = useLocale(),
    t = STRINGS[locale];
  const result = ASCEND_CORE_MEMORY_PROFILE;
  const csv = () => {
    const table = coreProfileCsvTable(result.panels);
    exportToCsv(`InferenceX_${ID}`, table.headers, table.rows, [t.csvNote, result.sourceUrl]);
    track('ubenchx_csv_exported', { test: TEST });
  };
  return (
    <div className="space-y-4">
      <figure className="relative min-w-0">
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
                Huawei 950PR
                <HeadingQualifier>{t.subtitle}</HeadingQualifier>
              </Heading>
            </figcaption>
            <div className="mt-3 space-y-4">
              <div className="grid gap-3 lg:grid-cols-2 lg:gap-8">
                <div className="max-w-lg space-y-1.5">
                  <p className="text-sm">{t.units}</p>
                  <div
                    className="h-4 rounded-sm"
                    style={{
                      background: `linear-gradient(to right, ${Array.from({ length: 11 }, (_, i) => `${d3.interpolateReds(i / 10)} ${i * 10}%`).join(', ')})`,
                    }}
                  />
                  <div className="flex justify-between text-xs tabular-nums">
                    <span>0</span>
                    <span>{result.colorLimits[1].toFixed(2)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{t.sharedScale}</p>
                </div>
                <p className="max-w-prose text-sm leading-5 text-muted-foreground">{t.limits}</p>
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-6 sm:grid-cols-2 lg:gap-8">
                {result.panels.map((panel) => (
                  <Panel key={panel.condition} panel={panel} max={result.colorLimits[1]} text={t} />
                ))}
              </div>
            </div>
            <div className="mt-3">
              <ResultContext locale={locale} layout="footer" source="SemiAnalysis InferenceX™" />
              <div className="no-export mt-3 max-w-[80ch] space-y-1.5 text-xs leading-5 text-muted-foreground">
                <MethodologyFold title={t.methodology} testId="core-profile">
                  <p>{t.method}</p>
                  <p>{t.concurrentLimit}</p>
                </MethodologyFold>
              </div>
              <div
                className="no-export mt-3 overflow-x-auto"
                role="region"
                aria-label={t.hardware}
                tabIndex={0}
                data-testid="core-profile-device-specs"
              >
                <table className={styles.specs}>
                  <thead>
                    <tr className={TABLE_HEAD_ROW_STYLE}>
                      {[t.device, t.hardware, t.driver, t.runtime].map((header) => (
                        <th
                          key={header}
                          scope="col"
                          className={`${TABLE_HEAD_CELL_STYLE} py-1.5 pr-4`}
                        >
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th
                        scope="row"
                        className="py-1.5 pr-4 font-medium whitespace-nowrap text-foreground"
                      >
                        Huawei 950PR
                      </th>
                      <td className="py-1.5 pr-4 whitespace-nowrap">{result.metadata.device}</td>
                      <td className="py-1.5 pr-4 whitespace-nowrap">{result.metadata.driver}</td>
                      <td className="py-1.5 pr-4 whitespace-nowrap">CANN {result.metadata.cann}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                <a
                  className={sourceLinkClassName}
                  href={result.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t.source}
                </a>
              </p>
            </div>
            <div className="max-h-0 overflow-hidden" aria-hidden="true">
              <div id={`${ID}-export`} className="p-4" />
            </div>
          </div>
        </Card>
      </figure>
    </div>
  );
}

export function CoreMemoryProfileContent() {
  return (
    <div className="flex flex-col gap-4">
      <UbenchxHub hardware="huawei" current={TEST} />
      <section className={styles.result} data-testid="ascend-core-profiles">
        <AscendCoreProfiles />
      </section>
    </div>
  );
}
