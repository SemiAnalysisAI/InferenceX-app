import type { PowerXRole } from './powerx-role';
import type { EnergyPer, PowerXCount, PowerXView } from './powerx-views';

/**
 * The PowerX words more than one surface says: the page title, tab names, GPU roles and
 * the control names. The view tabs, Chart Config and pin line read them from here, so a rename lands
 * everywhere at once and en and zh stay paired.
 */
export const POWERX_VOCAB = {
  en: {
    title: 'PowerX',
    description:
      'Measured GPU power and energy per token for every benchmark point, with a modeled IT and facility breakdown.',
    tabs: {
      energy: 'Energy per Token',
      power: 'Power Draw',
      breakdown: 'Breakdown',
      time: 'Over Time',
    } satisfies Record<PowerXView, string>,
    role: 'GPU Role',
    roles: {
      all: 'All GPUs',
      prefill: 'Prefill',
      decode: 'Decode',
      split: 'Prefill vs decode',
    } satisfies Record<PowerXRole, string>,
    boundary: 'Boundary',
    boundaries: { gpu: 'GPU', it: 'IT', system: 'Facility', both: 'All' } satisfies Record<
      PowerXCount,
      string
    >,
    energyPer: 'Energy Per',
    pers: {
      total: 'All tokens',
      output: 'Output',
      input: 'Input',
      query: 'Query',
    } satisfies Record<EnergyPer, string>,
    wPerGpu: 'W per GPU',
    provisioned: 'Provisioned Bound',
    compareAt: 'Compare At',
  },
  zh: {
    title: 'PowerX 功耗',
    description:
      '每个基准测试点的实测 GPU 功耗与每 Token 能耗，并附模型估算的 IT 与数据中心功耗构成。',
    tabs: {
      energy: '每 Token 能耗',
      power: '功耗',
      breakdown: '功耗构成',
      time: '随时间变化',
    } satisfies Record<PowerXView, string>,
    role: 'GPU 角色',
    roles: {
      all: '全部 GPU',
      prefill: '预填充',
      decode: '解码',
      split: '预填充 vs 解码',
    } satisfies Record<PowerXRole, string>,
    boundary: '功耗边界',
    boundaries: { gpu: 'GPU', it: 'IT', system: '数据中心', both: '全部' } satisfies Record<
      PowerXCount,
      string
    >,
    energyPer: '能耗计量',
    pers: {
      total: '全部 Token',
      output: '输出',
      input: '输入',
      query: '每次查询',
    } satisfies Record<EnergyPer, string>,
    wPerGpu: '每 GPU 瓦数',
    provisioned: '预配上限',
    compareAt: '对比点',
  },
} as const;
