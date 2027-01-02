import { ArrowDown, ArrowRight } from 'lucide-react';

import { Heading } from '@/components/ui/heading';

import { AgentXMethodologyLink } from './agentx-methodology-link';
import { AgentXSessionReplay } from './agentx-session-replay';
import { AgentXOptimizationsCallout } from './agentx-optimizations-callout';
import { AgentXTelemetryCallout } from './agentx-telemetry-callout';
import { AgentXQuickstartCallout } from './agentx-quickstart';
import { DatasetList } from './dataset-list';
import { FactGrid } from './fact-grid';
import { AGENTX_ROUTE, DEFAULT_INFERENCE_PATH } from '@/lib/routing/dashboard-routes';

type Locale = 'en' | 'zh';

const CONTENT = {
  en: {
    title: 'AgentX',
    summary: 'Replay data from 393 opt‑in Claude Code sessions.',
    datasets: 'Datasets',
    guides: 'Guides',
    intro:
      'The published traces remove prompts, code, and tool payloads while retaining request lengths, prefix reuse, subagent branches, and timing.',
    processTitle: 'How an AgentX Run Is Built',
    steps: [
      {
        title: 'Capture',
        description:
          'An opt-in HTTP proxy records request and response timing, token counts, conversation IDs, and subagent IDs as sessions run.',
      },
      {
        title: 'Transform',
        description:
          'Original prompts, source code, tool arguments, and tool results are removed. Inputs become session-scoped chained hashes in 64-token blocks, preserving matching prefixes without revealing content.',
      },
      {
        title: 'Reconstruct',
        description:
          'AIPerf fills those blocks with deterministic synthetic coding and tool-use tokens, then rebuilds each session as a directed acyclic graph (DAG) of main-agent turns, parallel subagents, auxiliary requests, and inter-turn tool time.',
      },
      {
        title: 'Replay and Measure',
        description:
          'A seeded warmup establishes cache state before each configuration is profiled for one hour across a sweep of concurrent clients. Per-replay cache-bust markers stop unrelated sessions from sharing prefixes.',
      },
    ],
    datasetTitle: 'What Is in the v1.0 Dataset',
    datasetIntro:
      'AgentX v1.0 uses 393 Claude Code sessions selected from an internal, opt-in trace corpus. Eligible sessions contain at least 20 requests, use Claude Code 2.1.139 or newer, and have no more than 10 concurrent subagents. Processing removes duplicate requests, client-specific security-monitor and title-generation calls, and reconstructed inputs above 990k tokens.',
    profileLabel: 'v1.0 trace profile',
    stats: [
      { value: '393', label: 'sessions' },
      { value: '142k', label: 'median input tokens / request' },
      { value: '444', label: 'median output tokens / request' },
      { value: '44%', label: 'sessions with subagents' },
    ],
    controlsTitle: 'Replay Controls',
    controls: [
      {
        title: 'Steady-State Start',
        description:
          'A fixed seed selects a point 25–75% through each conversation. Primer requests and 10 additional warmup requests per replay lane materialize KV cache before profiling begins.',
      },
      {
        title: 'Deterministic Replay',
        description:
          'The seed fixes conversation sampling, starting points, and synthetic content. Reported metrics cover only the one-hour profiling window, not warmup.',
      },
      {
        title: 'Speculative Decoding',
        description:
          'Because synthetic tokens can distort draft-token acceptance, AgentX forces an acceptance length measured with SPEED-Bench for each model, speculator, draft length, and thinking-mode combination.',
      },
      {
        title: 'DRAM Offload',
        description:
          'Servers without standardized DRAM are capped at 3 TB. Standard GB200 NVL72, GB300 NVL72, and TPUv7 systems use installed capacity, and every configuration may access only the share proportional to its GPU allocation.',
      },
    ],
    readingTitle: 'How to Read AgentX Results',
    reading:
      'Concurrency means concurrent agent clients, not a fixed request batch. AgentX is closed loop, so faster configurations complete more requests and can encounter a slightly different workload mix. This variation is most visible at low concurrency. Report throughput with time to first token (TTFT) and interactivity; a single latency statistic does not describe the full run.',
    qualityNote:
      'AgentX measures serving-system performance. Its synthetic payloads do not support model-quality evaluation.',
    limits:
      'The client cannot observe provider-side chat templates, proprietary tokenizers, server tools, encrypted reasoning content, or the exact token expansion of images and documents. AgentX uses deterministic placeholders and model-specific padding for those inputs. The resulting traces reproduce request lengths, timing, conversation topology, and KV-reuse patterns. They do not contain the original conversations.',
    variantsLabel: 'Dataset variants',
    variants: [
      {
        title: 'full',
        description: 'The complete AgentX v1.0 replay set, including contexts up to 1M tokens.',
      },
      {
        title: '256k',
        description:
          'A context-limited variant for models and inference engines configured with a maximum context of 256k tokens.',
      },
    ],
    methodologyCta: 'Read the full methodology',
    resultsCta: 'Results',
  },
  zh: {
    title: 'AgentX',
    summary: '回放数据源自 393 个自愿共享的 Claude Code 会话。',
    datasets: '数据集',
    guides: '使用指南',
    intro:
      '公开的 trace 已移除 prompt、源代码和工具调用的参数与返回内容，保留了请求长度、前缀复用关系、subagent 分支和时间信息。',
    processTitle: 'AgentX 如何构建一次回放',
    steps: [
      {
        title: '采集',
        description:
          '参与者自愿启用 HTTP 代理后，代理会在会话期间记录请求与响应的时间信息、token 数量、会话 ID 和 subagent ID。',
      },
      {
        title: '转换',
        description:
          '原始 prompt、源代码、tool argument 和 tool result 均会移除。Input 按 64-token block 转换为会话内串联 hash，在不暴露内容的前提下保留相同 prefix。',
      },
      {
        title: '重建',
        description:
          'AIPerf 用确定性生成的 coding token 和 tool-use token 填充这些 block，再将每个会话重建为有向无环图（DAG）。图中包含 main agent 轮次、并行 subagent、辅助请求，以及轮次间的 tool 执行时间。',
      },
      {
        title: '回放与测量',
        description:
          '每种配置先用固定 seed 执行 warmup，建立 cache 状态；随后在不同并发客户端数量下进行一小时 profiling。每次回放都会加入独立的 cache-bust 标记，避免无关会话共享 prefix。',
      },
    ],
    datasetTitle: 'AgentX v1.0 数据集概况',
    datasetIntro:
      'AgentX v1.0 数据集包含从内部自愿采集的 trace 中筛选出的 393 个 Claude Code 会话。入选会话需至少包含 20 个请求，Claude Code 版本不低于 2.1.139，同时运行的 subagent 不超过 10 个。处理过程中还会移除重复请求、客户端特有的安全监控和标题生成请求，以及重建后 input 长度超过 990k token 的请求。',
    profileLabel: 'v1.0 trace 概况',
    stats: [
      { value: '393', label: '会话数' },
      { value: '142k', label: '单请求 input token 数中位数' },
      { value: '444', label: '单请求 output token 数中位数' },
      { value: '44%', label: '含 subagent 的会话' },
    ],
    controlsTitle: '回放控制',
    controls: [
      {
        title: '从稳态开始测量',
        description:
          '固定 seed 会从每段会话 25%–75% 的区间内选择起点。正式 profiling 前，primer 请求和每条回放通道额外执行的 10 个 warmup 请求会先建立 KV cache。',
      },
      {
        title: '确定性回放',
        description:
          '固定 seed 决定会话采样、起点和合成内容。对外报告的指标仅覆盖一小时 profiling 窗口，不包含 warmup。',
      },
      {
        title: '投机解码',
        description:
          '合成 token 可能影响 draft token 的接受率，因此 AgentX 会按 model、speculator、draft length 和 thinking mode 的组合，采用 SPEED-Bench 的实测结果固定 acceptance length。',
      },
      {
        title: 'DRAM Offload',
        description:
          '对于没有标准 DRAM 配置的服务器，可用 DRAM 上限为 3 TB。GB200 NVL72、GB300 NVL72 和 TPUv7 标准系统按实际装机容量计算；每种配置只能使用与其 GPU 分配比例相对应的 DRAM。',
      },
    ],
    readingTitle: '如何解读 AgentX 结果',
    reading:
      '这里的 concurrency 指同时运行的 agent 客户端数量，而不是固定大小的 request batch。AgentX 采用 closed-loop 模式，因此速度更快的配置会完成更多请求，实际遇到的工作负载组合可能略有差异；低并发时这种差异最明显。报告吞吐量时，应同时给出首 token 延迟（TTFT）和 interactivity；单看一个 latency 指标不足以反映整次运行。',
    qualityNote: 'AgentX 衡量推理系统性能。合成 payload 不能用于模型质量评估。',
    limits:
      '客户端无法观测服务端的 chat template、专有 tokenizer、服务端 tool、加密 reasoning 内容，也无法准确获知图片和文档展开后的 token 数量。AgentX 对这些输入使用确定性 placeholder 和针对不同模型的 padding。重建后的 trace 会复现请求长度、时间关系、会话拓扑和 KV 复用模式，但不包含原始会话内容。',
    variantsLabel: '数据集变体',
    variants: [
      {
        title: 'full',
        description: '完整的 AgentX v1.0 回放集，包含最长 1M token 的上下文。',
      },
      {
        title: '256k',
        description: '适用于最大上下文配置为 256k token 的模型和推理引擎。',
      },
    ],
    methodologyCta: '查看完整测试方法',
    resultsCta: '性能结果',
  },
} as const;

export function AgentXMethodology({ locale }: { locale: Locale }) {
  const t = CONTENT[locale];

  return (
    <div
      className="mx-auto max-w-7xl space-y-8 px-4 pt-1 pb-10 lg:px-8 lg:pt-6"
      data-testid="agentx-methodology"
    >
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:gap-6">
        <header className="flex min-w-0 flex-wrap items-center gap-x-2 border-b border-border pb-4 sm:gap-x-5">
          <Heading as="h1" level="page" className="text-title">
            {t.title}
          </Heading>
          <p className="text-sm leading-5 text-pretty text-muted-foreground max-lg:order-last max-lg:basis-full lg:text-base">
            {t.summary}
          </p>
          <nav
            aria-label={t.title}
            className="ml-auto flex flex-wrap gap-x-2 text-xs font-medium min-[23rem]:gap-x-3 min-[23rem]:text-sm sm:gap-x-5"
          >
            <AgentXMethodologyLink
              href="#datasets"
              prefetch={false}
              analyticsEvent="agentx_section_opened"
              analyticsTarget="datasets"
              className="inline-flex min-h-11 items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
            >
              {t.datasets}
              <ArrowDown aria-hidden="true" className="hidden size-4 sm:block" />
            </AgentXMethodologyLink>
            <AgentXMethodologyLink
              href="#guides"
              prefetch={false}
              analyticsEvent="agentx_section_opened"
              analyticsTarget="guides"
              className="inline-flex min-h-11 items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
            >
              {t.guides}
              <ArrowDown aria-hidden="true" className="hidden size-4 sm:block" />
            </AgentXMethodologyLink>
            <AgentXMethodologyLink
              href={locale === 'zh' ? `/zh${DEFAULT_INFERENCE_PATH}` : DEFAULT_INFERENCE_PATH}
              analyticsEvent="agentx_results_opened"
              analyticsTarget="methodology-header"
              data-testid="agentx-results-cta"
              className="inline-flex min-h-11 items-center gap-1 text-brand hover:underline"
            >
              {t.resultsCta}
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </AgentXMethodologyLink>
          </nav>
        </header>
        <AgentXSessionReplay locale={locale} />
        <section className="grid grid-cols-1 gap-x-10 border-t border-border pt-5 lg:grid-cols-[minmax(0,2.25fr)_minmax(18rem,1fr)]">
          <h2 className="text-lg font-semibold lg:col-span-2">{t.profileLabel}</h2>
          <FactGrid items={t.stats} />
          <p className="mt-4 max-w-measure text-sm leading-6 text-muted-foreground">{t.intro}</p>
        </section>
      </div>

      <section id="datasets" className="scroll-mt-24">
        <Heading className="mb-3 font-semibold">{t.datasets}</Heading>
        <DatasetList />
      </section>

      <section id="guides" className="scroll-mt-24 border-t border-border pt-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3">
          <Heading className="font-semibold">{t.guides}</Heading>
          <AgentXMethodologyLink
            href={`${locale === 'zh' ? '/zh' : ''}${AGENTX_ROUTE.path}/methodology`}
            analyticsEvent="agentx_methodology_opened"
            analyticsTarget="compact-overview"
            data-testid="agentx-methodology-cta"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand hover:underline"
          >
            {t.methodologyCta}
            <ArrowRight aria-hidden="true" className="size-4" />
          </AgentXMethodologyLink>
        </div>
        <div className="grid gap-6 lg:grid-cols-2 lg:gap-12">
          <AgentXQuickstartCallout locale={locale} wide />
          <div className="space-y-6">
            <AgentXTelemetryCallout locale={locale} />
            <AgentXOptimizationsCallout locale={locale} />
          </div>
        </div>
      </section>

      <div className="grid gap-8 border-t border-border pt-6 lg:grid-cols-2 lg:gap-x-12">
        <section aria-labelledby="agentx-process-title">
          <h2 id="agentx-process-title" className="mb-3 text-base font-semibold text-foreground">
            {t.processTitle}
          </h2>
          <ol className="space-y-4">
            {t.steps.map((step, index) => (
              <li
                key={step.title}
                className="grid grid-cols-[2rem_1fr]"
                data-testid="agentx-methodology-step"
              >
                <span className="text-sm tabular-nums text-brand">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h3 className="text-sm font-semibold text-foreground">{step.title}</h3>
                <p className="col-start-2 mt-1 text-sm leading-6 text-muted-foreground">
                  {step.description}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="agentx-dataset-title">
          <h2 id="agentx-dataset-title" className="mb-2 text-base font-semibold text-foreground">
            {t.datasetTitle}
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">{t.datasetIntro}</p>
          <ul
            aria-label={t.variantsLabel}
            className="mt-4 space-y-1.5 text-sm leading-6 text-muted-foreground"
          >
            {t.variants.map((variant) => (
              <li key={variant.title}>
                <strong className="font-semibold text-foreground">{variant.title}</strong>:{' '}
                {variant.description}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="agentx-controls-title">
          <h2 id="agentx-controls-title" className="mb-3 text-base font-semibold text-foreground">
            {t.controlsTitle}
          </h2>
          <dl className="grid gap-4">
            {t.controls.map((control) => (
              <div key={control.title}>
                <dt className="text-sm font-semibold text-foreground">{control.title}</dt>
                <dd className="mt-1 text-sm leading-6 text-muted-foreground">
                  {control.description}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="agentx-reading-title">
          <h2 id="agentx-reading-title" className="mb-2 text-base font-semibold text-foreground">
            {t.readingTitle}
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">{t.reading}</p>
          <p className="mt-3 border-l-2 border-border px-4 py-1 text-sm font-medium leading-6 text-foreground">
            {t.qualityNote}
          </p>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{t.limits}</p>
        </section>
      </div>
    </div>
  );
}
