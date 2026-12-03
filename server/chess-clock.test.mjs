import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { makeChessServer } from './chess.mjs';

test('el reloj empieza al unirse el rival, añade incremento y termina al vencer', async () => {
  let time = 1000;
  const server = await makeChessServer({ dbPath: ':memory:', now: () => time });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/chess/rooms`;
  async function send(path, data, token) {
    const response = await fetch(base + path, {
      method: data ? 'POST' : 'GET',
      headers: {
        ...(data && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: data && JSON.stringify(data),
    });
    return { status: response.status, ...(await response.json()) };
  }
  try {
    assert.equal((await send('', { timeControl: '2+2' })).status, 400);
    const white = await send('', { timeControl: '3+2' });
    assert.equal(white.status, 201);
    assert.equal(white.room.clock?.activeColor, null);
    const path = `/${white.room.id}`;
    time += 200_000;
    const black = await send(`${path}/join`, {});
    assert.equal(black.room.clock.whiteMs, 180_000);
    assert.equal(black.room.clock.activeColor, 'w');
    assert.deepEqual(black.room.legalMoves, []);
    const waiting = await send(path, undefined, white.token);
    assert.ok(waiting.room.legalMoves.some(({ from, to }) => from === 'e2' && to === 'e4'));
    time += 1200;
    const illegal = await send(`${path}/moves`, {
      from: 'e2', to: 'e5', version: black.room.version,
    }, white.token);
    assert.equal(illegal.status, 422);
    const move = await send(`${path}/moves`, { from: 'e2', to: 'e4', version: black.room.version }, white.token);
    assert.equal(move.status, 200);
    assert.equal(move.room.clock.whiteMs, 180_800);
    assert.equal(move.room.clock.activeColor, 'b');
    const duplicate = await send(`${path}/moves`, {
      from: 'e2', to: 'e4', version: black.room.version,
    }, white.token);
    assert.equal(duplicate.status, 409);
    assert.equal((await send(path, undefined, white.token)).room.clock.whiteMs, 180_800);
    time += 180_000;
    const late = await send(`${path}/moves`, { from: 'e7', to: 'e5', version: move.room.version }, black.token);
    assert.equal(late.status, 409);
    const final = await send(path, undefined, black.token);
    assert.equal(final.room.result.winner, 'w');
    assert.equal(final.room.clock.blackMs, 0);
    assert.equal(final.room.clock.activeColor, null);
    assert.equal(final.room.last.to, 'e4');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('la reconexión conserva el reloj tras reiniciar el servidor', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'ajedrez-reloj-'));
  let time = 10_000;
  let server;
  let base;
  async function open() {
    server = await makeChessServer({ dbPath: join(folder, 'chess.sqlite'), now: () => time });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = `http://127.0.0.1:${server.address().port}/api/chess/rooms`;
  }
  async function close() {
    if (!server) return;
    await new Promise((resolve) => server.close(resolve));
    server = null;
  }
  const post = (path, data) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  try {
    await open();
    const white = await (await post('', { timeControl: '5+0' })).json();
    const path = `/${white.room.id}`;
    assert.equal((await post(`${path}/join`, {})).status, 200);
    await close();
    time += 12_345;
    await open();
    const response = await fetch(`${base}${path}`, {
      headers: { Authorization: `Bearer ${white.token}` },
    });
    assert.equal(response.status, 200);
    const { room } = await response.json();
    assert.equal(room.clock.whiteMs, 287_655);
    assert.equal(room.clock.blackMs, 300_000);
    assert.equal(room.clock.activeColor, 'w');
  } finally {
    await close();
    await rm(folder, { recursive: true, force: true });
  }
});
