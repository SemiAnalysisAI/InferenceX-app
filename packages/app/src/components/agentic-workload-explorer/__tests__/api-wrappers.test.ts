import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'bun:test';
import ts from 'typescript';
import { runAllTimersAsync, useFakeTimers, useRealTimers } from '@/test/helpers';

import type { NextRequest } from 'next/server';

import {
  ANON_ONLY_VISIBILITY,
  CDN_CACHE_CONTROL,
  withExplorerRoute,
} from '@/lib/agentic-workload-explorer/api';

function makeRequest(): NextRequest {
  return {
    method: 'GET',
    headers: new Headers(),
    url: 'http://localhost:3000/api/v1/agentic-workload-explorer/test',
  } as unknown as NextRequest;
}

function isWrapped(init: ts.Expression | undefined): boolean {
  return (
    init !== undefined &&
    ts.isCallExpression(init) &&
    ts.isIdentifier(init.expression) &&
    init.expression.text === 'withExplorerRoute'
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('withExplorerRoute', () => {
  // A bare handler skips the wrapper's replica-conflict retry and its 500 response, and never
  // receives the anonymized-only visibility filter.
  it('wraps every explorer route handler', () => {
    const routeDir = path.resolve(
      import.meta.dirname,
      '../../../app/api/v1/agentic-workload-explorer',
    );
    const files = globSync('**/route.ts', { cwd: routeDir });
    expect(files.length).toBeGreaterThan(0);
    const unwrapped = files.flatMap((file) => {
      const source = ts.createSourceFile(
        file,
        readFileSync(path.join(routeDir, file), 'utf8'),
        ts.ScriptTarget.Latest,
      );
      // Route files export handlers (upper case) and segment config such as `maxDuration`.
      const handlers: { name: string; wrapped: boolean }[] = [];
      for (const node of source.statements) {
        if (ts.isExportDeclaration(node)) handlers.push({ name: 're-export', wrapped: false });
        const exported = ts.canHaveModifiers(node)
          ? ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
          : false;
        if (!exported) continue;
        if (ts.isFunctionDeclaration(node)) {
          handlers.push({ name: node.name?.text ?? 'default', wrapped: false });
        }
        if (!ts.isVariableStatement(node)) continue;
        for (const { name, initializer } of node.declarationList.declarations) {
          // `export const { GET } = handlers` hides what GET is, so it counts as unwrapped.
          if (!ts.isIdentifier(name)) handlers.push({ name: 'destructured', wrapped: false });
          else if (/^[A-Z]+$/u.test(name.text)) {
            handlers.push({ name: name.text, wrapped: isWrapped(initializer) });
          }
        }
      }
      if (handlers.length === 0) return [`${file}: no handler`];
      return handlers.filter((h) => !h.wrapped).map((h) => `${file}: ${h.name}`);
    });
    expect(unwrapped).toEqual([]);
  });

  it('always hands the handler the anonymized-only visibility filter', async () => {
    const handler = vi.fn(() => Promise.resolve({ ok: true }));
    await withExplorerRoute(handler)(makeRequest());
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ vis: ANON_ONLY_VISIBILITY }));
    expect(ANON_ONLY_VISIBILITY).not.toBeNull();
  });

  it('resolves route params for the handler', async () => {
    const handler = vi.fn(() => Promise.resolve({}));
    await withExplorerRoute(handler)(makeRequest(), {
      params: Promise.resolve({ id: 'abc' }),
    });
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ params: { id: 'abc' } }));
  });

  it('camelCases data and marks success responses CDN-cacheable', async () => {
    const res = await withExplorerRoute(() => Promise.resolve({ request_count: 3 }))(makeRequest());
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe(CDN_CACHE_CONTROL);
    await expect(res.json()).resolves.toEqual({ requestCount: 3 });
  });

  it('passes Response results through untouched', async () => {
    const notFound = Response.json({ error: 'Not found' }, { status: 404 });
    const res = await withExplorerRoute(() => Promise.resolve(notFound))(makeRequest());
    expect(res).toBe(notFound);
  });

  it('returns a sanitized, uncached 500 when the handler throws', async () => {
    const res = await withExplorerRoute(() =>
      Promise.reject(new Error('ECONNREFUSED postgres://private-host/internal-database')),
    )(makeRequest());
    expect(res.status).toBe(500);
    expect(res.headers.get('Cache-Control')).toBeNull();
    await expect(res.json()).resolves.toEqual({ error: 'Internal server error' });
  });

  it('retries replica recovery conflicts (40001) and then succeeds', async () => {
    useFakeTimers();
    const conflict = Object.assign(new Error('conflict with recovery'), { code: '40001' });
    const flaky = vi.fn().mockRejectedValueOnce(conflict).mockResolvedValueOnce({ data: 'ok' });
    const pending = withExplorerRoute(flaky)(makeRequest());
    await runAllTimersAsync();
    const res = await pending;
    useRealTimers();
    expect(res.status).toBe(200);
    expect(flaky).toHaveBeenCalledTimes(2);
  });

  it('does not retry other errors', async () => {
    const failing = vi.fn(() => Promise.reject(new Error('boom')));
    const res = await withExplorerRoute(failing)(makeRequest());
    expect(res.status).toBe(500);
    expect(failing).toHaveBeenCalledTimes(1);
  });
});
