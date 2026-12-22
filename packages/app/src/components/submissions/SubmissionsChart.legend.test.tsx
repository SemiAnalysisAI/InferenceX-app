// @test-environment jsdom
import { expect, it } from 'bun:test';

import { $, $$, click, eventually, fakeLayout, get, hover, render, unhover } from '@/test/dom';

import SubmissionsChart from './SubmissionsChart';

const lines = () => $$<SVGPathElement>('.line-path');
const total = () => get('label[for$="-total"]');

it('spotlights and isolates Total, then restores all or hides just Total', async () => {
  fakeLayout(1280);
  const volume = ['2026-05-01', '2026-05-10'].flatMap((date) => [
    { date, hardware: 'h200', datapoints: 30 },
    { date, hardware: 'mi355x', datapoints: 12 },
  ]);
  render(<SubmissionsChart volume={volume} mode="cumulative" />);
  await eventually(() => expect(lines()).toHaveLength(3));
  hover(total());
  expect(lines().filter((line) => line.style.opacity === '0.15')).toHaveLength(2);
  unhover(total());
  expect(lines().every((line) => !line.style.opacity)).toBe(true);
  click(total());
  await eventually(() => expect(lines().map((line) => line.dataset.lineKey)).toEqual(['total']));
  expect($('[data-legend-remove]')).toBeNull();
  expect(window.location.search).toContain('s_hidden');
  click(total());
  await eventually(() => expect(lines()).toHaveLength(3));
  expect(window.location.search).not.toContain('s_hidden');
  click(get('[data-legend-remove][title="Hide Total"]'));
  await eventually(() => expect(lines()).toHaveLength(2));
  expect($('.line-path[data-line-key="total"]')).toBeNull();
  expect(lines().every((line) => !line.style.opacity)).toBe(true);
});
