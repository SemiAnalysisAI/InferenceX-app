import type {
  ApiOperation,
  ApiParameter,
  ApiResponse,
  ApiSchema,
} from '@/lib/api/api-documentation';
import { API_BASE_URL, MODEL_PARAM_FORMS } from '@/lib/api/api-documentation-base';
import { VIDEO_HISTORY_MAX_PAGES } from '@/components/video-benchmark/history';
import { STAGE_QUERY_PARAMS } from '@/components/video-benchmark/results';
import { RESULT_CSV_COLUMNS } from '@/components/video-benchmark/results-csv';
import { text } from '@/lib/api/api-documentation-helpers';
import { VIEW_QUERY_PARAMS, type ReadonlyView } from '../registry';

const object: ApiSchema = { type: 'object', additionalProperties: true };
const objects: ApiSchema = { type: 'array', items: object };
const strings: ApiSchema = { type: 'array', items: { type: 'string' } };
const clipQuality: ApiSchema & { 'x-description-zh': string } = {
  type: 'object',
  description:
    'Per-clip evidence from the same selected artifacts and matching helper as the UI. No cohort PSNR aggregate; missing pairs remain null.',
  'x-description-zh':
    '与界面共用所选产物和匹配函数的逐条视频证据。不计算样本组 PSNR 汇总值；缺失配对保留 null。',
  properties: {
    status: { type: 'string', enum: ['ready', 'partial', 'unavailable'] },
    groups: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          scope: { type: 'string', enum: ['ci', 'matched-noise-diagnostic'] },
          prompt: { type: 'string' },
          seed: { type: 'number' },
          take: { type: ['integer', 'null'] },
          clips: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                hardware: { type: 'string' },
                pointId: {
                  type: ['string', 'null'],
                  description:
                    'Performance point identity for CI clips; null for diagnostic reruns.',
                },
                contextPointId: {
                  type: ['string', 'null'],
                  description:
                    'Original CI context for a diagnostic, never its media or performance identity.',
                },
                slotId: { type: ['string', 'null'] },
                caseId: { type: ['string', 'null'] },
                mediaPath: { type: ['string', 'null'] },
                quality: {
                  type: ['object', 'null'],
                  properties: {
                    attachmentSha256: { type: 'string' },
                    scope: { type: 'string', enum: ['matched-noise-diagnostic'] },
                    origin: {
                      ...object,
                      description:
                        'Exact original CI candidate identity retained only as diagnostic context.',
                    },
                    candidate: {
                      ...object,
                      description:
                        'Exact CI candidate identity, or the separately sealed native diagnostic run/receipt/media identity with captured-noise and topology metadata. Diagnostic clips do not inherit CI latency, energy or cost.',
                    },
                    reference: {
                      ...object,
                      description:
                        'Reference case from the public descriptor: receipt/plan/media hashes, official Diffusers/model revisions, denoising_updates, sigma_points, and the stored MP4 url (empty for an unstored named run) with optional previewUrl and posterUrl (first-frame JPEG). Reference execution is not a hardware performance result.',
                    },
                    scorer: {
                      ...object,
                      description:
                        'evaluator.media.compare_media source revision and SHA256; method decoded-rgb24-all-frames.',
                    },
                    status: { type: 'string', enum: ['measured', 'identical', 'incompatible'] },
                    psnrDb: {
                      type: ['number', 'null'],
                      description:
                        'Decoded RGB24, every pixel/frame, peak=1 after division by 255, full-stream MSE; dB. Null for exact decoded equality or incompatible pairs; status distinguishes them. No quality pass/fail threshold.',
                    },
                    comparedFrames: { type: 'integer', minimum: 0 },
                    totalFrames: { type: 'integer', minimum: 0 },
                    checks: objects,
                    notes: strings,
                    qualityStatus: { type: 'string', enum: ['unjudged'] },
                    releaseQualified: { type: 'boolean', enum: [false] },
                  },
                  required: [
                    'candidate',
                    'reference',
                    'scorer',
                    'status',
                    'psnrDb',
                    'comparedFrames',
                    'totalFrames',
                    'qualityStatus',
                    'releaseQualified',
                  ],
                },
                unscored: {
                  type: ['object', 'null'],
                  description:
                    'Why the scorer did not compare this clip; unreadable when it could not read the artifact. Null when the clip has a pair or no quality attachment exists.',
                  properties: {
                    reason: {
                      type: 'string',
                      enum: [
                        'invalid_candidate',
                        'checksum_mismatch',
                        'no_reference',
                        'settings_mismatch',
                        'unreadable',
                      ],
                    },
                    fields: { ...strings, description: 'Settings that differ from the reference.' },
                  },
                  required: ['reason', 'fields'],
                },
              },
              required: [
                'hardware',
                'pointId',
                'slotId',
                'caseId',
                'mediaPath',
                'quality',
                'unscored',
              ],
            },
          },
        },
        required: ['key', 'scope', 'prompt', 'seed', 'take', 'clips'],
      },
    },
  },
  required: ['status', 'groups'],
};
const videoSeries: ApiSchema & { 'x-description-zh': string } = {
  type: 'array',
  description:
    'The lines the /vgx chart draws for the resolved selection, computed by the function the page calls. Without r_configs: one per hardware, runtime (engine plus optimizations), precision and run channel, each with its own Pareto frontier. With r_configs: one per selected chip config, its runs in measurement order. Hidden hardware is left out.',
  'x-description-zh':
    '/vgx 图表按解析后的筛选条件绘制的曲线，与页面调用同一个函数计算。未指定 r_configs 时，每种硬件、runtime（引擎加优化项）、精度和运行通道各一条，各自计算 Pareto 前沿；指定 r_configs 时，每个所选芯片配置一条，各次运行按测量时间先后排列。已隐藏的硬件不返回。',
  items: {
    type: 'object',
    properties: {
      key: {
        type: 'string',
        description:
          'Unique per hardware, runtime, precision and run channel, or per chip config; a named-run series ends in -overlay.',
      },
      hardwareKey: { type: 'string' },
      engine: { type: ['string', 'null'] },
      optimizations: strings,
      precision: { type: 'string' },
      lossy: {
        type: 'boolean',
        description:
          'A declared optimization changes the generated video, so the series never ranks for Best.',
      },
      overlay: {
        type: 'boolean',
        description: 'Cells of the unofficialrun run, ranked apart from the official cells.',
      },
      best: {
        type: 'boolean',
        description:
          'The Best pick of its hardware and run channel: of the lossless runtimes the selection keeps, the one whose Pareto frontier of the y metric against median latency covers the largest area. A Best runtime shown in two precisions is two series. False for a lossy series, a twin and every chip config series, which are not ranked.',
      },
      twin: {
        type: 'boolean',
        description:
          'Drawn only as the lossless line a lossy series is compared with; another runtime is Best on this hardware.',
      },
      measured: {
        type: 'integer',
        minimum: 0,
        description: 'Deployments with both axis values, before r_optimal.',
      },
      points: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            key: {
              type: 'string',
              description:
                'runId:pointId, the r_point format, of a cell in deploymentCells, overlayDeploymentCells or, with r_configs, history.',
            },
            x: {
              type: 'number',
              description:
                'The params.xMetric value: p50 in seconds, or gpus as participating GPUs.',
            },
            y: {
              type: 'number',
              description:
                'The params.yMetric value: video-seconds per $1 TCO at the r_tier rate or videos per GPU-hour, both on participating GPUs, or GPU kJ per valid clip.',
            },
            optimal: { type: 'boolean', description: 'Whether frontier holds the point.' },
          },
          required: ['key', 'x', 'y', 'optimal'],
        },
      },
      frontier: {
        ...strings,
        description:
          'Keys of the points the line joins, in order: the Pareto frontier in ascending x, or every run of a chip config in measurement order. A line needs two or more.',
      },
    },
    required: [
      'key',
      'hardwareKey',
      'engine',
      'optimizations',
      'precision',
      'lossy',
      'overlay',
      'best',
      'twin',
      'measured',
      'points',
      'frontier',
    ],
  },
};
const imageAgePoint: ApiSchema = {
  type: 'object',
  properties: {
    date: { type: 'string', format: 'date' },
    p90AgeDays: { type: ['integer', 'null'], minimum: 0 },
    configurationCount: { type: 'integer', minimum: 0 },
  },
  required: ['date', 'p90AgeDays', 'configurationCount'],
  additionalProperties: false,
};

const PARAMETER_NOTES: Record<string, [string, string]> = {
  model: [
    `${MODEL_PARAM_FORMS.en} Required for benchmark-based views. The image view also accepts current image-catalog names, trims whitespace and defaults to all; unknown models return 400.`,
    `${MODEL_PARAM_FORMS.zh}基于基准测试的视图需要此参数。镜像视图还接受当前镜像列表中的模型名，去除首尾空白后匹配，默认 all；未知模型返回 400。`,
  ],
  scenario: [
    'Workload scenario: 1k/1k, 1k/8k, 8k/1k or agentic-traces. AgentX extension views default to agentic-traces.',
    '工作负载场景：1k/1k、1k/8k、8k/1k 或 agentic-traces。AgentX 扩展视图默认使用 agentic-traces。',
  ],
  sequence: [
    'Older name of scenario, still accepted. scenario takes precedence when both are sent, and params returns the resolved value under both names.',
    'scenario 的旧参数名，仍可使用。两者同时传入时以 scenario 为准；解析后的值在 params 中以两个名称同时返回。',
  ],
  date: [
    'Snapshot cutoff date, YYYY-MM-DD. runId selects an exact logical run snapshot instead.',
    '快照截止日期，格式为 YYYY-MM-DD。指定 runId 时改为读取该次运行的逻辑快照。',
  ],
  runId: [
    'Positive safe integer workflow run ID. Omit to select the default run; required for GPU metrics.',
    '正安全整数格式的工作流运行 ID。不填时选择默认运行；GPU 指标必须填写。',
  ],
  precisions: [
    'Comma-separated precision keys; omitted selection uses available curve density. Calculator extensions auto-select the densest official precision and include precisions present in unofficial-run overlays.',
    '以逗号分隔的精度键；省略时按可用测试曲线数量选择。计算器扩展视图选择官方数据中曲线最多的精度，并纳入 unofficial-run 叠加数据中的精度。',
  ],
  gpus: [
    'Comma-separated hardware/config keys; for gpu-metrics use numeric GPU indices. Omit for all.',
    '以逗号分隔的硬件或配置键；gpu-metrics 使用数字 GPU 索引。省略时选择全部。',
  ],
  percentile: [
    'AgentX latency percentile p75 or p90; CollectiveX supports p50, p95, p99.',
    'AgentX 延迟分位数为 p75 或 p90；CollectiveX 支持 p50、p95、p99。',
  ],
  tcoBasis: [
    'internal (default) or external. Applies the same configured owning/rental cost basis as the UI.',
    'internal（默认）或 external，使用与界面相同的自有或租赁成本口径。',
  ],
  chipBasis: [
    'pool (default) or total. Chips that divide disaggregated input and output throughput and every metric derived from them: pool uses prefill chips for input and decode chips for output; total uses every chip in the deployment, the basis aggregated configs and tput_per_gpu always use. Aggregated rows are identical under both.',
    'pool（默认）或 total，指定分离式配置的输入、输出吞吐量及其派生指标所除的芯片数：pool 下输入按预填充芯片、输出按解码芯片计；total 按部署中的芯片总数计，与聚合配置及 tput_per_gpu 口径一致。聚合配置在两种口径下结果相同。',
  ],
  unofficialrun: [
    'Up to eight comma-separated public CI run IDs. Surrounding whitespace and duplicates are removed; run indices follow the remaining order. Overlay sources remain separate from official data.',
    '最多八个公开 CI 运行 ID，以逗号分隔。去除各项首尾空白和重复 ID 后，按剩余顺序分配运行索引。叠加结果与官方数据分开。',
  ],
  dates: [
    'Up to twelve comma-separated YYYY-MM-DD or YYYY-MM-DD~rRUN_ID comparison entries. Date-only entries select that exact logical snapshot, not an as-of cutoff; run entries select the exact logical run snapshot. Each snapshot is evaluated independently.',
    '最多十二个比较项，以逗号分隔，格式为 YYYY-MM-DD 或 YYYY-MM-DD~rRUN_ID。仅含日期时读取当天的逻辑快照，不按截止日期向前回溯；含运行 ID 时读取该次运行的逻辑快照。各快照独立计算。',
  ],
  start: [
    'Comparison range start, YYYY-MM-DD. With end, adds the two endpoints, not every intermediate date. Historical uses an inclusive data bound.',
    '比较范围起始日期 YYYY-MM-DD。与 end 一起只加入两个端点，不加入中间所有日期。历史视图将其用作含起点的数据范围。',
  ],
  end: [
    'Comparison range end, YYYY-MM-DD; must not precede start. Historical uses an inclusive data bound.',
    '比较范围结束日期 YYYY-MM-DD，不得早于 start。历史视图将其用作含终点的数据范围。',
  ],
  target: [
    'Positive operating-point target, tok/s/user in interactivity-to-throughput mode. Both profit views use model-specific defaults: Kimi K3 60, GLM-5.2/5.3 135, MiniMax M3 115, DeepSeek V4 Pro 170, DeepSeek V4.1 Flash 150 and Muse Spark 1.3/Open 100 tok/s/user. Dashboard links use /<model>/target/<value> route segments; this API continues to accept the target query parameter. These are editable operating-point assumptions, not hosted API P90-equivalent measurements.',
    '正数工作点目标；交互性转吞吐量模式下单位为 tok/s/user。两个利润视图按模型设置默认值：Kimi K3 为 60、GLM-5.2/5.3 为 135、MiniMax M3 为 115、DeepSeek V4 Pro 为 170、DeepSeek V4.1 Flash 为 150、Muse Spark 1.3/Open 为 100 tok/s/user。仪表板链接通过 /<model>/target/<value> 路径片段传递目标值；本 API 仍使用 target 查询参数。这些默认值是可修改的工作点假设，并非与托管 API P90 等价的实测值。',
  ],
  costProvider: [
    'costh = owning, costr = renting. Profit views additionally accept custom with customCosts. No costn provider.',
    'costh 为自有成本，costr 为租赁成本。利润视图还支持 custom，需配合 customCosts。不支持 costn。',
  ],
  costType: [
    'total (default), input or output tokens. Disaggregated input/output rates retain their prefill/decode denominators.',
    'total（默认）、input 或 output token。分离式输入和输出速率保留各自的 prefill、decode 分母。',
  ],
  hideSkuAboveConfigLimit: [
    'Boolean, default true. Omit hardware whose interpolation clamps above its measured configuration limit.',
    '布尔值，默认为 true。排除目标超出配置实测上限的硬件。',
  ],
  caps: [
    'One to eight positive finite first-token caps in seconds, sorted and deduplicated; default 2,5,10,15,20. Any invalid entry returns 400.',
    '一至八个有限正数，表示首 token 时间上限（秒）；排序去重后使用，默认 2,5,10,15,20。任一值无效时返回 400。',
  ],
  minInteractivity: [
    'Minimum tok/s/user, default 150 for AgentX or 35 for fixed-length workloads.',
    '最低 tok/s/user，AgentX 默认 150，固定长度工作负载默认 35。',
  ],
  config: [
    'Exact cache-reuse configuration key from configurations. Omit for the shared dashboard default.',
    'configurations 中的缓存复用配置键。省略时采用仪表板默认配置。',
  ],
  recipe: [
    'Exact key from data.recipes (dashboard c_recipe). Missing or unknown keys select the recipe with the most tiered rows, then most rows, then label; overlays supply choices only without official rows. params.recipe reports the resolved key.',
    'data.recipes 中的方案键，对应仪表板 c_recipe。省略或未知键按缓存层级数据行数、总行数和标签依次选择默认方案；仅在没有官方数据时使用叠加运行的方案。params.recipe 返回实际选择的键。',
  ],
  cacheHitMode: [
    'actual or theoretical (default, displayed as Theoretical Roofline). Actual uses the server-measured cache hit rate from the benchmark; theoretical uses the infinite-cache rate computed from the trace, falling back to the measured rate when unavailable.',
    'actual 或 theoretical（默认，界面显示为“理论上限”）。Actual 使用基准测试中服务端实测的 cache 命中率；theoretical 使用 trace 计算的无限缓存理论命中率，缺失时回退到实测值。',
  ],
  customCosts: [
    'JSON object from base hardware keys to finite nonnegative USD/chip-hour values, at most 100 entries.',
    'JSON 对象，将基础硬件键映射为有限非负美元/芯片小时，最多 100 项。',
  ],
  userCosts: [
    'JSON object from hardware keys to finite nonnegative USD/chip-hour values for user-priced metrics.',
    'JSON 对象，将硬件键映射为有限非负美元/芯片小时，用于自定义成本指标。',
  ],
  userPowers: [
    'JSON object from hardware keys to finite nonnegative power assumptions in kW/chip.',
    'JSON 对象，将硬件键映射为有限非负千瓦/芯片功率假设。',
  ],
  priceSource: [
    'Profit: list, openrouter or custom. Inference/history: normalized or openrouter. Returned pricing records the prices actually used. Muse-Spark-Open defaults to list: Muse Spark 1.3 rates published at https://vercel.com/ai-gateway/models/muse-spark-1.3 ($1.25 input, $0.15 cached input and $4.25 output per million tokens). It prices Open checkpoint measurements, not Meta production costs or profits; the default 30% labCut is an editable assumption, not actual license terms.',
    '利润视图支持 list、openrouter、custom；推理和历史视图支持 normalized、openrouter。响应 pricing 记录实际使用的价格。Muse-Spark-Open 默认使用 list，即 https://vercel.com/ai-gateway/models/muse-spark-1.3 公布的 Muse Spark 1.3 价格：每百万 token 输入 $1.25、缓存输入 $0.15、输出 $4.25。估算使用 Open checkpoint 的实测数据，并非 Meta 生产环境成本或利润；默认 30% labCut 为可修改的假设，并非实际许可条款。',
  ],
  inputPrice: [
    'Custom uncached input USD/million tokens, default 1.',
    '自定义未缓存输入价格，单位 USD/百万 token，默认 1。',
  ],
  cachedInputPrice: [
    'Custom cached input USD/million tokens, default 0.1.',
    '自定义缓存输入价格，单位 USD/百万 token，默认 0.1。',
  ],
  outputPrice: [
    'Custom output USD/million tokens, default 1.',
    '自定义输出价格，单位 USD/百万 token，默认 1。',
  ],
  utilization: [
    'Utilization percent from 0 through 100, default 60.',
    '利用率百分比，范围 0 至 100，默认 60。',
  ],
  labCut: [
    'Model license/revenue-share percentage, 0 through 100; model-specific default.',
    '模型许可或收入分成百分比，范围 0 至 100，默认值随模型变化。',
  ],
  powerBasis: [
    'provisioned (default, All in Provisioned), modeled (All in Measured) or compare. For GW-year estimates, modeled filters source points to valid system-power inputs before building the curve at the same target, without extrapolation or historical substitution. compare uses identical valid-curve throughput for paired budgets; when no valid curve reaches the target, it retains the original provisioned estimate. provisioned-only keeps the original performance curve. All in Measured adds modeled components and PUE to measured inputs; it is not measured wall power. NVL72 rows need validated GPU telemetry; each compute tray takes an equal share of a modeled liquid-cooled rack, with measured Grace-socket power when the row has complete validated socket telemetry (CPU-rail-only and module-sensor readings are not accepted) and modeled Grace power otherwise. Both interpolation knots must share a power basis. powerSource records topology (chassis or nvl72-tray), cpu (measured or modeled), PUE and the pinned power-model revision. powerLabel marks paired estimates and full-chassis extrapolation; skipped reasons preserve missing coverage.',
    'provisioned（默认，整体预配功耗）、modeled（整体实测功耗）或 compare。按 GW 年估算时，modeled 先筛选满足系统功耗要求的数据点，再在同一目标值上构建曲线，不外推，也不借用历史数据。compare 的两种功耗方案使用同一条有效曲线的吞吐量；没有有效曲线覆盖目标时，保留原曲线的预配估算。provisioned 单独使用时仍沿用原性能曲线。整体实测功耗在实测输入上叠加组件估算和 PUE，并非墙上电表读数。NVL72 需要通过验证的 GPU 遥测，每个计算 tray 平均分摊建模液冷机架的功耗；带有完整且通过验证的 Grace socket 遥测时使用实测 Grace 功耗（不接受仅有 CPU rail 或模块传感器的读数），否则使用 Grace 功耗估算值。插值的两个数据点须采用相同功耗口径。powerSource 记录拓扑（chassis 或 nvl72-tray）、cpu（measured 或 modeled）、PUE 和固定的功耗模型版本；powerLabel 标明配对估算和整机外推，skipped 保留覆盖缺失原因。',
  ],
  power: [
    'Comma-separated certified and/or legacy power tiers. Omit for all tiers.',
    '以逗号分隔的 certified、legacy 功率数据等级。省略时选择全部等级。',
  ],
  topologies: [
    'Comma-separated exact topology keys from the Dashboard topology selector or view point topologyKey. Filters allocation and parallelism without filtering concurrency; omitted means all. Preserve the keys verbatim. Unknown keys return no matching points.',
    '逗号分隔的精确拓扑键，取自仪表板拓扑选择器或数据点的 topologyKey。按 GPU 分配和并行配置筛选，保留全部已测并发；省略时不限制拓扑。原样使用这些键，未知键不会匹配数据点。',
  ],
  allPoints: [
    'Boolean, default false. Include points clipped by dashboard limits; optimal and best still apply independently.',
    '布尔值，默认为 false。包括被图表范围裁剪的数据点；optimal 和 best 仍独立生效。',
  ],
  extendToDate: [
    'Synthetic history-line end date, YYYY-MM-DD; defaults to current UTC date, matching the dashboard.',
    '历史曲线补齐至此日期，格式为 YYYY-MM-DD；默认当前 UTC 日期，与仪表板一致。',
  ],
  asOf: [
    'Reference date YYYY-MM-DD for reproducible rolling reliability or image-age calculations.',
    '用于复现滚动可靠性或镜像日期差计算的参考日期 YYYY-MM-DD。',
  ],
  includeHistory: [
    'true or false (default). Include 90 daily UTC image-age points ending on asOf, with nearest-rank p90AgeDays and configurationCount. Covers the same configurations as ageSummary (current filtered rows dated on or before asOf), so the last point equals ageSummary. Each configuration replays its successful image-bearing submissions up to its current row date, with an older seed before the window. Missing p90 is null; no future observations are backfilled. All image filters apply. This is submission age, not container build age.',
    'true 或 false（默认）。返回截至 asOf 的 90 个 UTC 日期点，包含最近秩法计算的 p90AgeDays 和 configurationCount。统计的配置与 ageSummary 相同，即当前筛选结果中日期不晚于 asOf 的行，因此最后一个点与 ageSummary 一致。每个配置的历史由其带镜像的成功提交重建，截至当前行的日期，并保留窗口开始前的最近一次记录。无数据时 p90 为 null，不用未来记录向前回填。所有镜像筛选条件均适用。此指标是提交年龄，不是镜像构建年龄。',
  ],
  runs: [
    'Ordered comma-separated run IDs, at most eight. Omit for newest measured run; empty value selects none.',
    '按顺序排列的运行 ID，以逗号分隔，最多八个。省略时选择最新有实测数据的运行；空值表示不选。',
  ],
  version: [
    'CollectiveX dataset schema version; default 1.',
    'CollectiveX 数据集 schema 版本，默认 1。',
  ],
  suite: ['Run-list filter: all, ep or swap.', '运行列表筛选：all、ep 或 swap。'],
  epSize: [
    'EP size, default 8 when available, otherwise the first available size.',
    'EP 大小，有 8 时默认选 8，否则选首个可用值。',
  ],
  phase: [
    'CollectiveX phase, default decode; video phase: measurement, startup or warmup.',
    'CollectiveX 阶段，默认 decode；视频阶段为 measurement、startup 或 warmup。',
  ],
  modes: [
    'Comma-separated EP mode keys, default every available mode.',
    '以逗号分隔的 EP 模式键，默认选择全部可用模式。',
  ],
  precision: [
    'Precision key; CollectiveX defaults to fp8 if available. The image view trims whitespace, ignores case and defaults to all.',
    '精度键；CollectiveX 有 fp8 时默认使用 fp8。镜像视图去除首尾空白、不区分大小写，默认 all。',
  ],
  operation: [
    'EP operation: pair_period (default when the run carries it, else roundtrip; the chained steady-state period), roundtrip (fresh entry), dispatch or combine.',
    'EP 操作：pair_period（运行包含该指标时为默认，否则为 roundtrip；连续成对的稳态周期）、roundtrip（单次）、dispatch 或 combine。',
  ],
  yAxis: [
    'CollectiveX: latency, tokens-per-second, activation-rate or payload-rate. Video: dollar, clipsGpu, secondsGpu, clipsAllocatedGpu, secondsAllocatedGpu or energy.',
    'CollectiveX 支持 latency、tokens-per-second、activation-rate、payload-rate；视频支持 dollar、clipsGpu、secondsGpu、clipsAllocatedGpu、secondsAllocatedGpu、energy。',
  ],
  activeSeries: [
    'Comma-separated run-namespaced EP series IDs. Omit for all.',
    '以逗号分隔、带运行命名空间的 EP 曲线 ID。省略时选择全部。',
  ],
  swapSeries: [
    'Comma-separated swap series IDs. Omit for all.',
    '以逗号分隔的 swap 曲线 ID。省略时选择全部。',
  ],
  swapDirection: ['h2d (default), d2h or d2d.', 'h2d（默认）、d2h 或 d2d。'],
  swapLayout: ['contiguous (default) or random.', 'contiguous（默认）或 random。'],
  swapMetric: ['bandwidth (default) or latency.', 'bandwidth（默认）或 latency。'],
  swapPercentile: ['p50 (default), p90, p95 or p99.', 'p50（默认）、p90、p95 或 p99。'],
  swapView: [
    'best (default), range or series. best and range return swap.ranges: one entry per run and SKU with, at each block size, the lowest, median and highest value across block counts and every block count in members, best first (highest bandwidth, lowest latency). The best view plots members[0]; the range view plots the band and median. series returns an empty swap.ranges.',
    'best（默认）、range 或 series。best 和 range 返回 swap.ranges：按运行和 SKU 各一项，包含每个块大小下各块数量的最低值、中位数和最高值，并在 members 中按最佳优先（带宽最高、延迟最低）列出各块数量。best 视图绘制 members[0]，range 视图绘制色带与中位数；series 返回空的 swap.ranges。',
  ],
  backend: ['Backend filter; omit for all.', '后端筛选；省略时选择全部。'],
  sku: ['CollectiveX chip SKU filter; default all.', 'CollectiveX 芯片 SKU 筛选，默认 all。'],
  page: [
    'Video one-based CI discovery page (view=discovery). The video overview reads the first five published history pages plus the latest source of every older deployment.',
    '视频 CI 发现页码从 1 开始（view=discovery）。视频 overview 读取前五页已发布历史，并补充更早部署各自的最新来源。',
  ],
  metric: [
    'View-specific metric key. GPU metrics: power, temperature, clocks, utilization or available AMD metrics.',
    '各视图对应的指标键。GPU 指标支持功耗、温度、时钟、利用率及可用 AMD 指标。',
  ],
  artifact: [
    'GPU metric artifact name, or <artifact>/<file> for multi-file artifacts, as returned in artifacts[]. For video, a numeric artifact ID paired with run.',
    'GPU 指标使用 artifacts[] 返回的产物名称；一个产物含多个文件时，格式为 <artifact>/<file>。视频使用数字产物 ID，需配合 run。',
  ],
  chartView: [
    'chart (default) or correlation. Both return unsampled source rows.',
    'chart（默认）或 correlation，两者均返回未降采样来源行。',
  ],
  corrXMetric: [
    'Correlation x-axis GPU metric, default power.',
    '相关性图 x 轴 GPU 指标，默认 power。',
  ],
  corrYMetric: [
    'Correlation y-axis GPU metric. Defaults to temperature when the artifact sampled it, otherwise to the first collected metric other than corrXMetric; without one the correlation is empty. An explicit metric is used even when unsampled, giving an empty correlation.',
    '相关性图 y 轴 GPU 指标。默认 temperature；若该产物未采集温度，则改用 corrXMetric 以外第一个已采集的指标，没有此类指标时相关性数据为空。显式指定的指标即使未采集也照常使用，此时相关性数据为空。',
  ],
  downsample: [
    'Boolean, default true; sets the renderer hint maxInteractivePoints to 2000, or null when false. Returned raw rows and statistics are never sampled.',
    '布尔值，默认 true；将渲染提示 maxInteractivePoints 设为 2000，false 时为 null。返回的原始行和统计量不降采样。',
  ],
  sort: [
    'Table sort column; submissions defaults to date, GPU statistics to gpuIndex.',
    '表格排序列；提交记录默认 date，GPU 统计默认 gpuIndex。',
  ],
  direction: [
    'asc or desc. Defaults: submissions desc, GPU statistics asc.',
    'asc 或 desc。提交记录默认 desc，GPU 统计默认 asc。',
  ],
  search: [
    'Case-insensitive submission search over chip, model, framework, precision, speculation and vendor.',
    '提交记录搜索，不区分大小写，覆盖芯片、模型、框架、精度、投机解码及厂商。',
  ],
  limit: [
    'Submission table row limit, default 100, maximum 10000.',
    '提交表格行数上限，默认 100，最大 10000。',
  ],
  offset: ['Submission table offset, default 0.', '提交表格偏移量，默认 0。'],
  mode: [
    'Submissions: weekly (default) or cumulative. Calculator modes use interactivity_to_throughput or throughput_to_interactivity.',
    '提交图支持 weekly（默认）、cumulative；计算器支持 interactivity_to_throughput、throughput_to_interactivity。',
  ],
  onChangeOnly: [
    'Boolean, default true. For weekly charts only, apply the dashboard on-change reporting cutoff.',
    '布尔值，默认 true。仅周图按仪表板规则应用按变更运行的统计起点。',
  ],
  lines: [
    'Submission chart lines, comma-separated from nvidia, amd, openai, google, huawei, unknown and total. Defaults to every vendor with submissions plus total, as in the UI.',
    '提交图曲线，以逗号分隔，可选 nvidia、amd、openai、google、huawei、unknown 和 total。默认与界面一致，包含所有有提交记录的厂商及 total。',
  ],
  hardware: [
    'Image-view hardware key; whitespace is trimmed and case ignored. Default all.',
    '镜像视图硬件键，去除首尾空白、不区分大小写，默认 all。',
  ],
  nodeType: [
    'Image deployment: all (default), single or disagg.',
    '镜像部署类型：all（默认）、single 或 disagg。',
  ],
  frameworks: [
    'Comma-separated framework-family keys; omitted selection includes all.',
    '以逗号分隔的框架系列键；省略时选择全部。',
  ],
  spec: [
    'Speculative decoding filter; the image view trims whitespace and ignores case for a single value, default all. Inference uses a comma-separated list.',
    '投机解码筛选；镜像视图使用单个值，去除首尾空白、不区分大小写，默认 all。推理视图使用逗号分隔列表。',
  ],
  run: [
    'Public video CI run ID; retains legacy run/artifact selection. Omit for the overview, or use view=discovery to list runs.',
    '公开视频 CI 运行 ID；保留原有运行/产物选择方式。省略时读取 overview；使用 view=discovery 列出运行。',
  ],
  compare: [
    'Video: up to eight comma-separated run:artifact pairs of already published evidence.',
    '视频：最多八组已发布证据的 run:artifact，以逗号分隔。',
  ],
  source: [
    'Published video source ID; defaults to first source.',
    '已发布视频来源 ID，默认首个来源。',
  ],
  cell: [
    'Serving cell ID. Unknown IDs fall back to the first cell, matching the UI; evidence.cell records the resolved choice.',
    'serving cell ID。未知 ID 与界面一致，回退到首个 cell；evidence.cell 记录解析后的选择。',
  ],
  slot: [
    'Media/fidelity slot ID. Unknown IDs fall back to the UI default; evidence.slot records the resolved choice.',
    '媒体或保真度 slot ID。未知 ID 回退到界面默认值；evidence.slot 记录解析后的选择。',
  ],
  gpuBasis: [
    'Video denominator: participating (default) or allocated GPUs.',
    '视频分母：participating（默认）或 allocated GPU。',
  ],
  workload: [
    'Exact workload-group key from video workloads. Comparisons never pool unequal workloads.',
    '视频 workloads 中的工作负载分组键。不同工作负载不合并比较。',
  ],
  xAxis: [
    'Video latency: p90 or median. Serving defaults to median only when p90 is unavailable.',
    '视频延迟：p90 或 median。serving 仅在 p90 不可用时默认 median。',
  ],
  selected: ['Selected video tradeoff point ID.', '选中的视频权衡图数据点 ID。'],
  costs: [
    'JSON object mapping video point IDs to {hourly,source,date} strings; hourly is nonnegative USD/deployment-hour.',
    'JSON 对象，将视频数据点 ID 映射为 {hourly,source,date} 字符串；hourly 为非负 USD/deployment-hour。',
  ],
  gpu: [
    'Accelerator key, e.g. "H100 SXM", "Huawei 950PR", "B200 SXM" or "Ascend 950PR_9579". core-memory-profiles and tpc-skyline default to "all"; other tests default to the first available device. "all" returns all devices; unavailable tests retain an empty gpus array for an explicitly selected device.',
    '加速器键，如 "H100 SXM"、"Huawei 950PR"、"B200 SXM" 或 "Ascend 950PR_9579"。core-memory-profiles 和 tpc-skyline 默认 "all"，其他测试默认首个可用设备。"all" 返回全部设备；显式选择设备时，没有数据的测试保留空 gpus 数组。',
  ],
  test: [
    'uBenchX test selector: mem-bw, sm-l2-distance, tpc-skyline, core-memory-profiles, or all (default). Determines which benchmark data is returned.',
    'uBenchX 测试选择：mem-bw、sm-l2-distance、tpc-skyline、core-memory-profiles 或 all（默认），决定返回哪种基准测试数据。',
  ],
  view: [
    'Video overview (default without run/artifact: chart, results table, deployment detail; r_* selectors), or legacy discovery/results/tradeoff. run/artifact defaults to results. Selector families cannot be mixed.',
    '视频 overview（未指定 run/artifact 时默认；图表、结果表格和部署详情，使用 r_* 参数），或原有 discovery/results/tradeoff。指定 run/artifact 时默认 results。不同视图的参数不能混用。',
  ],
  r_model: [
    'Exact model identifier; omitted selects the best-covered eligible workload.',
    '完整模型标识；未指定时选择硬件覆盖最多的合格工作负载。',
  ],
  r_workload: [
    "Model slug from options.workloads[].slug, such as minimax-h3: that model's best-covered workload under any filter. A workload without a slug uses its compact key from options.workloads. Either resolves to the complete canonical workloadKey internally. Any source point ID of the same workload also resolves, so shared links survive later publications. One shared 20-scheduled-clip C1 spec with at least 10 valid samples per hardware.",
    'options.workloads[].slug 中的模型 slug（如 minimax-h3），无论筛选条件如何，都指向该模型硬件覆盖最多的工作负载。没有 slug 的工作负载使用 options.workloads 中的短 key。两者都在内部解析为完整 canonical workloadKey。同一工作负载任一数据点的 ID 也能解析，因此之后有新结果发布时，已分享的链接仍然有效。所有硬件共用计划 20 条视频的 C1 spec，每种硬件至少 10 个有效样本。',
  ],
  r_resolution: [
    'Exact width×height from the sealed plan, such as 1344×768.',
    '封印计划中的完整宽×高，例如 1344×768。',
  ],
  r_duration: [
    'Positive requested clip duration from the plan, in seconds: duration_seconds, or frame_count ÷ fps for plans that request frames; not decoded output duration. A value that is not a positive number returns 400.',
    '计划中的请求视频时长，单位秒，必须为正数：取 duration_seconds，按帧数请求的计划取 frame_count ÷ fps；不是解码输出时长。取值不是正数时返回 400。',
  ],
  r_mode: [
    'Explicit generation mode; unknown modes are never inferred from model names.',
    '明确记录的生成模式；不从模型名称推断缺失模式。',
  ],
  r_steps: [
    'Recorded denoising step count. A value that is not a positive number returns 400.',
    '记录的去噪步数。取值不是正数时返回 400。',
  ],
  r_gpus: [
    'Deprecated overview control, accepted but ignored. All GPU counts are included; params.gpuCount is null.',
    '已弃用的概览控件参数，仍可传入但会被忽略。始终包含全部 GPU 数量，params.gpuCount 返回 null。',
  ],
  r_engine: [
    'Recorded engine name, such as sglang or vllm-omni, separate from runtime revision. Limits cells, runs and chip configs to that engine; it never changes which workload is selected.',
    '记录的引擎名称（如 sglang 或 vllm-omni），与 runtime revision 分开。将数据点、运行和芯片配置限定为该引擎，不会改变所选的工作负载。',
  ],
  r_prec: [
    'Comma-separated weight precisions, such as bf16 or bf16,fp8, matching the inference view’s precisions and the AgentX i_prec selector. Omitted, it resolves to bf16, the Diffusers reference’s precision, plus any precision of the unofficialrun cells. An unknown value returns 400 with the allowed precisions; when no picked precision has cells, the first available one is used. Narrows cells, runs, chip configs and the workload mix, never which workload is selected. params.precisions returns the resolved list and options.precisions the selected workload’s precisions. Each precision is its own deployment and chart line; Best ranks an engine on its points in every shown precision.',
    '以逗号分隔的权重精度，如 bf16 或 bf16,fp8，与 inference 视图的 precisions 及 AgentX 的 i_prec 选择器一致。省略时解析为 bf16（Diffusers 参考视频的精度），再加上 unofficialrun 数据点的精度。未知取值返回 400，并列出可用的精度；所选精度都没有数据点时使用第一个可用精度。只筛选数据点、运行、芯片配置和工作负载构成，不会改变所选的工作负载。params.precisions 返回解析后的列表，options.precisions 返回所选工作负载已有的精度。每种精度都是独立的部署和图表曲线；「最优」按引擎在所有已显示精度下的数据点评选。',
  ],
  r_compare: [
    'Retired engine comparison, accepted but ignored. Each hardware plots the lossless series with the largest Pareto frontier area, or the r_engine series.',
    '已停用的引擎对比参数，仍可传入但会被忽略。每种硬件只绘制 Pareto 前沿面积最大的无损曲线，或 r_engine 指定引擎的曲线。',
  ],
  r_lossy: [
    'Lossy optimizations: 1 adds to series the lines whose declared optimizations skip or approximate computation, such as cross-step caching or sparse attention, and the lossless line each is compared with (twin=true) where that line is not already Best. A lossy series never competes for a hardware’s Best series, and cells carry lossy cells either way. 0 or omitted leaves these lines out; any other value returns 400.',
    '有损优化：为 1 时，series 还会返回有损优化的曲线（其声明的优化项会跳过或近似部分计算，例如跨步 cache 或稀疏注意力），以及与每条有损曲线对照的无损曲线（twin=true；该曲线已是「最优」时不重复列出）。有损曲线不参与每种硬件「最优」曲线的评选；无论取值如何，cells 都包含有损数据点。为 0 或省略时不返回这些曲线；其他取值返回 400。',
  ],
  r_date: [
    'As-of execution date, YYYY-MM-DD; never publication date. Each official deployment shows its latest run measured on or before this date; named-run overlays are not filtered. runs lists every official run of the workload and run names the selected one. A value that is not a YYYY-MM-DD calendar date returns 400.',
    '截至该执行日期查看结果，格式 YYYY-MM-DD；不以发布日期替代。每个正式部署显示其在该日期或之前测得的最新运行；指定运行叠加不受此筛选。runs 列出该工作负载的全部正式运行，run 为当前选中的运行。取值不是有效的 YYYY-MM-DD 日期时返回 400。',
  ],
  r_run: [
    'GitHub Actions run ID on the r_date day to view as of; default is that day’s last run, and an ID that is not one of that day’s runs resolves to it too. A value that is not a positive integer returns 400.',
    'r_date 当天要查看截至哪一次运行的 GitHub Actions 运行 ID；默认为当天最后一次运行，不属于当天运行的 ID 也解析为该运行。取值不是正整数时返回 400。',
  ],
  r_configs: [
    'Comma-separated chip configs (hardware:runtime:GPUs:tp:ulysses keys from chipConfigs, at most 4) whose official runs history returns for the Compare history chart. A key the selected workload does not offer, such as one written before engines were part of the key, is ignored and left out of state.configs. While state.configs is not empty, series holds one line per chip config, its runs in measurement order, in place of the deployment lines.',
    '以逗号分隔的芯片配置（chipConfigs 中的 hardware:runtime:GPU 数:tp:ulysses 键，最多 4 个）；history 返回这些配置的正式运行，用于对比历史趋势图。所选工作负载不提供的键（例如引擎加入键之前生成的旧键）会被忽略，也不出现在 state.configs 中。state.configs 非空时，series 不再返回部署曲线，改为每个芯片配置一条曲线，各次运行按测量时间先后排列。',
  ],
  r_from: [
    'Earliest execution date, YYYY-MM-DD, of the runs history returns; default unbounded. A value that is not a YYYY-MM-DD calendar date returns 400.',
    'history 返回的运行的最早执行日期，格式 YYYY-MM-DD；默认不限。取值不是有效的 YYYY-MM-DD 日期时返回 400。',
  ],
  r_to: [
    'Latest execution date, YYYY-MM-DD, of the runs history returns; default unbounded. A value that is not a YYYY-MM-DD calendar date returns 400.',
    'history 返回的运行的最晚执行日期，格式 YYYY-MM-DD；默认不限。取值不是有效的 YYYY-MM-DD 日期时返回 400。',
  ],
  r_hidden: [
    'Comma-separated hardware keys hidden from the overview chart, table, deployment detail and clips.',
    '以逗号分隔的隐藏硬件键，作用于概览图表、表格、部署详情和视频。',
  ],
  r_deadline: [
    'Delivery deadline seconds, default 120; a value that is not a positive number returns 400. Attainment divides on-time valid clips by valid clips; goodput divides by measured wall time.',
    '交付 deadline，单位秒，默认 120；取值不是正数时返回 400。达标率为按时交付的有效视频占比；goodput 为按时交付的有效视频数除以测量窗口时长。',
  ],
  r_tier: [
    'Hardware registry TCO tier h (owning, default) or r (renting); any other value returns 400. Both GPU cost bases are returned.',
    '硬件注册表 TCO 档位 h（自有，默认）或 r（租赁），其他取值返回 400。同时返回两种 GPU 成本口径。',
  ],
  r_api: [
    'Retired profit-estimator input, accepted but ignored.',
    '已移除的利润估算器参数，仍可传入但会被忽略。',
  ],
  r_price_t2v: [
    'Retired profit-estimator input, accepted but ignored.',
    '已移除的利润估算器参数，仍可传入但会被忽略。',
  ],
  r_price_i2v: [
    'Retired profit-estimator input, accepted but ignored.',
    '已移除的利润估算器参数，仍可传入但会被忽略。',
  ],
  r_price_r2v: [
    'Retired profit-estimator input, accepted but ignored.',
    '已移除的利润估算器参数，仍可传入但会被忽略。',
  ],
  r_utilization: [
    'Retired profit-estimator input, accepted but ignored.',
    '已移除的利润估算器参数，仍可传入但会被忽略。',
  ],
  r_x: [
    'Chart x metric: p50, the median latency per clip (default), or gpus, the participating GPUs per deployment. Sets series[].points[].x. Both rank on median latency, but gpus leaves a deployment without a recorded GPU count out of the ranking, which can change a hardware’s Best series and the clips in clipQuality. With r_configs the chart plots median latency whichever is requested; params.xMetric returns the plotted metric. cells are unchanged. Any other value returns 400, except the retired p90, which reads as the default.',
    '图表 X 轴指标：p50（单条视频中位延迟，默认）或 gpus（每个部署参与计算的 GPU 数），决定 series[].points[].x。两者都按中位延迟排名，但选择 gpus 时未记录 GPU 数的部署不参与排名，因此可能改变某种硬件的「最优」曲线及 clipQuality 中的视频。指定 r_configs 时，无论请求哪个指标，图表都绘制中位延迟；params.xMetric 返回实际绘制的指标。cells 不受影响。其他取值返回 400；已停用的 p90 除外，按默认值处理。',
  ],
  r_y: [
    'Chart y metric: videoSecondsPerDollar (default), videosPerGpuHour or kjPerClip. Sets series[].points[].y and each series’ frontier, and so each hardware’s Best series and the clips in clipQuality. cells are unchanged. Any other value returns 400.',
    '图表 Y 轴指标：videoSecondsPerDollar（默认）、videosPerGpuHour 或 kjPerClip，决定 series[].points[].y 和每条曲线的前沿，进而决定每种硬件的「最优」曲线及 clipQuality 中的视频。cells 不受影响。其他取值返回 400。',
  ],
  r_basis: [
    'Deprecated overview control, accepted but ignored. The chart always uses participating GPUs; params.costBasis is participating. Both cost bases remain in the evidence and CSV.',
    '已弃用的概览控件参数，仍可传入但会被忽略。图表始终采用参与计算的 GPU 口径，params.costBasis 返回 participating。证据数据和 CSV 仍保留两种成本口径。',
  ],
  r_optimal: [
    'Optimal Only: 1 or omitted returns only each series’ frontier deployments in series[].points; 0 also returns the dominated ones, with optimal=false. series[].frontier and Best are the same either way. Any other value returns 400.',
    'Optimal Only：为 1 或省略时，series[].points 只返回每条曲线的前沿部署；为 0 时同时返回被支配的部署，并标记 optimal=false。两种情况下 series[].frontier 和「最优」曲线都相同。其他取值返回 400。',
  ],
  r_point: [
    'Open deployment detail as runId:pointId. Unknown or filtered-out keys show the overview. Presentation only.',
    '打开的部署详情，格式为 runId:pointId。未知或已被筛除的键回退到概览页。仅影响展示。',
  ],
  ...Object.fromEntries(
    STAGE_QUERY_PARAMS.map((name): [string, [string, string]] => [
      name,
      [
        'Page state of the /vgx clip stage: the shown prompt, the view, the subject, its pair, Swap and the open point sheet. Accepted so a /vgx URL is a valid query, then ignored: it selects no data and params does not return it.',
        '/vgx 对比区的页面状态：当前 prompt、视图、对比对象、配对视频、是否互换两侧，以及打开的数据点面板。可以传入，以便 /vgx 链接直接用作查询，但会被忽略：不筛选任何数据，params 中也不返回。',
      ],
    ]),
  ),
};

export function viewParameter(view: ReadonlyView, name: string): ApiParameter {
  const note: readonly [string, string] =
    view === 'video' && name === 'format'
      ? [
          'JSON by default. CSV is available only with view=overview and flattens its selected official and named cells with source identities, both GPU cost bases and units. p50_s is the median latency per clip the chart plots; client_p50_s is the client-ready latency P50 the run itself recorded. duration_s is the requested plan duration; video_seconds_per_s is validated decoded output seconds per wall second. Empty CSV cells represent missing values.',
          '默认返回 JSON。CSV 仅适用于 view=overview，按当前选择导出正式及指定运行的数据点，包含来源标识、两种 GPU 成本口径和单位。p50_s 为图表绘制的单条视频中位延迟，client_p50_s 为运行自身记录的 client-ready 延迟 P50。duration_s 为计划请求时长，video_seconds_per_s 为每测量秒生成的有效解码视频秒数。CSV 空单元格表示数据缺失。',
        ]
      : view === 'video' && (name === 'unofficialrun' || name === 'unofficialruns')
        ? [
            'Single run ID (unofficialrun or canonical unofficialruns alias; multiple IDs and both aliases together return 400) for separate overview overlayCells and overlayDeploymentCells. A stored run keeps its actual approval. A run absent from the five History pages is read live from the JSON documents of its public native h3-results artifacts and is always unapproved, with publishedAt null and no media. The selected run is excluded from official cells. Unknown, unreadable or ineligible runs return no overlay. No storage or publication is triggered.',
            '单个运行 ID，可用 unofficialrun 或分享链接的 unofficialruns 别名；多个 ID 或同时使用两个别名返回 400。所选运行只放入 overview 中独立的 overlayCells 和 overlayDeploymentCells，并从正式结果中排除。已存储的运行保留实际批准状态；不在前五页 History 中的运行，会从其公开的原生 h3-results 产物实时读取 JSON 文档，始终视为未批准，publishedAt 为 null，且不附带媒体。未知、无法读取或未达准入要求的运行不返回叠加结果。该参数不会触发存储或发布。',
          ]
        : view === 'current-inferencex-image' && name === 'scenario'
          ? ([
              'Image scenario. Defaults to agentic-traces (Agentic), falling back to the first available active scenario for the selected model.',
              '镜像场景。默认为 agentic-traces（Agentic）；所选模型无此场景时，回退到其首个有效场景。',
            ] as const)
          : (view === 'profit-estimator' || view === 'profit-estimator-per-gigawatt') &&
              name === 'model'
            ? ([
                `${MODEL_PARAM_FORMS.en} The dashboards offer agentic-trace models with usable benchmark curves and token pricing; this API also accepts other known models, which may return no estimated rows. Check /api/v1/availability for agentic_traces data.`,
                `${MODEL_PARAM_FORMS.zh}仪表板提供具有可用 AgentX 测试曲线和 token 定价的模型；本 API 也接受其他已知模型，但可能返回空的估算结果。可通过 /api/v1/availability 查询 agentic_traces 数据。`,
              ] as const)
            : (PARAMETER_NOTES[name] ?? [
                `${name} selector for ${view}; resolved value is returned in params.`,
                `${view} 的 ${name} 选择项；解析后的值在 params 中返回。`,
              ]);
  return {
    name,
    location: 'query',
    required:
      (name === 'model' &&
        !['current-inferencex-image', 'overview', 'rankings', 'compare'].includes(view)) ||
      (view === 'gpu-metrics' && name === 'runId'),
    type: 'string',
    schema:
      view === 'video' && name === 'format'
        ? { type: 'string', enum: ['json', 'csv'], default: 'json' }
        : { type: 'string' },
    description: text(...note),
    example: name === 'model' ? 'DeepSeek-V4-Pro' : name === 'runId' ? '123' : '',
  };
}

const NEW_VIEWS = {
  'first-token': ['First-token winners', '首 token 达标配置', { data: object }],
  'cache-reuse': [
    'Cache-reuse curves',
    '缓存复用曲线',
    {
      configurations: object,
      data: {
        type: ['object', 'null'],
        additionalProperties: true,
        properties: {
          recipe: { type: ['string', 'null'] },
          recipes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string' },
                label: { type: 'string' },
                rows: { type: 'integer' },
                tiered: { type: 'integer' },
              },
              required: ['key', 'label', 'rows', 'tiered'],
            },
          },
        },
      },
    },
  ],
  'profit-estimator': [
    'Profit per chip-hour',
    '每芯片小时利润',
    { pricing: object, data: object, overlays: object, comparisons: objects },
  ],
  'profit-estimator-per-gigawatt': [
    'Profit per gigawatt-year',
    '每吉瓦年利润',
    { pricing: object, data: object, overlays: object, comparisons: objects },
  ],
  collectivex: [
    'CollectiveX EP and swap views',
    'CollectiveX EP 与 swap 视图',
    {
      runs: objects,
      ep: object,
      swap: object,
      options: object,
      knownSupport: object,
      knownSupportFootnotes: object,
    },
  ],
  submissions: [
    'Submission table and weekly volume',
    '提交表格与每周数量',
    { rows: objects, stats: object, series: objects },
  ],
  'current-inferencex-image': [
    'Current serving images',
    '当前推理镜像',
    {
      rows: objects,
      options: object,
      releases: object,
      ageSummary: imageAgePoint,
      ageHistory: { type: 'array', items: imageAgePoint },
      ageMethodology: object,
    },
  ],
  'gpu-metrics': [
    'GPU telemetry and full-record statistics',
    'GPU 遥测与全记录统计',
    {
      runInfo: object,
      artifacts: strings,
      coverage: {
        type: ['object', 'null'],
        properties: {
          status: { type: 'string', enum: ['complete', 'partial', 'unknown'] },
          missingArtifacts: strings,
        },
        required: ['status', 'missingArtifacts'],
        additionalProperties: false,
      },
      rows: objects,
      stats: {
        ...objects,
        description:
          'Per-GPU statistics for the selected file/host series, including startup and warmup. For stored runs they are computed on each read from the stored samples: a missing reading stays missing, and a series whose stored samples do not match its recorded sample count returns no statistics. Count is the finite-reading count after first-wins timestamp/GPU deduplication. Mean is sample-weighted, P50/P95/P99 use linear interpolation at p*(N-1), and standard deviation divides by N. Values use the selected metric unit; rows carry no metric field, since params.metric identifies it. GPU visibility and chart downsampling do not change this population. These are not serving-window power or J/token.',
      },
      rendering: object,
    },
  ],
  video: [
    'VideoGenX results overview and published run evidence',
    'VideoGenX 结果概览与已发布运行证据',
    {
      cells: objects,
      deploymentCells: objects,
      workloadMix: objects,
      overlayCells: objects,
      overlayDeploymentCells: objects,
      series: videoSeries,
      clipQuality,
      options: object,
      state: object,
      workloadKey: { type: ['string', 'null'] },
      runs: {
        ...objects,
        description:
          'Official runs of the selected workload in measurement order, each { id, date } with the GitHub Actions run ID and execution date.',
        'x-description-zh':
          '所选工作负载的正式运行，按测量时间排序；每项为 { id, date }，即 GitHub Actions 运行 ID 和执行日期。',
      },
      run: {
        type: ['object', 'null'],
        description:
          'The run the official cells are shown as of (r_date and r_run); null when no official run matches.',
        'x-description-zh':
          '正式结果所截至的运行（由 r_date 和 r_run 决定）；没有匹配的正式运行时为 null。',
      },
      chipConfigs: {
        ...objects,
        description:
          'Every official deployment (hardware, runtime, GPUs and TP × Ulysses split) of the selected workload as { key, point }, the r_configs choices.',
        'x-description-zh':
          '所选工作负载的全部正式部署（硬件、runtime、GPU 数及 TP × Ulysses 并行配置），每项为 { key, point }，即 r_configs 的可选项。',
      },
      history: {
        ...objects,
        description:
          "Cells for every official run of the r_configs chip configs within r_from and r_to, each run contributing its newest publication of each deployment, plus the named overlay run's cells for those configs; empty when r_configs names no offered chip config.",
        'x-description-zh':
          'r_configs 所选芯片配置在 r_from 至 r_to 期间每次正式运行的结果（每次运行中的每个部署取最新发布的结果），以及指定叠加运行中这些配置的结果；r_configs 中没有可选的芯片配置时为空数组。',
      },
      excludedCount: { type: 'integer', minimum: 0 },
      sampleFloor: { type: 'integer', const: 10 },
      scheduledClips: { type: 'integer', const: 20 },
      roster: {
        ...strings,
        description:
          'Hardware keys the legend lists, in display order. MI355X is always listed, even before its first matched run. Every other hardware, such as GB200, B300, B200, H200, H100 or A100, joins once it has a qualified approved cell, or a qualified cell of the named run, in any workload.',
        'x-description-zh':
          '图例中列出的硬件键，按显示顺序排列。MI355X 始终列出，即使尚无匹配的运行；其他硬件（如 GB200、B300、B200、H200、H100 或 A100）只有在任一工作负载下有符合门槛的已批准数据点，或有指定运行中符合门槛的数据点时才加入。',
      },
      coverage: {
        type: 'object',
        properties: {
          pagesRead: { type: 'integer', minimum: 1, maximum: VIDEO_HISTORY_MAX_PAGES },
          maxPages: { type: 'integer', enum: [VIDEO_HISTORY_MAX_PAGES] },
          nextPage: { type: ['integer', 'null'] },
          truncated: { type: 'boolean' },
        },
        required: ['pagesRead', 'maxPages', 'nextPage', 'truncated'],
      },
      sources: objects,
      points: objects,
      curves: object,
      evidence: { type: ['object', 'null'], additionalProperties: true },
      discovery: object,
    },
  ],
  ubenchx: [
    'uBenchX microbenchmarks with per-device protocols and bandwidth references (mem-bw, sm-l2-distance, tpc-skyline, and core-memory-profiles)',
    'uBenchX 微基准测试及各设备的测试协议和带宽参考值（mem-bw、sm-l2-distance、tpc-skyline 和 core-memory-profiles）',
    {
      gpus: objects,
      tests: strings,
      memBw: object,
      smL2Distance: object,
      tpcSkyline: object,
      skuConfigurations: objects,
      coreMemoryProfiles: object,
    },
  ],
} as const;

const RESULTS_OVERVIEW_NOTES = {
  en: 'view=overview shares resultProjection with the /vgx results UI, admits one canonical 20-clip C1 workload with ten valid samples per hardware, and returns measured metrics plus separately labelled participating/allocated cost. series holds the lines the chart draws for the resolved selection, computed by the function the page calls: each names its hardware, runtime and precision, says whether it is its hardware’s Best pick, and lists its points with their x and y values and frontier membership. cells keep every engine’s cells, so series, not cells, shows which engine the chart draws. A selector value the API cannot read returns 400: an r_prec, r_tier, r_x, r_y, r_lossy or r_optimal value outside its allowed list, which the error returns, an r_duration, r_steps or r_deadline that is not a positive number, an r_run that is not a positive integer, or an r_date, r_from or r_to that is not a YYYY-MM-DD calendar date. The clip stage keys a /vgx URL carries (r_prompt, r_view, r_clip, r_vs, r_swap and r_sheet) are accepted and ignored. Deployment cells are keyed by hardware, runtime (serving engine plus the optimizations its run configuration declared), weight precision, participating GPUs, TP × Ulysses split and concurrency, so cells of two engines, of one engine with and without an optimization, or of one engine in two precisions never replace each other. metadata.precision is the precision the cell’s InferenceX aggregate records; runs recorded before the field read bf16. metadata.optimizations lists the declared optimization keys; runs recorded before the field existed list none. Missing allocation remains null. point.videoSecondsPerHour carries validated decoded output seconds per measurement wall hour from valid measured requests, excluding warmup. Video-second throughput and both per-video-second cost bases use this output rate. Missing valid output durations or older History without this optional field leave these metrics null; requested durationSeconds remains workload/filter metadata and is never a fallback. Default points require publication approval. unofficialrun selects only the exact run into overlayCells (selected GPU count) and overlayDeploymentCells (all matching GPU counts), excluding it from official cells, deployments and workload mix. A stored run keeps its actual approval; a run absent from History is read live from its public h3-results artifact documents, unapproved and without media; its clips still carry PSNR and unscored reasons from a trusted h3-quality artifact of the same run attempt. Approved cohorts retain default preference; named-only workloads require explicit selection or no matching approved cohort. Clearing never promotes unapproved evidence. Dismissal retains a workload selector only if it remains in the approved choices. The overview returns JSON by default; format=csv returns selected official and named cells with source identities, units and both GPU cost bases as a private no-store download. The CSV lists every selected cell, whether or not the chart draws it. p50_s is the median latency per clip the chart plots; client_p50_s is the client-ready latency P50 the run itself recorded and can differ from it. duration_s is the requested plan duration; video_seconds_per_s beside clips_per_s is validated decoded output seconds per wall second. Missing values are empty CSV cells. Missing quality, stage timing, memory and startup evidence stays null. Play/pause, scrub, difference rendering, theme and expand controls are presentation-only; media uses the published-only read path. ',
  zh: 'view=overview 与 /vgx 结果页共用 resultProjection，只准入同一份计划 20 条视频的 C1 工作负载，各硬件统一至少 10 个有效样本。响应包含实测指标及分别标注的参与/已分配 GPU 成本；分配证据缺失时保留 null。series 返回图表按解析后的筛选条件绘制的曲线，与页面调用同一个函数计算：每条曲线给出硬件、runtime 和精度，标明是否为该硬件的「最优」曲线，并列出各数据点的 x、y 值及是否位于前沿。cells 保留所有引擎的数据点，因此图表绘制哪个引擎应以 series 为准，而不是 cells。API 无法读取的参数取值返回 400：r_prec、r_tier、r_x、r_y、r_lossy 或 r_optimal 的取值不在允许列表内（错误响应会列出允许的取值），r_duration、r_steps 或 r_deadline 不是正数，r_run 不是正整数，或 r_date、r_from、r_to 不是有效的 YYYY-MM-DD 日期。/vgx 链接中对比区的参数（r_prompt、r_view、r_clip、r_vs、r_swap 和 r_sheet）可以传入，但会被忽略。部署数据点按硬件、runtime（引擎加上运行配置声明的优化项）、权重精度、参与计算的 GPU 数、TP × Ulysses 并行配置和并发数区分，不同引擎、同一引擎开与不开某项优化、或同一引擎的两种精度的数据点互不覆盖。metadata.precision 为该数据点 InferenceX aggregate 记录的精度；该字段出现之前记录的运行按 bf16 处理。metadata.optimizations 列出声明的优化项 key；该字段出现之前记录的运行为空列表。point.videoSecondsPerHour 表示有效测量请求每小时生成的实际解码视频秒数，排除 warmup；视频秒吞吐量和两种 GPU 口径的每视频秒成本共用此输出速率。有效输出时长不完整或旧 History 缺少此可选字段时，这些指标均为 null；durationSeconds 保留计划请求时长，仅用于工作负载身份与筛选，不作替代。默认数据点须有发布批准。unofficialrun 只把指定运行放入 overlayCells（所选 GPU 数）和 overlayDeploymentCells（所有匹配的 GPU 数），并将其排除在正式结果、部署和工作负载构成之外。已存储的运行保留实际批准状态；不在 History 中的运行从其公开的 h3-results 产物实时读取文档，视为未批准，且不附带媒体；其视频仍会附上同一运行尝试的可信 h3-quality 产物中的 PSNR 与未评分原因。默认优先选择有已批准结果的工作负载；仅由指定运行提供的工作负载须明确选择，或在没有匹配的已批准结果时作为回退。清除叠加运行后也不会把未批准数据转为正式结果。移除时，工作负载选择仅在已批准选项中仍然有效时保留。overview 默认返回 JSON；format=csv 导出当前筛选的正式及指定运行数据点，包含来源标识、单位和两种 GPU 成本口径。CSV 列出所选的全部数据点，无论图表是否绘制。p50_s 为图表绘制的单条视频中位延迟；client_p50_s 为运行自身记录的 client-ready 延迟 P50，两者可能不同。duration_s 保留计划请求时长；紧邻 clips_per_s 的 video_seconds_per_s 为每测量秒生成的有效解码视频秒数。CSV 响应设置 Cache-Control: private, no-store；缺失值以空单元格表示。质量、阶段计时、内存和启动证据缺失时保留 null。播放、拖动、差异显示、主题和展开控件只影响展示；媒体使用只读已发布路径。',
};

export const operations: ApiOperation[] = Object.entries(NEW_VIEWS).map(
  ([key, [en, zh, fields]]) => {
    const view = key as keyof typeof NEW_VIEWS;
    return {
      id: `get-${view}-view`,
      group: 'views',
      method: 'GET',
      path: `/api/v1/views/${view}`,
      summary: text(en, zh),
      description: text(
        `${view === 'video' ? RESULTS_OVERVIEW_NOTES.en : ''}Read-only ${en.toLowerCase()} using the dashboard's source handlers and calculation helpers. Unknown and repeated query keys return 400. The response includes resolved params and preserves missing evidence. Renderer-only styling is not an API parameter.${view === 'ubenchx' ? ' tpc-skyline also returns skuConfigurations separately from measured NVIDIA gpus. gpu=all (default) or Huawei 950PR includes all nine supplied 950PR configurations; an exact Ascend 950PR_<suffix> selects one. Rows preserve Cube/Vector/AICPU counts, MHz clocks, GiB memory, MiB L2, virtualisationOptions and raw ddrRate values with unit=null. Source metadata links the supplied screenshot and marks vendorSourceVerified=false; these are not topology measurements. test=all includes the same array inside tpcSkyline, honoring explicit gpu filters. core-memory-profiles defaults to gpu=all and returns Ascend 950PR_9579 first, followed by B200 SXM; gpu selects either device. B200 retains orderedSms, smInfo, gpcBounds, matrix, stats and metadata, with unit=clock64 cycles and its own colorLimits. The legacy sm-l2-distance API remains available with its original shape. Ascend returns panels with actual coreIds, dieGroups, full matrices, raw SYS_CNT tick units and unique-pair within/between-group statistics; a missing pair class is null. Shared colorLimits and limitations preserve the interpretation. These are profile differences, not core-to-core latency or a floorplan. mem-bw includes Huawei rotating-pool FP16 graph results. timeMs is amortized per copy for metadata.protocol=rotating-pool-npu-graph. peakBandwidthSource documents the per-run normalization reference; optional rows retain observations, bandwidthP10Gbps, bandwidthP90Gbps, processBandwidthGbps, slots and combinedPoolBytes. Missing sizes are listed in metadata.missingSizesBytes. Huawei now covers 8 B through 16 GiB. metadata.smallMessageExtension identifies the separate CANN 9.2.1 run for 8 B–2 KiB, its 4096-byte slot stride, archive digest and cache qualification; the original run metadata applies from 4 KiB upward.' : ''}${
          view === 'video'
            ? ' view=overview is the default without run/artifact. Like the UI, it reads the first five history pages plus the latest source of every deployment older than them, and reports coverage/truncation of the history pages. A History read whose index or approval receipt could not be read returns 502 instead of presenting fewer cells as complete; a failed live read of an unstored unofficialrun returns the source status instead of omitting the overlay. run/artifact or explicit discovery/results/tradeoff preserve the legacy contract. Discovery includes standard run-sweep runs; these may have no video artifacts. Run artifact listings cover all GitHub pages and retain legacy and unique native matrix names. Allocated GPU counts require retained scheduler allocation evidence; native power device counts cannot substitute for it. Missing allocation and allocation-normalized metrics remain null. No date range, full-catalog completeness, power/quality qualification or causal bottleneck claim is implied. Local bundles and arbitrary URLs are excluded. HTTP responses remain private, no-store. Published History and media metadata are cached across instances under the video tag, without a GitHub read. Errors, History pages whose index or approval reads failed and missing media are not retained; publication, History backfill or ?scope=video expires that cache at once. Server page seeding and first-frame preloading are presentation-only and change no selectors, metrics or source membership.'
            : view === 'current-inferencex-image'
              ? " ageSummary is the nearest-rank p90 of current filtered row submission ages at asOf (future-dated rows excluded). includeHistory=true adds 90 daily ageHistory points reconstructed from the successful image-bearing submissions of those same configurations, so the last point equals ageSummary. Configurations absent from the current table, such as speculation or node-type variants replaced by a newer run, are excluded. Each displayed configuration has one vote; repeated submissions reset its age even if the image tag is unchanged. Neither metric measures container build age. A row is outdated when its tag version is below the base engine's latest vLLM or SGLang release. A nightly whose commit GitHub resolves is outdated only when that commit is an ancestor of the release. Other nightlies compare their build date with the release's publish date: the tag's date, else the build's earliest submission in the catalog. Other tags, and engines without a release stream, are not flagged."
              : view === 'gpu-metrics'
                ? ' Telemetry comes from one source per run: its stored DB series once the run is ingested, otherwise its GitHub artifacts. Stored coverage describes the entire run: complete means the recorded artifact/file inventory is present, partial means recorded telemetry is missing, and unknown means no complete inventory was retained; missingArtifacts names entirely missing artifacts and may be empty when only a file is incomplete. GitHub coverage is null (unassessed). Responses use private, no-store; an upstream database failure remains HTTP 503 rather than an empty dataset. File/host series retain separate identities. Raw rows and charts respect selected GPU indices. Statistics cover every chip of the selected file/host series, including startup and warmup, and are computed from its samples on each read; a stored series whose samples do not match its recorded sample count returns none. Mean is sample-weighted, P50/P95/P99 interpolate linearly at p*(N-1), and standard deviation divides by N. These statistics are not serving-window power or J/token. Line time remains relative to the first sample across all chips; missing metric readings are omitted rather than zero-filled. Correlations require both readings. This endpoint projects the raw GPU-metrics explorer, not the inference Power Timeline. Timeline role/window evidence comes from its existing series=power read plus benchmark power_audit. Timeline i_ptaxis, i_ptlines, i_ptwindow, i_ptfocus, i_ptutility and i_ptconc share fields control client rendering only and are not accepted here; they do not change raw telemetry or full-record statistics.'
                : ''
        }`,
        `${view === 'video' ? RESULTS_OVERVIEW_NOTES.zh : ''}只读${zh}，使用仪表板的数据读取和计算函数。未知或重复查询键返回 400；响应包含解析后的参数，保留缺失数据。仅影响样式的控件不作为 API 参数。${view === 'ubenchx' ? ' tpc-skyline 另外返回 skuConfigurations，与 NVIDIA 实测的 gpus 分开列出。gpu=all（默认）或 Huawei 950PR 时返回所提供的全部九种 950PR 配置；指定完整的 Ascend 950PR_<suffix> 时只返回该 SKU。每行保留 Cube/Vector/AICPU 数量、频率（MHz）、内存（GiB）、L2（MiB）、virtualisationOptions，以及原始 ddrRate 数值（unit=null）。来源元数据链接到所提供的截图，并标记 vendorSourceVerified=false；这些配置数据不是拓扑实测结果。test=all 时，tpcSkyline 中返回同一数组，并遵循显式指定的 gpu 筛选。 core-memory-profiles 默认 gpu=all，先返回 Ascend 950PR_9579，再返回 B200 SXM；gpu 可单独选择设备。B200 保留 orderedSms、smInfo、gpcBounds、matrix、stats 和 metadata，单位为 clock64 cycles，使用独立 colorLimits。旧版 sm-l2-distance API 仍可使用，响应结构不变。Ascend 返回各面板的实际 coreIds、dieGroups、完整矩阵、原始 SYS_CNT tick 单位及去重核心对的组内和组间统计；没有对应核心对时为 null。colorLimits 和 limitations 保留统一色标及解释限制。这些数据是访存特征差异，不是核心间通信延迟或物理布局图。 mem-bw 包含 Huawei FP16 轮转缓冲池图执行结果。metadata.protocol=rotating-pool-npu-graph 时，timeMs 为每次拷贝的摊销时间。peakBandwidthSource 说明该次测量采用的归一化参考值；行数据可保留 observations、bandwidthP10Gbps、bandwidthP90Gbps、processBandwidthGbps、slots 和 combinedPoolBytes。缺失大小列在 metadata.missingSizesBytes。Huawei 现覆盖 8 B 至 16 GiB。metadata.smallMessageExtension 记录 8 B–2 KiB 的独立 CANN 9.2.1 测量、4096 字节槽间距、归档摘要及缓存影响说明；原测量元数据适用于 4 KiB 及以上。' : ''}${
          view === 'video'
            ? ' 未指定 run/artifact 时默认为 view=overview。与界面一样读取前五页历史，并补充更早部署各自的最新来源，返回历史分页的覆盖范围和截断状态。History 的索引或批准回执读取失败时返回 502，而不是把数据点不全的结果当作完整结果返回；未存储的 unofficialrun 实时读取失败时返回上游状态码，而不是返回不含叠加数据的结果。run/artifact 或显式 discovery/results/tradeoff 保留原有契约。发现列表包括标准 run-sweep 运行，其中可能没有视频产物。单次运行的产物列表读取 GitHub 全部分页，兼容旧名称和原生矩阵的唯一名称。已分配 GPU 数须有保留的调度器分配证据，原生功率设备数不能替代；缺失的分配数量及按其归一化的指标保持 null。不代表日期区间、完整历史、功率/质量验收或瓶颈因果判断。不读取本地数据包或任意 URL。HTTP 响应仍为 private, no-store。已发布 History 和媒体元数据以 video 标签跨实例缓存，读取时不调用 GitHub；错误、索引或批准回执读取失败的 History 页和缺失媒体不保留，发布、History 补建或 ?scope=video 会立即使缓存失效。页面首屏数据和真实首帧预读仅影响展示，不改变选择项、指标或来源归属。'
            : view === 'current-inferencex-image'
              ? ' ageSummary 按最近秩法计算当前筛选行在 asOf 的提交年龄 P90（排除未来日期行）。includeHistory=true 基于同一批配置的带镜像成功提交，重建 90 个每日 ageHistory 点，因此最后一个点与 ageSummary 一致。当前表格中没有的配置（例如已被更新 run 取代的投机解码或节点类型变体）不计入。每个展示配置计一次；即使镜像标签未变，重新提交仍会重置年龄。两项指标均不代表镜像构建年龄。镜像标签中的版本号低于对应基础引擎（vLLM 或 SGLang）的最新 release 时，该行标记为 outdated。nightly 镜像的 commit 若能在 GitHub 上解析，则仅当该 commit 是此 release 的祖先提交时才标记；其余 nightly 镜像比较构建日期与 release 发布日期，构建日期取标签中的日期，标签无日期时取该构建在镜像目录中最早的提交日期。其他标签以及没有 release 来源的引擎不作标记。'
              : view === 'gpu-metrics'
                ? ' 每个 run 只从一个来源读取遥测：已入库的 run 读取数据库中存储的序列，其余 run 读取 GitHub 产物。数据库 coverage 描述整个 run：complete 表示记录的产物与文件清单均已入库，partial 表示部分已记录的遥测缺失，unknown 表示未保留完整清单；missingArtifacts 仅列出整体缺失的产物；若只是文件不完整，此列表可能为空。GitHub 数据的 coverage 为 null，表示尚未评估。响应使用 private, no-store；上游数据库故障保留 HTTP 503，不作为空数据返回。各文件、主机的序列身份独立保留。原始数据行和图表按所选 GPU 索引筛选。统计则覆盖所选文件或主机序列的全部 GPU，包含启动阶段和 warmup，每次读取时由该序列的样本计算；若已存序列读取到的样本数与记录不符，则不返回统计。均值按样本加权，P50/P95/P99 在 p*(N-1) 处线性插值，标准差以 N 为分母。这些统计不是 serving-window 功率或 J/token。折线时间以所有 GPU 的首个采样为起点；缺失指标读数会被跳过，不补零。相关性图要求两个指标均有读数。本接口投影原始 GPU-metrics 浏览器，不是推理页的 Power Timeline。时间线通过现有 series=power 读取和基准测试 power_audit 获取角色与窗口证据；i_ptaxis、i_ptlines、i_ptwindow、i_ptfocus、i_ptutility 和 i_ptconc 分享字段仅控制客户端显示，本接口不接受这些参数。它们不改变原始遥测或全记录统计。'
                : ''
        }`,
      ),
      audience: 'public',
      stability: 'beta',
      parameters: VIEW_QUERY_PARAMS[view].map((name) => viewParameter(view, name)),
      responses: [
        {
          status: '200',
          description: text(
            'Resolved selection and public view data.',
            '解析后的选择与公开视图数据。',
          ),
          schema: {
            type: 'object',
            properties: {
              view: { type: 'string', enum: [view] },
              apiVersion: { type: 'string', enum: ['v1'] },
              params: object,
              ...fields,
            },
            required: ['view', 'apiVersion', 'params'],
            additionalProperties: true,
          },
          example: { view, apiVersion: 'v1', params: {} },
          mediaType: 'application/json',
          ...(view === 'video'
            ? {
                alternateRepresentations: [
                  {
                    mediaType: 'text/csv',
                    schema: { type: 'string' },
                    example: `${RESULT_CSV_COLUMNS.join(',')}\r\n`,
                  },
                ],
              }
            : {}),
        },
        ...(view === 'video'
          ? [
              {
                status: '204',
                description: text(
                  'No published video artifact is available. The response has no body.',
                  '暂无已发布的视频产物，响应不含正文。',
                ),
                schema: { type: 'null' },
                example: null,
              } satisfies ApiResponse,
              {
                status: '502',
                description: text(
                  'Published History is incomplete: an index or approval receipt could not be read. Retry later. Not cached.',
                  '已发布 History 不完整：有索引或批准回执读取失败。请稍后重试。响应不缓存。',
                ),
                schema: object,
                example: { error: 'Published history incomplete' },
                mediaType: 'application/json',
              } satisfies ApiResponse,
            ]
          : []),
        ...(view === 'gpu-metrics'
          ? [
              {
                status: '422',
                description: text(
                  'Every telemetry artifact of the run exceeds the live download size limit (ARTIFACT_TOO_LARGE). Not cached.',
                  '该运行的所有遥测产物都超过实时下载大小上限（ARTIFACT_TOO_LARGE）。响应不缓存。',
                ),
                schema: object,
                example: {
                  error: 'Telemetry artifacts exceed the live download size limit',
                  code: 'ARTIFACT_TOO_LARGE',
                },
                mediaType: 'application/json',
              } satisfies ApiResponse,
            ]
          : []),
        ...(['404', '429', '503'] as const).map((status): ApiResponse =>
          view === 'gpu-metrics' && status === '404'
            ? {
                status,
                description: text(
                  'The run does not exist on GitHub (RUN_NOT_FOUND), or it lists no telemetry artifacts or all of them are expired, unreadable or without series (NO_TELEMETRY). Do not retry. Not cached.',
                  'GitHub 上不存在该运行（RUN_NOT_FOUND），或该运行没有遥测产物、遥测产物均已过期、无法读取或不含任何序列（NO_TELEMETRY）。无需重试。响应不缓存。',
                ),
                schema: object,
                example: { error: 'No Chip metrics data found in artifacts', code: 'NO_TELEMETRY' },
                mediaType: 'application/json',
              }
            : view === 'gpu-metrics' && status === '503'
              ? {
                  status,
                  description: text(
                    'GitHub could not return the run, its artifact list or an artifact (GITHUB_UNAVAILABLE); retry later. Other source failures keep the status without internal details. Not cached.',
                    'GitHub 未能返回该运行、产物列表或产物（GITHUB_UNAVAILABLE），请稍后重试。其他上游失败只保留状态码，不含内部详情。响应不缓存。',
                  ),
                  schema: object,
                  example: {
                    error: 'Telemetry artifacts could not be downloaded from GitHub; retry later',
                    code: 'GITHUB_UNAVAILABLE',
                  },
                  mediaType: 'application/json',
                }
              : {
                  status,
                  description: text(
                    'Source status is preserved; internal details are removed and failures are not cached.',
                    '保留上游状态码，移除内部详情，失败响应不缓存。',
                  ),
                  schema: object,
                  example: { error: 'Source data unavailable' },
                  mediaType: 'application/json',
                },
        ),
        {
          status: '400',
          description: text('Invalid or unsupported query.', '查询无效或不受支持。'),
          schema: object,
          example: { error: 'Invalid parameter', param: 'model' },
          mediaType: 'application/json',
        },
        {
          status: '500',
          description: text('Data retrieval or projection failed.', '数据读取或视图计算失败。'),
          schema: object,
          example: { error: 'Internal server error' },
          mediaType: 'application/json',
        },
      ],
      responseShapeName: `${view
        .split('-')
        .map((word) => word[0].toUpperCase() + word.slice(1))
        .join('')}View`,
      curlUrl: `${API_BASE_URL}/api/v1/views/${view}${view === 'gpu-metrics' ? '?runId=123' : view.includes('profit') || view === 'first-token' || view === 'cache-reuse' ? '?model=DeepSeek-V4-Pro' : ''}`,
    };
  },
);

export function extendViewOperations(baseOperations: readonly ApiOperation[]): ApiOperation[] {
  return baseOperations.map((operation) => {
    const view = operation.path.split('/').at(-1) as ReadonlyView;
    const names = VIEW_QUERY_PARAMS[view];
    return {
      ...operation,
      parameters: names.map(
        (name) => operation.parameters.find((p) => p.name === name) ?? viewParameter(view, name),
      ),
    };
  });
}
