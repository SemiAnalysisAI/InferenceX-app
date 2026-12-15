'use client';

import { ArrowRight, ChevronDown, Timer } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { track } from '@/lib/analytics/analytics';
import { useDialogCloseTracking } from '@/lib/analytics/use-dialog-close-tracking';
import { useLocale } from '@/lib/i18n/use-locale';
import { deadlineChoices } from './deadline-choices';
import { engineLabel } from './engines';
import { cost, figures } from './format';
import { hardwareLabel } from './hardware';
import { positive, type VideoPoint } from './metrics';
import { shortTierName } from './VideoCostContext';
import { precisionOf } from './precision';
import type { ResultCell, ResultsState } from './results';
import { resultsPointKey, type CostBasis } from './results-chart';

const STRINGS = {
  en: {
    find: 'Find by time',
    title: 'Find a deployment',
    deadline: 'Maximum wait per video',
    waitHelp: 'Request sent → file downloaded. Excludes playback.',
    seconds: 'seconds',
    invalid: 'Enter a positive number of seconds.',
    costBasis: 'Cost per clip',
    participating: 'GPUs used',
    allocated: 'Full allocation',
    prices: 'Edit pricing for this page',
    measured: (met: number, all: number) =>
      `${met} of ${all} deployments delivered all 20 clips in time.`,
    coverage: (n: number) => `${n} with a cost estimate.`,
    empty: 'No complete set of verified delivery times for these filters.',
    tryTime: (s: number) => `Try ${s} s`,
    cheapest: 'Lowest cost',
    fastest: 'Fastest median',
    both: 'Fastest and lowest cost',
    cost: 'Est. cost',
    median: 'Median',
    slowest: 'Slowest',
    noPrice: 'No price',
    reserved: (n: number) => `${n} reserved`,
    compare: 'Compare clips',
    reference: 'Compare to reference',
    more: (n: number) => `Compare another deployment (${n})`,
    compareWith: (gpu: string) => `Compare with ${gpu}`,
    scale: 'Bars show the slowest delivery against your limit.',
    note: 'Verified, approved runs at one request at a time. Includes engines off the chart. Excludes lossy optimizations. Future times may vary.',
  },
  zh: {
    find: '按时限选',
    title: '按时限选择部署',
    deadline: '每条视频最长等待时间',
    waitHelp: '从发出请求到视频下载完成，不含播放时长。',
    seconds: '秒',
    invalid: '请输入大于零的秒数。',
    costBasis: '每条视频成本',
    participating: '参与 GPU',
    allocated: '全部分配 GPU',
    prices: '编辑本页价格',
    measured: (met: number, all: number) =>
      `${all} 种部署中有 ${met} 种在时限内交付了全部 20 条视频。`,
    coverage: (n: number) => `其中 ${n} 种有成本估算。`,
    empty: '当前筛选条件下没有交付时间完整且已核验的部署。',
    tryTime: (s: number) => `试试 ${s} 秒`,
    cheapest: '成本最低',
    fastest: '耗时中位数最短',
    both: '耗时中位数最短且成本最低',
    cost: '单条估价',
    median: '中位数',
    slowest: '最慢一条',
    noPrice: '暂无报价',
    reserved: (n: number) => `预留 ${n} 张`,
    compare: '对比视频',
    reference: '与参考视频对比',
    more: (n: number) => `对比其他部署（${n}）`,
    compareWith: (gpu: string) => `与 ${gpu} 对比`,
    scale: '横条表示最慢一次交付耗时占时限的比例。',
    note: '仅统计已核验、获批准、每次处理一个请求且未使用有损优化的部署，包括图中未显示的引擎。实际交付耗时可能变化。',
  },
};

const gpu = (cell: ResultCell) =>
  [
    hardwareLabel(cell.point.hardwareKey ?? ''),
    cell.point.participating && `×${cell.point.participating}`,
  ]
    .filter(Boolean)
    .join(' ');

interface FinderProps {
  workload: string;
  cells: ResultCell[];
  state: ResultsState;
  prices: () => ReactNode;
  onCompare: (seconds: number, point: VideoPoint, against: string) => void;
}

export default function VideoDeploymentFinder(props: FinderProps) {
  const s = STRINGS[useLocale()];
  const [open, setOpen] = useState(false);
  const [basis, setBasis] = useState<CostBasis>('participating');
  const compared = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useDialogCloseTracking(open, 'video_results_finder_closed');
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="border-brand-fill/40 text-brand-fill shadow-none max-sm:min-w-11 max-sm:border-transparent max-sm:has-[>svg]:px-1"
          title={s.title}
          data-testid="results-find"
          onClick={() => {
            compared.current = false;
            track('video_results_finder_opened');
          }}
        >
          <Timer aria-hidden="true" className="max-[350px]:hidden" />
          {s.find}
        </Button>
      </DialogTrigger>
      <DialogContent
        data-testid="results-find-dialog"
        className="top-[max(3dvh,50dvh-20rem)] flex max-h-[min(94dvh,47dvh+20rem)] w-[calc(100%-1rem)] translate-y-0 flex-col gap-3 overflow-y-auto bg-card p-4 sm:max-w-xl sm:gap-4 sm:p-6"
        onOpenAutoFocus={(e) => {
          // Don't open a phone keyboard until the reader chooses a custom time.
          e.preventDefault();
          titleRef.current?.focus();
        }}
        onCloseAutoFocus={(e) => {
          if (compared.current) e.preventDefault();
        }}
      >
        <div className="space-y-1 pr-6">
          <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none">
            {s.title}
          </DialogTitle>
          <DialogDescription>{props.workload}</DialogDescription>
        </div>
        <Choices
          {...props}
          basis={props.state.costTier === 'e' ? 'participating' : basis}
          onBasisChange={setBasis}
          onCompare={(seconds, point, against) => {
            compared.current = true;
            setOpen(false);
            props.onCompare(seconds, point, against);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function Choices({
  cells,
  state,
  prices,
  onCompare,
  basis,
  onBasisChange,
}: FinderProps & { basis: CostBasis; onBasisChange: (value: CostBasis) => void }) {
  const locale = useLocale();
  const s = STRINGS[locale];
  const [raw, setRaw] = useState(String(state.deadlineSeconds));
  const [edit, setEdit] = useState(false);
  const deadline = Number(raw);
  const valid = positive(deadline);
  const choices = deadlineChoices(cells, valid ? deadline : 0, state.costTier);
  const byKey = new Map(cells.map((cell) => [resultsPointKey(cell), cell]));
  const priced = choices[basis];
  const fastest = byKey.get(choices.byTime[0] ?? '');
  const cheapest = byKey.get(priced[0] ?? '');
  const two = cheapest && cheapest !== fastest;
  const others = choices.byTime.filter((key) => key !== priced[0] && key !== choices.byTime[0]);
  const next = choices.quickestMax && Math.ceil(choices.quickestMax * 10) / 10;
  const pair = (candidate: ResultCell, baseline?: ResultCell) => {
    track('video_results_finder_compared', {
      deadline,
      basis,
      gpu: candidate.point.hardwareKey,
      cost_tier: state.costTier,
    });
    onCompare(deadline, candidate.point, baseline ? resultsPointKey(baseline) : 'reference');
  };
  const dollars = (cell: ResultCell) => cost(cell.cost[basis]?.perVideo) ?? s.noPrice;

  const seconds = (time: number) => {
    const rounded = figures(time);
    // A 157.56 s delivery rounded to 158 s mustn't appear to miss a 157.6 s limit.
    return Number(rounded.replaceAll(',', '')) > deadline ? `≤ ${deadline} s` : `${rounded} s`;
  };
  const runtime = ({ metadata, point }: ResultCell) =>
    [
      metadata.engine && engineLabel(metadata.engine),
      precisionOf(point).toUpperCase(),
      positive(point.allocated) &&
        (basis === 'allocated' || point.allocated !== point.participating) &&
        s.reserved(point.allocated),
    ]
      .filter(Boolean)
      .join(' · ');

  const choice = (cell: ResultCell, label: string) => (
    <div
      className="flex min-w-0 flex-1 flex-col rounded-lg bg-brand-fill/8 p-3 sm:p-4"
      data-choice={resultsPointKey(cell)}
    >
      <p className="text-xs font-semibold text-brand-fill">{label}</p>
      <h3 className="mt-1 text-lg font-semibold tracking-tight">{gpu(cell)}</h3>
      <p className="flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {runtime(cell)}
      </p>
      <dl className="mt-3 grid grid-cols-[1fr_auto] items-baseline gap-1 text-xs tabular-nums [overflow-wrap:anywhere] max-[360px]:grid-cols-1 max-[360px]:gap-0.5">
        <dt>{s.cost}</dt>
        <dd className="text-right text-sm font-semibold max-[360px]:text-left sm:text-base">
          {dollars(cell)}
        </dd>
        <dt>{s.median}</dt>
        <dd className="text-right text-sm font-semibold max-[360px]:text-left sm:text-base">
          {seconds(cell.deliveryP50!)}
        </dd>
        <dt>{s.slowest}</dt>
        <dd className="text-right text-sm font-semibold max-[360px]:text-left">
          {seconds(cell.deliveryMax!)}
        </dd>
      </dl>
      <div
        aria-hidden="true"
        title={s.scale}
        className="mt-2 h-1.5 overflow-hidden rounded bg-brand-fill/15"
      >
        <div
          className="h-full rounded bg-brand-fill"
          style={{ width: `${(100 * cell.deliveryMax!) / deadline}%` }}
        />
      </div>
    </div>
  );
  return (
    <>
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <label htmlFor="results-find-deadline" className="text-sm font-medium">
            {s.deadline}
          </label>
          <span id="results-find-wait" className="text-xs text-balance text-muted-foreground">
            {s.waitHelp}
          </span>
        </div>
        <div className="flex gap-2">
          <div className="relative w-20 self-start min-[365px]:w-24 sm:w-28">
            <Input
              id="results-find-deadline"
              data-testid="results-find-deadline"
              inputMode="decimal"
              type="number"
              min={0}
              step="any"
              aria-label={`${s.deadline} (${s.seconds})`}
              aria-describedby="results-find-wait"
              className="pr-7 tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              value={raw}
              aria-invalid={!valid}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setRaw(e.target.value)}
            />
            <span
              className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground"
              aria-hidden="true"
            >
              s
            </span>
          </div>
          <SegmentedToggle
            value={String(deadline)}
            size="default"
            role="group"
            className="flex-1 flex-nowrap"
            buttonClassName="flex-auto whitespace-nowrap px-0 min-[365px]:px-1 sm:px-3"
            activeButtonClassName="bg-foreground text-background"
            options={[30, 60, 120, 180].map((v) => ({
              value: String(v),
              label: `${v} s`,
              testId: `results-find-${v}`,
            }))}
            ariaLabel={s.deadline}
            onValueChange={setRaw}
          />
        </div>
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-1">
          <span className="text-sm font-medium">{s.costBasis}</span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-expanded={edit}
            aria-label={`${shortTierName(state.costTier, locale)} · ${s.prices}`}
            data-testid="results-find-price"
            className="text-brand-fill"
            onClick={() => setEdit(!edit)}
          >
            {shortTierName(state.costTier, locale)} <ChevronDown aria-hidden="true" />
          </Button>
        </div>
        {state.costTier !== 'e' && (
          <SegmentedToggle
            value={basis}
            role="group"
            ariaLabel={s.costBasis}
            className="w-full"
            activeButtonClassName="bg-foreground text-background"
            buttonClassName="flex-auto"
            options={(['participating', 'allocated'] as const).map((value) => ({
              value,
              label: s[value],
              testId: `results-find-${value}`,
            }))}
            onValueChange={onBasisChange}
          />
        )}
        {edit && <div className="space-y-2 border-b border-border/30 py-3">{prices()}</div>}
      </div>
      <div role="status" className="space-y-2">
        <p className="text-sm" data-testid="results-find-count">
          {valid
            ? choices.measured > 0
              ? s.measured(choices.byTime.length, choices.measured)
              : s.empty
            : s.invalid}
          {priced.length < choices.byTime.length && ` ${s.coverage(priced.length)}`}
        </p>
        {fastest && (
          <div className="flex gap-2 sm:gap-3">
            {two && choice(cheapest, s.cheapest)}
            {choice(fastest, cheapest === fastest ? s.both : s.fastest)}
          </div>
        )}
      </div>
      {fastest ? (
        <>
          <Button
            type="button"
            variant="brand"
            data-testid="results-find-compare"
            onClick={() => pair(fastest, two ? cheapest : undefined)}
          >
            {two ? s.compare : s.reference} <ArrowRight aria-hidden="true" />
          </Button>
          {others.length > 0 && (
            <details className="text-xs">
              <summary className="-my-2 cursor-pointer py-2 font-medium text-brand-fill">
                {s.more(others.length)}
              </summary>
              <div className="divide-y divide-border/30">
                <p className="py-2 text-muted-foreground">{s.compareWith(gpu(fastest))}</p>
                {others.map((key) => {
                  const item = byKey.get(key)!;
                  return (
                    <button
                      key={key}
                      type="button"
                      data-match={key}
                      onClick={() => pair(item, fastest)}
                      title={s.compareWith(gpu(fastest))}
                      className="flex w-full items-center gap-2 rounded-md px-1 py-2 text-left hover:bg-accent"
                    >
                      <span className="min-w-0 flex-1">
                        <b>{gpu(item)}</b>
                        <span className="block text-muted-foreground">{runtime(item)}</span>
                      </span>
                      <span className="text-right tabular-nums">
                        <b>{dollars(item)}</b>
                        <span className="block text-muted-foreground">
                          {s.median} {seconds(item.deliveryP50!)}
                        </span>
                      </span>
                      <span className="sr-only">{s.compareWith(gpu(fastest))}</span>
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </button>
                  );
                })}
              </div>
            </details>
          )}
        </>
      ) : valid && next ? (
        <Button
          variant="outline"
          type="button"
          data-testid="results-find-next"
          onClick={() => setRaw(String(next))}
        >
          {s.tryTime(next)}
        </Button>
      ) : null}
      <p className="text-xs leading-relaxed text-muted-foreground">
        {fastest && `${s.scale} `}
        {s.note}
      </p>
    </>
  );
}
