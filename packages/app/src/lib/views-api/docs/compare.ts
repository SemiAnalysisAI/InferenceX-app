import { TOKEN_SCENARIO_KEYS } from '@semianalysisai/inferencex-constants';

import { PRECISION_SLUG_ORDER, SPEC_METHODS_ACTIVE } from '@/lib/compare/compare-variant-slug';

import type {
  ApiOperation,
  ApiParameter,
  ApiResponse,
  ApiSchema,
} from '@/lib/api/api-documentation';
import {
  API_BASE_URL,
  MODEL_PARAM_FORMS,
  MODEL_RELEASE_LINE_NOTE,
} from '@/lib/api/api-documentation-base';
import {
  text,
  stringSchema,
  numberSchema,
  integerSchema,
  booleanSchema,
  errorSchema,
  objectSchema,
  arraySchema,
  nullableStringSchema as nullableString,
  nullableNumberSchema as nullableNumber,
} from '@/lib/api/api-documentation-helpers';

const VIEWS_GROUP: ApiOperation['group'] = 'views';

const parameters: readonly ApiParameter[] = [
  {
    name: 'slug',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Slug of any compare page: two GPUs (<model>-<gpuA>-vs-<gpuB>), two precisions on one GPU (<model>-<gpu>-<precA>-vs-<precB>, e.g. deepseek-r1-b200-fp4-vs-fp8), or speculative decoding on and off (<model>-<gpu>-<precision>-<method>-vs-none, e.g. deepseek-r1-b200-fp4-mtp-vs-none). model+gpus or model+gpu can replace it. The order of the sides is canonicalized like the page redirect. A request with no selector lists every slug with data in available.',
      '任一对比页的 slug：两款 GPU（<model>-<gpuA>-vs-<gpuB>）、同一 GPU 上的两种精度（<model>-<gpu>-<precA>-vs-<precB>，例如 deepseek-r1-b200-fp4-vs-fp8），或启用与关闭投机解码（<model>-<gpu>-<precision>-<method>-vs-none，例如 deepseek-r1-b200-fp4-mtp-vs-none）。也可以改用 model+gpus 或 model+gpu。双方顺序会像页面跳转一样归一化。不带任何选择参数的请求会在 available 中列出所有有数据的 slug。',
    ),
    schema: stringSchema,
    example: 'deepseek-v4-b200-vs-mi355x',
  },
  {
    name: 'model',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      `${MODEL_PARAM_FORMS.en} ${MODEL_RELEASE_LINE_NOTE.en} Use together with gpus or gpu as an alternative to slug. Muse Spark 1.3/Open retains the API identifier Muse-Spark-Open and slug muse-spark-open; model.label is Muse Spark 1.3/Open 816B. Its measurements use Open checkpoints, not Meta’s hosted 1.3 service.`,
      `${MODEL_PARAM_FORMS.zh}${MODEL_RELEASE_LINE_NOTE.zh}与 gpus 或 gpu 搭配使用，可替代 slug。Muse Spark 1.3/Open 保留 API 标识符 Muse-Spark-Open 和 slug muse-spark-open；model.label 为 Muse Spark 1.3/Open 816B。实测结果使用 Open checkpoint，不代表 Meta 托管的 1.3 服务。`,
    ),
    schema: stringSchema,
    example: 'DeepSeek-V4-Pro',
  },
  {
    name: 'gpus',
    location: 'query',
    required: false,
    type: 'CSV GPU list',
    description: text(
      'Exactly 2 distinct GPU base keys, comma-separated (e.g. b200,mi355x). Unknown keys return 400 with the allowed list.',
      '恰好 2 个不同的 GPU 基础键，以逗号分隔（例如 b200,mi355x）。未知键返回 400 并列出允许的取值。',
    ),
    schema: { type: 'string', pattern: '^[a-z0-9_]+,[a-z0-9_]+$' },
    example: 'b200,mi355x',
  },
  {
    name: 'gpu',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'One GPU base key, for a comparison on a single GPU. Needs model, and either precisions with exactly 2 entries (precision comparison) or precision plus specMethod (speculative decoding comparison). Cannot be combined with slug or gpus.',
      '单个 GPU 基础键，用于同一 GPU 上的对比。需同时传入 model，并搭配恰好 2 项的 precisions（精度对比），或 precision 加 specMethod（投机解码对比）。不能与 slug 或 gpus 同时使用。',
    ),
    schema: { type: 'string', pattern: '^[a-z0-9_]+$' },
    example: 'b200',
  },
  {
    name: 'precision',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Precision of a speculative decoding comparison. Used with model, gpu and specMethod.',
      '投机解码对比所用的精度，与 model、gpu 和 specMethod 搭配使用。',
    ),
    schema: { type: 'string', enum: PRECISION_SLUG_ORDER },
    example: 'fp4',
  },
  {
    name: 'specMethod',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Speculative decoding method compared against running without one. Used with model, gpu and precision.',
      '与不启用投机解码相比较的投机解码方法，与 model、gpu 和 precision 搭配使用。',
    ),
    schema: { type: 'string', enum: [...SPEC_METHODS_ACTIVE] },
    example: 'mtp',
  },
  {
    name: 'precisions',
    location: 'query',
    required: false,
    type: 'CSV precision list',
    description: text(
      'Comma-separated precisions. With two GPUs it is the page precision control: both sides use every listed precision and every engine, and each value is the best of them at its tier. Precisions without data for the scenario are ignored, and when none has data an available one is used; precisions in the response lists the ones applied. With gpu it names the two precisions to compare. Default: the page default.',
      '逗号分隔的精度列表。对比两款 GPU 时，它相当于页面上的精度控件：双方均纳入所列的全部精度和所有引擎，每个数值取其中在该档位表现最好的一个。所选场景下没有数据的精度会被忽略；若全部没有数据，则改用可用精度。响应中的 precisions 给出实际采用的精度。与 gpu 搭配时，它指定要对比的两种精度。默认为页面默认值。',
    ),
    schema: { type: 'string', description: 'Comma-separated list' },
    example: 'fp4,fp8',
  },
  {
    name: 'date',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Reads the results as they stood on this date, YYYY-MM-DD: each configuration uses its latest run on or before it. The default scenario and precision are still those of the latest page. Default: the latest results.',
      '按该日期（YYYY-MM-DD）当时的结果读取：每个配置采用当日或之前最近的一次测试。默认场景与精度仍取自最新页面。默认为最新结果。',
    ),
    schema: { type: 'string', format: 'date' },
    example: '2026-08-01',
  },
  {
    name: 'scenario',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Workload sequence. Aliases: 8k-1k, 1k-1k, 1k-8k, agentic. Default: the pair default the page picks (AgentX-featured models fall back to agentic-traces, others to 8k/1k).',
      '工作负载序列。别名：8k-1k、1k-1k、1k-8k、agentic。默认为页面选取的组合默认值（AgentX 精选模型回退到 agentic-traces，其余为 8k/1k）。',
    ),
    schema: { type: 'string', enum: TOKEN_SCENARIO_KEYS },
    example: '8k/1k',
  },
  {
    name: 'variant',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'View variant. per-dollar switches the winner/delta basis from throughput to $/M tokens; precision adds a per-precision head-to-head summary; spec-decode adds a per-speculative-decoding-method breakdown for any scenario, AgentX included. Comparisons on a single GPU accept only default and per-dollar.',
      '视图变体。per-dollar 将胜负与差值的比较基准从吞吐切换为每百万 token 成本；precision 增加按精度的对比摘要；spec-decode 增加按投机解码方法的拆分，适用于包括 AgentX 在内的所有场景。单 GPU 对比仅支持 default 和 per-dollar。',
    ),
    schema: {
      type: 'string',
      enum: ['default', 'per-dollar', 'precision', 'spec-decode'],
      default: 'default',
    },
    example: 'per-dollar',
  },
  {
    name: 'tiers',
    location: 'query',
    required: false,
    type: 'CSV number list',
    description: text(
      'Custom interactivity targets (tok/s/user), comma-separated, max 12. Default: the 3 page targets spanning the shared measured range. Requested tiers outside the measured range are dropped.',
      '自定义交互性目标（每用户 tok/s），逗号分隔，最多 12 个。默认为页面在共同测量范围内选取的 3 个目标。超出测量范围的档位会被忽略。',
    ),
    schema: { type: 'string' },
    example: '25,50,75',
  },
  {
    name: 'format',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Response format. CSV returns one flat row per tier, or one per available comparison when there is no selector.',
      '响应格式。CSV 为每个档位返回一行平面数据；不带选择参数时，每个可用对比返回一行。',
    ),
    schema: { type: 'string', enum: ['json', 'csv'], default: 'json' },
    example: 'json',
  },
];

const cellSchema: ApiSchema = {
  type: ['object', 'null'],
  properties: {
    hardware: stringSchema,
    configKey: stringSchema,
    throughputPerGpu: numberSchema,
    inputThroughputPerGpu: numberSchema,
    outputThroughputPerGpu: numberSchema,
    costPerMtok: nullableNumber,
    costPerMtokInput: nullableNumber,
    costPerMtokOutput: nullableNumber,
    throughputPerMw: numberSchema,
    concurrency: numberSchema,
    precision: nullableString,
    clamped: booleanSchema,
  },
  additionalProperties: false,
};

const headToHeadSchema: ApiSchema = {
  type: ['object', 'null'],
  properties: {
    faster: stringSchema,
    slower: stringSchema,
    tputPct: numberSchema,
    cheaper: stringSchema,
    pricier: stringSchema,
    costPct: numberSchema,
  },
  additionalProperties: false,
};

const summarySideSchema: ApiSchema = {
  type: 'object',
  properties: {
    hardware: stringSchema,
    configCount: integerSchema,
    bestThroughputPerGpu: nullableNumber,
    bestMedianTtft: nullableNumber,
    bestMedianTpot: nullableNumber,
  },
  additionalProperties: true,
};

const sideSchema = objectSchema({
  id: stringSchema,
  label: stringSchema,
  hardware: stringSchema,
  precision: nullableString,
  specMethod: nullableString,
});

const kindSchema: ApiSchema = { type: 'string', enum: ['gpu', 'precision', 'spec-decode'] };

const availableSchema: ApiSchema = objectSchema({
  view: { type: 'string', enum: ['compare'] },
  apiVersion: { type: 'string', enum: ['v1'] },
  generatedAt: { ...nullableString, format: 'date' },
  params: objectSchema({ format: { type: 'string', enum: ['json', 'csv'] } }),
  available: arraySchema(
    objectSchema({
      kind: kindSchema,
      slug: stringSchema,
      model: stringSchema,
      gpus: arraySchema(stringSchema),
      precisions: arraySchema(stringSchema),
      specMethod: nullableString,
    }),
  ),
});

const comparisonSchema: ApiSchema = objectSchema({
  view: { type: 'string', enum: ['compare'] },
  apiVersion: { type: 'string', enum: ['v1'] },
  generatedAt: { ...nullableString, format: 'date' },
  params: {
    type: 'object',
    properties: {
      slug: stringSchema,
      model: stringSchema,
      gpus: arraySchema(stringSchema),
      scenario: stringSchema,
      variant: stringSchema,
      tiers: { oneOf: [{ type: 'string', enum: ['default'] }, arraySchema(numberSchema)] },
      date: { ...nullableString, format: 'date' },
      precisions: { oneOf: [{ type: 'string', enum: ['default'] }, arraySchema(stringSchema)] },
      format: { type: 'string', enum: ['json', 'csv'] },
    },
    additionalProperties: false,
  },
  model: objectSchema({
    slug: stringSchema,
    displayName: stringSchema,
    label: stringSchema,
  }),
  comparison: objectSchema({ kind: kindSchema, a: sideSchema, b: sideSchema }),
  gpus: arraySchema(stringSchema),
  scenario: nullableString,
  precision: nullableString,
  precisions: arraySchema(stringSchema),
  variant: stringSchema,
  tiers: arraySchema(numberSchema),
  interactivityRange: objectSchema({ min: numberSchema, max: numberSchema }),
  dataRange: objectSchema({ oldest: nullableString, newest: nullableString }),
  table: arraySchema(
    objectSchema({
      tier: numberSchema,
      a: cellSchema,
      b: cellSchema,
      basis: { type: 'string', enum: ['throughputPerGpu', 'costPerMtok'] },
      deltaPct: nullableNumber,
      winner: nullableString,
    }),
  ),
  summary: {
    type: 'object',
    properties: {
      a: summarySideSchema,
      b: summarySideSchema,
      headToHead: headToHeadSchema,
      byPrecision: arraySchema(
        objectSchema({
          precision: stringSchema,
          tiers: arraySchema(numberSchema),
          headToHead: headToHeadSchema,
        }),
      ),
      bySpecDecode: arraySchema(
        objectSchema({
          specMethod: stringSchema,
          tier: numberSchema,
          a: cellSchema,
          b: cellSchema,
        }),
      ),
    },
    required: ['a', 'b', 'headToHead'],
    additionalProperties: false,
  },
});

const responseSchema: ApiSchema = { oneOf: [comparisonSchema, availableSchema] };

const responseExample = {
  view: 'compare',
  apiVersion: 'v1',
  generatedAt: '2026-10-29',
  params: {
    slug: 'deepseek-v4-b200-vs-mi355x',
    model: 'DeepSeek-V4-Pro',
    gpus: ['b200', 'mi355x'],
    scenario: 'auto',
    variant: 'default',
    tiers: 'default',
    date: null,
    precisions: 'default',
    format: 'json',
  },
  model: {
    slug: 'deepseek-v4',
    displayName: 'DeepSeek-V4-Pro',
    label: 'DeepSeek V4 Pro 0813 1.6T',
  },
  comparison: {
    kind: 'gpu',
    a: { id: 'b200', label: 'B200', hardware: 'b200', precision: null, specMethod: null },
    b: { id: 'mi355x', label: 'MI355X', hardware: 'mi355x', precision: null, specMethod: null },
  },
  gpus: ['b200', 'mi355x'],
  scenario: 'agentic-traces',
  precision: 'fp4',
  precisions: ['fp4'],
  variant: 'default',
  tiers: [80, 136, 192],
  interactivityRange: { min: 24, max: 248 },
  dataRange: { oldest: '2026-04-25', newest: '2026-10-29' },
  table: [
    {
      tier: 136,
      a: {
        hardware: 'b200',
        configKey: 'b200_dynamo-sglang',
        throughputPerGpu: 18842.3,
        inputThroughputPerGpu: 35992,
        outputThroughputPerGpu: 246.591,
        costPerMtok: 0.0255041,
        costPerMtokInput: 0.0133517,
        costPerMtokOutput: 1.9488,
        throughputPerMw: 11018900,
        concurrency: 41,
        precision: 'fp4',
        clamped: false,
      },
      b: {
        hardware: 'mi355x',
        configKey: 'mi355x_mori-sglang',
        throughputPerGpu: 20460.2,
        inputThroughputPerGpu: 62390.7,
        outputThroughputPerGpu: 191.337,
        costPerMtok: 0.0203647,
        costPerMtokInput: 0.00667835,
        costPerMtokOutput: 2.17766,
        throughputPerMw: 9789570,
        concurrency: 39,
        precision: 'fp4',
        clamped: false,
      },
      basis: 'throughputPerGpu',
      deltaPct: -7.9,
      winner: 'mi355x',
    },
  ],
  summary: {
    a: {
      hardware: 'b200',
      configCount: 179,
      bestThroughputPerGpu: 67931.5,
      bestMedianTtft: 0.0767156,
      bestMedianTpot: 0.00324,
    },
    b: {
      hardware: 'mi355x',
      configCount: 235,
      bestThroughputPerGpu: 88430,
      bestMedianTtft: 0.147162,
      bestMedianTpot: 0.00353,
    },
    headToHead: {
      faster: 'MI355X',
      slower: 'B200',
      tputPct: 9,
      cheaper: 'MI355X',
      pricier: 'B200',
      costPct: 25,
    },
  },
};

const responses: readonly ApiResponse[] = [
  {
    status: '200',
    description: text(
      'Head-to-head interpolated table for the two sides at the effective scenario and precision, plus per-side summaries. comparison describes the sides, and winner names one by its id: a GPU key, a precision, or a speculative decoding method (none when off). precisions lists the precisions applied, and precision is null when there is more than one. Each side is read off the line of its best engine and precision at the tier, named by configKey and precision. A side is null at a tier faster than all of its runs. Costs are null for a chip with no published rate, which leaves the per-dollar winner null. A request with no selector returns available, every comparison with data and its slug.',
      '在生效场景与精度下双方的逐档位插值对比表，以及双方摘要。comparison 描述对比双方，winner 以其 id 标明胜者：GPU 键、精度或投机解码方法（关闭时为 none）。precisions 列出实际采用的精度，多于一种时 precision 为 null。每一方的数值取自其在该档位表现最好的引擎与精度所对应的曲线，由 configKey 和 precision 标明。若某一方的所有实测结果都达不到该档位的速度，则该方为 null。没有公开价格的芯片，其成本为 null，此时 per-dollar 的 winner 也为 null。不带选择参数的请求返回 available，即所有有数据的对比及其 slug。',
    ),
    schema: responseSchema,
    example: responseExample,
    mediaType: 'application/json',
    alternateRepresentations: [
      {
        mediaType: 'text/csv',
        schema: stringSchema,
        example:
          'model,scenario,tier,basis,delta_pct,winner,a_hardware,a_throughput_per_gpu,a_cost_per_mtok,a_concurrency,a_clamped,b_hardware,b_throughput_per_gpu,b_cost_per_mtok,b_concurrency,b_clamped,a_side,b_side\r\nDeepSeek-V4-Pro,agentic-traces,136,throughputPerGpu,-7.9,mi355x,b200,18842.3,0.0255041,41,false,mi355x,20460.2,0.0203647,39,false,b200,mi355x',
      },
    ],
  },
  {
    status: '400',
    description: text(
      'The slug, model, gpus, gpu, precision, specMethod, precisions, date, scenario, variant, tiers, or format value is invalid, or the selectors conflict or are incomplete. The body names the parameter and lists the allowed values where applicable.',
      'slug、model、gpus、gpu、precision、specMethod、precisions、date、scenario、variant、tiers 或 format 参数无效，或选择参数互相冲突、不完整。响应体会指出参数名，并在适用时列出允许的取值。',
    ),
    schema: errorSchema,
    example: {
      error:
        'Unknown compare slug: not-a-pair. Expected <model>-<gpuA>-vs-<gpuB>, e.g. deepseek-v4-b200-vs-mi355x.',
      param: 'slug',
    },
    mediaType: 'application/json',
  },
  {
    status: '500',
    description: text('The comparison assembly failed.', '对比数据组装失败。'),
    schema: errorSchema,
    example: { error: 'Internal server error' },
    mediaType: 'application/json',
  },
];

export const operations: ApiOperation[] = [
  {
    id: 'get-compare-view',
    group: VIEWS_GROUP,
    method: 'GET',
    path: '/api/v1/views/compare',
    summary: text('Get a comparison view', '获取对比视图'),
    description: text(
      'Returns a /compare, /compare-per-dollar, /compare-precision or /compare-spec-decode page as data: for one model and two GPUs, two precisions on one GPU, or speculative decoding on and off, interpolated throughput, cost, and efficiency at each interactivity tier from the same pipeline the page renders, with a per-tier winner and an overall head-to-head summary. Supports custom tiers, a past date, a precision selection, and per-dollar, precision, and spec-decode variants. With no selector it lists the comparisons that have data.',
      '以数据形式返回 /compare、/compare-per-dollar、/compare-precision 或 /compare-spec-decode 页面：针对一个模型的两款 GPU、同一 GPU 上的两种精度，或启用与关闭投机解码，使用与页面相同的插值管线给出各交互性档位下的吞吐、成本和能效，并标注每档位胜者与整体对比摘要。支持自定义档位、历史日期、精度选择，以及 per-dollar、precision、spec-decode 变体。不带选择参数时，列出所有有数据的对比。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters,
    responses,
    responseShapeName: 'CompareView',
    curlUrl: `${API_BASE_URL}/api/v1/views/compare?slug=deepseek-v4-b200-vs-mi355x`,
  },
];
