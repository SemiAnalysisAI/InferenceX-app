import type { ApiOperation, ApiSchema } from './api-documentation';
import { API_BASE_URL } from './api-documentation-base';
import {
  arraySchema,
  booleanSchema,
  errorSchema,
  integerSchema,
  nullableNumberSchema,
  nullableStringSchema,
  numberSchema,
  objectSchema,
  queryParameter,
  stringSchema,
  text,
} from './api-documentation-helpers';
import { PUBLIC_API_ERRORS } from './public-api-errors';

const withheldFlag = (description: string): ApiSchema => ({
  type: ['boolean', 'null'],
  description: `${description} Null when the deployment of the model is withheld.`,
});

const runData = objectSchema({
  hasData: booleanSchema,
  scenario: { type: 'string', enum: ['single_turn_8k1k', 'agentx'] },
  configCount: integerSchema,
  frameworks: arraySchema(stringSchema),
  hwKeys: {
    ...arraySchema(stringSchema),
    description: 'Chip and engine keys of the results, as the inference view names its series.',
  },
  precisions: arraySchema(stringSchema),
  hasDisagg: withheldFlag('Whether any result used disaggregated prefill.'),
  hasMultinode: withheldFlag('Whether any result ran on several nodes.'),
  measuredByFleet: {
    ...booleanSchema,
    description: 'Whether InferenceX CI ran every result. False if a partner ran any of them.',
  },
  bestThroughputPerGpu: nullableNumberSchema,
  bestMedianTtft: { ...nullableNumberSchema, description: 'Lowest median TTFT in seconds.' },
  bestMedianTpot: { ...nullableNumberSchema, description: 'Lowest median TPOT in seconds.' },
  primaryTier: { type: 'integer', enum: [30, 50, 75, 100, 150, 200] },
  tierLadder: arraySchema(
    objectSchema({
      tier: { type: 'integer', enum: [30, 50, 75, 100, 150, 200] },
      throughputPerGpu: nullableNumberSchema,
      costPerMtok: nullableNumberSchema,
      precision: nullableStringSchema,
      framework: nullableStringSchema,
      disagg: withheldFlag('Whether the result at this tier used disaggregated prefill.'),
    }),
  ),
  costTiers: arraySchema(
    objectSchema({
      tierLabel: { type: 'string', enum: ['hyperscaler', 'retail'] },
      costPerGpuHour: numberSchema,
      costPerMtok: numberSchema,
    }),
  ),
  oldest: { ...nullableStringSchema, format: 'date' },
  newest: { ...nullableStringSchema, format: 'date' },
});

const responseSchema = objectSchema({
  params: objectSchema({ slug: nullableStringSchema }),
  entries: arraySchema(
    objectSchema({
      slug: stringSchema,
      path: stringSchema,
      model: stringSchema,
      modelSlug: stringSchema,
      modelLabel: stringSchema,
      chip: stringSchema,
      hardware: stringSchema,
      hardwareLabel: stringSchema,
      data: { oneOf: [runData, { type: 'null' }] },
    }),
  ),
});

export const operations: ApiOperation[] = [
  {
    id: 'get-run-pages',
    group: 'core',
    method: 'GET',
    path: '/api/v1/run-pages',
    summary: text('Read model and GPU run pages', '查询模型与 GPU 组合的基准测试结果'),
    description: text(
      'Lists the public model and GPU pairs on /run. Pass a slug to read the same results as /run/[slug]. The ladder shows community engine throughput (tok/s/GPU) and hyperscaler cost (USD per million total tokens) at each target speed (tok/s/user) for the selected scenario. The page compares ownership and retail rates (USD/GPU/hour) at primaryTier. This is 50 tok/s/user, or without a result there the next faster target that has one, or else the next slower. Peak throughput and the lowest median TTFT and TPOT are the best of the selected scenario and can come from different configurations. The API reports both latencies in seconds. hasDisagg, hasMultinode and the disagg flag of each tier are null for models whose deployment is withheld.',
      '列出 /run 上公开的模型与 GPU 组合。传入 slug 可查询 /run/[slug] 详情页的结果。tierLadder 列出该场景下社区引擎在各交互性档位（tok/s/user）的吞吐量（tok/s/GPU）和超大规模云厂商的自有硬件成本（美元/百万 token，含输入和输出）。costTiers 在 primaryTier 档位对比自有硬件与零售租赁两种费率（美元/GPU/小时）下的成本。该档位为 50 tok/s/user；如无结果，则取下一个更快且有结果的档位，仍没有时取更慢的档位。峰值吞吐量、最低 TTFT 中位数和最低 TPOT 中位数均从该场景中选取，可能来自不同配置。API 返回的两项延迟均以秒为单位。部署信息不公开的模型，hasDisagg、hasMultinode 以及各档位的 disagg 均为 null。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters: [
      queryParameter(
        'slug',
        false,
        'string',
        'One run page slug. Page aliases resolve to the canonical slug in params.slug. Omit for the index.',
        '指定一个详情页 slug，也可使用页面别名。params.slug 返回规范 slug。省略此参数则返回索引。',
        { type: 'string', minLength: 1, pattern: String.raw`\S` },
        'qwen-3-5-on-b200',
      ),
    ],
    responses: [
      {
        status: '200',
        description: text(
          'The index lists pairs with results and sets data to null. A slug returns one entry with data.hasData set to false if the pair has no published results. Missing measurements are null.',
          '索引仅列出已有结果的组合，data 为 null。指定 slug 时返回一条记录；该组合尚未发布结果时，data.hasData 为 false。缺失的测量值为 null。',
        ),
        schema: responseSchema,
        example: {
          params: { slug: null },
          entries: [
            {
              slug: 'qwen-3-5-on-b200',
              path: '/run/qwen-3-5-on-b200',
              model: 'Qwen-3.5-397B-A17B',
              modelSlug: 'qwen-3-5',
              modelLabel: 'Qwen3.5',
              chip: 'b200',
              hardware: 'b200',
              hardwareLabel: 'B200',
              data: null,
            },
          ],
        },
      },
      {
        status: '400',
        description: text(
          'Empty or repeated slug, or unsupported parameter.',
          'slug 为空、重复传入或包含不支持的参数。',
        ),
        schema: errorSchema,
        example: { error: 'Expected only one non-empty slug or no parameters' },
      },
      {
        status: '404',
        description: text('No public page matches this slug.', '找不到与该 slug 对应的公开页面。'),
        schema: errorSchema,
        example: { error: PUBLIC_API_ERRORS.notFound },
      },
      {
        status: '500',
        description: text('Could not load run page data.', '读取基准测试页面数据失败。'),
        schema: errorSchema,
        example: { error: PUBLIC_API_ERRORS.internal },
      },
    ],
    responseShapeName: 'RunPages',
    curlUrl: `${API_BASE_URL}/api/v1/run-pages`,
  },
];
