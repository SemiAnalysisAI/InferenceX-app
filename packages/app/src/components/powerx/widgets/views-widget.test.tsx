// @test-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'bun:test';

import { POWERX_VIEWS } from '@/components/inference/powerx/powerx-views';
import { guideHref } from '@/lib/powerx/views-guide';

import { ViewsWidget } from './views-widget';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function render(locale: 'en' | 'zh') {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<ViewsWidget locale={locale} alt="views" />));
  return host;
}

describe('ViewsWidget', () => {
  it('lists the four views in tab order with one Open link each', () => {
    const el = render('en');
    const rows = [...el.querySelectorAll<HTMLElement>('ol > li[data-view]')].map(
      (li) => li.dataset.view,
    );
    expect(rows).toEqual([...POWERX_VIEWS]);
    for (const view of POWERX_VIEWS) {
      const link = el.querySelector(`[data-testid="powerx-views-open-${view}"]`);
      expect(link?.getAttribute('href')).toBe(guideHref(view, 'en'));
    }
  });

  it('nests % of TDP under Power Draw and names its three panels', () => {
    const el = render('en');
    const tdp = el.querySelector('li[data-view="power"] [data-view="tdp"]');
    expect(tdp).not.toBeNull();
    expect(tdp?.textContent).toContain('Draw vs Rating');
    expect(tdp?.textContent).toContain('Sizing to Measured Power');
    expect(el.querySelector('[data-testid="powerx-views-open-tdp"]')?.getAttribute('href')).toBe(
      guideHref('tdp', 'en'),
    );
  });

  it('links Chinese readers to the Chinese dashboard', () => {
    const el = render('zh');
    for (const a of el.querySelectorAll('a')) {
      expect(a.getAttribute('href')?.startsWith('/zh/pwx?')).toBe(true);
    }
  });
});
