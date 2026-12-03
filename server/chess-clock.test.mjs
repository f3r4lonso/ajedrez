import assert from 'node:assert/strict';
import { once } from 'node:events';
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
    const move = await send(`${path}/moves`, { from: 'e2', to: 'e4', version: black.room.version }, white.token);
    assert.equal(move.status, 200);
    assert.equal(move.room.clock.whiteMs, 180_800);
    assert.equal(move.room.clock.activeColor, 'b');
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
