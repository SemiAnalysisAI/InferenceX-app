'use client';

import { Fragment, type ReactNode } from 'react';
import { InfoHelp } from '@/components/ui/option-info';
import { useLocale } from '@/lib/i18n/use-locale';
import type { ClipIntegrity } from './clip-integrity';
import { figures } from './format';
import type { ResultsClip } from './results-clips';
import { SideDot, type StageClip } from './VideoClipStage';

const STRINGS = {
  en: {
    label: 'Output integrity',
    frames: (n: string) => `${n} frames`,
    asRequested: ' as requested',
    passed: (n: number) => (n === 1 ? '1 check passed' : `${n} checks passed`),
    failed: (name: string, observed: string, expected: string) =>
      `${name} failed: ${observed}, expected ${expected}`,
    names: {
      frames: 'frame count',
      size: 'resolution',
      fps: 'frame rate',
      checks: 'checks',
      blank: 'blank frames',
      frozen: 'frozen',
      duplicate: 'duplicate',
    },
    missing: (what: string) => `${what} not recorded`,
    comma: ', ',
    help: [
      'Read from each clip’s run receipt. It checks that the file decodes in full with no corrupt frames and that its frame count, resolution and fps match the request, and it records the share of frames that are blank (uniformly black or white), frozen (nearly identical to the frame before) or duplicate (identical to it).',
      'These are container and frame-statistics checks. They do not judge visual quality, prompt adherence or closeness to the reference, which PSNR measures. A clip that fails a check is not a valid result and is not played here. Blank frames fail a clip only when every frame is blank; the frozen and duplicate shares are recorded but do not gate publication today, and a static scene reads as frozen.',
    ],
  },
  zh: {
    label: '输出完整性',
    frames: (n: string) => `${n} 帧`,
    asRequested: '，与请求一致',
    passed: (n: number) => `${n} 项检查通过`,
    failed: (name: string, observed: string, expected: string) =>
      `${name} 未通过：实际 ${observed}，应为 ${expected}`,
    names: {
      frames: '帧数',
      size: '分辨率',
      fps: '帧率',
      checks: '检查结果',
      blank: '空白帧',
      frozen: '冻结帧',
      duplicate: '重复帧',
    },
    missing: (what: string) => `${what}未记录`,
    comma: '，',
    help: [
      '取自每条视频的运行回执。检查项包括：文件能否完整解码且没有损坏帧，帧数、分辨率和帧率是否与请求一致。回执还记录空白帧（全黑或全白）、冻结帧（与上一帧几乎相同）和重复帧（与上一帧完全相同）的占比。',
      '这些是容器和帧统计层面的检查，不评判画面质量和是否符合 prompt，也不反映与参考视频的接近程度（后者由 PSNR 衡量）。未通过检查的视频不算有效结果，也不会在这里播放。空白帧只有在整条视频全部为空白时才判为未通过；冻结帧和重复帧的占比目前只记录，不作为发布门槛，静态场景的冻结帧占比自然偏高。',
    ],
  },
};

type Strings = (typeof STRINGS)['en'] | (typeof STRINGS)['zh'];

export interface IntegritySide {
  /** The side's stage pill: its name and color. */
  pill: StageClip;
  /** The side's clip of the shown prompt; the reference and a rerun carry no receipt record. */
  clip: ResultsClip | null | undefined;
}

const joined = (parts: ReactNode[], separator: string) =>
  parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 && separator}
      {part}
    </Fragment>
  ));

/** What the receipt records for one clip: its format, its checks, then its frame shares. */
function record(c: ClipIntegrity, s: Strings): ReactNode {
  const or = (value: string | null, what: string) => value ?? s.missing(what);
  // A share above zero is the one a reader should look at; no check gates it.
  const share = (key: 'blank' | 'frozen' | 'duplicate') => {
    const value = c[key];
    if (value === null) return s.missing(s.names[key]);
    const words = `${s.names[key]} ${figures(value * 100)}%`;
    return value > 0 ? <b className="font-medium text-foreground">{words}</b> : words;
  };
  const format = [
    or(c.frames === null ? null : s.frames(figures(c.frames)), s.names.frames),
    or(c.width === null || c.height === null ? null : `${c.width}×${c.height}`, s.names.size),
    or(c.fps === null ? null : `${figures(c.fps)} fps`, s.names.fps),
  ].join(s.comma);
  const checks =
    c.failed.length > 0 ? (
      <b className="font-medium text-destructive">
        {c.failed.map((f) => s.failed(f.name, f.observed, f.expected)).join(s.comma)}
      </b>
    ) : c.passed > 0 ? (
      s.passed(c.passed)
    ) : (
      s.missing(s.names.checks)
    );
  return joined(
    [
      `${format}${c.asRequested ? s.asRequested : ''}`,
      checks,
      joined([share('blank'), share('frozen'), share('duplicate')], s.comma),
    ],
    ' · ',
  );
}

/**
 * What each staged clip's receipt records about its decoded output, apart from the readout's
 * fidelity and cost cells. A side without a receipt record has no line.
 */
export default function VideoClipIntegrity({ sides }: { sides: IntegritySide[] }) {
  const s = STRINGS[useLocale()];
  const recorded = sides.flatMap(({ pill, clip }) =>
    clip?.record.integrity ? [{ pill, integrity: clip.record.integrity }] : [],
  );
  if (recorded.length === 0) return null;
  return (
    <div
      data-testid="video-results-integrity"
      className="mt-2 grid gap-x-3 gap-y-1 text-xs tabular-nums md:grid-cols-[auto_minmax(0,1fr)]"
    >
      <p className="flex h-lh items-center gap-1 text-muted-foreground">
        {s.label}
        <InfoHelp label={s.label} value="clip-integrity" align="start">
          {s.help.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </InfoHelp>
      </p>
      <div className="min-w-0 space-y-1">
        {recorded.map(({ pill, integrity }) => (
          <p key={pill.id} className="flex min-w-0 gap-1.5" data-integrity-side={pill.id}>
            <span className="flex h-lh items-center">
              <SideDot color={pill.color} />
            </span>
            <span className="min-w-0 text-muted-foreground">
              <b className="font-medium text-foreground">{pill.label}</b> {record(integrity, s)}
            </span>
          </p>
        ))}
      </div>
    </div>
  );
}
