'use client';

import { ArrowRight, RotateCcw, SkipForward } from 'lucide-react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

import { useReducedMotion } from '@/components/inference/replay/useReducedMotion';
import { Button } from '@/components/ui/button';
import { rangeProgressStyle } from '@/components/ui/control-styles';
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
import { localeNumber } from './format';
import { SEG } from './trace-palette';
import styles from './trace.module.css';

type Locale = 'en' | 'zh';

const TICKS = [64_000, 128_000, 192_000, 256_000];
const AXIS_DIVISIONS = CONTEXT_CAP / 8_000;

function tokens(n: number): string {
  return n >= 1000 ? `${Number((n / 1000).toFixed(1))}k` : String(n);
}

function requestNumber(n: number): string {
  return String(n).padStart(2, '0');
}

/** Each stop is a replay step. A heavier tick indicates concurrent requests. */
function RequestScale({ replay, step }: { replay: Replay; step: number }) {
  const last = replay.timeline.length - 1;
  return (
    <span aria-hidden="true" className="absolute inset-x-[10px] top-1/2 h-4 -translate-y-1/2">
      <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
      <span className="absolute top-1/2 left-0 h-px w-(--range-progress) bg-brand" />
      <svg width="100%" height="16" className="overflow-visible" data-testid="agentx-request-scale">
        {replay.data.steps.map((requests, index) => {
          const x = `${last > 0 ? (index / last) * 100 : 0}%`;
          const inset = index === 0 || index === last || (index + 1) % 5 === 0 ? 0 : 4;
          return (
            <line
              key={index}
              x1={x}
              x2={x}
              y1={inset}
              y2={16 - inset}
              stroke={index <= step ? 'var(--brand)' : 'var(--muted-foreground)'}
              strokeWidth={requests.length > 1 ? 3 : 1}
            />
          );
        })}
      </svg>
    </span>
  );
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
    eyebrow: 'Session replay',
    replay: 'Replay',
    finish: 'Show final request',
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
    window: 'Window',
    stepTokens: (range: string) =>
      `Tokens · ${range.includes('–') ? 'Requests' : 'Request'} ${range}`,
    readout: { cached: 'Cached', fresh: 'Prefill', output: 'Decode', hit: 'Cache hit' },
    axis: 'Context tokens per request',
    footnote: (first: number, last: number, total: number) =>
      `Requests ${first}–${last} of ${total} from one real session in the AgentX v1.0 256k dataset, with prompt content removed.`,
    open: 'Open trace',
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
    finish: '查看最后一个请求',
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
    window: '窗口累计',
    stepTokens: (range: string) => `请求 ${range} 的 token 数`,
    readout: { cached: '缓存', fresh: '预填充', output: '解码', hit: '命中率' },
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

/** Each column is a request in chronological order, on the same 256k scale as the replay. */
function Pattern({ replay }: { replay: Replay }) {
  const spans = (part: keyof typeof SEG) =>
    replay.rows
      .map(({ cached, fresh, output }, i) => {
        const input = cached + fresh;
        const start = part === 'cached' ? 0 : part === 'uncached' ? cached : input;
        const end = part === 'cached' ? cached : part === 'uncached' ? input : input + output;
        return `M${3 * i + 1.5} ${CONTEXT_CAP - start}V${CONTEXT_CAP - end}`;
      })
      .join('');

  return (
    <svg
      viewBox={`0 0 ${replay.rows.length * 3} ${CONTEXT_CAP}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className="h-5 w-6 min-w-5 @min-[20rem]:w-7 @min-[22rem]:w-9 @min-[25rem]:h-6 @min-[25rem]:w-16"
      fill="none"
      strokeWidth="2"
    >
      <path stroke={SEG.cached} d={spans('cached')} />
      <path stroke={SEG.uncached} d={spans('uncached')} />
      <path stroke={SEG.output} d={spans('output')} />
    </svg>
  );
}

/** When a segment's animation starts and how long it runs, read by the rules in `motion.css`. */
function timing(at: number, ms: number, carry = 0): CSSProperties {
  return { '--at': `${at - LEAD_OUT_MS}ms`, '--ms': `${ms}ms`, '--carry': carry } as CSSProperties;
}

function Segment({
  value,
  color,
  className,
  motion,
}: {
  value: number;
  color: string;
  className?: string;
  motion: CSSProperties;
}) {
  if (!value) return null;
  return (
    <span
      className={cn('relative h-full shrink-0', className)}
      style={{ ...motion, width: pct(value), backgroundColor: color }}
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
        inside ? 'ml-1 bg-(--ix-series-b) text-white' : 'pl-1.5 text-foreground',
      )}
      style={{
        ...motion,
        left: inside ? pct(row.cached) : pct(row.cached + row.fresh + row.output),
      }}
    >
      {inside ? (
        <>
          <span className="@min-[32rem]:hidden">+{tokens(row.fresh)}</span>
          <span className="hidden @min-[32rem]:inline">{text}</span>
        </>
      ) : (
        text
      )}
    </span>
  );
}

function Row({
  row,
  replay,
  frame,
  label,
  onPick,
  callout,
}: {
  row: DisplayRow;
  replay: Replay;
  frame: Frame;
  label: string;
  onPick: (step: number) => void;
  callout?: string;
}) {
  const { start, prefill, decode, drawn } = replay.timeline[row.step];
  const playing = frame.phase === 'play';
  const active = row.step === frame.step;
  return (
    <li
      className={cn(
        'flex h-(--row) cursor-pointer items-center gap-2 select-none hover:bg-accent/80',
        active && styles.cursor,
      )}
      data-testid="agentx-session-replay-row"
      data-current={active || undefined}
      onPointerUp={(event) => {
        if (event.button === 0) onPick(row.step);
      }}
    >
      <span
        className={cn(
          'flex w-12 shrink-0 items-center justify-between whitespace-nowrap text-xs leading-(--row) tabular-nums short:text-2xs',
          active ? 'font-semibold text-foreground' : 'text-muted-foreground',
          playing && row.step > frame.step ? 'opacity-60' : 'opacity-100',
        )}
      >
        <span className="pl-0.5 text-2xs">{label}</span>
        {requestNumber(row.ordinal)}
      </span>
      <div className="relative flex h-[calc(var(--row)-0.25rem)] flex-1">
        <span
          className="replay-slot absolute inset-0 bg-foreground/5 opacity-0"
          style={timing(start, 150)}
        />
        <Segment
          value={row.cached}
          color={SEG.cached}
          className={cn('replay-carry', styles.cache)}
          motion={timing(start, prefill - start, row.carry)}
        />
        <Segment
          value={row.fresh}
          color={SEG.uncached}
          className={cn('replay-grow', styles.prefill)}
          motion={timing(prefill, decode - prefill)}
        />
        <Segment
          value={row.output}
          color={SEG.output}
          className={cn('replay-grow', styles.decode)}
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
  const start = useRef<(index: number | null) => void>(undefined);
  const [caseIndex, setCaseIndex] = useState(0);
  const [frame, setFrame] = useState<Frame>(REPLAYS[0].restFrame);
  const [paused, setPaused] = useState(false);
  // Counts case starts, so the active tab's progress bar restarts with each one.
  const [run, setRun] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (reducedMotion || !node) return undefined;
    // Only play on request. Keep the chosen session and its source link stable at the end.
    let current = 0;
    let elapsed = 0;
    let since: number | null = null;
    let active = false;
    let offscreen = false;
    let timer: number | undefined;
    const now = () => (since === null ? elapsed : elapsed + performance.now() - since);
    function tick() {
      const time = now();
      if (time >= REPLAYS[current].duration) {
        finish();
        return;
      }
      const replay = REPLAYS[current];
      setFrame(frameAt(replay, time));
      const next = nextChange(replay, time) ?? replay.duration;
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
    function finish() {
      clearTimeout(timer);
      active = false;
      since = null;
      setFrame(REPLAYS[current].restFrame);
      setPaused(false);
    }
    start.current = (index) => {
      if (index === null) {
        finish();
        return;
      }
      clearTimeout(timer);
      active = true;
      current = index;
      elapsed = 0;
      since = null;
      setCaseIndex(index);
      setFrame(REPLAYS[index].restFrame);
      setRun((count) => count + 1);
      update();
    };
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((entries) => {
            const entry = entries.at(-1);
            if (!entry) return;
            offscreen = !entry.isIntersecting;
            update();
          });
    observer?.observe(node);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', update);
      start.current = undefined;
      if (active) finish();
      setRun(0);
    };
  }, [reducedMotion]);

  const replay = REPLAYS[caseIndex];
  const copy = t.case[replay.key];
  const playing = frame.phase !== 'rest';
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
  const shown = (n: number | null) => (n === null ? '–' : localeNumber(n, locale));
  const first = replay.data.firstRequest;
  const prefix = locale === 'zh' ? '/zh' : '';

  const stats = [
    {
      key: 'hit',
      label: t.stats.hit,
      value: frame.hit === null ? '–' : `${(frame.hit * 100).toFixed(1)}%`,
      color: null,
    },
    { key: 'cached', label: t.stats.cached, value: shown(frame.cached), color: SEG.cached },
    { key: 'fresh', label: t.stats.fresh, value: shown(frame.fresh), color: SEG.uncached },
    { key: 'output', label: t.stats.output, value: shown(frame.output), color: SEG.output },
  ] as const;

  const requestLabel = t.request(range, replay.rows.length);
  function seek(index: number) {
    start.current?.(null);
    // A step can contain multiple parallel requests. Use the same completed frame as playback.
    const complete = frameAt(replay, replay.timeline[index].end - 1);
    setFrame({ ...complete, phase: 'rest' });
  }

  function trackSeek(nextStep: number) {
    track('agentx_replay_request_selected', { case: replay.key, step: nextStep });
  }

  // A direct shortcut to the same selection as the larger, keyboard-accessible range input.
  function pickRow(nextStep: number) {
    seek(nextStep);
    trackSeek(nextStep);
  }

  return (
    <figure
      className="@container min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1"
      data-testid="agentx-session-replay"
      data-replay={frame.phase}
      data-replay-case={replay.key}
      data-replay-paused={paused ? '' : undefined}
    >
      <div className={cn(styles.instrument, 'px-3 pt-3 pb-1 sm:px-5 sm:pt-4')}>
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2">
          <h2 className="text-base font-semibold tracking-heading sm:text-xl">
            <span className="block text-xs font-medium tracking-normal text-muted-foreground">
              {t.eyebrow}
            </span>
            {copy.name}
          </h2>
          <div className="flex items-center gap-1 text-xs font-medium tabular-nums text-muted-foreground">
            <IntentPrefetchLink
              href={`${prefix}${AGENTX_ROUTE.path}/${REPLAY_DATASET}/conversations/${replay.data.convId}`}
              onClick={() => track('agentx_replay_session_opened', { case: replay.key })}
              className="inline-flex min-h-11 items-center gap-1 text-brand hover:underline"
              data-testid="agentx-session-replay-open"
            >
              {t.open}
              <ArrowRight aria-hidden="true" className="size-4" />
            </IntentPrefetchLink>
            {reducedMotion ? null : (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={playing ? t.finish : t.replay}
                title={playing ? t.finish : t.replay}
                data-testid="agentx-session-replay-restart"
                className="rounded-full text-foreground hover:bg-muted"
                onClick={() => {
                  track(playing ? 'agentx_replay_finished' : 'agentx_replay_restarted', {
                    case: replay.key,
                  });
                  start.current?.(playing ? null : caseIndex);
                }}
              >
                {playing ? <SkipForward aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
              </Button>
            )}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-[1.2fr_1.1fr_1fr_1fr] gap-x-1 border-t border-border pt-2 text-xs font-medium text-muted-foreground sm:grid-cols-4">
          <span>{t.window}</span>
          <span className="col-span-3 flex items-center gap-2 text-right tabular-nums before:h-px before:flex-1 before:bg-border">
            {t.stepTokens(range)}
          </span>
        </div>
        <dl className="mt-1 grid grid-cols-[1.2fr_1.1fr_1fr_1fr] items-end gap-x-1 sm:grid-cols-4">
          {stats.map((stat) => (
            <Stat
              key={stat.key}
              valueFirst
              valueClassName={cn(
                'font-semibold tracking-heading',
                stat.key === 'hit'
                  ? 'text-xl text-brand @min-[20rem]:text-2xl sm:text-4xl'
                  : 'text-right text-sm @min-[20rem]:text-base sm:text-xl',
              )}
              value={stat.value}
              label={
                <span
                  className={cn('flex items-center gap-1 text-xs', stat.color && 'justify-end')}
                  title={stat.label}
                >
                  {stat.color && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'size-2 shrink-0',
                        stat.key === 'cached' && styles.cache,
                        stat.key === 'output' && 'rounded-full',
                      )}
                      style={{ backgroundColor: stat.color }}
                    />
                  )}
                  {t.readout[stat.key]}
                </span>
              }
            />
          ))}
        </dl>

        <p className="mt-4 ml-14 text-xs text-muted-foreground short:mt-1.5" aria-hidden="true">
          {t.axis}
        </p>
        <div className="relative mt-0.5" aria-hidden="true">
          <div className="pointer-events-none absolute top-6 right-0 bottom-0 left-14">
            {[0, ...TICKS].map((tick) => (
              <span
                key={tick}
                className="absolute inset-y-0 border-l border-foreground/15"
                style={{ left: pct(tick) }}
              />
            ))}
          </div>
          <div className="relative ml-14 h-4 text-xs text-muted-foreground tabular-nums">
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
          <div className="mb-1 ml-14 text-muted-foreground">
            <svg width="100%" height="8" className="overflow-visible">
              {Array.from({ length: AXIS_DIVISIONS + 1 }, (_, i) => {
                const x = `${(i / AXIS_DIVISIONS) * 100}%`;
                const major = i % 8 === 0;
                return (
                  <line
                    key={i}
                    x1={x}
                    x2={x}
                    y1={major ? 0 : i % 4 === 0 ? 2 : 5}
                    y2={8}
                    stroke="currentColor"
                    strokeOpacity={major ? 1 : 0.5}
                  />
                );
              })}
            </svg>
          </div>
          <ol
            ref={ref}
            className="replay-rows relative [--row:0.875rem] short:[--row:0.625rem] lg:[--row:1rem]"
          >
            {replay.displayRows.map((row, index) => (
              <Row
                key={`${replay.key}-${index}`}
                row={row}
                replay={replay}
                frame={frame}
                onPick={pickRow}
                // Group requests by agent but keep their chronological numbers for the slider.
                label={
                  replay.displayRows[index - 1]?.lane === row.lane
                    ? ''
                    : row.lane === null
                      ? t.main
                      : t.sub(row.lane + 1)
                }
                callout={row.step === replay.data.callout ? copy.callout : undefined}
              />
            ))}
          </ol>
        </div>

        <label className="mt-1 flex items-center gap-3 text-xs font-medium tabular-nums">
          {/* Reserve the parallel range so the ruler stays under the finger as groups change. */}
          <span
            className={cn('shrink-0', replay.rows.length !== replay.timeline.length && 'min-w-32')}
          >
            {requestLabel}
          </span>
          <span
            className="relative h-11 min-w-0 flex-1"
            style={rangeProgressStyle(frame.step, 0, replay.timeline.length - 1)}
          >
            <RequestScale replay={replay} step={frame.step} />
            <input
              className={styles.seek}
              type="range"
              min={1}
              max={replay.timeline.length}
              value={frame.step + 1}
              aria-label={`${t.eyebrow} · ${requestLabel}`}
              aria-valuetext={`${requestLabel}. ${stats.map(({ label, value }) => `${label} ${value}`).join(', ')}`}
              onChange={(event) => seek(event.currentTarget.valueAsNumber - 1)}
              onPointerUp={(event) => trackSeek(event.currentTarget.valueAsNumber - 1)}
              onKeyUp={(event) => {
                if (
                  event.key.startsWith('Arrow') ||
                  ['Home', 'End', 'PageUp', 'PageDown'].includes(event.key)
                )
                  trackSeek(event.currentTarget.valueAsNumber - 1);
              }}
            />
          </span>
        </label>
      </div>

      <div
        role="group"
        aria-label={t.cases}
        className="mt-3 grid grid-cols-6 gap-1 @min-[25rem]:grid-cols-5"
      >
        {REPLAYS.map((item, index) => {
          const selected = index === caseIndex;
          const pattern = t.case[item.key];
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={selected}
              title={pattern.share}
              data-testid="agentx-session-replay-case"
              onClick={() => select(index)}
              className={cn(
                styles.pattern,
                'relative col-span-2 flex min-h-11 items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-xs font-medium text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring @min-[25rem]:col-span-1 @min-[25rem]:flex-col',
                index >= 3 && '@max-[25rem]:col-span-3',
              )}
            >
              <Pattern replay={item} />
              <span className="text-balance">{pattern.name}</span>
              <span className="sr-only @min-[33rem]:not-sr-only">{pattern.share}</span>
              {selected && playing && (
                <span
                  key={run}
                  aria-hidden="true"
                  className="replay-progress absolute inset-x-2 bottom-0 h-0.5 origin-left bg-brand"
                  style={{ '--ms': `${item.duration}ms` } as CSSProperties}
                />
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-3 min-h-15 text-sm leading-5 text-foreground sm:min-h-10">
        {copy.notes[replay.noteAt[frame.step]]}
      </p>

      <figcaption className="mt-3 text-xs leading-5 text-muted-foreground">
        {t.footnote(first, first + replay.rows.length - 1, replay.data.totalRequests)} {copy.detail}
      </figcaption>
    </figure>
  );
}
