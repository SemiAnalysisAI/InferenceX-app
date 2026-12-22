'use client';

import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { CopyableCodeBlock } from '@/components/ui/copyable-code-block';
import { Heading } from '@/components/ui/heading';
import { Skeleton } from '@/components/ui/skeleton';
import { track } from '@/lib/analytics/analytics';
import { getPrecisionLabel, type Precision } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import {
  GPU_FACTORS,
  gpuLayout,
  launchArgv,
  type DeploymentSetting,
  type SettingId,
} from './settings';
import type { ServingCell } from './serving';

type RowId = Exclude<SettingId, 'gpus' | 'identity_verification'>;

const STRINGS = {
  en: {
    declared:
      'Engine, precision and layout are as declared at launch; the running server did not attest them.',
    groups: {
      engine: 'Engine',
      model: 'Model and precision',
      layout: 'GPU layout',
      stages: 'VAE and text encoder',
      runtime: 'Runtime options',
      workload: 'Workload',
      measurement: 'Measurement',
    },
    accounts: (gpus: number) =>
      gpus === 1 ? 'Factors account for the 1 GPU' : `Factors account for all ${gpus} GPUs`,
    partial: (product: number, gpus: number) => `Factors multiply to ${product} of ${gpus} GPUs`,
    unset: 'Not set at launch (engine default applies)',
    unrecorded: 'Not recorded by this run',
    colon: ': ',
    on: 'On',
    off: 'Off',
    none: 'None',
    rows: {
      image: 'Engine image',
      image_digest: 'Image digest',
      runtime_revision: 'Runtime revision',
      weight_precision: 'Weight precision (recipe label)',
      quantization: 'Quantization flag',
      compute_precision: 'Compute precision',
      text_encoder_precision: 'Text-encoder precision',
      vae_precision: 'VAE precision',
      tensor_parallel: 'Tensor parallel (TP)',
      cfg_parallel: 'CFG parallel',
      sequence_parallel: 'Sequence parallel (Ulysses)',
      ring: 'Ring',
      vae_patch_parallel: 'VAE patch parallel',
      vae_parallel_mode: 'VAE parallel mode',
      vae_tiling: 'VAE tiling',
      text_encoder_tp: 'Text-encoder TP',
      encoder_parallel: 'Encoder parallel',
      attention_backend: 'Attention backend',
      torch_compile: 'Torch compile',
      cpu_offload: 'CPU offload',
      optimizations: 'Declared optimizations',
      cluster: 'Cluster',
      hosts: 'Host',
      source_commit: 'Source commit',
      client_build: 'Client build',
      model_revision: 'Model revision',
      resolution: 'Resolution',
      frames: 'Frames',
      fps: 'Frame rate',
      steps: 'Inference steps',
      guidance: 'Guidance scale',
      guidance_2: 'Guidance scale 2',
      flow_shift: 'Flow shift',
      seeds: 'Seeds',
      rng_policy: 'RNG policy',
      warmup_runs: 'Warmup runs',
      request_timeout: 'Request timeout',
      socket_timeout: 'Socket timeout',
      poll_interval: 'Poll interval',
      media_limit: 'Media size limit',
    },
    command: 'Launch command',
    copied: 'Copied',
    loading: 'Loading configuration…',
    failed: 'Configuration could not be loaded',
  },
  zh: {
    declared: '引擎、精度与并行布局均为启动时声明的值，运行中的服务端未对其进行校验。',
    groups: {
      engine: '引擎',
      model: '模型与精度',
      layout: 'GPU 并行布局',
      stages: 'VAE 与文本编码器',
      runtime: '运行时选项',
      workload: '工作负载',
      measurement: '测量',
    },
    accounts: (gpus: number) => `各并行因子之积正好等于 ${gpus} 张 GPU`,
    partial: (product: number, gpus: number) =>
      `各因子乘积为 ${product}，参与计算的 GPU 为 ${gpus} 张`,
    unset: '启动时未设置（使用引擎默认值）',
    unrecorded: '本次运行未记录',
    colon: '：',
    on: '开启',
    off: '关闭',
    none: '无',
    rows: {
      image: '引擎镜像',
      image_digest: '镜像 digest',
      runtime_revision: 'Runtime 版本',
      weight_precision: '权重精度（测试配置标注）',
      quantization: '量化参数',
      compute_precision: '计算精度',
      text_encoder_precision: '文本编码器精度',
      vae_precision: 'VAE 精度',
      tensor_parallel: 'Tensor parallel（TP）',
      cfg_parallel: 'CFG parallel',
      sequence_parallel: 'Sequence parallel（Ulysses）',
      ring: 'Ring',
      vae_patch_parallel: 'VAE patch parallel',
      vae_parallel_mode: 'VAE parallel mode',
      vae_tiling: 'VAE tiling',
      text_encoder_tp: '文本编码器 TP',
      encoder_parallel: 'Encoder parallel',
      attention_backend: 'Attention backend',
      torch_compile: 'Torch compile',
      cpu_offload: 'CPU offload',
      optimizations: '声明的优化',
      cluster: '集群',
      hosts: '主机',
      source_commit: '源码 commit',
      client_build: '客户端构建',
      model_revision: '模型版本',
      resolution: '分辨率',
      frames: '帧数',
      fps: '帧率',
      steps: '推理步数',
      guidance: 'Guidance scale',
      guidance_2: 'Guidance scale 2',
      flow_shift: 'Flow shift',
      seeds: 'Seed',
      rng_policy: 'RNG 策略',
      warmup_runs: 'warmup 次数',
      request_timeout: '请求超时',
      socket_timeout: 'Socket 超时',
      poll_interval: '轮询间隔',
      media_limit: '媒体大小上限',
    },
    command: '启动命令',
    copied: '已复制',
    loading: '正在加载配置…',
    failed: '无法加载配置',
  },
} satisfies Record<string, { rows: Record<RowId, string> } & Record<string, unknown>>;

type Strings = (typeof STRINGS)['en'];

const HASHES: readonly RowId[] = [
  'image_digest',
  'runtime_revision',
  'model_revision',
  'source_commit',
  'client_build',
];

/** Every recorded setting of one cell, grouped by the question it answers. */
const GROUPS: readonly { key: keyof Strings['groups']; ids: readonly RowId[] }[] = [
  { key: 'engine', ids: ['image', 'image_digest', 'runtime_revision'] },
  {
    key: 'model',
    ids: [
      'model_revision',
      'weight_precision',
      'quantization',
      'compute_precision',
      'text_encoder_precision',
      'vae_precision',
    ],
  },
  { key: 'layout', ids: GPU_FACTORS },
  {
    key: 'stages',
    ids: [
      'vae_patch_parallel',
      'vae_parallel_mode',
      'vae_tiling',
      'text_encoder_tp',
      'encoder_parallel',
    ],
  },
  { key: 'runtime', ids: ['attention_backend', 'torch_compile', 'cpu_offload', 'optimizations'] },
  {
    key: 'workload',
    ids: [
      'resolution',
      'frames',
      'fps',
      'steps',
      'guidance',
      'guidance_2',
      'flow_shift',
      'seeds',
      'rng_policy',
      'warmup_runs',
    ],
  },
  {
    key: 'measurement',
    ids: [
      'cluster',
      'hosts',
      'source_commit',
      'client_build',
      'request_timeout',
      'socket_timeout',
      'poll_interval',
      'media_limit',
    ],
  },
];

const seconds = (value: number) => `${value} s`;
const UNITS: Partial<Record<RowId, (value: number) => string>> = {
  request_timeout: seconds,
  socket_timeout: seconds,
  poll_interval: seconds,
  media_limit: (bytes) => `${bytes / 2 ** 20} MiB`,
  fps: (rate) => `${rate} fps`,
};

/** A commit, digest or build by its first 12 characters; a click copies the whole value. */
function Hash({ id, full, copied }: { id: RowId; full: string; copied: string }) {
  const [done, setDone] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);
  return (
    <button
      type="button"
      title={full}
      className="font-mono text-xs underline decoration-dotted underline-offset-2"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(full);
          setDone(true);
          clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => setDone(false), 2000);
          track('video_results_config_value_copied', { setting: id });
        } catch {
          // Without clipboard access the title still holds the whole value.
        }
      }}
    >
      {done ? copied : full.replace(/^sha256:/u, '').slice(0, 12)}
    </button>
  );
}

/** The server command, one flag per line, as a shell would take it. */
function commandText(argv: readonly string[]): string {
  const lines: string[] = [];
  for (const token of argv) {
    const word = /^[\w@%+=:,./-]+$/u.test(token)
      ? token
      : `'${token.replaceAll("'", String.raw`'\''`)}'`;
    if (lines.length === 0 || token.startsWith('--')) lines.push(word);
    else lines[lines.length - 1] += ` ${word}`;
  }
  return lines.join(' \\\n  ');
}

/** A titled detail card; `note` sits at the right of the heading. */
export function Panel({
  title,
  note,
  stale,
  className,
  children,
  ...rest
}: Omit<ComponentProps<'section'>, 'title'> & {
  title: string;
  note?: string;
  /** Dims a panel that still shows the last deployment's artifact read. */
  stale?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      {...rest}
      className={cn(
        'motion-stale flex min-w-0 flex-col gap-2 rounded-lg border border-border/70 p-3 sm:p-4',
        className,
      )}
      data-stale={stale || undefined}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Heading as="h3" level="label">
          {title}
        </Heading>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
      {children}
    </section>
  );
}

export default function VideoDeploymentConfig({
  status,
  cell,
  settings,
}: {
  status: 'loading' | 'failed' | 'ready';
  cell: ServingCell | null;
  /** The cell's settings; null until its artifact is read. */
  settings: DeploymentSetting[] | null;
}) {
  const locale = useLocale();
  const s = STRINGS[locale];
  const argv = cell ? launchArgv(cell.spec) : [];
  if (status === 'loading')
    return <Skeleton className="h-64 w-full" role="status" aria-label={s.loading} />;
  if (!settings)
    return (
      <p className="text-xs text-muted-foreground">
        {status === 'failed' ? s.failed : s.unrecorded}
      </p>
    );

  const values = new Map(settings.map(({ id, value }) => [id, value]));
  const identity = values.get('identity_verification');
  const declared = identity?.state === 'recorded' && identity.value === 'operator_declared';
  const { product, gpus } = gpuLayout(settings);
  const layoutNote =
    product === null || gpus === null
      ? null
      : product === gpus
        ? s.accounts(gpus)
        : s.partial(product, gpus);
  const shown = (id: RowId, recorded: string | number | boolean | readonly string[]) => {
    if (typeof recorded === 'boolean') return recorded ? s.on : s.off;
    if (typeof recorded === 'object') return recorded.length > 0 ? recorded.join(', ') : s.none;
    if (typeof recorded === 'number') return UNITS[id]?.(recorded) ?? recorded;
    if (HASHES.includes(id)) return <Hash id={id} full={recorded} copied={s.copied} />;
    return id === 'weight_precision' ? getPrecisionLabel(recorded as Precision) : recorded;
  };

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="results-detail-configuration">
      {declared && <p className="text-xs text-muted-foreground">{s.declared}</p>}
      <div className="-mb-4 min-w-0 gap-4 md:columns-2 xl:columns-3">
        {GROUPS.map(({ key, ids }) => (
          <Panel
            key={key}
            data-group={key}
            className="mb-4 break-inside-avoid"
            title={s.groups[key]}
            note={key === 'layout' ? (layoutNote ?? undefined) : undefined}
          >
            <dl className="text-sm empty:hidden">
              {ids.flatMap((id) => {
                const value = values.get(id);
                return value?.state === 'recorded' ? (
                  <div
                    key={id}
                    data-setting={id}
                    className="flex items-baseline justify-between gap-4 border-t border-border/50 py-1 first:border-t-0"
                  >
                    <dt className="text-muted-foreground">{s.rows[id]}</dt>
                    <dd className="min-w-0 break-words text-right tabular-nums">
                      {shown(id, value.value)}
                    </dd>
                  </div>
                ) : (
                  []
                );
              })}
            </dl>
            {/* A value the run does not hold is named once per group, never filled in. */}
            {(['unset', 'unrecorded'] as const).map((absent) => {
              const names = ids
                .filter((id) => (values.get(id)?.state ?? 'unrecorded') === absent)
                .map((id) => s.rows[id]);
              return (
                names.length > 0 && (
                  <p key={absent} className="text-xs text-muted-foreground" data-settings={absent}>
                    {s[absent]}
                    {s.colon}
                    {names.join(' · ')}
                  </p>
                )
              );
            })}
          </Panel>
        ))}
      </div>
      {argv.length > 0 && (
        <details className="group/command text-sm">
          <summary
            className="flex w-fit cursor-pointer list-none items-center gap-1.5 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden"
            onClick={(event) =>
              track('video_results_config_command_toggled', {
                enabled: !event.currentTarget.parentElement?.hasAttribute('open'),
              })
            }
          >
            <ChevronRight
              aria-hidden="true"
              className="size-3.5 transition-transform group-open/command:rotate-90"
            />
            {s.command}
          </summary>
          <CopyableCodeBlock locale={locale} label={s.command} className="mt-2 max-w-none">
            {commandText(argv)}
          </CopyableCodeBlock>
        </details>
      )}
    </div>
  );
}
