import { describe, expect, it } from 'bun:test';

import { mergeTrainium3Tables } from './merge-tables';

describe('mergeTrainium3Tables', () => {
  it('puts shared columns first and leaves absent cells empty', () => {
    expect(
      mergeTrainium3Tables('scope', [
        { name: 'a', headers: ['series', 'x', 'only_a', 'y'], rows: [['s1', 1, 'A', 2]] },
        {
          name: 'b',
          headers: ['series', 'only_b', 'y', 'x'],
          rows: [
            ['s1', 'B', 4, 3],
            ['s2', null, 6, 5],
          ],
        },
      ]),
    ).toEqual({
      headers: ['series', 'scope', 'x', 'y', 'only_a', 'only_b'],
      rows: [
        ['s1', 'a', 1, 2, 'A', null],
        ['s1', 'b', 3, 4, null, 'B'],
        ['s2', 'b', 5, 6, null, null],
      ],
    });
  });

  it('names the chart column as asked and keeps one table unchanged apart from it', () => {
    expect(
      mergeTrainium3Tables('chart', [
        { name: 'only', headers: ['series', 'x'], rows: [['s1', 1]] },
      ]),
    ).toEqual({ headers: ['series', 'chart', 'x'], rows: [['s1', 'only', 1]] });
  });
});
