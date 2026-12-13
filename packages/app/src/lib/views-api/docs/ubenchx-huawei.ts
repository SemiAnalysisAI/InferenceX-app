import { HUAWEI_TEST_SLUGS, type HuaweiTestSlug } from '@/components/ubenchx/huawei/tests';

/** What `hardware=huawei&test=<slug>` returns, one entry per Ascend 950PR microbenchmark. */
const TEST_NOTES: Record<HuaweiTestSlug, readonly [en: string, zh: string]> = {
  'core-memory-profile': [
    'core-memory-profile has no chart: charts is empty and extras.profile holds the four 128 MiB matrices of Ascend 950PR_9579 (Cube and Vector scalar controllers, each with one active core and with concurrent launches), the object the cross-vendor test core-memory-profiles returns for gpu=Ascend 950PR_9579. Each panel has condition, coreType, launchMode, the actual coreIds, dieGroups, the full matrix in raw SYS_CNT ticks and stats, the unique-pair means within and between the runtime-ID die groups (null when a class has no pair). colorLimits is shared by the four panels. A cell is the mean absolute difference between two cores’ matched-address latency profiles, not core-to-core latency or a floorplan. metadata.sources names the published data file with its sha256.',
    // zh pending: English placeholder until the final translation pass.
    'core-memory-profile has no chart: charts is empty and extras.profile holds the four 128 MiB matrices of Ascend 950PR_9579 (Cube and Vector scalar controllers, each with one active core and with concurrent launches), the object the cross-vendor test core-memory-profiles returns for gpu=Ascend 950PR_9579. Each panel has condition, coreType, launchMode, the actual coreIds, dieGroups, the full matrix in raw SYS_CNT ticks and stats, the unique-pair means within and between the runtime-ID die groups (null when a class has no pair). colorLimits is shared by the four panels. A cell is the mean absolute difference between two cores’ matched-address latency profiles, not core-to-core latency or a floorplan. metadata.sources names the published data file with its sha256.',
  ],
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
