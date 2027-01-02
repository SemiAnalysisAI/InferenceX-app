// @test-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { useTheme } from 'next-themes';
import { renderToString } from 'react-dom/server';

import EmbedFrame from '@/components/embed/EmbedFrame';
import { dispatch, hydrate } from '@/test/dom';
import { ThemeProvider } from './theme-provider';

function Probe() {
  const { theme, resolvedTheme } = useTheme();
  return <output>{`${theme}/${resolvedTheme}`}</output>;
}

function page(pathname: string, embedTheme?: 'dark' | 'light') {
  return (
    <PathnameContext.Provider value={pathname}>
      <ThemeProvider>
        {embedTheme ? (
          <EmbedFrame theme={embedTheme} skin="vllm">
            <Probe />
          </EmbedFrame>
        ) : (
          <Probe />
        )}
      </ThemeProvider>
    </PathnameContext.Provider>
  );
}

const matchMedia = window.matchMedia;
const html = document.documentElement;

beforeEach(() => {
  html.className = 'test-font dark';
  html.style.colorScheme = 'dark';
  window.matchMedia = (query) => {
    const media = matchMedia(query);
    if (query === '(prefers-color-scheme: dark)') {
      Object.defineProperty(media, 'matches', { value: true });
    }
    return media;
  };
});

afterEach(() => {
  window.matchMedia = matchMedia;
  html.className = '';
  html.style.colorScheme = '';
  localStorage.clear();
});

function expectLightSite() {
  expect(html.classList.contains('test-font')).toBe(true);
  expect(html.classList.contains('light')).toBe(true);
  expect(html.classList.contains('dark')).toBe(false);
  expect(html.style.colorScheme).toBe('light');
  expect(Object.hasOwn(html.dataset, 'inferencexEmbed')).toBe(false);
  expect(Object.hasOwn(html.dataset, 'inferencexSkin')).toBe(false);
}

describe('site theme isolation', () => {
  it.each([null, 'light', 'dark', 'system'])(
    'paints light and resolves chart colors to light with saved preference %s',
    (saved) => {
      if (saved) localStorage.setItem('theme', saved);
      const site = page('/zh/infx/inference');
      // jsdom does not execute the inline next-themes boot script during hydration.
      const markup = document.createElement('div');
      markup.innerHTML = renderToString(site);
      const script = markup.querySelector('script')!.textContent!;
      // oxlint-disable-next-line no-new-func, unicorn/new-for-builtins -- exercise the emitted script.
      Function('document', script)(document);
      expectLightSite();
      const { container } = hydrate(site);
      expectLightSite();
      expect(container.querySelector('output')?.textContent).toBe('light/light');
      expect(localStorage.getItem('theme')).toBe(saved);
      expect(localStorage.length).toBe(saved ? 1 : 0);
    },
  );

  it('ignores dark preferences sent by another tab', () => {
    const { container } = hydrate(page('/'));
    dispatch(window, new StorageEvent('storage', { key: 'theme', newValue: 'dark' }));
    expectLightSite();
    expect(container.querySelector('output')?.textContent).toBe('light/light');
    expect(localStorage.length).toBe(0);
  });

  it('renders the light palette even when site data is blocked', () => {
    const storage = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Access denied', 'SecurityError');
      },
    });
    try {
      const { container } = hydrate(page('/about'));
      expectLightSite();
      expect(container.querySelector('output')?.textContent).toBe('light/light');
    } finally {
      Object.defineProperty(window, 'localStorage', storage);
    }
  });

  it.each(['/embed/model/test', '/zh/embed/model/test'])(
    'honors the host palette on %s and resets on return to the site',
    (pathname) => {
      localStorage.setItem('theme', 'light');
      const { container, rerender } = hydrate(page(pathname, 'dark'));
      expect(html.dataset.inferencexSkin).toBe('vllm');
      expect(html.classList.contains('dark')).toBe(true);
      expect(html.classList.contains('light')).toBe(false);
      expect(html.style.colorScheme).toBe('dark');
      expect(container.querySelector('output')?.textContent).toBe('dark/dark');
      expect(localStorage.getItem('theme')).toBe('light');

      rerender(page('/about'));
      expectLightSite();
      expect(container.querySelector('output')?.textContent).toBe('light/light');
      expect(localStorage.getItem('theme')).toBe('light');
    },
  );
});
