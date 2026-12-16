import { describe, expect, it } from 'bun:test';
import { cancellationAccumulator } from './agentx-cancellations';

function line(id: unknown, extra: Record<string, unknown> = {}, top: Record<string, unknown> = {}) {
  return JSON.stringify({
    metadata: {
      benchmark_phase: 'profiling',
      x_request_id: id,
      x_correlation_id: 'same-conversation',
      was_cancelled: false,
      ...extra,
    },
    ...top,
  });
}

const success = line('ok');
const cancelled = line('stop', { was_cancelled: true });
function count(completed: number, ...lines: string[]) {
  const acc = cancellationAccumulator(completed);
  for (const row of lines) acc.add(row);
  return acc.result();
}

describe('profiling cancellations', () => {
  it('counts individual requests without requiring usage or distinct conversations', () => {
    expect(
      count(
        1,
        '',
        cancelled,
        success,
        line('stop2', { was_cancelled: true }),
        line('stop', { benchmark_phase: 'warmup', was_cancelled: true }),
        line('a', { was_cancelled: true, was_failed: true }),
        line('b', { was_cancelled: true, context_overflow_skip: true }),
        line('c', { was_cancelled: true, error: 'failed' }),
        line('d', { was_cancelled: true }, { error: { message: 'failed' } }),
      ),
    ).toBe(2);
  });

  it('requires a positive, safe and exact completed population', () => {
    for (const n of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, 2])
      expect(count(n, success, cancelled)).toBe(0);
    expect(count(1, cancelled, success, line('extra'))).toBe(0);
    expect(count(1, cancelled)).toBe(0);
    expect(count(0, cancelled)).toBe(0);
  });

  it('rejects duplicates across outcomes and request ID spellings', () => {
    const legacy = line(undefined, { request_id: 7, was_cancelled: true });
    expect(count(1, success, legacy)).toBe(1);
    expect(count(1, line(undefined, {}, { request_id: ' 7 ' }), legacy)).toBe(0);
    expect(count(1, line('stop'), cancelled)).toBe(0);
    expect(count(1, success, cancelled, cancelled)).toBe(0);
    expect(count(2, success, success, cancelled)).toBe(0);
  });

  it('invalidates earlier evidence on malformed trailing records', () => {
    for (const bad of [
      '{',
      'null',
      '{}',
      line('a', { benchmark_phase: 'other' }),
      line('a', { was_cancelled: 'true' }),
      line('a', { was_cancelled: true, was_failed: 1 }),
      line('a', { was_cancelled: true, context_overflow_skip: null }),
      line('a', { was_cancelled: true, error: [] }),
      ...[undefined, '', ' ', {}, 1.5].map((id) => line(id, { was_cancelled: true })),
    ])
      expect(count(1, success, cancelled, bad)).toBe(0);
  });
});
