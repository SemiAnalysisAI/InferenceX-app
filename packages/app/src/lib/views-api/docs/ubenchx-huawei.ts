import { HUAWEI_TEST_SLUGS, type HuaweiTestSlug } from '@/components/ubenchx/huawei/tests';

/** zh pending: a note whose Chinese is the English text until the final translation pass. */
const pending = (en: string): readonly [en: string, zh: string] => [en, en];

/** What `hardware=huawei&test=<slug>` returns, one entry per Ascend 950PR microbenchmark. */
const TEST_NOTES: Record<HuaweiTestSlug, readonly [en: string, zh: string]> = {
  'concurrent-pointer-chases': pending(
    'concurrent-pointer-chases has one chart, whole-launch: x launched_blocks (1 to 64 concurrent pointer-chase blocks on the Vector cores, an integer), one series ascend950pr, metric whole_launch_ns_per_step and the derived metric aggregate_mloads_per_s (1000 × launched_blocks / whole_launch_ns_per_step, in million loads per second). The values are not raw measurements: whole_launch_ns_per_step is digitized from the figure of the article the source names, extras.provenance says so (kind digitized, the digitized columns, and precision, one pixel of the figure in the unit of the column) and the stored values are rounded to 0.1 ns per step. extras.vector_cores.value is the 56 Vector cores of the SKU, which the page draws as a vertical reference line.',
  ),
  'core-memory-profile': [
    'core-memory-profile has no chart: charts is empty and extras.profile holds the four 128 MiB matrices of Ascend 950PR_9579 (Cube and Vector scalar controllers, each with one active core and with concurrent launches), the object the cross-vendor test core-memory-profiles returns for gpu=Ascend 950PR_9579. Each panel has condition, coreType, launchMode, the actual coreIds, dieGroups, the full matrix in raw SYS_CNT ticks and stats, the unique-pair means within and between the runtime-ID die groups (null when a class has no pair). colorLimits is shared by the four panels. A cell is the mean absolute difference between two cores’ matched-address latency profiles, not core-to-core latency or a floorplan. metadata.sources names the published data file with its sha256.',
    // zh pending: English placeholder until the final translation pass.
    'core-memory-profile has no chart: charts is empty and extras.profile holds the four 128 MiB matrices of Ascend 950PR_9579 (Cube and Vector scalar controllers, each with one active core and with concurrent launches), the object the cross-vendor test core-memory-profiles returns for gpu=Ascend 950PR_9579. Each panel has condition, coreType, launchMode, the actual coreIds, dieGroups, the full matrix in raw SYS_CNT ticks and stats, the unique-pair means within and between the runtime-ID die groups (null when a class has no pair). colorLimits is shared by the four panels. A cell is the mean absolute difference between two cores’ matched-address latency profiles, not core-to-core latency or a floorplan. metadata.sources names the published data file with its sha256.',
  ],
  'die-sharing-groups': pending(
    'die-sharing-groups has no chart: charts is empty and three tables hold the schematic of the two AI dies. subsystems has one row per within-die subsystem (18 per die): die, subsystem, group (sharing group A to F), row and column (the cell it is drawn in, from the top left of its die; die 1 is drawn mirrored), observed, and the IDs cube, vector_a and vector_b of its one Cube and two Vector cores (null when the subsystem was not observed). groups has one row per sharing group of each die: subsystems, observed_subsystems and dashed (true when one subsystem of the group was observed). ai_cpu_clusters gives the cells labelled AI CPU cluster. extras.layout is the grid (rows, columns) and extras.observed_per_die the observed core counts. Every value is transcribed from the labels of the article’s figure (extras.provenance.kind is transcribed). Positions are schematic: row and column say where a subsystem is drawn, not where it lies on the die.',
  ),
  gemm: pending(
    'gemm has no chart: charts is empty and the table accelerators has one row per accelerator (Ascend 950PR, H100, H200, B300, B200, MI355X, MI325X, MI300X): accelerator (its hardware key), label, vendor, median_flop_utilization_pct and best_flop_utilization_pct (achieved BF16 GEMM throughput as a percentage of the accelerator’s dense BF16 peak), median_tflops and best_tflops, and utilization_rank and throughput_rank (the order of the bars of the two figures). The values are transcribed from the bars of the article’s two figures, at the precision printed (extras.provenance.kind is transcribed); they are not recomputed, and metadata.limitations says which of them a reconstruction from the public OperatorX runs reproduces. extras.peak_bf16_tflops is the dense BF16 peak used to check the transcription. The per-shape measurements are the OperatorX data (GET /api/v1/operatorx/compare?op=gemm), which holds newer runs.',
  ),
  'aicpu-offload': pending(
    'aicpu-offload has one chart, pipeline-time-difference: x configuration_index (the six configurations in the order of the figure), two series by the dimension lengths_origin (npu, host: where the sequence lengths originate), metric host_minus_aicpu_us (pipeline time with the metadata steps on the host CPU minus pipeline time with them on the AICPUs, in µs: positive means the AICPU pipeline is faster), and the columns configuration (the label as drawn), batch, capacity, whisker_low_us and whisker_high_us. The reference no_difference is zero. The values are not raw measurements: they are digitized from the figure of the article the source names (extras.provenance: kind digitized, the digitized columns and precision, one pixel in µs) and stored to 0.01 µs. The article does not state what the whiskers are, so they are given as drawn; a whisker end the figure hides under its marker is null. extras.series_labels gives the figure’s name of each series.',
  ),
};

const SLUGS = HUAWEI_TEST_SLUGS.join(', ');

/** The Ascend 950PR part of the uBenchX view description, appended after the Blackwell text. */
export const UBENCHX_HUAWEI_DOC = {
  en: ` hardware=huawei selects the Ascend 950PR microbenchmark set, the tests of the /ubx/huawei pages: ${SLUGS}. test, gpu and the response follow the same rules and have the same shape as for hardware=trainium3. ${HUAWEI_TEST_SLUGS.map((slug) => TEST_NOTES[slug][0]).join(' ')}`,
  zh: ` hardware=huawei 选择 Ascend 950PR 微基准测试集，即 /ubx/huawei 各页面对应的测试：${SLUGS}。test、gpu 的规则以及响应结构与 hardware=trainium3 相同。${HUAWEI_TEST_SLUGS.map((slug) => TEST_NOTES[slug][1]).join(' ')}`,
} as const;

/** The Ascend 950PR sentence of the uBenchX `hardware` parameter note, after the Blackwell one. */
export const UBENCHX_HUAWEI_HARDWARE_NOTE = [
  ` A fourth value, huawei, selects the Ascend 950PR microbenchmark set (${SLUGS}).`,
  `第四个取值 huawei 选择 Ascend 950PR 微基准测试集（${SLUGS}）。`,
] as const;
