'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { track } from '@/lib/analytics/analytics';
import { ApiRequestError } from '@/lib/api/api-request-error';
import { videoClipSourceKey } from './initial-data';
import type { VideoPoint } from './metrics';
import { readPointScans } from './point-artifact';
import type { ResultsClip } from './results-clips';
import { clipScan } from './visual-checks';

const patterns = ['darkFrames', 'stillSpans', 'brightnessAlternation'] as const;

const STRINGS = {
  en: {
    title: 'Frame scan',
    loading: 'Loading scan…',
    paused: 'Waiting for connection',
    unavailable: 'No public scan',
    no_result: 'No result for this clip',
    read_failed: 'Temporarily unavailable',
    retry: 'Retry',
    pending: 'Scan pending',
    failed: 'Scan failed',
    invalid_result: 'Invalid scan result',
    found: (n: number) => `${n} of 3 patterns detected`,
    darkFrames: 'Near-black frames',
    stillSpans: 'Little change for at least 0.5 s',
    brightnessAlternation: 'Bursts of rapid brightness changes',
    note: (n: number) =>
      `Scanned all ${n} original frames. These patterns can be intentional. The scan does not rate prompt match or audio, or affect rankings.`,
    seek: (name: string, time: string) => `Show ${name} at ${time}`,
    first: 'First at',
    unit: 's',
  },
  zh: {
    title: '逐帧检查',
    loading: '正在读取…',
    paused: '等待网络连接',
    unavailable: '暂无公开结果',
    no_result: '这条视频暂无检查结果',
    read_failed: '暂时无法读取',
    retry: '重试',
    pending: '等待检查',
    failed: '检查失败',
    invalid_result: '检查结果无效',
    found: (n: number) => `检测到 ${n} 类现象，共检查 3 类`,
    darkFrames: '接近全黑的帧数',
    stillSpans: '画面变化很小且持续至少 0.5 秒的片段数',
    brightnessAlternation: '亮度快速交替变化的片段数',
    note: (n: number) =>
      `已检查原片全部 ${n} 帧。这些现象可能是有意的镜头效果。检查不判断内容是否符合提示词，不评音频，也不影响排名。`,
    seek: (name: string, time: string) => `查看 ${name} 在 ${time} 的画面`,
    first: '首次出现',
    unit: '秒',
  },
};

export default function VideoFrameScan({
  clip,
  point,
  label,
  locale,
  onSeek,
}: {
  clip: ResultsClip;
  point: VideoPoint;
  label: string;
  locale: 'en' | 'zh';
  onSeek: (seconds: number) => void;
}) {
  // The publication is immutable, but its checks can arrive late or be withdrawn.
  // Share one read across slots and leave the media and PSNR caches alone.
  const checks = useQuery({
    queryKey: ['vgx-visual', videoClipSourceKey(point)],
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: (failures, error) =>
      failures < 1 && error instanceof ApiRequestError && error.status === 503,
    retryDelay: 3000,
    queryFn: ({ signal }) => readPointScans(point, signal),
  });
  const check =
    checks.fetchStatus === 'paused'
      ? 'paused'
      : clipScan(checks.isError ? 'read_failed' : (checks.data ?? null), clip.record.slotId);
  const s = STRINGS[locale];
  const heading = (
    <span className="font-semibold">
      {s.title} · {label}
    </span>
  );
  if (typeof check === 'string' || check.status !== 'complete') {
    const status =
      typeof check === 'string'
        ? check
        : check.status === 'failed'
          ? (check.reason ?? 'failed')
          : check.status;
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-foreground/5 p-3 [overflow-wrap:anywhere]">
        {heading}
        <span className="ml-auto" role="status">
          {checks.isFetching ? s.loading : s[status]}
        </span>
        {check === 'read_failed' && !checks.isFetching && (
          <button
            type="button"
            className="min-h-11 min-w-11 cursor-pointer text-brand-fill underline underline-offset-2 pointer-fine:min-h-7"
            aria-label={`${s.retry} · ${s.title} · ${label}`}
            onClick={() => {
              track('video_results_visual_retry', {});
              void checks.refetch();
            }}
          >
            {s.retry}
          </button>
        )}
      </p>
    );
  }
  function seekButton(name: string, seconds: number) {
    const time = `${seconds.toFixed(2)} ${s.unit}`;
    return (
      <button
        type="button"
        className="min-h-11 min-w-11 cursor-pointer text-brand-fill underline underline-offset-2 pointer-fine:min-h-7"
        aria-label={s.seek(`${label} · ${name}`, time)}
        onClick={() => onSeek(seconds)}
      >
        {time}
      </button>
    );
  }
  return (
    <details
      className="group rounded-lg bg-foreground/5 px-3 [overflow-wrap:anywhere]"
      onToggle={(event) =>
        track('video_results_visual_expanded', { enabled: event.currentTarget.open })
      }
    >
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 py-2">
        <ChevronRight className="size-3.5 shrink-0 group-open:rotate-90" aria-hidden="true" />
        <span className="flex flex-1 flex-wrap justify-between gap-x-2 gap-y-1">
          {heading}
          <span>{s.found(patterns.filter((name) => check[name]).length)}</span>
        </span>
      </summary>
      <ul>
        {patterns.map((name) => {
          const event = check[name];
          return (
            <li
              key={name}
              className="flex flex-wrap items-center gap-x-3 border-t border-foreground/10 py-2"
            >
              <span className="mr-auto">{s[name]}</span>
              <b>{event?.count ?? 0}</b>
              {event && (
                <span>
                  {s.first} {seekButton(s[name], event.first)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="border-t border-foreground/10 pt-2 leading-relaxed text-foreground/75">
        {s.note(check.frameCount)}
      </p>
      <p className="py-2 text-muted-foreground">
        {check.revision} · <time dateTime={check.checkedAt}>{check.checkedAt.slice(0, 10)}</time>
      </p>
    </details>
  );
}
