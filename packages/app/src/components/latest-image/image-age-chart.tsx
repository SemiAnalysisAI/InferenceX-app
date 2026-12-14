'use client';

import { bisectCenter, curveLinear, pointer, utcFormat, utcTicks } from 'd3';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import { EmptyState } from '@/components/ui/empty-state';
import { Heading } from '@/components/ui/heading';
import { ResultContext } from '@/components/ui/result-context';
import { useImageAgeHistory } from '@/hooks/api/use-image-age-history';
import { track } from '@/lib/analytics/analytics';
import { D3Chart, type RenderContext } from '@/lib/d3-chart/D3Chart';
import type { ContinuousScale } from '@/lib/d3-chart/types';
import { exportToCsv } from '@/lib/export/csv-export';
import type { ImageAgePoint, ImageFilters } from './image-age';

const CHART_ID = 'current-image-age';

function utcTime(point: ImageAgePoint) {
  return Date.parse(`${point.date}T00:00:00Z`);
}

function AgePlot({ points, zh }: { points: ImageAgePoint[]; zh: boolean }) {
  const [selection, setSelection] = useState<{ index: number; pinned: boolean } | null>(null);
  const series = useMemo(
    () =>
      points.map((point) => ({
        x: utcTime(point),
        y: point.p90AgeDays ?? Number.NaN,
      })),
    [points],
  );
  const dates = series.map((point) => point.x);
  const activeIndex = Math.min(selection?.index ?? points.length - 1, points.length - 1);
  const formatDate = utcFormat(zh ? '%-m月%-d日' : '%b %-d');

  function highlight({ layout, xScale, height }: RenderContext) {
    const x = (xScale as ContinuousScale)(dates[activeIndex]);
    layout.g
      .selectAll<SVGLineElement, number>('.age-ruler')
      .data(selection ? [x] : [])
      .join('line')
      .attr('class', 'age-ruler stroke-foreground')
      .attr('stroke-opacity', 0.35)
      .attr('pointer-events', 'none')
      .attr('x1', x)
      .attr('x2', x)
      .attr('y1', 0)
      .attr('y2', height);
    layout.g
      .selectAll<SVGCircleElement, (typeof series)[number]>('circle.point')
      .attr('r', (point) => (point.x === dates[activeIndex] ? 4 : 2))
      .attr('stroke-width', (point) => (point.x === dates[activeIndex] ? 2 : 0));
  }

  function inspect(ctx: RenderContext) {
    const { layout, xScale } = ctx;
    const indexAt = (event: PointerEvent) =>
      bisectCenter(dates, (xScale as ContinuousScale).invert(pointer(event, layout.g.node())[0]));
    layout.svg
      .attr('role', 'img')
      .attr('tabindex', 0)
      .attr('aria-describedby', 'image-age-help')
      .attr(
        'aria-label',
        zh
          ? '过去 90 天的 P90 镜像提交年龄，横轴为日期，纵轴为天数。'
          : 'P90 image submission age over the past 90 days. X-axis: date. Y-axis: days.',
      )
      .on('pointermove.age', (event: PointerEvent) => {
        const index = indexAt(event);
        setSelection((prev) =>
          prev?.pinned || prev?.index === index ? prev : { index, pinned: false },
        );
      })
      .on('pointerleave.age', () => setSelection((prev) => (prev?.pinned ? prev : null)))
      .on('click.age', (event: PointerEvent) => {
        const index = indexAt(event);
        setSelection((prev) =>
          prev?.pinned && prev.index === index ? null : { index, pinned: true },
        );
        track('current_image_history_day_clicked', { date: points[index].date });
      })
      .on('keydown.age', (event: KeyboardEvent) => {
        if (event.key === 'Escape') return setSelection(null);
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const step = event.key === 'ArrowLeft' ? -1 : 1;
        setSelection((prev) => ({
          index: Math.max(
            0,
            Math.min(points.length - 1, (prev?.index ?? points.length - 1) + step),
          ),
          pinned: true,
        }));
      });
    highlight(ctx);
  }

  const active = points[activeIndex];
  const fullDate = new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return (
    <>
      <D3Chart
        chartId={`${CHART_ID}-plot`}
        data={series}
        dataIdentity={JSON.stringify([zh, points])}
        displayIdentity={String(selection?.index)}
        height={250}
        margin={{ top: 16, right: 32, bottom: 36, left: 56 }}
        grabCursor={false}
        watermark="none"
        clipContent={false}
        transitionDuration={0}
        xScale={{ type: 'linear', domain: [dates[0], dates.at(-1)!], nice: false }}
        yScale={{
          type: 'linear',
          domain: [0, Math.max(1, ...points.map((p) => p.p90AgeDays ?? 0))],
        }}
        xAxis={{
          tickValues: (scale) =>
            utcTicks(
              new Date(dates[0]),
              new Date(dates.at(-1)!),
              scale.range()[1] < 440 ? 3 : 6,
            ).map(Number),
          tickFormat: (value) => formatDate(new Date(Number(value))),
        }}
        yAxis={{ label: zh ? '天' : 'Days', grid: true, tickCount: 4 }}
        layers={[
          {
            type: 'line',
            lines: { p90: series },
            config: {
              getColor: () => 'var(--primary)',
              curve: curveLinear,
              isDefined: (p) => Number.isFinite(p.y),
            },
          },
          {
            type: 'point',
            data: series.filter((p) => Number.isFinite(p.y)),
            config: {
              getX: (p) => p.x,
              getY: (p) => p.y,
              getCx: (p) => p.x,
              getCy: (p) => p.y,
              getColor: () => 'var(--primary)',
              stroke: 'var(--background)',
              getRadius: () => 2,
            },
          },
        ]}
        onRender={inspect}
        onDisplayUpdate={highlight}
      />
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p
          className="min-h-5 text-xs text-muted-foreground tabular-nums"
          aria-live="polite"
          data-testid="image-age-readout"
        >
          {active && (
            <>
              {fullDate.format(dates[activeIndex])} ·{' '}
              <span className="text-base font-semibold text-foreground">
                P90 {dayLabel(active.p90AgeDays, zh)}
              </span>{' '}
              · {active.configurationCount} {zh ? '个配置' : 'configurations'}
            </>
          )}
        </p>
        <p
          id="image-age-help"
          className="no-export ml-auto text-right text-2xs leading-4 text-muted-foreground"
        >
          {zh
            ? '悬停查看每日数值，点击或按左右方向键固定，按 Esc 取消固定'
            : 'Hover to inspect. Click or use the arrow keys to pin a day. Press Esc to clear.'}
        </p>
      </div>
    </>
  );
}

function dayLabel(days: number | null, zh: boolean) {
  return days === null ? (zh ? '暂无数据' : 'No data') : `${days}${zh ? ' 天' : 'd'}`;
}

export function ImageAgeChart({
  filters,
  summary,
  locale,
}: {
  filters: ImageFilters;
  summary: ImageAgePoint;
  locale: 'en' | 'zh';
}) {
  const zh = locale === 'zh';
  const { data, isLoading, error, refetch, isFetching } = useImageAgeHistory(
    filters,
    summary.date,
    true,
  );
  const points = data?.ageHistory ?? [];
  const hasData = points.some((p) => p.p90AgeDays !== null);
  const filename = `${CHART_ID}-${summary.date}`;

  return (
    <section className="mb-6" aria-labelledby="image-age-title" data-testid="image-age-panel">
      <Card id={CHART_ID}>
        <div className="grid grid-cols-[1fr_auto] items-baseline gap-3">
          <Heading as="h2" level="card" id="image-age-title">
            {zh ? 'P90 最旧镜像' : 'P90 oldest image'}
          </Heading>
          <p
            className="text-xl font-medium whitespace-nowrap tabular-nums"
            data-testid="image-age-p90"
          >
            {dayLabel(summary.p90AgeDays, zh)}
          </p>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {zh
            ? `当前筛选下 ${summary.configurationCount} 个配置的提交年龄第 90 百分位，按最近秩法计算。年龄指距上次成功提交的天数，不是镜像构建时间。`
            : `90th-percentile submission age across ${summary.configurationCount} filtered configurations, using nearest rank. Age is days since the last successful submission, not the image build date.`}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{zh ? '过去 90 天 · UTC' : 'Past 90 days · UTC'}</p>
          {hasData && !isLoading && !error && (
            <ChartButtons
              chartId={CHART_ID}
              className="mb-0"
              hideZoomReset
              analyticsPrefix="current_image_history"
              exportFileName={filename}
              onExportCsv={() =>
                exportToCsv(
                  filename,
                  ['date_utc', 'p90_age_days', 'configuration_count'],
                  points.map((p) => [p.date, p.p90AgeDays, p.configurationCount]),
                )
              }
            />
          )}
        </div>
        <div className="min-w-0">
          {isLoading ? (
            <EmptyState bare role="status" className="py-16">
              {zh ? '正在加载历史数据……' : 'Loading history…'}
            </EmptyState>
          ) : error ? (
            <div className="py-10 text-center" data-testid="image-age-error">
              <p className="mb-3 text-sm text-destructive">
                {zh
                  ? '历史数据加载失败，当前指标和镜像表仍可查看。'
                  : 'History could not be loaded. The current metric and image table remain available.'}
              </p>
              <Button
                variant="outline"
                disabled={isFetching}
                onClick={() => {
                  track('current_image_history_retry_clicked');
                  void refetch();
                }}
              >
                {zh ? '重试' : 'Retry'}
              </Button>
            </div>
          ) : hasData ? (
            <AgePlot key={JSON.stringify([filters, summary.date])} points={points} zh={zh} />
          ) : (
            <EmptyState bare className="py-16">
              {zh
                ? '当前筛选下，过去 90 天没有历史记录'
                : 'No historical observations for these filters in the past 90 days'}
            </EmptyState>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {zh
            ? '历史曲线只统计下表中的配置，按每日已知的最近成功提交重建。无新提交时年龄继续增加；新配置从首次提交当天起计入。'
            : 'History tracks the configurations in the table below, using the latest successful submission known on each day. Ages increase on days without submissions; new configurations enter on their first submission date.'}
        </p>
        <div className="mt-3">
          <ResultContext
            locale={locale}
            layout="footer"
            date={summary.date}
            source="SemiAnalysis InferenceX™"
          />
        </div>
      </Card>
      <div className="max-h-0 overflow-hidden">
        <div id={`${CHART_ID}-export`} className="p-4" />
      </div>
    </section>
  );
}
