import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';

import { callLlm } from './ai-providers';

describe('callLlm', () => {
  afterEach(() => {
    mock.restore();
  });

  it('returns the Anthropic answer when a thinking block comes first', async () => {
    spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        content: [
          { type: 'thinking', thinking: '', signature: 'sig' },
          { type: 'text', text: '{"chartType":"bar"}' },
        ],
      }),
    );

    expect(await callLlm('anthropic', 'key', 'system', 'user')).toBe('{"chartType":"bar"}');
  });
});
