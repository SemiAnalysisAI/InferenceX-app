import { BLACKWELL_TEST_SLUGS, type BlackwellTestSlug } from '@/components/ubenchx/blackwell/tests';

/** What `hardware=blackwell&test=<slug>` returns, one entry per Blackwell microbenchmark. */
const TEST_NOTES: Record<BlackwellTestSlug, readonly [en: string, zh: string]> = {
  'async-copy': [
    'async-copy has charts mha-throughput, mla-throughput and latency: cp.async (LDGSTS) loads from HBM into shared memory, by bytes_in_flight per SM. The throughput charts give throughput_tbps (TB/s, the DRAM read rate of the whole GPU) and derived mbu_pct (% of the 8 TB/s HBM reference) for every measured configuration (ctas_per_sm, stages, threads_per_cta, load_warps, load_bytes): mha-throughput has series load_4b, load_8b and load_16b over the configuration range of the FlashInfer MHA kernels, and mla-throughput has series stages_4 to stages_16 around the FlashInfer MLA kernel. latency is one series, ldgsts, over all three load sizes: the median, fastest and slowest round trip of one load in SM cycles (latency_cycles, latency_min_cycles, latency_max_cycles) and the same derived in nanoseconds at 1,965 MHz. best marks the row the page draws at a bytes_in_flight: the highest throughput, or the lowest median latency, of its series.',
    'async-copy 包含 mha-throughput、mla-throughput 和 latency 三张图表：cp.async（LDGSTS）从 HBM 向 shared memory 加载数据的结果，横轴为每个 SM 的 bytes_in_flight。两张吞吐量图表按每个实测配置（ctas_per_sm、stages、threads_per_cta、load_warps、load_bytes）给出 throughput_tbps（TB/s，整块 GPU 的 DRAM 读取速率）和派生的 mbu_pct（占 8 TB/s HBM 参考值的百分比）：mha-throughput 的 series 为 load_4b、load_8b、load_16b，覆盖 FlashInfer MHA kernel 的配置范围；mla-throughput 的 series 为 stages_4 至 stages_16，围绕 FlashInfer MLA kernel 的配置展开。latency 只有一个 series（ldgsts），涵盖全部三种加载大小，给出单次加载往返延迟的中位数、最小值和最大值（latency_cycles、latency_min_cycles、latency_max_cycles，单位为 SM 时钟周期），以及按 1,965 MHz 折算的纳秒值。best 标记页面在每个 bytes_in_flight 处绘制的那一行：同一 series 内吞吐量最高或延迟中位数最低的配置。',
  ],
  'core-memory-profile': [
    'core-memory-profile has no chart: charts is empty and extras.profile holds the SM-to-SM L2 latency-difference matrix of one B200 (148 SMs), the object the cross-vendor test core-memory-profiles returns for gpu=B200 SXM: orderedSms, smInfo, gpcBounds, dieACount, the full matrix, stats (intraGpcMean, interGpcSameDieMean, crossDieMean, min, max, mean), unit (clock64 cycles), colorLimits, metric and limitations. A cell is the mean absolute difference between two SMs’ matched-address latency profiles, not SM-to-SM latency or a physical distance. Unlike the other tests of the set it was measured through InferenceX ubenchX, not microbench-blackwell: metadata.sources is empty, and metadata.run records the driver, CUDA version, container and date and links the InferenceX pull request as source.',
    // zh pending: English placeholder until the final translation pass.
    'core-memory-profile has no chart: charts is empty and extras.profile holds the SM-to-SM L2 latency-difference matrix of one B200 (148 SMs), the object the cross-vendor test core-memory-profiles returns for gpu=B200 SXM: orderedSms, smInfo, gpcBounds, dieACount, the full matrix, stats (intraGpcMean, interGpcSameDieMean, crossDieMean, min, max, mean), unit (clock64 cycles), colorLimits, metric and limitations. A cell is the mean absolute difference between two SMs’ matched-address latency profiles, not SM-to-SM latency or a physical distance. Unlike the other tests of the set it was measured through InferenceX ubenchX, not microbench-blackwell: metadata.sources is empty, and metadata.run records the driver, CUDA version, container and date and links the InferenceX pull request as source.',
  ],
};

const SLUGS = BLACKWELL_TEST_SLUGS.join(', ');

/** The Blackwell part of the uBenchX view description, appended after the Trainium3 text. */
export const UBENCHX_BLACKWELL_DOC = {
  en: ` hardware=blackwell selects the Blackwell microbenchmark set, the tests of the /ubx/blackwell pages: ${SLUGS}. They were measured on one NVIDIA B200, and metadata.sources names the result files of the SemiAnalysisAI/microbench-blackwell repository at a pinned commit. test, gpu and the response follow the same rules and have the same shape as for hardware=trainium3. ${BLACKWELL_TEST_SLUGS.map((slug) => TEST_NOTES[slug][0]).join(' ')}`,
  zh: ` hardware=blackwell 选择 Blackwell 微基准测试集，即 /ubx/blackwell 各页面对应的测试：${SLUGS}。数据在单块 NVIDIA B200 上测得，metadata.sources 列出 SemiAnalysisAI/microbench-blackwell 仓库固定 commit 下的结果文件。test、gpu 的规则以及响应结构与 hardware=trainium3 相同。${BLACKWELL_TEST_SLUGS.map((slug) => TEST_NOTES[slug][1]).join('')}`,
} as const;

/** The Blackwell sentence of the uBenchX `hardware` parameter note, after the Trainium3 one. */
export const UBENCHX_BLACKWELL_HARDWARE_NOTE = [
  ` A third value, blackwell, selects the Blackwell microbenchmark set (${SLUGS}).`,
  `第三个取值 blackwell 选择 Blackwell 微基准测试集（${SLUGS}）。`,
] as const;
