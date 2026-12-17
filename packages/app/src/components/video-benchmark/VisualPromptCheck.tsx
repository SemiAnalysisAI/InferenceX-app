'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { track } from '@/lib/analytics/analytics';
import { videoClipSourceKey } from './initial-data';
import type { VideoPoint } from './metrics';
import { readPointArtifact } from './point-artifact';
import { publishedResultsSide, type ResultsClip } from './results-clips';

const STRINGS = {
  en: {
    title: 'Visual prompt check',
    experimental: 'Experimental',
    pending: 'Pending',
    failed: 'Check failed',
    paused: 'Paused',
    note: 'The model checks sampled frames and can miss events between them. It skips audio and has no effect on rankings. Select a time to view the cited frame.',
    verdict: { yes: 'Yes', partly: 'Partly', no: 'No', uncertain: 'Inconclusive' },
    seek: (name: string, time: string) => `Show ${name} at ${time}`,
    dark: (n: number) =>
      n === 1
        ? 'A scan of every frame found one nearly black frame at'
        : `A scan of every frame found ${n} nearly black frames. The first is at`,
    unit: 's',
  },
  zh: {
    title: '画面与提示词',
    experimental: '实验性检查',
    pending: '等待检查',
    failed: '检查失败',
    paused: '已暂停',
    note: '模型根据抽取的视频帧核对提示词，可能遗漏两帧之间发生的动作。检查不涉及音频，也不影响排名。点击时间可查看对应画面。',
    verdict: { yes: '是', partly: '部分符合', no: '否', uncertain: '无法判断' },
    seek: (name: string, time: string) => `查看 ${name} 在 ${time} 的画面`,
    dark: (n: number) => `逐帧扫描发现 ${n} 帧接近全黑，首次出现在`,
    unit: '秒',
  },
};

export default function VisualPromptCheck({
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
    // A timed-out read also returns an empty list. Recheck it once on mount.
    initialData: clip.side.visual?.size ? clip.side.visual : undefined,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async ({ signal }) => {
      const saved = await readPointArtifact(point, null, signal);
      return saved ? (publishedResultsSide(saved, point).visual ?? null) : null;
    },
  });
  const check = checks.data?.get(clip.record.slotId);
  if (!check || checks.isError) return null;
  const s = STRINGS[locale];
  const heading = (
    <>
      <span className="font-semibold">
        {s.title} · {label}
      </span>
      <span className="text-muted-foreground">{s.experimental}</span>
    </>
  );
  if (check.status !== 'complete')
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-foreground/5 p-3">
        {heading}
        <span className="ml-auto">{s[check.status]}</span>
      </p>
    );
  function seekButton(seconds: number) {
    const time = `${seconds.toFixed(2)} ${s.unit}`;
    return (
      <button
        key={seconds}
        type="button"
        className="min-h-11 min-w-11 cursor-pointer text-brand-fill underline underline-offset-2 pointer-fine:min-h-7"
        aria-label={s.seek(label, time)}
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
        <span className="flex flex-wrap gap-x-2 gap-y-1">{heading}</span>
      </summary>
      <p className="pb-2 leading-relaxed text-foreground/75">{s.note}</p>
      {check.darkFrames && (
        <p className="border-t border-foreground/10 py-2">
          {s.dark(check.darkFrames.count)} {seekButton(check.darkFrames.first)}
        </p>
      )}
      <ul>
        {check.items.map((item) => (
          <li key={item.id} className="border-t border-foreground/10 py-2">
            <p className="text-sm">{item[locale]}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2">
              <b className="mr-auto">{s.verdict[item.verdict]}</b>
              {item.seconds.map(seekButton)}
            </div>
          </li>
        ))}
      </ul>
      <p className="border-t border-foreground/10 py-2 text-muted-foreground">
        {check.model} · {check.revision} ·{' '}
        <time dateTime={check.checkedAt}>{check.checkedAt.slice(0, 10)}</time>
      </p>
    </details>
  );
}
