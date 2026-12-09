/**
 * Decides whether a branch's changed unit tests have to be shown failing on the base tree. They do
 * when the branch modifies existing app source and changes app unit tests: a test that also passes
 * without the change proves nothing about it. With no changed unit test there is nothing to run.
 */

export interface ChangedFile {
  /** First letter of `git diff --name-status`: A, M or D. */
  status: string;
  path: string;
}

export type RedFirstPlan =
  | { kind: 'skip'; reason: string }
  /** Copy `tests` and `support` onto the base tree and run `tests` there; `cypress` says a spec also changed. */
  | { kind: 'run'; tests: string[]; support: string[]; cypress: boolean };

export const RED_FIRST_WAIVER = 'red-first/waived';

const APP_SOURCE = /^packages\/app\/src\/.+\.tsx?$/u;
const UNIT_TEST = /^packages\/app\/src\/.+\.test\.tsx?$/u;
/** Files only tests read. They go onto the base with the tests and never count as the change. */
const TEST_SUPPORT =
  /^packages\/app\/src\/(?:test\/|.*(?:\/__tests__\/|\/fixtures\/|\.fixture\.|test-fixture))/u;
const CYPRESS_SPEC = /^packages\/app\/cypress\/.+\.cy\.tsx?$/u;

const isTest = (file: string) => UNIT_TEST.test(file);
const isSupport = (file: string) => !isTest(file) && TEST_SUPPORT.test(file);

export function planRedFirst(
  changes: readonly ChangedFile[],
  labels: readonly string[],
): RedFirstPlan {
  const modifiedSource = changes.some(
    ({ status, path }) =>
      status === 'M' && APP_SOURCE.test(path) && !isTest(path) && !isSupport(path),
  );
  if (!modifiedSource) return { kind: 'skip', reason: 'no existing app source changed' };
  if (labels.includes(RED_FIRST_WAIVER)) return { kind: 'skip', reason: `${RED_FIRST_WAIVER} set` };

  const live = changes.filter((change) => change.status !== 'D').map((change) => change.path);
  const tests = live.filter(isTest);
  if (tests.length === 0) return { kind: 'skip', reason: 'no app unit test changed' };
  return {
    kind: 'run',
    tests,
    support: live.filter(isSupport),
    cypress: live.some((file) => CYPRESS_SPEC.test(file)),
  };
}
