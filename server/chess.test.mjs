import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { makeChessServer } from './chess.mjs';

async function open(dbPath = ':memory:') {
  const server = await makeChessServer({ dbPath });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    close: () => new Promise((resolve) => server.close(resolve)),
    async send(path, data, token) {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      if (data) headers['Content-Type'] = 'application/json';
      const response = await fetch(base + path, {
        method: data ? 'POST' : 'GET',
        headers,
        body: data && JSON.stringify(data),
      });
      return { status: response.status, ...(await response.json()) };
    },
  };
}
const rooms = '/api/chess/rooms';

test('la raíz abre el ajedrez y el mismo servicio entrega el online y el arte', async () => {
  const server = await open();
  try {
    const home = await fetch(`${server.base}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /id="chessboard"/);
    const online = await fetch(`${server.base}/games/chess/online.html`);
    assert.equal(online.status, 200);
    assert.match(await online.text(), /online-redirect\.js/);
    const art = await fetch(`${server.base}/games/chess/assets/pieces/clasico/wk.png`);
    assert.equal(art.status, 200);
    assert.equal(art.headers.get('content-type'), 'image/png');
    await art.arrayBuffer();
  } finally {
    await server.close();
  }
});

test('dos asientos, validación de jugadas, mate y resultado tras reiniciar', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'sma-chess-'));
  const db = join(folder, 'chess.sqlite');
  let server = await open(db);
  try {
    const white = await server.send(rooms, {});
    assert.equal(white.status, 201);
    const path = `${rooms}/${white.room.id}`;
    assert.equal(
      (await server.send(`${path}/moves`, { from: 'f2', to: 'f3', version: 0 }, white.token))
        .status,
      409,
    );
    const joins = await Promise.all([
      server.send(`${path}/join`, {}),
      server.send(`${path}/join`, {}),
    ]);
    assert.deepEqual(joins.map((x) => x.status).sort(), [200, 409]);
    const black = joins.find((x) => x.status === 200);
    assert.equal(black.room.color, 'b');
    assert.equal(black.room.version, 1);
    assert.equal((await server.send(`${path}/join`, {}, white.token)).room.color, 'w');
    assert.equal((await server.send(path)).status, 401);
    assert.equal(
      (await server.send(`${path}/moves`, { from: 'e7', to: 'e5', version: 1 }, black.token))
        .status,
      409,
    );
    assert.equal(
      (await server.send(`${path}/moves`, { from: 'f2', to: 'f5', version: 1 }, white.token))
        .status,
      422,
    );
    const play = async (from, to, version, player) => {
      const state = await server.send(`${path}/moves`, { from, to, version }, player.token);
      assert.equal(state.status, 200);
      return state.room;
    };
    await play('f2', 'f3', 1, white);
    assert.equal(
      (await server.send(`${path}/moves`, { from: 'e7', to: 'e5', version: 1 }, black.token))
        .status,
      409,
    );
    assert.equal((await server.send(path, undefined, black.token)).room.last.san, 'f3');
    await play('e7', 'e5', 2, black);
    await play('g2', 'g4', 3, white);
    const mate = await play('d8', 'h4', 4, black);
    assert.deepEqual(mate.result, { winner: 'b', reason: 'Jaque mate' });
    assert.equal((await server.send(`${path}/resign`, { version: 5 }, white.token)).status, 409);
    await server.close();
    server = await open(db);
    for (const player of [white, black]) {
      const restored = await server.send(path, undefined, player.token);
      assert.equal(restored.room.color, player.room.color);
      assert.deepEqual(restored.room.result, mate.result);
      assert.equal(restored.room.fen, mate.fen);
    }
  } finally {
    await server.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test('triple repetición se calcula con el historial completo', async () => {
  const server = await open();
  try {
    const w = await server.send(rooms, {});
    const path = `${rooms}/${w.room.id}`;
    const b = await server.send(`${path}/join`, {});
    const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    let updated;
    for (const [i, move] of [...cycle, ...cycle].entries()) {
      updated = await server.send(
        `${path}/moves`,
        { from: move.slice(0, 2), to: move.slice(2), version: i + 1 },
        (i % 2 ? b : w).token,
      );
      assert.equal(updated.status, 200);
    }
    assert.deepEqual(updated.room.result, { winner: null, reason: 'Triple repetición' });
  } finally {
    await server.close();
  }
});

test('el chat se comparte entre los miembros de una sola sala y persiste al reiniciar', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'sma-chat-'));
  const db = join(folder, 'chess.sqlite');
  let server = await open(db);
  try {
    const white = await server.send(rooms, {});
    const other = await server.send(rooms, {});
    const id = white.room.id;
    const path = `/api/chat/chess/${id}/messages`;
    const black = await server.send(`${rooms}/${id}/join`, {});
    assert.equal((await server.send(path)).status, 401);
    assert.equal((await server.send(path, { text: 'hola' }, other.token)).status, 401);
    assert.equal(
      (await server.send(`/api/chat/connect4/${id}/messages`, undefined, white.token)).status,
      404,
    );
    for (const text of ['', ' ', 'x'.repeat(241), 'hola\nadiós']) {
      assert.equal((await server.send(path, { text }, white.token)).status, 400);
    }
    const sent = await server.send(
      path,
      { text: ' <b>Buena partida</b> ', sender: 'b' },
      white.token,
    );
    assert.equal(sent.status, 201);
    assert.deepEqual(
      sent.messages.map(({ label, mine, text }) => [label, mine, text]),
      [['Blancas', true, '<b>Buena partida</b>']],
    );
    assert.equal((await server.send(path, { text: 'otro' }, white.token)).status, 429);
    assert.equal((await server.send(path, { text: '¡Igualmente!' }, black.token)).status, 201);
    const peek = await server.send(path, undefined, black.token);
    assert.deepEqual(
      peek.messages.map(({ label, mine }) => [label, mine]),
      [
        ['Blancas', false],
        ['Negras', true],
      ],
    );
    assert.deepEqual(
      (await server.send(`/api/chat/chess/${other.room.id}/messages`, undefined, other.token))
        .messages,
      [],
    );
    await server.close();
    server = await open(db);
    assert.deepEqual((await server.send(path, undefined, black.token)).messages, peek.messages);
  } finally {
    await server.close();
    await rm(folder, { recursive: true, force: true });
  }
});
