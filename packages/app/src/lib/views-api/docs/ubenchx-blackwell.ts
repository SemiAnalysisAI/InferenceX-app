import { BLACKWELL_TEST_SLUGS, type BlackwellTestSlug } from '@/components/ubenchx/blackwell/tests';

/** What `hardware=blackwell&test=<slug>` returns, one entry per Blackwell microbenchmark. */
const TEST_NOTES: Record<BlackwellTestSlug, readonly [en: string, zh: string]> = {
  'async-copy': [
    'async-copy has charts mha-throughput, mla-throughput and latency: cp.async (LDGSTS) loads from HBM into shared memory, by bytes_in_flight per SM. The throughput charts give throughput_tbps (TB/s, the DRAM read rate of the whole GPU) and derived mbu_pct (% of the 8 TB/s HBM reference) for every measured configuration (ctas_per_sm, stages, threads_per_cta, load_warps, load_bytes): mha-throughput has series load_4b, load_8b and load_16b over the configuration range of the FlashInfer MHA kernels, and mla-throughput has series stages_4 to stages_16 around the FlashInfer MLA kernel. latency is one series, ldgsts, over all three load sizes: the median, fastest and slowest round trip of one load in SM cycles (latency_cycles, latency_min_cycles, latency_max_cycles) and the same derived in nanoseconds at 1,965 MHz. best marks the row the page draws at a bytes_in_flight: the highest throughput, or the lowest median latency, of its series.',
    'async-copy 包含 mha-throughput、mla-throughput 和 latency 三张图表：cp.async（LDGSTS）从 HBM 向 shared memory 加载数据的结果，横轴为每个 SM 的 bytes_in_flight。两张吞吐量图表按每个实测配置（ctas_per_sm、stages、threads_per_cta、load_warps、load_bytes）给出 throughput_tbps（TB/s，整块 GPU 的 DRAM 读取速率）和派生的 mbu_pct（占 8 TB/s HBM 参考值的百分比）：mha-throughput 的 series 为 load_4b、load_8b、load_16b，覆盖 FlashInfer MHA kernel 的配置范围；mla-throughput 的 series 为 stages_4 至 stages_16，围绕 FlashInfer MLA kernel 的配置展开。latency 只有一个 series（ldgsts），涵盖全部三种加载大小，给出单次加载往返延迟的中位数、最小值和最大值（latency_cycles、latency_min_cycles、latency_max_cycles，单位为 SM 时钟周期），以及按 1,965 MHz 折算的纳秒值。best 标记页面在每个 bytes_in_flight 处绘制的那一行：同一 series 内吞吐量最高或延迟中位数最低的配置。',
  ],
  tma: [
    'tma has charts throughput and latency: cp.async.bulk.tensor (TMA) 2D loads from HBM into shared memory, by bytes_in_flight per SM, with 1 CTA per SM and boxes 128 float32 wide. throughput has series stages_1, stages_2 and stages_4 (pipeline stages) with throughput_tbps, derived mbu_pct, the box (box_width, box_height, tile_bytes) and cycles_per_tma. latency is one series, tma: latency_cycles is the median over 10 launches, latency_min_cycles and latency_max_cycles come from one further launch, and the three are also derived in nanoseconds.',
    'tma 包含 throughput 和 latency 两张图表：cp.async.bulk.tensor（TMA）二维加载从 HBM 向 shared memory 读取数据的结果，横轴为每个 SM 的 bytes_in_flight，每个 SM 1 个 CTA，box 宽度为 128 个 float32。throughput 的 series 为 stages_1、stages_2、stages_4（pipeline stages），给出 throughput_tbps、派生的 mbu_pct、box 形状（box_width、box_height、tile_bytes）和 cycles_per_tma。latency 只有一个 series（tma）：latency_cycles 为 10 次启动的中位数，latency_min_cycles 和 latency_max_cycles 来自另外一次启动，三者均另有按纳秒折算的派生列。',
  ],
  'async-copy-vs-tma': [
    'async-copy-vs-tma has charts throughput and latency with series ldgsts and tma: the two load instructions on one bytes_in_flight axis, each reduced to its best configuration at a bytes_in_flight (the highest throughput_tbps, or the lowest median latency_cycles). configurations counts the configurations measured there and configuration names the one that reached the value; mbu_pct and latency_ns are derived as for the other tests.',
    'async-copy-vs-tma 包含 throughput 和 latency 两张图表，series 为 ldgsts 和 tma：把两种加载指令放在同一条 bytes_in_flight 横轴上，每个 bytes_in_flight 处各取最佳配置（throughput_tbps 最高，或 latency_cycles 中位数最低）。configurations 为该处实测配置的数量，configuration 为取得该值的配置；mbu_pct 与 latency_ns 的派生方式同其他测试。',
  ],
  'tma-multicast': [
    'tma-multicast has one chart, multicast, with series baseline (clusters of 1 CTA), explicit (clusters of 2, one load with .multicast::cluster) and implicit (clusters of 2, both CTAs issue the same load), by bytes_in_flight per SM on a linear axis. smem_fill_tbps is the bytes delivered to shared memory per second in TB/s, against the reference hbm_peak of 8 TB/s; l2_bytes_per_smem_byte is the L2 bytes read per byte delivered (1 without sharing, 0.5 when a cluster of 2 shares every read). Every box shape (box_width, box_height, tile_bytes) is a row, and best marks the shape the page draws at a bytes_in_flight.',
    'tma-multicast 只有一张图表 multicast，series 为 baseline（1 个 CTA 的 cluster）、explicit（2 个 CTA 的 cluster，由一个 CTA 以 .multicast::cluster 发起加载）和 implicit（2 个 CTA 的 cluster，两个 CTA 各自发起相同的加载），横轴为每个 SM 的 bytes_in_flight，线性刻度。smem_fill_tbps 为每秒写入 shared memory 的字节数（TB/s），对照 8 TB/s 的参考值 hbm_peak；l2_bytes_per_smem_byte 为每写入一个字节所读取的 L2 字节数（不共享时为 1，cluster 内两个 CTA 完全共享时为 0.5）。每种 box 形状（box_width、box_height、tile_bytes）各占一行，best 标记页面在每个 bytes_in_flight 处绘制的形状。',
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
