import { type ModelName, SITE_URL } from '@semianalysisai/inferencex-constants';

import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';

export interface NewsCopy {
  title: string;
  summary: string;
}

/** Two snapshots of the same systems on the inference dashboard, drawn as before and after curves. */
export interface NewsComparison {
  model: ModelName;
  precision: string;
  /** Dashboard hardware keys (`<hardware>_<framework>`). */
  gpus: readonly string[];
  before: string;
  after: string;
}

export interface NewsEntry {
  /** Stable anchor and notification key. Never rename one after it ships. */
  id: string;
  date: string;
  /** Public path of the logo shown next to the entry. */
  logo: string;
  /** Site path (`/infx/...`) or absolute URL the entry points to. */
  href?: string;
  /** Major optimization. The entry links to its before and after curves instead of `href`. */
  compare?: NewsComparison;
  en: NewsCopy;
  zh: NewsCopy;
}

const LOGO = {
  semianalysis: '/favicon-192.webp',
  nvidia: '/logos/nvidia-color.svg',
  google: '/logos/google-color.svg',
  amazon: '/logos/amazon-color.svg',
  huawei: '/logos/huawei-color.svg',
  deepseek: '/logos/deepseek-color.svg',
  kimi: '/logos/kimi-color.svg',
  zai: '/logos/zai-color.svg',
  vllm: '/logos/vllm.svg',
} as const;

const NEWS_ENTRIES: readonly NewsEntry[] = [
  {
    id: 'agentx-launch',
    date: '2026-08-24',
    logo: LOGO.semianalysis,
    href: '/blog/agentx-inferencexv3-does-cuda-moat',
    en: {
      title: 'AgentX launches: agentic inference benchmarks',
      summary:
        'InferenceX v3 adds AgentX, which benchmarks long-context, multi-turn agentic sessions instead of single fixed-length requests. Results cover GB300 NVL72, B300, B200, MI355X and more, normalized for perf per dollar and perf per watt.',
    },
    zh: {
      title: 'AgentX 上线：智能体推理基准测试',
      summary:
        'InferenceX v3 推出 AgentX，测试对象从固定长度的单次请求扩展到长上下文、多轮的智能体会话。结果覆盖 GB300 NVL72、B300、B200、MI355X 等平台，并按单位成本性能和单位功耗性能归一化。',
    },
  },
  {
    id: 'jalapeno-vera-rubin-results',
    date: '2026-08-26',
    logo: LOGO.nvidia,
    href: '/infx/inference/deepseek-r1',
    en: {
      title: 'OpenAI Jalapeño and Vera Rubin NVL72 results added',
      summary:
        'Results for OpenAI Jalapeño and NVIDIA Vera Rubin NVL72 are on the dashboard, so both can be compared with Blackwell and AMD systems on the same workloads. Jalapeño results cover DeepSeek R1 at 8K/1K in FP4.',
    },
    zh: {
      title: '新增 OpenAI Jalapeño 与 Vera Rubin NVL72 结果',
      summary:
        'OpenAI Jalapeño 和 NVIDIA Vera Rubin NVL72 的结果已上线仪表板，可在相同工作负载下与 Blackwell 和 AMD 系统直接对比。Jalapeño 的结果覆盖 FP4 精度下 8K/1K 的 DeepSeek R1。',
    },
  },
  {
    id: 'tpuv7-results',
    date: '2026-09-08',
    logo: LOGO.google,
    href: '/blog/tpu-inferencex-full-steam',
    en: {
      title: 'Google TPUv7 Ironwood results added',
      summary:
        'Google TPUv7 Ironwood results are on the dashboard. Perf per dollar can use either Google’s internal cost to own and run the chip or the owning cost for an external buyer.',
    },
    zh: {
      title: '新增 Google TPUv7 Ironwood 结果',
      summary:
        'Google TPUv7 Ironwood 的结果已上线仪表板。单位成本性能可按 Google 自身拥有和运行芯片的内部成本计算，也可按外部买家的拥有成本计算。',
    },
  },
  {
    id: 'deepseek-v41-flash',
    date: '2026-09-11',
    logo: LOGO.deepseek,
    href: '/infx/inference/deepseek-v41-flash',
    en: {
      title: 'DeepSeek V4.1 Flash added',
      summary:
        'DeepSeek V4.1 Flash results are on the dashboard. The profit estimators now include it too, with DeepSeek Flash list prices as the default revenue per token.',
    },
    zh: {
      title: '新增 DeepSeek V4.1 Flash',
      summary:
        'DeepSeek V4.1 Flash 的结果已上线仪表板。利润估算器也已支持该模型，并默认按 DeepSeek Flash 官方价格计算每 token 收入。',
    },
  },
  {
    id: 'operatorx-launch',
    date: '2026-09-26',
    logo: LOGO.semianalysis,
    href: '/opx',
    en: {
      title: 'OperatorX launches: kernel performance across hardware',
      summary:
        'OperatorX compares GEMM, attention and routed MoE kernel performance across accelerators. Each result shows its shard shapes, and kernel timelines show where the time goes.',
    },
    zh: {
      title: 'OperatorX 上线：跨硬件的 kernel 性能对比',
      summary:
        'OperatorX 可跨加速器对比 GEMM、attention 和 routed MoE kernel 的性能。每项结果都会标注分片形状，kernel 时间线则展示耗时分布。',
    },
  },
  {
    id: 'ubenchx-bandwidth-tpc-skyline',
    date: '2026-10-09',
    logo: LOGO.semianalysis,
    href: '/ubx/mem-bw',
    en: {
      title: 'uBenchX adds HBM bandwidth and TPC Skyline',
      summary:
        'Two new microbenchmark pages are live. HBM Bandwidth measures device memory copy bandwidth, and TPC Skyline shows throughput for each TPC on the chip.',
    },
    zh: {
      title: 'uBenchX 新增 HBM 带宽与 TPC Skyline',
      summary:
        '新增两个微基准测试页面。HBM Bandwidth 测量显存拷贝带宽，TPC Skyline 展示芯片上每个 TPC 的吞吐。',
    },
  },
  {
    id: 'tpuv7-agentx',
    date: '2026-10-14',
    logo: LOGO.google,
    href: '/hardware/tpu-v7-ironwood-vs-gb300-nvl72-agentx-results',
    en: {
      title: 'Google TPUv7 joins AgentX',
      summary:
        'Google submitted its first TPUv7 results to AgentX, running FP8 on vLLM. On Qwen3.5-397B at 200 tok/s/user, TPUv7 delivers 1.85x the tokens per dollar of GB300 NVL72 FP8 on external TCO, while GB300 NVL72 FP4 leads at every matched point.',
    },
    zh: {
      title: 'Google TPUv7 加入 AgentX',
      summary:
        'Google 向 AgentX 提交了首批 TPUv7 结果，基于 vLLM 以 FP8 运行。在 Qwen3.5-397B、200 tok/s/user 下，按外部 TCO 计算，TPUv7 每美元可生成的 token 数是 GB300 NVL72 FP8 的 1.85 倍；而 GB300 NVL72 FP4 在所有可对比的点上均保持领先。',
    },
  },
  {
    id: 'dsv41-flash-gb300-wide-ep',
    date: '2026-10-20',
    logo: LOGO.vllm,
    compare: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      gpus: ['gb300_dynamo-vllm'],
      before: '2026-10-16',
      after: '2026-10-20',
    },
    en: {
      title: 'Wide EP lifts DeepSeek V4.1 Flash on GB300 NVL72',
      summary:
        'Inferact submitted a Dynamo and vLLM setup that spreads DeepSeek V4.1 Flash experts across GB300 NVL72 with ultra wide expert parallelism. Throughput per GPU rose about 1.5x at 200 tok/s/user and more than 2x at 250 tok/s/user, and the curve now reaches past 300 tok/s/user.',
    },
    zh: {
      title: 'Wide EP 大幅提升 GB300 NVL72 上的 DeepSeek V4.1 Flash',
      summary:
        'Inferact 提交了基于 Dynamo 和 vLLM 的方案，通过超宽专家并行（ultra wide EP）将 DeepSeek V4.1 Flash 的专家分布到整个 GB300 NVL72 上。在 200 tok/s/user 时每 GPU 吞吐提升约 1.5 倍，在 250 tok/s/user 时提升超过 2 倍，曲线也延伸到 300 tok/s/user 以上。',
    },
  },
  {
    id: 'hardware-results-pages',
    date: '2026-10-22',
    logo: LOGO.nvidia,
    href: '/hardware/vera-rubin-nvl72-vs-gb300-nvl72-agentx-results',
    en: {
      title: 'Hardware results pages for Vera Rubin NVL72 and TPUv7',
      summary:
        'New hardware pages put the AgentX results for Vera Rubin NVL72 and TPUv7 side by side with GB300 NVL72, so each comparison is summarized in one place.',
    },
    zh: {
      title: '新增 Vera Rubin NVL72 与 TPUv7 硬件结果页',
      summary:
        '新的硬件页面将 Vera Rubin NVL72 和 TPUv7 的 AgentX 结果与 GB300 NVL72 并列展示，每组对比都集中在一个页面中。',
    },
  },
  {
    id: 'ascend-950pr-ubenchx',
    date: '2026-10-27',
    logo: LOGO.huawei,
    href: '/ubx/core-memory-profiles',
    en: {
      title: 'Huawei Ascend 950PR on uBenchX',
      summary:
        'uBenchX now covers the Huawei Ascend 950PR. It has core and memory profiles, HBM bandwidth and small-message bandwidth results for each SKU configuration.',
    },
    zh: {
      title: '华为 Ascend 950PR 登陆 uBenchX',
      summary:
        'uBenchX 现已支持华为 Ascend 950PR，提供各 SKU 配置的核心与内存性能剖析、HBM 带宽以及小消息带宽结果。',
    },
  },
  {
    id: 'kimi-k31-pro',
    date: '2026-11-05',
    logo: LOGO.kimi,
    href: '/infx/inference/kimi-k31-pro',
    en: {
      title: 'Kimi K3.1 Pro added',
      summary:
        'Kimi K3.1 Pro, a 2.8T parameter model, is on the dashboard and is now the default model. Results are split by engine, so vLLM and SGLang runs are never mixed on one system.',
    },
    zh: {
      title: '新增 Kimi K3.1 Pro',
      summary:
        '2.8 万亿参数的 Kimi K3.1 Pro 已上线仪表板，并成为默认模型。结果按推理引擎拆分，同一系统上的 vLLM 和 SGLang 结果不会混在一起。',
    },
  },
  {
    id: 'reproduce-drawer',
    date: '2026-11-11',
    logo: LOGO.semianalysis,
    href: '/infx/inference',
    en: {
      title: 'Reproduce any benchmark point',
      summary:
        'Click any point on an inference chart to open the Reproduce drawer. It shows the recorded recipe and worker environment, and you can copy deploy instructions for a coding agent.',
    },
    zh: {
      title: '一键复现任意基准测试数据点',
      summary:
        '点击推理图表中的任意数据点即可打开复现抽屉，查看记录的测试配置和 worker 环境，还可以复制给编程 Agent 使用的部署指令。',
    },
  },
  {
    id: 'overview-api-prices',
    date: '2026-11-14',
    logo: LOGO.semianalysis,
    href: '/overview',
    en: {
      title: 'Official API prices on the overview',
      summary:
        'The overview has a new reference column with each model’s official API price, so you can compare benchmark cost per token with what API providers charge.',
    },
    zh: {
      title: '总览页新增官方 API 价格',
      summary:
        '总览页新增参考列，列出各模型的官方 API 价格，便于将基准测试得出的每 token 成本与 API 服务商的定价进行对比。',
    },
  },
  {
    id: 'dsv41-flash-gb300-vllm-1-7x',
    date: '2026-11-20',
    logo: LOGO.vllm,
    compare: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      gpus: ['gb300_dynamo-vllm'],
      before: '2026-10-16',
      after: '2026-11-20',
    },
    en: {
      title: 'vLLM makes DeepSeek V4.1 Flash on GB300 NVL72 1.7x faster',
      summary:
        'Five weeks of Dynamo and vLLM tuning by Inferact and NVIDIA raised DeepSeek V4.1 Flash throughput per GPU on GB300 NVL72 by 1.7x at 200 tok/s/user compared with mid-October, on the same agentic long-context workload.',
    },
    zh: {
      title: 'vLLM 让 GB300 NVL72 上的 DeepSeek V4.1 Flash 提速 1.7 倍',
      summary:
        '经过 Inferact 与 NVIDIA 五周的 Dynamo 和 vLLM 调优，在相同的智能体长上下文负载下，GB300 NVL72 上 DeepSeek V4.1 Flash 在 200 tok/s/user 时的每 GPU 吞吐比 10 月中旬提升 1.7 倍。',
    },
  },
  {
    id: 'trainium3-results',
    date: '2026-11-25',
    logo: LOGO.amazon,
    href: '/infx/inference/glm-5-3',
    en: {
      title: 'Amazon Trainium3 UltraServer results added',
      summary:
        'Amazon submitted its first Trainium3 UltraServer results to AgentX. With wide expert parallelism, they show 2.28x better perf per dollar than GB300 NVL72, B300 and MI355X.',
    },
    zh: {
      title: '新增 Amazon Trainium3 UltraServer 结果',
      summary:
        'Amazon 向 AgentX 提交了首批 Trainium3 UltraServer 结果。借助 wide EP（专家并行），其单位成本性能比 GB300 NVL72、B300 和 MI355X 高 2.28 倍。',
    },
  },
  {
    id: 'glm-53-flash',
    date: '2026-12-01',
    logo: LOGO.zai,
    href: '/infx/inference/glm-5-3-flash',
    en: {
      title: 'GLM-5.3 Flash added',
      summary:
        'GLM-5.3 Flash results are on the dashboard. AgentX shows its FP4 and FP8 results side by side by default.',
    },
    zh: {
      title: '新增 GLM-5.3 Flash',
      summary: 'GLM-5.3 Flash 的结果已上线仪表板，AgentX 默认并列展示其 FP4 和 FP8 结果。',
    },
  },
  {
    id: 'trainium3-glm-53-1-8x',
    date: '2026-12-04',
    logo: LOGO.amazon,
    compare: {
      model: 'GLM-5.2',
      precision: 'fp4',
      gpus: ['trn3_vllm'],
      before: '2026-11-25',
      after: '2026-12-04',
    },
    en: {
      title: 'Trainium3 up to 1.8x faster in nine days',
      summary:
        'Amazon’s second Trainium3 UltraServer submission on GLM-5.3 keeps the ultra wide expert parallelism setup and adds further NKI kernel tuning. Throughput per GPU is up to 1.8x higher than the first submission at high interactivity.',
    },
    zh: {
      title: 'Trainium3 九天内提速最高 1.8 倍',
      summary:
        'Amazon 在 GLM-5.3 上的第二次 Trainium3 UltraServer 提交沿用超宽专家并行方案，并进一步优化了 NKI kernel。在高交互性区间，每 GPU 吞吐比首次提交最高提升 1.8 倍。',
    },
  },
  {
    id: 'tpuv7-kimi-k31-pro',
    date: '2026-12-06',
    logo: LOGO.google,
    href: '/infx/inference/kimi-k31-pro',
    en: {
      title: 'TPUv7 results on Kimi K3.1 Pro',
      summary:
        'A new TPUv7 submission covers Kimi K3.1 Pro using vLLM-TorchTPU, PD disaggregation and wide EP over ICI. It is competitive with GB300 NVL72 and delivers more than 2.3x the perf per dollar of GB200 NVL72.',
    },
    zh: {
      title: '新增 TPUv7 在 Kimi K3.1 Pro 上的结果',
      summary:
        '新的 TPUv7 提交覆盖 Kimi K3.1 Pro，采用 vLLM-TorchTPU、PD 分离以及基于 ICI 的 wide EP。其性能可与 GB300 NVL72 相当，单位成本性能是 GB200 NVL72 的 2.3 倍以上。',
    },
  },
  {
    id: 'vera-rubin-muse-spark-2x',
    date: '2026-12-08',
    logo: LOGO.nvidia,
    compare: {
      model: 'Muse-Spark-Open',
      precision: 'fp4',
      gpus: ['vr200_dynamo-trt'],
      before: '2026-11-03',
      after: '2026-12-08',
    },
    en: {
      title: 'Vera Rubin NVL72 up to 2.2x faster on Muse Spark in five weeks',
      summary:
        'NVIDIA’s updated Dynamo and TensorRT-LLM submission for Muse Spark on Vera Rubin NVL72 delivers 1.6x to 2.2x the throughput per GPU of its early November results across most of the interactivity range.',
    },
    zh: {
      title: 'Vera Rubin NVL72 在 Muse Spark 上五周内提速最高 2.2 倍',
      summary:
        'NVIDIA 为 Vera Rubin NVL72 上的 Muse Spark 更新了基于 Dynamo 和 TensorRT-LLM 的提交，在大部分交互性区间内，每 GPU 吞吐达到 11 月初结果的 1.6 至 2.2 倍。',
    },
  },
  {
    id: 'amazon-ergo',
    date: '2026-12-11',
    logo: LOGO.amazon,
    href: '/infx/inference/amazon-ergo',
    en: {
      title: 'Amazon Ergo added',
      summary:
        'Amazon Ergo is on the dashboard. It is a 1.1T parameter MoE model with 55B active parameters and native MXFP4 experts, and it ships with a DSpark drafter for speculative decoding.',
    },
    zh: {
      title: '新增 Amazon Ergo',
      summary:
        'Amazon Ergo 已上线仪表板。这是一款总参数 1.1 万亿、激活参数 550 亿的 MoE 模型，专家层原生采用 MXFP4，并配套用于投机解码的 DSpark drafter。',
    },
  },
];

export function getAllNews(entries: readonly NewsEntry[] = NEWS_ENTRIES): NewsEntry[] {
  return entries.toSorted((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function newsAnchorUrl(id: string, locale: Locale = 'en'): string {
  return `${SITE_URL}${localePath('/news', locale)}#${id}`;
}

export function newsComparisonHref(compare: NewsComparison): string {
  const query = new URLSearchParams({
    g_model: compare.model,
    g_rundate: compare.after,
    i_seq: 'agentic-traces',
    i_prec: compare.precision,
    i_xmode: 'interactivity',
    i_gpus: compare.gpus.join(','),
    i_dates: `${compare.before},${compare.after}`,
  });
  return `${getDashboardRoute('inference').path}?${query}`;
}

/** Site path or absolute URL the entry opens, if any. */
export function newsEntryHref(entry: NewsEntry): string | undefined {
  return entry.compare ? newsComparisonHref(entry.compare) : entry.href;
}

/** Where a feed item or Slack message sends the reader: the entry's target, else its anchor. */
export function newsEntryUrl(entry: NewsEntry): string {
  const href = newsEntryHref(entry);
  if (!href) return newsAnchorUrl(entry.id);
  return href.startsWith('/') ? `${SITE_URL}${href}` : href;
}
