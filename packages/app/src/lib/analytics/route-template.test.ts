import { globSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'bun:test';

import {
  DYNAMIC_ROUTE_TEMPLATES,
  localeForPathname,
  routeTemplateForPathname,
} from './route-template';

describe('routeTemplateForPathname', () => {
  it('has a template for every dynamic page in both locales', () => {
    // The /zh catch-all only renders the 404 page; as a template it would swallow every static path.
    const untemplated = new Set(['/[...notFound]']);
    const pages = globSync('**/[[]*/**/page.tsx', {
      cwd: path.join(import.meta.dirname, '../../app'),
    });
    expect(pages.length).toBeGreaterThan(0);
    const missing = pages
      .map((page) => `/${path.dirname(page)}`.replaceAll(/\/\([^/]+\)/g, ''))
      .filter((route) => !untemplated.has(route.replace(/^\/zh(?=\/)/, '')))
      .filter(
        (route) =>
          !(DYNAMIC_ROUTE_TEMPLATES as readonly string[]).includes(routeTemplateForPathname(route)),
      );
    expect(missing).toEqual([]);
  });

  it('maps dynamic pages to their template in both locales', () => {
    expect(routeTemplateForPathname('/infx/inference/kimi-k3')).toBe('/infx/inference/[model]');
    expect(routeTemplateForPathname('/zh/infx/inference/kimi-k3')).toBe('/infx/inference/[model]');
    expect(routeTemplateForPathname('/compare/h100-vs-b200/8k1k')).toBe(
      '/compare/[slug]/[scenario]',
    );
    expect(routeTemplateForPathname('/infx/profit-estimator/dsr1/a/b/c')).toBe(
      '/infx/profit-estimator/[model]/[...filters]',
    );
  });

  it('prefers static segments over dynamic ones', () => {
    expect(routeTemplateForPathname('/infx/inference/agentic/42')).toBe(
      '/infx/inference/agentic/[id]',
    );
    expect(routeTemplateForPathname('/infx/inference/logs/42')).toBe('/infx/inference/logs/[id]');
    expect(routeTemplateForPathname('/infx/inference/agentic')).toBe('/infx/inference/agentic');
  });

  it('keeps static pages and the locale root as-is', () => {
    expect(routeTemplateForPathname('/')).toBe('/');
    expect(routeTemplateForPathname('/zh')).toBe('/');
    expect(routeTemplateForPathname('/zh/overview')).toBe('/overview');
    expect(routeTemplateForPathname('/infx/inference')).toBe('/infx/inference');
    expect(routeTemplateForPathname('/blog/')).toBe('/blog');
  });

  it('does not treat a /zh-prefixed English slug as Chinese', () => {
    expect(routeTemplateForPathname('/zhfoo')).toBe('/zhfoo');
    expect(localeForPathname('/zhfoo')).toBe('en');
    expect(localeForPathname('/zh/blog/x')).toBe('zh');
  });
});
