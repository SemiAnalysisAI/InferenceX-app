// The real postgres.js pool against a minimal PostgreSQL wire server, so a statement holds its
// connection until the server ends it, as a slow query does on a real database.
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

import { afterAll, beforeAll, expect, it, jest, mock } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

function message(type: string, body: Buffer = Buffer.alloc(0)): Buffer {
  const header = Buffer.alloc(5);
  header.write(type, 0, 'latin1');
  header.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([header, body]);
}
const cstr = (s: string) => Buffer.from(`${s}\0`);
const int32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n);
  return b;
};
const ready = () => message('Z', Buffer.from('I'));
const complete = () => Buffer.concat([message('C', cstr('SELECT 0')), ready()]);

interface Backend {
  socket: net.Socket;
  sleeping: boolean;
}
const backends = new Map<number, Backend>();
let nextPid = 1;
let slowStarted = 0;
let onSlow: (() => void) | undefined;

const pg = net.createServer((socket) => {
  let buffer = Buffer.alloc(0);
  let started = false;
  let backend: Backend | undefined;
  socket.on('error', () => {});
  socket.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (!started) {
        if (buffer.length < 8) return;
        const length = buffer.readInt32BE(0);
        if (buffer.length < length) return;
        const code = buffer.readInt32BE(4);
        if (code === 80877102) {
          const target = backends.get(buffer.readInt32BE(8));
          if (target?.sleeping) {
            target.sleeping = false;
            const fields = [
              'SERROR',
              'VERROR',
              'C57014',
              'Mcanceling statement due to user request',
            ];
            target.socket.write(
              Buffer.concat([
                message('E', Buffer.concat([...fields.map(cstr), Buffer.from([0])])),
                ready(),
              ]),
            );
          }
          socket.end();
          return;
        }
        buffer = buffer.subarray(length);
        if (code === 80877103) {
          socket.write('N');
          continue;
        }
        started = true;
        const pid = nextPid++;
        backend = { socket, sleeping: false };
        backends.set(pid, backend);
        socket.write(
          Buffer.concat([
            message('R', int32(0)),
            message('S', Buffer.concat([cstr('server_version'), cstr('16.0')])),
            message('S', Buffer.concat([cstr('client_encoding'), cstr('utf8')])),
            message('K', Buffer.concat([int32(pid), int32(7)])),
            ready(),
          ]),
        );
        continue;
      }
      if (buffer.length < 5) return;
      const length = buffer.readInt32BE(1) + 1;
      if (buffer.length < length) return;
      const type = String.fromCodePoint(buffer[0]);
      const body = buffer.subarray(5, length);
      buffer = buffer.subarray(length);
      if (type === 'Q') {
        if (body.toString().includes('pg_sleep')) {
          backend!.sleeping = true;
          slowStarted++;
          onSlow?.();
        } else socket.write(complete());
      } else if (type === 'P') socket.write(message('1'));
      else if (type === 'B') socket.write(message('2'));
      else if (type === 'D')
        socket.write(
          body[0] === 0x53
            ? Buffer.concat([message('t', Buffer.from([0, 0])), message('n')])
            : message('n'),
        );
      else if (type === 'E') socket.write(message('C', cstr('SELECT 0')));
      else if (type === 'S') socket.write(ready());
      else if (type === 'C') socket.write(message('3'));
      else if (type === 'X') socket.end();
    }
  });
});

await new Promise<void>((resolve) => {
  pg.listen(0, '127.0.0.1', resolve);
});
const { port } = pg.address() as net.AddressInfo;

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  resolveDatabaseConnection: () => ({
    url: `postgres://user:pass@127.0.0.1:${port}/db`,
    driver: 'postgres',
    ssl: false,
  }),
}));

// server.ts connects at module load, so import it after the mock.
const { createServer } = await import('./server.js');

let client: Client;

beforeAll(async () => {
  const server = createServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  client = new Client({ name: 'test', version: '0.1' });
  await client.connect(clientTransport);
});

afterAll(async () => {
  await client?.close();
  for (const { socket } of backends.values()) socket.destroy();
  pg.close();
});

const text = (result: Awaited<ReturnType<Client['callTool']>>) =>
  (result.content as { text: string }[])[0].text;

it('frees the connections of timed-out query_sql calls for later tool calls', async () => {
  const slow = 5;
  const allStarted = new Promise<void>((resolve) => {
    onSlow = () => slowStarted === slow && resolve();
  });
  jest.useFakeTimers();
  const calls = Array.from({ length: slow }, () =>
    client.callTool({ name: 'query_sql', arguments: { sql: 'SELECT pg_sleep(600)' } }),
  );
  await allStarted;
  jest.advanceTimersByTime(5_000);
  jest.useRealTimers();
  for (const result of await Promise.all(calls)) expect(text(result)).toContain('SQL error');

  const answered = await Promise.race([
    client.callTool({ name: 'list_hardware', arguments: {} }).then(() => 'answered'),
    sleep(1_000).then(() => 'hung'),
  ]);
  expect(answered).toBe('answered');
  expect([...backends.values()].filter((b) => b.sleeping)).toHaveLength(0);
});
