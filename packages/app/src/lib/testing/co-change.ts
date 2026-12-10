import ts from 'typescript';

/**
 * Files that must change together, and files that must never change, checked against a PR's
 * `git diff --name-status`. Each rule has an id a PR can waive with the `co-change/<id>` label.
 *
 * A path ending in `/` matches everything under it; `*` matches within one path segment. A trigger
 * with `symbols` fires only when one of those top-level declarations, or a declaration in the same
 * file that it mentions, changed in code. Imports are not followed: list the other file too.
 */

type Trigger = string | { path: string; symbols: readonly string[] };

interface CoChangeRule {
  id: string;
  when: readonly Trigger[];
  /** The companion that must change too. Without one, the change itself is the violation. */
  requires?: string;
  /** Additions do not trigger, so new files may be added under a write-once path. */
  ignoreAdded?: boolean;
  message: string;
}

export interface FileChange {
  /** git status letter: A, M, D or T (diffed with --no-renames, so a rename is D plus A). */
  status: string;
  path: string;
  /** Top-level declarations whose source changed; undefined (not computed) counts as all of them. */
  symbols?: readonly string[];
}

const ISO_INTERACTIVITY_PY = '.claude/skills/write-inferencex-blog/iso_interactivity.py';

export const CO_CHANGE_RULES: readonly CoChangeRule[] = [
  {
    id: 'interpolation',
    when: [
      {
        path: 'packages/app/src/components/calculator/interpolation.ts',
        symbols: [
          'paretoFrontUpperLeft',
          'sign',
          'monotoneSlopes',
          'hermiteInterpolate',
          'recoverReciprocalNumerator',
          'reciprocalMetricAt',
        ],
      },
      {
        path: 'packages/app/src/components/inference/hooks/interpolated-trend-core.ts',
        symbols: [
          'RECIPROCAL_OF_THROUGHPUT',
          'PROPORTIONAL_TO_THROUGHPUT',
          'recoverProportionalMultiplier',
          'buildInterpolationCurve',
          'interpolateMetricAtInteractivity',
        ],
      },
      {
        path: 'packages/app/src/components/inference/token-revenue.ts',
        symbols: [
          'tokenMixSetsPrice',
          'inputTokenShareForRevenue',
          'tokenRevenueFromRatesPerGpuHour',
        ],
      },
      {
        path: 'packages/app/src/lib/benchmarks/chip-basis.ts',
        symbols: ['measuredInputShare'],
      },
      'packages/app/src/lib/calculator/cache-pricing.ts',
    ],
    requires: ISO_INTERACTIVITY_PY,
    message: `changes the chart interpolation that ${ISO_INTERACTIVITY_PY} ports 1:1 for blog iso-interactivity tables; port the change there and confirm its output matches the chart.`,
  },
  {
    id: 'compare-zh',
    when: ['packages/app/src/lib/compare/compare-ssr.ts'],
    requires: 'packages/app/src/lib/compare/compare-ssr-zh.ts',
    message: 'changes English compare narrative templates; port them to the /zh templates.',
  },
  {
    id: 'compare-variant-zh',
    when: ['packages/app/src/lib/compare/compare-variant-ssr.ts'],
    requires: 'packages/app/src/lib/compare/compare-variant-ssr-zh.ts',
    message: 'changes English variant compare narrative templates; port them to the /zh templates.',
  },
  {
    id: 'migrations-immutable',
    when: ['packages/db/migrations*/'],
    ignoreAdded: true,
    message:
      'edits, deletes or renames an applied migration; add a new numbered migration instead.',
  },
];

function patternRegExp(pattern: string): RegExp {
  const source = pattern
    .split('*')
    .map((part) => part.replaceAll(/[.+?^${}()|[\]\\]/gu, String.raw`\$&`))
    .join('[^/]*');
  return new RegExp(`^${source}${pattern.endsWith('/') ? '' : '$'}`, 'u');
}

export function matchesPattern(pattern: string, path: string): boolean {
  return patternRegExp(pattern).test(path);
}

function triggers(trigger: Trigger, change: FileChange): boolean {
  if (typeof trigger === 'string') return matchesPattern(trigger, change.path);
  if (trigger.path !== change.path) return false;
  return change.symbols?.some((symbol) => trigger.symbols.includes(symbol)) ?? true;
}

/** Returns one message per rule the changes break, skipping rule ids in `allow`. */
export function checkCoChanges(changes: readonly FileChange[], allow: readonly string[]): string[] {
  const errors: string[] = [];
  for (const rule of CO_CHANGE_RULES) {
    if (allow.includes(rule.id)) continue;
    const fired = changes.filter(
      (change) =>
        !(rule.ignoreAdded && change.status === 'A') &&
        rule.when.some((trigger) => triggers(trigger, change)),
    );
    if (fired.length === 0) continue;
    const { requires } = rule;
    if (requires && changes.some((change) => matchesPattern(requires, change.path))) continue;
    errors.push(`[${rule.id}] ${fired.map((change) => change.path).join(', ')} ${rule.message}`);
  }
  return errors;
}

interface Declaration {
  /** The declaration's tokens, so comments and layout never count as a change. */
  text: string;
  /** Every identifier the declaration mentions. */
  mentions: ReadonlySet<string>;
}

/** The identifiers a declaration binds: one, or every leaf of a destructuring pattern. */
function boundIdentifiers(name: ts.BindingName): ts.Identifier[] {
  if (ts.isIdentifier(name)) return [name];
  return name.elements.flatMap((element) =>
    ts.isOmittedExpression(element) ? [] : boundIdentifiers(element.name),
  );
}

/** Maps each top-level value declaration to its code; types are left out, they change no number. */
export function topLevelDeclarations(fileName: string, source: string): Map<string, Declaration> {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const declarations = new Map<string, Declaration>();
  for (const statement of file.statements) {
    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) continue;
    const names = ts.isVariableStatement(statement)
      ? statement.declarationList.declarations.flatMap((declaration) =>
          boundIdentifiers(declaration.name),
        )
      : [(statement as ts.DeclarationStatement).name];
    const tokens: string[] = [];
    const mentions = new Set<string>();
    const visit = (node: ts.Node): void => {
      if (ts.isJSDoc(node)) return;
      const children = node.getChildren(file);
      if (children.length === 0) tokens.push(node.getText(file));
      if (ts.isIdentifier(node)) mentions.add(node.text);
      for (const child of children) visit(child);
    };
    visit(statement);
    for (const name of names) {
      if (name && ts.isIdentifier(name)) {
        declarations.set(name.text, { text: tokens.join(' '), mentions });
      }
    }
  }
  return declarations;
}

/** Top-level declarations added, removed or edited between two versions of a file. */
export function changedSymbols(fileName: string, before: string, after: string): string[] {
  const old = topLevelDeclarations(fileName, before);
  const current = topLevelDeclarations(fileName, after);
  const changed = new Set(
    [...old.keys(), ...current.keys()].filter(
      (name) => old.get(name)?.text !== current.get(name)?.text,
    ),
  );
  // A declaration also changes when one it mentions does, so a helper or constant counts for its callers.
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, { mentions }] of current) {
      if (changed.has(name) || ![...mentions].some((mention) => changed.has(mention))) continue;
      changed.add(name);
      grew = true;
    }
  }
  return [...changed];
}
