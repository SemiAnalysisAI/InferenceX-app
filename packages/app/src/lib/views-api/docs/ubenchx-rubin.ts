import { RUBIN_TEST_SLUGS } from '@/components/ubenchx/rubin/tests';

const SLUGS = RUBIN_TEST_SLUGS.join(', ');

/** The Rubin part of the uBenchX view description, appended after the Blackwell text. */
export const UBENCHX_RUBIN_DOC = {
  en: ` hardware=rubin selects the Rubin microbenchmark set, the tests of the /ubx/rubin pages: ${SLUGS}. sm-l2-latency has no charts: it returns smClockMhz and smL2Distance.gpus with one entry, VR NVL72 (one GPU, 212 SMs), in the shape of the Blackwell tpc-skyline heatmap. matrix[i][j] is the mean absolute difference, in SM clock cycles, between the latencies two SMs see on the same L2 lines, measured one SM at a time with each line cached only in its home die's L2; it is neither a direct SM-to-SM latency nor a physical distance. stats.sameDieMeans holds the mean of each die block. The GPC grouping of the same run is the page's subtitle and a device of the cross-hardware table (hardware=all&test=tpc-skyline), as VR NVL72: 22 GPCs, 106 TPCs, 212 SMs, with tpcsPerGpcByDie giving the GPCs of each die (die 0 holds 9, die 1 the other 13), because no GPC spans the two dies. Its metadata has no sourceUrl, the program being unpublished.`,
  zh: ` hardware=rubin 选择 Rubin 微基准测试集，即 /ubx/rubin 各页面对应的测试：${SLUGS}。sm-l2-latency 不含图表：返回 smClockMhz 和 smL2Distance.gpus，后者只有 VR NVL72 一个条目（单 GPU，212 个 SM），结构与 Blackwell tpc-skyline 的热力图相同。matrix[i][j] 是两个 SM 读取相同 L2 缓存行时延迟的平均绝对差，单位为 SM 时钟周期；测试时每次只运行一个 SM，且缓存行只存在于其所属 die 的 L2 中。该值既不是 SM 间直接通信延迟，也不是物理距离。stats.sameDieMeans 为各 die 内的平均值。同一次测量的 GPC 分组既是该页副标题，也作为 VR NVL72 列入跨硬件表（hardware=all&test=tpc-skyline）：22 个 GPC、106 个 TPC、212 个 SM，其中 tpcsPerGpcByDie 分别给出两个 die 的 GPC（die 0 有 9 个，die 1 有 13 个），因为 GPC 不会跨 die。由于程序尚未公开，其 metadata 没有 sourceUrl。`,
} as const;

/** The Rubin sentence of the uBenchX `hardware` parameter note, after the Blackwell one. */
export const UBENCHX_RUBIN_HARDWARE_NOTE = [
  ` rubin selects the Rubin microbenchmark set (${SLUGS}).`,
  `取值 rubin 选择 Rubin 微基准测试集（${SLUGS}）。`,
] as const;
