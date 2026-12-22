'use client';

import { ArrowRight, RotateCcw } from 'lucide-react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

import { useReducedMotion } from '@/components/inference/replay/useReducedMotion';
import { Button } from '@/components/ui/button';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { rangeTickAnchorClass } from '@/components/ui/range-ticks';
import { Stat } from '@/components/ui/stat';
import { track } from '@/lib/analytics/analytics';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';
import { cn } from '@/lib/shared/utils';

import { type CaseKey, REPLAY_DATASET } from './agentx-session-replay-cases';
import {
  CONTEXT_CAP,
  type DisplayRow,
  type Frame,
  frameAt,
  LEAD_OUT_MS,
  nextChange,
  type Replay,
  REPLAYS,
} from './agentx-session-replay-model';
import { SEG } from './trace-flamegraph';

type Locale = 'en' | 'zh';

const TICKS = [64_000, 128_000, 192_000, 256_000];

function tokens(n: number): string {
  return n >= 1000 ? `${Number((n / 1000).toFixed(1))}k` : String(n);
}

function requestNumber(n: number): string {
  return String(n).padStart(2, '0');
}

interface CaseCopy {
  name: string;
  share: string;
  /** How common the pattern is across the dataset, for the footnote. */
  detail: string;
  /** One per entry in the case's `notes`. */
  notes: string[];
  /** Label beside the requests of the case's `callout` step. */
  callout?: string;
}

const STRINGS = {
  en: {
    eyebrow: 'Session Replay',
    replay: 'Replay',
    cases: 'Workload patterns',
    request: (range: string, total: number) => `Request ${range} / ${total}`,
    main: 'main',
    sub: (n: number) => `sub ${n}`,
    stats: {
      cached: 'From KV cache',
      fresh: 'Prefilled',
      output: 'Decoded',
      hit: 'Window cache hit',
    },
    axis: 'Context tokens per request',
    footnote: (first: number, last: number, total: number) =>
      `Requests ${first}–${last} of ${total} from one real session in the AgentX v1.0 256k dataset, with prompt content removed.`,
    open: 'Open this session',
    case: {
      steady: {
        name: 'Steady loop',
        share: '95.4% median hit',
        detail: 'The median v1.0 session serves 95.4% of its input from cache.',
        notes: [
          'Each request resends the whole conversation. What the server has already seen comes from KV cache.',
          'Only new tool results and instructions are prefilled. This window serves 95.9% of its input from cache.',
        ],
      },
      subagents: {
        name: 'Subagents',
        share: '44% of sessions',
        detail: '44% of v1.0 sessions use subagents, and 25% run three or more at once.',
        callout: 'cold cache',
        notes: [
          'The main agent works from a 66k-token context held in KV cache.',
          'Three subagents start in parallel with empty KV caches and prefill about 35k tokens each.',
          "Each subagent's next request reuses its own first request from cache.",
          'Subagent reports return to the main agent as 16k tokens of new input.',
        ],
      },
      prefixBreak: {
        name: 'Prefix break',
        share: '20% of sessions',
        detail:
          '20% of v1.0 sessions have a request that prefills 40k+ tokens again because an earlier part of the context changed.',
        callout: '117k prefilled again',
        notes: [
          'A 207k-token session, served almost entirely from KV cache.',
          'After a 30-minute pause, only the first 119k tokens match the previous request. The other 117k are prefilled again.',
          'Later requests go back to small prefills on top of the new prefix.',
        ],
      },
      largeInput: {
        name: 'Large input',
        share: '11% of sessions',
        detail:
          '11% of v1.0 sessions have a request that adds 40k+ new tokens on top of a cached context.',
        callout: '+82.6k new input',
        notes: [
          'The context grows by a few thousand tokens per request.',
          'One request adds 82.6k new tokens at once. The 103k before it still come from cache.',
          'From the next request on, those tokens come from cache too.',
        ],
      },
      compaction: {
        name: 'Compaction',
        share: '10% of sessions',
        detail:
          '10% of v1.0 sessions have a context above 100k tokens that drops by more than 60% and stays down.',
        callout: '252k → 75k',
        notes: [
          'The session nears the 256k context limit with almost every token in KV cache.',
          'After a 22-hour pause the context is compacted from 252k to 75k tokens. Only the first 63k still match the cache.',
          'The context grows again from the compacted base.',
        ],
      },
    } satisfies Record<CaseKey, CaseCopy> as Record<CaseKey, CaseCopy>,
  },
  zh: {
    eyebrow: '会话回放',
    replay: '重新播放',
    cases: '负载模式',
    request: (range: string, total: number) => `请求 ${range} / ${total}`,
    main: '主',
    sub: (n: number) => `子 ${n}`,
    stats: {
      cached: '来自 KV cache',
      fresh: '已 prefill',
      output: '已 decode',
      hit: '窗口 cache 命中率',
    },
    axis: '单请求 context token 数',
    footnote: (first: number, last: number, total: number) =>
      `AgentX v1.0 256k 数据集中一个真实会话的第 ${first}–${last} 个请求（共 ${total} 个），prompt 内容已移除。`,
    open: '查看该会话',
    case: {
      steady: {
        name: '稳定循环',
        share: '命中率中位数 95.4%',
        detail: 'v1.0 会话 cache 命中率的中位数为 95.4%。',
        notes: [
          '每个请求都会重新发送完整对话，服务端已处理过的部分直接从 KV cache 读取。',
          '只有新的工具结果和指令需要 prefill。这段窗口 95.9% 的 input 来自 cache。',
        ],
      },
      subagents: {
        name: 'Subagent',
        share: '44% 的会话',
        detail: 'v1.0 会话中 44% 使用 subagent，25% 同时运行三个及以上。',
        callout: '冷 cache',
        notes: [
          'main agent 基于 KV cache 中 66k token 的上下文继续工作。',
          '三个 subagent 并行启动，KV cache 为空，各自 prefill 约 35k token。',
          '每个 subagent 的下一个请求从 cache 复用自己的第一个请求。',
          'subagent 的结果作为 16k token 的新 input 返回 main agent。',
        ],
      },
      prefixBreak: {
        name: 'Prefix 失效',
        share: '20% 的会话',
        detail: 'v1.0 会话中 20% 至少有一个请求因前文发生变化而重新 prefill 40k 以上 token。',
        callout: '重新 prefill 117k',
        notes: [
          '一个 207k token 的会话，几乎全部从 KV cache 读取。',
          '暂停 30 分钟后，只有前 119k token 与上一个请求一致，其余 117k token 需要重新 prefill。',
          '之后的请求恢复为在新 prefix 之上的少量 prefill。',
        ],
      },
      largeInput: {
        name: '大段输入',
        share: '11% 的会话',
        detail: 'v1.0 会话中 11% 至少有一个请求在已缓存的上下文之上新增 40k 以上 token。',
        callout: '新增 82.6k input',
        notes: [
          '上下文每个请求增长几千 token。',
          '一个请求一次性新增 82.6k token，此前的 103k token 仍来自 cache。',
          '从下一个请求开始，这部分 token 也从 cache 读取。',
        ],
      },
      compaction: {
        name: '上下文压缩',
        share: '10% 的会话',
        detail: 'v1.0 会话中 10% 出现上下文从 100k token 以上下降超过 60% 且不再回升的情况。',
        callout: '252k → 75k',
        notes: [
          '会话接近 256k 上下文上限，几乎所有 token 都在 KV cache 中。',
          '暂停 22 小时后，上下文从 252k token 压缩到 75k token，只有前 63k token 仍能命中 cache。',
          '上下文在压缩后的基础上重新增长。',
        ],
      },
    } satisfies Record<CaseKey, CaseCopy> as Record<CaseKey, CaseCopy>,
  },
} as const;

function pct(n: number): string {
  return `${(n / CONTEXT_CAP) * 100}%`;
}

/** When a segment's animation starts and how long it runs, read by the rules in `motion.css`. */
function timing(at: number, ms: number, carry = 0): CSSProperties {
  return { '--at': `${at - LEAD_OUT_MS}ms`, '--ms': `${ms}ms`, '--carry': carry } as CSSProperties;
}

function Segment({
  value,
  color,
  className,
  minPx = 0,
  motion,
}: {
  value: number;
  color: string;
  className?: string;
  minPx?: number;
  motion: CSSProperties;
}) {
  return (
    <span
      className={cn('relative h-full shrink-0', className)}
      style={{
        ...motion,
        width: pct(value),
        minWidth: value > 0 ? minPx : 0,
        backgroundColor: color,
      }}
    />
  );
}

/** A wide prefill carries its label inside the bar; anything else gets it past the bar's end. */
const INSIDE_MIN = 0.25 * CONTEXT_CAP;

function Callout({ row, text, motion }: { row: DisplayRow; text: string; motion: CSSProperties }) {
  const inside = row.fresh >= INSIDE_MIN;
  return (
    <span
      data-testid="agentx-session-replay-callout"
      className={cn(
        'replay-callout absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-2xs leading-none font-medium',
        inside ? 'pl-1.5 text-black/75' : 'pl-1.5 text-foreground',
      )}
      style={{
        ...motion,
        left: inside ? pct(row.cached) : pct(row.cached + row.fresh + row.output),
      }}
    >
      {text}
    </span>
  );
}

function Row({
  row,
  replay,
  frame,
  label,
  callout,
}: {
  row: DisplayRow;
  replay: Replay;
  frame: Frame;
  label: string;
  callout?: string;
}) {
  const { start, prefill, decode, drawn } = replay.timeline[row.step];
  const playing = frame.phase === 'play';
  const active = playing && row.step === frame.step;
  return (
    <li className="flex h-(--row) items-center gap-2" data-testid="agentx-session-replay-row">
      <span
        className={cn(
          'min-w-12 shrink-0 whitespace-nowrap text-right text-xs leading-(--row) tabular-nums short:text-2xs',
          active ? 'font-semibold text-foreground' : 'text-muted-foreground',
          playing && row.step > frame.step ? 'opacity-60' : 'opacity-100',
        )}
      >
        {label}
      </span>
      <div className="relative flex h-[calc(var(--row)-0.25rem)] flex-1">
        <span
          className="replay-slot absolute inset-0 bg-foreground/5 opacity-0"
          style={timing(start, 150)}
        />
        <Segment
          value={row.cached}
          color={SEG.cached}
          className="replay-carry opacity-40"
          motion={timing(start, prefill - start, row.carry)}
        />
        <Segment
          value={row.fresh}
          color={SEG.uncached}
          minPx={2}
          className="replay-grow"
          motion={timing(prefill, decode - prefill)}
        />
        <Segment
          value={row.output}
          color={SEG.output}
          minPx={3}
          className="replay-grow"
          motion={timing(decode, drawn - decode)}
        />
        {callout ? <Callout row={row} text={callout} motion={timing(drawn, 300)} /> : null}
      </div>
    </li>
  );
}

export function AgentXSessionReplay({ locale }: { locale: Locale }) {
  const t = STRINGS[locale];
  const reducedMotion = useReducedMotion();
  const ref = useRef<HTMLOListElement>(null);
  const start = useRef<(index: number) => void>(undefined);
  const [caseIndex, setCaseIndex] = useState(0);
  const [frame, setFrame] = useState<Frame>(REPLAYS[0].restFrame);
  const [paused, setPaused] = useState(false);
  // Counts case starts, so the active tab's progress bar restarts with each one.
  const [run, setRun] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (reducedMotion || !node || typeof IntersectionObserver === 'undefined') return undefined;
    // One clock for the case on screen: `elapsed` is how much of its loop has been shown and
    // `since` is when the clock last started running (null while it is stopped). A loop is the
    // drawing plus the finished chart's hold; then the next case starts.
    let current = 0;
    let elapsed = 0;
    let since: number | null = null;
    let active = false;
    let played = false;
    let offscreen = false;
    let timer: number | undefined;
    const now = () => (since === null ? elapsed : elapsed + performance.now() - since);
    function tick() {
      const time = now();
      if (time >= REPLAYS[current].loop) {
        begin((current + 1) % REPLAYS.length);
        return;
      }
      const replay = REPLAYS[current];
      setFrame(frameAt(replay, time));
      const next = nextChange(replay, time) ?? replay.loop;
      timer = window.setTimeout(tick, next - time);
    }
    // Runs the clock only while the reader can see it.
    function update() {
      const running = active && !offscreen && document.visibilityState !== 'hidden';
      if (running && since === null) {
        since = performance.now();
        tick();
      } else if (!running && since !== null) {
        elapsed = now();
        since = null;
        clearTimeout(timer);
      }
      setPaused(active && !running);
    }
    function begin(index: number) {
      clearTimeout(timer);
      current = index;
      elapsed = 0;
      since = null;
      setCaseIndex(index);
      setFrame(REPLAYS[index].restFrame);
      setRun((count) => count + 1);
      update();
    }
    start.current = (index) => {
      played = true;
      active = true;
      begin(index);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        offscreen = !entry.isIntersecting;
        // First plays once half of the rows are on screen.
        if (!played && entry.intersectionRatio >= 0.5) start.current?.(current);
        else update();
      },
      { threshold: [0, 0.5] },
    );
    observer.observe(node);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
      clearTimeout(timer);
      start.current = undefined;
      setFrame(REPLAYS[current].restFrame);
      setPaused(false);
      setRun(0);
    };
  }, [reducedMotion]);

  const replay = REPLAYS[caseIndex];
  const copy = t.case[replay.key];
  const playing = run > 0;
  const select = (index: number) => {
    track('agentx_replay_case_selected', { case: REPLAYS[index].key });
    if (start.current) start.current(index);
    else {
      setCaseIndex(index);
      setFrame(REPLAYS[index].restFrame);
    }
  };

  const step = replay.data.steps[frame.step];
  const firstIndex = replay.rows.findIndex((row) => row.step === frame.step) + 1;
  const lastIndex = firstIndex + step.length - 1;
  const range =
    firstIndex === lastIndex
      ? requestNumber(firstIndex)
      : `${requestNumber(firstIndex)}–${requestNumber(lastIndex)}`;
  const shown = (n: number | null) => (n === null ? '–' : tokens(n));
  const first = replay.data.firstRequest;
  const prefix = locale === 'zh' ? '/zh' : '';

  const stats = [
    { key: 'cached', label: t.stats.cached, value: tokens(frame.cached), color: SEG.cached },
    { key: 'fresh', label: t.stats.fresh, value: shown(frame.fresh), color: SEG.uncached },
    { key: 'output', label: t.stats.output, value: shown(frame.output), color: SEG.output },
    {
      key: 'hit',
      label: t.stats.hit,
      value: frame.hit === null ? '–' : `${(frame.hit * 100).toFixed(1)}%`,
      color: null,
    },
  ];

  return (
    <figure
      className="border-b border-border/20 px-5 py-5 sm:px-6"
      data-testid="agentx-session-replay"
      data-replay={frame.phase}
      data-replay-case={replay.key}
      data-replay-paused={paused ? '' : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
          {t.eyebrow}
          {reducedMotion ? null : (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t.replay}
              data-testid="agentx-session-replay-restart"
              className={cn('-my-3.5 md:-my-2', frame.phase !== 'rest' && 'invisible')}
              onClick={() => {
                track('agentx_replay_restarted', { case: replay.key });
                start.current?.(caseIndex);
              }}
            >
              <RotateCcw aria-hidden="true" />
            </Button>
          )}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums font-medium">
          {t.request(range, replay.rows.length)}
        </p>
      </div>

      <div
        role="group"
        aria-label={t.cases}
        className="-mx-5 mt-3 flex snap-x gap-1.5 overflow-x-auto px-5 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0"
      >
        {REPLAYS.map((item, index) => {
          const selected = index === caseIndex;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={selected}
              data-testid="agentx-session-replay-case"
              onClick={() => select(index)}
              className={cn(
                'relative min-w-28 shrink-0 snap-start overflow-hidden rounded-md border px-2.5 pt-1.5 pb-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-w-0',
                selected
                  ? 'border-border/60 bg-foreground/5'
                  : 'border-border/20 hover:border-border/50 hover:bg-foreground/[0.03]',
              )}
            >
              <span
                className={cn(
                  'block truncate text-xs font-medium',
                  selected ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                {t.case[item.key].name}
              </span>
              <span className="block truncate text-2xs text-muted-foreground tabular-nums">
                {t.case[item.key].share}
              </span>
              {selected && playing ? (
                <span
                  key={run}
                  aria-hidden="true"
                  className="replay-progress absolute inset-x-0 bottom-0 h-0.5 origin-left bg-brand"
                  style={{ '--ms': `${item.loop}ms` } as CSSProperties}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      <p className="mt-3 min-h-10 lg:min-h-5 text-sm leading-5 text-foreground short:mt-2">
        {copy.notes[replay.noteAt[frame.step]]}
      </p>

      <p className="mt-3 ml-14 text-xs text-muted-foreground short:mt-1.5" aria-hidden="true">
        {t.axis}
      </p>
      <div className="relative mt-0.5" aria-hidden="true">
        <div className="pointer-events-none absolute inset-y-0 right-0 left-14">
          {TICKS.map((tick) => (
            <span
              key={tick}
              className="absolute inset-y-0 border-l border-border/20"
              style={{ left: pct(tick) }}
            />
          ))}
        </div>
        <div className="relative mb-1 ml-14 h-4 text-xs text-muted-foreground tabular-nums">
          {[0, ...TICKS].map((tick, index) => (
            <span
              key={tick}
              className={`absolute top-0 ${rangeTickAnchorClass(index, TICKS.length + 1)}`}
              style={{ left: pct(tick) }}
            >
              {tokens(tick)}
            </span>
          ))}
        </div>
        <ol ref={ref} className="replay-rows relative [--row:0.875rem] short:[--row:0.625rem]">
          {replay.displayRows.map((row, index) => (
            <Row
              key={`${replay.key}-${index}`}
              row={row}
              replay={replay}
              frame={frame}
              // A subagent's later requests sit under its first, without repeating the label.
              label={row.lane === null ? t.main : row.carry ? '' : t.sub(row.lane + 1)}
              callout={row.step === replay.data.callout ? copy.callout : undefined}
            />
          ))}
        </ol>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-border/20 pt-4 sm:grid-cols-4">
        {stats.map((stat) => (
          <Stat
            key={stat.key}
            valueFirst
            valueClassName="pl-3.5"
            value={stat.value}
            label={
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={cn('size-2 shrink-0', stat.key === 'cached' && 'opacity-40')}
                  style={stat.color ? { backgroundColor: stat.color } : undefined}
                />
                {stat.label}
              </span>
            }
          />
        ))}
      </dl>

      <figcaption className="mt-3 text-xs leading-5 text-muted-foreground">
        {t.footnote(first, first + replay.rows.length - 1, replay.data.totalRequests)} {copy.detail}{' '}
        <IntentPrefetchLink
          href={`${prefix}${AGENTX_ROUTE.path}/${REPLAY_DATASET}/conversations/${replay.data.convId}`}
          onClick={() => track('agentx_replay_session_opened', { case: replay.key })}
          className="inline-flex items-center gap-0.5 whitespace-nowrap text-brand hover:underline"
          data-testid="agentx-session-replay-open"
        >
          {t.open}
          <ArrowRight aria-hidden="true" className="size-3" />
        </IntentPrefetchLink>
      </figcaption>
    </figure>
  );
}
