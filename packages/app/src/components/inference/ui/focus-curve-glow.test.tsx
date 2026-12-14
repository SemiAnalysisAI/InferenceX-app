// @test-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, mock } from 'bun:test';

import { FocusCurveGlow } from './focus-curve-glow';

const params = new URLSearchParams({ i_focus: 'b200_dynamo-sglang', i_prec: 'fp8' });
mock.module('@/hooks/useUrlState', () => ({
  useUrlState: () => ({ getUrlParam: (key: string) => params.get(key) }),
}));

it('targets both the path and label for date-only and run-pinned comparisons', () => {
  for (const date of ['2026-12-14', '2026-12-14~r48390981473']) {
    params.set('i_focus_date', date);
    const html = renderToStaticMarkup(createElement(FocusCurveGlow));
    expect(html).toContain(`roofline-${date}_b200_dynamo-sglang_fp8`);
    expect(html).toContain(`data-graph-id="${date}_b200_dynamo-sglang"`);
  }
});
