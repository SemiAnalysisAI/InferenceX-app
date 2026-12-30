import type { ApiOperation, ApiParameter, ApiResponse } from '@/lib/api/api-documentation';
import { API_BASE_URL } from '@/lib/api/api-documentation-base';
import {
  text,
  stringSchema,
  booleanSchema,
  nullableStringSchema,
  nullableNumberSchema,
  objectSchema,
  arraySchema,
} from '@/lib/api/api-documentation-helpers';
import { buildOptionsPayload } from '@/lib/views-api/options-view';

const VIEWS_GROUP: ApiOperation['group'] = 'views';

const parameters: readonly ApiParameter[] = [
  {
    name: 'format',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'Response encoding. This discovery endpoint is JSON-only.',
      '响应编码。该发现端点仅支持 JSON。',
    ),
    schema: { type: 'string', enum: ['json'], default: 'json' },
    example: 'json',
  },
];

const scenarioListSchema = arraySchema(
  objectSchema({
    key: stringSchema,
    label: stringSchema,
    labelZh: stringSchema,
    urlSegment: nullableStringSchema,
    isl: { type: ['integer', 'null'] },
    osl: { type: ['integer', 'null'] },
    kind: stringSchema,
    deprecated: booleanSchema,
  }),
);

const responseSchema = objectSchema(
  {
    view: { type: 'string', enum: ['options'] },
    apiVersion: { type: 'string', enum: ['v1'] },
    params: objectSchema({ format: { type: 'string', enum: ['json'] } }),
    models: {
      ...arraySchema(
        objectSchema({
          name: stringSchema,
          dbKeys: {
            ...arraySchema(stringSchema),
            description: 'The DB model keys this model groups, oldest point release first.',
          },
          history: {
            type: ['object', 'null'],
            description:
              'Benchmark history of the model across its dbKeys, as the Historical model menu lists it. null when the history could not be read; that response is not cached.',
            properties: {
              snapshotDays: { type: 'integer', description: 'Distinct benchmark dates.' },
              spanDays: {
                type: 'integer',
                description:
                  'Calendar days from firstDate to lastDate, inclusive. 0 without benchmarks.',
              },
              firstDate: { type: ['string', 'null'], format: 'date' },
              lastDate: { type: ['string', 'null'], format: 'date' },
              vendors: {
                ...arraySchema(stringSchema),
                description: 'Hardware vendors with benchmarks for the model.',
              },
            },
            required: ['snapshotDays', 'spanDays', 'firstDate', 'lastDate', 'vendors'],
            additionalProperties: false,
          },
          interchangeableReleases: {
            ...booleanSchema,
            description:
              'Whether the keys in dbKeys stand in for one another. When true, a hardware, framework, and precision line that several of them have run shows only the one that ran there last in the dashboard and /api/v1/views/*. When false, each key keeps its latest curve on the line.',
          },
          category: stringSchema,
          releaseDate: nullableStringSchema,
          compareSlug: nullableStringSchema,
          deprecatedScenarios: {
            ...arraySchema(stringSchema),
            description:
              'Scenario keys categorized as deprecated for this model, including globally deprecated scenarios. Historical selections remain available; this does not retire the model.',
          },
          deprecatedSequences: {
            ...arraySchema(stringSchema),
            description: 'Older name of deprecatedScenarios, kept for existing clients.',
          },
          engines: {
            ...arraySchema(
              objectSchema({
                id: stringSchema,
                label: stringSchema,
                labelZh: stringSchema,
                nonStandardized: booleanSchema,
              }),
            ),
            description:
              'The drafter graphs of a model that is plotted once per drafter, default first: id is the value the engine parameter accepts (Kimi-K3.1-Pro: sglang, vllm, csplash). nonStandardized is true for a graph served outside the standard InferenceX recipe (csplash), which the dashboard lists under Non-Standardized. Empty for every other model, which rejects engine.',
          },
        }),
      ),
      description:
        'Models in selector order within each category, with DeepSeek-V4.1-Flash first. The bare inference page opens DeepSeek-V4.1-Flash; this navigation default does not change defaults.model or remove the inference API requirement for an explicit model.',
    },
    scenarios: scenarioListSchema,
    sequences: {
      ...scenarioListSchema,
      description: 'Older name of scenarios, kept for existing clients.',
    },
    precisions: arraySchema(stringSchema),
    hardware: arraySchema(
      objectSchema({
        key: stringSchema,
        label: stringSchema,
        vendor: stringSchema,
        arch: stringSchema,
        tdpW: {
          ...nullableNumberSchema,
          description:
            'Per-chip rated TDP in watts, shared with chip pages. B300 uses 1100 W. null means no verified TDP yet, and every TDP-based metric is omitted for that chip; Trainium3 has none.',
        },
        costPerHour: {
          ...objectSchema({ h: nullableNumberSchema, r: nullableNumberSchema }),
          description:
            'USD per chip-hour: h is hyperscaler ownership, r is committed rental. null means no published rate; A100 has no published rental rate yet.',
        },
      }),
    ),
    frameworks: arraySchema(
      objectSchema({ key: stringSchema, label: stringSchema, family: nullableStringSchema }),
    ),
    specMethods: arraySchema(stringSchema),
    percentiles: arraySchema(stringSchema),
    xAxisModes: arraySchema(stringSchema),
    fixedSequenceStatistics: arraySchema(stringSchema),
    scaleModes: arraySchema(stringSchema),
    primaryYAxisMetrics: {
      ...arraySchema(stringSchema),
      description:
        'Ordered metrics[].configKey values for the first five Y-axis choices on the inference dashboard and the only five on news detail charts. Cost keys use the standard ownership tier. See metrics for all choices and defaults.metric for the default.',
    },
    metrics: arraySchema(
      objectSchema({
        key: stringSchema,
        configKey: stringSchema,
        label: stringSchema,
        labelZh: stringSchema,
        unit: nullableStringSchema,
        polarity: nullableStringSchema,
        group: nullableStringSchema,
        source: stringSchema,
      }),
    ),
    quickFilters: objectSchema({
      vendors: arraySchema(stringSchema),
      frameworkFamilies: arraySchema(stringSchema),
      deployments: arraySchema(stringSchema),
      deploymentAliases: {
        type: 'object',
        additionalProperties: arraySchema(stringSchema),
        description:
          'deployment values that expand to several modes: agg selects single-node and multi-node.',
      },
      specModes: arraySchema(stringSchema),
      powerTiers: {
        ...arraySchema(stringSchema),
        description: 'power values (measured-power data tier): certified and legacy.',
      },
      topologies: {
        type: 'object',
        additionalProperties: true,
        description:
          'Topology keys depend on the model, scenario and precisions, so none are listed here; views/inference returns them as availableTopologies.',
      },
    }),
    tokenBases: {
      ...arraySchema(stringSchema),
      description: 'views/inference tokenBasis values (dashboard i_tokens).',
    },
    memoryBases: {
      ...arraySchema(stringSchema),
      description: 'views/inference memoryBasis values (dashboard i_mem).',
    },
    reliabilityRanges: arraySchema(stringSchema),
    overview: { type: 'object', additionalProperties: true },
    calculator: { type: 'object', additionalProperties: true },
    fleet: { type: 'object', additionalProperties: true },
    defaults: { type: 'object', additionalProperties: true },
  },
  [
    'view',
    'apiVersion',
    'params',
    'models',
    'scenarios',
    'sequences',
    'precisions',
    'hardware',
    'frameworks',
    'metrics',
    'primaryYAxisMetrics',
    'defaults',
  ],
);

const payload = buildOptionsPayload();

const exampleHistories = [
  {
    snapshotDays: 8,
    spanDays: 14,
    firstDate: '2026-12-11',
    lastDate: '2026-12-24',
    vendors: ['NVIDIA', 'AMD'],
  },
  {
    snapshotDays: 63,
    spanDays: 104,
    firstDate: '2026-09-11',
    lastDate: '2026-12-23',
    vendors: ['NVIDIA', 'AMD', 'Google'],
  },
  {
    snapshotDays: 33,
    spanDays: 50,
    firstDate: '2026-11-05',
    lastDate: '2026-12-24',
    vendors: ['NVIDIA', 'AMD', 'Google', 'SambaNova'],
  },
];

/** The live payload with its long lists cut to a few entries. */
const responseExample = {
  view: 'options',
  apiVersion: 'v1',
  params: { format: 'json' },
  ...payload,
  models: payload.models.slice(0, 3).map((model, index) => ({
    ...model,
    history: exampleHistories[index],
  })),
  scenarios: payload.scenarios.slice(-2),
  sequences: payload.sequences.slice(-2),
  hardware: payload.hardware.slice(0, 2),
  frameworks: payload.frameworks.slice(0, 2),
  metrics: payload.metrics.slice(0, 2),
};

const responses: readonly ApiResponse[] = [
  {
    status: '200',
    description: text(
      'Every option domain the views endpoints accept, plus dashboard-parity defaults. primaryYAxisMetrics lists the first five Y-axis choices on the inference dashboard in order. News detail charts offer only those five. Each model includes deprecatedScenarios, combining global and model-specific scenario retirements. Qwen3.5 is deprecated, including AgentX; explicit historical selections remain available. scenarios, deprecatedScenarios and defaults.scenario are also returned under their older names sequences, deprecatedSequences and defaults.sequence. quickFilters also lists powerTiers and the agg deployment alias; topology keys depend on the selection and come from views/inference availableTopologies. tokenBases and memoryBases list the views/inference tokenBasis and memoryBasis values.',
      '各 views 端点接受的全部选项域，以及与仪表盘一致的默认值。primaryYAxisMetrics 按显示顺序列出推理仪表盘 Y 轴菜单的前五项。新闻详情页的图表仅提供这五项。每个模型的 deprecatedScenarios 包含全局弃用和该模型单独弃用的场景。Qwen3.5 已弃用（包括 AgentX）；仍可显式选择历史结果。scenarios、deprecatedScenarios 和 defaults.scenario 同时以旧名称 sequences、deprecatedSequences 和 defaults.sequence 返回。quickFilters 还列出 powerTiers 和 agg 部署别名；拓扑键取决于所选范围，由 views/inference 的 availableTopologies 返回。tokenBases 和 memoryBases 列出 views/inference 的 tokenBasis 与 memoryBasis 取值。',
    ),
    schema: responseSchema,
    example: responseExample,
    mediaType: 'application/json',
  },
  {
    status: '400',
    description: text(
      'The format value is invalid — this endpoint is JSON-only.',
      'format 参数无效——该端点仅支持 JSON。',
    ),
    schema: {
      type: 'object',
      properties: { error: stringSchema },
      required: ['error'],
      additionalProperties: true,
    },
    example: { error: 'Unsupported format: csv', param: 'format', allowed: ['json'] },
    mediaType: 'application/json',
  },
  {
    status: '500',
    description: text('Option assembly failed.', '选项数据组装失败。'),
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
    id: 'get-view-options',
    group: VIEWS_GROUP,
    method: 'GET',
    path: '/api/v1/views/options',
    summary: text('Discover every views-API option domain', '获取 views API 的全部选项域'),
    description: text(
      'Discovery endpoint for the views API: models (with DB keys, category, release date and benchmark history), scenarios, precisions, hardware (with vendor, architecture, TDP and per-provider hourly cost), frameworks, speculative-decoding methods, percentiles, x-axis and scale modes, chart metrics (bilingual labels, unit, polarity), quick-filter domains, reliability ranges, and overview/calculator/fleet option sets — plus the defaults the dashboard itself uses. Values come from the same registries the dashboard renders its controls from, so this response is the authoritative input catalog for the other /api/v1/views endpoints. Inference charts for models with category deprecated append (Deprecated) to the source attribution, including PNG exports and unofficial-run overlays, without deprecated background watermarks. This is presentation only and does not change view data. Everything except models[].history is static; history is counted from the benchmark dates in the database and is null when they cannot be read.',
      'views API 的发现端点：模型（含数据库键、分类、发布日期与基准测试历史）、场景、精度、硬件（含厂商、架构、TDP 及各供应商每小时成本）、推理框架、投机解码方法、百分位、x 轴与坐标缩放模式、图表指标（中英文标签、单位、极性）、快捷筛选域、可靠性时间范围，以及 overview/calculator/fleet 的选项集，并附仪表盘实际使用的默认值。所有取值直接来自仪表盘控件渲染所用的注册表，因此该响应是其余 /api/v1/views 端点的权威输入目录。分类为 deprecated 的模型会在推理图表的来源署名后添加 (已弃用)，英文页面显示 (Deprecated)；PNG 导出和非官方 run overlay 中也保留该后缀，不再显示“已弃用”背景水印。此变更仅影响展示，不改变视图数据。除 models[].history 外，其余内容均为静态；history 按数据库中的基准测试日期统计，无法读取时为 null。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters,
    responses,
    responseShapeName: 'ViewOptions',
    curlUrl: `${API_BASE_URL}/api/v1/views/options`,
  },
];
