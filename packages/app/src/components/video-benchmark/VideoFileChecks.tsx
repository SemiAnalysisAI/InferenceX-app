'use client';

import { ChevronRight } from 'lucide-react';
import { track } from '@/lib/analytics/analytics';
import type { FileCheckReport, FileCheckRow, FileCheckStatus } from './file-checks';

const STRINGS = {
  en: {
    title: 'File checks',
    reported: 'Original file',
    missing: 'Not recorded',
    check: 'Check',
    expected: 'Expected',
    observed: 'Observed',
    yes: 'Yes',
    no: 'No',
    required: 'Required',
    optional: 'Not required',
    present: 'Present',
    absent: 'Absent',
    more: (n: number) => `More checks (${n})`,
    failed: (n: number) => `${n} failed`,
    status: { passed: 'Passed', failed: 'Failed', not_applicable: 'N/A', missing: 'Not recorded' },
    name: {
      'media.decode': 'Decode',
      'video.codec': 'Video codec',
      'video.width': 'Width',
      'video.height': 'Height',
      'video.frame_count': 'Frames',
      'video.fps': 'FPS',
      'video.duration_seconds': 'Duration',
      'video.motion_presence': 'Minimum motion',
      'audio.required': 'Audio track',
      'audio.codec': 'Audio codec',
      'audio.sample_rate_hz': 'Audio rate',
      'audio.channels': 'Audio channels',
      'audio.sound_presence': 'Sound present',
      'media.preflight': 'File preflight',
      'video.present': 'Video frames present',
      'video.geometry_stable': 'Stable dimensions',
      'video.timestamps': 'Video timestamps',
      'video.corrupt_frames': 'Corrupt video frames',
      'video.pixel_format': 'Pixel format',
      'video.encoder_settings': 'Encoder settings',
      'video.cadence': 'Frame cadence',
      'audio.samples': 'Audio samples present',
      'audio.timestamps': 'Audio timestamps',
      'audio.continuity': 'Audio continuity',
      'audio.corrupt_frames': 'Corrupt audio frames',
      'video.picture_presence': 'Nonblank frame',
      'video.flat_fraction': 'Flat frame limit',
      'video.repeated_fraction': 'Repeated frame limit',
      'video.diagonal_stripes': 'Limit on frames with low-contrast diagonal stripes',
    },
    note: 'Minimum motion measures frame change. It does not check the requested action. Audio presence does not check sync or prompt match.',
  },
  zh: {
    title: '文件验收',
    reported: '原始文件',
    missing: '未记录',
    check: '检查',
    expected: '要求',
    observed: '实测',
    yes: '是',
    no: '否',
    required: '必需',
    optional: '不要求',
    present: '存在',
    absent: '无',
    more: (n: number) => `更多检查 (${n})`,
    failed: (n: number) => `${n} 项未通过`,
    status: { passed: '通过', failed: '未通过', not_applicable: '不适用', missing: '未记录' },
    name: {
      'media.decode': '解码',
      'video.codec': '视频编码',
      'video.width': '宽度',
      'video.height': '高度',
      'video.frame_count': '帧数',
      'video.fps': '帧率',
      'video.duration_seconds': '时长',
      'video.motion_presence': '最低运动量',
      'audio.required': '音轨',
      'audio.codec': '音频编码',
      'audio.sample_rate_hz': '音频采样率',
      'audio.channels': '音频声道',
      'audio.sound_presence': '声音存在',
      'media.preflight': '文件预检',
      'video.present': '存在视频帧',
      'video.geometry_stable': '画面尺寸稳定',
      'video.timestamps': '视频时间戳',
      'video.corrupt_frames': '损坏的视频帧',
      'video.pixel_format': '像素格式',
      'video.encoder_settings': '编码器设置',
      'video.cadence': '帧间隔',
      'audio.samples': '存在音频采样',
      'audio.timestamps': '音频时间戳',
      'audio.continuity': '音频连续性',
      'audio.corrupt_frames': '损坏的音频帧',
      'video.picture_presence': '存在非空白帧',
      'video.flat_fraction': '纯色帧占比上限',
      'video.repeated_fraction': '重复帧占比上限',
      'video.diagonal_stripes': '低对比度斜纹帧占比上限',
    },
    note: '最低运动量只测量画面变化，不判断是否完成提示词中的动作。音轨存在不代表音画同步或内容符合提示词。',
  },
} as const;

type Locale = keyof typeof STRINGS;

function compact(value: number) {
  return Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(4)));
}

function display(row: FileCheckRow, field: 'expected' | 'observed', locale: Locale) {
  const s = STRINGS[locale];
  const value = row[field];
  if (value === null) return '—';
  if (row.name === 'audio.required' && typeof value === 'boolean')
    return field === 'expected' ? (value ? s.required : s.optional) : value ? s.present : s.absent;
  if (row.name === 'video.motion_presence' && value === false) return s.optional;
  if (typeof value === 'boolean') return value ? s.yes : s.no;
  if (typeof value === 'string') return value;
  const unit =
    row.name === 'video.fps'
      ? ' fps'
      : row.name === 'video.duration_seconds'
        ? ' s'
        : row.name === 'audio.sample_rate_hz'
          ? ' Hz'
          : '';
  const tolerance =
    field === 'expected' && row.tolerance !== undefined ? ` ± ${compact(row.tolerance)}` : '';
  return `${field === 'expected' && row.greaterThan ? '>' : ''}${compact(value)}${tolerance}${unit}`;
}

function Status({ status, locale }: { status: FileCheckStatus; locale: Locale }) {
  const label = STRINGS[locale].status[status];
  const symbol = status === 'passed' ? '✓' : status === 'failed' ? '×' : label;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={status === 'failed' ? 'shrink-0 font-semibold text-destructive' : 'shrink-0'}
    >
      {symbol}
    </span>
  );
}

export default function VideoFileChecks({
  report,
  label,
  locale,
}: {
  report?: FileCheckReport;
  label: string;
  locale: Locale;
}) {
  if (!report) return null;
  const s = STRINGS[locale];
  const unrecorded =
    report.more.length === 0 && report.main.every((check) => check.status === 'missing');
  const moreFailures = report.more.filter((check) => check.status === 'failed').length;
  const failures = moreFailures + report.main.filter((check) => check.status === 'failed').length;
  const summary = failures ? s.failed(failures) : unrecorded ? s.missing : s.reported;
  return (
    <details
      data-testid="video-results-file-checks"
      className="group rounded-lg bg-foreground/5 px-3 text-xs [overflow-wrap:anywhere]"
      onToggle={(event) => {
        if (event.target === event.currentTarget)
          track('video_results_file_checks_toggled', { enabled: event.currentTarget.open });
      }}
    >
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 py-2 text-sm">
        <ChevronRight className="size-3.5 shrink-0 group-open:rotate-90" aria-hidden="true" />
        <b>
          {s.title} · {label}
        </b>
        <span className="ml-auto text-muted-foreground">{summary}</span>
      </summary>
      {unrecorded ? (
        <p className="border-t border-foreground/10 py-2 text-muted-foreground">{summary}</p>
      ) : (
        <>
          <table className="w-full table-fixed border-collapse text-left">
            <colgroup>
              <col className="w-[42%]" />
              <col className="w-[29%]" />
              <col className="w-[29%]" />
            </colgroup>
            <thead className="text-muted-foreground">
              <tr className="border-t border-foreground/10">
                <th scope="col" className="py-1 font-medium">
                  {s.check}
                </th>
                <th scope="col" className="py-1 font-medium">
                  {s.expected}
                </th>
                <th scope="col" className="py-1 font-medium">
                  {s.observed}
                </th>
              </tr>
            </thead>
            <tbody>
              {report.main.map((check) => (
                <tr key={check.name} className="border-t border-foreground/10 align-top">
                  <th scope="row" className="py-1 pr-1 text-left font-medium">
                    <span className="inline-flex flex-wrap items-start gap-x-1">
                      <Status status={check.status} locale={locale} />
                      <span>{s.name[check.name]}</span>
                    </span>
                  </th>
                  <td className="py-1 pr-1 text-muted-foreground">
                    {display(check, 'expected', locale)}
                  </td>
                  <td className="py-1 text-muted-foreground">
                    {display(check, 'observed', locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {report.more.length > 0 && (
            <details
              data-testid="video-results-file-checks-more"
              onToggle={(event) =>
                track('video_results_file_checks_more_toggled', {
                  enabled: event.currentTarget.open,
                })
              }
              className="group/more border-t border-foreground/10"
            >
              <summary className="flex min-h-9 cursor-pointer items-center gap-2 py-1">
                <ChevronRight
                  className="size-3.5 shrink-0 group-open/more:rotate-90"
                  aria-hidden="true"
                />
                <span>{s.more(report.more.length)}</span>
                {moreFailures > 0 && (
                  <strong className="ml-auto text-destructive">{s.failed(moreFailures)}</strong>
                )}
              </summary>
              <ul>
                {report.more.map((check) => (
                  <li
                    key={check.name}
                    className="flex items-start justify-between gap-2 border-t border-foreground/10 py-1"
                  >
                    <span>{s.name[check.name]}</span>
                    <span
                      className={
                        check.status === 'failed'
                          ? 'shrink-0 text-destructive'
                          : 'shrink-0 text-muted-foreground'
                      }
                    >
                      {s.status[check.status]}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="border-t border-foreground/10 py-2 leading-relaxed text-foreground/75">
            {s.note}
          </p>
        </>
      )}
    </details>
  );
}
