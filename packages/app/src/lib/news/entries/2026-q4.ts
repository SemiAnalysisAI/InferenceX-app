import type { NewsEntry } from '../news';

import { LOGO } from './logos';

export const NEWS_2026_Q4: readonly NewsEntry[] = [
  {
    id: '2026-10-09-ubenchx-bandwidth-tpc-skyline',
    date: '2026-10-09',
    tag: 'feature',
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
    id: '2026-10-12-agentx-quickstart',
    date: '2026-10-12',
    tag: 'feature',
    logo: LOGO.semianalysis,
    href: '/infx/agentx/quickstart',
    en: {
      title: 'Benchmark your own chips with AgentX',
      summary:
        'A new quickstart shows how to install agentx-harness, point it at your own inference server and replay a public agentic workload on your own hardware.',
    },
    zh: {
      title: '用 AgentX 测试你自己的芯片',
      summary:
        '新的快速入门介绍如何安装 agentx-harness、将其指向你自己的推理服务，并在自有硬件上重放公开的智能体负载。',
    },
  },
  {
    id: '2026-10-14-tpuv7-agentx',
    date: '2026-10-13',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'Qwen-3.5-397B-A17B',
      precision: 'fp8,fp4',
      gpus: ['tpuv7_vllm', 'gb300_dynamo-sglang'],
      date: '2026-10-13',
    },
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
    id: '2026-10-16-muse-spark-open',
    date: '2026-10-16',
    tag: 'new-model',
    logo: LOGO.meta,
    href: '/infx/inference/muse-spark-open',
    en: {
      title: 'Muse Spark Open added',
      summary:
        'Muse Spark Open joins AgentX on SGLang with draft-model speculative decoding. Within five days it had results on B200, B300, GB200 NVL72, GB300 NVL72, H200 and MI355X.',
    },
    zh: {
      title: '新增 Muse Spark Open',
      summary:
        'Muse Spark Open 加入 AgentX，基于 SGLang 并使用 draft model 投机解码。五天内即覆盖 B200、B300、GB200 NVL72、GB300 NVL72、H200 和 MI355X。',
    },
  },
  {
    id: '2026-10-18-kimi-k3-vllm-megakernel',
    date: '2026-10-18',
    tag: 'results',
    logo: LOGO.nvidia,
    href: '/infx/inference/kimi-k3',
    en: {
      title: 'NVIDIA reaches 423 tok/s/user on Kimi K3',
      summary:
        'A new upstream vLLM optimization makes Kimi K3 2.8T 1.68x faster on the same hardware. NVIDIA’s CentML team wrote decode-specialized kernels in CuTe DSL and fused them into a megakernel of about 12,000 lines.',
    },
    zh: {
      title: 'NVIDIA 在 Kimi K3 上达到 423 tok/s/user',
      summary:
        '一项新的 vLLM 上游优化让 Kimi K3 2.8T 在相同硬件上提速 1.68 倍。NVIDIA CentML 团队用 CuTe DSL 编写了专为 decode 设计的 kernel，并将其融合成约 12,000 行的 megakernel。',
    },
  },
  {
    id: '2026-10-18-tpuv7-kimi-k3-preview',
    date: '2026-10-17',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'Kimi-K3',
      precision: 'fp4',
      gpus: ['tpuv7_vllm', 'gb300_dynamo-vllm'],
      date: '2026-10-17',
    },
    en: {
      title: 'First TPUv7 results on Kimi K3',
      summary:
        'Inferact and Google submitted preliminary TPUv7 results for Kimi K3 2.8T, led end to end by Inferact on TorchTPU vLLM. With a megakernel approach, they already show strong perf per dollar against GB200 NVL72, B300 and MI355X at ultra-high interactivity.',
    },
    zh: {
      title: 'TPUv7 首批 Kimi K3 结果',
      summary:
        'Inferact 与 Google 提交了 Kimi K3 2.8T 的 TPUv7 初步结果，由 Inferact 基于 TorchTPU vLLM 全程主导。借助 megakernel 方案，在超高交互性区间已展现出相对 GB200 NVL72、B300 和 MI355X 的强劲单位成本性能。',
    },
  },
  {
    id: '2026-10-20-dsv41-flash-gb300-wide-ep',
    date: '2026-10-20',
    tag: 'optimization',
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
    id: '2026-10-21-huawei-deepseek-article',
    date: '2026-10-21',
    tag: 'article',
    logo: LOGO.huawei,
    href: '/blog/huawei-deepseek',
    en: {
      title: 'Huawei Ascend 950PR and DeepSeek',
      summary:
        'A deep dive into the Ascend 950PR architecture and microbenchmarks, DeepSeek’s Ascend software stack and the execution profile of DeepSeek V4.1 Flash.',
    },
    zh: {
      title: '华为昇腾 950PR 与 DeepSeek',
      summary:
        '深入解析昇腾 950PR 的架构与微基准测试、DeepSeek 的昇腾软件栈，以及 DeepSeek V4.1 Flash 的执行剖析。',
    },
  },
  {
    id: '2026-10-23-minimax-m31-flash-day-0',
    date: '2026-10-23',
    tag: 'new-model',
    logo: LOGO.minimax,
    href: '/infx/inference/minimax-m31-flash',
    en: {
      title: 'MiniMax M3.1 Flash benchmarked from day 0',
      summary:
        'MiniMax M3.1 Flash has AgentX results with speculative decoding from release day, on vLLM across B200, GB200 NVL72, GB300 NVL72, H100, H200 and MI355X. B300 and SGLang results followed within days.',
    },
    zh: {
      title: 'MiniMax M3.1 Flash 首日即开始测试',
      summary:
        'MiniMax M3.1 Flash 发布当天即有启用投机解码的 AgentX 结果，基于 vLLM 覆盖 B200、GB200 NVL72、GB300 NVL72、H100、H200 和 MI355X，B300 和 SGLang 的结果也在几天内跟上。',
    },
  },
  {
    id: '2026-10-22-hardware-results-pages',
    date: '2026-10-22',
    tag: 'feature',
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
    id: '2026-10-27-ascend-950pr-ubenchx',
    date: '2026-10-27',
    tag: 'new-accelerator',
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
    id: '2026-10-31-mi355x-vs-b200-kimi-k3',
    date: '2026-10-31',
    tag: 'results',
    logo: LOGO.amd,
    snapshot: {
      model: 'Kimi-K3',
      precision: 'fp4',
      gpus: ['mi355x_atom', 'mi355x_vllm', 'mi355x_vllm-disagg', 'b200_dynamo-vllm'],
      date: '2026-10-31',
    },
    en: {
      title: 'MI355X up to 2x the perf per dollar of B200 on Kimi K3',
      summary:
        'AITER kernel tuning and MonoKernel decode put MI355X at up to 2x the perf per dollar of B200 on Kimi K3 agentic inference. With 2,304 GB of HBM per server, MI355X avoids the scale-out networking that B200 needs to serve the model.',
    },
    zh: {
      title: 'MI355X 在 Kimi K3 上的单位成本性能最高达 B200 的 2 倍',
      summary:
        '通过 AITER kernel 调优和 MonoKernel decode，MI355X 在 Kimi K3 智能体推理上的单位成本性能最高达到 B200 的 2 倍。每台服务器 2,304 GB 的 HBM 让 MI355X 无需跨服务器的 scale-out 网络，而 B200 服务该模型时需要。',
    },
  },
  {
    id: '2026-11-05-tpu-strikes-the-king-article',
    date: '2026-11-05',
    tag: 'article',
    logo: LOGO.google,
    href: '/blog/tpu-strikes-the-king',
    en: {
      title: 'TPUv7 stakes its claim on inference',
      summary:
        'TPUv7 AgentX results across Muse Spark Open, GLM, Qwen3.5 and Kimi K3, and the software behind them: TorchTPU, megakernels and llm-d disaggregation.',
    },
    zh: {
      title: 'TPUv7 在推理领域站稳脚跟',
      summary:
        '解读 TPUv7 在 Muse Spark Open、GLM、Qwen3.5 和 Kimi K3 上的 AgentX 结果，以及背后的软件：TorchTPU、megakernel 和 llm-d 分离式部署。',
    },
  },
  {
    id: '2026-11-05-kimi-k31-pro',
    date: '2026-11-05',
    tag: 'new-model',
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
    id: '2026-11-11-reproduce-drawer',
    date: '2026-11-11',
    tag: 'feature',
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
    id: '2026-11-14-overview-api-prices',
    date: '2026-11-14',
    tag: 'feature',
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
    id: '2026-11-16-vera-rubin-dsv41-flash',
    date: '2026-11-13',
    tag: 'results',
    logo: LOGO.vllm,
    snapshot: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      gpus: ['vr200_dynamo-vllm', 'gb300_dynamo-vllm'],
      date: '2026-11-13',
    },
    en: {
      title: 'First DeepSeek V4.1 Flash results on Vera Rubin NVL72',
      summary:
        'Vera Rubin NVL72 has its first DeepSeek V4.1 Flash results on Dynamo and vLLM. Compared with GB300 NVL72 on the same stack, total token throughput per chip is 63.4x higher at 400 tok/s/user and 93.3x higher at 600 tok/s/user.',
    },
    zh: {
      title: 'Vera Rubin NVL72 首批 DeepSeek V4.1 Flash 结果',
      summary:
        'Vera Rubin NVL72 首批基于 Dynamo 和 vLLM 的 DeepSeek V4.1 Flash 结果已上线。与相同软件栈的 GB300 NVL72 相比，每芯片总 token 吞吐在 400 tok/s/user 时高 63.4 倍，在 600 tok/s/user 时高 93.3 倍。',
    },
  },
  {
    id: '2026-11-20-dsv41-flash-gb300-vllm',
    date: '2026-11-20',
    tag: 'optimization',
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
    id: '2026-12-09-a100-results',
    date: '2026-12-09',
    tag: 'new-accelerator',
    logo: LOGO.nvidia,
    compare: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      gpus: ['a100_vllm', 'h100_vllm'],
      before: '2026-10-21',
      after: '2026-12-09',
    },
    en: {
      title: 'A100 on December software beats October’s H100 by 1.7x on DeepSeek V4.1 Flash',
      summary:
        'A100 joins AgentX on DeepSeek V4.1 Flash. On December vLLM it delivers about 1.7x the total tokens per dollar of H100 on October vLLM at 200 tok/s/user, and up to 1.85x near 250 tok/s/user. With December software on both, H100 leads by about 1.8x.',
    },
    zh: {
      title: 'A100 搭配 12 月软件，在 DeepSeek V4.1 Flash 上以 1.7 倍领先 10 月的 H100',
      summary:
        'A100 已在 AgentX 上提交 DeepSeek V4.1 Flash 结果。使用 12 月的 vLLM 时，其在 200 tok/s/user 下的每美元总 token 数约为使用 10 月 vLLM 的 H100 的 1.7 倍，在 250 tok/s/user 附近最高达 1.85 倍。若两者都使用 12 月的软件，H100 约领先 1.8 倍。',
    },
  },
  {
    id: '2026-11-25-trainium3-results',
    date: '2026-11-25',
    tag: 'new-accelerator',
    logo: LOGO.amazon,
    snapshot: {
      model: 'GLM-5.2',
      precision: 'fp4',
      gpus: ['trn3_vllm', 'gb300_dynamo-sglang', 'gb300_dynamo-trt'],
      date: '2026-11-25',
    },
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
    id: '2026-12-01-glm-53-flash',
    date: '2026-12-01',
    tag: 'new-model',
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
    id: '2026-12-04-trainium3-glm-53',
    date: '2026-12-04',
    tag: 'optimization',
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
    id: '2026-12-03-tpuv7-glm-53-flash-sglang',
    date: '2026-11-25',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'GLM-5.3-Flash',
      precision: 'fp8',
      gpus: ['tpuv7_sglang', 'gb300_sglang'],
      date: '2026-11-25',
    },
    en: {
      title: 'TPUv7 competitive with Blackwell on GLM-5.3 Flash',
      summary:
        'TPUv7 on SGLang is competitive with Blackwell and Blackwell Ultra on GLM-5.3 Flash. Many of the model’s head dimensions are multiples of 256, which suits the TPU’s 256x256 systolic array. The SGLang team led the optimizations.',
    },
    zh: {
      title: 'TPUv7 在 GLM-5.3 Flash 上可与 Blackwell 竞争',
      summary:
        '基于 SGLang 的 TPUv7 在 GLM-5.3 Flash 上可与 Blackwell 和 Blackwell Ultra 竞争。该模型许多 head 维度是 256 的倍数，很适合 TPU 的 256x256 脉动阵列。相关优化由 SGLang 团队主导。',
    },
  },
  {
    id: '2026-12-06-tpuv7-kimi-k31-pro',
    date: '2026-12-04',
    tag: 'results',
    logo: LOGO.google,
    snapshot: {
      model: 'Kimi-K3.1-Pro',
      precision: 'fp4',
      gpus: ['tpuv7_vllm', 'gb300_dynamo-vllm', 'gb300_llmd-vllm'],
      engine: 'vllm',
      date: '2026-12-04',
    },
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
    id: '2026-12-07-tokenspeed-dsv41-flash-gb200',
    date: '2026-12-07',
    tag: 'results',
    logo: LOGO.nvidia,
    snapshot: {
      model: 'DeepSeek-V4.1-Flash',
      precision: 'fp4',
      gpus: ['gb200_tokenspeed', 'gb200_dynamo-vllm', 'gb200_sglang', 'gb200_vllm'],
      date: '2026-12-07',
    },
    en: {
      title: 'TokenSpeed results on GB200 NVL72',
      summary:
        'TokenSpeed with SMG submitted prefill and decode disaggregated results for DeepSeek V4.1 Flash on GB200 NVL72, and they lead the open-source submissions on that system.',
    },
    zh: {
      title: 'TokenSpeed 在 GB200 NVL72 上的结果',
      summary:
        'TokenSpeed 搭配 SMG 提交了 DeepSeek V4.1 Flash 在 GB200 NVL72 上的 prefill/decode 分离式部署结果，在该系统的开源方案中表现领先。',
    },
  },
  {
    id: '2026-12-08-vera-rubin-muse-spark',
    date: '2026-12-08',
    tag: 'optimization',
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
    id: '2026-12-11-amazon-ergo',
    date: '2026-12-11',
    tag: 'new-model',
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
  {
    id: '2026-10-14-dspark-dsv4-pro-gb200',
    date: '2026-10-14',
    tag: 'optimization',
    logo: LOGO.nvidia,
    compare: {
      model: 'DeepSeek-V4-Pro',
      precision: 'fp4',
      gpus: ['gb200_dynamo-vllm'],
      before: '2026-08-18',
      after: '2026-10-14',
    },
    en: {
      title: 'DSpark makes DeepSeek V4 Pro up to 14x faster on GB200 NVL72',
      summary:
        'The Dynamo and vLLM setup for DeepSeek V4 Pro on GB200 NVL72 switched from MTP to the DSpark drafter. Agentic throughput per GPU rose about 14x between 81 and 99 tok/s/user, 6.4x at 121 tok/s/user and 3.8x at 148 tok/s/user.',
    },
    zh: {
      title: 'DSpark 让 GB200 NVL72 上的 DeepSeek V4 Pro 提速最高 14 倍',
      summary:
        'GB200 NVL72 上 DeepSeek V4 Pro 的 Dynamo 和 vLLM 部署从 MTP 改用 DSpark drafter。智能体负载的每 GPU 吞吐在 81 至 99 tok/s/user 区间提升约 14 倍，121 tok/s/user 时提升 6.4 倍，148 tok/s/user 时提升 3.8 倍。',
    },
  },
  {
    id: '2026-11-25-minimax-m31-flash-gb300',
    date: '2026-11-25',
    tag: 'optimization',
    logo: LOGO.vllm,
    compare: {
      model: 'MiniMax-M3.1-Flash',
      precision: 'fp4',
      gpus: ['gb300_dynamo-vllm'],
      before: '2026-11-12',
      after: '2026-11-25',
    },
    en: {
      title: 'MiniMax M3.1 Flash up to 6x faster on GB300 NVL72',
      summary:
        'New Dynamo and vLLM points for MiniMax M3.1 Flash on GB300 NVL72 use a DSpark draft length of 7, DEP16 decode and the Mooncake store. Agentic throughput per GPU rose 2.4x at 315 tok/s/user and about 6x between 379 and 549 tok/s/user.',
    },
    zh: {
      title: 'GB300 NVL72 上的 MiniMax M3.1 Flash 提速最高 6 倍',
      summary:
        'GB300 NVL72 上 MiniMax M3.1 Flash 新增的 Dynamo 和 vLLM 测试点采用长度为 7 的 DSpark 草稿、DEP16 解码和 Mooncake store。智能体负载的每 GPU 吞吐在 315 tok/s/user 时提升 2.4 倍，在 379 至 549 tok/s/user 区间提升约 6 倍。',
    },
  },
  {
    id: '2026-11-27-vllm-kimi-k31-pro-gb200',
    date: '2026-11-27',
    tag: 'optimization',
    logo: LOGO.vllm,
    compare: {
      model: 'Kimi-K3.1-Pro',
      precision: 'fp4',
      gpus: ['gb200_vllm'],
      engine: 'vllm',
      before: '2026-11-08',
      after: '2026-11-27',
    },
    en: {
      title: 'vLLM makes Kimi K3.1 Pro up to 9x faster on GB200 NVL72',
      summary:
        'A new vLLM build for Kimi K3.1 Pro with tuned parallel configurations, including decode context parallelism and pipeline parallelism, raised agentic throughput per GPU on GB200 NVL72 by 5.9x at 54 tok/s/user, 7.9x at 82 tok/s/user and 9.2x at 101 tok/s/user.',
    },
    zh: {
      title: 'vLLM 让 GB200 NVL72 上的 Kimi K3.1 Pro 提速最高 9 倍',
      summary:
        '针对 Kimi K3.1 Pro 的新 vLLM 版本调优了并行配置，包括解码上下文并行和流水线并行。GB200 NVL72 上智能体负载的每 GPU 吞吐在 54 tok/s/user 时提升 5.9 倍，82 tok/s/user 时提升 7.9 倍，101 tok/s/user 时提升 9.2 倍。',
    },
  },
  {
    id: '2026-12-08-sglang-1-0-glm-53-flash-mi325x',
    date: '2026-12-08',
    tag: 'optimization',
    logo: LOGO.sglang,
    compare: {
      model: 'GLM-5.3-Flash',
      precision: 'fp8',
      gpus: ['mi325x_sglang'],
      before: '2026-11-20',
      after: '2026-12-08',
    },
    en: {
      title: 'SGLang 1.0 makes GLM-5.3 Flash up to 12x faster on MI325X',
      summary:
        'Moving MI325X from SGLang 0.5.23 to 1.0 raised GLM-5.3 Flash FP8 agentic throughput per GPU by 4x at 29 tok/s/user, 7.4x at 39 tok/s/user and 12x at 46 tok/s/user. MI300X gained 3.3x to 9.4x from the same upgrade.',
    },
    zh: {
      title: 'SGLang 1.0 让 MI325X 上的 GLM-5.3 Flash 提速最高 12 倍',
      summary:
        'MI325X 从 SGLang 0.5.23 升级到 1.0 后，GLM-5.3 Flash FP8 智能体负载的每 GPU 吞吐在 29 tok/s/user 时提升 4 倍，39 tok/s/user 时提升 7.4 倍，46 tok/s/user 时提升 12 倍。MI300X 完成同样升级后提升 3.3 至 9.4 倍。',
    },
  },
  {
    id: '2026-12-09-sglang-muse-spark-h200',
    date: '2026-12-09',
    tag: 'optimization',
    logo: LOGO.sglang,
    compare: {
      model: 'Muse-Spark-Open',
      precision: 'fp4',
      gpus: ['h200_sglang'],
      before: '2026-10-19',
      after: '2026-12-09',
    },
    en: {
      title: 'Muse Spark Open up to 7.7x faster on H200',
      summary:
        'H200 moved from an early Muse Spark Open branch of SGLang to a current SGLang nightly build. Agentic throughput per GPU rose 4.6x at 112 tok/s/user, 6.7x at 146 tok/s/user and 7.7x at 166 tok/s/user, and peak throughput nearly doubled.',
    },
    zh: {
      title: 'H200 上的 Muse Spark Open 提速最高 7.7 倍',
      summary:
        'H200 从早期的 Muse Spark Open 专用 SGLang 分支改用最新的 SGLang nightly 版本。智能体负载的每 GPU 吞吐在 112 tok/s/user 时提升 4.6 倍，146 tok/s/user 时提升 6.7 倍，166 tok/s/user 时提升 7.7 倍，峰值接近翻倍。',
    },
  },
];
