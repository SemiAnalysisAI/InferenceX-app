'use client';

import { useMemo } from 'react';

import { track } from '@/lib/analytics/analytics';
import {
  buildRunConfig,
  decodeRunConfig,
  encodeRunConfig,
  normalizeRunConfig,
  INFERENCEX_CONFIGS_URL,
  RUN_PLATFORMS,
  RUN_STRICTNESS,
  RUN_TOPOLOGIES,
  RUN_WORKLOADS,
  type RunConfigNote,
  type RunConfigSelection,
  type RunPlatform,
  type RunStrictness,
  type RunTopology,
  type RunWorkload,
  strictnessBlock,
  workloadBlock,
} from '@/lib/powerx/run-config';

import { Chips, WidgetFrame, type WidgetProps } from '@/components/tutorial/widget-chrome';

import { CopyButton, useWidgetHash } from './widget-chrome';

const STRINGS = {
  en: {
    platform: 'Platform',
    platforms: { hgx: 'NVIDIA HGX', nvl72: 'NVIDIA NVL72', amd: 'AMD' },
    platformTitles: {
      hgx: 'H100, H200, B200, B300: dcgm-exporter; no CPU exporter',
      nvl72: 'GB200, GB300: dcgm-exporter per compute tray; Grace CPU over ACPI',
      amd: 'MI300X, MI325X, MI355X: device-metrics-exporter; CPU over RAPL',
    },
    topology: 'Topology',
    topologies: { single: 'Single node', multi: 'Multi-node' },
    topologyTitles: {
      single: "The cluster's native exporter; nothing to add to the matrix",
      multi: 'Measured by default on every cluster with a GPU exporter, AMD included',
    },
    more: 'More options',
    workload: 'Workload',
    workloads: { fixed: 'Fixed sequence', agentx: 'AgentX' },
    strictness: 'Strictness',
    strictnessOptions: {
      'best-effort': 'Best effort',
      require: 'Require GPU power',
      'require-cpu': 'Require GPU + CPU power',
    },
    strictnessTitles: {
      'best-effort': 'An invalid window records power_valid: 0 and the point keeps its result',
      require: 'power: true fails the point on an invalid GPU window',
      'require-cpu': 'cpu-power: true also fails the point without a valid CPU leg',
    },
    blocks: {
      'nvl72-single-fixed':
        'nvidia-master.yaml has no single-node NVL72 fixed-sequence entry; single-node NVL72 runs AgentX.',
      'single-require':
        "Single-node rows take no GPU power field; the e2e-tests workflow's require-power input fails the job on an invalid window.",
      'hgx-cpu': 'No HGX cluster declares a CPU power exporter, so cpu-power: true is rejected.',
      'single-agentx-cpu':
        'cpu-power needs power: true beside it, and single-node AgentX rows reject power.',
    },
    copy: 'Copy YAML',
    notes: {
      'multi-default':
        'No field needed: every multi-node point on a cluster with a GPU exporter measures GPU power, and CPU power where the cluster has a CPU exporter, unless its recipe runs etcd and NATS on a dedicated node. A failed window keeps the result.',
      'multi-require':
        'power: true fails the point on failed telemetry or invalid AgentX power, and is rejected on a cluster without a GPU exporter.',
      'cpu-require':
        "cpu-power: true needs power: true beside it and binds the cluster's CPU exporter, so a missing CPU leg fails the point too.",
      'single-node':
        "Single-node rows use the cluster's native exporter, and its CPU exporter where it has one; power: true is rejected on them.",
      'single-cpu':
        'On a single-node fixed-sequence row, cpu-power: true alone counts a missing CPU leg as invalid.',
      'nvl72-grace':
        'On NVL72 the Grace socket is measured when its window passes the Grace check.',
      'amd-exporter':
        'AMD rows read device-metrics-exporter at 1 s, single-node and multi-node alike; the metric is package power.',
    },
    reference: 'Field reference',
  },
  zh: {
    platform: '平台',
    platforms: { hgx: 'NVIDIA HGX', nvl72: 'NVIDIA NVL72', amd: 'AMD' },
    platformTitles: {
      hgx: 'H100、H200、B200、B300：dcgm-exporter；无 CPU exporter',
      nvl72: 'GB200、GB300：每个计算托盘一个 dcgm-exporter；Grace CPU 经 ACPI 采集',
      amd: 'MI300X、MI325X、MI355X：device-metrics-exporter；CPU 经 RAPL 采集',
    },
    topology: '拓扑',
    topologies: { single: '单节点', multi: '多节点' },
    topologyTitles: {
      single: '使用集群自带的 exporter，matrix 无需改动',
      multi: '所有带 GPU exporter 的集群默认采集，包括 AMD',
    },
    more: '更多选项',
    workload: '工作负载',
    workloads: { fixed: '固定序列', agentx: 'AgentX' },
    strictness: '严格程度',
    strictnessOptions: {
      'best-effort': '尽力而为',
      require: '要求 GPU 功耗有效',
      'require-cpu': '要求 GPU + CPU 功耗有效',
    },
    strictnessTitles: {
      'best-effort': '窗口无效时记录 power_valid: 0，数据点保留结果',
      require: 'power: true 会让 GPU 窗口无效的数据点直接失败',
      'require-cpu': 'cpu-power: true 还会让缺少有效 CPU 数据的数据点失败',
    },
    blocks: {
      'nvl72-single-fixed':
        'nvidia-master.yaml 中没有单节点 NVL72 固定序列条目；单节点 NVL72 只跑 AgentX。',
      'single-require':
        '单节点条目没有 GPU 功耗字段；e2e-tests 工作流的 require-power 输入会让窗口无效的任务失败。',
      'hgx-cpu': '没有 HGX 集群声明 CPU 功耗 exporter，因此 cpu-power: true 会被拒绝。',
      'single-agentx-cpu': 'cpu-power 需要同时设置 power: true，而单节点 AgentX 条目不接受 power。',
    },
    copy: '复制 YAML',
    notes: {
      'multi-default':
        '无需任何字段：带 GPU exporter 的集群上，每个多节点数据点都会采集 GPU 功耗，集群有 CPU exporter 时也采集 CPU 功耗；配方在独立节点上运行 etcd 和 NATS 时除外。窗口无效时结果保留。',
      'multi-require':
        'power: true 会让遥测失败或 AgentX 功耗无效的数据点直接失败；在没有 GPU exporter 的集群上会被拒绝。',
      'cpu-require':
        'cpu-power: true 需要同时设置 power: true，并绑定集群的 CPU exporter，缺少 CPU 数据同样会让数据点失败。',
      'single-node':
        '单节点条目使用集群自带的 exporter，集群有 CPU exporter 时也一并采集；不接受 power: true。',
      'single-cpu':
        '在单节点固定序列条目上，单独设置 cpu-power: true 即可把缺少 CPU 数据视为无效。',
      'nvl72-grace': 'NVL72 上窗口通过 Grace 校验时，Grace socket 为实测值。',
      'amd-exporter':
        'AMD 条目无论单节点还是多节点，都以 1 s 读取 device-metrics-exporter，指标为封装功耗。',
    },
    reference: '字段参考',
  },
} as const;

const HASH_KEY = 'rc';

export function RunConfigWidget({ locale, alt }: WidgetProps) {
  const t = STRINGS[locale];
  const [selection, setSelection] = useWidgetHash<RunConfigSelection>(
    HASH_KEY,
    encodeRunConfig,
    decodeRunConfig,
  );
  const config = useMemo(() => buildRunConfig(selection), [selection]);
  const update = (patch: Partial<RunConfigSelection>, event: string, value: string) => {
    setSelection(normalizeRunConfig({ ...selection, ...patch }));
    track(`powerx_tutorial_run_config_${event}`, { value });
  };

  return (
    <WidgetFrame scope="powerx" name="run-config" alt={alt}>
      <div className="grid gap-x-8 gap-y-3 sm:grid-cols-[auto_1fr]">
        <span className="pt-2 text-sm font-medium text-foreground sm:w-20">{t.platform}</span>
        <Chips<RunPlatform>
          label={t.platform}
          value={selection.platform}
          onChange={(platform) => update({ platform }, 'platform', platform)}
          options={RUN_PLATFORMS.map((key) => ({
            value: key,
            label: t.platforms[key],
            title: t.platformTitles[key],
          }))}
        />
        <span className="pt-2 text-sm font-medium text-foreground sm:w-20">{t.topology}</span>
        <Chips<RunTopology>
          label={t.topology}
          value={selection.topology}
          onChange={(topology) => update({ topology }, 'topology', topology)}
          options={RUN_TOPOLOGIES.map((key) => ({
            value: key,
            label: t.topologies[key],
            title: t.topologyTitles[key],
          }))}
        />
      </div>
      <details
        className="group mt-3"
        onToggle={(event) => {
          if (event.currentTarget.open) track('powerx_tutorial_run_config_more_opened');
        }}
      >
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground md:min-h-9 [&::-webkit-details-marker]:hidden">
          <span aria-hidden="true" className="group-open:rotate-45">
            +
          </span>
          {t.more}
        </summary>
        <div className="mt-2 grid gap-x-8 gap-y-3 sm:grid-cols-[auto_1fr]">
          <span className="pt-2 text-sm font-medium text-foreground sm:w-20">{t.workload}</span>
          <Chips<RunWorkload>
            label={t.workload}
            value={selection.workload}
            onChange={(workload) => update({ workload }, 'workload', workload)}
            options={RUN_WORKLOADS.map((key) => {
              const block = workloadBlock(selection, key);
              return {
                value: key,
                label: t.workloads[key],
                disabled: block ? t.blocks[block] : null,
              };
            })}
          />
          <span className="pt-2 text-sm font-medium text-foreground sm:w-20">{t.strictness}</span>
          <Chips<RunStrictness>
            label={t.strictness}
            value={selection.strictness}
            onChange={(strictness) => update({ strictness }, 'strictness', strictness)}
            options={RUN_STRICTNESS.map((key) => {
              const block = strictnessBlock(selection, key);
              return {
                value: key,
                label: t.strictnessOptions[key],
                title: block ? undefined : t.strictnessTitles[key],
                disabled: block ? t.blocks[block] : null,
              };
            })}
          />
        </div>
      </details>

      <div className="mt-4 overflow-hidden rounded-lg border border-border/60">
        <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-1">
          <span className="font-mono text-xs text-muted-foreground">
            {config.file} · {config.entry}
          </span>
          <CopyButton
            text={config.yaml}
            label={t.copy}
            locale={locale}
            event="powerx_tutorial_run_config_copied"
          />
        </div>
        <pre
          data-testid="powerx-run-config-yaml"
          className="overflow-x-auto px-4 py-3 font-mono text-xs leading-5 text-foreground"
        >
          {config.yaml}
        </pre>
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        <a
          href={INFERENCEX_CONFIGS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-brand hover:underline"
        >
          {t.reference}
        </a>
      </p>
      {config.notes.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm leading-6 text-muted-foreground">
          {config.notes.map((note: RunConfigNote) => (
            <li key={note}>{t.notes[note]}</li>
          ))}
        </ul>
      )}
    </WidgetFrame>
  );
}
