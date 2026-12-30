// @test-environment jsdom
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';

import { registerAnalyticsClient } from '@/lib/analytics/analytics';
import { click, contains, get, render } from '@/test/dom';

import AppError from './error';

const chunkError = () =>
  Object.assign(new Error('Loading chunk 42 failed.'), { name: 'ChunkLoadError' });

const location = window.location;
const reload = vi.fn();
let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  reload.mockClear();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...location, reload },
  });
  sessionStorage.clear();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
  Object.defineProperty(window, 'location', { configurable: true, value: location });
  sessionStorage.clear();
});

describe('App error boundary localization', () => {
  it('preserves the accessible English recovery UI and tracks its lifecycle', () => {
    const capture = vi.fn();
    const reset = vi.fn();
    registerAnalyticsClient({ capture });

    render(
      <PathnameContext.Provider value="/infx/inference">
        <AppError
          error={Object.assign(new Error('fixture failure'), { digest: 'en-1' })}
          reset={reset}
        />
      </PathnameContext.Provider>,
    );

    expect(get('[role="alert"]').getAttribute('lang')).toBe('en');
    expect(capture).toHaveBeenCalledWith('error_page_shown', {
      message: 'fixture failure',
      stack: expect.stringContaining('fixture failure'),
      digest: 'en-1',
      locale: 'en',
    });
    click(contains('button', 'Try again'));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith('error_page_retry', { locale: 'en' });
  });

  it('reloads once on a missing chunk and does not reload again on the next one', () => {
    registerAnalyticsClient({ capture: vi.fn() });
    for (let i = 0; i < 2; i++)
      render(
        <PathnameContext.Provider value="/infx/inference">
          <AppError error={chunkError()} reset={vi.fn()} />
        </PathnameContext.Provider>,
      );
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads the page when a visitor retries after a missing chunk', () => {
    sessionStorage.setItem('chunk_reload', '1');
    registerAnalyticsClient({ capture: vi.fn() });
    const reset = vi.fn();
    render(
      <PathnameContext.Provider value="/infx/inference">
        <AppError error={chunkError()} reset={reset} />
      </PathnameContext.Provider>,
    );
    expect(reload).not.toHaveBeenCalled();

    click(contains('button', 'Try again'));

    expect(reload).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
  });

  it('still shows the error page without reloading when site data is blocked', () => {
    registerAnalyticsClient({ capture: vi.fn() });
    const storage = Object.getOwnPropertyDescriptor(window, 'sessionStorage')!;
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true,
      get() {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      },
    });
    try {
      render(
        <PathnameContext.Provider value="/infx/inference">
          <AppError error={chunkError()} reset={vi.fn()} />
        </PathnameContext.Provider>,
      );
    } finally {
      Object.defineProperty(window, 'sessionStorage', storage);
    }
    expect(contains('button', 'Try again')).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
  });
});
