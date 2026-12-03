const limit = 50;
const maxLength = 240;

export function createRoomChat(db, { readBody, reply, RequestError, games }) {
  db.exec(`CREATE TABLE IF NOT EXISTS room_chat (
    id INTEGER PRIMARY KEY,
    game TEXT NOT NULL, room TEXT NOT NULL,
    sender TEXT NOT NULL, label TEXT NOT NULL,
    text TEXT NOT NULL, created INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS room_chat_history ON room_chat (game, room, id DESC);`);
  const recent = db.prepare(`SELECT id, sender, label, text FROM room_chat
    WHERE game = ? AND room = ? ORDER BY id DESC LIMIT ?`);
  const last = db.prepare(`SELECT created FROM room_chat
    WHERE game = ? AND room = ? AND sender = ? ORDER BY id DESC LIMIT 1`);
  const insert = db.prepare(
    'INSERT INTO room_chat (game, room, sender, label, text, created) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const prune = db.prepare(`DELETE FROM room_chat WHERE game = ? AND room = ? AND id < (
    SELECT id FROM room_chat WHERE game = ? AND room = ? ORDER BY id DESC LIMIT 1 OFFSET ?
  )`);

  return async function handleRoomChat(req, res, path) {
    const route = /^\/api\/chat\/([a-z0-9-]{1,32})\/([A-Za-z0-9_-]{1,64})\/messages$/.exec(path);
    if (!route) throw new RequestError(404, 'Ruta de chat no encontrada.');
    const [, game, room] = route;
    const authorize = games.get(game);
    if (!authorize) throw new RequestError(404, 'El chat no está disponible para este juego.');
    if (req.method !== 'POST' && req.method !== 'GET')
      throw new RequestError(405, 'Método no permitido.');
    const member = authorize(req, room);
    if (!member)
      throw new RequestError(401, 'Solo los jugadores de esta sala pueden usar el chat.');

    if (req.method === 'POST') {
      const { text } = await readBody(req);
      if (typeof text !== 'string' || /[\u0000-\u001f\u007f]/.test(text)) {
        throw new RequestError(400, 'Escribe un mensaje de una sola línea.');
      }
      const clean = text.trim();
      if (!clean || clean.length > maxLength)
        throw new RequestError(400, `Escribe entre 1 y ${maxLength} caracteres.`);
      const now = Date.now(),
        previous = last.get(game, room, member.id);
      if (previous && now - previous.created < 1000)
        throw new RequestError(429, 'Espera un segundo antes de enviar otro mensaje.');
      insert.run(game, room, member.id, member.label, clean, now);
      prune.run(game, room, game, room, limit - 1);
    }

    const messages = recent
      .all(game, room, limit)
      .reverse()
      .map(({ sender, ...message }) => ({
        ...message,
        mine: sender === member.id,
      }));
    return reply(res, req.method === 'POST' ? 201 : 200, { messages });
  };
}
