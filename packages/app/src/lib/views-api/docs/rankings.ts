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
  SUPPORTED_BENCHMARK_MODELS,
} from '@/lib/api/api-documentation-base';
import {
  text,
  stringSchema,
  integerSchema,
  errorSchema,
  objectSchema,
  arraySchema,
  nullableStringSchema as nullableString,
  nullableNumberSchema as nullableNumber,
} from '@/lib/api/api-documentation-helpers';

const VIEWS_GROUP: ApiOperation['group'] = 'views';

const nullableBoolean: ApiSchema = { type: ['boolean', 'null'] };

const parameters: readonly ApiParameter[] = [
  {
    name: 'kind',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Ranking kind: fastest-gpu orders by tok/s per GPU (descending), cheapest-gpu by $/M total tokens (ascending).',
      '排名类型：fastest-gpu 按每 GPU tok/s 降序，cheapest-gpu 按每百万 token 成本升序。',
    ),
    schema: { type: 'string', enum: ['fastest-gpu', 'cheapest-gpu'], default: 'cheapest-gpu' },
    example: 'cheapest-gpu',
  },
  {
    name: 'model',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      `${MODEL_PARAM_FORMS.en} ${MODEL_RELEASE_LINE_NOTE.en} Default: every ranked model; models without measurable rows are dropped there but kept when requested explicitly.`,
      `${MODEL_PARAM_FORMS.zh}${MODEL_RELEASE_LINE_NOTE.zh}默认为全部有排名的模型；无可测数据的模型在全量结果中会被省略，显式指定时则保留。`,
    ),
    schema: { type: 'string', enum: SUPPORTED_BENCHMARK_MODELS },
    example: 'DeepSeek-V4-Pro',
  },
  {
    name: 'scenario',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Workload scenario. Aliases: 8k-1k for single_turn_8k1k, agentic for agentx. Default: every curated overview scenario per model (the rows the /overview matrix shows).',
      '工作负载场景。别名：8k-1k 对应 single_turn_8k1k，agentic 对应 agentx。默认为每个模型在 /overview 矩阵中精选的全部场景。',
    ),
    schema: { type: 'string', enum: ['single_turn_8k1k', 'agentx', '8k-1k', 'agentic'] },
    example: 'agentx',
  },
  {
    name: 'format',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Response format. CSV returns one flat row per ranked hardware.',
      '响应格式。CSV 为每个上榜硬件返回一行平面数据。',
    ),
    schema: { type: 'string', enum: ['json', 'csv'], default: 'json' },
    example: 'json',
  },
];

const rowSchema = objectSchema({
  rank: integerSchema,
  hardware: stringSchema,
  hardwareLabel: stringSchema,
  chip: nullableString,
  value: nullableNumber,
  unit: { type: 'string', enum: ['tokens_per_second_per_gpu', 'usd_per_million_tokens'] },
  throughputPerGpu: nullableNumber,
  costPerMtok: nullableNumber,
  framework: nullableString,
  precision: nullableString,
  disagg: nullableBoolean,
});

const responseSchema: ApiSchema = objectSchema({
  view: { type: 'string', enum: ['rankings'] },
  apiVersion: { type: 'string', enum: ['v1'] },
  generatedAt: { ...nullableString, format: 'date' },
  params: objectSchema({
    kind: stringSchema,
    model: stringSchema,
    scenario: stringSchema,
    engine: stringSchema,
    format: { type: 'string', enum: ['json', 'csv'] },
  }),
  kind: { type: 'string', enum: ['fastest-gpu', 'cheapest-gpu'] },
  entries: arraySchema(
    objectSchema({
      model: stringSchema,
      modelSlug: stringSchema,
      modelLabel: stringSchema,
      scenario: { type: 'string', enum: ['single_turn_8k1k', 'agentx'] },
      tier: integerSchema,
      rows: arraySchema(rowSchema),
      unranked: {
        ...arraySchema(stringSchema),
        description:
          'Labels of measured hardware with no value at this tier. When the entry has no rows, this also lists hardware that does have one.',
      },
    }),
  ),
});

const responseExample = {
  view: 'rankings',
  apiVersion: 'v1',
  generatedAt: '2026-10-29',
  params: {
    kind: 'cheapest-gpu',
    model: 'DeepSeek-V4-Pro',
    scenario: 'agentx',
    engine: 'community',
    format: 'json',
  },
  kind: 'cheapest-gpu',
  entries: [
    {
      model: 'DeepSeek-V4-Pro',
      modelSlug: 'deepseek-v4',
      modelLabel: 'DeepSeek V4 Pro 0813 1.6T',
      scenario: 'agentx',
      tier: 125,
      rows: [
        {
          rank: 1,
          hardware: 'gb300',
          hardwareLabel: 'GB300 NVL72',
          chip: 'gb300-nvl72',
          value: 0.00758031,
          unit: 'usd_per_million_tokens',
          throughputPerGpu: 84649.2,
          costPerMtok: 0.00758031,
          framework: 'Dynamo SGLang',
          precision: 'fp4',
          disagg: true,
        },
        {
          rank: 2,
          hardware: 'mi355x',
          hardwareLabel: 'MI355X',
          chip: 'mi355x',
          value: 0.0184463,
          unit: 'usd_per_million_tokens',
          throughputPerGpu: 22588.1,
          costPerMtok: 0.0184463,
          framework: 'MoRI SGLang',
          precision: 'fp4',
          disagg: true,
        },
      ],
      unranked: [],
    },
  ],
};

const responses: readonly ApiResponse[] = [
  {
    status: '200',
    description: text(
      'Ranked hardware per model-scenario, community engine scope. Each entry reports the interactivity tier (tok/s/user) it is ranked at. The default is 125. One of 50, 75, 100, 150, 175 and 200 replaces it only when that tier measures more chips than 125, taking the tier with the most chips and the lowest on a tie. When no tier measures at least two chips, the entry has no rows.',
      '社区引擎范围下，每个「模型-场景」的硬件排名。每个条目都会给出排名所用的交互性档位（tok/s/user），默认为 125。只有当 50、75、100、150、175 或 200 中某一档的实测芯片比 125 档更多时才改用，此时取实测芯片最多的档位，数量相同时取较低档位。没有档位达到两款实测芯片时，该条目不含排名行。',
    ),
    schema: responseSchema,
    example: responseExample,
    mediaType: 'application/json',
    alternateRepresentations: [
      {
        mediaType: 'text/csv',
        schema: stringSchema,
        example:
          'kind,model,model_slug,scenario,tier,rank,hardware,hardware_label,chip,value,unit,framework,precision,disagg,throughput_per_gpu,cost_per_mtok\r\ncheapest-gpu,DeepSeek-V4-Pro,deepseek-v4,agentx,125,1,gb300,GB300 NVL72,gb300-nvl72,0.00758031,usd_per_million_tokens,Dynamo SGLang,fp4,true,84649.155,0.00758031',
      },
    ],
  },
  {
    status: '400',
    description: text(
      'The kind, model, scenario, or format value is invalid. The body names the parameter and lists the allowed values.',
      'kind、model、scenario 或 format 参数无效。响应体会指出参数名并列出允许的取值。',
    ),
    schema: errorSchema,
    example: {
      error: 'Unknown kind: slowest-gpu',
      param: 'kind',
      allowed: ['fastest-gpu', 'cheapest-gpu'],
    },
    mediaType: 'application/json',
  },
  {
    status: '500',
    description: text('The rankings query failed.', '排名数据查询失败。'),
    schema: errorSchema,
    example: { error: 'Internal server error' },
    mediaType: 'application/json',
  },
];

export const operations: ApiOperation[] = [
  {
    id: 'get-rankings-view',
    group: VIEWS_GROUP,
    method: 'GET',
    path: '/api/v1/views/rankings',
    summary: text('Get GPU ranking views', '获取 GPU 排名视图'),
    description: text(
      "Returns the /rankings pages as data. Per model and scenario, hardware is ordered by its best community serving config at the entry's interactivity tier. fastest-gpu orders by tok/s per GPU and cheapest-gpu by $/M total tokens. Rows carry the winning framework, precision, and disaggregation flag (null when the model's deployment is withheld), and chip links each hardware to its /chips registry slug. Every row reports both throughputPerGpu and costPerMtok; value repeats the one the kind sorts by. unranked names the measured hardware the page lists as not ranked at the entry's tier, and is JSON only.",
      '以数据形式返回 /rankings 页面。按模型与场景，在该条目的交互性档位下依最优社区推理配置对硬件排序。fastest-gpu 按每 GPU tok/s 排序，cheapest-gpu 按每百万 token 成本排序。每行包含胜出的框架、精度和 disagg 标志（部署信息不公开的模型为 null），芯片字段将各硬件对应到 /chips 注册表中的 slug。每行同时给出 throughputPerGpu 和 costPerMtok，value 重复当前 kind 排序所用的那一项。unranked 列出有测试数据但未在该档位参与排名的硬件，与页面一致，仅在 JSON 中提供。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters,
    responses,
    responseShapeName: 'RankingsView',
    curlUrl: `${API_BASE_URL}/api/v1/views/rankings?kind=cheapest-gpu&model=DeepSeek-V4-Pro&scenario=agentx`,
  },
];
