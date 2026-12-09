'use client';

import { BookOpen, ExternalLink } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import {
  EmptyState,
  ReproduceSheet,
  type ReproduceTab,
} from '@/components/inference/reproduce/ReproduceSheet';
import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import type { VideoPoint } from './metrics';
import { videoReproduce, type VideoEnvironmentKey } from './reproduce';
import { usePublishedCell, type PublishedCellRead } from './use-published-cell';

/** Where a reader goes to rerun or change an H3 deployment from its recipe. */
const SUBMITTING_URL =
  'https://github.com/SemiAnalysisAI/InferenceX/blob/main/video-generation/SUBMITTING.md#1-choose-the-deployment';

export type VideoReproduceSource = 'detail' | 'chart';

const STRINGS = {
  en: {
    description:
      'How this deployment was served and measured, from the files its run published with the clips.',
    run: 'Workflow Run',
    guide: 'Submission guide',
    loading: 'Loading the run’s artifact…',
    failed: 'The run’s artifact could not be read.',
    missing: 'The run’s artifact does not publish this deployment.',
    recorded: (file: string) =>
      `The server environment and command exactly as the GPU job recorded them in ${file}. The InferenceX video client then ran the plan in the Config tab against this server.`,
    specOnly: (file: string) =>
      `The server command as ${file} records it. This artifact predates the GPU job’s launch record, so the server environment is unknown.`,
    notRecorded:
      'This artifact records no server command. The Config tab has the stored spec and plan.',
    seeConfig: 'See Config',
    fileNote: (file: string) => `File published in the run’s artifact: ${file}.`,
    environmentNote:
      'Values come from the run’s artifact: its GPU job, aggregate, client configuration and CI record. “Not recorded” means the artifact does not state the value.',
    rows: {
      container_image: 'Engine image',
      engine: 'Engine',
      engine_revision: 'Runtime revision',
      model: 'Model',
      model_revision: 'Model revision',
      gpus: 'GPUs',
      cluster: 'Cluster',
      slurm_allocation: 'Slurm allocation',
      launcher: 'Launcher',
      client_environment: 'Client environment',
      client_build: 'Client build',
      inferencex_commit: 'InferenceX commit',
      workflow: 'Workflow',
      workflow_run: 'Workflow Run',
    } satisfies Record<VideoEnvironmentKey, string>,
  },
  zh: {
    description: '根据该运行随视频一同发布的文件，展示该部署的服务方式与测量方式。',
    run: '工作流运行',
    guide: '提交指南',
    loading: '正在读取该运行的产物…',
    failed: '无法读取该运行的产物。',
    missing: '该运行的产物不包含此部署。',
    recorded: (file: string) =>
      `GPU 作业在 ${file} 中记录的服务端完整环境变量和启动命令。随后，InferenceX 视频客户端按“配置”标签页中的 plan 对该服务发起测量。`,
    specOnly: (file: string) =>
      `${file} 中记录的服务端启动命令。该产物生成时 GPU 作业尚未记录启动信息，因此服务端环境变量未知。`,
    notRecorded: '该产物没有记录服务端启动命令。已存储的 spec 和 plan 见“配置”标签页。',
    seeConfig: '查看配置',
    fileNote: (file: string) => `该运行产物中发布的文件：${file}。`,
    environmentNote:
      '数值来自该运行的产物：GPU 作业记录、汇总结果、客户端配置和 CI 记录。“未记录”表示产物中没有该值。',
    rows: {
      container_image: '引擎镜像',
      engine: '引擎',
      engine_revision: 'Runtime 版本',
      model: '模型',
      model_revision: '模型版本',
      gpus: 'GPU',
      cluster: '集群',
      slurm_allocation: 'Slurm 资源分配',
      launcher: '启动器',
      client_environment: '客户端环境',
      client_build: '客户端构建',
      inferencex_commit: 'InferenceX commit',
      workflow: '工作流',
      workflow_run: '工作流运行',
    } satisfies Record<VideoEnvironmentKey, string>,
  },
} as const;

interface Props {
  point: VideoPoint;
  /** The point's artifact read; the detail page passes the one it already made. */
  read: PublishedCellRead<unknown>;
  /** One line naming the deployment, as the opening surface titles it. */
  meta: string;
  details: string;
  /** Whether the point is an unofficial run's overlay. */
  overlay: boolean;
  source: VideoReproduceSource;
  onClose: () => void;
}

/** The Reproduce sheet of one VideoGenX deployment, built from its published artifact. */
export function VideoReproduceSheet({
  point,
  read,
  meta,
  details,
  overlay,
  source,
  onClose,
}: Props) {
  const t = STRINGS[useLocale()];
  const [tab, setTab] = useState<ReproduceTab>('command');
  const [configId, setConfigId] = useState<string | null>(null);
  const stored = read.status === 'ready' ? read.published : null;
  const reproduce = useMemo(
    () => (stored ? videoReproduce(stored.bundle, stored.cell) : null),
    [stored],
  );
  useEffect(() => {
    track('video_results_reproduce_opened', { source, gpu: point.hardwareKey, overlay });
  }, [source, point.hardwareKey, overlay]);

  const pending =
    read.status === 'loading' ? (
      <p className="py-8 text-center text-sm text-muted-foreground">{t.loading}</p>
    ) : read.status === 'failed' ? (
      <p className="py-8 text-center text-sm text-destructive">{t.failed}</p>
    ) : reproduce === null ? (
      <EmptyState>{t.missing}</EmptyState>
    ) : undefined;
  const runUrl =
    reproduce?.environment.find((row) => row.key === 'workflow_run')?.value ??
    `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${encodeURIComponent(point.runId)}`;
  const commandFile = reproduce?.commandFile ?? null;

  return (
    <ReproduceSheet
      open
      onClose={() => {
        track('video_results_reproduce_closed', { source });
        onClose();
      }}
      description={t.description}
      meta={meta}
      details={<span>{details}</span>}
      actions={
        <>
          <Button asChild variant="outline" size="xs">
            <a href={runUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              {t.run}
            </a>
          </Button>
          <Button asChild variant="outline" size="xs">
            <a
              href={SUBMITTING_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="reproduce-submitting-guide"
              onClick={() => track('video_results_reproduce_guide_opened', { source })}
            >
              <BookOpen aria-hidden="true" />
              {t.guide}
            </a>
          </Button>
        </>
      }
      tab={tab}
      onTabChange={(value) => {
        setTab(value);
        track('video_results_reproduce_tab_changed', { tab: value, source });
      }}
      command={{
        text: reproduce?.command ?? null,
        note:
          commandFile === null
            ? null
            : commandFile.endsWith('gpu-job.json')
              ? t.recorded(commandFile)
              : t.specOnly(commandFile),
        fallback: reproduce?.command ? null : (
          <EmptyState
            action={
              <Button type="button" variant="outline" size="xs" onClick={() => setTab('config')}>
                {t.seeConfig}
              </Button>
            }
          >
            {t.notRecorded}
          </EmptyState>
        ),
      }}
      configs={(reproduce?.configs ?? []).map((config) => ({
        id: config.file,
        label: config.file.slice(config.file.lastIndexOf('/') + 1),
        text: config.text,
        note: t.fileNote(config.file),
      }))}
      configId={configId}
      onConfigChange={setConfigId}
      environment={(reproduce?.environment ?? []).map((row) => ({
        ...row,
        label: t.rows[row.key],
      }))}
      environmentNote={t.environmentNote}
      onCopied={(value) => track('video_results_reproduce_copied', { tab: value, source })}
      pending={pending}
    />
  );
}

/** The sheet for a point no artifact read has been made for yet, such as a chart point. */
export function VideoPointReproduceSheet({
  unofficialRun,
  ...props
}: Omit<Props, 'read'> & { unofficialRun: string | null }) {
  const read = usePublishedCell(props.point, unofficialRun);
  return <VideoReproduceSheet {...props} read={read} />;
}
