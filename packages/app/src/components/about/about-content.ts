import { GITHUB_OWNER, GITHUB_REPO } from '@semianalysisai/inferencex-constants';

const repository = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;

export const ABOUT_CONTENT = {
  en: {
    title: 'About InferenceX',
    summary:
      'InferenceX benchmarks agentic and fixed-sequence inference across accelerators and serving stacks. AgentX is its long-context, multi-turn coding scenario.',
    heading:
      'Open-Source Continuous Agentic Inference Benchmark Trusted by Operators of Trillion-Dollar, GigaWatt-Scale Token Factories',
    intro:
      'Software development and model releases move fast. Static benchmarks quickly become obsolete, and participants often submit software images purpose-built for the benchmark itself which do not reflect real world performance.',
    description:
      ' (formerly InferenceMAX) is our independent, vendor neutral, reproducible benchmark. It measures both fixed-sequence serving and AgentX, our long-context, multi-turn agentic coding workload, across AI accelerators and serving stacks available to the ML community.',
    adoption:
      'Our open data and insights are widely adopted by the ML community, capacity planning strategy teams at trillion dollar token factories and AI Labs, and at multiple billion dollar NeoClouds. Learn more in our articles:',
    articles: [
      {
        href: '/blog/inferencemax-open-source-inference-benchmarking',
        label: 'InferenceX v1',
      },
      {
        href: '/blog/inferencex-v2-nvidia-blackwell-vs-amd-vs-hopper',
        label: 'InferenceX v2',
      },
    ],
    reproducibility: {
      title: 'Reproducibility',
      intro:
        'Every data point on the dashboard is the output of a public GitHub Actions workflow run. The recipe, logs, artifacts, and the resulting database row are all linked end to end, so anyone can audit, rerun, or fork a benchmark.',
      steps: [
        {
          title: 'Recipe in repo.',
          body: 'Every combination of hardware, framework, model, and precision is a shell script committed to the public repo. The exact image, command line, and parallelism are pinned in source.',
        },
        {
          title: 'Run on real hardware.',
          body: 'GitHub Actions schedules the workflow on the actual target accelerator (NVIDIA, AMD, etc.) and streams the full job log publicly while it runs.',
        },
        {
          title: 'Artifacts uploaded.',
          body: 'Request latencies, token counts, chip power telemetry, and evaluation samples are attached to the run page. GitHub Actions retains them for 90 days.',
        },
        {
          title: 'Ingested into the dashboard.',
          body: 'Successful runs are loaded into the database and surfaced here. Every chart tooltip carries a direct link back to the GitHub Actions run that produced the point. Click any point to audit the source.',
        },
      ],
      links: [
        {
          href: `${repository}/actions?query=branch%3Amain+event%3Apush`,
          label: 'Browse workflow runs',
        },
        {
          href: `${repository}/tree/main/benchmarks`,
          label: 'View benchmark recipes',
        },
        {
          href: repository,
          label: 'Source repository',
        },
      ],
    },
  },
  zh: {
    title: '关于 InferenceX',
    summary:
      'InferenceX 对各类加速器和服务栈上的智能体推理与固定序列 AI 推理进行基准测试。AgentX 是其中的长上下文、多轮编码场景。',
    heading: '持续运行的开源智能体推理基准测试，受到万亿美元级、吉瓦规模 Token 工厂运营方的信赖',
    intro:
      '软件开发和模型发布的节奏极快。静态基准测试很快就会过时；参与者提交的软件镜像往往是为基准测试专门构建的，无法反映真实应用场景中的性能。',
    description:
      '（原名 InferenceMAX）是我们建立的独立、厂商中立且可复现的基准测试平台。它覆盖 ML 社区实际可用的各类 AI 加速器和服务栈，测试固定序列推理服务以及 AgentX 长上下文、多轮智能体编码工作负载。',
    adoption:
      '我们的开放数据与洞察已被 ML 社区广泛采用，用户包括万亿美元级 Token 工厂和 AI 实验室中负责容量规划与战略的团队，以及多家价值数十亿美元的 NeoCloud。更多详情请参阅以下文章：',
    articles: [
      {
        href: '/zh/blog/inferencemax-open-source-inference-benchmarking',
        label: 'InferenceX v1',
      },
      {
        href: '/zh/blog/inferencex-v2-nvidia-blackwell-vs-amd-vs-hopper',
        label: 'InferenceX v2',
      },
    ],
    reproducibility: {
      title: '可复现性',
      intro:
        '仪表板上的每个数据点都由公开的 GitHub Actions 工作流生成。测试配置、日志、产物及其对应的数据库记录彼此关联，任何人都可以核查结果来源、重新运行测试，或基于现有配置创建新的基准测试。',
      steps: [
        {
          title: '测试配置已提交到仓库。',
          body: '每组硬件、框架、模型和精度组合都对应一个提交到公开仓库的 shell 脚本。脚本中固定了所用镜像、命令行参数和并行度。',
        },
        {
          title: '在真实硬件上运行。',
          body: 'GitHub Actions 将工作流调度到实际的目标加速器（NVIDIA、AMD 等）上，并在运行过程中公开流式输出完整的任务日志。',
        },
        {
          title: '上传产物。',
          body: '请求延迟、token 计数、芯片 功耗遥测数据和评估样本均附加到运行页面。GitHub Actions 保留这些产物 90 天。',
        },
        {
          title: '将结果导入仪表板。',
          body: '运行成功后，结果将写入数据库并在仪表板中展示。每个图表的提示框都提供对应的 GitHub Actions 运行记录链接。点击任意数据点即可核查其来源。',
        },
      ],
      links: [
        {
          href: `${repository}/actions?query=branch%3Amain+event%3Apush`,
          label: '查看工作流运行记录',
        },
        {
          href: `${repository}/tree/main/benchmarks`,
          label: '查看测试配置',
        },
        {
          href: repository,
          label: '源代码仓库',
        },
      ],
    },
  },
} as const;
