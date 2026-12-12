import { SITE_URL } from '@semianalysisai/inferencex-constants';

import { type Locale, localePath } from '@/lib/i18n/i18n';

export interface NewsCopy {
  title: string;
  summary: string;
}

export interface NewsEntry {
  /** Stable anchor and notification key. Never rename one after it ships. */
  id: string;
  date: string;
  /** Site path (`/infx/...`) or absolute URL the entry points to. */
  href?: string;
  en: NewsCopy;
  zh: NewsCopy;
}

const NEWS_ENTRIES: readonly NewsEntry[] = [
  {
    id: 'agentx-launch',
    date: '2026-08-24',
    href: '/blog/agentx-inferencexv3-does-cuda-moat',
    en: {
      title: 'AgentX launches: agentic inference benchmarks',
      summary:
        'InferenceX v3 adds AgentX, which benchmarks long-context, multi-turn agentic sessions on GB300 NVL72, B300, B200, MI355X and more.',
    },
    zh: {
      title: 'AgentX 上线：智能体推理基准测试',
      summary:
        'InferenceX v3 推出 AgentX，在 GB300 NVL72、B300、B200、MI355X 等平台上测试长上下文、多轮的智能体会话。',
    },
  },
  {
    id: 'jalapeno-vera-rubin-results',
    date: '2026-08-26',
    href: '/infx/inference/deepseek-r1',
    en: {
      title: 'OpenAI Jalapeño and Vera Rubin NVL72 results added',
      summary:
        'Benchmark results for OpenAI Jalapeño and NVIDIA Vera Rubin NVL72 are on the dashboard.',
    },
    zh: {
      title: '新增 OpenAI Jalapeño 与 Vera Rubin NVL72 结果',
      summary: 'OpenAI Jalapeño 和 NVIDIA Vera Rubin NVL72 的基准测试结果已上线仪表板。',
    },
  },
  {
    id: 'tpuv7-results',
    date: '2026-09-08',
    href: '/blog/tpu-inferencex-full-steam',
    en: {
      title: 'Google TPUv7 Ironwood results added',
      summary:
        'TPUv7 joins the dashboard with a choice of internal or external TCO basis for perf per dollar.',
    },
    zh: {
      title: '新增 Google TPUv7 Ironwood 结果',
      summary: 'TPUv7 已加入仪表板，单位成本性能可在内部和外部 TCO 口径之间切换。',
    },
  },
  {
    id: 'deepseek-v41-flash',
    date: '2026-09-11',
    href: '/infx/inference/deepseek-v41-flash',
    en: {
      title: 'DeepSeek V4.1 Flash added',
      summary: 'DeepSeek V4.1 Flash results are on the dashboard and in the profit estimators.',
    },
    zh: {
      title: '新增 DeepSeek V4.1 Flash',
      summary: 'DeepSeek V4.1 Flash 的结果已上线仪表板和利润估算器。',
    },
  },
  {
    id: 'operatorx-launch',
    date: '2026-09-26',
    href: '/opx',
    en: {
      title: 'OperatorX launches: kernel performance across hardware',
      summary:
        'Compare GEMM, attention and MoE kernel performance across accelerators and inspect kernel timelines.',
    },
    zh: {
      title: 'OperatorX 上线：跨硬件的 kernel 性能对比',
      summary: '跨加速器对比 GEMM、attention 和 MoE kernel 的性能，并查看 kernel 时间线。',
    },
  },
  {
    id: 'ubenchx-bandwidth-tpc-skyline',
    date: '2026-10-09',
    href: '/ubx/mem-bw',
    en: {
      title: 'uBenchX adds HBM bandwidth and TPC Skyline',
      summary:
        'New microbenchmark pages measure device memory copy bandwidth and per-TPC throughput.',
    },
    zh: {
      title: 'uBenchX 新增 HBM 带宽与 TPC Skyline',
      summary: '新的微基准测试页面可测量显存拷贝带宽和每个 TPC 的吞吐。',
    },
  },
  {
    id: 'tpuv7-agentx',
    date: '2026-10-14',
    href: '/hardware/tpu-v7-ironwood-vs-gb300-nvl72-agentx-results',
    en: {
      title: 'Google TPUv7 joins AgentX',
      summary:
        'Google submitted its first TPUv7 FP8 vLLM results to the agentic inference benchmark.',
    },
    zh: {
      title: 'Google TPUv7 加入 AgentX',
      summary: 'Google 向智能体推理基准测试提交了首批 TPUv7 FP8 vLLM 结果。',
    },
  },
  {
    id: 'hardware-results-pages',
    date: '2026-10-22',
    href: '/hardware/vera-rubin-nvl72-vs-gb300-nvl72-agentx-results',
    en: {
      title: 'Hardware results pages for Vera Rubin NVL72 and TPUv7',
      summary:
        'New pages summarize AgentX results for Vera Rubin NVL72 and TPUv7 against GB300 NVL72.',
    },
    zh: {
      title: '新增 Vera Rubin NVL72 与 TPUv7 硬件结果页',
      summary: '新页面汇总了 Vera Rubin NVL72 和 TPUv7 相对 GB300 NVL72 的 AgentX 结果。',
    },
  },
  {
    id: 'ascend-950pr-ubenchx',
    date: '2026-10-27',
    href: '/ubx/core-memory-profiles',
    en: {
      title: 'Huawei Ascend 950PR on uBenchX',
      summary: 'Core and memory profiles and bandwidth results for the Ascend 950PR are live.',
    },
    zh: {
      title: '华为 Ascend 950PR 登陆 uBenchX',
      summary: 'Ascend 950PR 的核心与内存性能剖析和带宽结果已上线。',
    },
  },
  {
    id: 'kimi-k31-pro',
    date: '2026-11-05',
    href: '/infx/inference/kimi-k31-pro',
    en: {
      title: 'Kimi K3.1 Pro added',
      summary: 'The 2.8T parameter Kimi K3.1 Pro is on the dashboard and is now the default model.',
    },
    zh: {
      title: '新增 Kimi K3.1 Pro',
      summary: '2.8 万亿参数的 Kimi K3.1 Pro 已上线仪表板，并成为默认模型。',
    },
  },
  {
    id: 'reproduce-drawer',
    date: '2026-11-11',
    href: '/infx/inference',
    en: {
      title: 'Reproduce any benchmark point',
      summary:
        'Click a point on an inference chart to see its recipe, worker environment and the commands to rerun it.',
    },
    zh: {
      title: '一键复现任意基准测试数据点',
      summary: '点击推理图表中的数据点，即可查看其测试配置、worker 环境以及重新运行所需的命令。',
    },
  },
  {
    id: 'overview-api-prices',
    date: '2026-11-14',
    href: '/overview',
    en: {
      title: 'Official API prices on the overview',
      summary:
        'The overview now lists official API prices next to benchmark results for reference.',
    },
    zh: {
      title: '总览页新增官方 API 价格',
      summary: '总览页现在会在基准测试结果旁列出官方 API 价格，供参考。',
    },
  },
  {
    id: 'trainium3-results',
    date: '2026-11-25',
    href: '/infx/inference/glm-5-3',
    en: {
      title: 'Amazon Trainium3 UltraServer results added',
      summary: 'Amazon submitted its first Trainium3 results to the agentic inference benchmark.',
    },
    zh: {
      title: '新增 Amazon Trainium3 UltraServer 结果',
      summary: 'Amazon 向智能体推理基准测试提交了首批 Trainium3 结果。',
    },
  },
  {
    id: 'glm-53-flash',
    date: '2026-12-01',
    href: '/infx/inference/glm-5-3-flash',
    en: {
      title: 'GLM-5.3 Flash added',
      summary: 'GLM-5.3 Flash results are on the dashboard.',
    },
    zh: {
      title: '新增 GLM-5.3 Flash',
      summary: 'GLM-5.3 Flash 的结果已上线仪表板。',
    },
  },
  {
    id: 'tpuv7-kimi-k31-pro',
    date: '2026-12-06',
    href: '/infx/inference/kimi-k31-pro',
    en: {
      title: 'TPUv7 results on Kimi K3.1 Pro',
      summary:
        'A new TPUv7 submission covers Kimi K3.1 Pro with vLLM-TorchTPU, PD disaggregation and wide EP.',
    },
    zh: {
      title: '新增 TPUv7 在 Kimi K3.1 Pro 上的结果',
      summary: '新的 TPUv7 提交覆盖 Kimi K3.1 Pro，采用 vLLM-TorchTPU、PD 分离和 wide EP。',
    },
  },
  {
    id: 'amazon-ergo',
    date: '2026-12-11',
    href: '/infx/inference/amazon-ergo',
    en: {
      title: 'Amazon Ergo added',
      summary: 'Results for Amazon Ergo, a 1.1T parameter MoE model, are on the dashboard.',
    },
    zh: {
      title: '新增 Amazon Ergo',
      summary: '1.1 万亿参数 MoE 模型 Amazon Ergo 的结果已上线仪表板。',
    },
  },
];

export function getAllNews(entries: readonly NewsEntry[] = NEWS_ENTRIES): NewsEntry[] {
  return entries.toSorted((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function newsAnchorUrl(id: string, locale: Locale = 'en'): string {
  return `${SITE_URL}${localePath('/news', locale)}#${id}`;
}

/** Where a feed item or Slack message sends the reader: the entry's target, else its anchor. */
export function newsEntryUrl(entry: NewsEntry): string {
  if (!entry.href) return newsAnchorUrl(entry.id);
  return entry.href.startsWith('/') ? `${SITE_URL}${entry.href}` : entry.href;
}
