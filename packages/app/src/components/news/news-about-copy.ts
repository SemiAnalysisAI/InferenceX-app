/** The landing page states the same weekly floor. */
export const WEEKLY_DATAPOINTS = 1000;

/** Companies whose compute capacity planning teams endorse InferenceX, in the order the copy names them. */
export const NEWS_ABOUT_ENDORSERS = [
  { name: 'OpenAI', logo: 'openai.svg' },
  { name: 'Microsoft', logo: 'microsoft.svg' },
  { name: 'Oracle', logo: 'oracle.svg' },
  { name: 'Meta', logo: 'meta-color.svg' },
  { name: 'Amazon', logo: 'amazon.svg' },
] as const;

export const NEWS_ABOUT_COPY = {
  en: {
    title: 'The Industry Standard for Accelerator System Benchmarking',
    intro:
      'InferenceX is the open standard for accelerator system benchmarking that is universally endorsed by almost all major buyers & renters of compute globally. We compare accelerator systems through the entire speed curve while also normalizing by power & total cost of ownership (TCO).',
    chips: 'accelerators tested',
    models: 'models benchmarked',
    weekly: 'new data points each week',
    endorsed:
      'Endorsed by compute capacity planning teams at OpenAI, Microsoft, Oracle, Meta, Amazon and more.',
    methodology: 'AgentX methodology',
  },
  zh: {
    title: '加速器系统基准测试的行业标准',
    intro:
      'InferenceX 是加速器系统基准测试的开放标准，获得全球几乎所有主要算力买家和租用方的认可。我们在完整的速度曲线上比较加速器系统，并按功耗和总拥有成本（TCO）进行归一化。',
    chips: '款已测加速器',
    models: '个已测模型',
    weekly: '每周新增数据点',
    endorsed: '获得 OpenAI、Microsoft、Oracle、Meta、Amazon 等公司算力容量规划团队的认可。',
    methodology: 'AgentX 测试方法',
  },
};
