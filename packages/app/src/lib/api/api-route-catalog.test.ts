import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'bun:test';

import {
  apiDocumentationGroups,
  apiOperations,
  buildOpenApiDocument,
  getApiDocumentation,
  type BilingualText,
} from './api-documentation';
import {
  apiContractSourceDigests,
  apiRouteCatalog,
  stablePublicApiContracts,
  type ApiRouteHttpMethod,
  type BilingualReviewText,
} from './api-route-catalog';

const APP_DIR = path.resolve(import.meta.dirname, '..', '..', '..');
const API_DIR = path.join(APP_DIR, 'src', 'app', 'api');
const HTTP_METHODS = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
] as const satisfies readonly ApiRouteHttpMethod[];
const HTTP_METHOD: Readonly<Record<ApiRouteHttpMethod, true>> = {
  GET: true,
  POST: true,
  PUT: true,
  PATCH: true,
  DELETE: true,
  HEAD: true,
  OPTIONS: true,
};

describe('GLM-5.3-Flash API registration', () => {
  it('exposes a separate model enum in OpenAPI without replacing historical GLM identities', () => {
    const document = buildOpenApiDocument('https://api-docs.test');
    const pathItem = document.paths['/api/v1/benchmarks'] as {
      get: { parameters: { name: string; schema: { enum?: string[] } }[] };
    };
    const model = pathItem.get.parameters.find((parameter) => parameter.name === 'model');
    expect(model?.schema.enum).toEqual(
      expect.arrayContaining(['GLM-5', 'GLM-5.2', 'GLM-5.3-Flash']),
    );
  });
});

interface DiscoveredRoute {
  readonly source: string;
  readonly path: string;
  readonly method: ApiRouteHttpMethod;
}

function discoverRouteFiles(directory: string): string[] {
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) => {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) return discoverRouteFiles(absolute);
      return entry.isFile() && entry.name === 'route.ts' ? [absolute] : [];
    })
    .toSorted();
}

function exportedHttpMethods(file: string): ApiRouteHttpMethod[] {
  const sourceFile = ts.createSourceFile(
    file,
    fs.readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const methods = new Set<ApiRouteHttpMethod>();

  for (const statement of sourceFile.statements) {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    if (!modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;

    if (ts.isFunctionDeclaration(statement) && statement.name) {
      const name = statement.name.text;
      if (Object.hasOwn(HTTP_METHOD, name)) methods.add(name as ApiRouteHttpMethod);
      continue;
    }

    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue;
        const name = declaration.name.text;
        if (Object.hasOwn(HTTP_METHOD, name)) methods.add(name as ApiRouteHttpMethod);
      }
    }
  }

  return [...methods].toSorted();
}

function openApiSegment(segment: string): string {
  if (!segment.startsWith('[') || !segment.endsWith(']')) return segment;

  let parameter = segment.slice(1, -1);
  if (parameter.startsWith('[') && parameter.endsWith(']')) parameter = parameter.slice(1, -1);
  if (parameter.startsWith('...')) parameter = parameter.slice(3);
  return `{${parameter}}`;
}

function routePathFromFile(file: string): string {
  const relativeDirectory = path.relative(API_DIR, path.dirname(file));
  const segments = relativeDirectory.split(path.sep).filter(Boolean).map(openApiSegment);
  return segments.length === 0 ? '/api' : `/api/${segments.join('/')}`;
}

function discoverRoutes(): DiscoveredRoute[] {
  return discoverRouteFiles(API_DIR).flatMap((file) =>
    exportedHttpMethods(file).map((method) => ({
      source: path.relative(APP_DIR, file).split(path.sep).join('/'),
      path: routePathFromFile(file),
      method,
    })),
  );
}

function sha256(file: string): string {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function expectLocalizedPair(label: string, value: BilingualReviewText | BilingualText): void {
  expect(value.en.trim(), `${label} is missing English copy`).not.toBe('');
  expect(value.zh.trim(), `${label} is missing Simplified Chinese copy`).not.toBe('');
}

function pathParameterNames(apiPath: string): string[] {
  return apiPath
    .split('/')
    .filter((segment) => segment.startsWith('{') && segment.endsWith('}'))
    .map((segment) => segment.slice(1, -1));
}

function expectNonempty(label: string, value: string): void {
  expect(value.trim(), `${label} must be localized`).not.toBe('');
}

describe('API route catalog', () => {
  it('has exact source, OpenAPI path, and HTTP method parity with route handlers', () => {
    const discoveredKeys = discoverRoutes()
      .map((route) => `${route.source} :: ${route.method} ${route.path}`)
      .toSorted();
    const catalogKeys = apiRouteCatalog
      .map((route) => `${route.source} :: ${route.method} ${route.path}`)
      .toSorted();

    expect(
      new Set(catalogKeys).size,
      'Duplicate catalog entry: keep one classification per source/path/method handler.',
    ).toBe(catalogKeys.length);
    expect(
      discoveredKeys,
      'Route handlers changed. Review the API documentation and add or remove the matching catalog entry and digest.',
    ).toEqual(catalogKeys);
  });

  it('forces API documentation review after every route or shared contract source edit', () => {
    for (const entry of apiRouteCatalog) {
      const absolute = path.join(APP_DIR, entry.source);
      expect(fs.existsSync(absolute), `${entry.source} is cataloged but missing`).toBe(true);
      expect(entry.sourceSha256, `${entry.source} has an invalid SHA-256 digest`).toMatch(
        /^[0-9a-f]{64}$/u,
      );
      expect(
        sha256(absolute),
        `${entry.method} ${entry.path} changed. Review its API documentation/classification and update the route SHA-256 digest in src/lib/api/api-route-catalog.ts.`,
      ).toBe(entry.sourceSha256);
    }

    for (const entry of apiContractSourceDigests) {
      const absolute = path.resolve(APP_DIR, entry.source);
      expectLocalizedPair(`${entry.source} review area`, entry.reviewArea);
      expect(fs.existsSync(absolute), `${entry.source} is cataloged but missing`).toBe(true);
      expect(entry.sourceSha256, `${entry.source} has an invalid SHA-256 digest`).toMatch(
        /^[0-9a-f]{64}$/u,
      );
      expect(
        sha256(absolute),
        `${entry.source} changed. Review API docs for: ${entry.reviewArea.en} Then update its shared-source SHA-256 digest in src/lib/api/api-route-catalog.ts.`,
      ).toBe(entry.sourceSha256);
    }
  });

  it('classifies every route and gives every unpublished handler a bilingual reason', () => {
    expect([...new Set(apiRouteCatalog.map((entry) => entry.classification))].toSorted()).toEqual(
      [
        'published-read',
        'page-bff',
        'ui-artifact-read',
        'public-mutation',
        'admin',
        'sensitive',
        'documentation',
      ].toSorted(),
    );

    for (const entry of apiRouteCatalog) {
      if (entry.classification === 'published-read') {
        expect(
          entry.operationId.trim(),
          `${entry.method} ${entry.path} needs an operationId`,
        ).not.toBe('');
      } else {
        expectLocalizedPair(
          `${entry.method} ${entry.path} exclusion reason`,
          entry.exclusionReason,
        );
        expect(
          entry.exclusionReason.zh,
          `${entry.method} ${entry.path} exclusion reason must contain Simplified Chinese copy`,
        ).toMatch(/[\u3400-\u9FFF]/u);
      }
    }
  });

  it('maps published reads one-to-one to unique documented operations', () => {
    const published = apiRouteCatalog.filter((entry) => entry.classification === 'published-read');
    const publishedIds = published.map((entry) => entry.operationId);
    const documentedIds = apiOperations.map((operation) => operation.id);

    expect(new Set(publishedIds).size, 'Published catalog operationIds must be unique.').toBe(
      publishedIds.length,
    );
    expect(new Set(documentedIds).size, 'apiOperations operationIds must be unique.').toBe(
      documentedIds.length,
    );
    expect(
      publishedIds.toSorted(),
      'Published catalog entries and apiOperations must use exactly the same operationIds.',
    ).toEqual(documentedIds.toSorted());

    for (const operation of apiOperations) {
      const entry = published.find((candidate) => candidate.operationId === operation.id);
      expect(
        entry,
        `${operation.id} is documented but has no published route classification`,
      ).toBeDefined();
      expect(entry?.path, `${operation.id} path drifted from its route catalog entry`).toBe(
        operation.path,
      );
      expect(entry?.method, `${operation.id} method drifted from its route catalog entry`).toBe(
        operation.method,
      );
    }
  });

  it('keeps stable public parameters, statuses, errors, auth, cache policy, and schemas explicit', () => {
    const stableOperations = apiOperations.filter((operation) => operation.stability === 'stable');
    expect(stablePublicApiContracts.map((contract) => contract.operationId).toSorted()).toEqual(
      stableOperations.map((operation) => operation.id).toSorted(),
    );

    for (const contract of stablePublicApiContracts) {
      const operation = stableOperations.find((candidate) => candidate.id === contract.operationId);
      expect(
        operation,
        `${contract.operationId} contract metadata has no stable operation`,
      ).toBeDefined();
      expect(operation?.parameters.map((parameter) => parameter.name)).toEqual(contract.parameters);
      expect(operation?.responses.map((response) => response.status)).toEqual(contract.statuses);
      expect(operation?.responseShapeName).toBe(contract.responseShapeName);
      const documentedErrors = operation?.responses
        .filter((response) => response.status !== '200')
        .map((response) => {
          const example = response.example;
          return example &&
            typeof example === 'object' &&
            'error' in example &&
            typeof example.error === 'string'
            ? example.error
            : undefined;
        });
      expect(documentedErrors).toEqual(contract.errorExamples);
      expect(contract.auth).toBe('none');
      expect(['public-db-day', 'framework-release-hour']).toContain(contract.cachePolicy);
    }
  });
});

describe('published API documentation invariants', () => {
  it('keeps all documentation copy complete in both locales', () => {
    for (const group of apiDocumentationGroups) {
      expectLocalizedPair(`${group.id} title`, group.title);
      expectLocalizedPair(`${group.id} description`, group.description);
    }

    for (const operation of apiOperations) {
      expectLocalizedPair(`${operation.id} summary`, operation.summary);
      expectLocalizedPair(`${operation.id} description`, operation.description);
      for (const parameter of operation.parameters) {
        expectLocalizedPair(`${operation.id} parameter ${parameter.name}`, parameter.description);
      }
      for (const response of operation.responses) {
        expectLocalizedPair(`${operation.id} response ${response.status}`, response.description);
      }
    }

    for (const locale of ['en', 'zh'] as const) {
      const documentation = getApiDocumentation(locale);
      expectNonempty(`${locale} title`, documentation.title);
      expectNonempty(`${locale} eyebrow`, documentation.eyebrow);
      expectNonempty(`${locale} description`, documentation.description);
      expectNonempty(`${locale} auth title`, documentation.auth.title);
      expectNonempty(`${locale} auth description`, documentation.auth.description);
      expectNonempty(`${locale} format title`, documentation.format.title);
      expectNonempty(`${locale} format description`, documentation.format.description);

      for (const quickstart of documentation.quickstarts) {
        expectNonempty(`${locale} quickstart ${quickstart.id} label`, quickstart.label);
        expectNonempty(`${locale} quickstart ${quickstart.id} description`, quickstart.description);
      }
      for (const convention of documentation.conventions) {
        expectNonempty(`${locale} convention ${convention.id} title`, convention.title);
        expectNonempty(`${locale} convention ${convention.id} description`, convention.description);
      }
      for (const note of documentation.schemaNotes) {
        expectNonempty(`${locale} schema note ${note.id} title`, note.title);
        expectNonempty(`${locale} schema note ${note.id} description`, note.description);
      }
      for (const group of documentation.groups) {
        expectNonempty(`${locale} group ${group.id} title`, group.title);
        expectNonempty(`${locale} group ${group.id} description`, group.description);
        for (const operation of group.operations) {
          expectNonempty(`${locale} operation ${operation.id} summary`, operation.summary);
          expectNonempty(`${locale} operation ${operation.id} description`, operation.description);
          for (const parameter of operation.parameters) {
            expectNonempty(
              `${locale} operation ${operation.id} parameter ${parameter.name}`,
              parameter.description,
            );
          }
          for (const response of operation.responses) {
            expectNonempty(
              `${locale} operation ${operation.id} response ${response.status}`,
              response.description,
            );
          }
        }
      }
    }
  });

  it('keeps shared percentile and precision descriptions on other dashboards', () => {
    for (const locale of ['en', 'zh'] as const) {
      const operations = getApiDocumentation(locale).groups.flatMap((group) => group.operations);
      const note = (view: string, name: string) =>
        operations
          .find((o) => o.id === `get-${view}-view`)!
          .parameters.find((p) => p.name === name)!.description;
      for (const view of [
        'first-token',
        'cache-reuse',
        'profit-estimator',
        'profit-estimator-per-gigawatt',
      ])
        expect(note(view, 'percentile')).toBe(
          locale === 'en'
            ? 'AgentX supports latency percentiles p75 and p90. CollectiveX supports p50, p90, p95 and p99.'
            : 'AgentX 延迟分位数为 p75 或 p90。CollectiveX 支持 p50、p90、p95 和 p99。',
        );
      expect(note('current-inferencex-image', 'precision')).toBe(
        locale === 'en'
          ? 'CollectiveX prefers fp8 among matching series. A bf16-only backend selects bf16 when precision is omitted. The image view trims whitespace, ignores case and defaults to all.'
          : 'CollectiveX 在匹配的序列中优先选择 fp8。省略精度时，若所选后端仅支持 bf16，则选用 bf16。镜像视图去除首尾空白、不区分大小写，默认 all。',
      );
    }
  });

  it('documents CollectiveX display names separately from the stable wire schema and selector keys', () => {
    for (const locale of ['en', 'zh'] as const) {
      const op = getApiDocumentation(locale)
        .groups.flatMap((group) => group.operations)
        .find((o) => o.id === 'get-collectivex-view')!;
      expect(op.responseShapeName).toBe('CollectiveXView');
      expect(op.description).toContain(
        locale === 'zh' ? '只读 CollectiveX EP' : 'Read-only CollectiveX EP',
      );
      const note = (name: string) => op.parameters.find((p) => p.name === name)!.description;
      for (const name of [
        'DeepEP V2',
        'DeepEP V2.6',
        'NCCL EP',
        'FlashInfer EP',
        'UCCL-EP',
        'MoRI',
      ])
        expect(note('backend')).toContain(name);
      expect(note('sku')).toContain('b200-nscale');
      expect(note('yAxis')).toContain('roundtrip');
      expect(note('swapSeries')).toContain('params.swapSeries');
      expect(note('swapSeries')).toContain('params.swapSeedSeries');
      for (const field of ['runs', 'workload', 'backend'])
        expect(note(field)).toContain('Kimi K3.1 Pro');
      expect(note('precision')).toContain(locale === 'zh' ? '仍使用 FP8' : 'keeps FP8');
      expect(note('phase')).toContain(locale === 'zh' ? '仍使用解码' : 'keeps Decode');
      expect(note('precision')).not.toMatch(/\ball\b/u);
      expect(note('percentile')).toContain('p50');
      expect(note('percentile')).not.toMatch(/AgentX|p75/u);
      const ep = op.responses.find((r) => r.status === '200')!.schema.properties!.ep.properties!;
      const swap = op.responses.find((response) => response.status === '200')!.schema.properties!
        .swap.properties!;
      expect(swap.points.items!.properties!.seriesLabel.type).toBe('string');
      expect(swap.ranges.items!.properties!.label.type).toBe('string');
      expect(swap.points.items!.properties!.seed.type).toBe('integer');
      for (const key of ['seriesId', 'colorKey', 'seedSeriesId', 'seedColorKey'])
        expect(swap.points.items!.properties![key].type).toBe('string');
      const fields = op.responses.find((r) => r.status === '200')!.schema.properties!;
      expect(fields).not.toHaveProperty('knownSupportAvailable');
      expect(fields.params.properties!.swapSeedSeries.items!.type).toBe('string');
      expect(fields.coverage.items!.properties!.coverage.items!.properties!.displayLabel.type).toBe(
        'string',
      );
      for (const key of ['skus', 'backends'])
        expect(fields.options.properties![key].items!.type).toBe('string');
      expect(
        swap.ranges.items!.properties!.points.items!.properties!.members.items!.properties!
          .seedSeriesId.type,
      ).toBe('string');
      expect(
        swap.ranges.items!.properties!.points.items!.properties!.members.items!.properties!.seed
          .type,
      ).toBe('integer');
      const lang = locale === 'zh' ? 'x-description-zh' : 'description';
      expect(ep.points.items!.properties!.seriesLabel).toHaveProperty(
        lang,
        expect.stringContaining('seriesId'),
      );
      expect(ep.ranges).toHaveProperty(
        lang,
        expect.stringContaining(locale === 'zh' ? '并列最佳' : 'tied'),
      );
    }
    expect(buildOpenApiDocument().components.schemas).toHaveProperty('CollectivexView');
  });

  it('publishes a separate reader cache revision on all model-aware CollectiveX examples', () => {
    for (const id of [
      'get-collectivex-latest',
      'get-collectivex-run',
      'list-collectivex-changelog',
      'get-collectivex-view',
    ]) {
      const operation = apiOperations.find((entry) => entry.id === id)!;
      const query = new URL(operation.curlUrl).searchParams;
      expect(query.get('v'), id).toBe('2');
      if (id !== 'get-collectivex-view') expect(query.get('version')).toBe('1');
      expect(operation.parameters.find((param) => param.name === 'v')).toMatchObject({
        required: false,
      });
    }
  });

  it('publishes EP identity on both dataset reads and the resolved model on the view', () => {
    for (const id of ['get-collectivex-latest', 'get-collectivex-run', 'get-collectivex-view']) {
      const operation = apiOperations.find((entry) => entry.id === id)!;
      const fields = operation.responses.find((response) => response.status === '200')!.schema
        .properties!;
      const view = id === 'get-collectivex-view';
      const series = view ? fields.ep.properties!.series : fields.series;
      const coverage = view ? fields.coverage.items!.properties!.coverage : fields.coverage;
      for (const rows of [series, coverage]) {
        expect(rows.items?.required).toEqual(['workload', 'routing', 'hidden', 'topk', 'experts']);
      }
      if (view) {
        for (const { name, schema, example, allowEmptyValue } of operation.parameters) {
          expect(schema.minLength).toBe(name === 'workload' ? 1 : undefined);
          expect(allowEmptyValue).toBe(name !== 'workload');
          expect(example).toMatch(/\S/u);
        }
        expect(operation.parameters.find((param) => param.name === 'workload')?.required).toBe(
          false,
        );
        expect(fields.params.properties?.workload.type).toEqual(['string', 'null']);
        expect(fields.params.properties?.activeSeries.items?.type).toBe('string');
        expect(fields.params.properties?.epSize.type).toBe('integer');
        expect(fields.params.properties?.phase.enum).toEqual(['decode', 'prefill']);
        expect(fields.params.properties?.modes.items?.enum).toEqual(['normal', 'low-latency']);
        expect(fields.params.properties?.precision.enum).toEqual(['fp8', 'bf16']);
        expect(fields.params.required).toEqual(['workload']);
        expect(fields.params.properties?.runs.items?.type).toBe('string');
        expect(fields.params.properties).not.toHaveProperty('discardedFilters');
        expect(fields.params.properties?.operation.enum).toContain('stage');
        expect(fields.params.properties?.percentile.enum).toContain('p90');
        expect(fields).not.toHaveProperty('legacyWorkloadNotice');
        const document = buildOpenApiDocument('https://api-docs.test');
        const pathItem = document.paths[operation.path] as {
          get: { parameters: { name: string; allowEmptyValue?: boolean }[] };
        };
        expect(
          pathItem.get.parameters.find((param) => param.name === 'runs')?.allowEmptyValue,
        ).toBe(true);
        expect(series.items?.properties?.series_id.type).toBe('string');
        expect(series.items?.properties?.display_pool.type).toBe('string');
        expect(fields.params.properties?.operation.enum).toContain('roundtrip');
        expect(fields.options.properties?.workloads.items?.type).toBe('string');
      }
    }
  });

  it('documents model-filtered changelog reads and pre-workload changes', () => {
    const operation = apiOperations.find((entry) => entry.id === 'list-collectivex-changelog')!;
    expect(operation.parameters.find((param) => param.name === 'workload')).toMatchObject({
      required: false,
      schema: { minLength: 1 },
    });
    const entries = operation.responses.find((r) => r.status === '200')!.schema.properties!.entries;
    const change = entries.items!.properties!.changes.items!;
    expect(change.properties?.workload.type).toEqual(['string', 'null']);
    expect(change.required).not.toContain('workload');
  });

  it('documents optional submission topology and CollectiveX KV fields', () => {
    const submissions = apiOperations.find((operation) => operation.id === 'get-submissions');
    const submissionSummary = submissions?.responses.find((response) => response.status === '200')
      ?.schema.properties?.summary?.items?.properties;
    expect(submissionSummary).toMatchObject({
      prefill_tp: { type: 'integer' },
      prefill_ep: { type: 'integer' },
      decode_tp: { type: 'integer' },
      decode_ep: { type: 'integer' },
    });

    const latest = apiOperations.find((operation) => operation.id === 'get-collectivex-latest');
    const latestSchema = latest?.responses.find((response) => response.status === '200')?.schema;
    expect(latestSchema?.properties?.run?.properties).toMatchObject({
      kv_requested_cases: { type: 'integer' },
      kv_measured_cases: { type: 'integer' },
    });
    expect(latestSchema?.properties?.kv).toMatchObject({ type: 'array' });
    expect(latestSchema?.required).not.toContain('kv');

    const runs = apiOperations.find((operation) => operation.id === 'list-collectivex-runs');
    const runSummary = runs?.responses.find((response) => response.status === '200')?.schema
      .properties?.runs?.items?.properties;
    expect(runSummary?.kv_cases).toMatchObject({ type: 'object' });
  });

  it.each([
    'get-benchmark-siblings',
    'get-request-timeline',
    'get-server-log-files',
    'get-trace-server-metrics',
  ])('documents safe positive integer bounds for %s', (operationId) => {
    const operation = apiOperations.find((candidate) => candidate.id === operationId);
    expect(operation?.parameters.find((parameter) => parameter.name === 'id')?.schema).toEqual({
      type: 'integer',
      minimum: 1,
      maximum: Number.MAX_SAFE_INTEGER,
    });
  });

  it('uses canonical shared-route error examples', () => {
    const bulkIds = [
      'get-agentic-aggregates',
      'get-derived-agentic-metrics',
      'get-trace-availability',
      'get-trace-histograms',
    ];
    const singleId = [
      'get-benchmark-siblings',
      'get-request-timeline',
      'get-server-log',
      'get-trace-server-metrics',
    ];

    for (const operationId of bulkIds) {
      const operation = apiOperations.find((candidate) => candidate.id === operationId);
      expect(operation?.responses.find((response) => response.status === '400')?.example).toEqual({
        error: 'ids query param is required',
      });
    }
    for (const operationId of singleId) {
      const operation = apiOperations.find((candidate) => candidate.id === operationId);
      expect(operation?.responses.find((response) => response.status === '400')?.example).toEqual({
        error: 'id is required (benchmark_result_id)',
      });
    }
  });

  it('documents every path parameter and at least one successful response', () => {
    for (const operation of apiOperations) {
      const pathNames = pathParameterNames(operation.path).toSorted();
      const documentedPathParameters = operation.parameters
        .filter((parameter) => parameter.location === 'path')
        .map((parameter) => parameter.name)
        .toSorted();

      expect(
        documentedPathParameters,
        `${operation.id} must document exactly the parameters in its OpenAPI path template.`,
      ).toEqual(pathNames);
      for (const parameter of operation.parameters.filter((item) => item.location === 'path')) {
        expect(
          parameter.required,
          `${operation.id} path parameter ${parameter.name} must be required`,
        ).toBe(true);
      }
      expect(
        operation.responses.some((response) => response.status.startsWith('2')),
        `${operation.id} must document a 2xx response.`,
      ).toBe(true);
    }
  });

  it('keeps the OpenAPI paths and operations in exact parity with apiOperations', () => {
    const document = buildOpenApiDocument('https://api-docs.test');
    const projected = new Map<string, Record<string, unknown>>();

    for (const [apiPath, pathItemValue] of Object.entries(document.paths)) {
      const pathItem = pathItemValue as Record<string, unknown>;
      for (const method of HTTP_METHODS) {
        const operationValue = pathItem[method.toLowerCase()];
        if (operationValue === undefined) continue;
        projected.set(`${method} ${apiPath}`, operationValue as Record<string, unknown>);
      }
    }

    const documentedKeys = apiOperations
      .map((operation) => `${operation.method} ${operation.path}`)
      .toSorted();
    expect(
      [...projected.keys()].toSorted(),
      'OpenAPI paths/methods must exactly match the published apiOperations registry.',
    ).toEqual(documentedKeys);

    const projectedOperationIds: string[] = [];
    for (const operation of apiOperations) {
      const key = `${operation.method} ${operation.path}`;
      const openApiOperation = projected.get(key);
      expect(
        openApiOperation,
        `${operation.id} is missing from the OpenAPI projection`,
      ).toBeDefined();
      expect(
        openApiOperation?.operationId,
        `${operation.id} has a mismatched OpenAPI operationId`,
      ).toBe(operation.id);
      projectedOperationIds.push(String(openApiOperation?.operationId));

      const responses = openApiOperation?.responses as Record<string, unknown> | undefined;
      expect(
        responses && Object.keys(responses).some((status) => status.startsWith('2')),
        `${operation.id} must project a 2xx OpenAPI response.`,
      ).toBe(true);

      const parameters =
        (openApiOperation?.parameters as readonly Record<string, unknown>[] | undefined) ?? [];
      const projectedPathParameters = parameters
        .filter((parameter) => parameter.in === 'path')
        .map((parameter) => String(parameter.name))
        .toSorted();
      for (const parameter of parameters.filter((item) => item.in === 'path')) {
        expect(
          parameter.required,
          `${operation.id} OpenAPI path parameter ${String(parameter.name)} must be required.`,
        ).toBe(true);
      }
      expect(
        projectedPathParameters,
        `${operation.id} OpenAPI projection must include every path parameter.`,
      ).toEqual(pathParameterNames(operation.path).toSorted());
    }

    expect(new Set(projectedOperationIds).size, 'OpenAPI operationIds must be unique.').toBe(
      projectedOperationIds.length,
    );
  });
});
