// @test-environment jsdom
import { describe, expect, it, mock } from 'bun:test';

import { eventually, render } from '@/test/dom';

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

describe('useVideoPowerXModule', () => {
  it('reports loading, not the old failure, while a retry after a failed chunk load runs', async () => {
    const view = render(<Probe enabled />);
    await eventually(() => expect(latest?.error?.message).toBe('chunk load failed'));

    fail = false;
    view.rerender(<Probe enabled={false} />);
    view.rerender(<Probe enabled />);
    expect(latest).toEqual({ module: undefined, error: null });

    await eventually(() => expect(latest?.module?.videoPowerXAvailability).toBeFunction());
    expect(latest?.error).toBeNull();
  });
});
