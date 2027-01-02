import { GITHUB_OWNER, GITHUB_REPO } from '@semianalysisai/inferencex-constants';

const repository = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;

export const ABOUT_CONTENT = {
  en: {
    title: 'About InferenceX',
    summary:
      'InferenceX benchmarks agentic and fixed-sequence inference across accelerators and serving stacks. AgentX is its long-context, multi-turn coding scenario.',
    heading:
      'We run the same workloads on different accelerators to measure how fast they serve tokens and what those tokens cost.',
    intro:
      'Interactivity is the token rate one user sees. Throughput is the total token rate across requests. Serving more requests at once can increase throughput while slowing down each user’s response.',
    description:
      ' (formerly InferenceMAX) is an independent, vendor-neutral benchmark. We test fixed input and output lengths and use AgentX to replay long, multi-turn coding sessions.',
    adoption: 'For the test design and changes between releases, read',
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
        'For public runs, you can follow a measurement back to the code and hardware that produced it. Start with a measured point on the inference chart.',
      steps: [
        {
          title: 'Find the run.',
          body: 'Open the point details and follow the link to the GitHub Actions run when available. The link identifies the run and the revision of the benchmark code.',
        },
        {
          title: 'Check the configuration.',
          body: 'At that revision, look up the recipe for the accelerator, model, framework and precision. Check the container image, command and parallelism settings.',
        },
        {
          title: 'Inspect the measurements.',
          body: 'Open the job log and any attached artifacts. Depending on the run, these can include request latencies, token counts, chip power readings and evaluation samples. Older artifacts may have expired.',
        },
        {
          title: 'Compare like for like.',
          body: 'Match the workload and concurrency before comparing results. The speed selector can estimate values between measurements. Use the original points to verify a run.',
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
    heading: '我们在不同加速器上运行相同的工作负载，衡量生成 token 的速度与成本。',
    intro:
      '交互速度衡量单个用户每秒收到多少个 token，吞吐量则衡量所有请求合计每秒处理多少个 token。并发请求增多时，总吞吐量可能提高，但每位用户收到回复的速度可能变慢。',
    description:
      '（原名 InferenceMAX）是一项独立、中立的基准测试。我们既测试固定输入和输出长度的请求，也通过 AgentX 回放长上下文的多轮编程会话。',
    adoption: '有关测试方法和各版本的变化，请参阅',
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
      intro: '要核查公开测试的结果，可以从推理图表中的实测数据点出发，追溯测试所用的代码和硬件。',
      steps: [
        {
          title: '查找运行记录。',
          body: '打开实测点详情。如果其中有 GitHub Actions 链接，点击即可查看对应的运行记录和测试代码版本。',
        },
        {
          title: '核对测试配置。',
          body: '在对应版本中找到与加速器、模型、框架和精度匹配的测试脚本，核对容器镜像、命令行参数和并行设置。',
        },
        {
          title: '查看测量数据。',
          body: '检查任务日志和所附文件。根据测试类型，文件可能包含请求延迟、token 数量、芯片功耗读数和评估样本。较早的文件可能已过期。',
        },
        {
          title: '按相同条件比较。',
          body: '比较前先确认工作负载和并发数一致。选择交互速度时，图表可能会在相邻实测点之间估算数值。核查测试结果时，请使用原始实测点。',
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
