import { describe, expect, it } from 'bun:test';

import type { Trainium3Result } from '../trainium3/dataset';
import { huaweiProvenance } from './provenance';

const result = (provenance: unknown): Trainium3Result => ({
  test: 'example',
  metadata: { sources: [], run: {}, method: '', limitations: [] },
  charts: [],
  extras: provenance === undefined ? {} : { provenance },
});

describe('Huawei result provenance', () => {
  it('reads a digitized result with the precision of each digitized column', () => {
    expect(
      huaweiProvenance(
        result({ kind: 'digitized', digitized: true, columns: ['a'], precision: { a: 0.5 } }),
      ),
    ).toEqual({ kind: 'digitized', digitized: true, columns: ['a'], precision: { a: 0.5 } });
  });

  it('reads a transcribed or measured result without digitized columns', () => {
    expect(huaweiProvenance(result({ kind: 'transcribed', digitized: false }))).toEqual({
      kind: 'transcribed',
      digitized: false,
      columns: [],
      precision: {},
    });
    expect(huaweiProvenance(result({ kind: 'measured', digitized: false })).kind).toBe('measured');
  });

  it('rejects a result that states no provenance, an unknown one or an incoherent one', () => {
    expect(() => huaweiProvenance(result(undefined))).toThrow('states no provenance');
    expect(() => huaweiProvenance(result({ kind: 'guessed', digitized: false }))).toThrow(
      'states no provenance',
    );
    expect(() => huaweiProvenance(result({ kind: 'transcribed', digitized: true }))).toThrow(
      'digitized does not match kind transcribed',
    );
    expect(() =>
      huaweiProvenance(result({ kind: 'digitized', digitized: true, columns: ['a'] })),
    ).toThrow('no precision for a');
  });
});
