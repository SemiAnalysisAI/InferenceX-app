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
      ),
    ).toBe(2);
  });

  it('binds completed response errors to full unique profiling evidence, not warmup or legacy credit', () => {
    const proof = { sent: 4, completed: 3, cancelled: 1, errors: 2 };
    const invalid = {
      error: { type: 'InvalidInferenceResultError', message: 'invalid response', cause_chain: [] },
      metrics: { error_isl: 10 },
    };
    const rows = [
      line('a', { benchmark_phase: 'warmup' }, invalid),
      success,
      line('a', {}, invalid),
      line('b', {}, invalid),
    ];
    const acc = cancellationAccumulator(1);
    for (const row of rows) acc.add(row);
    expect(acc.result(proof)).toBe(3);
    expect(acc.result({ ...proof, sent: 3, cancelled: 0 })).toBe(2);
    expect(acc.result()).toBe(0);
    expect(acc.result(3)).toBe(0);
    expect(acc.result(null)).toBe(0);
    for (const bad of [
      { sent: 5 },
      { errors: 1 },
      { completed: 2 },
      { cancelled: -1 },
      { sent: Infinity },
    ])
      expect(acc.result({ ...proof, ...bad })).toBe(0);
    acc.add(cancelled);
    expect(acc.result(proof)).toBe(3);
    acc.add('{');
    expect(acc.result(proof)).toBe(0);
  });

  it('cannot substitute duplicate, skipped, failed or malformed requests for a response error', () => {
    const invalid = { error: { type: 'InvalidInferenceResultError', message: 'invalid response' } };
    for (const bad of [
      line('ok', {}, invalid),
      line('a', {}, invalid),
      line('b', { was_failed: true }, invalid),
      line('b', { context_overflow_skip: true }, invalid),
      line('b', { was_cancelled: true }, invalid),
      line('b', { benchmark_phase: 'warmup' }, invalid),
      line('b', {}, { error: {} }),
      line('b', {}, { error: { type: 'bad', message: ' ' } }),
      line('b', {}, { metrics: { error_isl: 5 } }),
    ]) {
      const acc = cancellationAccumulator(1);
      for (const row of [success, line('a', {}, invalid), bad]) acc.add(row);
      expect(acc.result({ sent: 3, completed: 3, cancelled: 0, errors: 2 })).toBe(0);
    }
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
      line('a', { was_cancelled: true, was_failed: true }),
      line('b', { was_cancelled: true, context_overflow_skip: true }),
      line('c', { was_cancelled: true, error: 'failed' }),
      line('d', { was_cancelled: true }, { error: { message: 'failed' } }),
      line('a', { was_cancelled: true, was_failed: 1 }),
      line('a', { was_cancelled: true, context_overflow_skip: null }),
      line('a', { was_cancelled: true, error: [] }),
      ...[undefined, '', ' ', {}, 1.5].map((id) => line(id, { was_cancelled: true })),
    ])
      expect(count(1, success, cancelled, bad)).toBe(0);
  });
});
