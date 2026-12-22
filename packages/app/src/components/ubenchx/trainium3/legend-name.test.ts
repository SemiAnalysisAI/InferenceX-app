import { describe, expect, it } from 'bun:test';

import { trainium3LegendName } from './legend-name';

describe('trainium3LegendName', () => {
  it('leaves an entry under no heading to its visible label', () => {
    expect(trainium3LegendName('en', 'bf16', undefined)).toBeUndefined();
    expect(trainium3LegendName('zh', 'bf16', undefined)).toBeUndefined();
  });

  it('starts with the visible label and ends with the heading', () => {
    expect(trainium3LegendName('en', 'bf16', '1 NeuronCore')).toBe('bf16, 1 NeuronCore');
    expect(trainium3LegendName('zh', 'bf16', '1 NeuronCore')).toBe('bf16，1 NeuronCore');
  });

  it('tells the same label under two headings apart', () => {
    const names = ['1 chip', '1 NeuronCore'].map((section) =>
      trainium3LegendName('en', 'bf16', section),
    );
    expect(new Set(names).size).toBe(2);
  });
});
