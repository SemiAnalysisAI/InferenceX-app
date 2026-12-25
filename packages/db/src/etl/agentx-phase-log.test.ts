import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { readAgentxPhaseLog } from './agentx-phase-log';

const runner = '2026-12-12 00:59:50.525 - PhaseRunner - NOTICE - Phase profiling (profiling) ';
const sending = `${runner}sending complete | sent=12, completed=9, in_flight=3 | sessions: sent=7, completed=5 | timeout_triggered=True`;
const complete = `${runner}complete | completed=10, cancelled=2, errors=0 | sessions: completed=5, cancelled=0 | elapsed=3600.00s`;
const stats =
  "2026-12-12 00:59:50.525 - records_manager - INFO - Received CREDIT_PHASE_COMPLETE message, Phase complete: PhaseRecordsStats(phase=CreditPhase.PROFILING, phase_index=0, profiling_index=0, phase_name='profiling', phase_kind='profiling', final_requests_sent=None, final_requests_completed=10, final_requests_cancelled=2, final_request_errors=0, was_cancelled=False, success_records=10, error_records=0)";

describe('AIPerf phase log identity', () => {
  let root: string;
  let profile: string;
  let log: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'phase-log-'));
    profile = path.join(root, 'run_0', 'profile_export.jsonl');
    log = path.join(root, 'run_0', 'logs', 'aiperf.log');
    fs.mkdirSync(path.dirname(log), { recursive: true });
    fs.writeFileSync(profile, '');
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  function read(...events: string[]) {
    fs.writeFileSync(log, events.join('\r\n'));
    return readAgentxPhaseLog(profile, 10);
  }

  it('reads the same cancellation count from both final error labels', async () => {
    // GLM-5.4 TP8 c12, InferenceX run 51800293455.
    const snapshot =
      '2026-12-25 16:19:30.251 - PhaseRunner - NOTICE - Phase profiling (profiling) sending complete | sent=1,640, completed=1,634, in_flight=6 | sessions: sent=22, completed=13 | timeout_triggered=True';
    const final =
      '2026-12-25 16:20:00.251 - PhaseRunner - NOTICE - Phase profiling (profiling) complete | completed=1,639, cancelled=1, worker_errors=0 | sessions: completed=13, cancelled=0 | elapsed=3630.00s | grace_period_timeout=True';
    for (const line of [final.replace('worker_errors', 'errors'), final]) {
      fs.writeFileSync(log, [snapshot, line].join('\n'));
      expect(await readAgentxPhaseLog(profile, 1639)).toEqual({
        sent: 1640,
        completed: 1639,
        cancelled: 1,
        errors: 0,
      });
    }
    expect(
      await read(sending, complete.replace('errors=0', 'worker_errors=0, errors=0')),
    ).toBeNull();
  });

  it('uses final request counts rather than sessions, warmup or the sending snapshot', async () => {
    expect(
      await read(complete.replaceAll('profiling', 'warmup'), sending, complete, stats),
    ).toEqual({ sent: 12, completed: 10, cancelled: 2, errors: 0 });
    expect(
      await read(
        sending.replace('12,', '10,').replace('flight=3', 'flight=1'),
        complete.replace('cancelled=2', 'cancelled=0'),
      ),
    ).toEqual({ sent: 10, completed: 10, cancelled: 0, errors: 0 });
    for (const count of [0, -1, 10.1, NaN, 11])
      expect(await readAgentxPhaseLog(profile, count)).toBeNull();
  });

  it.each([
    ['B200', '10,920', '10,862', 58, '10,907', 13, 10907, 13],
    ['B300', '31,888', '31,859', 29, '31,859', 29, 31859, 29],
    ['H200', '1,343', '1,343', 0, '1,343', 0, 1341, null],
  ] as const)(
    'matches %s request counts independently of session cancellations',
    async (_, sent, snapshot, active, done, stopped, benchmark, expected) => {
      fs.writeFileSync(
        log,
        [
          `${runner}sending complete | sent=${sent}, completed=${snapshot}, in_flight=${active} | sessions: sent=163, completed=88 | timeout_triggered=True`,
          `${runner}complete | completed=${done}, cancelled=${stopped}, errors=0 | sessions: completed=88, cancelled=0 | elapsed=3640.00s | grace_period_timeout=True`,
        ].join('\n'),
      );
      expect(await readAgentxPhaseLog(profile, benchmark)).toEqual(
        expected === null
          ? null
          : { sent: benchmark + expected, completed: benchmark, cancelled: expected, errors: 0 },
      );
    },
  );

  it('requires records_manager corroboration for H200 errors within final completions', async () => {
    const events = [
      `${runner}sending complete | sent=1,343, completed=1,342, in_flight=1 | sessions: sent=14, completed=7 | timeout_triggered=True`,
      `${runner}complete | completed=1,343, cancelled=0, errors=0 | sessions: completed=7, cancelled=0 | elapsed=3600.19s`,
      stats
        .replace('completed=10', 'completed=1343')
        .replace('cancelled=2', 'cancelled=0')
        .replace('success_records=10, error_records=0', 'success_records=1340, error_records=2'),
    ];
    fs.writeFileSync(log, events.join('\n'));
    expect(await readAgentxPhaseLog(profile, 1341)).toEqual({
      sent: 1343,
      completed: 1343,
      cancelled: 0,
      errors: 2,
    });
    for (const count of [1340, 1342, 1343])
      expect(await readAgentxPhaseLog(profile, count)).toBeNull();
    fs.writeFileSync(log, events.slice(0, 2).join('\n'));
    expect(await readAgentxPhaseLog(profile, 1341)).toBeNull();
  });

  it.each(['errors', 'worker_errors'])(
    'binds %s to the final counts and error records',
    async (label) => {
      const failed = complete.replace('errors=0', `${label}=1`);
      const bound = stats
        .replace('final_request_errors=0', 'final_request_errors=1')
        .replace('success_records=10, error_records=0', 'success_records=9, error_records=1');
      fs.writeFileSync(log, [sending, failed, bound].join('\n'));
      expect(await readAgentxPhaseLog(profile, 9)).toEqual({
        sent: 12,
        completed: 10,
        cancelled: 2,
        errors: 1,
        requestErrors: 1,
      });
      for (const events of [
        [sending, failed],
        [sending, failed, bound.replace('final_request_errors=1', 'final_request_errors=0')],
        [
          sending,
          failed.replace('errors=1', 'errors=2'),
          bound.replace('final_request_errors=1', 'final_request_errors=2'),
        ],
      ]) {
        fs.writeFileSync(log, events.join('\n'));
        expect(await readAgentxPhaseLog(profile, 9)).toBeNull();
      }
    },
  );

  it('does not borrow another run or follow a log symlink', async () => {
    const other = path.join(root, 'logs', 'aiperf.log');
    fs.mkdirSync(path.dirname(other));
    fs.writeFileSync(other, [sending, complete].join('\n'));
    expect(await readAgentxPhaseLog(profile, 10)).toBeUndefined();
    fs.symlinkSync(other, log);
    expect(await readAgentxPhaseLog(profile, 10)).toBeNull();
  });

  it('vetoes ambiguous, inconsistent or incomplete records', async () => {
    for (const events of [
      [],
      [complete],
      [sending],
      [complete, sending],
      [sending, sending, complete],
      [sending, complete, complete],
      [sending, complete, stats, stats],
      [sending.replace('sent=12', 'sent=13'), complete],
      [sending.replace('sent=12', 'sent=1,2'), complete],
      [sending, complete.replace('cancelled=2', 'cancelled=3')],
      [sending, complete.replace('errors=0', 'errors=1')],
      [sending, complete.replace('errors=0', 'errors=0, overflow=1')],
      [sending, complete.replace('PhaseRunner', 'other')],
      [
        sending,
        complete,
        stats.replace('final_requests_cancelled=2', 'final_requests_cancelled=3'),
      ],
      [sending, complete, stats.replace('error_records=0', 'error_records=1')],
    ])
      expect(await read(...events)).toBeNull();
  });
});
