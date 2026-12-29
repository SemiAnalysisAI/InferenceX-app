import type { ApiOperation, ApiResponse, ApiSchema } from '@/lib/api/api-documentation';
import {
  API_BASE_URL,
  DEFAULT_PRECISIONS_NOTE,
  DEFAULT_SCENARIO_NOTE,
  MODEL_PARAM_FORMS,
  MODEL_RELEASE_LINE_NOTE,
} from '@/lib/api/api-documentation-base';
import {
  text,
  queryParameter as parameter,
  parameterErrorSchema as errorSchema,
} from '@/lib/api/api-documentation-helpers';

const VIEWS_GROUP: ApiOperation['group'] = 'views';

const pointSourceProperties: Record<string, ApiSchema> = {
  date: { type: ['string', 'null'], description: 'Benchmark date of the measured run.' },
  runId: { type: ['integer', 'null'], description: 'GitHub Actions run ID.' },
  runUrl: { type: ['string', 'null'] },
  parallelism: {
    type: ['string', 'null'],
    description:
      'Parallelism label as the calculator tooltip shows it, e.g. TP 8 · EP 4 or DEP8. AGIP and a chip count where only the chip count is public; null where the layout is not published.',
  },
  disagg: {
    type: ['boolean', 'null'],
    description: 'Disaggregated prefill and decode. null where the layout is not published.',
  },
};
const pointSourceKeys = Object.keys(pointSourceProperties);

const nearestPointSchema: ApiSchema = {
  type: ['object', 'null'],
  properties: {
    interactivity: { type: 'number' },
    throughput: { type: 'number' },
    concurrency: { type: 'number' },
    precision: { type: ['string', 'null'] },
    theoreticalCacheHitRate: { type: ['number', 'null'] },
    ...pointSourceProperties,
  },
  additionalProperties: false,
};

const hardwareResultSchema: ApiSchema = {
  type: 'object',
  properties: {
    hwKey: { type: 'string' },
    resultKey: { type: 'string' },
    source: { type: 'string' },
    precision: { type: ['string', 'null'] },
    label: { type: 'string' },
    value: { type: 'number' },
    inputThroughput: { type: 'number' },
    outputThroughput: { type: 'number' },
    cost: {
      type: 'object',
      description:
        '$/M tokens on the selected costProvider. Every field is null when the hardware has no published rate for that tier; such hardware also gets a null fleet, and its costCap row keeps source, hwKey, resultKey, precision and label with maxInteractivity, throughput and concurrentUsers all null.',
      properties: {
        total: { type: ['number', 'null'] },
        input: { type: ['number', 'null'] },
        output: { type: ['number', 'null'] },
      },
      required: ['total', 'input', 'output'],
      additionalProperties: false,
    },
    tpPerMw: { type: 'number' },
    inputTpPerMw: { type: 'number' },
    outputTpPerMw: { type: 'number' },
    concurrency: { type: 'number' },
    cacheHitRate: { type: ['number', 'null'] },
    theoreticalCacheHitRate: {
      type: ['number', 'null'],
      description:
        'Cache hit rate an unlimited cache would reach on the trace, interpolated like cacheHitRate. null where the runs do not record it.',
    },
    inputTokenShare: { type: ['number', 'null'] },
    ...pointSourceProperties,
    clamped: {
      type: 'boolean',
      description:
        'The target is outside the range of measured runs, and the values are those of the nearest run on the frontier.',
    },
    clampedAbove: { type: 'boolean' },
    clampedBelow: { type: 'boolean' },
    nearest: {
      type: 'object',
      properties: { below: nearestPointSchema, above: nearestPointSchema },
      required: ['below', 'above'],
      additionalProperties: false,
    },
    fleet: {
      type: ['object', 'null'],
      description:
        'Present only when mw is set. null when the fleet cannot be sized or the hardware has no published rate for the selected costProvider.',
      properties: {
        chips: { type: 'number' },
        totalTokPerSec: {
          type: 'number',
          description:
            'Fleet tokens per second of the selected costType. For costType input or output on a disaggregated result the per-pool rate is rebased to every chip of the deployment through the measured token mix, so only the prefill or decode chips are counted.',
        },
        concurrentUsers: { type: 'number' },
        costPerHour: { type: 'number' },
        costPerMonth: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  required: [
    'hwKey',
    'resultKey',
    'precision',
    'label',
    'value',
    'inputThroughput',
    'outputThroughput',
    'cost',
    'tpPerMw',
    'inputTpPerMw',
    'outputTpPerMw',
    'concurrency',
    'cacheHitRate',
    'theoreticalCacheHitRate',
    'inputTokenShare',
    ...pointSourceKeys,
    'clamped',
    'clampedAbove',
    'clampedBelow',
    'nearest',
  ],
  additionalProperties: false,
};

const responseSchema: ApiSchema = {
  type: 'object',
  properties: {
    view: { type: 'string', enum: ['calculator'] },
    apiVersion: { type: 'string', enum: ['v1'] },
    generatedAt: {
      type: ['string', 'null'],
      description: 'Latest run date among the rows the view was computed from.',
    },
    params: { type: 'object', additionalProperties: true },
    interactivityRange: {
      type: ['object', 'null'],
      description:
        'Whole-number interactivity span of every measured point in the selection, before the gpus filter: the limits of the dashboard target slider, tok/s/user. null without measurements.',
      properties: { min: { type: 'number' }, max: { type: 'number' } },
      required: ['min', 'max'],
      additionalProperties: false,
    },
    hardware: {
      type: 'array',
      description:
        'date, runId, runUrl, parallelism and disagg describe the first of the nearest measured points; nearest carries them for each point.',
      items: hardwareResultSchema,
    },
    costCap: {
      type: 'array',
      description: 'Present only when costcap is set.',
      items: {
        type: 'object',
        properties: {
          source: {
            type: 'string',
            description: 'official, or the run URL of an unofficialrun overlay.',
          },
          hwKey: { type: 'string' },
          resultKey: { type: 'string' },
          precision: { type: ['string', 'null'] },
          label: { type: 'string' },
          maxInteractivity: { type: ['number', 'null'] },
          throughput: { type: ['number', 'null'] },
          concurrentUsers: { type: ['number', 'null'] },
        },
        required: [
          'source',
          'hwKey',
          'resultKey',
          'precision',
          'label',
          'maxInteractivity',
          'throughput',
          'concurrentUsers',
        ],
        additionalProperties: false,
      },
    },
    count: { type: 'integer' },
  },
  required: [
    'view',
    'apiVersion',
    'generatedAt',
    'params',
    'interactivityRange',
    'hardware',
    'count',
  ],
  additionalProperties: false,
};

const examplePointSource = {
  date: '2026-08-20',
  runId: 17111111111,
  runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/17111111111',
  parallelism: 'TP 8',
  disagg: false,
};

const successExample = {
  view: 'calculator',
  apiVersion: 'v1',
  generatedAt: '2026-08-20',
  params: {
    model: 'DeepSeek-V4-Pro',
    scenario: '1k/1k',
    sequence: '1k/1k',
    precisions: ['fp4'],
    target: 35,
    mode: 'interactivity-to-throughput',
    costProvider: 'costh',
    costType: 'total',
    percentile: 'p90',
    gpus: [],
    format: 'json',
  },
  interactivityRange: { min: 12, max: 180 },
  hardware: [
    {
      source: 'official',
      hwKey: 'b300_sglang',
      resultKey: 'b300_sglang',
      precision: 'fp4',
      label: 'B300 (SGLang)',
      value: 1234.5,
      inputThroughput: 820.1,
      outputThroughput: 414.4,
      cost: { total: 1.21, input: 1.83, output: 3.62 },
      tpPerMw: 890123.4,
      inputTpPerMw: 591234.5,
      outputTpPerMw: 298888.9,
      concurrency: 24,
      cacheHitRate: null,
      theoreticalCacheHitRate: null,
      inputTokenShare: 0.5,
      ...examplePointSource,
      clamped: false,
      clampedAbove: false,
      clampedBelow: false,
      nearest: {
        below: {
          interactivity: 30,
          throughput: 1500,
          concurrency: 32,
          precision: 'fp4',
          theoreticalCacheHitRate: null,
          ...examplePointSource,
        },
        above: {
          interactivity: 50,
          throughput: 900,
          concurrency: 16,
          precision: 'fp4',
          theoreticalCacheHitRate: null,
          ...examplePointSource,
        },
      },
    },
  ],
  count: 1,
};

const successResponse: ApiResponse = {
  status: '200',
  description: text(
    'Steffen–Hermite interpolated operating point per hardware config at the requested target.',
    '每个硬件配置在所请求目标下经 Steffen–Hermite 插值得到的工作点。',
  ),
  schema: responseSchema,
  example: successExample,
  mediaType: 'application/json',
  alternateRepresentations: [
    {
      mediaType: 'text/csv',
      schema: {
        type: 'string',
        description:
          'One flat row per hardware result, or one costCap row per configuration with table=costCap.',
      },
      example:
        'hwKey,source,resultKey,precision,label,value,inputThroughput,outputThroughput,costTotal,costInput,costOutput,tpPerMw,concurrency,clamped,clampedAbove,clampedBelow,cacheHitRate,theoreticalCacheHitRate,inputTokenShare,date,runId,runUrl,parallelism,disagg\nb300_sglang,official,b300_sglang,fp4,B300 (SGLang),1234.5,820.1,414.4,1.21,1.83,3.62,890123.4,24,false,false,false,,,0.5,2026-08-20,17111111111,https://github.com/SemiAnalysisAI/InferenceX/actions/runs/17111111111,TP 8,false',
    },
  ],
};

export const operations: ApiOperation[] = [
  {
    id: 'get-calculator-view',
    group: VIEWS_GROUP,
    method: 'GET',
    path: '/api/v1/views/calculator',
    summary: text('Interpolated calculator operating points', '插值计算器工作点'),
    description: text(
      'Computes the throughput calculator server-side: benchmark sweeps are grouped per hardware config, reduced to their Pareto frontier, and read at the requested target with the same monotone Steffen–Hermite interpolation the dashboard uses. Optionally sizes a fixed-power fleet per config (mw) and reports each config’s maximum interactivity under a $/M-token cost cap (costcap). Each result links the measured points it is interpolated between: run, date, parallelism and disaggregation. interactivityRange gives the measured span a target can fall in.',
      '在服务端计算吞吐计算器：基准测试扫描按硬件配置分组，取帕累托前沿，并用与仪表盘相同的单调 Steffen–Hermite 插值在所请求目标处求值。可选地按固定功率为每个配置估算集群规模（mw），并给出每个配置在 $/M token 成本上限内的最大交互性（costcap）。每个结果附带插值所用实测点的来源 run、日期、并行配置和是否采用 PD 分离。interactivityRange 给出目标值可取的实测范围。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      parameter(
        'model',
        true,
        'string',
        `${MODEL_PARAM_FORMS.en} ${MODEL_RELEASE_LINE_NOTE.en}`,
        `${MODEL_PARAM_FORMS.zh}${MODEL_RELEASE_LINE_NOTE.zh}`,
        { type: 'string' },
        'DeepSeek-V4-Pro',
      ),
      parameter(
        'scenario',
        false,
        'enum',
        `Workload scenario. Accepts 1k/1k, 1k/8k, 8k/1k (or hyphenated forms) and agentic-traces (alias agentic). ${DEFAULT_SCENARIO_NOTE.en}`,
        `工作负载场景。支持 1k/1k、1k/8k、8k/1k（或连字符形式）以及 agentic-traces（别名 agentic）。${DEFAULT_SCENARIO_NOTE.zh}`,
        { type: 'string' },
        '1k/1k',
      ),
      parameter(
        'sequence',
        false,
        'enum',
        'Older name of scenario, still accepted. scenario takes precedence when both are sent, and params returns the resolved value under both names.',
        'scenario 的旧参数名，仍可使用。两者同时传入时以 scenario 为准；解析后的值在 params 中以两个名称同时返回。',
        { type: 'string' },
        '1k/1k',
      ),
      parameter(
        'precisions',
        false,
        'CSV list',
        `Comma-separated precisions. ${DEFAULT_PRECISIONS_NOTE.en} The default also includes precisions present in unofficial-run overlays.`,
        `以逗号分隔的精度列表。${DEFAULT_PRECISIONS_NOTE.zh}默认选择还会纳入 unofficial-run 叠加数据中的精度。`,
        { type: 'string' },
        'fp4,fp8',
      ),
      parameter(
        'target',
        false,
        'number',
        'Target value on the input axis: interactivity in tok/s/user, or throughput in tok/s/GPU when mode is throughput-to-interactivity.',
        '输入轴上的目标值：交互性（tok/s/user）；当 mode 为 throughput-to-interactivity 时为吞吐（tok/s/GPU）。',
        { type: 'number', default: 35, minimum: 0 },
        35,
      ),
      parameter(
        'mode',
        false,
        'enum',
        'Interpolation direction.',
        '插值方向。',
        {
          type: 'string',
          enum: ['interactivity-to-throughput', 'throughput-to-interactivity'],
          default: 'interactivity-to-throughput',
        },
        'interactivity-to-throughput',
      ),
      parameter(
        'costProvider',
        false,
        'enum',
        'Cost basis: costh (owning) or costr (renting), with tcoBasis selecting internal or external assumptions.',
        '成本口径：costh（自有）或 costr（租赁）；tcoBasis 选择 internal 或 external 假设。',
        { type: 'string', enum: ['costh', 'costr'], default: 'costh' },
        'costh',
      ),
      parameter(
        'costType',
        false,
        'enum',
        'Token basis for cost and throughput fields.',
        '成本与吞吐字段所用的 token 口径。',
        { type: 'string', enum: ['total', 'input', 'output'], default: 'total' },
        'total',
      ),
      parameter(
        'percentile',
        false,
        'enum',
        'Interactivity percentile for agentic traces; fixed sequences use the median.',
        'agentic traces 的交互性分位数；固定序列使用中位数。',
        { type: 'string', enum: ['p75', 'p90'], default: 'p90' },
        'p90',
      ),
      parameter(
        'mw',
        false,
        'number',
        'Facility power budget in MW. When set, each result carries a fleet block (chips, total tok/s, concurrent users, cost).',
        '设施功率预算（MW）。设置后每个结果附带 fleet 字段（芯片数、总 tok/s、并发用户数、成本）。',
        { type: 'number', minimum: 0 },
        100,
      ),
      parameter(
        'table',
        false,
        'enum',
        'Rows of the CSV: hardware (default), or costCap for the cost-cap rows. costCap requires format=csv and costcap; other combinations return 400. JSON carries costCap whenever costcap is set.',
        'CSV 导出的数据行：hardware（默认），或 costCap（成本上限结果）。costCap 须同时传入 format=csv 与 costcap，否则返回 400。设置 costcap 后，JSON 响应始终包含 costCap。',
        { type: 'string', enum: ['hardware', 'costCap'], default: 'hardware' },
        'costCap',
      ),
      parameter(
        'costcap',
        false,
        'number',
        'Cost cap in $/M tokens. When set, the response carries a costCap section with each config’s maximum interactivity under the cap.',
        '成本上限（$/M token）。设置后响应附带 costCap 部分，给出各配置在上限内的最大交互性。',
        { type: 'number', minimum: 0 },
        2.5,
      ),
      parameter(
        'date',
        false,
        'date',
        'Use data on or before YYYY-MM-DD. Omit for latest.',
        '使用 YYYY-MM-DD 当日或之前的数据。省略则使用最新数据。',
        { type: 'string', format: 'date' },
        '2026-08-08',
      ),
      parameter(
        'runId',
        false,
        'string',
        'Numeric GitHub workflow run id to pin the snapshot to.',
        '用于固定数据快照的 GitHub workflow 运行编号（数字）。',
        { type: 'string', pattern: String.raw`^-?[1-9]\d*$` },
        '123456789',
      ),
      parameter(
        'gpus',
        false,
        'CSV list',
        'Comma-separated hardware keys; matches a full hwKey (b300_sglang) or a base chip (b300).',
        '以逗号分隔的硬件键；可匹配完整 hwKey（b300_sglang）或基础芯片（b300）。',
        { type: 'string' },
        'b300,mi355x',
      ),
      parameter(
        'format',
        false,
        'enum',
        'Response encoding.',
        '响应编码。',
        { type: 'string', enum: ['json', 'csv'], default: 'json' },
        'json',
      ),
    ],
    responses: [
      successResponse,
      {
        status: '400',
        description: text(
          'Invalid parameter. The body names the parameter and, for enums, the allowed values.',
          '参数无效。响应体给出参数名；枚举类参数还会给出允许的取值。',
        ),
        schema: errorSchema,
        example: {
          error: 'Unknown mode: sideways',
          param: 'mode',
          allowed: ['interactivity-to-throughput', 'throughput-to-interactivity'],
        },
        mediaType: 'application/json',
      },
      {
        status: '500',
        description: text('Calculator view failed.', '计算器视图构建失败。'),
        schema: errorSchema,
        example: { error: 'Internal server error' },
        mediaType: 'application/json',
      },
    ],
    responseShapeName: 'CalculatorView',
    curlUrl: `${API_BASE_URL}/api/v1/views/calculator?model=DeepSeek-V4-Pro&scenario=1k/1k`,
  },
];
