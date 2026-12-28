// @test-environment jsdom
import * as NextNavigation from 'next/navigation';
import { beforeEach, expect, it, mock } from 'bun:test';

import type { BenchmarkSibling, BenchmarkSku } from '@/hooks/api/use-benchmark-siblings';
import { click, get, render, searchParam } from '@/test/dom';

const actualNavigation = { ...NextNavigation };
const go = (href: string) => window.history.replaceState(null, '', href);
mock.module('next/navigation', () => ({
  ...actualNavigation,
  usePathname: () => '/infx/inference/agentic/1',
  useRouter: () => ({ push: go, replace: go, prefetch() {} }),
}));
const { SiblingNav } = await import('./sibling-nav');

const siblings = [1, 2].map((id) => ({
  id,
  conc: id,
  is_current: id === 1,
  has_trace: true,
  offload_mode: 'off',
  decode_tp: 8,
  decode_ep: 1,
  prefill_tp: 8,
  prefill_ep: 1,
  num_decode_gpu: 8,
  num_prefill_gpu: 8,
})) as unknown as BenchmarkSibling[];
const sku = {
  hardware: 'b200',
  model: 'dsv4',
  precision: 'fp4',
  framework: 'vllm',
  date: '2026-12-01',
} as BenchmarkSku;

beforeEach(() => go('/infx/inference/agentic/1?view=timeline'));

it('opens the next point on the view that is open', () => {
  render(<SiblingNav sku={sku} siblings={siblings} />);
  click(get('[aria-label="Next point"]'));
  expect(window.location.pathname).toBe('/infx/inference/agentic/2');
  expect(searchParam('view')).toBe('timeline');
});
