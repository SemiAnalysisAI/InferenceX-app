import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'bun:test';

const SRC = path.resolve(import.meta.dirname, '../..');

/** Analytics calls and the indexes of their event name and properties arguments. */
const TRACKING_CALLS: Record<string, { event: number; properties: number }> = {
  track: { event: 0, properties: 1 },
  trackOncePerPageview: { event: 0, properties: 1 },
  trackOncePerSession: { event: 0, properties: 1 },
  trackServer: { event: 0, properties: 1 },
  captureServer: { event: 0, properties: 1 },
  useDialogCloseTracking: { event: 1, properties: 2 },
  useSearchTracking: { event: 0, properties: 2 },
};
const TRACKING_CALL_NAMES = Object.keys(TRACKING_CALLS);

/** `[section]_[action]`: lowercase words joined by underscores, at least two. */
const EVENT_NAME = /^[a-z0-9]+(?:_[a-z0-9]+)+$/u;
const EVENT_NAME_FRAGMENT = /^[a-z0-9_]*$/u;

/** Keys that would carry the text a user typed; send `query_length` via useSearchTracking. */
const SEARCH_TEXT_KEYS = new Set(['query', 'q', 'search', 'term', 'text']);

/** Keys replaced by a canonical name. */
const LEGACY_KEYS: Record<string, string> = {
  hw: 'gpu',
  hwKey: 'gpu',
  hw_key: 'gpu',
  hardware: 'gpu',
  sku: 'gpu',
  gpu_a: 'gpus',
  gpu_b: 'gpus',
  dir: 'sort_dir',
  expanded: 'enabled',
  visible: 'enabled',
  checked: 'enabled',
  open: 'enabled',
};

interface Found {
  text: string;
  line: number;
}

/**
 * Event names written in the call, with `fragment` set for the static parts of a template literal.
 * A name that arrives through a variable, a constant or a component prop is not checked.
 */
function eventNames(node: ts.Expression, line: number): (Found & { fragment: boolean })[] {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return [{ text: node.text, line, fragment: false }];
  }
  if (ts.isConditionalExpression(node)) {
    return [...eventNames(node.whenTrue, line), ...eventNames(node.whenFalse, line)];
  }
  if (ts.isTemplateExpression(node)) {
    return [node.head, ...node.templateSpans.map((span) => span.literal)].map((part) => ({
      text: part.text,
      line,
      fragment: true,
    }));
  }
  return [];
}

function trackingCalls(file: string) {
  const keys: Found[] = [];
  const names: ReturnType<typeof eventNames> = [];
  const text = readFileSync(file, 'utf8');
  if (!TRACKING_CALL_NAMES.some((name) => text.includes(name))) return { keys, names };
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lineOf = (node: ts.Node) =>
    source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const call = TRACKING_CALLS[node.expression.text];
      const event = call && node.arguments[call.event];
      if (event) names.push(...eventNames(event, lineOf(event)));
      const argument = call && node.arguments[call.properties];
      if (argument && ts.isObjectLiteralExpression(argument)) {
        for (const property of argument.properties) {
          const { name } = property;
          if (!name || !(ts.isIdentifier(name) || ts.isStringLiteral(name))) continue;
          keys.push({ text: name.text, line: lineOf(property) });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { keys, names };
}

const sourceFiles = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((entry) => /\.tsx?$/u.test(entry) && !/\.test\.tsx?$/u.test(entry))
  .map((entry) => ({ entry, ...trackingCalls(path.join(SRC, entry)) }));

describe('analytics event property keys', () => {
  it('uses canonical snake_case keys in every tracking call', () => {
    const offenders: string[] = [];
    let checkedKeys = 0;
    for (const { entry, keys } of sourceFiles) {
      for (const { text: key, line } of keys) {
        checkedKeys += 1;
        if (/[A-Z]/u.test(key)) offenders.push(`${entry}:${line} ${key} is not snake_case`);
        else if (key in LEGACY_KEYS) {
          offenders.push(`${entry}:${line} ${key} should be ${LEGACY_KEYS[key]}`);
        } else if (SEARCH_TEXT_KEYS.has(key)) {
          offenders.push(`${entry}:${line} ${key} carries typed text; send query_length instead`);
        }
      }
    }
    expect(offenders).toEqual([]);
    expect(checkedKeys).toBeGreaterThan(0);
  });

  it('names each event written in a tracking call [section]_[action] in lowercase snake_case', () => {
    const offenders: string[] = [];
    let checkedNames = 0;
    for (const { entry, names } of sourceFiles) {
      for (const { text, line, fragment } of names) {
        checkedNames += 1;
        if (!(fragment ? EVENT_NAME_FRAGMENT : EVENT_NAME).test(text)) {
          offenders.push(`${entry}:${line} ${JSON.stringify(text)} is not [section]_[action]`);
        }
      }
    }
    expect(offenders).toEqual([]);
    expect(checkedNames).toBeGreaterThan(0);
  });
});
