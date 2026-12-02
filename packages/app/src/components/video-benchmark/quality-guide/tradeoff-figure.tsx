import { WidgetFrame, type WidgetProps } from '@/components/tutorial/widget-chrome';
import { CHART_TYPE } from '@/lib/d3-chart/typography';

const STRINGS = {
  en: {
    illustration: 'Illustration, not measured',
    label:
      'Illustration of the sweet-spot chart. The lossless twin sits in the bottom-right corner, at 1.0× and identical. Two lossy configs sit further up and to the left, each a point at its median clip with a line running left to its worst clip. A dashed line joins them to the twin.',
    y: 'Speedup over the lossless twin',
    x: 'Quality score against the same engine’s lossless output · right is closer',
    identical: 'identical',
    corner: '↗ faster and closer to lossless',
    key: {
      twin: {
        term: 'Lossless twin',
        body: 'The same engine, GPU and server layout with lossy options off. Speedups and scores are measured against it, so it sits at 1.0× and identical.',
      },
      config: {
        term: 'Lossy config',
        body: 'Each config is one point, placed by its median clip’s score and its speedup.',
      },
      worst: {
        term: 'Worst clip',
        body: 'A line runs left from the point to the config’s worst clip. The longer the line, the bigger the gap between the median and the worst clip.',
      },
      engine: {
        term: 'One engine',
        body: 'Its configs join into a dashed line that starts at the twin.',
      },
    },
  },
  zh: {
    illustration: '示意图，非实测',
    label:
      '示意图：在最佳平衡点图中，无损对照位于右下角，即 1.0×、完全一致的位置；两个有损配置位于其左上方，每个点代表中位数视频，并有一条横线向左延伸到最差的视频；一条虚线从无损对照出发，把这些点连起来。',
    y: '相对无损对照的加速倍数',
    x: '与同一引擎无损输出比较的质量分数 · 越靠右越接近',
    identical: '完全一致',
    corner: '↗ 更快，也更接近无损',
    key: {
      twin: {
        term: '无损对照',
        body: '使用相同的引擎、GPU 和服务器布局，只是关闭了有损选项。加速倍数和质量分数都以它为基准，因此它固定在 1.0×、完全一致的位置。',
      },
      config: {
        term: '有损配置',
        body: '每个配置对应一个点，位置由中位数视频的分数和该配置的加速倍数决定。',
      },
      worst: {
        term: '最差视频',
        body: '从点向左延伸的横线，终点是该配置最差的那条视频。横线越长，最差视频与中位数的差距越大。',
      },
      engine: {
        term: '同一引擎',
        body: '该引擎的各个配置连成一条虚线，起点是无损对照。',
      },
    },
  },
} as const;

type KeyId = keyof (typeof STRINGS)['en']['key'];

/** Plot height in px; a label row under it holds "identical". */
const PLOT = 240;
const pct = (x: number) => `${x}%`;

/**
 * Schematic positions, not data: x in percent of the plot width, rightmost being identical, and
 * y in px, lowest being 1.0×. The twin is 1.0× and identical by definition, so it takes the corner.
 */
const TWIN = { x: 94, y: 206 };
const CONFIGS = [
  { x: 70, worstX: 46, y: 130 },
  { x: 40, worstX: 12, y: 60 },
] as const;

/** Each key entry's numbered marker: the mark it points at, then a px offset that clears the lines. */
const CALLOUTS: readonly { id: KeyId; x: number; y: number; dx: number; dy: number }[] = [
  { id: 'twin', x: TWIN.x, y: TWIN.y, dx: 0, dy: -24 },
  { id: 'config', x: CONFIGS[0].x, y: CONFIGS[0].y, dx: 0, dy: -24 },
  { id: 'worst', x: CONFIGS[0].worstX, y: CONFIGS[0].y, dx: 0, dy: 24 },
  {
    id: 'engine',
    x: (TWIN.x + CONFIGS[0].x) / 2,
    y: (TWIN.y + CONFIGS[0].y) / 2,
    dx: -11,
    dy: 17,
  },
];

/**
 * How the future sweet-spot chart reads, drawn without numbers: speedup over the lossless twin
 * against how close a lossy config's clips stay to it. X is in percent and text in px, so the figure
 * stretches to any width without shrinking its labels or measuring anything.
 */
export function TradeoffFigure({ locale, alt }: WidgetProps) {
  const t = STRINGS[locale];
  const line = [TWIN, ...CONFIGS];
  return (
    <WidgetFrame scope="video" name="tradeoff" alt={alt}>
      <figure className="m-0 grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0">
          <span className="pill pill-px-2.5 pill-py-0.5 border border-dashed border-border text-xs text-muted-foreground">
            {t.illustration}
          </span>
          <p className="mt-3 mb-1 text-xs text-muted-foreground">{t.y} ↑</p>
          <svg
            role="img"
            aria-label={t.label}
            width="100%"
            height={PLOT + 20}
            className="block overflow-visible"
          >
            <line x1={0.5} x2={0.5} y1={0} y2={PLOT} stroke="var(--border)" />
            <line x1={0} x2="100%" y1={PLOT - 0.5} y2={PLOT - 0.5} stroke="var(--border)" />
            <text
              x="100%"
              y={PLOT + 16}
              textAnchor="end"
              fontSize={CHART_TYPE.annotationSub}
              fill="var(--muted-foreground)"
            >
              {t.identical}
            </text>
            <text
              x="99%"
              y={14}
              textAnchor="end"
              fontSize={CHART_TYPE.annotation}
              fontWeight={600}
              fill="var(--muted-foreground)"
            >
              {t.corner}
            </text>
            {line.slice(1).map((mark, index) => (
              <line
                key={mark.x}
                x1={pct(line[index].x)}
                x2={pct(mark.x)}
                y1={line[index].y}
                y2={mark.y}
                stroke="var(--muted-foreground)"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
            ))}
            {CONFIGS.map((config) => (
              <g key={config.x} stroke="var(--muted-foreground)" strokeWidth={2}>
                <line x1={pct(config.worstX)} x2={pct(config.x)} y1={config.y} y2={config.y} />
                <line
                  x1={pct(config.worstX)}
                  x2={pct(config.worstX)}
                  y1={config.y - 5}
                  y2={config.y + 5}
                />
              </g>
            ))}
            {/* A nested viewport places a shape at a percentage x. */}
            <svg x={pct(TWIN.x)} y={TWIN.y} overflow="visible">
              <circle r={6} fill="var(--background)" stroke="var(--foreground)" strokeWidth={2} />
            </svg>
            {CONFIGS.map((config) => (
              <svg key={config.x} x={pct(config.x)} y={config.y} overflow="visible">
                <path
                  d="M0,-7 L7,5.5 L-7,5.5 Z"
                  fill="var(--foreground)"
                  stroke="var(--background)"
                  strokeWidth={3}
                  paintOrder="stroke"
                />
              </svg>
            ))}
            {CALLOUTS.map((callout, index) => (
              <svg key={callout.id} x={pct(callout.x)} y={callout.y} overflow="visible">
                <g transform={`translate(${callout.dx} ${callout.dy})`}>
                  <circle r={9} fill="var(--brand-fill)" />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={CHART_TYPE.annotation}
                    fontWeight={600}
                    fill="var(--primary-foreground)"
                  >
                    {index + 1}
                  </text>
                </g>
              </svg>
            ))}
          </svg>
          <p className="mt-1 text-center text-xs text-muted-foreground">{t.x}</p>
        </div>
        <ol className="m-0 flex list-none flex-col gap-4 p-0 lg:pt-14">
          {CALLOUTS.map(({ id }, index) => (
            <li key={id} className="flex gap-3">
              <span
                aria-hidden="true"
                className="grid size-5 shrink-0 place-items-center rounded-full bg-brand-fill text-xs font-semibold text-primary-foreground"
              >
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="font-medium">{t.key[id].term}</p>
                <p className="mt-0.5 text-muted-foreground">{t.key[id].body}</p>
              </div>
            </li>
          ))}
        </ol>
      </figure>
    </WidgetFrame>
  );
}
