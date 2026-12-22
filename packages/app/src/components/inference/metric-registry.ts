import type { ChartDefinition } from './types';
import type { TokenBasis } from '@/lib/benchmarks/benchmark-transform';
import type { TokenMetricType } from '@/lib/benchmarks/token-metric-support';
import { CLIP_BASIS_FIELDS, POWER_BASIS_FIELDS } from '@/lib/power/power-basis';

export type RooflineDirection = 'upper_right' | 'upper_left' | 'lower_left' | 'lower_right';

export type CostTier = 'hyperscaler' | 'rental' | 'custom';

export const COST_TIER_LABELS: Record<
  CostTier,
  { option: string; optionZh: string; label: string; labelZh: string }
> = {
  hyperscaler: {
    option: 'Owning at Large Hyperscaler Volume',
    optionZh: '自有 · 超大规模云厂商批量采购',
    label: 'Owning at Large Hyperscaler Volume',
    labelZh: '自有 · 超大规模云厂商批量采购',
  },
  rental: {
    option: 'Rent – 3-Year Commit',
    optionZh: '租赁 - 3 年承诺',
    label: 'Rent – 3-Year Commit',
    labelZh: '租赁 - 3 年承诺',
  },
  custom: {
    option: 'Custom User Values',
    optionZh: '自定义值',
    label: 'Custom User Values',
    labelZh: '自定义值',
  },
};

export interface MetricDefinition {
  field: `${string}.y`;
  label: string;
  labelZh: string;
  title: string;
  titleZh: string;
  costTier?: CostTier;
  polarity?: 'higher' | 'lower';
  x?: string;
  /** `custom`: computed from the user's own values; `video`: VideoGenX rows only. */
  source?: 'custom' | 'video';
  xLabel?: string;
  xLabelZh?: string;
  heading?: string;
  axisCeiling?: number;
}

export const METRIC_REGISTRY = {
  tpPerGpu: {
    field: 'tpPerGpu.y',
    label: 'Token Throughput per Chip (tok/s/chip)',
    labelZh: '每芯片 token 吞吐量（tok/s/chip）',
    title: 'Token Throughput per Chip',
    titleZh: '每芯片 token 吞吐量',
    polarity: 'higher',
  },
  inputTputPerGpu: {
    field: 'inputTputPerGpu.y',
    label: 'Input Token Throughput per Chip (tok/s/chip)',
    labelZh: '每芯片输入 token 吞吐量（tok/s/chip）',
    title: 'Input Token Throughput per Chip',
    titleZh: '每芯片输入 token 吞吐量',
    polarity: 'higher',
    x: 'p90_ttft',
    xLabel: 'P90 Time To First Token (s)',
    xLabelZh: 'P90 首 token 延迟 (s)',
    heading: 'vs. P90 Time To First Token',
  },
  outputTputPerGpu: {
    field: 'outputTputPerGpu.y',
    label: 'Output Token Throughput per Chip (tok/s/chip)',
    labelZh: '每芯片输出 token 吞吐量（tok/s/chip）',
    title: 'Output Token Throughput per Chip',
    titleZh: '每芯片输出 token 吞吐量',
    polarity: 'higher',
  },
  tokenRevenuePerGpuHour: {
    field: 'tokenRevenuePerGpuHour.y',
    label: 'Token Revenue per GPU Hour ($/GPU/hr)',
    labelZh: '每 GPU 小时 token 收入（$/GPU/hr）',
    title: 'Token Revenue per GPU Hour',
    titleZh: '每 GPU 小时 token 收入',
    polarity: 'higher',
  },
  tokensPerDollarH: {
    field: 'tokensPerDollarH.y',
    label: 'Total Tokens per $1 TCO (tok/$)',
    labelZh: '每 1 美元 TCO 对应的总 token 数（tok/$）',
    title: 'Total Tokens per $1 TCO',
    titleZh: '每 1 美元 TCO 对应的总 token 数',
    costTier: 'hyperscaler',
    polarity: 'higher',
  },
  tokensPerDollarR: {
    field: 'tokensPerDollarR.y',
    label: 'Total Tokens per $1 TCO (tok/$)',
    labelZh: '每 1 美元 TCO 对应的总 token 数（tok/$）',
    title: 'Total Tokens per $1 TCO',
    titleZh: '每 1 美元 TCO 对应的总 token 数',
    costTier: 'rental',
    polarity: 'higher',
  },
  tpPerMw: {
    field: 'tpPerMw.y',
    label: 'Token Throughput per All in Utility MW (tok/s/MW)',
    labelZh: '每全电源配置兆瓦 token 吞吐量（tok/s/MW）',
    title: 'Token Throughput per All in Utility MW',
    titleZh: '每全电源配置兆瓦 token 吞吐量',
    polarity: 'higher',
  },
  inputTputPerMw: {
    field: 'inputTputPerMw.y',
    label: 'Input Token Throughput per All in Utility MW (tok/s/MW)',
    labelZh: '每全电源配置兆瓦输入 token 吞吐量（tok/s/MW）',
    title: 'Input Token Throughput per All in Utility MW',
    titleZh: '每全电源配置兆瓦输入 token 吞吐量',
    polarity: 'higher',
  },
  outputTputPerMw: {
    field: 'outputTputPerMw.y',
    label: 'Output Token Throughput per All in Utility MW (tok/s/MW)',
    labelZh: '每全电源配置兆瓦输出 token 吞吐量（tok/s/MW）',
    title: 'Output Token Throughput per All in Utility MW',
    titleZh: '每全电源配置兆瓦输出 token 吞吐量',
    polarity: 'higher',
  },
  costh: {
    field: 'costh.y',
    label: 'Cost per Million Total Tokens ($)',
    labelZh: '每百万总 token 成本（$）',
    title: 'Cost per Million Total Tokens',
    titleZh: '每百万总 token 成本',
    costTier: 'hyperscaler',
    polarity: 'lower',
  },
  costr: {
    field: 'costr.y',
    label: 'Cost per Million Total Tokens ($)',
    labelZh: '每百万总 token 成本（$）',
    title: 'Cost per Million Total Tokens',
    titleZh: '每百万总 token 成本',
    costTier: 'rental',
    polarity: 'lower',
  },
  costhOutput: {
    field: 'costhOutput.y',
    label: 'Cost per Million Output Tokens ($)',
    labelZh: '每百万输出 token 成本（$）',
    title: 'Cost per Million Output Tokens',
    titleZh: '每百万输出 token 成本',
    costTier: 'hyperscaler',
    polarity: 'lower',
  },
  costrOutput: {
    field: 'costrOutput.y',
    label: 'Cost per Million Output Tokens ($)',
    labelZh: '每百万输出 token 成本（$）',
    title: 'Cost per Million Output Tokens',
    titleZh: '每百万输出 token 成本',
    costTier: 'rental',
    polarity: 'lower',
  },
  costhi: {
    field: 'costhi.y',
    label: 'Cost per Million Input Tokens ($)',
    labelZh: '每百万输入 token 成本（$）',
    title: 'Cost per Million Input Tokens',
    titleZh: '每百万输入 token 成本',
    costTier: 'hyperscaler',
    polarity: 'lower',
  },
  costri: {
    field: 'costri.y',
    label: 'Cost per Million Input Tokens ($)',
    labelZh: '每百万输入 token 成本（$）',
    title: 'Cost per Million Input Tokens',
    titleZh: '每百万输入 token 成本',
    costTier: 'rental',
    polarity: 'lower',
  },
  outputTokensPerDollarH: {
    field: 'outputTokensPerDollarH.y',
    label: 'Output Tokens per $1 TCO (tok/$)',
    labelZh: '每 1 美元 TCO 对应的输出 token 数（tok/$）',
    title: 'Output Tokens per $1 TCO',
    titleZh: '每 1 美元 TCO 对应的输出 token 数',
    costTier: 'hyperscaler',
    polarity: 'higher',
  },
  outputTokensPerDollarR: {
    field: 'outputTokensPerDollarR.y',
    label: 'Output Tokens per $1 TCO (tok/$)',
    labelZh: '每 1 美元 TCO 对应的输出 token 数（tok/$）',
    title: 'Output Tokens per $1 TCO',
    titleZh: '每 1 美元 TCO 对应的输出 token 数',
    costTier: 'rental',
    polarity: 'higher',
  },
  inputTokensPerDollarH: {
    field: 'inputTokensPerDollarH.y',
    label: 'Input Tokens per $1 TCO (tok/$)',
    labelZh: '每 1 美元 TCO 对应的输入 token 数（tok/$）',
    title: 'Input Tokens per $1 TCO',
    titleZh: '每 1 美元 TCO 对应的输入 token 数',
    costTier: 'hyperscaler',
    polarity: 'higher',
  },
  inputTokensPerDollarR: {
    field: 'inputTokensPerDollarR.y',
    label: 'Input Tokens per $1 TCO (tok/$)',
    labelZh: '每 1 美元 TCO 对应的输入 token 数（tok/$）',
    title: 'Input Tokens per $1 TCO',
    titleZh: '每 1 美元 TCO 对应的输入 token 数',
    costTier: 'rental',
    polarity: 'higher',
  },
  costUser: {
    field: 'costUser.y',
    label: 'Cost per Million Total Tokens ($)',
    labelZh: '每百万总 token 成本（$）',
    title: 'Cost per Million Total Tokens',
    titleZh: '每百万总 token 成本',
    costTier: 'custom',
    polarity: 'lower',
    source: 'custom',
  },
  tokensPerDollarUser: {
    field: 'tokensPerDollarUser.y',
    label: 'Total Tokens per $1 TCO (tok/$)',
    labelZh: '每 1 美元 TCO 对应的总 token 数（tok/$）',
    title: 'Total Tokens per $1 TCO',
    titleZh: '每 1 美元 TCO 对应的总 token 数',
    costTier: 'custom',
    polarity: 'higher',
    source: 'custom',
  },
  powerUser: {
    field: 'powerUser.y',
    label: 'Token Throughput per All in Utility MW (tok/s/MW)',
    labelZh: '每全电源配置兆瓦 token 吞吐量（tok/s/MW）',
    title: 'Token Throughput per All in Utility MW (Custom User Values)',
    titleZh: '每全电源配置兆瓦 token 吞吐量（自定义值）',
    polarity: 'higher',
    source: 'custom',
  },
  jTotal: {
    field: 'jTotal.y',
    label: 'All-in Provisioned J per Total Token (J/tok)',
    labelZh: '每总 token 全电源配置能耗（J/tok）',
    title: 'All-in Provisioned Joules per Total Token',
    titleZh: '每总 token 全电源配置焦耳能耗',
    polarity: 'lower',
  },
  jOutput: {
    field: 'jOutput.y',
    label: 'All-in Provisioned J per Output Token (J/tok)',
    labelZh: '每输出 token 全电源配置能耗（J/tok）',
    title: 'All-in Provisioned Joules per Output Token',
    titleZh: '每输出 token 全电源配置焦耳能耗',
    polarity: 'lower',
  },
  jInput: {
    field: 'jInput.y',
    label: 'All-in Provisioned J per Input Token (J/tok)',
    labelZh: '每输入 token 全电源配置能耗（J/tok）',
    title: 'All-in Provisioned Joules per Input Token',
    titleZh: '每输入 token 全电源配置焦耳能耗',
    polarity: 'lower',
  },
  measuredAvgPower: {
    field: 'measuredAvgPower.y',
    label: 'Measured Avg Power per Chip (W)',
    labelZh: '每芯片实测平均功耗（W）',
    title: 'Measured Average Power per Chip',
    titleZh: '每芯片实测平均功耗',
    polarity: 'lower',
  },
  measuredP75Power: {
    field: 'measuredP75Power.y',
    label: 'Measured P75 Fleet Power per Chip (W)',
    labelZh: '实测整组 GPU P75 功耗（按芯片均摊，W）',
    title: 'Measured P75 Fleet Power per Chip',
    titleZh: '实测整组 GPU P75 功耗（按芯片均摊）',
    polarity: 'lower',
  },
  measuredP90Power: {
    field: 'measuredP90Power.y',
    label: 'Measured P90 Fleet Power per Chip (W)',
    labelZh: '实测整组 GPU P90 功耗（按芯片均摊，W）',
    title: 'Measured P90 Fleet Power per Chip',
    titleZh: '实测整组 GPU P90 功耗（按芯片均摊）',
    polarity: 'lower',
  },
  measuredPrefillAvgPower: {
    field: 'measuredPrefillAvgPower.y',
    label: 'Measured Prefill Power per Chip (W)',
    labelZh: '每芯片实测 Prefill 功耗（W）',
    title: 'Measured Prefill Power per Chip',
    titleZh: '每芯片实测 Prefill 功耗',
    polarity: 'lower',
  },
  measuredDecodeAvgPower: {
    field: 'measuredDecodeAvgPower.y',
    label: 'Measured Decode Power per Chip (W)',
    labelZh: '每芯片实测 Decode 功耗（W）',
    title: 'Measured Decode Power per Chip',
    titleZh: '每芯片实测 Decode 功耗',
    polarity: 'lower',
  },
  measuredJPerOutputToken: {
    field: 'measuredJPerOutputToken.y',
    label: 'Measured J per Output Token (J/tok)',
    labelZh: '每输出 token 实测能耗（J/tok）',
    title: 'Measured Joules per Output Token',
    titleZh: '每输出 token 实测焦耳能耗',
    polarity: 'lower',
  },
  measuredDecodeJPerOutputToken: {
    field: 'measuredDecodeJPerOutputToken.y',
    label: 'Measured Decode J per Output Token (J/tok)',
    labelZh: '每输出 token 实测 Decode 能耗（J/tok）',
    title: 'Measured Decode Joules per Output Token',
    titleZh: '每输出 token 实测 Decode 焦耳能耗',
    polarity: 'lower',
  },
  measuredJPerInputToken: {
    field: 'measuredJPerInputToken.y',
    label: 'Measured J per Input Token (J/tok)',
    labelZh: '每输入 token 实测能耗（J/tok）',
    title: 'Measured Joules per Input Token',
    titleZh: '每输入 token 实测焦耳能耗',
    polarity: 'lower',
  },
  measuredPrefillJPerInputToken: {
    field: 'measuredPrefillJPerInputToken.y',
    label: 'Measured Prefill J per Input Token (J/tok)',
    labelZh: '每输入 token 实测 Prefill 能耗（J/tok）',
    title: 'Measured Prefill Joules per Input Token',
    titleZh: '每输入 token 实测 Prefill 焦耳能耗',
    polarity: 'lower',
  },
  measuredJPerTotalToken: {
    field: 'measuredJPerTotalToken.y',
    label: 'Measured J per Token (J/tok)',
    labelZh: '每 token 实测能耗（J/tok）',
    title: 'Measured Joules per Token (incl. prompt)',
    titleZh: '每 token 实测焦耳能耗（含提示词）',
    polarity: 'lower',
  },
  measuredJPerActiveToken: {
    field: 'measuredJPerActiveToken.y',
    label: 'Measured J per Active Token (J/tok)',
    labelZh: '每未缓存 token 实测能耗（J/tok）',
    title: 'Measured Joules per Active Token',
    titleZh: '每未缓存 token 实测焦耳能耗',
    polarity: 'lower',
  },
  measuredJPerSuccessfulQuery: {
    field: 'measuredJPerSuccessfulQuery.y',
    label: 'Measured J per Successful Query (J/query)',
    labelZh: '每次成功请求实测能耗（J/query）',
    title: 'Measured Joules per Successful Query',
    titleZh: '每次成功请求实测焦耳能耗',
    polarity: 'lower',
  },
  measuredWhPerSuccessfulQuery: {
    field: 'measuredWhPerSuccessfulQuery.y',
    label: 'Measured Wh per Successful Query (Wh/query)',
    labelZh: '每次成功请求实测能耗（Wh/query）',
    title: 'Measured Watt-hours per Successful Query',
    titleZh: '每次成功请求实测瓦时能耗',
    polarity: 'lower',
  },
  measuredMedianJPerSuccessfulQuery: {
    field: 'measuredMedianJPerSuccessfulQuery.y',
    label: 'Median J per Query (J/query)',
    labelZh: '每次请求能耗中位数（J/query）',
    title: 'Measured J per Query (Median)',
    titleZh: '每次请求实测焦耳能耗（中位数）',
    polarity: 'lower',
  },
  measuredMedianWhPerSuccessfulQuery: {
    field: 'measuredMedianWhPerSuccessfulQuery.y',
    label: 'Median Wh per Query (Wh/query)',
    labelZh: '每次请求能耗中位数（Wh/query）',
    title: 'Measured Wh per Query (Median)',
    titleZh: '每次请求实测瓦时能耗（中位数）',
    polarity: 'lower',
  },
  measuredP90JPerSuccessfulQuery: {
    field: 'measuredP90JPerSuccessfulQuery.y',
    label: 'P90 J per Query (J/query)',
    labelZh: '每次请求 P90 能耗（J/query）',
    title: 'Measured J per Query (P90)',
    titleZh: '每次请求实测焦耳能耗（P90）',
    polarity: 'lower',
  },
  measuredP90WhPerSuccessfulQuery: {
    field: 'measuredP90WhPerSuccessfulQuery.y',
    label: 'P90 Wh per Query (Wh/query)',
    labelZh: '每次请求 P90 能耗（Wh/query）',
    title: 'Measured Wh per Query (P90)',
    titleZh: '每次请求实测瓦时能耗（P90）',
    polarity: 'lower',
  },
  measuredKjPerClip: {
    field: 'measuredKjPerClip.y',
    label: 'Measured GPU Energy per Clip (kJ/clip)',
    labelZh: '每条视频实测 GPU 能耗（kJ/clip）',
    title: 'Measured GPU Energy per Valid Clip',
    titleZh: '每条有效视频实测 GPU 能耗',
    polarity: 'lower',
    source: 'video',
  },
  measuredPowerPercentTdp: {
    field: 'measuredPowerPercentTdp.y',
    label: 'Measured Average Power (% TDP)',
    labelZh: '实测平均功耗（TDP 占比）',
    title: 'Measured Average Power as Percent of TDP',
    titleZh: '实测平均功耗占 TDP 百分比',
    polarity: 'lower',
    axisCeiling: 100,
  },
  measuredPowerTimeline: {
    field: 'measuredPowerTimeline.y',
    label: 'Measured Average Power per Chip over Time (W)',
    labelZh: '每芯片实测平均功耗时间线（W）',
    title: 'Measured GPU Power over Time',
    titleZh: 'GPU 实测功耗时间线',
    polarity: 'lower',
  },
  gpuProvisionedJPerOutputToken: {
    field: 'gpuProvisionedJPerOutputToken.y',
    label: 'GPU Level Provisioned J per Output Token (TDP, J/tok)',
    labelZh: '每输出 token GPU 额定能耗（TDP，J/tok）',
    title: 'GPU Level Provisioned Joules per Output Token (TDP)',
    titleZh: '每输出 token GPU 额定焦耳能耗（TDP）',
    polarity: 'lower',
  },
  gpuProvisionedJPerTotalToken: {
    field: 'gpuProvisionedJPerTotalToken.y',
    label: 'GPU Level Provisioned J per Total Token (TDP, J/tok)',
    labelZh: '每总 token GPU 额定能耗（TDP，J/tok）',
    title: 'GPU Level Provisioned Joules per Total Token (TDP)',
    titleZh: '每总 token GPU 额定焦耳能耗（TDP）',
    polarity: 'lower',
  },
  utilityProvisionedJPerOutputToken: {
    field: 'utilityProvisionedJPerOutputToken.y',
    label: 'All in Provisioned J per Output Token, all GPUs (J/tok)',
    labelZh: '每输出 token 整体预配能耗，按全部 GPU 归一（J/tok）',
    title: 'All in Provisioned Joules per Output Token, all GPUs',
    titleZh: '每输出 token 整体预配焦耳能耗，按全部 GPU 归一',
    polarity: 'lower',
  },
  utilityProvisionedJPerTotalToken: {
    field: 'utilityProvisionedJPerTotalToken.y',
    label: 'All in Provisioned J per Total Token (J/tok)',
    labelZh: '每总 token 整体预配能耗（J/tok）',
    title: 'All in Provisioned Joules per Total Token',
    titleZh: '每总 token 整体预配焦耳能耗',
    polarity: 'lower',
  },
  itModeledWatts: {
    field: 'itModeledWatts.y',
    label: 'All in Measured IT Power per Chip, no PUE (W)',
    labelZh: '每芯片整体实测 IT 功耗，不含 PUE（W）',
    title: 'All in Measured IT Power per Chip (no PUE)',
    titleZh: '每芯片整体实测 IT 功耗（不含 PUE）',
    polarity: 'lower',
  },
  itModeledJPerOutputToken: {
    field: 'itModeledJPerOutputToken.y',
    label: 'All in Measured IT J per Output Token, no PUE (J/tok)',
    labelZh: '每输出 token 整体实测 IT 能耗，不含 PUE（J/tok）',
    title: 'All in Measured IT Joules per Output Token (no PUE)',
    titleZh: '每输出 token 整体实测 IT 焦耳能耗（不含 PUE）',
    polarity: 'lower',
  },
  itModeledJPerTotalToken: {
    field: 'itModeledJPerTotalToken.y',
    label: 'All in Measured IT J per Total Token, no PUE (J/tok)',
    labelZh: '每总 token 整体实测 IT 能耗，不含 PUE（J/tok）',
    title: 'All in Measured IT Joules per Total Token (no PUE)',
    titleZh: '每总 token 整体实测 IT 焦耳能耗（不含 PUE）',
    polarity: 'lower',
  },
  itModeledWhPerSuccessfulQuery: {
    field: 'itModeledWhPerSuccessfulQuery.y',
    label: 'All in Measured IT Wh per Query, no PUE (Wh/query)',
    labelZh: '每次请求整体实测 IT 能耗，不含 PUE（Wh/query）',
    title: 'All in Measured IT Wh per Query (Mean)',
    titleZh: '每次请求整体实测 IT 瓦时能耗（均值）',
    polarity: 'lower',
  },
  itModeledMedianWhPerSuccessfulQuery: {
    field: 'itModeledMedianWhPerSuccessfulQuery.y',
    label: 'All in Measured IT Median Wh per Query, no PUE (Wh/query)',
    labelZh: '每次请求整体实测 IT 能耗中位数，不含 PUE（Wh/query）',
    title: 'All in Measured IT Wh per Query (Median)',
    titleZh: '每次请求整体实测 IT 瓦时能耗（中位数）',
    polarity: 'lower',
  },
  itModeledP90WhPerSuccessfulQuery: {
    field: 'itModeledP90WhPerSuccessfulQuery.y',
    label: 'All in Measured IT P90 Wh per Query, no PUE (Wh/query)',
    labelZh: '每次请求整体实测 IT P90 能耗，不含 PUE（Wh/query）',
    title: 'All in Measured IT Wh per Query (P90)',
    titleZh: '每次请求整体实测 IT 瓦时能耗（P90）',
    polarity: 'lower',
  },
  utilityModeledWatts: {
    field: 'utilityModeledWatts.y',
    label: 'All in Measured Power per Chip (W)',
    labelZh: '每芯片整体实测功耗（W）',
    title: 'All in Measured Power per Chip',
    titleZh: '每芯片整体实测功耗',
    polarity: 'lower',
  },
  utilityModeledJPerOutputToken: {
    field: 'utilityModeledJPerOutputToken.y',
    label: 'All in Measured J per Output Token (J/tok)',
    labelZh: '每输出 token 整体实测能耗（J/tok）',
    title: 'All in Measured Joules per Output Token',
    titleZh: '每输出 token 整体实测焦耳能耗',
    polarity: 'lower',
  },
  utilityModeledJPerTotalToken: {
    field: 'utilityModeledJPerTotalToken.y',
    label: 'All in Measured J per Total Token (J/tok)',
    labelZh: '每总 token 整体实测能耗（J/tok）',
    title: 'All in Measured Joules per Total Token',
    titleZh: '每总 token 整体实测焦耳能耗',
    polarity: 'lower',
  },
  utilityModeledWhPerSuccessfulQuery: {
    field: 'utilityModeledWhPerSuccessfulQuery.y',
    label: 'All in Measured Wh per Query (Wh/query)',
    labelZh: '每次请求整体实测能耗（Wh/query）',
    title: 'All in Measured Wh per Query (Mean)',
    titleZh: '每次请求整体实测瓦时能耗（均值）',
    polarity: 'lower',
  },
  utilityModeledMedianWhPerSuccessfulQuery: {
    field: 'utilityModeledMedianWhPerSuccessfulQuery.y',
    label: 'All in Measured Median Wh per Query (Wh/query)',
    labelZh: '每次请求整体实测能耗中位数（Wh/query）',
    title: 'All in Measured Wh per Query (Median)',
    titleZh: '每次请求整体实测瓦时能耗（中位数）',
    polarity: 'lower',
  },
  utilityModeledP90WhPerSuccessfulQuery: {
    field: 'utilityModeledP90WhPerSuccessfulQuery.y',
    label: 'All in Measured P90 Wh per Query (Wh/query)',
    labelZh: '每次请求整体实测 P90 能耗（Wh/query）',
    title: 'All in Measured Wh per Query (P90)',
    titleZh: '每次请求整体实测瓦时能耗（P90）',
    polarity: 'lower',
  },
  itModeledKjPerClip: {
    field: 'itModeledKjPerClip.y',
    label: 'IT Energy per Clip, no PUE (kJ/clip)',
    labelZh: '每条视频 IT 能耗，不含 PUE（kJ/clip）',
    title: 'IT Energy per Valid Clip (no PUE)',
    titleZh: '每条有效视频 IT 能耗（不含 PUE）',
    polarity: 'lower',
    source: 'video',
  },
  utilityModeledKjPerClip: {
    field: 'utilityModeledKjPerClip.y',
    label: 'Facility Energy per Clip (kJ/clip)',
    labelZh: '每条视频数据中心能耗（kJ/clip）',
    title: 'Facility Energy per Valid Clip',
    titleZh: '每条有效视频数据中心能耗',
    polarity: 'lower',
    source: 'video',
  },
  gpuProvisionedKjPerClip: {
    field: 'gpuProvisionedKjPerClip.y',
    label: 'GPU Level Provisioned Energy per Clip (TDP, kJ/clip)',
    labelZh: '每条视频 GPU 额定能耗（TDP，kJ/clip）',
    title: 'GPU Level Provisioned Energy per Valid Clip (TDP)',
    titleZh: '每条有效视频 GPU 额定能耗（TDP）',
    polarity: 'lower',
    source: 'video',
  },
  utilityProvisionedKjPerClip: {
    field: 'utilityProvisionedKjPerClip.y',
    label: 'All in Provisioned Energy per Clip (kJ/clip)',
    labelZh: '每条视频整体预配能耗（kJ/clip）',
    title: 'All in Provisioned Energy per Valid Clip',
    titleZh: '每条有效视频整体预配能耗',
    polarity: 'lower',
    source: 'video',
  },
} as const satisfies Record<string, MetricDefinition>;

export type MetricKey = keyof typeof METRIC_REGISTRY;
export type MetricConfigKey = `y_${MetricKey}`;
/** Metrics with any `source` are not read from token benchmark rows. */
export type BenchmarkMetricKey = {
  [Key in MetricKey]: (typeof METRIC_REGISTRY)[Key] extends { source: string } ? never : Key;
}[MetricKey];
export type BenchmarkMetricConfigKey = `y_${BenchmarkMetricKey}`;

export const DEFAULT_METRIC_CONFIG_KEY = 'y_tokensPerDollarH' satisfies MetricConfigKey;

const LEGACY_METRIC_ALIASES: Readonly<Record<string, MetricConfigKey>> = {
  y_tokensPerDollar: 'y_tokensPerDollarH',
  y_tokensPerDollarN: 'y_tokensPerDollarH',
  y_outputTokensPerDollarN: 'y_outputTokensPerDollarH',
  y_inputTokensPerDollarN: 'y_inputTokensPerDollarH',
  y_costn: 'y_costh',
  y_costnOutput: 'y_costhOutput',
  y_costni: 'y_costhi',
  y_tokensPerRmbH: 'y_tokensPerDollarH',
  y_tokensPerRmbN: 'y_tokensPerDollarH',
  y_tokensPerRmbR: 'y_tokensPerDollarR',
  y_outputTokensPerRmbH: 'y_outputTokensPerDollarH',
  y_outputTokensPerRmbN: 'y_outputTokensPerDollarH',
  y_outputTokensPerRmbR: 'y_outputTokensPerDollarR',
  y_inputTokensPerRmbH: 'y_inputTokensPerDollarH',
  y_inputTokensPerRmbN: 'y_inputTokensPerDollarH',
  y_inputTokensPerRmbR: 'y_inputTokensPerDollarR',
  y_gpuProvisionedWatts: 'y_measuredAvgPower',
  y_utilityProvisionedWatts: 'y_measuredAvgPower',
};

export function metricCostTier(metricKey: MetricKey): CostTier | undefined {
  const metric: MetricDefinition = METRIC_REGISTRY[metricKey];
  return metric.costTier;
}

export const COST_METRIC_FAMILIES = {
  tokensPerDollar: {
    hyperscaler: 'tokensPerDollarH',
    rental: 'tokensPerDollarR',
    custom: 'tokensPerDollarUser',
  },
  outputTokensPerDollar: {
    hyperscaler: 'outputTokensPerDollarH',
    rental: 'outputTokensPerDollarR',
  },
  inputTokensPerDollar: {
    hyperscaler: 'inputTokensPerDollarH',
    rental: 'inputTokensPerDollarR',
  },
  cost: { hyperscaler: 'costh', rental: 'costr', custom: 'costUser' },
  costOutput: { hyperscaler: 'costhOutput', rental: 'costrOutput' },
  costInput: { hyperscaler: 'costhi', rental: 'costri' },
} as const satisfies Record<string, Partial<Record<CostTier, MetricKey>>>;

export type CostMetricFamilyId = keyof typeof COST_METRIC_FAMILIES;

export const COST_TIER_ORDER: readonly CostTier[] = ['hyperscaler', 'rental', 'custom'];

const COST_METRIC_FAMILY_BY_METRIC: ReadonlyMap<MetricKey, CostMetricFamilyId> = new Map(
  (
    Object.entries(COST_METRIC_FAMILIES) as [
      CostMetricFamilyId,
      Partial<Record<CostTier, MetricKey>>,
    ][]
  ).flatMap(([family, members]) =>
    Object.values(members).map((metricKey) => [metricKey, family] as const),
  ),
);

export function costMetricFamily(metricKey: MetricKey): CostMetricFamilyId | undefined {
  return COST_METRIC_FAMILY_BY_METRIC.get(metricKey);
}

export function metricForCostTier(
  family: CostMetricFamilyId,
  tier: CostTier,
): MetricKey | undefined {
  const members: Partial<Record<CostTier, MetricKey>> = COST_METRIC_FAMILIES[family];
  return members[tier];
}

export function costTiersForFamily(family: CostMetricFamilyId): CostTier[] {
  return COST_TIER_ORDER.filter((tier) => metricForCostTier(family, tier) !== undefined);
}

export function costTierLabel(tier: CostTier, locale: 'en' | 'zh'): string {
  return locale === 'zh' ? COST_TIER_LABELS[tier].labelZh : COST_TIER_LABELS[tier].label;
}

export function costTierOptionLabel(tier: CostTier, locale: 'en' | 'zh'): string {
  return locale === 'zh' ? COST_TIER_LABELS[tier].optionZh : COST_TIER_LABELS[tier].option;
}

export function metricChartTitle(metricKey: MetricKey, locale: 'en' | 'zh'): string {
  const metric: MetricDefinition = METRIC_REGISTRY[metricKey];
  return locale === 'zh' ? metric.titleZh : metric.title;
}

export function metricOptionTitle(metricKey: MetricKey, locale: 'en' | 'zh'): string {
  const title = metricChartTitle(metricKey, locale);
  const tier = metricCostTier(metricKey);
  if (!tier) return title;
  return locale === 'zh'
    ? `${title}（${COST_TIER_LABELS[tier].optionZh}）`
    : `${title} (${COST_TIER_LABELS[tier].option})`;
}

export function metricAxisCeiling(metricConfigKey: string): number | undefined {
  const metricKey = metricConfigKey.slice(2);
  if (!isMetricKey(metricKey)) return undefined;
  const metric: MetricDefinition = METRIC_REGISTRY[metricKey];
  return metric.axisCeiling;
}

export function isMetricKey(metricKey: string): metricKey is MetricKey {
  return Object.hasOwn(METRIC_REGISTRY, metricKey);
}

/** Metrics that count input tokens, so the uncached token basis rescales them. */
const INPUT_TOKEN_METRICS: ReadonlySet<MetricKey> = new Set<MetricKey>([
  'tpPerGpu',
  'inputTputPerGpu',
  'tpPerMw',
  'inputTputPerMw',
  'powerUser',
  'costh',
  'costr',
  'costhi',
  'costri',
  'costUser',
  'tokensPerDollarH',
  'tokensPerDollarR',
  'inputTokensPerDollarH',
  'inputTokensPerDollarR',
  'tokensPerDollarUser',
  'jTotal',
  'jInput',
  'measuredJPerTotalToken',
  'measuredJPerInputToken',
  'measuredPrefillJPerInputToken',
  'gpuProvisionedJPerTotalToken',
  'utilityProvisionedJPerTotalToken',
  'itModeledJPerTotalToken',
  'utilityModeledJPerTotalToken',
]);

export function countsInputTokens(metricConfigKey: string): boolean {
  const key = metricConfigKey.replace(/^y_/u, '');
  return isMetricKey(key) && INPUT_TOKEN_METRICS.has(key);
}

/**
 * Input-token metrics (input throughput, cost, energy) get a TTFT x-axis option.
 * Decided from the registry title so display qualifiers can't change the answer.
 */
export function isInputMetric(metricConfigKey: string): boolean {
  const key = metricConfigKey.replace(/^y_/u, '');
  return isMetricKey(key) && metricOptionTitle(key, 'en').toLowerCase().includes('input');
}

/** The token basis a metric is charted on: only input-token metrics follow the toggle. */
export function tokenBasisForMetric(metricConfigKey: string, tokenBasis: TokenBasis): TokenBasis {
  return countsInputTokens(metricConfigKey) ? tokenBasis : 'total';
}

export function isBenchmarkMetricKey(metricKey: string): metricKey is BenchmarkMetricKey {
  return isMetricKey(metricKey) && !('source' in METRIC_REGISTRY[metricKey]);
}

export function tokenMetricTypeForConfigKey(metric: string): TokenMetricType {
  const normalized = metric.toLowerCase();
  if (normalized.includes('output')) return 'output';
  if (normalized.includes('input') || /cost[hnr]i$/u.test(normalized)) return 'input';
  return 'total';
}

export function resolveMetricConfigKey(
  metricConfigKey: string | null | undefined,
  fallback?: string,
): MetricConfigKey {
  if (metricConfigKey === 'y') return 'y_tpPerGpu';
  const aliasedMetric = metricConfigKey ? LEGACY_METRIC_ALIASES[metricConfigKey] : undefined;
  if (aliasedMetric) return aliasedMetric;
  if (metricConfigKey?.startsWith('y_')) {
    const metricKey = metricConfigKey.slice(2);
    if (isMetricKey(metricKey)) return metricConfigKey as MetricConfigKey;
  }

  if (fallback === 'y') return 'y_tpPerGpu';
  if (fallback?.startsWith('y_')) {
    const fallbackMetricKey = fallback.slice(2);
    if (isMetricKey(fallbackMetricKey)) return fallback as MetricConfigKey;
  }

  return DEFAULT_METRIC_CONFIG_KEY;
}

export const METRIC_CONFIG_KEYS = Object.keys(METRIC_REGISTRY).map(
  (key) => `y_${key}` as MetricConfigKey,
);
export const BENCHMARK_METRIC_CONFIG_KEYS = METRIC_CONFIG_KEYS.filter(
  (configKey): configKey is BenchmarkMetricConfigKey => isBenchmarkMetricKey(configKey.slice(2)),
);

export interface MetricControlGroup {
  label: string;
  labelZh: string;
  metrics: readonly MetricConfigKey[];
  gated?: boolean;
}

export const MEASURED_ENERGY_METRIC_CONFIG_KEYS = [
  'y_measuredPrefillAvgPower',
  'y_measuredDecodeAvgPower',
  'y_measuredAvgPower',
  'y_measuredP75Power',
  'y_measuredP90Power',
  'y_measuredJPerInputToken',
  'y_measuredPrefillJPerInputToken',
  'y_measuredJPerOutputToken',
  'y_measuredDecodeJPerOutputToken',
  'y_measuredJPerTotalToken',
  'y_measuredJPerActiveToken',
  'y_measuredJPerSuccessfulQuery',
  'y_measuredWhPerSuccessfulQuery',
  'y_measuredMedianJPerSuccessfulQuery',
  'y_measuredP90JPerSuccessfulQuery',
  'y_measuredMedianWhPerSuccessfulQuery',
  'y_measuredP90WhPerSuccessfulQuery',
  'y_measuredKjPerClip',
  'y_measuredPowerPercentTdp',
  'y_measuredPowerTimeline',
] as const satisfies readonly MetricConfigKey[];

const MEASURED_ENERGY_METRIC_CONFIG_KEY_SET: ReadonlySet<string> = new Set(
  MEASURED_ENERGY_METRIC_CONFIG_KEYS,
);

const ROLE_LOCAL_MEASURED_ENERGY_METRIC_CONFIG_KEY_SET: ReadonlySet<string> = new Set([
  'y_measuredPrefillJPerInputToken',
  'y_measuredDecodeJPerOutputToken',
]);

export function isMeasuredEnergyConfigKey(configKey: string): boolean {
  return MEASURED_ENERGY_METRIC_CONFIG_KEY_SET.has(configKey);
}

export function isRoleLocalMeasuredEnergyConfigKey(configKey: string): boolean {
  return ROLE_LOCAL_MEASURED_ENERGY_METRIC_CONFIG_KEY_SET.has(configKey);
}

/** J per active token exists on AgentX points only, so other scenarios plot nothing for it. */
export const ACTIVE_TOKEN_ENERGY_CONFIG_KEY = 'y_measuredJPerActiveToken' satisfies MetricConfigKey;

const QUERY_PERCENTILE_METRIC_CONFIG_KEY_SET: ReadonlySet<string> = new Set([
  'y_measuredMedianJPerSuccessfulQuery',
  'y_measuredP90JPerSuccessfulQuery',
  'y_measuredMedianWhPerSuccessfulQuery',
  'y_measuredP90WhPerSuccessfulQuery',
  'y_itModeledMedianWhPerSuccessfulQuery',
  'y_itModeledP90WhPerSuccessfulQuery',
  'y_utilityModeledMedianWhPerSuccessfulQuery',
  'y_utilityModeledP90WhPerSuccessfulQuery',
] satisfies MetricConfigKey[]);

/** The request median and P90 per query, whose token weights each point labels Measured or Assumed. */
export function isQueryPercentileConfigKey(configKey: string): boolean {
  return QUERY_PERCENTILE_METRIC_CONFIG_KEY_SET.has(configKey);
}

/**
 * Metrics read per point only: each point labels its basis Measured or Assumed, and a trend
 * value blends points, so Historical Trends cannot say which it is.
 */
export function isPerPointOnlyMetric(configKey: string): boolean {
  return configKey === ACTIVE_TOKEN_ENERGY_CONFIG_KEY || isQueryPercentileConfigKey(configKey);
}

export const POWER_BASIS_METRIC_CONFIG_KEYS = [
  'y_gpuProvisionedJPerOutputToken',
  'y_gpuProvisionedJPerTotalToken',
  'y_utilityProvisionedJPerOutputToken',
  'y_utilityProvisionedJPerTotalToken',
  'y_itModeledWatts',
  'y_itModeledJPerOutputToken',
  'y_itModeledJPerTotalToken',
  'y_itModeledWhPerSuccessfulQuery',
  'y_itModeledMedianWhPerSuccessfulQuery',
  'y_itModeledP90WhPerSuccessfulQuery',
  'y_utilityModeledWatts',
  'y_utilityModeledJPerOutputToken',
  'y_utilityModeledJPerTotalToken',
  'y_utilityModeledWhPerSuccessfulQuery',
  'y_utilityModeledMedianWhPerSuccessfulQuery',
  'y_utilityModeledP90WhPerSuccessfulQuery',
  'y_gpuProvisionedKjPerClip',
  'y_utilityProvisionedKjPerClip',
  'y_itModeledKjPerClip',
  'y_utilityModeledKjPerClip',
] as const satisfies readonly MetricConfigKey[];

const POWER_BASIS_METRIC_CONFIG_KEY_SET: ReadonlySet<string> = new Set(
  POWER_BASIS_METRIC_CONFIG_KEYS,
);

export function isPowerBasisConfigKey(configKey: string): boolean {
  return POWER_BASIS_METRIC_CONFIG_KEY_SET.has(configKey);
}

const ALL_IN_MEASURED_CONFIG_KEY_SET: ReadonlySet<string> = new Set(
  (['it-modeled', 'utility-modeled'] as const).flatMap((basis) =>
    [...Object.values(POWER_BASIS_FIELDS[basis]), CLIP_BASIS_FIELDS[basis]].map(
      (field) => `y_${field}`,
    ),
  ),
);

/** The modeled boundaries (IT without PUE and the facility meter); both share the All in Measured table rules. */
export function isAllInMeasuredConfigKey(configKey: string): boolean {
  return ALL_IN_MEASURED_CONFIG_KEY_SET.has(configKey);
}

export const PRIMARY_Y_AXIS_METRICS = [
  'y_tokensPerDollarH',
  'y_tpPerGpu',
  'y_tpPerMw',
  'y_outputTokensPerDollarH',
  'y_outputTputPerGpu',
] as const satisfies readonly MetricConfigKey[];

export const METRIC_CONTROL_GROUPS: readonly MetricControlGroup[] = [
  {
    label: 'Throughput',
    labelZh: '吞吐量',
    metrics: [
      'y_tpPerGpu',
      'y_inputTputPerGpu',
      'y_outputTputPerGpu',
      'y_tpPerMw',
      'y_inputTputPerMw',
      'y_outputTputPerMw',
    ],
  },
  {
    label: 'Token Revenue per GPU Hour',
    labelZh: '每 GPU 小时 token 收入',
    metrics: ['y_tokenRevenuePerGpuHour'],
  },
  {
    label: 'Tokens per $1 TCO',
    labelZh: '每 1 美元 TCO 对应的 token 数',
    metrics: [
      'y_tokensPerDollarH',
      'y_tokensPerDollarR',
      'y_outputTokensPerDollarH',
      'y_outputTokensPerDollarR',
      'y_inputTokensPerDollarH',
      'y_inputTokensPerDollarR',
    ],
  },
  {
    label: 'Cost per Million Tokens',
    labelZh: '每百万 token 成本',
    metrics: ['y_costh', 'y_costr', 'y_costhOutput', 'y_costrOutput', 'y_costhi', 'y_costri'],
  },
  {
    label: 'All-in Provisioned Energy per Token',
    labelZh: '每 token 全电源配置能耗',
    metrics: ['y_jTotal', 'y_jOutput', 'y_jInput'],
  },
  {
    label: 'Measured Energy',
    labelZh: '实测能耗',
    metrics: [...MEASURED_ENERGY_METRIC_CONFIG_KEYS, ...POWER_BASIS_METRIC_CONFIG_KEYS],
    gated: true,
  },
  {
    label: 'Custom User Values',
    labelZh: '自定义值',
    metrics: ['y_tokensPerDollarUser', 'y_costUser', 'y_powerUser'],
  },
];

function rooflineDirection(
  chartType: 'interactivity' | 'e2e',
  polarity: 'higher' | 'lower',
): RooflineDirection {
  if (chartType === 'interactivity') return polarity === 'higher' ? 'upper_left' : 'lower_right';
  return polarity === 'higher' ? 'upper_right' : 'lower_left';
}

function buildChartDefinition(chartType: 'interactivity' | 'e2e'): ChartDefinition {
  const definition: ChartDefinition = {
    chartType,
    heading: chartType === 'interactivity' ? 'vs. Interactivity' : 'vs. End-to-end Latency',
    x: chartType === 'interactivity' ? 'median_intvty' : 'median_e2el',
    x_scale_field: chartType === 'interactivity' ? 'median_intvty' : 'median_e2el',
    x_label:
      chartType === 'interactivity' ? 'Interactivity (tok/s/user)' : 'End-to-end Latency (s)',
    x_labelZh: chartType === 'interactivity' ? '交互性 (tok/s/user)' : '端到端延迟 (s)',
    y: 'tput_per_gpu',
    y_cost_limit: 5,
    y_latency_limit: 60,
  };

  for (const [key, metric] of Object.entries(METRIC_REGISTRY) as [
    MetricKey,
    (typeof METRIC_REGISTRY)[MetricKey],
  ][]) {
    const configKey = `y_${key}`;
    definition[configKey] = metric.field;
    definition[`${configKey}_label`] = metric.label;
    definition[`${configKey}_labelZh`] = metric.labelZh;
    definition[`${configKey}_title`] = metricOptionTitle(key, 'en');
    definition[`${configKey}_titleZh`] = metricOptionTitle(key, 'zh');
    definition[`${configKey}_chartTitle`] = metric.title;
    definition[`${configKey}_chartTitleZh`] = metric.titleZh;
    if ('costTier' in metric && metric.costTier) {
      definition[`${configKey}_costTier`] = metric.costTier;
    }
    if ('polarity' in metric && metric.polarity) {
      definition[`${configKey}_roofline`] = rooflineDirection(chartType, metric.polarity);
    }
    if ('x' in metric) definition[`${configKey}_x`] = metric.x;
    if ('xLabel' in metric) definition[`${configKey}_x_label`] = metric.xLabel;
    if ('xLabelZh' in metric) definition[`${configKey}_x_labelZh`] = metric.xLabelZh;
    if ('heading' in metric && chartType === 'interactivity') {
      definition[`${configKey}_heading`] = metric.heading;
    }
  }

  return definition;
}

export const chartDefinitions = [
  buildChartDefinition('interactivity'),
  buildChartDefinition('e2e'),
] satisfies ChartDefinition[];

export default chartDefinitions;
