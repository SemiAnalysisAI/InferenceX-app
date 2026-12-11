import { TRAINIUM3_TEST_SLUGS, type Trainium3TestSlug } from '@/components/ubenchx/trainium3/tests';

/** Chart ids named in the notes. Constants keep an id such as `full-chip` out of Chinese prose. */
const HBM_CHARTS = { one: 'one-neuroncore', whole: 'full-chip' } as const;

/** What `hardware=trainium3&test=<slug>` returns, one entry per Trainium3 microbenchmark. */
const TEST_NOTES: Record<Trainium3TestSlug, readonly [en: string, zh: string]> = {
  'hbm-bandwidth': [
    `hbm-bandwidth has charts ${HBM_CHARTS.one} and ${HBM_CHARTS.whole}: DMA load (HBM to SBUF) and store (SBUF to HBM) bandwidth_gbps by transfer_bytes (64 KiB to 4 MiB per copy) for the descriptor modes static, hwdge and swdge, each byte counted once over the burst window of the on-device profiler trace. reference_share_pct divides by the chart reference (4,900 GB/s for all eight NeuronCores, or one eighth of it for one). ${HBM_CHARTS.one} rows add the range over executions, burst_us, dma_engines and whole_kernel_gbps; ${HBM_CHARTS.whole} rows add core_0_gbps to core_7_gbps, alone_gbps and change_from_alone_pct. captured_fraction below 1 marks a partial capture.`,
    `hbm-bandwidth 包含 ${HBM_CHARTS.one} 和 ${HBM_CHARTS.whole} 两张图表：按 transfer_bytes（每次拷贝 64 KiB 至 4 MiB）给出 static、hwdge、swdge 三种描述符模式下 DMA load（HBM 到 SBUF）与 store（SBUF 到 HBM）的 bandwidth_gbps，按设备端 profiler trace 的突发传输窗口计时，每个字节只计一次。reference_share_pct 以图表参考值为分母（八个 NeuronCore 合计 4,900 GB/s，单个 NeuronCore 为其八分之一）。${HBM_CHARTS.one} 的行另含各次执行的范围、burst_us、dma_engines 和 whole_kernel_gbps；${HBM_CHARTS.whole} 的行另含 core_0_gbps 至 core_7_gbps、alone_gbps 和 change_from_alone_pct。captured_fraction 小于 1 表示采集不完整。`,
  ],
};

const SLUGS = TRAINIUM3_TEST_SLUGS.join(', ');

/** The Trainium3 part of the uBenchX view description, appended to the cross-vendor text. */
export const UBENCHX_TRAINIUM3_DOC = {
  en: ` hardware=trainium3 selects the Trainium3 microbenchmark set, the tests of the /ubx/trainium3 pages: ${SLUGS}. With it, test names one of those (default all) and gpu is rejected with 400. One test returns hardware, test, params, metadata (sources with repository, commit, path, sha256 and url; run; method; limitations), charts and, where a test has them, tables and extras. Each chart has an id, the x axis, metrics with units (derived marks values the shared transform computes from measured columns), dimensions, references (specification or model values, not measurements) and series whose rows are objects keyed by column; a missing measurement is null. test=all returns tests and results keyed by test. Scope, metric, comparison and legend selections on those pages only choose which of the returned charts, columns and series are drawn. ${TRAINIUM3_TEST_SLUGS.map((slug) => TEST_NOTES[slug][0]).join(' ')}`,
  zh: ` hardware=trainium3 选择 Trainium3 微基准测试集，即 /ubx/trainium3 各页面对应的测试：${SLUGS}。此时 test 取其中之一（默认 all），传入 gpu 返回 400。单个测试返回 hardware、test、params、metadata（sources 含 repository、commit、path、sha256 和 url，另有 run、method、limitations）、charts，部分测试还返回 tables 和 extras。每张图表包含 id、x 轴、带单位的 metrics（derived 表示该值由共用转换函数根据实测列计算得出）、dimensions、references（规格值或模型值，不是实测值）以及 series，其 rows 为以列名为键的对象；缺失的测量值为 null。test=all 返回 tests 以及按测试划分的 results。这些页面上的范围、指标、对比和图例选择，只决定绘制所返回图表、列和序列中的哪一部分。${TRAINIUM3_TEST_SLUGS.map((slug) => TEST_NOTES[slug][1]).join('')}`,
} as const;

/** The uBenchX `hardware` parameter note. */
export const UBENCHX_HARDWARE_NOTE = [
  `uBenchX hardware set: all (default; the cross-vendor tests mem-bw, sm-l2-distance, tpc-skyline and core-memory-profiles) or trainium3 (the Trainium3 microbenchmark set: ${SLUGS}). Case is ignored. The resolved value is returned in params.`,
  `uBenchX 硬件集合：all（默认，跨厂商测试 mem-bw、sm-l2-distance、tpc-skyline 和 core-memory-profiles）或 trainium3（Trainium3 微基准测试集：${SLUGS}）。不区分大小写，解析后的值在 params 中返回。`,
] as const;
