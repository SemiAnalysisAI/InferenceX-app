import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { checkRestore, checkSession, checkTargets } from './restore-minimax-child';

const session = { db: 'neondb', br: 'br-dry-hill-aib9iap4', ep: 'ep-flat-bar-aib3do83' };
const host = `${session.ep}.test.neon.tech`;
const url = `postgresql://${host}/neondb?sslmode=require`;
const args = [`--restore-${session.br}`];
const digest = (h: string) =>
  createHash('sha256').update([session.db, session.br, session.ep, h].join('|')).digest('hex');
const rows = [
  { id: '442141', conc: 40, trace_replay_id: null },
  { id: '442150', conc: 48, trace_replay_id: null },
];

describe('MiniMax review child trace restore', () => {
  it('repairs only the exact two linked replays with separate opt-in', () => {
    const flag = `--repair-json-${session.br}`;
    expect(checkRestore([flag], url, digest(host))).toBe(true);
    expect(checkRestore(args, url, digest(host))).toBe(false);
    expect(() => checkRestore([flag, ...args], url, digest(host))).toThrow();
    expect(() => checkRestore([flag], url, '')).toThrow();
    const linked = rows.map((r, i) => ({ ...r, trace_replay_id: String(8043 + i) }));
    checkTargets(linked, true);
    expect(() => checkTargets(linked)).toThrow();
    expect(() => checkTargets(rows, true)).toThrow();
    expect(() => checkTargets([linked[0]!, rows[1]!], true)).toThrow();
    expect(() =>
      checkTargets(
        linked.map((r, i) => ({ ...r, trace_replay_id: 8044 - i })),
        true,
      ),
    ).toThrow();
  });
  it('requires explicit opt-in, a matching review digest and a pinned direct endpoint', () => {
    checkRestore(args, url, digest(host));
    expect(() => checkRestore([], url, digest(host))).toThrow();
    expect(() => checkRestore([...args, '--all'], url, digest(host))).toThrow();
    expect(() => checkRestore(args, url, '')).toThrow();
    expect(() => checkRestore(args, url, digest('wrong'))).toThrow();
    const other = 'ep-other.test.neon.tech';
    expect(() => checkRestore(args, url.replace(host, other), digest(other))).toThrow();
    expect(() => checkRestore(args, url.replace('neondb', 'other'), digest(host))).toThrow();
    expect(() => checkRestore(args, `${url}&host=other`, digest(host))).toThrow();
  });
  it('fails closed on every SQL identity mismatch', () => {
    checkSession(session);
    expect(() => checkSession(undefined)).toThrow();
    for (const field of Object.keys(session))
      expect(() => checkSession({ ...session, [field]: 'other' })).toThrow();
  });
  it('accepts only the two unlinked points at their original concurrencies', () => {
    checkTargets(rows);
    expect(() => checkTargets(rows.slice(1))).toThrow();
    expect(() => checkTargets([...rows, ...rows])).toThrow();
    for (const patch of [{ conc: 48 }, { id: 'other' }, { trace_replay_id: 123 }])
      expect(() => checkTargets([{ ...rows[0]!, ...patch }, rows[1]!])).toThrow();
  });
});
