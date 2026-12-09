import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'bun:test';

const ROOT = path.resolve(import.meta.dirname, '../../../../..');
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');
const files = (patterns: readonly string[]) =>
  patterns.flatMap((pattern) => globSync(pattern, { cwd: ROOT }));

/** The files an agent is pointed at: root rules, READMEs, subsystem notes, skills and agent definitions. */
const INSTRUCTION_FILES = files([
  'AGENTS.md',
  'README*.md',
  'docs/**/*.md',
  '.claude/skills/**/*.md',
  '.claude/agents/*.md',
  '.github/pull_request_template.md',
]);

/** Everything else that names a note by path: code, scripts, fixtures, workflows and the published skills. */
const CITING_FILES = files([
  '.env.example',
  '.claude/**/*.{py,ts}',
  'packages/*/src/**/*.{ts,tsx,jsonl}',
  'packages/*/scripts/**/*.{ts,py}',
  'packages/*/cypress/**/*.{ts,tsx}',
  'packages/db/migrations/*.sql',
  'packages/skills/skills/**/*.md',
  '.github/workflows/*.yml',
]);

/** Inline links, with or without a title, then reference definitions. */
const LINKS = [
  /\]\(\s*<?(?<target>[^)\s>#]*)(?:#(?<anchor>[^)\s>]*))?>?(?:\s+"[^"]*")?\s*\)/gu,
  /^\s*\[[^\]]+\]:\s*<?(?<target>[^\s>#]*)(?:#(?<anchor>[^\s>]*))?/gmu,
];
/** A note named by path from the repository root, or with `./` and `../` from the citing file. */
const NOTE_PATH = /(?<![\w/.-])(?<up>(?:\.{1,2}\/)*)(?<note>docs\/[\w./-]+?\.md)\b/gu;
/** The same note named by its GitHub URL. */
const NOTE_URL =
  /github\.com\/SemiAnalysisAI\/InferenceX-app\/(?:blob|tree)\/[^/\s]+\/(?<note>docs\/[\w./-]+?\.md)\b/gu;
/** A file named from the repository root. Globs and `<placeholders>` do not match. */
const REPO_PATH =
  /(?<![\w/.@-])(?<file>(?:packages|docs|patches|\.github|\.claude)\/[\w./@()[\]-]+?\.[a-z]{1,5})(?![\w/-]|\.\w)/gu;

/** GitHub's heading anchors: lower case, punctuation dropped, spaces to hyphens. */
const headingAnchors = (file: string) =>
  new Set(
    [...read(file).matchAll(/^#{1,6}\s+(?<title>.+?)\s*$/gmu)].map(({ groups }) =>
      groups!.title
        .toLowerCase()
        .replaceAll(/[^\p{L}\p{N}\s_-]/gu, '')
        .replaceAll(/\s/gu, '-'),
    ),
  );

describe('instruction files', () => {
  // A deleted or renamed note, or a retitled heading, must not leave a link that leads nowhere.
  it('link only to files and headings that exist', () => {
    const broken = INSTRUCTION_FILES.flatMap((file) =>
      LINKS.flatMap((pattern) => [...read(file).matchAll(pattern)]).flatMap(({ groups }) => {
        const { target = '', anchor } = groups!;
        // Site routes and URLs are not files.
        if (target.startsWith('/') || /^[a-z][a-z+.-]*:/iu.test(target)) return [];
        const resolved = path.join(path.dirname(file), target || path.basename(file));
        if (!existsSync(path.join(ROOT, resolved))) return [`${file} -> ${target}`];
        const dead = anchor && resolved.endsWith('.md') && !headingAnchors(resolved).has(anchor);
        return dead ? [`${file} -> ${target}#${anchor}`] : [];
      }),
    );
    expect(broken).toEqual([]);
  });

  // A rule that names a moved or deleted file sends its reader to nothing.
  it('name only repository files that exist', () => {
    const missing = INSTRUCTION_FILES.flatMap((file) =>
      [...new Set([...read(file).matchAll(REPO_PATH)].map(({ groups }) => groups!.file))]
        .filter((named) => !existsSync(path.join(ROOT, named)))
        .map((named) => `${file} -> ${named}`),
    );
    expect(missing).toEqual([]);
  });

  // Error messages, comments and the published skills send people to a note by path.
  it('are the only notes that code, scripts, workflows and skills cite', () => {
    const dangling = [...INSTRUCTION_FILES, ...CITING_FILES].flatMap((file) => {
      const text = read(file);
      const cited = [
        ...[...text.matchAll(NOTE_PATH)].map(({ groups }) =>
          groups!.up ? path.join(path.dirname(file), groups!.up, groups!.note) : groups!.note,
        ),
        ...[...text.matchAll(NOTE_URL)].map(({ groups }) => groups!.note),
      ];
      return [...new Set(cited)]
        .filter((note) => !existsSync(path.join(ROOT, note)))
        .map((note) => `${file} -> ${note}`);
    });
    expect(dangling).toEqual([]);
  });
});
