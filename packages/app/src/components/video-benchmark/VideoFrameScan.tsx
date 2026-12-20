'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { track } from '@/lib/analytics/analytics';
import { videoClipSourceKey } from './initial-data';
import type { VideoPoint } from './metrics';
import { matchedVisualChecks, type ResultsClip } from './results-clips';
import type { VisualAssessment, VisualClip } from './visual-checks';

const patterns = ['darkFrames', 'stillSpans', 'brightnessAlternation'] as const;

const transientVisualRead = new Error('Frame scan read unavailable');

const STRINGS = {
  en: {
    title: 'Frame scan',
    pending: 'Scan pending',
    failed: 'Scan unavailable',
    temporarilyUnavailable: 'Temporarily unavailable',
    retry: 'Retry',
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
    pending: '等待检查',
    failed: '检查未完成',
    temporarilyUnavailable: '暂时无法读取',
    retry: '重试',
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
  // Checks can arrive late or be withdrawn. Share one compact read across slots.
  const checks = useQuery({
    queryKey: ['vgx-visual', videoClipSourceKey(point)],
    initialData: clip.side.visual?.size ? clip.side.visual : undefined,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: (failures, error) => failures < 3 && error === transientVisualRead,
    retryDelay: (attempt) => 1_000 * 3 ** attempt,
    queryFn: async ({ signal }) => {
      const response = await fetch(
        `/api/video-runs?run=${encodeURIComponent(point.runId)}&artifact=${encodeURIComponent(String(point.artifactId))}&format=visual`,
        { signal },
      );
      if (response.status === 204) return new Map<string, VisualAssessment>();
      if (response.status === 503) throw transientVisualRead;
      if (!response.ok) throw new Error('Frame scan read failed');
      const data = (await response.json()) as { visual: VisualClip[] };
      return matchedVisualChecks(data.visual, point.cell, clip.side);
    },
  });
  const s = STRINGS[locale];
  const heading = (
    <span className="font-semibold">
      {s.title} · {label}
    </span>
  );
  if (checks.isFetching) return null;
  if (checks.isError) {
    if (checks.error !== transientVisualRead) return null;
    return (
      <p
        role="status"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-foreground/5 p-3"
      >
        {heading}
        <span className="ml-auto">{s.temporarilyUnavailable}</span>
        <button
          type="button"
          className="min-h-11 cursor-pointer text-brand-fill underline underline-offset-2 pointer-fine:min-h-7"
          onClick={() => {
            track('video_results_visual_retry', {});
            void checks.refetch();
          }}
        >
          {s.retry}
        </button>
      </p>
    );
  }
  const check = checks.data?.get(clip.record.slotId);
  if (!check) return null;
  if (check.status !== 'complete')
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-foreground/5 p-3">
        {heading}
        <span className="ml-auto">{s[check.status]}</span>
      </p>
    );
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
