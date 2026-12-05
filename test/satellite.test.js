// The real Satellite client against a made-up Companion: a TCP server on
// 127.0.0.1 that answers like Companion 5.1.3 did (BEGIN, CAPS, ADD-SUB OK,
// SUB-STATE, PONG), never the network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';

import { createSatellite } from '../src/satellite.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @description A made-up Companion on a free port of 127.0.0.1.
 * @param {object} [options] - Options.
 * @returns {Promise<object>} The server and what it received.
 */
async function fakeServer({ api = '1.14.0', subscriptions = true, silent = false } = {}) {
  const received = [];
  const sockets = [];
  const server = net.createServer((socket) => {
    sockets.push(socket);
    socket.setEncoding('utf8');
    if (!silent) {
      socket.write(`BEGIN CompanionVersion="5.1.3+10036-stable" ApiVersion="${api}" \n`);
      if (api >= '1.10.0') {
        socket.write(`CAPS SUBSCRIPTIONS=${subscriptions ? 1 : 0} NONSQUARE=1 \n`);
      }
    }
    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        received.push(line);
        if (silent) continue;
        if (line.startsWith('PING')) socket.write(`PONG ${line.slice(5)}\n`);
        const sub = line.match(/^ADD-SUB SUBID=(\S+)/);
        if (sub && !subscriptions) {
          socket.write('ADD-SUB ERROR MESSAGE="Subscriptions not enabled" \n');
        } else if (sub) {
          socket.write(`ADD-SUB OK SUBID="${sub[1]}" \n`);
          socket.write(`SUB-STATE SUBID="${sub[1]}" PRESSED=0 TYPE="BUTTON" TEXT="" \n`);
        }
      }
    });
    socket.on('error', () => {});
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    port: server.address().port,
    received,
    sockets,
    send: (line) => sockets.at(-1).write(`${line}\n`),
    close: () =>
      new Promise((resolve) => {
        sockets.forEach((s) => s.destroy());
        server.close(resolve);
      }),
  };
}

/**
 * @description Handlers that record what the client reports.
 * @returns {object} The handlers and their log.
 */
function recorder() {
  const log = [];
  return {
    log,
    handlers: {
      ready: (info) => log.push(['ready', info]),
      state: (subId, params) => log.push(['state', subId, params]),
      refused: (subId, message) => log.push(['refused', subId, message]),
      disconnect: (reason, extra) => log.push(['disconnect', reason, extra]),
    },
  };
}

const until = async (check, timeout = 2000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error('timeout');
    await sleep(10);
  }
};

test('handshake, subscriptions of the followed buttons, their states, PING / PONG', async () => {
  const server = await fakeServer();
  const { log, handlers } = recorder();
  const satellite = createSatellite({ pingMs: 50 });
  const handle = satellite.open({ host: '127.0.0.1', port: server.port }, handlers);
  handle.follow([
    { page: 1, row: 0, column: 3 },
    { page: 2, row: 1, column: 0 },
  ]);
  await until(() => log.filter(([kind]) => kind === 'state').length === 2);
  assert.deepEqual(log[0], [
    'ready',
    { companionVersion: '5.1.3', apiVersion: '1.14.0', supported: true, subscriptions: true },
  ]);
  assert.deepEqual(
    server.received.filter((line) => line.startsWith('ADD-SUB')),
    [
      'ADD-SUB SUBID=b-1-0-3 LOCATION=1/0/3 TEXT=1 COLORS=hex BITMAP=72',
      'ADD-SUB SUBID=b-2-1-0 LOCATION=2/1/0 TEXT=1 COLORS=hex BITMAP=72',
    ],
  );
  assert.equal(handle.info().companionVersion, '5.1.3');
  assert.equal(handle.isConnected(), true);

  // A state of an unknown subscription is ignored; a pressed one goes through.
  server.send('SUB-STATE SUBID="b-9-9-9" PRESSED=1');
  server.send('SUB-STATE SUBID="b-1-0-3" PRESSED=1 TYPE="BUTTON"');
  await until(() => log.some(([kind, , params]) => kind === 'state' && params.PRESSED === '1'));
  assert.equal(log.filter(([kind, subId]) => kind === 'state' && subId === 'b-9-9-9').length, 0);

  // Following less: REMOVE-SUB, following more: ADD-SUB.
  handle.follow([
    { page: 2, row: 1, column: 0 },
    { page: 1, row: 1, column: 1 },
  ]);
  await until(() => server.received.some((line) => line.startsWith('ADD-SUB SUBID=b-1-1-1')));
  assert.ok(server.received.includes('REMOVE-SUB SUBID=b-1-0-3'));

  // The client answers the PING of the server, and pings itself.
  server.send('PING 1234');
  await until(() => server.received.includes('PONG 1234') && server.received.includes('PING'));
  handle.close();
  await server.close();
});

test('subscriptions off: ready without them, no button sent, and the refusal is reported', async () => {
  const server = await fakeServer({ subscriptions: false });
  const { log, handlers } = recorder();
  const handle = createSatellite({ pingMs: 1000 }).open(
    { host: '127.0.0.1', port: server.port },
    handlers,
  );
  handle.follow([{ page: 1, row: 0, column: 0 }]);
  await until(() => log.length > 0);
  assert.equal(log[0][1].subscriptions, false);
  await sleep(50);
  assert.equal(server.received.filter((line) => line.startsWith('ADD-SUB')).length, 0);
  // Should Companion refuse anyway, the client says so.
  server.send('ADD-SUB ERROR SUBID="b-1-0-0" MESSAGE="Subscriptions not enabled"');
  await until(() => log.some(([kind]) => kind === 'refused'));
  assert.deepEqual(log.at(-1), ['refused', 'b-1-0-0', 'Subscriptions not enabled']);
  handle.close();
  await server.close();
});

test('an old Companion (API before 1.10, no CAPS): ready, unsupported', async () => {
  const server = await fakeServer({ api: '1.7.1' });
  const { log, handlers } = recorder();
  const handle = createSatellite().open({ host: '127.0.0.1', port: server.port }, handlers);
  handle.follow([{ page: 1, row: 0, column: 0 }]);
  await until(() => log.length > 0);
  assert.deepEqual(log[0][1], {
    companionVersion: '5.1.3',
    apiVersion: '1.7.1',
    supported: false,
    subscriptions: false,
  });
  handle.close();
  await server.close();
});

test('a closed connection is reported and opened again, with the buttons followed again', async () => {
  const server = await fakeServer();
  const { log, handlers } = recorder();
  const handle = createSatellite({ backoffMs: [20] }).open(
    { host: '127.0.0.1', port: server.port },
    handlers,
  );
  handle.follow([{ page: 1, row: 0, column: 0 }]);
  await until(() => log.some(([kind]) => kind === 'state'));
  server.sockets.at(-1).destroy();
  await until(() => log.filter(([kind]) => kind === 'ready').length === 2);
  const disconnect = log.find(([kind]) => kind === 'disconnect');
  assert.deepEqual(disconnect[2], { wasConnected: true });
  assert.equal(server.received.filter((line) => line.startsWith('ADD-SUB')).length, 2);
  handle.close();
  const count = log.length;
  await sleep(60);
  assert.equal(log.length, count, 'nothing after close()');
  await server.close();
});

test('a server that never answers is dropped after the timeout; nothing listening is retried', async () => {
  const server = await fakeServer({ silent: true });
  const { log, handlers } = recorder();
  const handle = createSatellite({ pingMs: 20, timeoutMs: 60, backoffMs: [1000] }).open(
    { host: '127.0.0.1', port: server.port },
    handlers,
  );
  await until(() => log.some(([kind]) => kind === 'disconnect'));
  assert.deepEqual(log[0], ['disconnect', 'no answer', { wasConnected: false }]);
  handle.close();
  await server.close();

  const refused = recorder();
  const closed = createSatellite({ backoffMs: [20] }).open(
    { host: '127.0.0.1', port: server.port },
    refused.handlers,
  );
  await until(() => refused.log.filter(([kind]) => kind === 'disconnect').length >= 2);
  assert.equal(refused.log[0][1], 'ECONNREFUSED');
  closed.close();
});
