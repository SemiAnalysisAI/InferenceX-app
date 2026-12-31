import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { themePrepaintScript } from './themes/theme-prepaint';
import { APP_THEMES, RETIRED_THEME_COLORS } from './themes/themes';

const src = path.resolve(import.meta.dirname, '..');
const optionalThemes = Object.keys(RETIRED_THEME_COLORS);
const optionalDirectory = new RegExp(`^components/(?:${optionalThemes.join('|')})/`);
const engine = /^(?:three|@react-three\/[^/]+|@dimforge\/rapier[^/]*)(?:\/|$)/;
const optionalAsset = new RegExp(
  `(?:/decorative/(?:${optionalThemes.join('|')})/|minecraft-click\\.mp3|Monocraft-|Pricedown|ChaletComprime|Excalifont-|Lego-|Ghibli-|Simpsons-|SouthPark-|Csgo-|OrangeChicken-)`,
  'i',
);

function imports(text: string): string[] {
  const file = ts.createSourceFile(
    'module.tsx',
    text,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.TSX,
  );
  const result: string[] = [];
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const typeOnly = ts.isImportDeclaration(node)
        ? node.importClause?.isTypeOnly ||
          (!node.importClause?.name &&
            node.importClause?.namedBindings &&
            ts.isNamedImports(node.importClause.namedBindings) &&
            node.importClause.namedBindings.elements.length > 0 &&
            node.importClause.namedBindings.elements.every((element) => element.isTypeOnly))
        : node.isTypeOnly ||
          (node.exportClause &&
            ts.isNamedExports(node.exportClause) &&
            node.exportClause.elements.length > 0 &&
            node.exportClause.elements.every((element) => element.isTypeOnly));
      if (!typeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier))
        result.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'require' &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      result.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return result;
}

const resolvedBases = new Map<string, string | undefined>();

function resolve(from: string, specifier: string): string | undefined {
  const base = specifier.startsWith('@/')
    ? path.join(src, specifier.slice(2))
    : specifier.startsWith('.')
      ? path.resolve(path.dirname(from), specifier)
      : undefined;
  if (!base) return;
  if (!resolvedBases.has(base))
    resolvedBases.set(
      base,
      ['', '.ts', '.tsx', '.js', '.jsx', '.css', '/index.ts', '/index.tsx']
        .map((extension) => base + extension)
        .find((candidate) => existsSync(candidate) && statSync(candidate).isFile()),
    );
  return resolvedBases.get(base);
}

function routeEntries(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === 'api' ? [] : routeEntries(file);
    return /^(?:page|layout|loading|error|not-found|template|global-error)\.tsx?$/.test(entry.name)
      ? [file]
      : [];
  });
}

describe('optional theme import boundary', () => {
  it('maps legacy preferences before paint without rewriting normal or embedded preferences', () => {
    // oxlint-disable-next-line no-new-func, unicorn/new-for-builtins -- exercise the emitted script.
    const prepaint = Function('location', 'localStorage', themePrepaintScript());
    for (const [saved, expected] of [
      ['minecraft', 'dark'],
      ['orange-chicken', 'light'],
      ['dark', 'dark'],
      ['light', 'light'],
      ['system', 'system'],
      [null, null],
    ]) {
      for (const pathname of ['/', '/zh', '/embed/model/example', '/zh/embed/model/example']) {
        let value = saved;
        prepaint(
          { pathname },
          {
            getItem: (key: string) => (key === 'theme' ? value : null),
            setItem: (key: string, next: string) => {
              if (key === 'theme') value = next;
            },
          },
        );
        expect(value).toBe(pathname.includes('/embed/') ? saved : expected);
      }
    }
    expect(() =>
      prepaint(
        { pathname: '/' },
        {
          getItem: () => {
            throw new Error('Storage unavailable');
          },
        },
      ),
    ).not.toThrow();
  });

  it('follows static imports, re-exports and require without crossing dynamic boundaries', () => {
    expect(
      imports(`
        import 'a.css';
        import Theme from './theme';
        import type { ThemeType } from './types';
        import { type AnotherType } from './types';
        export { x } from './barrel';
        export * from './other';
        export type { Y } from './types';
        export { type Z } from './types';
        const a = require('./legacy');
        const b = () => import('./lazy');
      `),
    ).toEqual(['a.css', './theme', './barrel', './other', './legacy']);
  });

  it('keeps every page and shared layout free of eager optional code, engines and asset CSS', () => {
    const roots = routeEntries(path.join(src, 'app'));
    expect(roots.length).toBeGreaterThan(20);
    const queue = roots.map((file) => ({ file, chain: [path.relative(src, file)] }));
    const seen = new Set<string>();
    const violations: string[] = [];
    for (const { file, chain } of queue) {
      if (seen.has(file)) continue;
      seen.add(file);
      const relative = path.relative(src, file).replaceAll(path.sep, '/');
      if (optionalDirectory.test(relative)) violations.push(chain.join(' → '));
      const text = readFileSync(file, 'utf8');
      const dependencies = file.endsWith('.css')
        ? [...text.matchAll(/@import\s+['"](?<url>[^'"]+)['"]/g)].map((match) => match.groups!.url)
        : imports(text);
      if (file.endsWith('.css')) {
        for (const match of text.matchAll(/(?:url\([^)]*\)|@font-face\s*\{[^}]*\})/g))
          if (optionalAsset.test(match[0])) violations.push(`${chain.join(' → ')}: ${match[0]}`);
      }
      for (const dependency of dependencies) {
        if (engine.test(dependency)) violations.push([...chain, dependency].join(' → '));
        const resolved = resolve(file, dependency);
        if (resolved)
          queue.push({ file: resolved, chain: [...chain, path.relative(src, resolved)] });
      }
    }
    expect(seen.has(path.join(src, 'components/ui/mode-toggle.tsx'))).toBe(true);
    expect(APP_THEMES).toEqual(['light', 'dark']);
    expect(seen.has(path.join(src, 'app/globals.css'))).toBe(true);
    expect(violations, 'Keep decorative assets and engines out of the page graph').toEqual([]);
  });
});
