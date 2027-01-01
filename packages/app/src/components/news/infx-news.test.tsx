// @test-environment jsdom
import { afterEach, describe, expect, it, mock } from 'bun:test';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import { isZhPathname } from '@/lib/i18n/i18n';
import { render } from '@/test/dom';

mock.module('@/components/nudges/nudge-engine', () => ({
  NudgeEngine: () => <dialog open />,
}));
const { InfxNews } = await import('./infx-news');

function dialog(url: string) {
  window.history.replaceState(null, '', url);
  const { pathname } = window.location;
  const { container } = render(
    <PathnameContext.Provider value={pathname}>
      <InfxNews locale={isZhPathname(pathname) ? 'zh' : 'en'}>News</InfxNews>
    </PathnameContext.Provider>,
  );
  return container.querySelector('dialog');
}

describe('Automatic news dialog', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  for (const path of [
    '/infx/inference/deepseek-v41-flash?i_rulers=350',
    '/zh/infx/inference',
    '/infx/profit-estimator',
    '/zh/infx/profit-estimator-per-gigawatt/kimi-k3/target/45',
    '/infx/calculator/deepseek-v41-flash',
    '/zh/infx/agentx',
    '/infx/agentx/optimizations/vllm',
    '/zh/infx/agentx/cc-traces-weka-062126-256k/conversations/example',
    '/infx/evaluation?unofficialRun=46496439253',
  ]) {
    it(`does not interrupt ${path}`, () => {
      expect(dialog(path)).toBeNull();
    });
  }

  for (const path of [
    '/infx/gpu-specs',
    '/zh/infx/evaluation',
    '/infx/agentic-workload-explorer',
  ]) {
    it(`preserves the shared dialog on ${path}`, () => {
      expect(dialog(path)).not.toBeNull();
    });
  }
});
