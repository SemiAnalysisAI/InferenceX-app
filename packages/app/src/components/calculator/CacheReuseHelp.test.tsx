// @test-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, mock } from 'bun:test';
import { CACHE_REUSE_HELP } from './CacheReuseChart';
import { cacheColumnHeader } from './CacheReuseDisplay';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

for (const locale of ['en', 'zh'] as const) {
  it(`opens ${locale} external cache help without sorting`, async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const sort = mock(() => {});
    const label = locale === 'en' ? 'Host / external cache' : '主机 / 外部缓存';
    const { headerContent } = cacheColumnHeader(label, 'hostOrExternal', locale);
    try {
      await act(() =>
        root.render(
          <table>
            <thead>
              <tr>
                <th onClick={sort} onKeyDown={sort}>
                  {headerContent}
                </th>
              </tr>
            </thead>
          </table>,
        ),
      );
      const button = container.querySelector('button')!;
      expect(button.getAttribute('aria-label')).toContain(label);
      await act(() => {
        button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        button.click();
      });
      expect(sort).not.toHaveBeenCalled();
      expect(document.body.textContent).toContain(CACHE_REUSE_HELP[locale].hostOrExternal);
      container.querySelector('th')!.click();
      expect(sort).toHaveBeenCalledTimes(1);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
}
