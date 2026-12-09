import { expect, it } from 'bun:test';

import { nearestRankSizes } from '../../../scripts/measure-video-documents';

it('takes p95 of 20 sizes as the 19th smallest, not the max or an interpolated size', () => {
  const sizes = Array.from({ length: 20 }, (_, index) => 20 - index);
  expect(nearestRankSizes(sizes)).toEqual({ min: 1, median: 10, p95: 19, max: 20 });
  expect(nearestRankSizes([7])).toEqual({ min: 7, median: 7, p95: 7, max: 7 });
});
