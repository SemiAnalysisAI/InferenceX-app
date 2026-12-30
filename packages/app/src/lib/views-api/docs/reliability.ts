import type {
  ApiOperation,
  ApiParameter,
  ApiResponse,
  ApiSchema,
} from '@/lib/api/api-documentation';
import { API_BASE_URL } from '@/lib/api/api-documentation-base';
import {
  text,
  stringSchema,
  numberSchema,
  integerSchema,
  objectSchema,
  arraySchema,
} from '@/lib/api/api-documentation-helpers';

const VIEWS_GROUP: ApiOperation['group'] = 'views';

const nullableDateSchema: ApiSchema = { type: ['string', 'null'], format: 'date' };

const RELIABILITY_RANGE_ENUM = [
  'last-3-days',
  'last-7-days',
  'last-month',
  'last-3-months',
  'all-time',
] as const;

const parameters: readonly ApiParameter[] = [
  {
    name: 'range',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'Rolling date-range preset for the aggregation.',
      '聚合使用的滚动时间范围预设。',
    ),
    schema: { type: 'string', enum: RELIABILITY_RANGE_ENUM, default: 'last-3-months' },
    example: 'all-time',
  },
  {
    name: 'format',
    location: 'query',
    required: false,
    type: 'enum',
    description: text(
      'Response encoding. csv returns one flat row per hardware.',
      '响应编码。csv 为每个硬件返回一行平面数据。',
    ),
    schema: { type: 'string', enum: ['json', 'csv'], default: 'json' },
    example: 'json',
  },
];

const responseSchema = objectSchema({
  view: { type: 'string', enum: ['reliability'] },
  apiVersion: { type: 'string', enum: ['v1'] },
  params: objectSchema({
    range: { type: 'string', enum: RELIABILITY_RANGE_ENUM },
    format: { type: 'string', enum: ['json', 'csv'] },
    gpus: arraySchema(stringSchema),
    asOf: nullableDateSchema,
  }),
  range: { type: 'string', enum: RELIABILITY_RANGE_ENUM },
  hardware: arraySchema(
    objectSchema({
      key: stringSchema,
      label: stringSchema,
      successRate: {
        ...numberSchema,
        description: 'Success percentage over the range, rounded to 2 decimal places.',
      },
      successes: integerSchema,
      total: integerSchema,
    }),
  ),
  generatedFrom: objectSchema({
    firstDate: nullableDateSchema,
    lastDate: nullableDateSchema,
  }),
});

const responseExample = {
  view: 'reliability',
  apiVersion: 'v1',
  params: { range: 'all-time', format: 'json', gpus: [], asOf: null },
  range: 'all-time',
  hardware: [
    { key: 'gb300', label: 'GB300 NVL72', successRate: 80.18, successes: 1234, total: 1539 },
    { key: 'gb200', label: 'GB200 NVL72', successRate: 63.4, successes: 1765, total: 2784 },
  ],
  generatedFrom: { firstDate: '2025-09-29', lastDate: '2026-07-09' },
};

const responses: readonly ApiResponse[] = [
  {
    status: '200',
    description: text(
      'Aggregated success rates per hardware for the selected range.',
      '所选时间范围内每个硬件的聚合成功率。',
    ),
    schema: responseSchema,
    example: responseExample,
    mediaType: 'application/json',
    alternateRepresentations: [
      {
        mediaType: 'text/csv',
        schema: stringSchema,
        example:
          'range,key,label,successRate,successes,total\r\nall-time,gb300,GB300 NVL72,80.18,1234,1539',
      },
    ],
  },
  {
    status: '400',
    description: text(
      'The range or format value is invalid. The body lists the allowed values.',
      'range 或 format 参数无效。响应体会列出允许的取值。',
    ),
    schema: {
      type: 'object',
      properties: { error: stringSchema },
      required: ['error'],
      additionalProperties: true,
    },
    example: {
      error: 'Unknown range: last-year',
      param: 'range',
      allowed: RELIABILITY_RANGE_ENUM,
    },
    mediaType: 'application/json',
  },
  {
    status: '500',
    description: text('The reliability query failed.', '可靠性数据查询失败。'),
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
    id: 'get-reliability-view',
    group: VIEWS_GROUP,
    method: 'GET',
    path: '/api/v1/views/reliability',
    summary: text('Get aggregated benchmark-run success rates', '获取基准运行成功率汇总'),
    description: text(
      'Returns benchmark-run success rates per hardware, bucketed by a rolling date-range preset. The Chip reliability page has been retired; this read-only API remains available for existing clients. Success rates are percentages rounded to 2 decimal places; generatedFrom reports the first and last dates in the underlying run stats. Those end on 2026-07-09, so every range but all-time is empty unless asOf names an earlier date.',
      '返回各硬件的基准运行成功率，按滚动时间范围预设分桶汇总。芯片可靠性页面已下线，此只读 API 继续供现有客户端使用。成功率为百分比，保留 2 位小数；generatedFrom 给出底层运行统计数据的最早与最晚日期。这些数据截至 2026-07-09，因此除 all-time 外的范围均为空，除非用 asOf 指定更早的日期。',
    ),
    audience: 'public',
    stability: 'beta',
    parameters,
    responses,
    responseShapeName: 'ReliabilityView',
    curlUrl: `${API_BASE_URL}/api/v1/views/reliability?range=all-time&format=json`,
  },
];
