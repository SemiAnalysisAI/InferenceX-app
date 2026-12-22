import { describe, expect, it } from 'bun:test';

import { AsyncSemaphore } from './async-semaphore';

/** Lets every continuation already queued run, without a timer. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

describe('AsyncSemaphore', () => {
  it('does not let a run() that starts during a release jump past the waiter it frees', async () => {
    const semaphore = new AsyncSemaphore(1);
    let running = 0;
    let maxRunning = 0;
    const finishers: (() => void)[] = [];
    const operation = () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      const { promise, resolve } = Promise.withResolvers<void>();
      finishers.push(() => {
        running -= 1;
        resolve();
      });
      return promise;
    };

    const first = semaphore.run(operation);
    await settle();
    const second = semaphore.run(operation);
    await settle();
    expect(running).toBe(1);

    let third: Promise<void> | undefined;
    finishers[0]!();
    queueMicrotask(() => {
      third = semaphore.run(operation);
    });
    await settle();

    expect(running).toBe(1);
    expect(maxRunning).toBe(1);

    finishers[1]!();
    await settle();
    expect(running).toBe(1);
    finishers[2]!();
    await Promise.all([first, second, third]);
    expect(maxRunning).toBe(1);
  });
});
