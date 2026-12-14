/**
 * The vendor preview manifest rules, shared with InferenceX `vgbench preview-check`. The rules
 * live in InferenceX `video-generation/previews/manifest-rules.json`; `previews/manifest-rules.json`
 * here is a byte-identical copy (its sha256 is pinned in `vendor-preview.test.ts`). This file only
 * interprets them, so a shape rule changes in that JSON, never here.
 */

import rulesJson from './previews/manifest-rules.json';

export type Rule = { description?: string } & (
  | { type: 'object'; keys: Record<string, Rule> }
  | { type: 'array'; min_items?: number; items: Rule }
  | {
      type: 'string';
      pattern?: string;
      not_pattern?: string;
      nonempty?: boolean;
      template?: string;
    }
  | { type: 'integer'; minimum?: number }
  | { const: unknown }
  | { enum: unknown[] }
);

export interface ConformanceCase {
  name: string;
  expect: 'valid' | 'invalid';
  manifest_set?: Record<string, unknown>;
  manifest_delete?: string[];
  file_write?: Record<string, string>;
  file_delete?: string[];
  file_symlink?: Record<string, string>;
}

export interface ManifestRules {
  schema_version: 1;
  manifest: Rule;
  server_command_max_bytes: number;
  known_workloads: Record<string, string>;
  conformance: ConformanceCase[];
}

export const MANIFEST_RULES = rulesJson as unknown as ManifestRules;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const describe = (v: unknown) => JSON.stringify(v) ?? String(v);

/** Every way `value` breaks `rule`, as `<path> <problem>`. `parent` fills a string template. */
export function ruleErrors(
  rule: Rule,
  value: unknown,
  path = 'manifest',
  parent: Record<string, unknown> = {},
): string[] {
  const errors = nodeErrors(rule, value, path, parent);
  // A rule's description, when it has one, is the message for its own value; nested keys keep theirs.
  const own = (message: string) => message.startsWith(`${path} `);
  return rule.description === undefined || 'keys' in rule
    ? errors
    : [
        ...new Set(
          errors.map((message) => (own(message) ? `${path} ${rule.description}` : message)),
        ),
      ];
}

function nodeErrors(
  rule: Rule,
  value: unknown,
  path: string,
  parent: Record<string, unknown>,
): string[] {
  if ('const' in rule)
    return value === rule.const ? [] : [`${path} must be ${describe(rule.const)}`];
  if ('enum' in rule)
    return rule.enum.includes(value)
      ? []
      : [`${path} must be one of ${rule.enum.map(describe).join(', ')}`];
  switch (rule.type) {
    case 'object': {
      if (!isObject(value)) return [`${path} must be an object`];
      const errors: string[] = [];
      for (const key of Object.keys(value))
        if (!Object.hasOwn(rule.keys, key)) errors.push(`${path}.${key} is not an allowed key`);
      for (const [key, child] of Object.entries(rule.keys))
        if (Object.hasOwn(value, key))
          errors.push(...ruleErrors(child, value[key], `${path}.${key}`, value));
        else errors.push(`${path}.${key} is required`);
      return errors;
    }
    case 'array': {
      if (!Array.isArray(value)) return [`${path} must be an array`];
      const errors: string[] = [];
      if (rule.min_items !== undefined && value.length < rule.min_items)
        errors.push(`${path} must have at least ${rule.min_items} item(s)`);
      value.forEach((item, i) => errors.push(...ruleErrors(rule.items, item, `${path}[${i}]`)));
      return errors;
    }
    case 'string': {
      if (typeof value !== 'string') return [`${path} must be a string`];
      const errors: string[] = [];
      if (rule.nonempty && value.trim() === '') errors.push(`${path} must not be empty`);
      if (rule.pattern !== undefined && !new RegExp(`^(?:${rule.pattern})$`, 'u').test(value))
        errors.push(`${path} must match ${rule.pattern}`);
      if (rule.not_pattern !== undefined && new RegExp(rule.not_pattern, 'u').test(value))
        errors.push(`${path} must not match ${rule.not_pattern}`);
      if (rule.template !== undefined) {
        const expected = rule.template.replaceAll(/\{(?<key>\w+)\}/gu, (_, key: string) =>
          String(parent[key]),
        );
        if (value !== expected) errors.push(`${path} must be ${describe(expected)}`);
      }
      return errors;
    }
    case 'integer': {
      if (typeof value !== 'number' || !Number.isSafeInteger(value))
        return [`${path} must be an integer`];
      return rule.minimum !== undefined && value < rule.minimum
        ? [`${path} must be at least ${rule.minimum}`]
        : [];
    }
  }
}
