'use client';

import { Bot, Check, ExternalLink, FileText, Link2 } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import type { InferenceData } from '@/components/inference/types';
import { pointLogHref } from '@/components/inference/utils/tooltipUtils';
import { Button } from '@/components/ui/button';
import { useReproduce } from '@/hooks/api/use-reproduce';
import { track } from '@/lib/analytics/analytics';
import { useDialogCloseTracking } from '@/lib/analytics/use-dialog-close-tracking';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { useLocale } from '@/lib/i18n/use-locale';
import { buildAgentDeployInstructions } from '@/lib/reproduce/agent-deploy-instructions';
import { buildLaunchCommand, type LaunchCommand } from '@/lib/reproduce/launch-command';
import { buildReproduceConfig } from '@/lib/reproduce/reproduce-config';
import {
  replaceReproduceLink,
  withReproduceLink,
  REPRODUCE_OPENED_EVENT,
} from '@/lib/reproduce/reproduce-link';
import {
  buildReproduceEnvironment,
  type EnvironmentKey,
} from '@/lib/reproduce/reproduce-environment';
import { getDisplayLabel } from '@/lib/shared/utils';

import { EmptyState, ReproduceSheet, type ReproduceTab } from './ReproduceSheet';

export type ReproduceEntryPoint = 'scatter' | 'gpu_graph' | 'table';

const STRINGS = {
  en: {
    description:
      'How this benchmark point was produced, from its stored configuration, run metadata, and logs.',
    unofficial: 'Unofficial run',
    serverLog: 'Server log',
    run: 'Workflow Run',
    copyAgent: 'Copy deploy prompt for AI agent',
    copyAgentHint:
      'Copies a prompt with this launch, its config and the steps to deploy it, ready to paste into a coding agent such as Claude Code or Codex.',
    copiedAgent: 'Prompt copied',
    copyFailed: 'Copy failed',
    share: 'Share',
    shareHint: 'Copy a link that opens this panel',
    linkCopied: 'Link copied',
    loading: 'Loading launch record…',
    error: 'The launch record could not be loaded.',
    recorded: (file: string) =>
      `Exact environment and command for each process, as srtctl logged them in ${file}.`,
    engineArgs: (engine: string, file: string) =>
      `This run's logs record no launch command. These are the arguments ${engine} printed at startup in ${file}.`,
    noLogs: 'No logs are stored for this result, so its launch command is unknown.',
    notRecorded:
      'This framework did not log its launch command or arguments for this run. The Config tab has the stored configuration.',
    configNote:
      'Stored configuration of this result, identical to the config /api/v1/reproduce returns.',
    storedConfig: 'Stored config (JSON)',
    fileNote: (file: string) => `File saved with the run's logs: ${file}.`,
    overlay:
      'Launch logs are only stored for ingested results. The Config and Environment tabs show what this unofficial run reported.',
    seeConfig: 'See Config',
    environmentNote:
      'Values come from the stored result, its workflow run, worker fingerprints, and logs. “Not recorded” means no stored artifact states the value.',
    rows: {
      gpu_sku: 'GPU SKU',
      gpu_model: 'GPU model',
      container_image: 'Container image',
      launched_container: 'Launched container',
      framework: 'Framework',
      framework_build: 'Framework build',
      framework_commit: 'Framework commit (from image tag)',
      tensorrt_llm_version: 'TensorRT-LLM version',
      nccl_version: 'NCCL version',
      cuda_version: 'CUDA version',
      driver_version: 'Driver version',
      python_version: 'Python version',
      os: 'OS',
      router: 'Router',
      kv_offload_backend: 'KV offload backend',
      nodes: 'Nodes',
      gpus: 'GPUs',
      cpu: 'CPU',
      srtctl_version: 'srtctl version',
      recipe: 'srtctl recipe',
      inferencex_commit: 'InferenceX commit',
      workflow_run: 'Workflow Run',
    } satisfies Record<EnvironmentKey, string>,
  },
  zh: {
    description: '根据已存储的配置、运行元数据和日志，展示该基准测试数据点的产生方式。',
    unofficial: '非官方运行',
    serverLog: '服务器日志',
    run: '工作流运行',
    copyAgent: '复制 AI Agent 部署提示词',
    copyAgentHint:
      '复制一段包含本次启动命令、配置和部署步骤的提示词，可直接粘贴给 Claude Code、Codex 等 coding agent。',
    copiedAgent: '提示词已复制',
    copyFailed: '复制失败',
    share: '分享',
    shareHint: '复制可直接打开此面板的链接',
    linkCopied: '链接已复制',
    loading: '正在加载启动记录…',
    error: '无法加载启动记录。',
    recorded: (file: string) => `srtctl 在 ${file} 中记录的各进程完整环境变量和启动命令。`,
    engineArgs: (engine: string, file: string) =>
      `该运行的日志未记录启动命令。以下是 ${engine} 启动时在 ${file} 中输出的参数。`,
    noLogs: '该结果没有已存储的日志，因此无法得知其启动命令。',
    notRecorded: '该框架在本次运行中未输出启动命令或参数。已存储的配置见“配置”标签页。',
    configNote: '该结果已存储的配置，与 /api/v1/reproduce 返回的 config 完全一致。',
    storedConfig: '已存储配置（JSON）',
    fileNote: (file: string) => `运行时随日志保存的原始文件：${file}。`,
    overlay:
      '只有已导入的结果才会存储启动日志。“配置”和“运行环境”标签页展示的是该非官方运行上报的信息。',
    seeConfig: '查看配置',
    environmentNote:
      '数值来自已存储的结果、对应的工作流运行、worker 环境指纹及日志。“未记录”表示没有任何已存储的产物包含该值。',
    rows: {
      gpu_sku: 'GPU SKU',
      gpu_model: 'GPU 型号',
      container_image: '容器镜像',
      launched_container: '实际启动的容器',
      framework: '框架',
      framework_build: '框架构建版本',
      framework_commit: '框架 commit（取自镜像标签）',
      tensorrt_llm_version: 'TensorRT-LLM 版本',
      nccl_version: 'NCCL 版本',
      cuda_version: 'CUDA 版本',
      driver_version: '驱动版本',
      python_version: 'Python 版本',
      os: '操作系统',
      router: 'Router',
      kv_offload_backend: 'KV offload 后端',
      nodes: '节点',
      gpus: 'GPU',
      cpu: 'CPU',
      srtctl_version: 'srtctl 版本',
      recipe: 'srtctl 配置方案',
      inferencex_commit: 'InferenceX commit',
      workflow_run: '工作流运行',
    } satisfies Record<EnvironmentKey, string>,
  },
} as const;

function commandText(command: LaunchCommand | null): string | null {
  if (!command) return null;
  if (command.kind === 'recorded') return command.script;
  if (command.kind === 'engine-args') return command.text;
  return null;
}

const STORED_CONFIG = 'stored';

interface Props {
  point: InferenceData | null;
  source: ReproduceEntryPoint | 'link';
  onClose: () => void;
  /** The tab to open on, such as the one a shared link names. */
  initialTab?: ReproduceTab;
}

export function ReproduceDrawer({ point, source, onClose, initialTab = 'command' }: Props) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const [tab, setTab] = useState<ReproduceTab>('command');
  const [configId, setConfigId] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copies, setCopies] = useState(0);
  const [shareStatus, setShareStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [shares, setShares] = useState(0);
  // Identifies this drawer as the writer of the address-bar link.
  const [linkOwner] = useState(() => ({}));
  const persistedId = point && isPersistedBenchmarkId(point.id) ? point.id : null;
  const { data: payload, isPending, isError } = useReproduce(persistedId, persistedId !== null);
  const open = point !== null;
  const framework = point?.framework ?? '';

  useDialogCloseTracking(open, 'inference_reproduce_closed', { source });
  // One reset timer per status change; a newer copy or point cancels the previous one.
  useEffect(() => {
    if (copyStatus === 'idle') return;
    const timer = setTimeout(() => setCopyStatus('idle'), 2000);
    return () => clearTimeout(timer);
  }, [copyStatus, copies, point]);
  useEffect(() => {
    if (shareStatus === 'idle') return;
    const timer = setTimeout(() => setShareStatus('idle'), 2000);
    return () => clearTimeout(timer);
  }, [shareStatus, shares]);
  // The address bar names the open drawer, so a reload or a copied address reopens it.
  useEffect(() => {
    if (persistedId === null) return;
    replaceReproduceLink({ id: persistedId, tab }, linkOwner);
  }, [persistedId, tab]);
  useEffect(() => {
    if (persistedId === null) return;
    return () => replaceReproduceLink(null, linkOwner);
  }, [persistedId]);
  useEffect(() => {
    if (!point) return;
    setTab(initialTab);
    setConfigId(null);
    setCopyStatus('idle');
    setShareStatus('idle');
    if (source !== 'link') window.dispatchEvent(new Event(REPRODUCE_OPENED_EVENT));
    track('inference_reproduce_opened', {
      source,
      id: point.id,
      gpu: String(point.hwKey),
      framework: point.framework,
      overlay: !isPersistedBenchmarkId(point.id),
    });
    // A linked drawer opens on the tab its link names; later points start on the command.
  }, [point, source]);

  if (!point) return null;

  const hardwareLabel = getDisplayLabel(
    getInferenceHardwareConfig(String(point.hwKey), point.model, [point]),
  );
  const configText = JSON.stringify(buildReproduceConfig(point), null, 2);
  const environment = buildReproduceEnvironment(point, payload ?? null);
  const command =
    persistedId !== null && payload !== undefined
      ? buildLaunchCommand(payload?.logs ?? null, point.image ?? null)
      : null;
  const runUrl = payload?.run.run_url ?? point.run_url;
  const logHref =
    persistedId !== null && payload?.logs
      ? pointLogHref(persistedId, point.benchmark_type, point.model, locale)
      : null;
  const workload =
    point.benchmark_type === 'agentic_traces'
      ? 'AgentX'
      : point.isl && point.osl
        ? `ISL ${point.isl} · OSL ${point.osl}`
        : null;

  let commandFallback: ReactNode = null;
  let commandNote: string | null = null;
  if (persistedId === null) {
    commandFallback = <EmptyState>{t.overlay}</EmptyState>;
  } else if (isPending) {
    commandFallback = <p className="py-8 text-center text-sm text-muted-foreground">{t.loading}</p>;
  } else if (isError) {
    commandFallback = <p className="py-8 text-center text-sm text-destructive">{t.error}</p>;
  } else if (command?.kind === 'recorded' || command?.kind === 'engine-args') {
    commandNote =
      command.kind === 'recorded'
        ? t.recorded(command.file)
        : t.engineArgs(command.engine, command.file);
  } else {
    commandFallback = (
      <EmptyState
        action={
          <Button type="button" variant="outline" size="xs" onClick={() => setTab('config')}>
            {t.seeConfig}
          </Button>
        }
      >
        {command?.kind === 'unavailable' && command.reason === 'no-logs' ? t.noLogs : t.notRecorded}
      </EmptyState>
    );
  }
  const configSources = [
    ...(payload?.logs?.config_files ?? []).map((file) => ({
      id: file.file,
      label: file.file.slice(file.file.lastIndexOf('/') + 1),
      text: file.text,
      note: t.fileNote(file.file),
    })),
    { id: STORED_CONFIG, label: t.storedConfig, text: configText, note: t.configNote },
  ];

  return (
    <ReproduceSheet
      open={open}
      onClose={onClose}
      description={t.description}
      meta={[
        hardwareLabel,
        point.precision.toUpperCase(),
        `conc ${point.conc}`,
        persistedId === null ? t.unofficial : `#${persistedId}`,
      ].join(' · ')}
      details={
        <>
          {workload && <span className="font-medium text-foreground">{workload}</span>}
          <span>{point.actualDate ?? point.date}</span>
        </>
      }
      actions={
        <>
          <Button
            size="xs"
            title={t.copyAgentHint}
            data-testid="reproduce-copy-agent-instructions"
            // Persisted points wait for their launch record; a failed fetch copies without it.
            disabled={persistedId !== null && payload === undefined && !isError}
            onClick={() => {
              const text = buildAgentDeployInstructions({
                point,
                payload: payload ?? null,
                command,
                origin: window.location.origin,
              });
              setCopies((count) => count + 1);
              // A missing clipboard throws synchronously; route it into the same failure path.
              void Promise.resolve()
                .then(() => navigator.clipboard.writeText(text))
                .then(
                  () => {
                    setCopyStatus('copied');
                    track('inference_agent_deploy_instructions_copied', { source, framework });
                  },
                  () => setCopyStatus('failed'),
                );
            }}
          >
            {copyStatus === 'copied' ? <Check aria-hidden="true" /> : <Bot aria-hidden="true" />}
            <span aria-live="polite">
              {copyStatus === 'copied'
                ? t.copiedAgent
                : copyStatus === 'failed'
                  ? t.copyFailed
                  : t.copyAgent}
            </span>
          </Button>
          {persistedId !== null && (
            <Button
              variant="outline"
              size="xs"
              title={t.shareHint}
              data-testid="reproduce-share"
              onClick={() => {
                setShares((count) => count + 1);
                const url = withReproduceLink(window.location.href, { id: persistedId, tab });
                void Promise.resolve()
                  .then(() => navigator.clipboard.writeText(url))
                  .then(
                    () => {
                      setShareStatus('copied');
                      track('inference_reproduce_link_copied', { tab, framework, source });
                    },
                    () => setShareStatus('failed'),
                  );
              }}
            >
              {shareStatus === 'copied' ? (
                <Check aria-hidden="true" />
              ) : (
                <Link2 aria-hidden="true" />
              )}
              <span aria-live="polite">
                {shareStatus === 'copied'
                  ? t.linkCopied
                  : shareStatus === 'failed'
                    ? t.copyFailed
                    : t.share}
              </span>
            </Button>
          )}
          {logHref && (
            <Button asChild variant="outline" size="xs">
              <a
                href={logHref}
                data-testid="reproduce-server-log"
                onClick={() =>
                  track('inference_reproduce_server_log_clicked', { framework, source })
                }
              >
                <FileText aria-hidden="true" />
                {t.serverLog}
              </a>
            </Button>
          )}
          {runUrl && (
            <Button asChild variant="outline" size="xs">
              <a href={runUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden="true" />
                {t.run}
              </a>
            </Button>
          )}
        </>
      }
      tab={tab}
      onTabChange={(value) => {
        setTab(value);
        track('inference_reproduce_tab_changed', { tab: value, framework, source });
      }}
      command={{ text: commandText(command), note: commandNote, fallback: commandFallback }}
      configs={configSources}
      configId={configId}
      onConfigChange={setConfigId}
      environment={environment.map((row) => ({ ...row, label: t.rows[row.key] }))}
      environmentNote={t.environmentNote}
      onCopied={(value) => track('inference_reproduce_copied', { tab: value, framework, source })}
    />
  );
}
