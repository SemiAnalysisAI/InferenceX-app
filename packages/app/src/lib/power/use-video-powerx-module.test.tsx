// @test-environment jsdom
import { act } from 'react';
import { describe, expect, it, mock } from 'bun:test';

import { render } from '@/test/dom';

let fail = true;
mock.module('./video-powerx', () => {
  if (fail) throw new Error('chunk load failed');
  return { videoPowerXAvailability: () => [] };
});

import { useVideoPowerXModule } from './use-video-powerx-module';

let latest: {
  module: { videoPowerXAvailability?: unknown } | undefined;
  error: Error | null;
} | null = null;
function Probe({ enabled }: { enabled: boolean }) {
  latest = useVideoPowerXModule(enabled);
  return null;
}

const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

describe('useVideoPowerXModule', () => {
  it('reports loading, not the old failure, while a retry after a failed chunk load runs', async () => {
    const view = render(<Probe enabled />);
    await flush();
    expect(latest?.error?.message).toBe('chunk load failed');

    fail = false;
    view.rerender(<Probe enabled={false} />);
    view.rerender(<Probe enabled />);
    expect(latest).toEqual({ module: undefined, error: null });

    await flush();
    expect(latest?.error).toBeNull();
    expect(latest?.module?.videoPowerXAvailability).toBeFunction();
  });
});
