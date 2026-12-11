import { TRAINIUM3_TEST_SLUGS, type Trainium3TestSlug } from '@/components/ubenchx/trainium3/tests';

/** Identifiers that contain the word chip, kept out of Chinese prose as constants. */
const ID = {
  fullChip: 'full-chip',
} as const;

/** What `hardware=trainium3&test=<slug>` returns, one entry per Trainium3 microbenchmark. */
const TEST_NOTES: Record<Trainium3TestSlug, readonly [en: string, zh: string]> = {
  'hbm-bandwidth': [
    `hbm-bandwidth has charts one-neuroncore and full-chip: DMA load (HBM to SBUF) and store (SBUF to HBM) bandwidth_gbps by transfer_bytes (64 KiB to 4 MiB per copy) for the descriptor modes static, hwdge and swdge, each byte counted once over the burst window of the on-device profiler trace. mbu_pct is memory bandwidth utilization (MBU), bandwidth_gbps as a percentage of the chart reference (4,900 GB/s for all eight NeuronCores, or one eighth of it for one). one-neuroncore rows add the range over executions, burst_us, dma_engines and whole_kernel_gbps; full-chip rows add core_0_gbps to core_7_gbps, alone_gbps and change_from_alone_pct. captured_fraction below 1 marks a partial capture.`,
    `hbm-bandwidth 包含 one-neuroncore 和 ${ID.fullChip} 两张图表：按 transfer_bytes（每次拷贝 64 KiB 至 4 MiB）给出 static、hwdge、swdge 三种描述符模式下 DMA load（HBM 到 SBUF）与 store（SBUF 到 HBM）的 bandwidth_gbps，按设备端 profiler trace 的突发传输窗口计时，每个字节只计一次。mbu_pct 为 memory bandwidth utilization（MBU），以图表参考值为分母（八个 NeuronCore 合计 4,900 GB/s，单个 NeuronCore 为其八分之一）。one-neuroncore 的行另含各次执行的范围、burst_us、dma_engines 和 whole_kernel_gbps；${ID.fullChip} 的行另含 core_0_gbps 至 core_7_gbps、alone_gbps 和 change_from_alone_pct。captured_fraction 小于 1 表示采集不完整。`,
  ],
  'psum-sbuf-bandwidth': [
    `\`hardware=trainium3&test=psum-sbuf-bandwidth\` returns three charts of PSUM to SBUF \`tensor_copy\` bandwidth on one NeuronCore against bytes per copy (\`copy_bytes\`, 32 KiB to 2 MiB): \`each-engine-alone\` and \`both-engines\` (series \`scalar\` and \`vector\`, dimension \`engine\`) with measured \`bandwidth_gbps\` (GB/s) and \`copy_time_ns\` (ns) and derived \`bytes_per_cycle\` (B/cycle), \`copy_time_cycles\` (cycles) and \`mbu_pct\` (%, memory bandwidth utilization: \`bytes_per_cycle\` over the chart's model ceiling) at the configured 1.2 GHz engine clock, and \`both-engines-combined\` (series \`combined\`), the derived sum of the two engines' rates measured in the same run. It also returns the model ceilings as references (512 B/cycle per engine, 1,024 for both engines), a \`per-copy-fit\` table with each engine's fitted fixed cost per copy, and the clock and ceiling constants under \`extras\`.`,
    `\`hardware=trainium3&test=psum-sbuf-bandwidth\` 返回三张图表，给出单个 NeuronCore 上 PSUM 到 SBUF 的 \`tensor_copy\` 带宽随单次拷贝字节数（\`copy_bytes\`，32 KiB 至 2 MiB）的变化：\`each-engine-alone\` 和 \`both-engines\`（series 为 \`scalar\` 与 \`vector\`，维度为 \`engine\`）包含实测的 \`bandwidth_gbps\`（GB/s）和 \`copy_time_ns\`（ns），以及按 1.2 GHz 引擎时钟配置值换算的派生指标 \`bytes_per_cycle\`（B/cycle）、\`copy_time_cycles\`（cycles）和 \`mbu_pct\`（%）；\`both-engines-combined\`（series 为 \`combined\`）是同一次运行中两个引擎速率之和，属于派生值。响应还以 references 给出理论上限（每个引擎 512 B/cycle，两个引擎合计 1,024 B/cycle），并包含各引擎单次拷贝固定开销拟合结果的 \`per-copy-fit\` 表，以及 \`extras\` 中的时钟与上限常量。`,
  ],
  'systolic-array': [
    `\`hardware=trainium3&test=systolic-array\` returns an explanatory model, not a measurement: \`charts\` is empty and \`metadata.sources\` is \`[]\`. \`extras.model\` is the step-by-step schedule of one Tensor Engine matmul z = xT @ y on a 4 x 4 weight-stationary systolic array with N = 5 moving columns (\`k\`, \`m\`, \`n\`, \`steps\` = N + K + M - 2 MultiplyMoving cycles, \`stationary\`, and \`schedule\` with one frame for the empty array, one for LoadStationary and one per cycle, each listing the y values waiting and entering, every PE's multiply-accumulate, the outputs written to PSUM and the products accumulated per output); \`extras.variants\` holds the same model at N = 3 and N = 8, the page's other selector options.`,
    `\`hardware=trainium3&test=systolic-array\` 返回的是示意模型，并非实测数据：\`charts\` 为空，\`metadata.sources\` 为 \`[]\`。\`extras.model\` 给出 Tensor Engine 一次矩阵乘法 z = xT @ y 在 4 x 4 weight-stationary 脉动阵列上的逐步调度表，moving 列数 N = 5（字段为 \`k\`、\`m\`、\`n\`、\`steps\` = N + K + M - 2 个 MultiplyMoving 周期、\`stationary\`，以及 \`schedule\`：空阵列一帧、LoadStationary 一帧、此后每个周期一帧，每帧列出等待和进入阵列的 y 值、各 PE 的乘加运算、写入 PSUM 的输出以及每个输出已累加的乘积数）；\`extras.variants\` 给出 N = 3 和 N = 8 时的同一模型，对应页面选择器的另外两个选项。`,
  ],
  'matmul-performance': [
    `\`hardware=trainium3&test=matmul-performance\` returns four charts (\`n-sweep-alternating\`, \`n-sweep-back-to-back\`, \`m-sweep-alternating\`, \`m-sweep-back-to-back\`) of Tensor Engine matmul medians per mode on one NeuronCore: throughput (TFLOP/s), initiation interval and latency (cycles and ns), with derived share of peak (%), speed-up over BF16 (x) and sustained throughput (TFLOP/s). Dimensions are \`mode\` and \`format\` (N sweeps) or \`mode\` and \`n_moving_columns\` (M sweeps); an \`omitted-points\` table lists the five measured shapes that are not plotted, and \`extras\` carries the clock, burst size, modes and model constants.`,
    `\`hardware=trainium3&test=matmul-performance\` 返回四张图表（\`n-sweep-alternating\`、\`n-sweep-back-to-back\`、\`m-sweep-alternating\`、\`m-sweep-back-to-back\`），给出单个 NeuronCore 上 Tensor Engine 各 matmul 模式的中位数：吞吐量（TFLOP/s）、启动间隔和延迟（周期数与 ns），以及派生的峰值占比（%）、相对 BF16 的加速比（x）和持续吞吐量（TFLOP/s）。维度为 \`mode\` 和 \`format\`（N 扫描）或 \`mode\` 和 \`n_moving_columns\`（M 扫描）；\`omitted-points\` 表列出五个有实测但未绘制的形状，\`extras\` 包含时钟频率、每个 burst 的 matmul 数、各模式及模型常数。`,
  ],
  'intra-chip-collectives': [
    `Returns the Trainium3 intra-chip collectives result: one chart (\`one-chip\`) with eight series (collective x memory, 199 points) of \`bus_bandwidth_gbps\` and \`algorithm_bandwidth_gbps\` (GB/s) and \`time_us\` (µs) against \`size_bytes\`, each row with its \`algorithm\`, \`timed_iterations\` and \`source_file\`. It also returns the tables \`series-summary\` (peak per series), \`algorithm-ranges\`, \`sizes-without-result\` (requested sizes with no result) and \`replaced-points\`.`,
    `返回 Trainium3 芯片内集合通信结果：一张图表，含 8 条序列（集合通信 × 内存，共 199 个点），给出各消息大小（\`size_bytes\`）下的 \`bus_bandwidth_gbps\`、\`algorithm_bandwidth_gbps\`（GB/s）和 \`time_us\`（µs），每行附带 \`algorithm\`、\`timed_iterations\` 和 \`source_file\`；另含 \`series-summary\`（各序列峰值）、\`algorithm-ranges\`、\`sizes-without-result\`（已请求但没有结果的消息大小）和 \`replaced-points\` 四张表。`,
  ],
};

const SLUGS = TRAINIUM3_TEST_SLUGS.join(', ');

/** The Trainium3 part of the uBenchX view description, appended to the cross-vendor text. */
export const UBENCHX_TRAINIUM3_DOC = {
  en: ` hardware=trainium3 selects the Trainium3 microbenchmark set, the tests of the /ubx/trainium3 pages: ${SLUGS}. With it, test names one of those (default all) and gpu is rejected with 400. One test returns hardware, test, params, metadata (sources with repository, commit, path, sha256 and url; run; method; limitations), charts and, where a test has them, tables and extras. Each chart has an id, the x axis, metrics with units (derived marks values the shared transform computes from measured columns), dimensions, references (specification or model values, not measurements) and series whose rows are objects keyed by column; a missing measurement is null. test=all returns tests and results keyed by test. The selectors (direction, scope, metric, comparison) and legend toggles on those pages only choose which of the returned charts, columns and series are drawn. ${TRAINIUM3_TEST_SLUGS.map((slug) => TEST_NOTES[slug][0]).join(' ')}`,
  zh: ` hardware=trainium3 选择 Trainium3 微基准测试集，即 /ubx/trainium3 各页面对应的测试：${SLUGS}。此时 test 取其中之一（默认 all），传入 gpu 返回 400。单个测试返回 hardware、test、params、metadata（sources 含 repository、commit、path、sha256 和 url，另有 run、method、limitations）、charts，部分测试还返回 tables 和 extras。每张图表包含 id、x 轴、带单位的 metrics（derived 表示该值由共用转换函数根据实测列计算得出）、dimensions、references（规格值或模型值，不是实测值）以及 series，其 rows 为以列名为键的对象；缺失的测量值为 null。test=all 返回 tests 以及按测试划分的 results。这些页面上的范围、指标、对比和图例选择，只决定绘制所返回图表、列和序列中的哪一部分。${TRAINIUM3_TEST_SLUGS.map((slug) => TEST_NOTES[slug][1]).join('')}`,
} as const;

/** The uBenchX `hardware` parameter note. */
export const UBENCHX_HARDWARE_NOTE = [
  `uBenchX hardware set: all (default; the cross-vendor tests mem-bw, sm-l2-distance, tpc-skyline and core-memory-profiles) or trainium3 (the Trainium3 microbenchmark set: ${SLUGS}). Case is ignored. The resolved value is returned in params.`,
  `uBenchX 硬件集合：all（默认，跨厂商测试 mem-bw、sm-l2-distance、tpc-skyline 和 core-memory-profiles）或 trainium3（Trainium3 微基准测试集：${SLUGS}）。不区分大小写，解析后的值在 params 中返回。`,
] as const;
