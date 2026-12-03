import { describe, expect, it } from 'bun:test';

import {
  POWERX_VIEWS,
  powerXShowsHeadroom,
  powerXViewFor,
} from '@/components/inference/powerx/powerx-views';
import type { PowerCompare } from '@/components/inference/types';

import { guideHref, guideSelection } from './views-guide';

function parse(href: string) {
  const url = new URL(href, 'https://example.test');
  return {
    path: url.pathname,
    metric: url.searchParams.get('i_metric') ?? '',
    compare: (url.searchParams.get('i_pcompare') ?? 'none') as PowerCompare,
  };
}

describe('views guide links', () => {
  it('opens each tab on the view the tab itself selects', () => {
    for (const view of POWERX_VIEWS) {
      const { path, metric, compare } = parse(guideHref(view, 'en'));
      expect(path).toBe('/pwx');
      expect(powerXViewFor(metric, compare)).toBe(view);
    }
  });

  it('opens % of TDP on Power Draw with the headroom panels', () => {
    const { metric, compare } = parse(guideHref('tdp', 'en'));
    expect(powerXViewFor(metric, compare)).toBe('power');
    expect(powerXShowsHeadroom(metric, compare)).toBe(true);
  });

  it('only carries i_pcompare when the view needs it', () => {
    expect(guideHref('breakdown', 'en')).toContain('i_pcompare=breakdown');
    for (const stop of ['energy', 'power', 'time', 'tdp'] as const) {
      expect(guideSelection(stop).compare).toBe('none');
      expect(guideHref(stop, 'en')).not.toContain('i_pcompare');
    }
  });

  it('keeps Chinese readers on the Chinese dashboard', () => {
    for (const stop of [...POWERX_VIEWS, 'tdp'] as const) {
      expect(parse(guideHref(stop, 'zh')).path).toBe('/zh/pwx');
    }
  });
});
