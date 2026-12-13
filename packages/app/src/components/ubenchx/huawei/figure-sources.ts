import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { Trainium3Result } from '../trainium3/dataset';

const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '../../../../../..');

/** The commit that added the article's figures to this repository. */
export const HUAWEI_FIGURE_COMMIT = '6297b9689692ec18052d6fb9bb24ac1a527b7d31';
export const HUAWEI_FIGURE_REPOSITORY = 'SemiAnalysisAI/InferenceX-app';
export const HUAWEI_FIGURE_DIRECTORY = 'packages/app/public/images/huawei-deepseek';

/**
 * For tests: the sources of a result that do not match the figure file in the tree, by path.
 * Empty when every source is a figure of this repository whose file still has the pinned hash,
 * so a replaced figure cannot leave a data file pointing at values it no longer shows.
 */
export function staleFigureSources(result: Trainium3Result): string[] {
  return result.metadata.sources
    .filter((source) => {
      if (source.repository !== HUAWEI_FIGURE_REPOSITORY) return true;
      if (source.commit !== HUAWEI_FIGURE_COMMIT) return true;
      if (!source.path.startsWith(`${HUAWEI_FIGURE_DIRECTORY}/`)) return true;
      const bytes = readFileSync(path.join(REPOSITORY_ROOT, source.path));
      return createHash('sha256').update(bytes).digest('hex') !== source.sha256;
    })
    .map((source) => source.path);
}
