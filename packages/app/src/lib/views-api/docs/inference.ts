import {
  ACTIVE_TOKEN_WEIGHT_SOURCES,
  TOKEN_SCENARIO_KEYS,
} from '@semianalysisai/inferencex-constants';

import type { ApiOperation, ApiParameter, ApiResponse } from '@/lib/api/api-documentation';
import {
  API_BASE_URL,
  DEFAULT_PRECISIONS_NOTE,
  DEFAULT_SCENARIO_NOTE,
  MODEL_PARAM_FORMS,
  MODEL_RELEASE_LINE_NOTE,
} from '@/lib/api/api-documentation-base';
import { SYSTEM_POWER_CATEGORIES } from '@/lib/power/system-power-categories';
import {
  text,
  stringSchema,
  numberSchema,
  integerSchema,
  booleanSchema,
  objectSchema,
  objectSchemaWithOptional,
  resultRowSchema,
  arraySchema,
  listParam,
} from '@/lib/api/api-documentation-helpers';
import { VENDOR_VALUES } from '@/lib/views-api/params';

const VIEWS_GROUP: ApiOperation['group'] = 'views';

const X_MODE_ENUM = ['interactivity', 'ttft', 'e2e', 'e2e-normalized-interactivity'] as const;

const parameters: readonly ApiParameter[] = [
  {
    name: 'model',
    location: 'query',
    required: true,
    type: 'string',
    description: text(
      `Frontend model (see /api/v1/views/options → models). ${MODEL_PARAM_FORMS.en} ${MODEL_RELEASE_LINE_NOTE.en}`,
      `前端模型（见 /api/v1/views/options → models）。${MODEL_PARAM_FORMS.zh}${MODEL_RELEASE_LINE_NOTE.zh}`,
    ),
    schema: stringSchema,
    example: 'DeepSeek-V4-Pro',
  },
  {
    name: 'scenario',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      `Workload scenario. Aliases like 8k-1k and agentic are accepted. ${DEFAULT_SCENARIO_NOTE.en}`,
      `工作负载场景。也接受 8k-1k、agentic 等别名。${DEFAULT_SCENARIO_NOTE.zh}`,
    ),
    schema: { type: 'string', enum: TOKEN_SCENARIO_KEYS },
    example: 'agentic-traces',
  },
  {
    name: 'sequence',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'Older name of scenario, still accepted. scenario takes precedence when both are sent, and params returns the resolved value under both names.',
      'scenario 的旧参数名，仍可使用。两者同时传入时以 scenario 为准；解析后的值在 params 中以两个名称同时返回。',
    ),
    schema: { type: 'string', enum: TOKEN_SCENARIO_KEYS },
    example: 'agentic-traces',
  },
  {
    name: 'metric',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Y-axis metric key or config key, e.g. tpPerGpu or y_tokensPerDollarH (see options → metrics). The old role-specific keys are rewritten onto role: y_measuredPrefillAvgPower → y_measuredAvgPower + role=prefill, y_measuredDecodeAvgPower → y_measuredAvgPower + role=decode, y_measuredPrefillJPerInputToken → y_measuredJPerInputToken + role=prefill, y_measuredDecodeJPerOutputToken → y_measuredJPerOutputToken + role=decode (an explicit role wins).',
      'Y 轴指标键或配置键，如 tpPerGpu 或 y_tokensPerDollarH（见 options → metrics）。旧的按角色区分的指标键会改写为 role：y_measuredPrefillAvgPower → y_measuredAvgPower + role=prefill，y_measuredDecodeAvgPower → y_measuredAvgPower + role=decode，y_measuredPrefillJPerInputToken → y_measuredJPerInputToken + role=prefill，y_measuredDecodeJPerOutputToken → y_measuredJPerOutputToken + role=decode（显式 role 优先）。',
    ),
    schema: { type: 'string', default: 'y_tokensPerDollarH' },
    example: 'y_tpPerGpu',
  },
  {
    name: 'role',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'PowerX GPU role (i_role): all GPUs, only the prefill or decode GPUs of disaggregated runs, or both pools (split). A role other than all pins Energy metrics to GPU-only J per output token (J per input token for prefill with an input-token metric) and Power draw metrics to average W per GPU (or per-pool % of TDP), echoed in params.metric; other metrics return 400. Prefill J per output token is reconstructed so prefill + decode = measured J per output token. When no official or unofficial-run row of the selection has pool telemetry, the response is the role=all one for the requested metric, with params.role all.',
      'PowerX GPU 角色（i_role）：全部 GPU、仅分离式部署的预填充或解码 GPU，或两个池并列（split）。非 all 角色会将能耗指标固定为仅 GPU 的每输出 token 焦耳（预填充且按输入 token 计时为每输入 token 焦耳），将功耗指标固定为每 GPU 平均功耗（或按池的 TDP 占比），并在 params.metric 中回显；其他指标返回 400。预填充每输出 token 焦耳为重建值，预填充 + 解码 = 实测每输出 token 焦耳。所选范围内的官方数据行和非官方运行数据行都没有分池遥测时，按请求的指标返回与 role=all 相同的响应，params.role 为 all。',
    ),
    schema: { type: 'string', enum: ['all', 'prefill', 'decode', 'split'], default: 'all' },
    example: 'split',
  },
  {
    name: 'precisions',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      `Comma-separated precisions. ${DEFAULT_PRECISIONS_NOTE.en}`,
      `逗号分隔的精度列表。${DEFAULT_PRECISIONS_NOTE.zh}`,
    ),
    schema: { type: 'string', description: 'Comma-separated list of fp4|fp4fp8|fp8|bf16|int4' },
    example: 'fp8,bf16',
  },
  {
    name: 'xmode',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'X-axis mode. Defaults to e2e for Qwen3.5 and GLM-5.2 and interactivity for other models. An explicit value overrides the model default. e2e-normalized-interactivity (AgentX only) uses the p75_e2e_norm_intvty or p90_e2e_norm_intvty metric of each result, for official runs and unofficialrun overlays alike; points without it are omitted.',
      'X 轴模式。Qwen3.5 与 GLM-5.2 默认为 e2e，其他模型默认为 interactivity；显式值覆盖模型默认值。e2e-normalized-interactivity（仅 AgentX）使用每条结果的 p75_e2e_norm_intvty 或 p90_e2e_norm_intvty 指标，官方运行与 unofficialrun 叠加数据相同；没有该指标的数据点不参与此视图。',
    ),
    schema: { type: 'string', enum: X_MODE_ENUM },
    example: 'e2e',
  },
  {
    name: 'xstat',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'Fixed-sequence service-axis statistic: median (default) or mean. Mean streaming speed is 1 / mean TPOT, not the arithmetic mean of per-request speeds. Mean TTFT and E2E use their recorded mean fields. Missing values are omitted, never replaced with median. Ignored for AgentX; params.xstat then resolves to null and xAxis.statistic records the effective percentile.',
      '固定长度工作负载服务轴的统计量：median（默认）或 mean。Mean streaming speed 为 1 / mean TPOT，不是各请求速度的算术平均；mean TTFT 和 E2E 使用各自记录的均值。缺失时不回退到 median。AgentX 不使用此参数，params.xstat 为 null，xAxis.statistic 返回实际分位数。',
    ),
    schema: { type: 'string', enum: ['mean', 'median'], default: 'median' },
    example: 'mean',
  },
  {
    name: 'xmetric',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'TTFT percentile used when the x axis shows time to first token.',
      '当 x 轴为首 Token 时间（TTFT）时使用的百分位。',
    ),
    schema: {
      type: 'string',
      enum: ['median_ttft', 'p75_ttft', 'p90_ttft', 'p95_ttft', 'p99_ttft'],
      default: 'p90_ttft',
    },
    example: 'p99_ttft',
  },
  {
    name: 'percentile',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'Latency percentile for agentic-trace x fields.',
      'agentic-traces 场景下 x 轴延迟字段使用的百分位。',
    ),
    schema: { type: 'string', enum: ['p75', 'p90'], default: 'p90' },
    example: 'p75',
  },
  {
    name: 'date',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'As-of date (YYYY-MM-DD): the latest run on or before this date per config.',
      '截止日期（YYYY-MM-DD）：每个配置取该日期当天或之前的最新运行。',
    ),
    schema: { type: 'string', format: 'date' },
    example: '2026-08-01',
  },
  {
    name: 'runId',
    location: 'query',
    required: false,
    type: 'integer',
    description: text(
      'GitHub Actions run id. Returns exactly that run snapshot instead of the latest data.',
      'GitHub Actions 运行 id。返回该次运行的精确快照而非最新数据。',
    ),
    schema: integerSchema,
    example: '12345678',
  },
  listParam(
    'gpus',
    text(
      'Comma-separated hardware keys or GPU names, such as h200. PowerX energy and power metrics include all compatible hardware by default. For other metrics Qwen3.5 excludes MI300X, MI325X, H100 and H200 by default. Set gpus= to include all hardware.',
      '逗号分隔的硬件键或 GPU 名称，例如 h200。PowerX 能耗和功耗指标默认包含所有兼容的硬件。其他指标下，Qwen3.5 默认排除 MI300X、MI325X、H100 和 H200。设 gpus= 可包含所有硬件。',
    ),
    'h200,mi355x',
  ),
  listParam(
    'vendors',
    text(
      'Comma-separated vendor keys. Use AWS to select Amazon Trainium.',
      '厂商键，多个值用逗号分隔。筛选 Amazon Trainium 时请使用 AWS。',
    ),
    'NVIDIA',
    VENDOR_VALUES,
  ),
  listParam(
    'frameworks',
    text('Comma-separated framework families.', '逗号分隔的推理框架系列。'),
    'vllm,sglang',
    ['atom', 'sglang', 'tokenspeed', 'trt', 'vllm'],
  ),
  listParam(
    'deployment',
    text(
      'Comma-separated deployment modes; agg expands to single-node and multi-node.',
      '逗号分隔的部署模式；agg 会展开为 single-node 与 multi-node。',
    ),
    'disagg',
    ['agg', 'disagg', 'multi-node', 'single-node'],
  ),
  listParam(
    'spec',
    text('Comma-separated speculative-decoding modes.', '逗号分隔的投机解码模式。'),
    'mtp',
    ['mtp', 'stp'],
  ),
  {
    name: 'optimal',
    location: 'query',
    required: false,
    type: 'boolean',
    description: text(
      'Return only boundary points per hardware, precision and snapshot date. In JSON, group points by curveDate when present, otherwise date. The date and runId of each measurement identify its producing run. Measured-power gauges use the higher-power outer envelope, matching the chart. Other metrics use their Pareto frontier. The power envelope is not an efficiency recommendation.',
      '仅返回每个硬件在各精度、各快照日期上的边界点。JSON 中的测量点按 curveDate 分组，未提供该字段时按 date 分组。date 和 runId 仍对应实际测得该点的运行。实测功耗指标与图表一致，保留较高功耗侧的外包络。其他指标保留各自的帕累托前沿。功耗包络不构成能效推荐。',
    ),
    schema: { type: 'boolean', default: true },
    example: 'true',
  },
  {
    name: 'best',
    location: 'query',
    required: false,
    type: 'boolean',
    description: text(
      'Defaults to true. For each SKU, score frameworks within the selected precisions by the area their measured Pareto frontiers dominate from the origin. Lower-is-better axes use reciprocals so $/M tok and tok/$ pick the same line. Unmeasured ranges earn no credit. Best per SKU retains each whole-curve winner and eligible TileRT curves. At a given speed, systemRank considers only returned curves covering that speed. best=false keeps all selected series. The standard official dashboard keeps vLLM and SGLang separate on the same SKU. This stateless API can return both. To reproduce the chart, pass its visible hardware keys in gpus and match its best setting. Changing the model resets manual legend choices to that model’s defaults.',
      '默认为 true。对每个 SKU，仅在选定的精度范围内比较框架。按实测 Pareto 前沿相对原点覆盖的面积计分，未测区间不计分。对越低越好的指标先取倒数，因此 $/M tok 与 tok/$ 会选出同一条曲线。每个 SKU 选取整条曲线得分最高的配置，并保留符合条件的 TileRT 曲线。systemRank 仅对返回的曲线中覆盖目标速度的曲线排名。best=false 保留所有符合筛选条件的序列。官方仪表板默认不会同时显示同一 SKU 的 vLLM 和 SGLang 曲线。接口无状态，可以同时返回两者。复现图表时，请将实际显示的硬件键传给 gpus，并沿用图表的 best 设置。切换模型会将手动选择的图例项重置为新模型的默认值。',
    ),
    schema: { type: 'boolean', default: true },
    example: 'true',
  },
  {
    name: 'serviceCompare',
    location: 'query',
    required: false,
    type: 'boolean',
    description: text(
      'API-only analysis: include source options, equal-service percentage curves, an optional target comparison and the same-concurrency diagnostic table (matchedConcurrency). Uses scoped observed points before frontier/best pruning. No corresponding dashboard control or panel. JSON only.',
      '仅通过 API 提供的分析：返回来源选项、同等服务条件下的百分比对比曲线、可选目标值对比，以及相同并发下的诊断表（matchedConcurrency）。使用筛选范围内、尚未经前沿和 best 筛选的实测点。仪表板不提供对应控件或面板。仅支持 JSON。',
    ),
    schema: { type: 'boolean', default: false },
    example: 'true',
  },
  {
    name: 'serviceBaseline',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Exact baseline key from serviceSources. Omitted selects the first deterministic source; an unknown explicit key remains unavailable. Percent change is 100 × (comparator / baseline − 1).',
      'serviceSources 中的完整基准来源键。省略时按确定性顺序选择首项；显式未知键保持不可用。变化百分比为 100 ×（对比值 / 基准值 − 1）。',
    ),
    schema: stringSchema,
    example: 'Exact key returned in serviceSources',
  },
  {
    name: 'serviceComparator',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Exact comparator key from serviceSources. Omitted selects the second deterministic source. Keys retain hardware, curve snapshot, recipe, image, topology and workload identity. Stitched telemetry producer/exporter hashes do not split a snapshot; rows without one retain their own run, date and hashes. Never substitute a hardware name.',
      'serviceSources 中的完整对比来源键。省略时按确定性顺序选择第二项。来源键保留硬件、曲线快照、测试配置指纹、镜像、拓扑和工作负载标识。同一快照内不同 telemetry producer/exporter 的 hash 不拆分来源；没有快照的行仍按原运行、日期和 hash 区分。不能用硬件名称代替。',
    ),
    schema: stringSchema,
    example: 'Exact key returned in serviceSources',
  },
  {
    name: 'serviceTarget',
    location: 'query',
    required: false,
    type: 'number',
    description: text(
      'Positive finite service-axis target: tok/s/user for streaming speed, seconds for TTFT/E2E. Omitted returns the curve and null target comparison. Numerical linear interpolation is bounded by each exact source; no extrapolation or interpolation across missing metric endpoints. Concurrency is unsupported.',
      '有限正数服务轴目标：streaming speed 单位为 tok/s/user，TTFT/E2E 单位为秒。省略时返回曲线，目标值对比为 null。仅在各完整来源的实测范围内做数值线性插值，不外推、不跨越缺失指标端点。并发轴不适用。',
    ),
    schema: { type: 'number', minimum: Number.MIN_VALUE },
    example: 40,
  },
  {
    name: 'roleShare',
    location: 'query',
    required: false,
    type: 'boolean',
    description: text(
      'Include validated disaggregated prefill/decode energy shares on one output-token denominator, plus rolePoints with each pool’s W/GPU and role-local energy. Uses same-window aggregate J/output ÷ J/input to convert prefill J/input; share denominator is reconstructed prefill + decode energy, not pool-local token counts. Missing/invalid data is omitted or null. JSON only.',
      '返回通过验证的分离式 prefill/decode 能耗占比，统一使用 output token 分母；rolePoints 另含各池的 W/GPU 和按本池 token 计的能耗。用同窗口总 J/output ÷ J/input 将 prefill J/input 转换为 J/output；占比分母为重建的 prefill + decode 能耗，不使用各池独立的 token 数。缺失或无效的数据会被省略或返回 null，仅支持 JSON。',
    ),
    schema: { type: 'boolean', default: false },
    example: 'true',
  },
  {
    name: 'powerFit',
    location: 'query',
    required: false,
    type: 'boolean',
    description: text(
      'Include one ordinary least-squares line per source: measured mean W/GPU = P0 + m × output tok/s per allocated GPU (disaggregated output spread over prefill and decode GPUs). P0 is the zero-output intercept, not measured idle power; m is marginal J/output token. Sources with fewer than 3 distinct output rates return observations with fit null. JSON only.',
      '按数据源分别返回普通最小二乘拟合：实测平均 W/GPU = P0 + m × 每个已分配 GPU 的输出 tok/s（分离式部署的输出量均摊到 prefill 和 decode GPU）。P0 是零输出截距，不是实测空载功耗；m 是每个输出 token 的边际能耗（J）。不同输出速率少于 3 个的数据源返回观测点，fit 为 null。仅支持 JSON。',
    ),
    schema: { type: 'boolean', default: false },
    example: 'true',
  },
  {
    name: 'powerBreakdown',
    location: 'query',
    required: false,
    type: 'boolean',
    description: text(
      'Include powerBreakdowns: per hardware line (hwKey + precision, as in the chart legend), each point’s All in Measured W/GPU split into measured GPU, measured CPU (Grace sockets on NVL72, or RAPL packages on fully measured x86 chassis, when socket telemetry is valid), and the modeled host CPU, memory, NICs, NVSwitch, storage, PCIe and misc parts, fans, PSU loss, scale-out network share and PUE facility overhead. Parts are the deployment share ÷ allocated GPUs and sum to totalWattsPerGpu. Points without validated GPU telemetry or a supported system model are omitted. JSON only.',
      '返回 powerBreakdowns：按硬件曲线（hwKey + 精度，与图例一致）将每个点的 All in Measured W/GPU 拆分为实测 GPU、实测 CPU（socket 遥测有效时计入：NVL72 为 Grace socket，完整分配的 x86 机箱为 RAPL 测得的 CPU 封装功耗），以及建模的主机 CPU、内存、网卡、NVSwitch、存储、PCIe 及其他部件、风扇、电源损耗、Scale-out 网络分摊和 PUE 机房开销。各部分为部署分摊值 ÷ 已分配 GPU 数，总和等于 totalWattsPerGpu。缺少有效 GPU 遥测或系统模型不支持的点会被省略。仅支持 JSON。',
    ),
    schema: { type: 'boolean', default: false },
    example: 'true',
  },
  {
    name: 'headroom',
    location: 'query',
    required: false,
    type: 'boolean',
    description: text(
      'Include headroom: the PowerX measured-vs-TDP table. Per hardware line (hwKey + precision), measured average and P90 W per chip, P90 as % of registry TDP and headroom = 100 − that, read at 25 / 50 / 100 / 300 tok/s/user on interactivityField by the chart’s own interpolation (throughput Pareto front, monotone Steffen spline). A cell outside a line’s measured range is null, never extrapolated; lines without P90 power, throughput, a registry TDP or two points are omitted. GPU board power only. JSON only.',
      '返回 headroom：PowerX 的实测功耗 vs TDP 余量表。按硬件曲线（hwKey + 精度）给出每芯片实测平均与 P90 功耗、P90 占注册表 TDP 的百分比以及余量 = 100 − 该百分比，在 interactivityField 上的 25 / 50 / 100 / 300 tok/s/user 处用图表自身的插值（吞吐 Pareto 前沿、单调 Steffen 样条）读取。超出曲线实测范围的单元为 null，不做外推；缺少 P90 功耗、吞吐、注册表 TDP 或不足两个点的曲线会被省略。仅 GPU 板卡功耗。仅支持 JSON。',
    ),
    schema: { type: 'boolean', default: false },
    example: 'true',
  },
  {
    name: 'sizing',
    location: 'query',
    required: false,
    type: 'boolean',
    description: text(
      'Include sizing: the PowerX sizing-to-measured-power panel. Per hardware line, measured P90 W per GPU read at sizingAt on interactivityField (same interpolation as headroom, never extrapolated), GPUs per GW of GPU power at the registry TDP (1 GW ÷ TDP) and at P90 × (1 + sizingHeadroom ÷ 100), the gain over the rating and the break-even headroom (TDP ÷ P90 − 1). Rows are ordered by gain; lines that do not cover sizingAt are omitted. GPU power only. JSON only.',
      '返回 sizing：PowerX 按实测功耗规划面板。按硬件曲线给出在 interactivityField 的 sizingAt 处读取的每 GPU 实测 P90 功耗（插值方式同 headroom，不做外推），按注册表 TDP（1 GW ÷ TDP）与按 P90 × (1 + sizingHeadroom ÷ 100) 规划时每 GW GPU 功耗可容纳的 GPU 数、相对额定值的增幅以及盈亏平衡余量（TDP ÷ P90 − 1）。行按增幅排序；未覆盖 sizingAt 的曲线会被省略。仅 GPU 功耗。仅支持 JSON。',
    ),
    schema: { type: 'boolean', default: false },
    example: 'true',
  },
  {
    name: 'sizingAt',
    location: 'query',
    required: false,
    type: 'number',
    description: text(
      'Interactivity (tok/s/user) the sizing panel reads P90 power at. Positive; default 150.',
      'sizing 面板读取 P90 功耗的交互性（tok/s/user），须为正数，默认 150。',
    ),
    schema: { type: 'number', default: 150, minimum: 0 },
    example: '150',
  },
  {
    name: 'sizingHeadroom',
    location: 'query',
    required: false,
    type: 'number',
    description: text(
      'Headroom above measured P90 GPU power, in percent, for the sizing panel. 0 to 200; default 10.',
      'sizing 面板在实测 P90 GPU 功耗之上预留的余量百分比，范围 0 至 200，默认 10。',
    ),
    schema: { type: 'number', default: 10, minimum: 0, maximum: 200 },
    example: '10',
  },
  {
    name: 'pue',
    location: 'query',
    required: false,
    type: 'number',
    description: text(
      'Facility PUE for every modeled facility value (utility-modeled metrics, the facility layer of powerBreakdowns, modeled idle power) in place of the power model’s assumed PUE: 1.3 for air-cooled chassis and 1.1 for liquid-cooled NVL72 racks. These defaults are model assumptions, not measurements of any site. Facility power is IT power × PUE, so facility values scale linearly; GPU-measured, IT-modeled and provisioned values do not change. Finite and at least 1; anything else returns 400 with param pue. Omit it for the defaults, with an unchanged response; when given, params.pue echoes it and each point’s modeledSystemPower.pue reports it.',
      '用于所有建模数据中心功耗值（utility-modeled 指标、powerBreakdowns 中的数据中心层、建模空闲功耗）的设施 PUE，替代功耗模型假定的 PUE：风冷机箱 1.3，液冷 NVL72 机架 1.1。这两个默认值是模型假设，并非任何站点的实测值。数据中心功耗 = IT 功耗 × PUE，因此数据中心功耗值随之线性缩放；GPU 实测、IT 建模与预配功耗值不变。须为有限值且不小于 1，否则返回 400（param 为 pue）。省略时使用默认值，响应不变；指定时 params.pue 回显该值，各数据点的 modeledSystemPower.pue 也报告该值。',
    ),
    schema: { type: 'number', minimum: 1 },
    example: '1.5',
  },
  {
    name: 'readAt',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Up to 8 comma-separated positive x values in xAxis units. readings[].value follows the drawn monotone spline and is null outside the measured range. For interactivity with tokensPerDollarH, tokensPerDollarR or tpPerGpu, systemRank orders the best eligible reading per accelerator at each target within each source. The homepage uses official curves at a default P90 target of 300 tok/s/user. It estimates a crossover only when the plotted samples show one lead change, with no gaps or switches in either accelerator’s winning curve. This label and the initial zoom for crowded official pairs use loaded data. The dashboard defaults to 350 tok/s/user on direct entry. Match its visible selection and pass readAt explicitly. In Full controls, Chart and Table share the P90 target. The table marks an exact frontier point as on target or shows the signed speed difference (x − at) in tok/s/user for the nearest point on each side. JSON only.',
      '最多 8 个以逗号分隔的正数 x 值，单位与 xAxis 相同。readings[].value 按图表所用的单调样条插值，超出实测范围时为 null。横轴为 interactivity 且指标为 tokensPerDollarH、tokensPerDollarR 或 tpPerGpu 时，按来源和目标速度分别排名。每种加速器取符合条件的最高读数，名次见 systemRank。首页仅比较官方结果，默认目标为 P90 速度 300 tok/s/user。只有当图中采样点连续、每款加速器始终由同一条曲线给出最高读数，且两者的排名只反转一次时，首页才会估算交叉点。标注交叉点和在官方读数过于密集时自动放大图表都无需额外调用 API。直接进入仪表板时，默认目标为 350 tok/s/user。复现时请沿用图表中可见的配置并显式指定 readAt。「全部设置」中的「图表」和「表格」共用同一个 P90 目标速度。表格会标出速度与目标值相等的前沿实测点。若没有这样的点，则在目标速度两侧各取最近的前沿实测点，并显示速度差（x − at，单位为 tok/s/user）。仅支持 JSON。',
    ),
    schema: { type: 'string' },
    example: '30,60',
  },
  {
    name: 'readBaseline',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Curve the readings are divided by: a readings[].curve key, or hwKey or hwKey|precision when that names one official curve. Requires readAt; an unknown or ambiguous value returns 400 with the allowed keys.',
      '各读数的比较基准曲线：传入 readings[].curve 键；若 hwKey 或 hwKey|精度 只对应一条官方曲线，也可直接使用。须同时指定 readAt；未知或有歧义的值返回 400，并列出允许的键。',
    ),
    schema: { type: 'string' },
    example: 'h200_trt',
  },
  {
    name: 'breakdownAt',
    location: 'query',
    required: false,
    type: 'number',
    description: text(
      'Compare at: a positive interactivity (tok/s/user) at which to compare each chip’s power parts. breakdownComparison returns each line’s nearest measured point within 1.5x; nothing is interpolated, and lines without one are listed in outOfRange. JSON only.',
      '对应 Compare at 控件：在给定的正数交互速度（tok/s/user）下比较各芯片的功耗构成。breakdownComparison 返回每条曲线在 1.5 倍范围内最接近的实测点，不做插值；没有符合条件数据点的曲线列入 outOfRange。仅支持 JSON。',
    ),
    schema: { type: 'number', minimum: 0 },
    example: '50',
  },
  {
    name: 'breakdownPoints',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Pinned points for breakdownAt, as comma-separated key:concurrency pairs with key from breakdownComparison.rows[].key. A pin without a point at that concurrency falls back to the nearest one (pinned is false). Requires breakdownAt.',
      'breakdownAt 的固定数据点，格式为以逗号分隔的 key:并发数，key 取自 breakdownComparison.rows[].key。若该并发数没有数据点，则改用最接近的点（pinned 为 false）。须同时指定 breakdownAt。',
    ),
    schema: { type: 'string' },
    example: 'h200_trt|fp8:64',
  },
  {
    name: 'currentConfig',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Keep one serving configuration in the current series and overlays: an exact series key from /api/v1/views/overview, passed URL-encoded. A key with no rows returns empty series. Returns 400 for models whose deployment details are withheld.',
      '当前曲线与叠加运行只保留一个服务配置：传入 /api/v1/views/overview 返回的完整系列键，并进行 URL 编码。没有匹配数据行时返回空系列。部署细节不公开的模型返回 400。',
    ),
    schema: { type: 'string', maxLength: 4096 },
    example: '["dsr1","h200","trt","none","fp8",false,false,"off"]',
  },
  {
    name: 'baselineConfig',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'The same filter for the comparison dates or runs, so a configuration can be compared with a different earlier one. Requires dates, or start and end.',
      '对比较日期或运行应用同样的筛选，从而可将某个配置与更早的另一配置比较。须指定 dates，或同时指定 start 和 end。',
    ),
    schema: { type: 'string', maxLength: 4096 },
    example: '["dsr1","h200","trt","none","fp8",false,false,"off"]',
  },
  {
    name: 'utilization',
    location: 'query',
    required: false,
    type: 'number',
    description: text(
      'Assumed percent u of wall time the deployment serves at each point’s measured load, idling the rest (10–100, default 100). Below 100, measured and modeled whole-deployment energy per unit of work is multiplied by 1 + ((100 − u) ÷ u) × idle ÷ serving watts, and points without idle data lose it (hiddenByUtilization); GPU-role views and panels stay as measured.',
      '假设部署以各点实测负载服务的时长占比 u，其余空闲（10–100，默认 100）。低于 100 时，实测与估算的整个部署每单位工作能耗乘以 1 + ((100 − u) ÷ u) × 空闲功耗 ÷ 服务功耗，缺少空闲数据的点无此值（hiddenByUtilization）；GPU 角色视图与面板保持实测值。',
    ),
    schema: { type: 'integer', default: 100, minimum: 10, maximum: 100 },
    example: '50',
  },
  {
    name: 'format',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'The API CSV contains plotted measurements. The accelerator dashboard CSV exports estimates at the chosen speed, available through readAt in JSON. For All in Measured the API CSV uses tableRows with unavailable y cells blank. Below utilization 100 every row adds utilization and hiddenByUtilization. If no point remains, one row carries just those two. readAt, breakdownAt, serviceCompare, roleShare, powerFit, powerBreakdown, headroom and sizing require JSON and return 400 with CSV.',
      '接口的 CSV 导出图表中的实测点。加速器对比视图的 CSV 导出所选速度处的估算值，可通过 readAt 获取对应的 JSON 数据。对于整体实测指标，接口 CSV 导出 tableRows，不可用的 y 留空。utilization 低于 100 时，每行另含 utilization 与 hiddenByUtilization。若无剩余数据点，则只返回含这两列的一行。readAt、breakdownAt、serviceCompare、roleShare、powerFit、powerBreakdown、headroom 和 sizing 仅支持 JSON，与 CSV 同用时返回 400。',
    ),
    schema: { type: 'string', enum: ['json', 'csv'], default: 'json' },
    example: 'csv',
  },
];

const pointSchema = objectSchema(
  {
    id: integerSchema,
    precision: stringSchema,
    x: numberSchema,
    y: numberSchema,
    concurrency: numberSchema,
    topologyKey: stringSchema,
    tp: numberSchema,
    date: { type: 'string', format: 'date', description: 'Day this point was measured.' },
    curveDate: {
      type: 'string',
      format: 'date',
      description:
        'Plotted snapshot date when different from date. Group by curveDate ?? date within a series and precision to match frontier flags and readAt.',
    },
    runId: integerSchema,
    frontier: booleanSchema,
    bestPerSku: booleanSchema,
    parallelism: {
      ...stringSchema,
      description:
        'Parallelism label from the inference table and CSV, e.g. TP8, TEP4 or 4xTP1+1xDEP8.',
    },
    dp: {
      type: ['integer', 'null'],
      description: 'Attention data-parallel size; null when not recorded.',
    },
    physicalChips: {
      ...integerSchema,
      description:
        'Physical chips the deployment occupies, as the CSV Physical Chips column (TP when not recorded).',
    },
    prefillGpus: {
      type: ['integer', 'null'],
      description: 'Prefill pool GPUs of a disaggregated point; null when aggregated.',
    },
    decodeGpus: {
      type: ['integer', 'null'],
      description: 'Decode pool GPUs of a disaggregated point; null when aggregated.',
    },
    prefillHw: {
      type: ['string', 'null'],
      description:
        'Chip key of the prefill pool (e.g. b200) when the prefill and decode pools run on different chips; null otherwise. On such a point hwKey and gpu name the decode chip only, input cost uses the prefill chip, output cost the decode chip and total cost their chip-count-weighted average.',
    },
    decodeHw: {
      type: ['string', 'null'],
      description:
        'Chip key of the decode pool when the prefill and decode pools run on different chips; null otherwise.',
    },
    p90TtftS: {
      type: ['number', 'null'],
      description: 'P90 time to first token in seconds; null when the row did not record it.',
    },
    p90E2elS: {
      type: ['number', 'null'],
      description:
        'P90 end-to-end latency in seconds (AgentX rows without p90_e2el use P90 time to last token); null when not recorded.',
    },
    preview: {
      ...booleanSchema,
      description:
        'Official preview result that may change before publication; false on unofficial runs.',
    },
    metrics: {
      type: 'object',
      additionalProperties: numberSchema,
      description:
        'The selected metric plus tpPerGpu, outputTputPerGpu and inputTputPerGpu. With metric=measuredJPerActiveToken (AgentX only) it also holds measuredJPerTotalToken and the cached prompt share removed from the denominator, as cachedShareMeasured (the engine hit rate, where its counters check out) or cachedShareAssumed (the trace’s theoretical hit rate).',
    },
    queryWeightSource: {
      type: 'string',
      enum: [...ACTIVE_TOKEN_WEIGHT_SOURCES],
      description:
        'Median and P90 per-query metrics only: how the request split counted cached prompt tokens. per_request uses each request’s own cached tokens (Measured); uniform_share applies the point’s cached share to every request and total_tokens ignores the cache (both Assumed). metrics.queryRequestCount holds the successful requests behind the median or P90.',
    },
  },
  ['x', 'y', 'concurrency', 'date', 'frontier', 'bestPerSku', 'preview', 'metrics'],
);

const seriesSchema = objectSchema(
  {
    hwKey: stringSchema,
    gpu: stringSchema,
    framework: stringSchema,
    specMethod: stringSchema,
    label: {
      ...stringSchema,
      description:
        'Chart display label. A plain SGLang/vLLM series is labeled SMG SGLang/SMG vLLM when any point uses SMG. A TokenSpeed series is labeled SMG TokenSpeed when any point uses SMG with P/D disaggregation. An aggregate-only TokenSpeed series keeps its original label. Canonical framework and hwKey are unchanged.',
    },
    vendor: stringSchema,
    deployment: stringSchema,
    kvOffload: booleanSchema,
    bestPerSku: booleanSchema,
    preview: { ...booleanSchema, description: 'True when any returned point is a preview.' },
    powerRole: {
      type: 'string',
      enum: ['prefill', 'decode'],
      description:
        'GPU pool the series draws when role is prefill, decode or split; absent under role=all.',
    },
    points: arraySchema(pointSchema),
  },
  ['hwKey', 'gpu', 'framework', 'specMethod', 'label', 'bestPerSku', 'preview', 'points'],
);

const tableRowSchema = objectSchema(
  {
    ...pointSchema.properties,
    id: { type: ['integer', 'null'] },
    hwKey: stringSchema,
    gpu: stringSchema,
    framework: stringSchema,
    specMethod: stringSchema,
    label: {
      ...stringSchema,
      description:
        'Point-specific chart display label, including SMG SGLang/SMG vLLM when the point uses SMG and SMG TokenSpeed when the TokenSpeed point uses SMG with P/D disaggregation. Canonical framework and hwKey are unchanged.',
    },
    vendor: stringSchema,
    deployment: stringSchema,
    kvOffload: booleanSchema,
    x: { type: ['number', 'null'], description: 'Selected service axis; null when unavailable.' },
    y: { type: ['number', 'null'], description: 'Selected all-in metric; null when unavailable.' },
    measuredGpuWatts: { ...numberSchema, description: 'Validated measured mean W/GPU.' },
    status: { type: 'string', enum: ['available', 'unavailable'] },
    unavailableReason: {
      description:
        'Why y is null. idle: a utilization below 100 removed the value because the point has no validated idle window; energy: the point has no measured energy to scale to IT or facility.',
      oneOf: [
        {
          type: 'string',
          enum: [
            'workload',
            'hardware',
            'telemetry',
            'gpu-count',
            'topology',
            'role-power',
            'model-domain',
            'energy',
            'idle',
            'model-unavailable',
          ],
        },
        { type: 'null' },
      ],
    },
  },
  [
    'id',
    'precision',
    'hwKey',
    'gpu',
    'framework',
    'specMethod',
    'label',
    'x',
    'y',
    'concurrency',
    'date',
    'frontier',
    'bestPerSku',
    'preview',
    'metrics',
    'measuredGpuWatts',
    'status',
    'unavailableReason',
  ],
);

const sourceSchema = objectSchema({ key: stringSchema, label: stringSchema }, ['key', 'label']);
const identitySchema = resultRowSchema({
  id: { type: ['integer', 'null'] },
  sourceKey: stringSchema,
  hwKey: stringSchema,
  precision: stringSchema,
  concurrency: numberSchema,
  topologyKey: stringSchema,
  date: stringSchema,
  runUrl: { type: ['string', 'null'] },
  recipeFingerprint: { type: ['string', 'null'] },
  image: { type: ['string', 'null'] },
});
const estimateSchema = {
  ...objectSchema({
    value: numberSchema,
    interpolated: booleanSchema,
    endpoints: arraySchema(
      objectSchema({ x: numberSchema, value: numberSchema, point: identitySchema }),
    ),
  }),
  type: ['object', 'null'] as const,
};
const serviceMetricSchema = objectSchemaWithOptional(
  {
    baseline: estimateSchema,
    comparator: estimateSchema,
    changePercent: { type: ['number', 'null'] },
    reason: stringSchema,
  },
  ['reason'],
);
const comparisonSchema = objectSchemaWithOptional(
  {
    target: numberSchema,
    xField: stringSchema,
    baseline: { ...sourceSchema, type: ['object', 'null'] },
    comparator: { ...sourceSchema, type: ['object', 'null'] },
    reason: stringSchema,
    metrics: objectSchema({
      meanWattsPerGpu: { ...serviceMetricSchema, description: 'Mean measured GPU board W/GPU.' },
      outputTokensPerSecond: {
        ...serviceMetricSchema,
        description:
          'Whole-deployment output tokens/s; disaggregated GPU-count normalization preserves the workload denominator.',
      },
      joulesPerOutputToken: {
        ...serviceMetricSchema,
        description: 'Validated measured GPU joules per output token.',
      },
    }),
  },
  ['reason'],
);

const nullableNumber = (description: string) => ({
  type: ['number', 'null'] as const,
  description,
});
const matchedValuesSchema = objectSchema({
  joulesPerOutputToken: { type: ['number', 'null'] },
  meanWattsPerGpu: { type: ['number', 'null'] },
  interactivity: { type: ['number', 'null'] },
});
const matchedSideSchema = objectSchema(
  {
    status: {
      type: 'string',
      enum: ['observed', 'missing', 'ambiguous'],
      description:
        'observed: one agreeing observation; missing: none at this concurrency; ambiguous: conflicting observations, none chosen.',
    },
    values: matchedValuesSchema,
    point: identitySchema,
    points: arraySchema(identitySchema),
  },
  ['status'],
);

const responseSchema = objectSchema(
  {
    view: { type: 'string', enum: ['inference'] },
    apiVersion: { type: 'string', enum: ['v1'] },
    params: { type: 'object', additionalProperties: true },
    metric: objectSchema(
      {
        key: stringSchema,
        configKey: stringSchema,
        label: stringSchema,
        labelZh: stringSchema,
        unit: { type: ['string', 'null'] },
        polarity: { type: ['string', 'null'] },
        direction: {
          type: ['string', 'null'],
          description: 'Configured optimization direction, also used by best-per-SKU selection.',
        },
      },
      ['key', 'configKey', 'label', 'labelZh'],
    ),
    xAxis: objectSchema({
      mode: stringSchema,
      field: stringSchema,
      label: stringSchema,
      statistic: stringSchema,
    }),
    frontier: objectSchema({
      direction: {
        type: ['string', 'null'],
        description:
          'Selected boundary direction. Measured-power gauges use upper_right for interactivity or upper_left for latency, independently of metric.direction.',
      },
      points: integerSchema,
    }),
    hardware: arraySchema(
      objectSchema({ key: stringSchema, label: stringSchema, vendor: stringSchema }, [
        'key',
        'label',
      ]),
    ),
    series: arraySchema(seriesSchema),
    roleAggregated: {
      ...arraySchema(
        objectSchema(
          {
            hwKey: stringSchema,
            gpu: stringSchema,
            framework: stringSchema,
            label: stringSchema,
            reason: { type: 'string', enum: ['aggregated'] },
            points: integerSchema,
          },
          ['hwKey', 'reason', 'points'],
        ),
      ),
      description:
        'role other than all only: chips whose rows have no prefill/decode telemetry (aggregated serving, every GPU does both), listed instead of drawn and never reported as 0. Also returned per comparison and overlay.',
    },
    tableRows: {
      ...arraySchema(tableRowSchema),
      description:
        'All in Measured only: GPU-valid observations in the selected scope, including unavailable estimates. Honors hardware/best selection; under best=true, SKUs with no rankable estimate keep their rows. Not clipped by optimal or chart axes. Also returned per comparison and overlay. count remains the numeric series point count.',
    },
    queryEnergyOmitted: {
      ...integerSchema,
      description:
        'Median or P90 per query only: points the mean per query returns with the same parameters, after optimal, best and the chart limits, that have no per-request split, so the median or P90 series leaves them out. Absent when 0.',
    },
    count: integerSchema,
    availableTopologies: {
      ...arraySchema(stringSchema),
      description:
        'Topology keys present in the selected scenario and precisions across the official, comparison and overlay scopes, before quick filters (the dashboard topology pills). topologies accepts only these keys; any other key returns 400 with this list as allowed.',
    },
    hiddenByUtilization: {
      ...integerSchema,
      description:
        'Present only below utilization 100: how many points this view returns at 100 lose the selected energy metric for want of a valid idle window (or, at IT and Facility, an idle estimate); 0 where utilization changes nothing. Comparisons and overlays carry their own.',
    },
    serviceSources: arraySchema(sourceSchema),
    equalServiceComparison: { ...comparisonSchema, type: ['object', 'null'] },
    equalServiceCurve: arraySchema(comparisonSchema),
    roleEnergyShares: arraySchema(
      objectSchema({
        x: numberSchema,
        sourceKey: stringSchema,
        point: identitySchema,
        prefill: { ...numberSchema, description: 'Prefill energy in J/output token.' },
        decode: { ...numberSchema, description: 'Decode energy in J/output token.' },
        total: {
          ...numberSchema,
          description: 'Reconstructed prefill + decode energy in J/output token.',
        },
        prefillShare: {
          ...numberSchema,
          description: 'Prefill percentage of reconstructed total.',
        },
        decodeShare: { ...numberSchema, description: 'Decode percentage of reconstructed total.' },
      }),
    ),
    matchedConcurrency: objectSchemaWithOptional(
      {
        baseline: { ...sourceSchema, type: ['object', 'null'] },
        comparator: { ...sourceSchema, type: ['object', 'null'] },
        interactivityField: stringSchema,
        reason: { type: 'string', enum: ['same-source', 'unknown-source'] },
        rows: arraySchema(
          objectSchema({
            concurrency: integerSchema,
            baseline: matchedSideSchema,
            comparator: matchedSideSchema,
            changePercent: {
              ...matchedValuesSchema,
              description:
                '100 × (comparator / baseline − 1); null unless both values were observed.',
            },
          }),
        ),
      },
      ['reason'],
    ),
    rolePoints: arraySchema(
      objectSchema({
        x: numberSchema,
        sourceKey: stringSchema,
        point: identitySchema,
        prefillWattsPerGpu: nullableNumber('Mean W/GPU inside the prefill pool.'),
        decodeWattsPerGpu: nullableNumber('Mean W/GPU inside the decode pool.'),
        prefillJoulesPerInputToken: nullableNumber('Prefill-pool joules per input token.'),
        decodeJoulesPerOutputToken: nullableNumber('Decode-pool joules per output token.'),
        energy: {
          ...objectSchema({
            prefill: numberSchema,
            decode: numberSchema,
            total: numberSchema,
            prefillShare: numberSchema,
          }),
          type: ['object', 'null'],
          description: 'Both pools on the output-token denominator (J/output token, share %).',
        },
      }),
    ),
    powerFits: arraySchema(
      objectSchemaWithOptional(
        {
          source: sourceSchema,
          tdpWatts: nullableNumber('Rated board TDP per GPU; P0 ÷ TDP = fit.intercept / tdpWatts.'),
          fit: {
            ...objectSchema({
              intercept: {
                ...numberSchema,
                description: 'P0, W/GPU at zero output (extrapolated).',
              },
              slope: { ...numberSchema, description: 'm, J per output token.' },
              rSquared: { type: ['number', 'null'] },
              n: integerSchema,
              xMin: numberSchema,
              xMax: numberSchema,
            }),
            type: ['object', 'null'],
          },
          reason: { type: 'string', enum: ['too-few-points'] },
          observations: arraySchema(
            objectSchema({
              x: { ...numberSchema, description: 'Output tok/s per allocated GPU.' },
              y: { ...numberSchema, description: 'Measured mean W/GPU.' },
              point: identitySchema,
            }),
          ),
        },
        ['reason'],
      ),
    ),
    powerBreakdowns: arraySchema(
      objectSchema({
        key: { type: 'string', description: 'hwKey|precision.' },
        hwKey: { type: 'string' },
        precision: { type: 'string' },
        label: { type: 'string', description: 'Chart legend label, e.g. B200 (vLLM) FP4.' },
        categories: arraySchema({
          type: 'string',
          enum: [...SYSTEM_POWER_CATEGORIES],
          description:
            'Parts with watts on at least one point, in stack order. gpu and measuredCpu are measured; the rest are modeled.',
        }),
        tdpWattsPerGpu: nullableNumber('Rated board TDP per GPU (reference, not a measurement).'),
        allInProvisionedWattsPerGpu: nullableNumber(
          'Registry all-in provisioned W/GPU, PUE included (reference, not a measurement).',
        ),
        modelRevision: { type: 'string', description: 'Pinned power_model commit.' },
        interactivityField: {
          type: 'string',
          description:
            'Interactivity field the points are placed on: the chart x-axis when it is an interactivity axis, otherwise median_intvty.',
        },
        points: arraySchema(
          resultRowSchema({
            concurrency: integerSchema,
            interactivity: {
              ...numberSchema,
              description: 'tok/s/user on interactivityField; points are sorted by it.',
            },
            configLabel: { type: 'string', description: 'Date, topology and recipe of the point.' },
            wattsPerGpu: objectSchema(
              Object.fromEntries(SYSTEM_POWER_CATEGORIES.map((key) => [key, numberSchema])),
            ),
            totalWattsPerGpu: { ...numberSchema, description: 'All in Measured W/GPU.' },
            pue: numberSchema,
            cpuBasis: {
              type: 'string',
              enum: ['measured', 'modeled'],
              description:
                '`measured` when validated socket telemetry replaces the modeled CPUs (Grace sockets on NVL72 trays, RAPL packages on fully measured x86 chassis); `modeled` otherwise, including partially allocated x86 chassis.',
            },
            chassisBasis: { type: 'string', enum: ['full', 'extrapolated'] },
            point: identitySchema,
          }),
        ),
      }),
    ),
    knownIssues: {
      ...arraySchema(
        objectSchemaWithOptional(
          {
            hwKey: stringSchema,
            precisions: arraySchema(stringSchema),
            affectedRuns: arraySchema(stringSchema),
            summary: stringSchema,
            filed: stringSchema,
            url: stringSchema,
            issueRef: stringSchema,
            points: arraySchema(
              objectSchemaWithOptional(
                {
                  source: {
                    ...stringSchema,
                    description: 'official, a comparison entry, or an unofficial run URL.',
                  },
                  id: integerSchema,
                  hwKey: stringSchema,
                  precision: stringSchema,
                  powerRole: { type: 'string', enum: ['prefill', 'decode'] },
                  concurrency: integerSchema,
                  date: stringSchema,
                  runId: { type: ['integer', 'null'] },
                  x: numberSchema,
                  y: numberSchema,
                },
                ['id', 'powerRole'],
              ),
            ),
          },
          ['precisions', 'affectedRuns'],
        ),
      ),
      description:
        'Known issues the chart annotates, each with the returned points it affects. Empty when none apply.',
    },
    previews: {
      ...arraySchema(
        objectSchema({
          id: stringSchema,
          hwKeys: arraySchema(stringSchema),
          title: stringSchema,
          titleZh: stringSchema,
          description: stringSchema,
          descriptionZh: stringSchema,
        }),
      ),
      description: 'Official preview notices for the returned official and comparison series.',
    },
    readings: {
      ...arraySchema(
        objectSchemaWithOptional(
          {
            at: numberSchema,
            curve: { ...stringSchema, description: 'Curve key accepted by readBaseline.' },
            source: stringSchema,
            hwKey: stringSchema,
            precision: stringSchema,
            powerRole: { type: ['string', 'null'] },
            label: stringSchema,
            date: { ...stringSchema, description: 'Snapshot date of the plotted curve.' },
            xMin: { ...numberSchema, description: 'Start of the measured range.' },
            xMax: { ...numberSchema, description: 'End of the measured range.' },
            value: nullableNumber('Curve value at `at`; null outside xMin to xMax.'),
            systemRank: {
              ...integerSchema,
              minimum: 1,
              description:
                'For interactivity with tokensPerDollarH, tokensPerDollarR or tpPerGpu. One-based rank by descending value at the same speed within one source. Only the highest finite reading per accelerator (hwKey before the first underscore) among the returned series gets a rank. Ties use ascending hwKey, precision and date in code-unit order.',
            },
            ratioToBaseline: nullableNumber(
              'value ÷ the baseline value at the same x; null when either is missing.',
            ),
            xMaxRatioToBaseline: nullableNumber(
              'xMax ÷ the baseline xMax: the horizontal ruler. Null without readBaseline.',
            ),
          },
          ['systemRank'],
        ),
      ),
      description:
        'With readAt only: one entry per x and drawn curve of two or more points. Curves run through the frontier (or the power envelope) even when optimal=false returns more points.',
    },
    breakdownComparison: objectSchema({
      at: numberSchema,
      maxRatio: {
        ...numberSchema,
        description: 'A line is compared only when at is within this factor of a measured point.',
      },
      interactivityField: stringSchema,
      modelRevision: stringSchema,
      rows: arraySchema(
        objectSchemaWithOptional(
          {
            key: { ...stringSchema, description: 'hwKey|precision, plus |run<N> on an overlay.' },
            hwKey: stringSchema,
            precision: stringSchema,
            label: stringSchema,
            runUrl: { type: ['string', 'null'], description: 'Unofficial run URL, or null.' },
            pinned: booleanSchema,
            concurrency: integerSchema,
            interactivity: { ...numberSchema, description: 'Interactivity of the measured point.' },
            configLabel: stringSchema,
            wattsPerGpu: objectSchema(
              Object.fromEntries(SYSTEM_POWER_CATEGORIES.map((key) => [key, numberSchema])),
            ),
            totalWattsPerGpu: numberSchema,
            itWattsPerGpu: { ...numberSchema, description: 'Total without the facility part.' },
            pue: numberSchema,
            cpuBasis: { type: 'string', enum: ['measured', 'modeled'] },
            chassisBasis: { type: 'string', enum: ['full', 'extrapolated'] },
            point: identitySchema,
          },
          ['configLabel'],
        ),
      ),
      outOfRange: arraySchema(
        objectSchema({
          key: stringSchema,
          interactivityMin: numberSchema,
          interactivityMax: numberSchema,
        }),
      ),
    }),
    headroom: objectSchema({
      interactivities: arraySchema(numberSchema),
      interactivityField: {
        type: 'string',
        description:
          'Interactivity field the cells are read on: the chart x-axis when it is an interactivity axis, otherwise median_intvty.',
      },
      rows: arraySchema(
        objectSchema({
          key: { type: 'string', description: 'hwKey|precision.' },
          hwKey: { type: 'string' },
          precision: { type: 'string' },
          label: { type: 'string', description: 'Chart legend label, e.g. B200 (vLLM) FP4.' },
          tdpWatts: { ...numberSchema, description: 'Rated board TDP per GPU from the registry.' },
          interactivityMin: numberSchema,
          interactivityMax: numberSchema,
          cells: arraySchema({
            oneOf: [
              objectSchema({
                interactivity: numberSchema,
                avgWatts: {
                  ...numberSchema,
                  description: 'Interpolated measured average W per chip.',
                },
                p90Watts: {
                  ...numberSchema,
                  description: 'Interpolated measured P90 fleet W per chip.',
                },
                percentTdpP90: { ...numberSchema, description: 'P90 ÷ TDP × 100.' },
                headroomPercent: { ...numberSchema, description: '100 − percentTdpP90.' },
                tpPerGpu: nullableNumber('Interpolated total (input + output) tok/s per GPU.'),
              }),
              { type: 'null' },
            ],
          }),
          rating: objectSchema({
            points: { ...numberSchema, description: 'Measured points on the line.' },
            minPercent: { ...numberSchema, description: 'Lowest average W ÷ TDP × 100.' },
            medianPercent: { ...numberSchema, description: 'Median average W ÷ TDP × 100.' },
            maxPercent: { ...numberSchema, description: 'Highest average W ÷ TDP × 100.' },
            maxP90Percent: { ...numberSchema, description: 'Highest P90 W ÷ TDP × 100.' },
          }),
        }),
      ),
    }),
    sizing: objectSchema({
      interactivity: numberSchema,
      interactivityField: { type: 'string' },
      headroomPercent: numberSchema,
      rows: arraySchema(
        objectSchema({
          key: { type: 'string', description: 'hwKey|precision.' },
          hwKey: { type: 'string' },
          precision: { type: 'string' },
          label: { type: 'string' },
          tdpWatts: { ...numberSchema, description: 'Rated board TDP per GPU from the registry.' },
          p90Watts: { ...numberSchema, description: 'Interpolated measured P90 W per GPU.' },
          p90PercentTdp: { ...numberSchema, description: 'P90 ÷ TDP × 100.' },
          gpusPerGwAtRating: { ...numberSchema, description: '1 GW ÷ TDP.' },
          gpusPerGw: { ...numberSchema, description: '1 GW ÷ (P90 × (1 + headroom)).' },
          gainPercent: {
            ...numberSchema,
            description: '(gpusPerGw ÷ gpusPerGwAtRating − 1) × 100.',
          },
          breakEvenHeadroomPercent: { ...numberSchema, description: '(TDP ÷ P90 − 1) × 100.' },
          tpPerGpu: {
            type: ['number', 'null'],
            description:
              'Interpolated total (input + output) tok/s per GPU at the sizing interactivity.',
          },
          tpPerMwAtRating: {
            type: ['number', 'null'],
            description:
              'tpPerGpu × 1 MW ÷ TDP: total tok/s per MW of GPU power sized at the rating.',
          },
          tpPerMw: {
            type: ['number', 'null'],
            description:
              'tpPerGpu × 1 MW ÷ (P90 × (1 + headroom)): total tok/s per MW of GPU power sized to measured power.',
          },
        }),
      ),
    }),
    pricing: { type: ['object', 'null'], additionalProperties: true },
    comparisons: arraySchema({
      type: 'object',
      properties: { tableRows: arraySchema(tableRowSchema) },
      additionalProperties: true,
    }),
    overlays: arraySchema({
      type: 'object',
      properties: { tableRows: arraySchema(tableRowSchema) },
      additionalProperties: true,
    }),
  },
  ['view', 'apiVersion', 'params', 'metric', 'xAxis', 'frontier', 'series', 'count'],
);

const responseExample = {
  view: 'inference',
  apiVersion: 'v1',
  params: {
    model: 'Kimi-K3',
    engine: null,
    scenario: 'agentic-traces',
    sequence: 'agentic-traces',
    precisions: ['fp4'],
    metric: 'y_tokensPerDollarH',
    role: 'all',
    xmode: 'interactivity',
    xstat: null,
    xmetric: 'p90_ttft',
    percentile: 'p90',
    date: null,
    runId: null,
    gpus: [],
    vendors: [],
    frameworks: [],
    deployment: [],
    spec: [],
    topologies: [],
    optimal: true,
    best: true,
    format: 'json',
    tcoBasis: 'external',
    chipBasis: 'pool',
    tokenBasis: 'total',
    memoryBasis: 'provisioned',
    power: [],
    allPoints: false,
    userCosts: {},
    userPowers: {},
    priceSource: 'normalized',
    utilization: 100,
    dates: [],
    unofficialrun: null,
    serviceCompare: false,
    serviceBaseline: null,
    serviceComparator: null,
    serviceTarget: null,
    roleShare: false,
    powerFit: false,
    powerBreakdown: false,
    headroom: false,
    sizing: false,
    sizingAt: null,
    sizingHeadroom: null,
  },
  metric: {
    key: 'tokensPerDollarH',
    configKey: 'y_tokensPerDollarH',
    label: 'Total Tokens per $1 TCO (tok/$)',
    labelZh: '每 1 美元 TCO 对应的总 token 数（tok/$）',
    unit: 'tok/$',
    polarity: 'higher',
    direction: 'upper_left',
  },
  xAxis: {
    mode: 'interactivity',
    statistic: 'p90',
    field: 'p90_intvty',
    label: 'P90 Interactivity (tok/s/user)',
  },
  frontier: { direction: 'upper_left', points: 82 },
  hardware: [{ key: 'gb300_dynamo-vllm', label: 'GB300 NVL72 (Dynamo vLLM)', vendor: 'NVIDIA' }],
  series: [
    {
      hwKey: 'gb300_dynamo-vllm',
      gpu: 'gb300',
      framework: 'dynamo-vllm',
      specMethod: 'mtp',
      label: 'GB300 NVL72 (Dynamo vLLM)',
      vendor: 'NVIDIA',
      deployment: 'mixed',
      kvOffload: true,
      bestPerSku: true,
      preview: false,
      points: [
        {
          id: 446754,
          precision: 'fp4',
          x: 34.188,
          y: 41399300,
          concurrency: 336,
          topologyKey:
            'PD|GPU=40|DP=?|TP=16|EP=16|PP=1|DCP=1|PCP=1|DPA=1|P-GPU=24|D-GPU=16|P-workers=3|D-workers=1|P-TP=8|P-EP=8|P-PP=1|P-DCP=1|P-PCP=1|P-DPA=0|offload=on',
          tp: 40,
          date: '2026-10-27',
          runId: 40239967341,
          frontier: true,
          bestPerSku: true,
          preview: false,
          parallelism: '3xTEP8+1xDEP16',
          dp: null,
          physicalChips: 40,
          prefillGpus: 24,
          decodeGpus: 16,
          prefillHw: null,
          decodeHw: null,
          p90TtftS: 7.08423,
          p90E2elS: 63.2155,
          metrics: {
            tokensPerDollarH: 41399300,
            tpPerGpu: 26564.6,
            outputTputPerGpu: 514.625,
            inputTputPerGpu: 43931.2,
          },
        },
      ],
    },
  ],
  count: 72,
  availableTopologies: [
    'PD|GPU=40|DP=?|TP=16|EP=16|PP=1|DCP=1|PCP=1|DPA=1|P-GPU=24|D-GPU=16|P-workers=3|D-workers=1|P-TP=8|P-EP=8|P-PP=1|P-DCP=1|P-PCP=1|P-DPA=0|offload=on',
  ],
  comparisons: [],
  overlays: [],
  pricing: {
    source: 'normalized',
    inputPerMillion: 1,
    cachedInputPerMillion: 0.1,
    outputPerMillion: 1,
  },
  knownIssues: [],
  previews: [
    {
      id: 'vera-rubin-official-preview',
      hwKeys: ['vr200_dynamo-vllm'],
      title: 'InferenceX Official Preview',
      titleZh: 'InferenceX 官方预览',
      description:
        'Vera Rubin NVL72 results are an official preview and may change as validation and publication continue.',
      descriptionZh: 'Vera Rubin NVL72 结果为官方预览；随着验证和发布工作的推进，数据可能会调整。',
    },
  ],
};

const responses: readonly ApiResponse[] = [
  {
    status: '200',
    description: text(
      'Chart-ready series grouped by hardware config, with frontier and best-per-SKU flags per point.',
      '按硬件配置分组的图表就绪序列，每个数据点带帕累托前沿与 best-per-SKU 标记。',
    ),
    schema: responseSchema,
    example: responseExample,
    mediaType: 'application/json',
    alternateRepresentations: [
      {
        mediaType: 'text/csv',
        schema: stringSchema,
        example:
          'source,hwKey,gpu,framework,specMethod,label,vendor,deployment,kvOffload,x,y,concurrency,topologyKey,tp,date,runId,frontier,bestPerSku,parallelism,dp,physicalChips,prefillGpus,decodeGpus,p90TtftS,p90E2elS,prefillHw,decodeHw,metric_tokensPerDollarH,metric_tpPerGpu,metric_outputTputPerGpu,metric_inputTputPerGpu\r\nofficial,gb300_dynamo-vllm,gb300,dynamo-vllm,mtp,GB300 NVL72 (Dynamo vLLM),NVIDIA,mixed,true,34.188,41399300,336,PD|GPU=40|DP=?|TP=16|EP=16|PP=1|DCP=1|PCP=1|DPA=1|P-GPU=24|D-GPU=16|P-workers=3|D-workers=1|P-TP=8|P-EP=8|P-PP=1|P-DCP=1|P-PCP=1|P-DPA=0|offload=on,40,2026-10-27,40239967341,true,true,3xTEP8+1xDEP16,,40,24,16,7.08423,63.2155,,,41399300,26564.6,514.625,43931.2',
      },
    ],
  },
  {
    status: '400',
    description: text(
      'A parameter is invalid. The body names the parameter and, for enums, lists the allowed values. An unknown topologies key lists the selection’s availableTopologies as allowed.',
      '参数无效。响应体会给出参数名，枚举参数还会列出允许的取值。topologies 含未知键时，allowed 列出当前选择的 availableTopologies。',
    ),
    schema: {
      type: 'object',
      properties: { error: stringSchema },
      required: ['error'],
      additionalProperties: true,
    },
    example: { error: 'Unknown xmode: bogus', param: 'xmode', allowed: X_MODE_ENUM },
    mediaType: 'application/json',
  },
  {
    status: '500',
    description: text('The benchmark query failed.', '基准数据查询失败。'),
    schema: {
      type: 'object',
      properties: { error: stringSchema },
      required: ['error'],
      additionalProperties: true,
    },
    example: { error: 'Internal server error' },
    mediaType: 'application/json',
  },
];

export const operations: ApiOperation[] = [
  {
    id: 'get-inference-view',
    group: VIEWS_GROUP,
    method: 'GET',
    path: '/api/v1/views/inference',
    summary: text('Get the main inference chart view', '获取主推理图表视图'),
    description: text(
      'MiniMax M4 preview series omit deployment fields, including topologyKey and tp. Returns the chart-ready series the /infx/inference scatter chart renders: per hardware config, x/y points at each measured concurrency for the selected metric, sequence, precisions and x-axis mode, with boundary and best-per-SKU flags computed by the same code the dashboard runs. Filters mirror the dashboard quick filters (gpus, vendors, framework families, deployment, spec). Use optimal=true for boundary points or best=true for the best series per GPU SKU. Measured-power boundaries follow the higher-power outer envelope: frontier.direction describes that boundary, while metric.direction remains the optimization direction used by best-per-SKU selection. All in Measured watts and energy support single_turn and AgentX rows with validated telemetry and supported topology; AgentX uses the power model’s agentic workload state without independent workload calibration. All in Measured adds tableRows with every GPU-valid observation in the selected scope and best-series selection (SKUs with no rankable estimate keep their rows), before optimal or axis clipping; unavailable estimates have y=null and a reason. series and count remain numeric chart points. tokenBasis and memoryBasis apply the dashboard token basis (i_tokens) and host memory basis (i_mem). Each point also carries the inference table columns: parallelism, dp, physicalChips, prefillGpus, decodeGpus, p90TtftS and p90E2elS, which format=csv exports as well. A point whose prefill and decode pools run on different chips also names them in prefillHw and decodeHw (null on every other point). knownIssues lists the accuracy issues the chart annotates with the affected points; preview and previews mark official preview results. In CSV, neither is added. Telemetry join: pass a point’s id to /api/v1/gpu-metrics-point/stats?id=<id>, take series[].artifact, then open /api/v1/views/gpu-metrics?runId=<runId>&artifact=<artifact> with the same point’s runId.',
      'MiniMax M4 预览结果不返回 topologyKey、tp 等部署字段。返回 /infx/inference 散点图所用的序列：按硬件配置分组，在所选指标、序列、精度与 x 轴模式下给出各并发档位的 x/y 数据点，并复用仪表板代码计算边界与 best-per-SKU 标记。筛选参数与仪表板快捷筛选一致（gpus、vendors、框架系列、部署模式、投机解码）。设置 optimal=true 可只保留边界点，best=true 可只保留每个 GPU SKU 的最优曲线。实测功耗使用较高功耗侧的外包络：frontier.direction 描述这一边界，metric.direction 则保留 best-per-SKU 选择所用的优化方向。整体实测功耗及能耗支持遥测已验证、拓扑受支持的 single_turn 和 AgentX 数据；AgentX 采用功耗模型的智能体工作负载状态，尚未针对该工作负载单独校准。整体实测指标另返回 tableRows，保留当前筛选范围和最优曲线选择内所有 GPU 遥测有效的观测点（没有可排名估算的 SKU 保留其全部观测点），不按 optimal 或坐标轴显示范围裁剪；估算不可用时 y 为 null，并给出原因。series 和 count 仍仅包含可绘制的数值点。tokenBasis 与 memoryBasis 对应仪表板的 token 口径（i_tokens）和主机内存口径（i_mem）。每个数据点还带有推理表格的列：parallelism、dp、physicalChips、prefillGpus、decodeGpus、p90TtftS 和 p90E2elS，format=csv 也导出这些列。预填充池与解码池使用不同芯片的数据点还会在 prefillHw 和 decodeHw 中给出两种芯片（其他数据点为 null）。 knownIssues 列出图表标注的已知问题及受影响的数据点；preview 与 previews 标记官方预览结果。CSV 不含这两类信息。 关联遥测数据：先用数据点的 id 请求 /api/v1/gpu-metrics-point/stats?id=<id>，取得 series[].artifact，再用同一数据点的 runId 请求 /api/v1/views/gpu-metrics?runId=<runId>&artifact=<artifact>。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters,
    responses,
    responseShapeName: 'InferenceView',
    curlUrl: `${API_BASE_URL}/api/v1/views/inference?model=Kimi-K3&metric=y_tokensPerDollarH&scenario=agentic-traces`,
  },
];
