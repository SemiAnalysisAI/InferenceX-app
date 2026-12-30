import type { ApiOperation, ApiParameter, ApiResponse } from '@/lib/api/api-documentation';
import { API_BASE_URL } from '@/lib/api/api-documentation-base';
import {
  text,
  stringSchema,
  numberSchema,
  integerSchema,
  errorSchema,
  objectSchema,
  arraySchema,
} from '@/lib/api/api-documentation-helpers';

const VIEWS_GROUP: ApiOperation['group'] = 'views';

const parameters: readonly ApiParameter[] = [
  {
    name: 'sequence',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Scenario to pool (alias: scenario). Defaults to agentic-traces.',
      '汇总的场景（别名 scenario），默认 agentic-traces。',
    ),
    schema: stringSchema,
    example: 'agentic-traces',
  },
  {
    name: 'models',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Comma-separated models to pool. Defaults to every current (non-deprecated) model.',
      '逗号分隔的汇总模型，默认所有当前（非弃用）模型。',
    ),
    schema: stringSchema,
    example: 'DeepSeek-V4.1-Flash,GLM-5.2',
  },
  {
    name: 'date',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Snapshot date (YYYY-MM-DD): the latest published rows on or before it.',
      '快照日期（YYYY-MM-DD）：取该日及之前最新发布的数据。',
    ),
    schema: stringSchema,
    example: '2026-12-01',
  },
  {
    name: 'unofficialrun',
    location: 'query',
    required: false,
    type: 'string',
    description: text(
      'Comma-separated unofficial run ids; each run adds an overlays entry pooled the same way.',
      '逗号分隔的非官方运行 ID；每个运行按相同方式汇总为一条 overlays 记录。',
    ),
    schema: stringSchema,
    example: '12345',
  },
  {
    name: 'format',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'Response encoding. csv returns one row per source and GPU type.',
      '响应编码。csv 为每个来源与 GPU 类型返回一行。',
    ),
    schema: { type: 'string', enum: ['json', 'csv'] },
    example: 'json',
  },
];

const ratingSchema = objectSchema({
  points: integerSchema,
  minPercent: numberSchema,
  medianPercent: numberSchema,
  maxPercent: numberSchema,
  maxP90Percent: numberSchema,
});

const gpuSchema = objectSchema({
  gpu: stringSchema,
  label: stringSchema,
  vendor: stringSchema,
  tdpWatts: numberSchema,
  models: arraySchema(objectSchema({ model: stringSchema, points: integerSchema })),
  rating: ratingSchema,
});

const pooledSchema = {
  gpus: arraySchema(gpuSchema),
  models: arraySchema(objectSchema({ model: stringSchema, points: integerSchema })),
  points: integerSchema,
};

const responseSchema = objectSchema(
  {
    view: { type: 'string', enum: ['powerx-rating'] },
    apiVersion: { type: 'string', enum: ['v1'] },
    params: objectSchema({
      sequence: stringSchema,
      date: { type: ['string', 'null'] },
      models: arraySchema(stringSchema),
      unofficialrun: { type: ['string', 'null'] },
    }),
    excludedGpus: arraySchema(stringSchema),
    ...pooledSchema,
    overlays: arraySchema(objectSchema({ runUrl: stringSchema, ...pooledSchema })),
  },
  ['view', 'apiVersion', 'params', 'excludedGpus', 'gpus', 'models', 'points', 'overlays'],
);

const responseExample = {
  view: 'powerx-rating',
  apiVersion: 'v1',
  params: {
    sequence: 'agentic-traces',
    date: null,
    models: [
      'GLM-5.4',
      'Ergo',
      'Muse-Spark-Open',
      'DeepSeek-V4.1-Flash',
      'Kimi-K3.1-Pro',
      'MiniMax-M3.1-Flash',
      'MiniMax-M4',
      'GLM-5.2',
      'GLM-5.3-Flash',
      'Qwen3.8-Flash-Next',
    ],
    unofficialrun: null,
  },
  excludedGpus: ['vr200'],
  gpus: [
    {
      gpu: 'h100',
      label: 'H100',
      vendor: 'NVIDIA',
      tdpWatts: 700,
      models: [
        { model: 'Ergo', points: 4 },
        { model: 'DeepSeek-V4.1-Flash', points: 18 },
        { model: 'MiniMax-M3.1-Flash', points: 7 },
        { model: 'GLM-5.3-Flash', points: 6 },
      ],
      rating: {
        points: 35,
        minPercent: 28.0264,
        medianPercent: 47.1069,
        maxPercent: 74.8851,
        maxP90Percent: 95.7017,
      },
    },
  ],
  models: [
    { model: 'GLM-5.4', points: 86 },
    { model: 'Ergo', points: 66 },
    { model: 'Muse-Spark-Open', points: 97 },
    { model: 'DeepSeek-V4.1-Flash', points: 296 },
    { model: 'Kimi-K3.1-Pro', points: 174 },
    { model: 'MiniMax-M3.1-Flash', points: 224 },
    { model: 'GLM-5.2', points: 110 },
    { model: 'GLM-5.3-Flash', points: 158 },
    { model: 'Qwen3.8-Flash-Next', points: 127 },
  ],
  points: 1338,
  overlays: [],
};

const responses: readonly ApiResponse[] = [
  {
    status: '200',
    description: text(
      'One row per GPU type with the lowest, median and highest measured average GPU power and the highest P90 as a percent of TDP, pooled over every measured point of the selected models. GPU types whose rating is not settled (excludedGpus) are left out.',
      '每个 GPU 类型一行：在所选模型的全部实测点上汇总，给出实测平均 GPU 功耗的最低、中位、最高值及最高 P90 占 TDP 的百分比。额定值未定的 GPU 类型（excludedGpus）不计入。',
    ),
    schema: responseSchema,
    example: responseExample,
    mediaType: 'application/json',
    alternateRepresentations: [
      {
        mediaType: 'text/csv',
        schema: stringSchema,
        example:
          'source,gpu,label,vendor,tdpWatts,models,points,minPercent,medianPercent,maxPercent,maxP90Percent\r\nofficial,h100,H100,NVIDIA,700,Ergo:4 DeepSeek-V4.1-Flash:18 MiniMax-M3.1-Flash:7 GLM-5.3-Flash:6,35,28.0264,47.1069,74.8851,95.7017',
      },
    ],
  },
  {
    status: '400',
    description: text(
      'A query value is invalid (unknown model, sequence, date or format).',
      '查询参数无效（未知的模型、场景、日期或格式）。',
    ),
    schema: errorSchema,
    example: { error: 'Unknown model: foo', param: 'models' },
    mediaType: 'application/json',
  },
  {
    status: '500',
    description: text('Assembling the view failed.', '视图组装失败。'),
    schema: errorSchema,
    example: { error: 'Internal server error' },
    mediaType: 'application/json',
  },
];

export const operations: ApiOperation[] = [
  {
    id: 'get-powerx-rating-view',
    group: VIEWS_GROUP,
    method: 'GET',
    path: '/api/v1/views/powerx-rating',
    summary: text(
      'Get the cross-model PowerX Draw vs Rating view',
      '获取跨模型 PowerX 功耗 vs 额定值视图',
    ),
    description: text(
      'Returns the cross-model Draw vs Rating panel behind the PowerX % of TDP view: every published point with measured GPU power across the current models, grouped by GPU type (NVIDIA first, then AMD) as a share of the TDP rating.',
      '返回 PowerX TDP 占比视图中的跨模型功耗 vs 额定值面板：当前所有模型中带实测 GPU 功耗的已发布点，按 GPU 类型分组（先 NVIDIA 后 AMD），表示为 TDP 额定值的占比。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters,
    responses,
    responseShapeName: 'PowerxRatingView',
    curlUrl: `${API_BASE_URL}/api/v1/views/powerx-rating?sequence=agentic-traces&format=json`,
  },
];
