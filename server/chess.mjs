import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { createRoomChat } from './room-chat.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const token = (bytes) => randomBytes(bytes).toString('base64url');
const initial = new Chess().fen();
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function reply(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new RequestError(415, 'Se esperaba un mensaje JSON.');
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 4096) {
      req.resume();
      throw new RequestError(413, 'Mensaje demasiado grande.');
    }
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString());
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new RequestError(400, 'Mensaje JSON inválido.');
  }
}

function colorFor(req, room) {
  const header = req.headers.authorization;
  if (header === `Bearer ${room.white}`) return 'w';
  if (room.black && header === `Bearer ${room.black}`) return 'b';
  return null;
}

const rhythms = new Map([
  ['3+2', [180_000, 2_000]],
  ['5+0', [300_000, 0]],
  ['10+5', [600_000, 5_000]],
]);

function clockAt(room, at) {
  if (!room.clock) return null;
  const { preset, whiteMs, blackMs, startedAt } = JSON.parse(room.clock);
  const activeColor = startedAt === null ? null : room.fen.split(' ')[1];
  const elapsed = activeColor ? Math.max(0, at - startedAt) : 0;
  return {
    preset,
    whiteMs: Math.max(0, whiteMs - (activeColor === 'w' ? elapsed : 0)),
    blackMs: Math.max(0, blackMs - (activeColor === 'b' ? elapsed : 0)),
    activeColor,
    asOfMs: at,
  };
}

function storedClock(clock, startedAt, movedColor) {
  if (!clock) return null;
  const { preset, whiteMs, blackMs } = clock;
  const increment = rhythms.get(preset)[1];
  return JSON.stringify({
    preset,
    whiteMs: whiteMs + (movedColor === 'w' ? increment : 0),
    blackMs: blackMs + (movedColor === 'b' ? increment : 0),
    startedAt,
  });
}

function view(room, color, at) {
  const moves = JSON.parse(room.moves);
  const turn = room.fen.split(' ')[1];
  const legalMoves =
    room.black && !room.result && color === turn
      ? new Chess(room.fen).moves({ verbose: true }).map((move) => ({
          from: move.from,
          to: move.to,
          ...(move.promotion ? { promotion: move.promotion } : {}),
          ...(move.isKingsideCastle() ? { castle: 'king' } : {}),
          ...(move.isQueensideCastle() ? { castle: 'queen' } : {}),
        }))
      : [];
  return {
    id: room.id,
    color,
    version: room.version,
    ready: Boolean(room.black),
    fen: room.fen,
    turn,
    result: room.result && JSON.parse(room.result),
    last: moves.at(-1) ?? null,
    clock: clockAt(room, at),
    legalMoves,
  };
}

function resultOf(board) {
  if (board.isCheckmate())
    return { winner: board.turn() === 'w' ? 'b' : 'w', reason: 'Jaque mate' };
  if (board.isStalemate()) return { winner: null, reason: 'Rey ahogado' };
  if (board.isInsufficientMaterial()) return { winner: null, reason: 'Material insuficiente' };
  if (board.isThreefoldRepetition()) return { winner: null, reason: 'Triple repetición' };
  if (board.isDrawByFiftyMoves())
    return { winner: null, reason: 'Regla de los cincuenta movimientos' };
  return null;
}

export async function makeChessServer({
  dbPath = resolve(root, 'server/data/chess.sqlite'),
  now = Date.now,
} = {}) {
  if (dbPath !== ':memory:') await mkdir(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS chess_rooms (
      id TEXT PRIMARY KEY, white TEXT NOT NULL, black TEXT, fen TEXT NOT NULL,
      moves TEXT NOT NULL DEFAULT '[]', version INTEGER NOT NULL DEFAULT 0, result TEXT, clock TEXT
    );`);
  if (!db.prepare('PRAGMA table_info(chess_rooms)').all().some(({ name }) => name === 'clock')) {
    db.exec('ALTER TABLE chess_rooms ADD COLUMN clock TEXT');
  }
  const get = db.prepare('SELECT * FROM chess_rooms WHERE id = ?');
  const create = db.prepare('INSERT INTO chess_rooms (id, white, fen, clock) VALUES (?, ?, ?, ?)');
  const join = db.prepare(
    'UPDATE chess_rooms SET black = ?, clock = ?, version = version + 1 WHERE id = ? AND black IS NULL',
  );
  const save = db.prepare(
    'UPDATE chess_rooms SET fen = ?, moves = ?, result = ?, clock = ?, version = version + 1 WHERE id = ? AND version = ?',
  );
  function update(room, fen, moves, result, clock) {
    if (!save.run(fen, moves, result, clock, room.id, room.version).changes) {
      throw new RequestError(409, 'El tablero cambió. Intenta de nuevo.');
    }
  }

  function expire(room, at) {
    const clock = clockAt(room, at);
    if (!clock?.activeColor) return room;
    if ((clock.activeColor === 'w' ? clock.whiteMs : clock.blackMs) !== 0) return room;

    const opponent = clock.activeColor === 'w' ? 'b' : 'w';
    const board = new Chess(room.fen);
    // Detect clear no-mate cases; this is not a full search of reachable mate positions.
    const canMate = !board.isInsufficientMaterial() &&
      board.board().flat().some((piece) => piece?.color === opponent && piece.type !== 'k');
    const result = canMate
      ? { winner: opponent, reason: 'Tiempo agotado' }
      : { winner: null, reason: 'Tiempo agotado sin posibilidad de mate' };
    update(room, room.fen, room.moves, JSON.stringify(result), storedClock(clock, null));
    return get.get(room.id);
  }
  const chat = createRoomChat(db, {
    readBody: body,
    reply,
    RequestError,
    games: new Map([
      [
        'chess',
        (req, id) => {
          const room = get.get(id);
          const color = room && colorFor(req, room);
          return color ? { id: color, label: color === 'w' ? 'Blancas' : 'Negras' } : null;
        },
      ],
    ]),
  });

  async function api(req, res, path) {
    if (path === '/api/chess/rooms' && req.method === 'POST') {
      const { timeControl } = await body(req);
      if (timeControl !== undefined && !rhythms.has(timeControl)) {
        throw new RequestError(400, 'Ritmo de partida inválido.');
      }
      const [initialMs] = rhythms.get(timeControl) ?? [];
      const clock = initialMs
        ? storedClock({ preset: timeControl, whiteMs: initialMs, blackMs: initialMs }, null)
        : null;
      const id = token(12),
        player = token(24);
      create.run(id, player, initial, clock);
      return reply(res, 201, { token: player, room: view(get.get(id), 'w', now()) });
    }

    const match = /^\/api\/chess\/rooms\/([\w-]{16})(?:\/(join|moves|resign))?$/.exec(path);
    if (!match) throw new RequestError(404, 'Ruta no encontrada.');
    const [, id, action] = match;
    if (!action && req.method === 'GET') {
      const room = get.get(id);
      if (!room) throw new RequestError(404, 'No se encontró la sala.');
      const color = colorFor(req, room);
      if (!color) throw new RequestError(401, 'No tienes un asiento en esta sala.');
      const at = now();
      return reply(res, 200, { room: view(expire(room, at), color, at) });
    }
    if (!action || req.method !== 'POST') throw new RequestError(405, 'Método no permitido.');
    const data = await body(req);
    let room = get.get(id);
    if (!room) throw new RequestError(404, 'No se encontró la sala.');
    const color = colorFor(req, room);
    const at = now();

    if (action === 'join') {
      if (color) return reply(res, 200, { room: view(expire(room, at), color, at) });
      if (room.black) throw new RequestError(409, 'La sala ya tiene dos jugadores.');
      const player = token(24);
      if (!join.run(player, storedClock(clockAt(room, at), at), id).changes) {
        throw new RequestError(409, 'La sala ya tiene dos jugadores.');
      }
      return reply(res, 200, { token: player, room: view(get.get(id), 'b', at) });
    }

    if (!color) throw new RequestError(401, 'No tienes un asiento en esta sala.');
    const before = room;
    room = expire(room, at);
    if (room !== before) {
      return reply(res, 409, {
        code: 'TIMEOUT',
        error: 'Se agotó el tiempo.',
        room: view(room, color, at),
      });
    }
    if (!room.black || room.result)
      throw new RequestError(
        409,
        room.result ? 'La partida ya terminó.' : 'Todavía falta tu rival.',
      );
    if (room.version !== data.version)
      throw new RequestError(409, 'El tablero cambió. Intenta de nuevo.');
    if (action === 'resign') {
      update(
        room,
        room.fen,
        room.moves,
        JSON.stringify({ winner: color === 'w' ? 'b' : 'w', reason: 'Abandono' }),
        storedClock(clockAt(room, at), null),
      );
    } else {
      const square = /^[a-h][1-8]$/;
      if (
        typeof data.from !== 'string' ||
        typeof data.to !== 'string' ||
        !square.test(data.from) ||
        !square.test(data.to) ||
        (data.promotion !== undefined && !['q', 'r', 'b', 'n'].includes(data.promotion))
      ) {
        throw new RequestError(400, 'Datos de la jugada inválidos.');
      }
      if (room.fen.split(' ')[1] !== color) throw new RequestError(409, 'No es tu turno.');
      const moves = JSON.parse(room.moves);
      const board = new Chess();
      for (const move of moves) board.move(move);
      let move;
      try {
        move = board.move({ from: data.from, to: data.to, promotion: data.promotion });
      } catch {
        throw new RequestError(422, 'Esa jugada no es legal.');
      }
      moves.push({
        from: move.from,
        to: move.to,
        ...(move.promotion ? { promotion: move.promotion } : {}),
        san: move.san,
      });
      const result = resultOf(board);
      update(
        room,
        board.fen(),
        JSON.stringify(moves),
        result ? JSON.stringify(result) : null,
        storedClock(clockAt(room, at), result ? null : at, color),
      );
    }
    return reply(res, 200, { room: view(get.get(id), color, at) });
  }

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (path.startsWith('/api/chat/')) return await chat(req, res, path);
      if (path.startsWith('/api/')) return await api(req, res, path);
      if (!['GET', 'HEAD'].includes(req.method))
        throw new RequestError(405, 'Método no permitido.');
      if (path === '/' || path === '/index.html') {
        res.writeHead(302, { Location: '/games/chess/index.html' });
        return res.end();
      }
      if (path.endsWith('/')) path += 'index.html';
      const type = types[extname(path)];
      const file = resolve(root, `.${path}`);
      const gameRoot = resolve(root, 'games') + sep;
      if (
        !type ||
        !path.startsWith('/games/') ||
        !file.startsWith(gameRoot) ||
        path.includes('\\') ||
        path.split('/').some((part) => part.startsWith('.'))
      ) {
        throw new RequestError(404, 'Página no encontrada.');
      }
      const info = await stat(file).catch(() => null);
      if (!info?.isFile()) throw new RequestError(404, 'Página no encontrada.');
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': info.size,
        'Cache-Control': 'no-cache',
      });
      if (req.method === 'HEAD') return res.end();
      createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res);
    } catch (error) {
      if (error instanceof RequestError) reply(res, error.status, { error: error.message });
      else if (error instanceof URIError) reply(res, 400, { error: 'Dirección inválida.' });
      else {
        console.error(error);
        reply(res, 500, { error: 'No se pudo completar la operación.' });
      }
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await makeChessServer({ dbPath: process.env.CHESS_DB });
  const port = Number(process.env.PORT || 8080);
  server.listen(port, process.env.HOST || '0.0.0.0', () => {
    console.log(`Ajedrez disponible en http://localhost:${port}`);
  });
}
