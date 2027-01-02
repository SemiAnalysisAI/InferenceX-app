'use client';

import { useState } from 'react';

import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useChartChoice } from '@/hooks/useChartChoice';
import { track } from '@/lib/analytics/analytics';
import { exportToCsv } from '@/lib/export/csv-export';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import styles from '../../ubenchx.module.css';
import { offScaleLatencyRange, TOPOLOGY_EXTRAS, type HeatmapKind } from '../topology/measure';
import { STRINGS, type TopologyStrings } from '../topology/strings';
import { RampLegend } from '../topology/TopologyLegend';
import { formatCycles } from '../topology/view-model';
import { Trn3Footer } from '../Trn3Footer';
import { Trn3Select } from '../Trn3Select';
import { HeatmapMatrix, type HeatmapPin } from './HeatmapMatrix';
import { HEATMAP_KINDS, HEATMAP_RESULT } from './result';
import { heatmapCsv } from './view-model';

const TEST = 'heatmap';
const ID = 'trainium3-heatmap';

type KeyMark = keyof TopologyStrings['heatmapKeyMarks'];
/** The marks of a matrix in the order its key lists them. */
const KEY_MARKS: readonly KeyMark[] = ['above', 'below', 'hatched', 'framed'];

/** The small drawing beside a line of the key: which half of the matrix, or which mark on a cell. */
function KeySwatch({ mark }: { mark: KeyMark }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" className="mt-px shrink-0" aria-hidden="true">
      {mark === 'above' && <path d="M1 1H13V13Z" fill="currentColor" opacity={0.55} />}
      {mark === 'below' && <path d="M1 1V13H13Z" fill="currentColor" opacity={0.55} />}
      {mark === 'hatched' && (
        <path d="M1 6 6 1M1 11 11 1M4 13 13 4M9 13 13 9" stroke="currentColor" strokeWidth={1.1} />
      )}
      <rect
        x={1}
        y={1}
        width={12}
        height={12}
        fill="none"
        stroke="currentColor"
        strokeWidth={mark === 'framed' ? 1.75 : 0.75}
        opacity={mark === 'framed' ? 1 : 0.5}
      />
    </svg>
  );
}

/** What the two halves of a matrix and the marks on its cells mean. */
function HeatmapKey({ t, kind }: { t: TopologyStrings; kind: HeatmapKind }) {
  const texts: Partial<Record<KeyMark, string>> = t.heatmapKeyTexts[kind];
  return (
    // `!` holds the size in the PNG export, which sets every span to 14 px.
    <ul className="space-y-2.5 text-sm leading-5 [&_span]:text-sm!" data-testid={`${ID}-key`}>
      {KEY_MARKS.filter((mark) => texts[mark] !== undefined).map((mark) => (
        <li key={mark} className="flex items-start gap-2" data-mark={mark}>
          <KeySwatch mark={mark} />
          <span>
            <span className="font-medium">{t.heatmapKeyMarks[mark]}</span>
            <span className="text-muted-foreground">
              {t.keySeparator}
              {texts[mark]}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function HeatmapContent() {
  const t = STRINGS[useLocale()];
  const [kind, setKind] = useChartChoice('u_kind', HEATMAP_KINDS);
  const [pinned, setPinned] = useState<HeatmapPin | null>(null);

  const scales = TOPOLOGY_EXTRAS.heatmap_scales;
  const offScale = offScaleLatencyRange();
  const csv = () => {
    const table = heatmapCsv(kind);
    exportToCsv(`InferenceX_${ID}_${kind}`, table.headers, table.rows, [
      t.heatmapCsvNote(t.heatmapScopes[kind]),
      ...HEATMAP_RESULT.metadata.sources.map((source) => source.url),
    ]);
    track('ubenchx_csv_exported', { test: TEST });
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.heatmapPageAria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartControls={
          <Trn3Select
            id={`${ID}-scope`}
            label={t.heatmapScope}
            tooltip={t.heatmapScopeTooltip}
            value={kind}
            options={HEATMAP_KINDS.map((value) => ({ value, label: t.heatmapScopes[value] }))}
            onChange={(value) => {
              setKind(value);
              // A pinned cell belongs to the matrix it was pinned in.
              setPinned(null);
            }}
            test={TEST}
            control="scope"
          />
        }
      />

      <section className={styles.result}>
        <figure className="relative min-w-0" data-testid={`${ID}-figure`}>
          <Card className="relative">
            <ChartButtons
              chartId={ID}
              analyticsPrefix="ubenchx"
              hideZoomReset
              hidePngAspectRatio
              onExportCsv={csv}
              exportFileName={`InferenceX_${ID}_${kind}`}
              className="md:absolute md:z-10 md:mb-0"
            />
            <div id={ID} data-export-width="live" className="min-w-0">
              <figcaption className="md:pr-24">
                <Heading as="h2" level="card">
                  {t.heatmapTitles[kind]}
                  <HeadingQualifier>{t.qualifier}</HeadingQualifier>
                </Heading>
              </figcaption>

              <div className="mt-3 grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,40rem)_minmax(0,1fr)] lg:gap-8">
                <div className="min-w-0">
                  <HeatmapMatrix
                    key={kind}
                    t={t}
                    kind={kind}
                    pinned={pinned}
                    onPin={(cell) => {
                      setPinned(cell);
                      if (cell)
                        track('ubenchx_heatmap_cell_pinned', {
                          test: TEST,
                          scope: kind,
                          cell: `${cell.row}-${cell.column}`,
                        });
                    }}
                  />
                  <p
                    className="no-export mt-2 text-xs leading-4 text-muted-foreground"
                    data-testid={`${ID}-instructions`}
                  >
                    {t.heatmapInstructions}
                  </p>
                </div>
                <div
                  className="min-w-0 space-y-5 border-t border-border pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5"
                  data-testid={`${ID}-legend`}
                >
                  <div className="grid gap-3" data-testid={`${ID}-scales`}>
                    {kind === 'chip' ? (
                      <RampLegend
                        t={t}
                        scale="core_latency_cycles"
                        domain={scales.core_latency_cycles}
                        title={t.heatmapScales.core_latency_cycles}
                      />
                    ) : (
                      <>
                        <RampLegend
                          t={t}
                          scale="chip_latency_cycles"
                          domain={scales.chip_latency_cycles}
                          title={t.heatmapScales.chip_latency_cycles}
                          note={
                            kind === 'ultraserver'
                              ? t.offScale(formatCycles(offScale.min), formatCycles(offScale.max))
                              : undefined
                          }
                        />
                        <RampLegend
                          t={t}
                          scale="chip_bandwidth_gbps"
                          domain={scales.chip_bandwidth_gbps}
                          title={t.heatmapScales.chip_bandwidth_gbps}
                        />
                      </>
                    )}
                  </div>
                  <HeatmapKey t={t} kind={kind} />
                </div>
              </div>

              <Trn3Footer result={HEATMAP_RESULT} />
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
